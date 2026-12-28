// S-05 Hồ sơ mạch & Nối dây — Xem 5 tab kết quả giải pháp IOT102: BOM 2 nhóm, Sơ đồ nối dây 2D theo màu + Checklist cắm dây, IDE Code .ino + Thư viện, Cài Blynk/Supabase, và Gỡ lỗi & Bảo vệ (US-008, US-009, US-010)
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CodeIdeViewer } from "../components/CodeIdeViewer.jsx";
import { useNarrow } from "../components/DataTable.jsx";
import { LabCompanionPanel } from "../components/LabCompanionPanel.jsx";
import { MarkdownText } from "../components/MarkdownText.jsx";
import { Modal } from "../components/Modal.jsx";
import { Empty, Failed, Loading } from "../components/States.jsx";
import { TeamShareModal } from "../components/TeamShareModal.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { date } from "../lib/format.js";
import { changed, moment as playMoment, rise } from "../lib/motion.js";
import { getLastProjectId, setLastProjectId } from "../lib/project-context.js";
import { useTheme } from "../lib/theme.jsx";
import access from "../ux-access.json";

const TABS = [
  { id: "bom", label: "1. Bảng linh kiện (BOM)" },
  { id: "wiring", label: "2. Sơ đồ 2D & Checklist" },
  { id: "code", label: "3. Code .ino & Thư viện" },
  { id: "guide", label: "4. Cài Blynk/Supabase" },
  { id: "lab", label: "5. Gỡ lỗi & Bảo vệ" },
];

const VALID_TAB_IDS = new Set(TABS.map((t) => t.id));

function parseJson(raw, fallback) {
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw ?? "")) ?? fallback;
  } catch {
    return fallback;
  }
}

const SCHEMATIC_VIEW_W = 1240;
const SC_COLS = {
  leftModX: 16,
  modW: 276,
  leftGapLaneX: 307,
  leftBbX: 322,
  bbW: 94,
  leftBbRails: { GND: 338, "3V3": 369, "5V": 400 },
  leftGutterMin: 424,
  leftGutterMax: 476,
  mcuX: 486,
  mcuW: 268,
  rightGutterMin: 764,
  rightGutterMax: 816,
  rightBbX: 824,
  rightBbRails: { "5V": 840, "3V3": 871, GND: 902 },
  rightGapLaneX: 933,
  rightModX: 948,
};

const TERMINAL_ORDER = new Map([
  ["VCC", 1],
  ["VIN", 1],
  ["5V", 1],
  ["+5V", 1],
  ["EXT_5V", 1],
  ["3V3", 2],
  ["3.3V", 2],
  ["GND", 3],
  ["COM", 4],
  ["NO", 5],
  ["NC", 6],
  ["IN", 7],
  ["SIG", 8],
  ["SDA", 10],
  ["SCL", 11],
  ["SCK", 12],
  ["MOSI", 13],
  ["MISO", 14],
  ["SS", 15],
  ["CS", 16],
  ["RST", 17],
  ["TX", 18],
  ["RX", 19],
  ["TRIG", 20],
  ["ECHO", 21],
  ["PWM", 22],
  ["DATA", 23],
  ["AO", 24],
  ["AOUT", 25],
  ["DO", 26],
  ["DOUT", 27],
]);

/** @param {unknown} raw */
function normTerm(raw) {
  return String(raw ?? "")
    .trim()
    .toUpperCase();
}

/**
 * Wraps a module label onto up to 2 clean word-boundary lines inside the SVG card header.
 * @param {string} text
 * @param {number} [maxChars]
 * @returns {string[]}
 */
function wrapLabelLines(text, maxChars = 34) {
  const clean = String(text ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!clean) return ["Module IOT102"];
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(" ");
  let line1 = "";
  let idx = 0;
  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx];
    if (candidate.length > maxChars && line1) break;
    line1 = candidate;
    idx += 1;
  }
  const rest = words.slice(idx).join(" ");
  if (!rest) return [line1];
  const line2 = rest.length > maxChars ? `${rest.slice(0, maxChars - 1).trimEnd()}…` : rest;
  return [line1, line2];
}

/**
 * Classifies whether a wire feeds a Breadboard shared power/ground rail.
 * Returns null for GPIO signal wires and Relay-to-Load switching wires.
 * @param {any} w
 * @returns {"GND" | "3V3" | "5V" | null}
 */
function classifyPowerTarget(w) {
  if (!w) return null;
  if (w.to_node && w.to_node !== "NODE_MCU") return null;
  const toNorm = normTerm(w.to_terminal);
  if (w.wire_role === "GND" || toNorm === "GND") return "GND";
  if (w.wire_role === "POWER_3V3" || toNorm === "3V3" || toNorm === "3.3V") return "3V3";
  if (w.wire_role === "POWER_5V" || w.wire_role === "EXT_5V" || ["5V", "EXT_5V", "VCC", "VIN"].includes(toNorm)) return "5V";
  return null;
}

/** @param {string} term */
function getTerminalRank(term) {
  return TERMINAL_ORDER.get(normTerm(term)) ?? 40;
}

/** @param {string} pin */
function isMcuPowerPin(pin) {
  return ["GND", "3V3", "3.3V", "5V", "VCC", "VIN"].includes(normTerm(pin));
}

/** Formats physical silkscreen pin label on the MCU board card (E3), keeping internal pin IDs untouched. */
function formatSilkscreenPin(pin, silkscreenMap = {}) {
  const norm = normTerm(pin);
  const silk = silkscreenMap?.[norm] ?? silkscreenMap?.[pin];
  if (!silk || normTerm(silk) === norm) return pin;
  if (norm === "5V") return `${silk} (5V)`;
  if (norm === "GPIO36" || norm === "GPIO39") return `${pin} (${silk})`;
  return `${silk} (${pin})`;
}

/**
 * Builds a clean rounded orthogonal SVG path from polyline waypoints.
 * @param {Array<[number, number]>} rawPoints
 * @param {number} [radius]
 * @returns {string}
 */
function buildOrthoPath(rawPoints, radius = 6) {
  /** @type {Array<[number, number]>} */
  const pts = [];
  for (const p of rawPoints) {
    const prev = pts[pts.length - 1];
    if (!prev || prev[0] !== p[0] || prev[1] !== p[1]) pts.push(p);
  }
  if (pts.length < 2) return "";
  if (pts.length === 2 || radius <= 0) {
    return pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0]} ${p[1]}`).join(" ");
  }
  const cmds = [`M ${pts[0][0]} ${pts[0][1]}`];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const d1 = Math.hypot(x1 - x0, y1 - y0);
    const d2 = Math.hypot(x2 - x1, y2 - y1);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 1.5) {
      cmds.push(`L ${x1} ${y1}`);
      continue;
    }
    const bx = x1 - ((x1 - x0) / d1) * r;
    const by = y1 - ((y1 - y0) / d1) * r;
    const ax = x1 + ((x2 - x1) / d2) * r;
    const ay = y1 + ((y2 - y1) / d2) * r;
    cmds.push(`L ${bx.toFixed(1)} ${by.toFixed(1)} Q ${x1} ${y1} ${ax.toFixed(1)} ${ay.toFixed(1)}`);
  }
  const last = pts[pts.length - 1];
  cmds.push(`L ${last[0]} ${last[1]}`);
  return cmds.join(" ");
}

/**
 * Computes evenly spaced gutter X coordinates so parallel vertical traces never overlap.
 * @param {number} count
 * @param {number} idx
 * @param {number} minX
 * @param {number} maxX
 * @returns {number}
 */
function pickLaneX(count, idx, minX, maxX) {
  if (count <= 1) return Math.round((minX + maxX) / 2);
  const span = maxX - minX;
  const step = Math.min(9.5, span / Math.max(1, count - 1));
  const usedWidth = step * (count - 1);
  const start = minX + (span - usedWidth) / 2;
  return Math.round((start + idx * step) * 10) / 10;
}

/**
 * Computes geometry for Breadboard power rails, MCU pins, labeled peripheral cards,
 * and orthogonal non-overlapping signal/power traces.
 * @param {any} wiring
 */
function buildSchematicLayout(wiring) {
  const modulesRaw = Array.isArray(wiring?.module_nodes) ? wiring.module_nodes : [];
  const wires = Array.isArray(wiring?.wires) ? wiring.wires : [];
  const leftPinsRaw = Array.isArray(wiring?.board_node?.active_pins_left) ? wiring.board_node.active_pins_left : [];
  const rightPinsRaw = Array.isArray(wiring?.board_node?.active_pins_right) ? wiring.board_node.active_pins_right : [];

  const extModNode = modulesRaw.find((m) => m.component_code === "PWR_EXT_5V_2A") ?? null;
  const hasExt5v = wires.some((w) => w.to_terminal === "EXT_5V" || w.wire_role === "EXT_5V") || Boolean(extModNode);
  const modules = extModNode ? modulesRaw.filter((m) => m.node_id !== extModNode.node_id) : modulesRaw;
  const modById = new Map(modulesRaw.map((m) => [m.node_id, m]));

  // Detect rails actually consumed by peripheral modules
  const railUsage = {
    GND: wires.some((w) => classifyPowerTarget(w) === "GND"),
    "3V3": wires.some((w) => classifyPowerTarget(w) === "3V3"),
    "5V": wires.some((w) => classifyPowerTarget(w) === "5V"),
  };

  // Ensure MCU pin lists hold every pin needed by signal wires or master power feeders (never show EXT_5V on MCU)
  const extraLeft = new Set(leftPinsRaw.filter((p) => normTerm(p) !== "EXT_5V"));
  const extraRight = new Set(rightPinsRaw.filter((p) => normTerm(p) !== "EXT_5V"));
  for (const w of wires) {
    if (normTerm(w.to_terminal) === "EXT_5V" || (w.to_node && w.to_node !== "NODE_MCU")) continue;
    if (!extraLeft.has(w.to_terminal) && !extraRight.has(w.to_terminal)) {
      if (isMcuPowerPin(w.to_terminal)) extraLeft.add(w.to_terminal);
      else extraRight.add(w.to_terminal);
    }
  }
  const allKnownPins = new Set([...extraLeft, ...extraRight].map(normTerm));
  if (railUsage.GND && !allKnownPins.has("GND")) extraLeft.add("GND");
  if (railUsage["3V3"] && !allKnownPins.has("3V3") && !allKnownPins.has("3.3V")) extraLeft.add("3V3");
  if (railUsage["5V"] && !allKnownPins.has("5V") && !allKnownPins.has("VIN") && !allKnownPins.has("VCC")) {
    extraLeft.add("5V");
  }

  // Place power pins above GPIO pins on MCU walls so top feeder risers never cross signal lines
  const sortPinsPowerFirst = (pins) => {
    const power = pins.filter((p) => isMcuPowerPin(p));
    const sig = pins.filter((p) => !isMcuPowerPin(p));
    return [...power, ...sig];
  };
  const leftPins = sortPinsPowerFirst([...extraLeft]);
  const rightPins = sortPinsPowerFirst([...extraRight]);

  // Partition peripheral modules cleanly between Left and Right columns, keeping Relay-fed loads adjacent
  /** @type {any[]} */
  const leftMods = [];
  /** @type {any[]} */
  const rightMods = [];
  const feederOf = new Map(wires.filter((w) => w.to_node && w.to_node !== "NODE_MCU").map((w) => [w.from_node, w.to_node]));
  const hasPrecomputedSides = modules.every((m) => m.side === "left" || m.side === "right");
  for (const m of modules.filter((x) => !feederOf.has(x.node_id))) {
    if (hasPrecomputedSides) {
      if (m.side === "right") rightMods.push(m);
      else leftMods.push(m);
      continue;
    }
    const mWires = wires.filter((w) => w.from_node === m.node_id && !classifyPowerTarget(w) && (!w.to_node || w.to_node === "NODE_MCU"));
    const goesLeft = mWires.some((w) => extraLeft.has(w.to_terminal));
    const goesRight = mWires.some((w) => extraRight.has(w.to_terminal));
    if (goesLeft && !goesRight) leftMods.push(m);
    else if (goesRight && leftMods.length > rightMods.length) rightMods.push(m);
    else if (leftMods.length <= rightMods.length) leftMods.push(m);
    else rightMods.push(m);
  }
  for (const m of modules.filter((x) => feederOf.has(x.node_id))) {
    const targetCol = [leftMods, rightMods].find((col) => col.some((x) => x.node_id === feederOf.get(m.node_id))) ?? leftMods;
    const feederIdx = targetCol.findIndex((x) => x.node_id === feederOf.get(m.node_id));
    targetCol.splice(feederIdx + 1, 0, m);
  }

  // Pre-compute each module card's terminal pins + row geometry
  const buildCardMeta = (m, side) => {
    const rawTerms = Array.isArray(m.terminals) ? m.terminals : [];
    const seen = new Set();
    /** @type {string[]} */
    const terms = [];
    const pushUnique = (t) => {
      const clean = String(t ?? "").trim();
      const key = normTerm(clean);
      if (!key || seen.has(key)) return;
      seen.add(key);
      terms.push(clean);
    };
    for (const t of rawTerms) pushUnique(t);
    for (const w of wires) {
      if (w.from_node === m.node_id) pushUnique(w.from_terminal);
      if (w.to_node === m.node_id) pushUnique(w.to_terminal);
    }
    terms.sort((a, b) => getTerminalRank(a) - getTerminalRank(b));

    const titleLines = wrapLabelLines(m.instance_label_vi ?? m.component_code, 33);
    const headerH = titleLines.length > 1 ? 42 : 30;
    const rowH = 22;
    const h = headerH + 8 + Math.max(1, terms.length) * rowH + 6;
    return { m, side, titleLines, headerH, rowH, terms, h };
  };

  const leftMetas = leftMods.map((m) => buildCardMeta(m, "left"));
  const rightMetas = rightMods.map((m) => buildCardMeta(m, "right"));

  const bbTopY = 74;
  const modStartY = 124;
  const cardGap = 14;
  /** @type {any[]} */
  const modBoxes = [];
  /** @type {Map<string, any>} */
  const modBoxMap = new Map();
  /** @type {Map<string, Map<string, { x: number, y: number, side: string }>>} */
  const modPortCoords = new Map();

  const placeColumn = (metas, x, side) => {
    let cursorY = modStartY;
    for (const meta of metas) {
      const box = {
        ...meta.m,
        x,
        y: cursorY,
        w: SC_COLS.modW,
        h: meta.h,
        side,
        titleLines: meta.titleLines,
        headerH: meta.headerH,
        rowH: meta.rowH,
        ports: [],
      };
      const portMap = new Map();
      const portEdgeX = side === "left" ? x + box.w : x;
      meta.terms.forEach((term, tIdx) => {
        const py = box.y + meta.headerH + 8 + tIdx * meta.rowH + meta.rowH / 2;
        const connOut = wires.find((w) => w.from_node === box.node_id && normTerm(w.from_terminal) === normTerm(term));
        const connIn = wires.find((w) => w.to_node === box.node_id && normTerm(w.to_terminal) === normTerm(term));
        const wire = connOut ?? connIn ?? null;
        let destLabel = "bỏ trống";
        let destColor = "#94a3b8";
        if (connOut) {
          const pwr = classifyPowerTarget(connOut);
          if (pwr === "GND") {
            destLabel = "→ BB −GND";
            destColor = "#334155";
          } else if (pwr === "3V3") {
            destLabel = "→ BB +3V3";
            destColor = "#c2410c";
          } else if (pwr === "5V") {
            destLabel = hasExt5v ? "→ BB +5V*" : "→ BB +5V";
            destColor = "#b91c1c";
          } else if (connOut.to_node && connOut.to_node !== "NODE_MCU") {
            const targetMod = modById.get(connOut.to_node);
            const targetShort = targetMod?.component_code?.includes("RELAY")
              ? "Rơ-le"
              : (targetMod?.instance_label_vi ?? "Module").slice(0, 10);
            destLabel = `→ ${targetShort} ${connOut.to_terminal}`;
            destColor = "#9a3412";
          } else {
            destLabel = `→ ${connOut.to_terminal}`;
            destColor = "#0f766e";
          }
        } else if (connIn) {
          const srcMod = modById.get(connIn.from_node);
          const srcShort = (srcMod?.instance_label_vi ?? "Tải").split(" ").slice(0, 2).join(" ");
          destLabel = `← ${srcShort}`;
          destColor = "#0f766e";
        }
        const portObj = {
          term,
          y: py,
          x: portEdgeX,
          wire,
          colorHex: wire?.color_hex ?? null,
          destLabel,
          destColor,
        };
        box.ports.push(portObj);
        portMap.set(normTerm(term), { x: portEdgeX, y: py, side });
      });
      modPortCoords.set(box.node_id, portMap);
      modBoxes.push(box);
      modBoxMap.set(box.node_id, box);
      cursorY += meta.h + cardGap;
    }
    return cursorY;
  };

  const leftBottom = placeColumn(leftMetas, SC_COLS.leftModX, "left");
  const rightBottom = placeColumn(rightMetas, SC_COLS.rightModX, "right");

  const pinPitch = 28;
  const pinRows = Math.max(leftPins.length, rightPins.length, 4);
  const mcuHeight = Math.max(210, pinRows * pinPitch + 86);
  const mcuBox = { x: SC_COLS.mcuX, y: 124, w: SC_COLS.mcuW, h: mcuHeight };
  /** @type {Map<string, { x: number, y: number, side: string, pin: string }>} */
  const mcuPinCoords = new Map();
  const disabledPins = new Set();

  leftPins.forEach((pin, idx) => {
    const py = mcuBox.y + 62 + idx * pinPitch;
    mcuPinCoords.set(pin, { x: mcuBox.x, y: py, side: "left", pin });
    if (hasExt5v && ["5V", "VCC", "VIN"].includes(normTerm(pin))) disabledPins.add(pin);
  });
  rightPins.forEach((pin, idx) => {
    const py = mcuBox.y + 62 + idx * pinPitch;
    mcuPinCoords.set(pin, { x: mcuBox.x + mcuBox.w, y: py, side: "right", pin });
    if (hasExt5v && ["5V", "VCC", "VIN"].includes(normTerm(pin))) disabledPins.add(pin);
  });

  // Classify signal wires so vertical & under-MCU cross lanes allocate cleanly without collisions
  const mcuSignalWires = wires.filter((w) => {
    if (extModNode && w.from_node === extModNode.node_id) return false;
    if (classifyPowerTarget(w)) return false;
    return !w.to_node || w.to_node === "NODE_MCU";
  });

  const leftGutterQueue = [];
  const rightGutterQueue = [];
  const crossBusWires = [];

  for (const w of mcuSignalWires) {
    const fromBox = modBoxMap.get(w.from_node);
    const pinCoord = mcuPinCoords.get(w.to_terminal);
    const fromSide = fromBox?.side ?? "left";
    const toSide = pinCoord?.side ?? "right";
    if (fromSide === "left" && toSide === "left") {
      leftGutterQueue.push(w);
    } else if (fromSide === "right" && toSide === "right") {
      rightGutterQueue.push(w);
    } else {
      crossBusWires.push(w);
      if (fromSide === "left" || toSide === "left") leftGutterQueue.push(w);
      if (fromSide === "right" || toSide === "right") rightGutterQueue.push(w);
    }
  }

  // Sort gutter queues top-to-bottom by source anchor height for minimal crossings
  const wireStartY = (w) => {
    const p = modPortCoords.get(w.from_node)?.get(normTerm(w.from_terminal));
    return p?.y ?? mcuBox.y + 80;
  };
  leftGutterQueue.sort((a, b) => wireStartY(a) - wireStartY(b));
  rightGutterQueue.sort((a, b) => wireStartY(a) - wireStartY(b));
  crossBusWires.sort((a, b) => wireStartY(a) - wireStartY(b));

  const leftLaneMap = new Map(
    leftGutterQueue.map((w, i) => [w.wire_id, pickLaneX(leftGutterQueue.length, i, SC_COLS.leftGutterMin, SC_COLS.leftGutterMax)]),
  );
  const rightLaneMap = new Map(
    rightGutterQueue.map((w, i) => [w.wire_id, pickLaneX(rightGutterQueue.length, i, SC_COLS.rightGutterMin, SC_COLS.rightGutterMax)]),
  );

  const crossBusTopY = mcuBox.y + mcuBox.h + 20;
  const underYMap = new Map(crossBusWires.map((w, i) => [w.wire_id, crossBusTopY + i * 11]));
  const crossBusBottomY = crossBusTopY + Math.max(0, crossBusWires.length - 1) * 11;

  const extBoxY = Math.max(mcuBox.y + mcuBox.h + 30, crossBusBottomY + (crossBusWires.length > 0 ? 22 : 0));
  const extBox = { x: SC_COLS.mcuX, y: extBoxY, w: SC_COLS.mcuW, h: 72 };
  const extTopTapY = extBox.y + 28;
  const extGndTapY = extBox.y + 52;

  const centerBottom = hasExt5v ? extBox.y + extBox.h + 28 : Math.max(mcuBox.y + mcuBox.h + 24, crossBusBottomY + 24);
  const totalHeight = Math.max(leftBottom + 16, rightBottom + 16, centerBottom, 340);
  const bbBottomY = totalHeight - 16;

  // Build master power feeder trunks connecting MCU & External 5V cleanly into Breadboard rails
  const findMcuPin = (aliases) => {
    for (const a of aliases) {
      for (const [k, v] of mcuPinCoords.entries()) {
        if (normTerm(k) === normTerm(a)) return v;
      }
    }
    return null;
  };

  /** @type {Array<{ id: string, role: string, label: string, color: string, d: string, holes: Array<[number, number]> }>} */
  const feederTrunks = [];
  const bbTopHoleY = bbTopY;
  const sideRiserCount = { left: 0, right: 0 };

  const addTopBusFeeder = (id, role, label, color, topY, mcuPin, railKey) => {
    const lx = SC_COLS.leftBbRails[railKey];
    const rx = SC_COLS.rightBbRails[railKey];
    const holes = [
      [lx, bbTopHoleY],
      [rx, bbTopHoleY],
    ];
    let d = `${buildOrthoPath(
      [
        [lx, bbTopHoleY],
        [lx, topY],
        [rx, topY],
        [rx, bbTopHoleY],
      ],
      4,
    )}`;
    if (mcuPin) {
      const idxOnSide = mcuPin.side === "left" ? sideRiserCount.left++ : sideRiserCount.right++;
      const riserStep = 12 + idxOnSide * 10;
      const fx = mcuPin.side === "left" ? mcuPin.x - riserStep : mcuPin.x + riserStep;
      const branchPath = buildOrthoPath(
        [
          [mcuPin.x, mcuPin.y],
          [fx, mcuPin.y],
          [fx, topY],
        ],
        4,
      );
      d = `${d} ${branchPath}`;
      holes.push([mcuPin.x, mcuPin.y]);
    }
    /** @type {Array<[number, number]>} */
    const typedHoles = holes.map(([hx, hy]) => [Number(hx), Number(hy)]);
    feederTrunks.push({ id, role, label, color, d, holes: typedHoles });
  };

  // Order feeder trunks by pin height so higher MCU pins get inner riser steps (zero exit overlaps)
  const feederCandidates = [];
  if (railUsage.GND || hasExt5v) {
    feederCandidates.push({
      id: "FEED_GND_TOP",
      role: "GND",
      label: "MCU GND → 2 thanh −GND Breadboard",
      color: "#171717",
      topY: 26,
      pin: findMcuPin(["GND"]),
      railKey: "GND",
    });
  }
  if (railUsage["3V3"]) {
    feederCandidates.push({
      id: "FEED_3V3_TOP",
      role: "3V3",
      label: "MCU 3V3 → 2 thanh +3V3 Breadboard",
      color: "#EA580C",
      topY: 42,
      pin: findMcuPin(["3V3", "3.3V"]),
      railKey: "3V3",
    });
  }
  if (!hasExt5v && railUsage["5V"]) {
    feederCandidates.push({
      id: "FEED_5V_TOP",
      role: "5V",
      label: "MCU 5V → 2 thanh +5V Breadboard",
      color: "#DC2626",
      topY: 58,
      pin: findMcuPin(["5V", "VCC", "VIN"]),
      railKey: "5V",
    });
  }
  feederCandidates.sort((a, b) => (a.pin?.y ?? 999) - (b.pin?.y ?? 999));
  for (const fc of feederCandidates) {
    addTopBusFeeder(fc.id, fc.role, fc.label, fc.color, fc.topY, fc.pin, fc.railKey);
  }

  if (hasExt5v) {
    const extPlusD = [
      buildOrthoPath(
        [
          [extBox.x, extTopTapY],
          [SC_COLS.leftBbRails["5V"], extTopTapY],
        ],
        4,
      ),
      buildOrthoPath(
        [
          [extBox.x + extBox.w, extTopTapY],
          [SC_COLS.rightBbRails["5V"], extTopTapY],
        ],
        4,
      ),
    ].join(" ");
    feederTrunks.push({
      id: "FEED_EXT_5V",
      role: "5V",
      label: "Nguồn phụ 5V ngoài → 2 thanh +5V* Breadboard",
      color: "#DC2626",
      d: extPlusD,
      holes: [
        [extBox.x, extTopTapY],
        [extBox.x + extBox.w, extTopTapY],
        [SC_COLS.leftBbRails["5V"], extTopTapY],
        [SC_COLS.rightBbRails["5V"], extTopTapY],
      ],
    });

    const extGndD = [
      buildOrthoPath(
        [
          [extBox.x, extGndTapY],
          [SC_COLS.leftBbRails.GND, extGndTapY],
        ],
        4,
      ),
      buildOrthoPath(
        [
          [extBox.x + extBox.w, extGndTapY],
          [SC_COLS.rightBbRails.GND, extGndTapY],
        ],
        4,
      ),
    ].join(" ");
    feederTrunks.push({
      id: "FEED_EXT_GND",
      role: "GND",
      label: "Chung GND Nguồn phụ ↔ Thanh −GND Breadboard",
      color: "#171717",
      d: extGndD,
      holes: [
        [extBox.x, extGndTapY],
        [extBox.x + extBox.w, extGndTapY],
        [SC_COLS.leftBbRails.GND, extGndTapY],
        [SC_COLS.rightBbRails.GND, extGndTapY],
      ],
    });
  }

  // Route every schematic wire cleanly onto either a Breadboard rail hole, Tap Gap bridge, or Gutter trace
  let gapLoadCountLeft = 0;
  let gapLoadCountRight = 0;

  const routedWires = wires.map((w) => {
    const color = w.color_hex ?? "#0d6e6e";

    // Case 1: Wire originating from PWR_EXT_5V_2A module maps to the bottom center External Supply box
    if (extModNode && w.from_node === extModNode.node_id) {
      const pwr = classifyPowerTarget(w) ?? "5V";
      const tapY = pwr === "GND" ? extGndTapY : extTopTapY;
      const sx = extBox.x;
      const tx = pwr === "GND" ? SC_COLS.leftBbRails.GND : SC_COLS.leftBbRails["5V"];
      const d = buildOrthoPath(
        [
          [sx, tapY],
          [tx, tapY],
        ],
        4,
      );
      return {
        ...w,
        d,
        sx,
        sy: tapY,
        tx,
        ty: tapY,
        kind: "ext",
        powerRole: pwr,
        bridgeSegment: null,
        fromLabel: extModNode.instance_label_vi ?? "Nguồn phụ 5V ngoài",
        toLabel: pwr === "GND" ? "Thanh −GND Breadboard" : "Thanh +5V* Breadboard",
      };
    }

    const fromBox = modBoxMap.get(w.from_node);
    const fromSide = fromBox?.side ?? "left";
    const fromPort = modPortCoords.get(w.from_node)?.get(normTerm(w.from_terminal)) ?? {
      x: fromSide === "left" ? SC_COLS.leftModX + SC_COLS.modW : SC_COLS.rightModX,
      y: (fromBox?.y ?? 120) + 46,
      side: fromSide,
    };
    const sx = fromPort.x;
    const sy = fromPort.y;

    // Case 2: Power or GND jumper straight into same-side Breadboard rail at exact same Y
    const powerTarget = classifyPowerTarget(w);
    if (powerTarget) {
      const targetSide = w.breadboard_side ?? fromSide;
      const bbRails = targetSide === "left" ? SC_COLS.leftBbRails : SC_COLS.rightBbRails;
      const tx = bbRails[powerTarget];
      const ty = sy;
      const d = buildOrthoPath(
        [
          [sx, sy],
          [tx, ty],
        ],
        2,
      );
      const railHuman = powerTarget === "GND" ? "−GND" : powerTarget === "3V3" ? "+3V3" : hasExt5v ? "+5V* (Nguồn ngoài)" : "+5V";
      return {
        ...w,
        d,
        sx,
        sy,
        tx,
        ty,
        kind: "rail",
        powerRole: powerTarget,
        bridgeSegment: null,
        fromLabel: fromBox?.instance_label_vi ?? w.from_node,
        toLabel: w.schematic_to_label ?? `Breadboard (${targetSide === "left" ? "trái" : "phải"}) ${railHuman}`,
      };
    }

    // Case 3: Relay-to-Load wire (Pump/Fan VCC -> Relay NO) inside adjacent Tap Gap
    if (w.to_node && w.to_node !== "NODE_MCU") {
      const toBox = modBoxMap.get(w.to_node);
      const toSide = toBox?.side ?? fromSide;
      const toPort = modPortCoords.get(w.to_node)?.get(normTerm(w.to_terminal)) ?? {
        x: toSide === "left" ? SC_COLS.leftModX + SC_COLS.modW : SC_COLS.rightModX,
        y: (toBox?.y ?? sy + 30) + 46,
        side: toSide,
      };
      const tx = toPort.x;
      const ty = toPort.y;
      if (fromSide === toSide) {
        const idx = fromSide === "left" ? gapLoadCountLeft++ : gapLoadCountRight++;
        const offset = (idx % 3) * 5;
        const laneX = fromSide === "left" ? SC_COLS.leftGapLaneX + offset : SC_COLS.rightGapLaneX - offset;
        const d = buildOrthoPath(
          [
            [sx, sy],
            [laneX, sy],
            [laneX, ty],
            [tx, ty],
          ],
          6,
        );
        return {
          ...w,
          d,
          sx,
          sy,
          tx,
          ty,
          kind: "load",
          powerRole: null,
          bridgeSegment: null,
          fromLabel: fromBox?.instance_label_vi ?? w.from_node,
          toLabel: `${toBox?.instance_label_vi ?? w.to_node} (${w.to_terminal})`,
        };
      }
      const laneL = SC_COLS.leftGutterMin;
      const laneR = SC_COLS.rightGutterMax;
      const midY = crossBusBottomY + 8;
      const d = buildOrthoPath(
        fromSide === "left"
          ? [
              [sx, sy],
              [laneL, sy],
              [laneL, midY],
              [laneR, midY],
              [laneR, ty],
              [tx, ty],
            ]
          : [
              [sx, sy],
              [laneR, sy],
              [laneR, midY],
              [laneL, midY],
              [laneL, ty],
              [tx, ty],
            ],
        6,
      );
      return {
        ...w,
        d,
        sx,
        sy,
        tx,
        ty,
        kind: "load",
        powerRole: null,
        bridgeSegment: null,
        fromLabel: fromBox?.instance_label_vi ?? w.from_node,
        toLabel: `${toBox?.instance_label_vi ?? w.to_node} (${w.to_terminal})`,
      };
    }

    // Case 4: Signal wire jumping OVER side Breadboard -> Signal Gutter -> MCU Pin (same side or under-MCU bus)
    const pinCoord = mcuPinCoords.get(w.to_terminal) ?? { x: mcuBox.x + mcuBox.w, y: mcuBox.y + 80, side: "right" };
    const tx = pinCoord.x;
    const ty = pinCoord.y;
    const toSide = pinCoord.side;

    // White bridge casing span across the Breadboard body so jumper visibly hops over power rails
    const bridgeSegment =
      fromSide === "left"
        ? `M ${SC_COLS.leftBbX - 4} ${sy} L ${SC_COLS.leftBbX + SC_COLS.bbW + 4} ${sy}`
        : `M ${SC_COLS.rightBbX + SC_COLS.bbW + 4} ${sy} L ${SC_COLS.rightBbX - 4} ${sy}`;

    /** @type {Array<[number, number]>} */
    let pts = [];
    if (fromSide === "left" && toSide === "left") {
      const laneX = leftLaneMap.get(w.wire_id) ?? 450;
      pts = [
        [sx, sy],
        [laneX, sy],
        [laneX, ty],
        [tx, ty],
      ];
    } else if (fromSide === "right" && toSide === "right") {
      const laneX = rightLaneMap.get(w.wire_id) ?? 790;
      pts = [
        [sx, sy],
        [laneX, sy],
        [laneX, ty],
        [tx, ty],
      ];
    } else {
      const laneL = leftLaneMap.get(w.wire_id) ?? 442;
      const laneR = rightLaneMap.get(w.wire_id) ?? 798;
      const underY = underYMap.get(w.wire_id) ?? crossBusTopY;
      pts =
        fromSide === "left"
          ? [
              [sx, sy],
              [laneL, sy],
              [laneL, underY],
              [laneR, underY],
              [laneR, ty],
              [tx, ty],
            ]
          : [
              [sx, sy],
              [laneR, sy],
              [laneR, underY],
              [laneL, underY],
              [laneL, ty],
              [tx, ty],
            ];
    }

    return {
      ...w,
      color_hex: color,
      d: buildOrthoPath(pts, 6),
      sx,
      sy,
      tx,
      ty,
      kind: "signal",
      powerRole: null,
      bridgeSegment,
      fromLabel: fromBox?.instance_label_vi ?? w.from_node,
      toLabel: `Chân ${formatSilkscreenPin(w.to_terminal, wiring?.board_node?.silkscreen_map)} (${wiring?.board_node?.title_vi ?? "MCU"})`,
    };
  });

  // Collect Breadboard hole positions where wires tap into each rail
  const bbSocketDots = [];
  for (const w of routedWires) {
    if (w.kind === "rail" || w.kind === "ext") {
      bbSocketDots.push({ id: `bb-${w.wire_id}`, wireId: w.wire_id, x: w.tx, y: w.ty, color: w.color_hex ?? "#0d6e6e", role: w.powerRole });
    }
  }
  for (const t of feederTrunks) {
    for (const [hx, hy] of t.holes) {
      bbSocketDots.push({ id: `feed-${t.id}-${hx}-${hy}`, wireId: null, x: hx, y: hy, color: t.color, role: t.role });
    }
  }

  return {
    totalHeight,
    bbTopY,
    bbBottomY,
    mcuBox,
    extBox,
    hasExt5v,
    leftPins,
    rightPins,
    disabledPins,
    mcuPinCoords,
    modBoxes,
    routedWires,
    feederTrunks,
    railUsage,
    bbSocketDots,
  };
}

/**
 * Renders one Left or Right Breadboard shared power rail strip (`−GND`, `+3V3`, `+5V`).
 * @param {{ side: "left" | "right", bbTopY: number, bbBottomY: number, hasExt5v: boolean, activePowerRole: string | null, isDark?: boolean }} props
 */
function BreadboardRailStrip({ side, bbTopY, bbBottomY, hasExt5v, activePowerRole, isDark = false }) {
  const x = side === "left" ? SC_COLS.leftBbX : SC_COLS.rightBbX;
  const rails = side === "left" ? SC_COLS.leftBbRails : SC_COLS.rightBbRails;
  const railStartY = bbTopY + 48;
  const railEndY = bbBottomY - 6;
  const specs = [
    { key: "GND", title: "−GND", x: rails.GND, color: isDark ? "#e2e8f0" : "#1e293b", stripe: isDark ? "#94a3b8" : "#171717" },
    { key: "3V3", title: "+3V3", x: rails["3V3"], color: isDark ? "#fb923c" : "#c2410c", stripe: "#ea580c" },
    { key: "5V", title: hasExt5v ? "+5V*" : "+5V", x: rails["5V"], color: isDark ? "#f87171" : "#b91c1c", stripe: "#dc2626" },
  ];
  const socketYs = [];
  for (let sy = railStartY + 12; sy < railEndY - 8; sy += 20) socketYs.push(sy);

  return (
    <g>
      <rect
        x={x}
        y={bbTopY}
        width={SC_COLS.bbW}
        height={bbBottomY - bbTopY}
        rx="8"
        fill={isDark ? "#112226" : "#fbf9f2"}
        stroke={isDark ? "#284c52" : "#cbd5e1"}
        strokeWidth="1.5"
      />
      <rect x={x + 4} y={bbTopY + 8} width={SC_COLS.bbW - 8} height={36} rx="5" fill={isDark ? "#183035" : "#e2e8f0"} />
      <text
        x={x + SC_COLS.bbW / 2}
        y={bbTopY + 21}
        textAnchor="middle"
        fill={isDark ? "#cbd5e1" : "#334155"}
        fontSize="8.5"
        fontWeight="700"
      >
        {side === "left" ? "BREADBOARD TRÁI" : "BREADBOARD PHẢI"}
      </text>
      {specs.map((r) => {
        const isLit = activePowerRole === r.key;
        return (
          <g key={`${side}-${r.key}`}>
            <text
              x={r.x}
              y={bbTopY + 37}
              textAnchor="middle"
              fill={r.color}
              fontSize="8.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {r.title}
            </text>
            <line
              x1={r.x}
              y1={railStartY}
              x2={r.x}
              y2={railEndY}
              stroke={r.stripe}
              strokeWidth={isLit ? 3.2 : 2}
              strokeOpacity={isLit ? 0.92 : 0.34}
              strokeLinecap="round"
            />
            {socketYs.map((sy) => (
              <rect
                key={`${side}-${r.key}-${sy}`}
                x={r.x - 2}
                y={sy - 2}
                width="4"
                height="4"
                rx="1"
                fill={isDark ? "#244349" : "#d6d3c9"}
              />
            ))}
          </g>
        );
      })}
    </g>
  );
}

/**
 * Returns practical physical wiring & calibration guidance for a module type.
 * @param {string} componentCode
 * @returns {string}
 */
function getModuleWiringTip(componentCode) {
  const code = String(componentCode ?? "");
  if (["SEN_RAIN", "SEN_LDR_LIGHT", "SEN_FLAME", "SEN_IR_OBSTACLE", "SEN_MQ2", "SEN_SOIL_MOISTURE"].includes(code)) {
    return "Dùng tua-vít xoay biến trở màu xanh trên module LM393 để chỉnh ngưỡng kích hoạt chân DO sao cho đèn LED báo trạng thái bật/tắt đúng lúc thử thực tế.";
  }
  if (code === "ACT_RELAY_1CH") {
    return "Đấu nối tiếp tải (Bơm/Quạt) qua domino bắt vít COM và NO (thường mở). Nếu rơ-le đóng ngược khi vừa bật điện, đổi #define RELAY_MUC_BAT ở đầu code từ HIGH sang LOW.";
  }
  if (code === "COM_RFID_RC522") {
    return "Cảnh báo điện áp 3.3V: chỉ cấp nguồn vào thanh +3V3 trên breadboard (tuyệt đối không cắm 5V kẻo cháy chip RC522). Kiểm tra chắc chắn cả 5 dây SPI.";
  }
  if (code === "DSP_LCD_1602_I2C") {
    return "Nếu màn hình sáng đèn nền nhưng chỉ hiện ô vuông trắng, hãy vặn biến trở xanh mặt sau module I2C để chỉnh độ tương phản; thử đổi 0x27 sang 0x3F nếu chưa thấy chữ.";
  }
  if (["ACT_SERVO_SG90", "ACT_PUMP_MINI_5V", "ACT_FAN_DC_5V"].includes(code)) {
    return "Lấy nguồn dương (+) từ Nguồn phụ 5V ngoài (thanh +5V*) để tránh sụt áp làm reset MCU, và nhớ nối chung dây GND với vi điều khiển.";
  }
  if (code === "SEN_DHT11" || code === "SEN_DHT22") {
    return "Không rút/cắm nóng cảm biến khi đang cấp nguồn USB; trong firmware chỉ đọc mỗi 2 giây để tránh trả về NaN.";
  }
  return "Kiểm tra đúng chiều cực nguồn VCC/GND trên thanh breadboard trước khi cắm cáp USB nạp code.";
}

/**
 * Adjusts module port destination text colors for dark PCB canvas readability.
 * @param {string | undefined} color
 * @param {boolean} isDark
 * @returns {string}
 */
function adaptPortDestColor(color, isDark) {
  if (!isDark) return color ?? "#475569";
  switch (color) {
    case "#334155":
      return "#cbd5e1";
    case "#0f766e":
      return "#5eead4";
    case "#b91c1c":
      return "#fca5a5";
    case "#c2410c":
    case "#9a3412":
      return "#fdba74";
    case "#94a3b8":
      return "#64748b";
    default:
      return "#94a3b8";
  }
}

function useTouchDevice() {
  const [touch, setTouch] = useState(() => Boolean(typeof window !== "undefined" && window.matchMedia?.("(hover: none)")?.matches));
  useEffect(() => {
    const mq = window.matchMedia?.("(hover: none)");
    if (!mq) return undefined;
    const sync = () => setTouch(Boolean(mq.matches));
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return touch;
}

/**
 * Interactive 2D Breadboard + Hub-and-Spoke SVG Wiring Schematic showing every module's exact port pins,
 * Left/Right Breadboard power rails, MCU pins, external 5V rail, zoom/fullscreen/PNG export, pinout popover, and step focus bar.
 * @param {{
 *   wiring: any,
 *   activeWireId: string | null,
 *   onSelectWire?: (wireId: string | null) => void,
 *   onPinWire?: (wireId: string | null) => void,
 *   diff?: any,
 *   checklist?: any[],
 *   progress?: Record<string, boolean>,
 *   onToggleStep?: (step: any, ev: any, nextPinWireId?: string | null) => void | Promise<void>,
 *   stepFocusMode?: boolean,
 *   onToggleStepFocusMode?: () => void,
 *   versionNumber?: number,
 *   isDark?: boolean,
 * }} props
 */
function WiringSchematicSvg({
  wiring,
  activeWireId,
  onSelectWire,
  onPinWire,
  diff = null,
  checklist = [],
  progress = {},
  onToggleStep,
  stepFocusMode = false,
  onToggleStepFocusMode,
  versionNumber = 1,
  isDark = false,
}) {
  const isTouch = useTouchDevice();
  const [hoverWireId, setHoverWireId] = useState(null);
  const [focusedModId, setFocusedModId] = useState(null);
  const [selectedModId, setSelectedModId] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [diffOnlyMode, setDiffOnlyMode] = useState(false);
  const [stepFocusIdx, setStepFocusIdx] = useState(0);
  const svgRef = useRef(/** @type {SVGSVGElement | null} */ (null));
  const layout = useMemo(() => buildSchematicLayout(wiring), [wiring]);
  const silkMap = wiring?.board_node?.silkscreen_map ?? {};
  const formatMcuPin = (pin) => formatSilkscreenPin(pin, silkMap);

  const selectedModInfo = useMemo(
    () => (selectedModId ? (layout.modBoxes.find((m) => m.node_id === selectedModId) ?? null) : null),
    [layout.modBoxes, selectedModId],
  );

  const diffAddedWireIds = useMemo(() => {
    const set = new Set();
    const addedList = Array.isArray(diff?.wires_added) ? diff.wires_added : [];
    const addedCompCodes = new Set((diff?.added_components ?? []).map((c) => c.component_code));
    if (addedList.length === 0 && addedCompCodes.size === 0) return set;
    for (const w of layout.routedWires) {
      const exact = `${w.from_terminal} → ${w.to_terminal} (${w.color_name_vi})`;
      const prefix = `${w.from_terminal} → ${w.to_terminal}`;
      if (addedList.some((s) => s === exact || String(s).startsWith(prefix))) {
        set.add(w.wire_id);
      } else if (addedList.length === 0) {
        const fromMod = layout.modBoxes.find((m) => m.node_id === w.from_node);
        if (fromMod && addedCompCodes.has(fromMod.component_code)) set.add(w.wire_id);
      }
    }
    return set;
  }, [diff, layout.routedWires, layout.modBoxes]);

  const effectiveWireId = hoverWireId ?? activeWireId;
  const activeWire = useMemo(
    () => layout.routedWires.find((w) => w.wire_id === effectiveWireId) ?? null,
    [layout.routedWires, effectiveWireId],
  );
  const activeTrunk = useMemo(
    () => (activeWire ? null : (layout.feederTrunks.find((t) => t.id === effectiveWireId) ?? null)),
    [layout.feederTrunks, activeWire, effectiveWireId],
  );
  const activePowerRole = activeWire?.powerRole ?? activeTrunk?.role ?? null;
  const hasFilter = Boolean(effectiveWireId || focusedModId || diffOnlyMode);
  const isWireHighlighted = (w) => {
    if (effectiveWireId) return effectiveWireId === w.wire_id;
    if (focusedModId) return w.from_node === focusedModId || w.to_node === focusedModId;
    if (diffOnlyMode) return diffAddedWireIds.has(w.wire_id);
    return false;
  };

  useEffect(() => {
    if (!fullscreen) return undefined;
    const onKey = (ev) => {
      if (ev.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const findWireId = (ev) => {
      const target = ev.target instanceof Element ? ev.target.closest("[data-wire-id]") : null;
      return target ? target.getAttribute("data-wire-id") : null;
    };
    const handleOver = (ev) => {
      const id = findWireId(ev);
      if (id) setHoverWireId(id);
    };
    const handleOut = (ev) => {
      const next = ev.relatedTarget instanceof Element ? ev.relatedTarget.closest("[data-wire-id]") : null;
      if (!next) setHoverWireId(null);
    };
    const handleClick = (ev) => {
      const id = findWireId(ev);
      if (id && onSelectWire) {
        onSelectWire(id);
        return;
      }
      const modHeaderEl = ev.target instanceof Element ? ev.target.closest("[data-mod-header-id]") : null;
      if (modHeaderEl) {
        const modId = modHeaderEl.getAttribute("data-mod-header-id");
        if (modId) setSelectedModId((cur) => (cur === modId ? null : modId));
      }
    };
    svg.addEventListener("mouseover", handleOver);
    svg.addEventListener("mouseout", handleOut);
    svg.addEventListener("click", handleClick);
    return () => {
      svg.removeEventListener("mouseover", handleOver);
      svg.removeEventListener("mouseout", handleOut);
      svg.removeEventListener("click", handleClick);
    };
  }, [onSelectWire]);

  const handleExportPng = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    try {
      const clone = /** @type {SVGSVGElement} */ (svgEl.cloneNode(true));
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(SCHEMATIC_VIEW_W));
      clone.setAttribute("height", String(layout.totalHeight));
      const serialized = new XMLSerializer().serializeToString(clone);
      const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const scale = 2;
        const canvas = document.createElement("canvas");
        canvas.width = SCHEMATIC_VIEW_W * scale;
        canvas.height = layout.totalHeight * scale;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = isDark ? "#0b181b" : "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((pngBlob) => {
            if (pngBlob) {
              const pngUrl = URL.createObjectURL(pngBlob);
              const a = document.createElement("a");
              a.href = pngUrl;
              a.download = `so-do-mach-v${versionNumber}.png`;
              a.click();
              URL.revokeObjectURL(pngUrl);
              toast(`Đã tải ảnh so-do-mach-v${versionNumber}.png`);
            }
          }, "image/png");
        }
        URL.revokeObjectURL(url);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        toast("Không thể xuất ảnh PNG từ sơ đồ SVG.");
      };
      img.src = url;
    } catch {
      toast("Không thể xuất ảnh PNG từ sơ đồ SVG.");
    }
  };

  const safeStepIdx = checklist.length > 0 ? Math.min(Math.max(0, stepFocusIdx), checklist.length - 1) : 0;
  const focusStep = checklist[safeStepIdx] ?? null;
  const focusWire = focusStep ? (wiring?.wires ?? []).find((x) => x.wire_id === focusStep.wire_id) : null;

  return (
    <div className={fullscreen ? "schematic-fullscreen" : undefined} style={{ display: "grid", gap: "8px", alignContent: "start" }}>
      <div className="schematic-toolbar" role="toolbar" aria-label="Công cụ sơ đồ nối dây 2D">
        <div className="row-actions" style={{ flexWrap: "wrap", gap: "6px" }}>
          <button type="button" className={`btn quiet sm ${zoom === 0.75 ? "primary" : ""}`} onClick={() => setZoom(0.75)}>
            Thu nhỏ (-)
          </button>
          <button type="button" className={`btn quiet sm ${zoom === 1 ? "primary" : ""}`} onClick={() => setZoom(1)}>
            100%
          </button>
          <button
            type="button"
            className={`btn quiet sm ${zoom > 1 ? "primary" : ""}`}
            onClick={() => setZoom((z) => (z === 1.35 ? 1.7 : 1.35))}
          >
            Phóng to (+)
          </button>
          <button type="button" className="btn quiet sm" aria-pressed={fullscreen} onClick={() => setFullscreen((f) => !f)}>
            {fullscreen ? "✕ Thu nhỏ" : "Toàn màn hình"}
          </button>
          <button type="button" className="btn quiet sm" onClick={handleExportPng}>
            Tải ảnh PNG
          </button>
        </div>

        <div className="row-actions" style={{ flexWrap: "wrap", gap: "6px" }}>
          {diff && (
            <>
              <span className="tag status-info">
                So với v{diff.compared_to_version}: +{diff.wires_added?.length ?? 0} dây mới
              </span>
              <button
                type="button"
                className={`btn quiet sm ${diffOnlyMode ? "primary" : ""}`}
                aria-pressed={diffOnlyMode}
                onClick={() => {
                  const next = !diffOnlyMode;
                  setDiffOnlyMode(next);
                  if (next) {
                    if (onSelectWire) onSelectWire(null);
                    setFocusedModId(null);
                  }
                }}
              >
                Chỉ sáng dây mới đổi
              </button>
            </>
          )}
          {checklist.length > 0 && onToggleStepFocusMode && (
            <button
              type="button"
              className={`btn quiet sm ${stepFocusMode ? "primary" : ""}`}
              aria-pressed={stepFocusMode}
              onClick={onToggleStepFocusMode}
            >
              Chế độ Cắm từng dây
            </button>
          )}
        </div>
      </div>

      <div className={`wire-inspector-bar ${activeWire || activeTrunk || focusedModId || diffOnlyMode ? "lit" : ""}`}>
        {activeWire ? (
          <div className="wire-inspector-main">
            <span className="wire-swatch" style={{ background: activeWire.color_hex ?? "#0d6e6e" }} />
            <span>
              <strong>{activeWire.fromLabel}</strong> <code className="mono">(chân {activeWire.from_terminal})</code> ━━▶{" "}
              <strong>{activeWire.toLabel}</strong>
              <span className="muted"> · Dây {activeWire.color_name_vi ?? "tín hiệu"}</span>
            </span>
          </div>
        ) : activeTrunk ? (
          <div className="wire-inspector-main">
            <span className="wire-swatch" style={{ background: activeTrunk.color ?? "#0d6e6e" }} />
            <span>
              <strong>Đường cấp nguồn chung:</strong> {activeTrunk.label}
            </span>
          </div>
        ) : focusedModId ? (
          <div className="wire-inspector-main">
            <span>
              Đang soi toàn bộ dây của{" "}
              <strong>{layout.modBoxes.find((m) => m.node_id === focusedModId)?.instance_label_vi ?? focusedModId}</strong>
            </span>
          </div>
        ) : diffOnlyMode ? (
          <div className="wire-inspector-main">
            <span>
              Đang làm sáng <strong>{diffAddedWireIds.size} dây mới đổi</strong> so với phiên bản v{diff?.compared_to_version}.
            </span>
          </div>
        ) : (
          <span className="muted">
            Mỗi ô linh kiện đã ghi đủ chân cắm (<code>VCC, GND, AO, DATA, IN, COM, NO</code>).{" "}
            {isTouch ? "Chạm vào dây" : "Rê chuột / bấm vào dây"} để ghim sáng, hoặc bấm tên linh kiện để xem sơ đồ chân.
          </span>
        )}
        {(activeWireId || focusedModId || diffOnlyMode) && (
          <button
            type="button"
            className="btn quiet sm"
            onClick={() => {
              if (onSelectWire) onSelectWire(null);
              setFocusedModId(null);
              setDiffOnlyMode(false);
            }}
          >
            Xem tất cả dây
          </button>
        )}
      </div>

      {layout.modBoxes.length > 0 && (
        <section className="mod-focus-row" aria-label="Lọc dây theo từng linh kiện">
          <button
            type="button"
            className={`mod-focus-pill ${!focusedModId && !activeWireId && !diffOnlyMode ? "active" : ""}`}
            onClick={() => {
              setFocusedModId(null);
              setDiffOnlyMode(false);
              if (onSelectWire) onSelectWire(null);
            }}
          >
            Tất cả ({layout.routedWires.length} dây)
          </button>
          {layout.modBoxes.map((m) => (
            <button
              key={`pill-${m.node_id}`}
              type="button"
              className={`mod-focus-pill ${focusedModId === m.node_id ? "active" : ""}`}
              onClick={() => {
                if (onSelectWire) onSelectWire(null);
                setDiffOnlyMode(false);
                setFocusedModId((cur) => (cur === m.node_id ? null : m.node_id));
              }}
            >
              {(m.instance_label_vi ?? m.component_code).split("(")[0].trim()}
            </button>
          ))}
        </section>
      )}

      {selectedModInfo && (
        <section className="pinout-popover" aria-label="Chi tiết sơ đồ chân linh kiện">
          <div className="fn-head" style={{ gap: "8px" }}>
            <div>
              <strong>{selectedModInfo.instance_label_vi ?? selectedModInfo.component_code}</strong>{" "}
              <span className="tag mono">{selectedModInfo.component_code}</span>
            </div>
            <button type="button" className="btn quiet sm" onClick={() => setSelectedModId(null)}>
              ✕ Đóng
            </button>
          </div>
          <div className="chip-row">
            {selectedModInfo.ports.map((p) => (
              <span key={`${selectedModInfo.node_id}-pop-${p.term}`} className="tag mono">
                {p.term} {p.destLabel}
              </span>
            ))}
          </div>
          <small className="muted">
            <strong>Mẹo cắm dây thực tế:</strong> {getModuleWiringTip(selectedModInfo.component_code)}
          </small>
        </section>
      )}

      <div className="schematic-box">
        <svg
          ref={svgRef}
          className="schematic-svg"
          viewBox={`0 0 ${SCHEMATIC_VIEW_W} ${layout.totalHeight}`}
          style={{ width: `${Math.round(zoom * 100)}%`, minWidth: `${Math.round(820 * zoom)}px` }}
          role="img"
          aria-label="Sơ đồ nối dây 2D có Breadboard và nhãn chân chi tiết IOT102"
        >
          <title>Sơ đồ nối dây 2D qua Breadboard và ghi rõ cổng linh kiện IOT102</title>
          <defs>
            <pattern id="pcb-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke={isDark ? "#1a3338" : "#e7ece9"} strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect x="0" y="0" width={SCHEMATIC_VIEW_W} height={layout.totalHeight} fill={isDark ? "#0b181b" : "#ffffff"} rx="8" />
          <rect x="0" y="0" width={SCHEMATIC_VIEW_W} height={layout.totalHeight} fill="url(#pcb-grid)" rx="8" />

          {/* Left & Right Breadboard Power Rail Strips */}
          <BreadboardRailStrip
            side="left"
            bbTopY={layout.bbTopY}
            bbBottomY={layout.bbBottomY}
            hasExt5v={layout.hasExt5v}
            activePowerRole={activePowerRole}
            isDark={isDark}
          />
          <BreadboardRailStrip
            side="right"
            bbTopY={layout.bbTopY}
            bbBottomY={layout.bbBottomY}
            hasExt5v={layout.hasExt5v}
            activePowerRole={activePowerRole}
            isDark={isDark}
          />

          {/* Master Power Feeders (Top MCU -> Breadboards & Bottom External 5V -> Breadboards) */}
          {layout.feederTrunks.map((trunk) => {
            const isExactTrunk = effectiveWireId === trunk.id;
            const isMatchingRail = isExactTrunk || Boolean(activePowerRole && activePowerRole === trunk.role);
            const trunkColor = isDark && trunk.role === "GND" ? "#94a3b8" : trunk.color;
            return (
              <path
                key={trunk.id}
                d={trunk.d}
                fill="none"
                stroke={trunkColor}
                strokeWidth={isExactTrunk ? 4.4 : isMatchingRail ? 3.5 : 2.1}
                strokeOpacity={(activeWire || activeTrunk) && !isMatchingRail ? 0.25 : 0.92}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {/* MCU Center Hub */}
          <rect
            x={layout.mcuBox.x}
            y={layout.mcuBox.y}
            width={layout.mcuBox.w}
            height={layout.mcuBox.h}
            rx="10"
            fill="#0d6e6e"
            stroke="#084c4c"
            strokeWidth="2"
          />
          <rect
            x={layout.mcuBox.x + layout.mcuBox.w / 2 - 22}
            y={layout.mcuBox.y - 4}
            width="44"
            height="9"
            rx="2"
            fill="#cbd5e1"
            stroke="#475569"
            strokeWidth="1"
          />
          <text
            x={layout.mcuBox.x + layout.mcuBox.w / 2}
            y={layout.mcuBox.y + 24}
            textAnchor="middle"
            fill="#ffffff"
            fontSize="12"
            fontWeight="700"
          >
            {wiring?.board_node?.title_vi ?? "Mạch vi điều khiển"}
          </text>
          <text x={layout.mcuBox.x + layout.mcuBox.w / 2} y={layout.mcuBox.y + 40} textAnchor="middle" fill="#ccfbf1" fontSize="9.5">
            {layout.hasExt5v ? "USB chỉ nạp code & cấp 3V3/GND" : "Cấp nguồn qua Breadboard & chân GPIO"}
          </text>
          <line
            x1={layout.mcuBox.x + 12}
            y1={layout.mcuBox.y + 48}
            x2={layout.mcuBox.x + layout.mcuBox.w - 12}
            y2={layout.mcuBox.y + 48}
            stroke="#14b8a6"
            strokeOpacity="0.45"
          />

          {/* Left MCU Pins */}
          {layout.leftPins.map((pin) => {
            const c = layout.mcuPinCoords.get(pin);
            const isDisabled = layout.disabledPins.has(pin);
            return (
              <g key={`L-${pin}`}>
                <circle cx={c.x} cy={c.y} r="4.2" fill={isDisabled ? "#94a3b8" : "#fbbf24"} stroke="#084c4c" strokeWidth="1.2" />
                <text
                  x={c.x + 10}
                  y={c.y + 3.5}
                  fill={isDisabled ? "#99f6e4" : "#ffffff"}
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatMcuPin(pin)}
                  {isDisabled ? " (ngắt)" : ""}
                </text>
              </g>
            );
          })}

          {/* Right MCU Pins */}
          {layout.rightPins.map((pin) => {
            const c = layout.mcuPinCoords.get(pin);
            const isDisabled = layout.disabledPins.has(pin);
            return (
              <g key={`R-${pin}`}>
                <circle cx={c.x} cy={c.y} r="4.2" fill={isDisabled ? "#94a3b8" : "#fbbf24"} stroke="#084c4c" strokeWidth="1.2" />
                <text
                  x={c.x - 10}
                  y={c.y + 3.5}
                  textAnchor="end"
                  fill={isDisabled ? "#99f6e4" : "#ffffff"}
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {isDisabled ? "(ngắt) " : ""}
                  {formatMcuPin(pin)}
                </text>
              </g>
            );
          })}

          {/* External 5V Supply Box if needed (BR-05) */}
          {layout.hasExt5v && (
            <g>
              <rect
                x={layout.extBox.x}
                y={layout.extBox.y}
                width={layout.extBox.w}
                height={layout.extBox.h}
                rx="8"
                fill="#7c2d12"
                stroke="#c2410c"
                strokeWidth="1.6"
              />
              <text
                x={layout.extBox.x + layout.extBox.w / 2}
                y={layout.extBox.y + 18}
                textAnchor="middle"
                fill="#ffffff"
                fontSize="11"
                fontWeight="700"
              >
                Nguồn phụ 5V ngoài (Adapter / Pin 5V-2A)
              </text>
              <text
                x={layout.extBox.x + 12}
                y={layout.extBox.y + 32}
                fill="#fecaca"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                +5V*
              </text>
              <text x={layout.extBox.x + layout.extBox.w / 2} y={layout.extBox.y + 32} textAnchor="middle" fill="#fed7aa" fontSize="9.5">
                Cấp sang 2 thanh +5V* Breadboard
              </text>
              <text
                x={layout.extBox.x + layout.extBox.w - 12}
                y={layout.extBox.y + 32}
                textAnchor="end"
                fill="#fecaca"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                +5V*
              </text>
              <text
                x={layout.extBox.x + 12}
                y={layout.extBox.y + 56}
                fill="#e2e8f0"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                −GND
              </text>
              <text x={layout.extBox.x + layout.extBox.w / 2} y={layout.extBox.y + 56} textAnchor="middle" fill="#fed7aa" fontSize="9.5">
                Nối chung GND với ESP/Arduino
              </text>
              <text
                x={layout.extBox.x + layout.extBox.w - 12}
                y={layout.extBox.y + 56}
                textAnchor="end"
                fill="#e2e8f0"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                −GND
              </text>
            </g>
          )}

          {/* Peripheral Module Cards with Explicit Terminal Ports */}
          {layout.modBoxes.map((m) => {
            const isCardFocused = focusedModId === m.node_id || selectedModId === m.node_id;
            return (
              <g key={m.node_id}>
                <rect
                  x={m.x}
                  y={m.y}
                  width={m.w}
                  height={m.h}
                  rx="8"
                  fill={isDark ? "#102125" : "#ffffff"}
                  stroke={isCardFocused ? "#14b8a6" : isDark ? "#2b4b52" : "#94a3b8"}
                  strokeWidth={isCardFocused ? 2.4 : 1.5}
                />
                <g data-mod-header-id={m.node_id} style={{ cursor: "pointer" }}>
                  <path
                    d={`M ${m.x + 8} ${m.y} H ${m.x + m.w - 8} Q ${m.x + m.w} ${m.y} ${m.x + m.w} ${m.y + 8} V ${m.y + m.headerH} H ${m.x} V ${m.y + 8} Q ${m.x} ${m.y} ${m.x + 8} ${m.y} Z`}
                    fill={isCardFocused ? (isDark ? "#133a3d" : "#f0fdfa") : isDark ? "#162d32" : "#f8fafc"}
                  />
                  <line
                    x1={m.x}
                    y1={m.y + m.headerH}
                    x2={m.x + m.w}
                    y2={m.y + m.headerH}
                    stroke={isDark ? "#234248" : "#e2e8f0"}
                    strokeWidth="1"
                  />
                  <title>
                    {m.instance_label_vi}
                    {m.component_code ? ` (Mã kho: ${m.component_code})` : ""} — Bấm để xem sơ đồ chân
                  </title>
                  <text x={m.x + 11} y={m.y + 18} fill={isDark ? "#f1f5f9" : "#0f172a"} fontSize="11" fontWeight="700">
                    {m.titleLines[0]}
                  </text>
                  {m.titleLines[1] && (
                    <text x={m.x + 11} y={m.y + 33} fill={isDark ? "#f1f5f9" : "#0f172a"} fontSize="11" fontWeight="700">
                      {m.titleLines[1]}
                    </text>
                  )}
                </g>

                {m.ports.map((p) => {
                  const isLit = Boolean(p.wire && isWireHighlighted(p.wire));
                  const isLeft = m.side === "left";
                  const pinTextX = isLeft ? m.x + m.w - 11 : m.x + 11;
                  const destTextX = isLeft ? m.x + 11 : m.x + m.w - 11;
                  const rowY = p.y - m.rowH / 2;
                  return (
                    <g
                      key={`${m.node_id}-${p.term}`}
                      data-wire-id={p.wire ? p.wire.wire_id : undefined}
                      className={p.wire ? "schematic-port-row interactive" : "schematic-port-row"}
                    >
                      {isLit && (
                        <rect x={m.x + 3} y={rowY + 1} width={m.w - 6} height={m.rowH - 2} rx="4" fill={isDark ? "#134e4a" : "#ccfbf1"} />
                      )}
                      <text
                        x={pinTextX}
                        y={p.y + 3.5}
                        textAnchor={isLeft ? "end" : "start"}
                        fill={p.wire ? (isDark ? "#f1f5f9" : "#0f172a") : isDark ? "#64748b" : "#94a3b8"}
                        fontSize="10.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {p.term}
                      </text>
                      <text
                        x={destTextX}
                        y={p.y + 3.5}
                        textAnchor={isLeft ? "start" : "end"}
                        fill={adaptPortDestColor(p.destColor, isDark)}
                        fontSize="9.5"
                        fontWeight={p.wire ? "600" : "400"}
                      >
                        {p.destLabel}
                      </text>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={p.wire ? 4.3 : 3.4}
                        fill={p.colorHex ?? (isDark ? "#1e293b" : "#ffffff")}
                        stroke={p.wire ? (isDark ? "#0b181b" : "#ffffff") : isDark ? "#334155" : "#cbd5e1"}
                        strokeWidth="1.4"
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Routed Color Wires (drawn after cards so solder halos & jumper bridges pop clearly) */}
          {layout.routedWires.map((w) => {
            const isLit = isWireHighlighted(w);
            const isDim = hasFilter && !isLit;
            const rawColor = w.color_hex ?? "#0d6e6e";
            const strokeColor = isDark && (w.powerRole === "GND" || /^#(0|1|2)[0-9a-f]{5}$/i.test(rawColor)) ? "#94a3b8" : rawColor;
            return (
              <g key={w.wire_id} data-wire-id={w.wire_id} className="schematic-wire-hit">
                {w.bridgeSegment && !isDim && (
                  <path
                    d={w.bridgeSegment}
                    fill="none"
                    stroke={isDark ? "#0b181b" : "#fbf9f2"}
                    strokeWidth={isLit ? 7.5 : 5.5}
                    strokeLinecap="round"
                  />
                )}
                <path d={w.d} fill="none" stroke="transparent" strokeWidth="11" strokeLinecap="round" />
                <path
                  d={w.d}
                  className={`wire-path ${isLit ? "lit" : isDim ? "dim" : ""}`}
                  stroke={strokeColor}
                  strokeWidth={isLit ? 4.2 : 2.2}
                />
                <circle
                  cx={w.sx}
                  cy={w.sy}
                  r={isLit ? 4.5 : 3.2}
                  fill={strokeColor}
                  stroke={isDark ? "#0b181b" : "#ffffff"}
                  strokeWidth="1"
                />
                <circle
                  cx={w.tx}
                  cy={w.ty}
                  r={isLit ? 4.5 : 3.2}
                  fill={strokeColor}
                  stroke={isDark ? "#0b181b" : "#ffffff"}
                  strokeWidth="1"
                />
              </g>
            );
          })}

          {/* Crisp Breadboard Rail Socket Dots on top */}
          {layout.bbSocketDots.map((dot) => {
            const matchingWire = dot.wireId ? layout.routedWires.find((rw) => rw.wire_id === dot.wireId) : null;
            const isHighlighted =
              Boolean(matchingWire && isWireHighlighted(matchingWire)) ||
              Boolean(!dot.wireId && activePowerRole && activePowerRole === dot.role);
            const dotColor = isDark && dot.role === "GND" ? "#94a3b8" : dot.color;
            return (
              <circle
                key={dot.id}
                cx={dot.x}
                cy={dot.y}
                r={isHighlighted ? 5 : 3.6}
                fill={dotColor}
                stroke={isDark ? "#0b181b" : "#ffffff"}
                strokeWidth="1.2"
                pointerEvents="none"
              />
            );
          })}
        </svg>
      </div>

      {stepFocusMode && focusStep && (
        <section className="step-focus-bar" aria-label="Thanh hướng dẫn cắm từng dây">
          <div style={{ display: "grid", gap: "3px", flex: "1 1 260px" }}>
            <small className="muted">
              <span className="wire-swatch" style={{ background: focusStep.color_hex ?? focusWire?.color_hex ?? "#0d6e6e" }} />
              Bước {safeStepIdx + 1}/{checklist.length} · {progress?.[focusStep.step_id] ? "Đã cắm ✓" : "Đang cắm"}
            </small>
            <strong style={{ fontSize: "13.5px" }}>{focusStep.instruction_vi}</strong>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn quiet sm"
              disabled={safeStepIdx <= 0}
              onClick={() => {
                const prevIdx = Math.max(0, safeStepIdx - 1);
                setStepFocusIdx(prevIdx);
                if (checklist[prevIdx]?.wire_id && onPinWire) onPinWire(checklist[prevIdx].wire_id);
              }}
            >
              ← Trước
            </button>
            <button
              type="button"
              className="btn primary sm"
              onClick={async (ev) => {
                const nextIdx = Math.min(checklist.length - 1, safeStepIdx + 1);
                const nextStep = checklist[nextIdx];
                const nextWireId = nextIdx !== safeStepIdx ? nextStep?.wire_id : focusStep.wire_id;
                if (!progress?.[focusStep.step_id] && onToggleStep) {
                  await onToggleStep(focusStep, ev, nextWireId);
                } else if (nextWireId && onPinWire) {
                  onPinWire(nextWireId);
                }
                if (nextIdx !== safeStepIdx) {
                  setStepFocusIdx(nextIdx);
                }
              }}
            >
              {safeStepIdx < checklist.length - 1 ? "✓ Đã cắm · Tiếp theo →" : "✓ Đã cắm xong bước cuối"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

/**
 * Auto-builds the wire color legend strictly from the wire colors active in this schematic,
 * ensuring purple/green/teal/pink signal wires never go unlisted and Breadboard rail rules are clear.
 * @param {{ wiring: any }} props
 */
function WireColorLegend({ wiring }) {
  const legendItems = useMemo(() => {
    const wires = Array.isArray(wiring?.wires) ? wiring.wires : [];
    const hasExt5v =
      wires.some((w) => w.to_terminal === "EXT_5V" || w.wire_role === "EXT_5V") ||
      (Array.isArray(wiring?.module_nodes) && wiring.module_nodes.some((m) => m.component_code === "PWR_EXT_5V_2A"));
    const byColor = new Map();
    const order = [];

    const ensure = (hex, nameVi) => {
      const key = String(hex ?? "#0d6e6e").toUpperCase();
      if (!byColor.has(key)) {
        const item = { hex: key, nameVi: nameVi ?? "Tín hiệu", labels: new Set(), powerRole: null };
        byColor.set(key, item);
        order.push(item);
      }
      return byColor.get(key);
    };

    for (const w of wires) {
      const pwr = classifyPowerTarget(w);
      const item = ensure(w.color_hex, w.color_name_vi);
      if (pwr === "GND") {
        item.powerRole = "GND";
        item.nameVi = "Đen";
        item.labels.add("GND chung (nối mass)");
      } else if (pwr === "3V3") {
        item.powerRole = "3V3";
        item.nameVi = "Cam";
        item.labels.add("Nguồn 3.3V");
      } else if (pwr === "5V") {
        item.powerRole = "5V";
        item.nameVi = "Đỏ";
        item.labels.add(hasExt5v ? "Nguồn 5V / Nguồn phụ (+5V*)" : "Nguồn VCC 5V");
      } else if (w.to_node && w.to_node !== "NODE_MCU") {
        item.labels.add(`${w.from_terminal} → Rơ-le ${w.to_terminal}`);
      } else {
        item.labels.add(`${w.from_terminal} → ${w.to_terminal}`);
      }
    }

    const rank = (it) => (it.powerRole === "5V" ? 1 : it.powerRole === "3V3" ? 2 : it.powerRole === "GND" ? 3 : 4);
    order.sort((a, b) => rank(a) - rank(b));
    return order.map((it) => {
      const desc = [...it.labels].slice(0, 2).join(", ");
      const more = it.labels.size > 2 ? ` (+${it.labels.size - 2})` : "";
      return { hex: it.hex, text: `${it.nameVi}: ${desc}${more}` };
    });
  }, [wiring]);

  return (
    <section className="chip-row" aria-label="Quy ước màu dây">
      {legendItems.map((it) => (
        <span key={it.hex} className="tag">
          <span className="wire-swatch" style={{ background: it.hex }} />
          {it.text}
        </span>
      ))}
      <span className="tag status-info">Thanh nguồn dọc Breadboard: các lỗ ● cùng một đường thẳng nối thông với nhau</span>
    </section>
  );
}

export default function Screen() {
  const { id } = useParams();
  const go = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useNarrow(768);
  const themeCtx = useTheme();
  const isDark = themeCtx?.resolvedColorMode === "dark";

  const { data: listData, loading: listLoading, error: listErr, reload: reloadList } = useGet("/projects?size=50", ["projects"]);
  const { data: sharedData } = useGet("/v1/projects/shared-with-me", ["projects"]);

  const projects = useMemo(() => {
    const own = Array.isArray(listData?.items) ? listData.items : [];
    const shared = Array.isArray(sharedData?.items) ? sharedData.items : [];
    const map = new Map();
    for (const p of own) {
      if (p?.id) map.set(p.id, p);
    }
    for (const p of shared) {
      if (p?.id && !map.has(p.id)) map.set(p.id, { ...p, _isShared: true });
    }
    return [...map.values()];
  }, [listData, sharedData]);

  const activeId = useMemo(() => {
    if (id) return Number(id);
    const remembered = getLastProjectId();
    if (remembered && (projects.length === 0 || projects.some((p) => Number(p.id) === remembered))) {
      return remembered;
    }
    const withSnap =
      projects.find((p) => Number(p.latest_version_no ?? 0) > 0 && p.status !== "ARCHIVED") ??
      projects.find((p) => Number(p.latest_version_no ?? 0) > 0) ??
      projects[0];
    return withSnap?.id ?? null;
  }, [id, projects]);

  useEffect(() => {
    if (activeId) setLastProjectId(activeId);
  }, [activeId]);

  const {
    data: workspace,
    loading: wsLoading,
    error: wsErr,
    reload: reloadWs,
  } = useGet(activeId ? `/v1/projects/${activeId}/workspace` : null, ["projects", "project_version_snapshots"]);

  const snapshots = workspace?.snapshots ?? [];
  const project = workspace?.project ?? null;

  const [selectedVer, setSelectedVer] = useState(null);
  const tabParam = searchParams.get("tab");
  const tab = VALID_TAB_IDS.has(tabParam ?? "") ? /** @type {string} */ (tabParam) : "wiring";
  const updateTab = (nextTab) => {
    if (!VALID_TAB_IDS.has(nextTab)) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("tab", nextTab);
        return next;
      },
      { replace: true },
    );
  };

  const [pinnedWireId, setPinnedWireId] = useState(null);
  const [hoveredWireId, setHoveredWireId] = useState(null);
  const effectiveWireId = hoveredWireId ?? pinnedWireId;

  const [unlockConfirmOpen, setUnlockConfirmOpen] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [stepFocusMode, setStepFocusMode] = useState(() => (typeof window !== "undefined" ? window.innerWidth <= 768 : false));
  const [capturedRfidUid, setCapturedRfidUid] = useState("");
  const [progress, setProgress] = useState({});
  const tabPanelRef = useRef(null);

  useEffect(() => {
    void tab;
    if (tabPanelRef.current) rise(tabPanelRef.current);
  }, [tab]);

  useEffect(() => {
    setSelectedVer(snapshots[0]?.version_number ?? null);
  }, [snapshots]);

  const snapshot = useMemo(() => snapshots.find((s) => s.version_number === selectedVer) ?? snapshots[0] ?? null, [snapshots, selectedVer]);

  const { data: labKit } = useGet(activeId && snapshot ? `/v1/projects/${activeId}/versions/${snapshot.version_number}/lab-kit` : null, [
    "project_version_snapshots",
  ]);

  useEffect(() => {
    setProgress(parseJson(snapshot?.checklist_progress_json, {}));
  }, [snapshot]);

  const bom = useMemo(
    () => parseJson(snapshot?.bom_json, { reused_items: [], to_buy_items: [], total_additional_cost_vnd: 0, total_saved_vnd: 0 }),
    [snapshot],
  );
  const wiring = useMemo(
    () =>
      parseJson(snapshot?.wiring_view_json, {
        power_warnings: [],
        board_node: {},
        module_nodes: [],
        wires: [],
        pin_constants: [],
        step_by_step_checklist: [],
      }),
    [snapshot],
  );
  const diff = useMemo(() => parseJson(snapshot?.diff_summary_json, null), [snapshot]);

  const checklist = Array.isArray(wiring.step_by_step_checklist) ? wiring.step_by_step_checklist : [];
  const completedCount = checklist.filter((s) => Boolean(progress[s.step_id])).length;

  const isOwner = useMemo(() => {
    if (!activeId) return true;
    const shared = Array.isArray(sharedData?.items) ? sharedData.items : [];
    return !shared.some((s) => Number(s.id) === Number(activeId));
  }, [activeId, sharedData]);

  const toggleChecklistStep = async (step, ev, pinWireIdOverride) => {
    if (!activeId || !snapshot) return;
    const nextVal = !progress[step.step_id];
    const nextProgress = { ...progress, [step.step_id]: nextVal };
    setProgress(nextProgress);
    setPinnedWireId(pinWireIdOverride !== undefined ? pinWireIdOverride : step.wire_id);
    if (ev?.currentTarget) changed(ev.currentTarget);

    const nextDone = checklist.filter((s) => Boolean(nextProgress[s.step_id])).length;
    if (checklist.length > 0 && nextDone === checklist.length) {
      playMoment({ ...access.motion.signature, text: "Hoàn thành 100% nối dây an toàn!" });
    }
    try {
      await api.patch(`/v1/projects/${activeId}/versions/${snapshot.version_number}/checklist`, {
        progress: { [step.step_id]: nextVal },
      });
    } catch (err) {
      toast(err);
    }
  };

  const downloadFirmware = () => {
    if (!snapshot?.firmware_ino_code) return;
    const blob = new Blob([snapshot.firmware_ino_code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iot102_project_${activeId}_v${snapshot.version_number}.ino`;
    a.click();
    URL.revokeObjectURL(url);
    playMoment({ ...access.motion.signature, text: `Đã xuất firmware v${snapshot.version_number}.ino!` });
    toast(`Đã tải xuống iot102_project_${activeId}_v${snapshot.version_number}.ino`);
  };

  const handleUnlockAndEdit = async () => {
    if (!activeId || !project) return;
    try {
      if (project.status === "GENERATED") {
        await api.post(`/v1/projects/${activeId}/unlock-edit`, {});
        toast("Đã mở khóa chỉnh sửa phương án");
      }
      go(`/chat-ai-spec-card/${activeId}`);
    } catch (err) {
      toast(err);
    }
  };

  return (
    <main className="page compact" data-screen="S-05">
      <header className="compact-header">
        <div>
          <h1>Hồ sơ mạch &amp; Nối dây</h1>
          <p>
            BOM, sơ đồ nối dây 2D, code <code>.ino</code>, hướng dẫn Blynk/Supabase &amp; bảo vệ đồ án
          </p>
        </div>
        <div className="row-actions">
          {projects.length > 0 && (
            <select
              className="compact-select"
              aria-label="Đồ án"
              value={activeId ?? ""}
              onChange={(e) => go(`/ho-so-mach-noi-day/${e.target.value}?tab=${tab}`)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_title}
                  {p._isShared ? " (Nhóm)" : ""}
                </option>
              ))}
            </select>
          )}
          {snapshots.length > 0 && (
            <select
              className="compact-select"
              aria-label="Phiên bản"
              value={snapshot?.version_number ?? ""}
              onChange={(e) => setSelectedVer(Number(e.target.value))}
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.version_number}>
                  v{s.version_number} ({date(s.created_at)})
                </option>
              ))}
            </select>
          )}
          {activeId && project && (
            <button type="button" className="btn quiet sm" onClick={() => setTeamModalOpen(true)}>
              Nhóm
            </button>
          )}
          {snapshot && (
            <button type="button" data-motion="save" className="btn primary sm" onClick={downloadFirmware}>
              Tải code .ino
            </button>
          )}
        </div>
      </header>

      {listErr && (
        <Failed error={listErr} retry={reloadList}>
          Không tải được danh sách đồ án.
        </Failed>
      )}
      {activeId && wsLoading && !workspace && <Loading rows={6} />}
      {activeId && wsErr && (
        <Failed error={wsErr} retry={reloadWs}>
          Không tải được hồ sơ giải pháp.
        </Failed>
      )}

      {!listLoading && !wsLoading && (!snapshot || snapshots.length === 0) && (
        <Empty
          action={
            <button
              type="button"
              className="btn primary"
              onClick={() => go(activeId ? `/chat-ai-spec-card/${activeId}` : "/khai-bao-do-an")}
            >
              {activeId ? "Mở Chat AI & Chốt giải pháp" : "Tạo đồ án IOT102 mới"}
            </button>
          }
        >
          Đồ án này chưa sinh hồ sơ giải pháp nào. Hãy trò chuyện với AI và bấm "Xác nhận chốt & Sinh giải pháp" trên màn hình Chat AI &
          Spec Card.
        </Empty>
      )}

      {snapshot && (
        <>
          <div className="tab-strip-row">
            <div className="tab-bar" role="tablist" aria-label="5 phần hồ sơ giải pháp IOT102">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={tab === t.id}
                  onClick={() => updateTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <section className="inline-quotas" aria-label="Tóm tắt BOM và tiến độ nối dây">
              <span className="tag status-ok">
                Tiết kiệm: <strong>{Number(bom.total_saved_vnd ?? 0).toLocaleString("vi-VN")} đ</strong>
              </span>
              <span className="tag status-warn">
                Mua thêm:{" "}
                <strong>
                  {Number(bom.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ
                  {bom.unpriced_items_count > 0 ? ` + ${bom.unpriced_items_count} món chưa có giá` : ""}
                </strong>
              </span>
              <span className="tag status-info">
                Cắm dây:{" "}
                <strong>
                  {completedCount}/{checklist.length} bước
                </strong>
              </span>
            </section>
          </div>

          <div ref={tabPanelRef} className="tab-stage">
            {tab === "bom" && (
              <section role="tabpanel" className="bom-split">
                {(bom.external_5v_required ||
                  bom.external_5v_note_vi ||
                  [...(bom.reused_items ?? []), ...(bom.to_buy_items ?? [])].some((it) => it.component_code === "PWR_EXT_5V_2A")) && (
                  <div className="alert-banner info" style={{ gridColumn: "1 / -1" }} role="note">
                    <strong>
                      {bom.reused_items?.some((it) => it.component_code === "PWR_EXT_5V_2A")
                        ? "Nguồn phụ 5V ngoài: Đã có sẵn (0 đ)"
                        : "Lưu ý nguồn phụ 5V ngoài (Bắt buộc cho linh kiện 5V)"}
                    </strong>
                    <span>
                      {bom.external_5v_note_vi ??
                        "Đồ án dùng linh kiện 5V nên hệ thống cấp từ nguồn phụ 5V ngoài (Adapter 5V-2A, sạc dự phòng 5V hoặc pin 18650 kèm mạch hạ áp 5V) và nối chung dây GND với vi điều khiển."}
                    </span>
                  </div>
                )}
                <div className="panel" style={{ display: "grid", gap: "10px", alignContent: "start" }}>
                  <div className="fn-head bom-head">
                    <h2>Linh kiện có sẵn (không tốn tiền)</h2>
                  </div>
                  <div className="bom-saved-row">
                    <span className="tag status-ok">Tiết kiệm: {Number(bom.total_saved_vnd ?? 0).toLocaleString("vi-VN")} đ</span>
                    <small className="muted">Đã có sẵn nên chi phí mua = 0 đ</small>
                  </div>
                  {isMobile ? (
                    <ul className="bom-mobile-cards">
                      {(bom.reused_items ?? []).map((it) => (
                        <li key={it.component_code} className="bom-card">
                          <strong title={`Mã kho: ${it.component_code}`}>{it.name_vi}</strong>
                          <div className="bom-card-meta">
                            <span>
                              Số lượng: <b>{it.qty}</b>
                            </span>
                            <span className="tag status-ok">0 đ</span>
                          </div>
                        </li>
                      ))}
                      {(bom.reused_items ?? []).length === 0 && (
                        <li className="bom-card muted">Chưa có linh kiện nào tận dụng từ đồ sẵn có.</li>
                      )}
                    </ul>
                  ) : (
                    <div className="bom-table-wrap">
                      <table className="bom-table">
                        <thead>
                          <tr>
                            <th>Linh kiện</th>
                            <th>SL</th>
                            <th>Chi phí</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(bom.reused_items ?? []).map((it) => (
                            <tr key={it.component_code}>
                              <td title={`Mã kho: ${it.component_code}`}>{it.name_vi}</td>
                              <td>{it.qty}</td>
                              <td className="nowrap">0 đ</td>
                            </tr>
                          ))}
                          {(bom.reused_items ?? []).length === 0 && (
                            <tr>
                              <td colSpan={3}>Chưa có linh kiện nào tận dụng từ đồ sẵn có.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="panel" style={{ display: "grid", gap: "10px", alignContent: "start" }}>
                  <div className="fn-head bom-head">
                    <h2>Linh kiện cần mua thêm</h2>
                    <span className="tag status-warn nowrap">
                      Tổng cộng: {Number(bom.total_additional_cost_vnd ?? 0).toLocaleString("vi-VN")} đ
                    </span>
                  </div>
                  {isMobile ? (
                    <ul className="bom-mobile-cards">
                      {(bom.to_buy_items ?? []).map((it) => (
                        <li key={it.component_code} className="bom-card">
                          <strong>{it.name_vi}</strong>
                          <div className="bom-card-meta">
                            <span>
                              SL mua: <b>{it.qty}</b>
                            </span>
                            <span>
                              Đơn giá: {it.price_unknown ? "Chưa có giá" : `${Number(it.unit_price_vnd ?? 0).toLocaleString("vi-VN")} đ`}
                            </span>
                          </div>
                          <div className="bom-card-meta">
                            <span>
                              Thành tiền:{" "}
                              <strong>{it.price_unknown ? "—" : `${Number(it.cost_vnd ?? 0).toLocaleString("vi-VN")} đ`}</strong>
                            </span>
                            {it.purchase_url && (
                              <a className="btn quiet sm" href={it.purchase_url} target="_blank" rel="noreferrer">
                                Xem shop
                              </a>
                            )}
                          </div>
                        </li>
                      ))}
                      {(bom.to_buy_items ?? []).length === 0 && (
                        <li className="bom-card muted">Tuyệt vời! Bạn đã có đủ toàn bộ linh kiện, chi phí mua thêm = 0 đ.</li>
                      )}
                    </ul>
                  ) : (
                    <div className="bom-table-wrap">
                      <table className="bom-table">
                        <thead>
                          <tr>
                            <th>Linh kiện</th>
                            <th className="nowrap">SL mua</th>
                            <th className="nowrap">Đơn giá</th>
                            <th className="nowrap">Thành tiền</th>
                            <th className="nowrap">Mua tham khảo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(bom.to_buy_items ?? []).map((it) => (
                            <tr key={it.component_code}>
                              <td>{it.name_vi}</td>
                              <td className="nowrap">{it.qty}</td>
                              <td className="nowrap">
                                {it.price_unknown ? "Chưa có giá" : `${Number(it.unit_price_vnd ?? 0).toLocaleString("vi-VN")} đ`}
                              </td>
                              <td className="nowrap">
                                <strong>{it.price_unknown ? "—" : `${Number(it.cost_vnd ?? 0).toLocaleString("vi-VN")} đ`}</strong>
                              </td>
                              <td className="nowrap">
                                {it.purchase_url ? (
                                  <a href={it.purchase_url} target="_blank" rel="noreferrer">
                                    Xem shop
                                  </a>
                                ) : (
                                  "—"
                                )}
                              </td>
                            </tr>
                          ))}
                          {(bom.to_buy_items ?? []).length === 0 && (
                            <tr>
                              <td colSpan={5}>Tuyệt vời! Bạn đã có đủ toàn bộ linh kiện, chi phí mua thêm = 0 đ.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {bom.unpriced_items_count > 0 && (
                    <small className="muted">Tổng cộng chưa gồm {bom.unpriced_items_count} linh kiện chưa có giá tham khảo.</small>
                  )}
                </div>

                {((bom.unused_owned_items?.length ?? 0) > 0 || (bom.extra_owned_items?.length ?? 0) > 0) && (
                  <div className="panel" style={{ display: "grid", gap: "10px", gridColumn: "1 / -1" }}>
                    <div className="fn-head bom-head">
                      <h2>Đồ trường phát còn dư &amp; Linh kiện ngoài danh sách</h2>
                      <span className="tag status-info">Dự phòng / Chưa đưa vào mạch</span>
                    </div>
                    {isMobile ? (
                      <ul className="bom-mobile-cards">
                        {(bom.unused_owned_items ?? []).map((u) => (
                          <li key={`unused-${u.component_code}`} className="bom-card">
                            <strong title={`Mã kho: ${u.component_code}`}>{u.name_vi}</strong>
                            <div className="bom-card-meta">
                              <span>Kho trường (khai báo sẵn)</span>
                              <span>
                                Còn dư: <b>{u.qty}</b>
                              </span>
                            </div>
                            <small className="muted">Đã khai báo sẵn có nhưng phương án hiện tại chưa dùng hết</small>
                          </li>
                        ))}
                        {(bom.extra_owned_items ?? []).map((ex) => (
                          <li key={`extra-${ex.name_vi}`} className="bom-card">
                            <strong>{ex.name_vi}</strong>
                            <div className="bom-card-meta">
                              <span>Ngoài kho chuẩn</span>
                              <span>
                                SL: <b>{ex.qty_owned}</b>
                              </span>
                            </div>
                            <small className="muted">Linh kiện ngoài danh sách bạn tự có (giữ dự phòng hoặc tự nối thủ công)</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="bom-table-wrap">
                        <table className="bom-table">
                          <thead>
                            <tr>
                              <th>Tên linh kiện</th>
                              <th>Loại nguồn</th>
                              <th className="nowrap">SL còn dư</th>
                              <th>Ghi chú</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(bom.unused_owned_items ?? []).map((u) => (
                              <tr key={`unused-${u.component_code}`}>
                                <td title={`Mã kho: ${u.component_code}`}>{u.name_vi}</td>
                                <td>Kho trường (khai báo sẵn)</td>
                                <td className="nowrap">{u.qty}</td>
                                <td>Đã khai báo sẵn có nhưng phương án hiện tại chưa dùng hết</td>
                              </tr>
                            ))}
                            {(bom.extra_owned_items ?? []).map((ex) => (
                              <tr key={`extra-${ex.name_vi}`}>
                                <td>{ex.name_vi}</td>
                                <td>Ngoài kho chuẩn</td>
                                <td className="nowrap">{ex.qty_owned}</td>
                                <td>Linh kiện ngoài danh sách bạn tự có (giữ dự phòng hoặc tự nối thủ công)</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {tab === "wiring" && (
              <section role="tabpanel" style={{ display: "grid", gap: "14px" }}>
                {(wiring.power_warnings ?? []).map((w) => (
                  <div
                    key={w.code ?? `${w.title_vi}-${w.message_vi}`}
                    className={`alert-banner ${w.severity === "INFO" ? "info" : w.severity === "MEDIUM" ? "warn" : ""}`}
                    role={w.severity === "INFO" ? "note" : "alert"}
                  >
                    <strong>
                      {w.severity === "INFO"
                        ? (w.title_vi ?? "Thông tin kỹ thuật")
                        : `${w.title_vi ?? "Cảnh báo an toàn nguồn điện"} (${w.severity ?? "HIGH"})`}
                    </strong>
                    <span>{w.message_vi}</span>
                  </div>
                ))}

                {(wiring?.board_node?.silkscreen_note_vi || wiring?.board_node?.component_code === "MCU_ESP32_DEVKIT_V1") && (
                  <div className="alert-banner info" role="note">
                    <strong>Chú thích chân in trên mặt board</strong>
                    <span>
                      {wiring?.board_node?.silkscreen_note_vi ?? "Chân 36/39 in là VP/VN trên board; chân nguồn 5V in là VIN (5V)."}
                    </span>
                  </div>
                )}

                <div className={`wiring-grid ${checklistOpen ? "with-checklist" : "schematic-wide"}`}>
                  <div className="panel" style={{ display: "grid", gap: "10px", minWidth: 0 }}>
                    <div className="fn-head wiring-header">
                      <div>
                        <h2>Sơ đồ nối dây 2D (Qua Breadboard & Ghi rõ cổng)</h2>
                        <small className="muted">
                          {checklistOpen
                            ? "Nguồn +5V/+3V3/−GND đi qua 2 thanh Breadboard; tín hiệu nhảy cầu sạch qua rãnh riêng"
                            : isMobile
                              ? "Mở Checklist bên dưới để vừa tick bước vừa làm sáng dây tương ứng"
                              : "Mở Checklist ở thanh bên phải để vừa tick bước vừa làm sáng dây tương ứng"}
                        </small>
                      </div>
                      {!checklistOpen && (
                        <button
                          type="button"
                          className="btn quiet sm wiring-open-btn"
                          aria-expanded={false}
                          onClick={() => setChecklistOpen(true)}
                        >
                          {isMobile
                            ? `Mở Checklist (${completedCount}/${checklist.length})`
                            : `⟨ Mở Checklist (${completedCount}/${checklist.length})`}
                        </button>
                      )}
                    </div>
                    <WiringSchematicSvg
                      wiring={wiring}
                      activeWireId={effectiveWireId}
                      onSelectWire={(wireId) => setPinnedWireId((cur) => (wireId ? (cur === wireId ? null : wireId) : null))}
                      onPinWire={(wireId) => setPinnedWireId(wireId)}
                      diff={diff}
                      checklist={checklist}
                      progress={progress}
                      onToggleStep={toggleChecklistStep}
                      stepFocusMode={stepFocusMode}
                      onToggleStepFocusMode={() => {
                        setStepFocusMode((prev) => {
                          const next = !prev;
                          if (next && checklist.length > 0 && !pinnedWireId) {
                            setPinnedWireId(checklist[0].wire_id);
                          }
                          return next;
                        });
                      }}
                      versionNumber={snapshot.version_number}
                      isDark={isDark}
                    />
                    <WireColorLegend wiring={wiring} />
                  </div>

                  {!checklistOpen ? (
                    <button
                      type="button"
                      className="checklist-rail-toggle"
                      aria-expanded={false}
                      aria-label={`Mở Checklist cắm dây (${completedCount}/${checklist.length})`}
                      title="Mở Checklist cắm dây từng bước"
                      onClick={() => setChecklistOpen(true)}
                    >
                      <span className="rail-arrow" aria-hidden="true">
                        ⟨
                      </span>
                      <span className="rail-label">Checklist</span>
                      <span className="tag status-info">
                        {completedCount}/{checklist.length}
                      </span>
                    </button>
                  ) : (
                    <>
                      {isMobile && <div className="checklist-drawer-backdrop" aria-hidden="true" onClick={() => setChecklistOpen(false)} />}
                      <aside
                        className={`panel${isMobile ? " checklist-mobile-drawer" : ""}`}
                        style={{ display: "grid", gap: "10px" }}
                        aria-label="Checklist cắm dây từng bước"
                      >
                        <div className="fn-head">
                          <div className="chip-row" style={{ alignItems: "center" }}>
                            <h2>Checklist cắm dây</h2>
                            <span className="tag status-info">
                              {completedCount}/{checklist.length}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn quiet sm"
                            aria-expanded={true}
                            aria-label={isMobile ? "Đóng Checklist" : "Thu gọn Checklist"}
                            title="Thu gọn để xem rộng sơ đồ 2D"
                            onClick={() => setChecklistOpen(false)}
                          >
                            {isMobile ? "✕ Đóng" : "⟩ Thu gọn"}
                          </button>
                        </div>
                        <ol className="checklist-ol compact-checklist">
                          {checklist.map((step, idx) => {
                            const wire = (wiring.wires ?? []).find((x) => x.wire_id === step.wire_id);
                            const checked = Boolean(progress[step.step_id]);
                            const isLit = effectiveWireId === step.wire_id;
                            return (
                              <li
                                key={step.step_id}
                                className={`checklist-step ${isLit ? "active" : ""} ${checked ? "checked" : ""}`}
                                onMouseEnter={() => setHoveredWireId(step.wire_id)}
                                onMouseLeave={() => setHoveredWireId(null)}
                              >
                                <input
                                  type="checkbox"
                                  data-motion="status"
                                  checked={checked}
                                  aria-label={`Hoàn thành bước ${idx + 1}: ${step.instruction_vi}`}
                                  onChange={(ev) => toggleChecklistStep(step, ev)}
                                />
                                <button
                                  type="button"
                                  style={{
                                    display: "grid",
                                    gap: "3px",
                                    textAlign: "left",
                                    background: "none",
                                    border: "none",
                                    padding: 0,
                                    color: "inherit",
                                    font: "inherit",
                                    cursor: "pointer",
                                  }}
                                  onClick={() => setPinnedWireId((cur) => (cur === step.wire_id ? null : step.wire_id))}
                                >
                                  <small className="muted">
                                    <span className="wire-swatch" style={{ background: step.color_hex ?? wire?.color_hex ?? "#0d6e6e" }} />
                                    {String(step.phase_vi ?? "").startsWith("Bước") ? step.phase_vi : `Bước ${idx + 1}: ${step.phase_vi}`}
                                  </small>
                                  <span>{step.instruction_vi}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ol>
                      </aside>
                    </>
                  )}
                </div>
              </section>
            )}

            {tab === "code" && (
              <section role="tabpanel" className="panel" style={{ display: "grid", gap: "12px" }}>
                <CodeIdeViewer
                  code={snapshot.firmware_ino_code}
                  project={project}
                  versionNumber={snapshot.version_number}
                  pinConstants={wiring.pin_constants}
                  labKit={labKit}
                  injectedUid={capturedRfidUid}
                  onJumpToPin={(pc) => {
                    const w = (wiring.wires ?? []).find((x) => x.to_terminal === pc.pin_id || x.to_terminal === pc.board_label);
                    if (w) setPinnedWireId(w.wire_id);
                    updateTab("wiring");
                  }}
                />
              </section>
            )}

            {tab === "guide" && (
              <section role="tabpanel" style={{ display: "grid", gap: "14px" }}>
                {diff && (
                  <div className="panel" style={{ display: "grid", gap: "8px", borderLeft: "3px solid var(--color-primary)" }}>
                    <h2>So sánh thay đổi so với phiên bản v{diff.compared_to_version}</h2>
                    <div className="chip-row">
                      <span className="tag status-ok">Dây giữ nguyên: {diff.wires_unchanged_count ?? 0}</span>
                      {(diff.added_components ?? []).map((a) => (
                        <span key={a.component_code} className="tag status-info">
                          + Thêm {a.name_vi} (x{a.delta_qty})
                        </span>
                      ))}
                      {(diff.removed_components ?? []).map((r) => (
                        <span key={r.component_code} className="tag status-warn">
                          - Bỏ {r.name_vi} (x{r.delta_qty})
                        </span>
                      ))}
                    </div>
                    {(diff.wires_added?.length > 0 || diff.wires_removed?.length > 0) && (
                      <ul style={{ margin: 0, paddingLeft: "18px" }}>
                        {(diff.wires_added ?? []).map((wa) => (
                          <li key={wa}>Dây mới: {wa}</li>
                        ))}
                        {(diff.wires_removed ?? []).map((wr) => (
                          <li key={wr}>Dây đã bỏ: {wr}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="panel" style={{ display: "grid", gap: "10px" }}>
                  <div className="fn-head">
                    <h2>Hướng dẫn cài đặt điều khiển từ xa (Mức 1)</h2>
                    {project && project.status !== "ARCHIVED" && (
                      <button type="button" className="btn quiet" onClick={() => setUnlockConfirmOpen(true)}>
                        Chỉnh sửa & Tái sinh phiên bản mới ({project.generation_count}/5)
                      </button>
                    )}
                  </div>
                  <MarkdownText content={snapshot.remote_setup_guide_md} />
                </div>
              </section>
            )}

            {tab === "lab" && (
              <section role="tabpanel">
                <LabCompanionPanel
                  project={project}
                  snapshot={snapshot}
                  bom={bom}
                  wiring={wiring}
                  labKit={labKit}
                  onCaptureRfidUid={(uid) => setCapturedRfidUid(uid)}
                  onOpenCodeTab={() => updateTab("code")}
                />
              </section>
            )}
          </div>
        </>
      )}

      {teamModalOpen && activeId && (
        <TeamShareModal
          projectId={activeId}
          projectTitle={project?.project_title}
          isOwner={isOwner}
          onClose={() => setTeamModalOpen(false)}
        />
      )}

      {unlockConfirmOpen && project && (
        <Modal title="Xác nhận chỉnh sửa & tái sinh" onClose={() => setUnlockConfirmOpen(false)}>
          <div style={{ display: "grid", gap: "12px" }}>
            <p style={{ margin: 0 }}>
              Thao tác này dùng 1 lượt sinh (còn <strong>{Math.max(0, 5 - Number(project.generation_count ?? 0))}/5</strong>). Tiếp tục?
            </p>
            <small className="muted">Bạn sẽ mở khóa chỉnh sửa phương án và quay về Chat AI để tạo phiên bản hồ sơ mới.</small>
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setUnlockConfirmOpen(false)}>
                Hủy
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setUnlockConfirmOpen(false);
                  handleUnlockAndEdit();
                }}
              >
                Tiếp tục
              </button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  );
}
