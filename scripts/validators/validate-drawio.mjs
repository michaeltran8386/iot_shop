#!/usr/bin/env node
/**
 * validate-drawio.mjs
 * Zero-dependency validator and safe repair utility for uncompressed .drawio XML files.
 * Checks XML structure, <mxCell id="0"/> & id="1" parent="0", unique IDs,
 * valid parent/source/target references, sibling bounding-box overlaps,
 * swimlane/container child containment, and waypoint-port alignment.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const BARE_AMPERSAND = /&(?!(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);)/g;
const NAMED_OR_NUM_ENTITY = /^&(?:amp|lt|gt|quot|apos|#[0-9]+|#x[0-9a-fA-F]+);/;

function findAttrValueEnd(xml, start, quote) {
  for (let i = start; i < xml.length; i++) {
    if (xml[i] === quote) return i;
  }
  return -1;
}

function trimToDiagram(xml) {
  for (const tag of ["mxfile", "mxGraphModel"]) {
    const start = xml.search(new RegExp(`<${tag}(?=[\\s>/])`));
    const closeTag = `</${tag}>`;
    const end = xml.lastIndexOf(closeTag);
    if (start !== -1 && end > start) {
      return xml.slice(start, end + closeTag.length);
    }
  }
  return xml;
}

function scanStartTagsForRepair(xml) {
  const tags = [];
  let i = 0;
  const skipTo = (marker, from) => {
    const at = xml.indexOf(marker, from);
    return at === -1 ? -1 : at + marker.length;
  };
  while (i >= 0 && i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt === -1) return tags;
    if (xml.startsWith("<!--", lt)) {
      i = skipTo("-->", lt + 4);
    } else if (xml.startsWith("<![CDATA[", lt)) {
      i = skipTo("]]>", lt + 9);
    } else if (xml.startsWith("<?", lt) || xml.startsWith("</", lt) || xml.startsWith("<!", lt)) {
      i = skipTo(">", lt + 2);
    } else {
      const m = /^([A-Za-z_][\w.:-]*)/.exec(xml.slice(lt + 1, lt + 200));
      if (!m) return null;
      const tag = { name: m[1], attrs: [] };
      let j = lt + 1 + m[1].length;
      while (j < xml.length) {
        while (j < xml.length && /\s/.test(xml[j])) j++;
        if (xml[j] === ">" || xml.startsWith("/>", j)) break;
        const am = /^[^\s=\/>"']+/.exec(xml.slice(j, j + 200));
        if (!am) return null;
        j += am[0].length;
        while (/\s/.test(xml[j])) j++;
        if (xml[j] !== "=") return null;
        j++;
        while (/\s/.test(xml[j])) j++;
        const quote = xml[j];
        if (quote !== '"' && quote !== "'") return null;
        const close = findAttrValueEnd(xml, j + 1, quote);
        if (close === -1) return null;
        tag.attrs.push({ name: am[0], start: j + 1, end: close, quote });
        j = close + 1;
      }
      tags.push(tag);
      i = j + (xml.startsWith("/>", j) ? 2 : 1);
    }
  }
  return tags;
}

function inflateDiagramBody(encoded) {
  const raw = encoded.replace(/\s+/g, "");
  if (!raw || raw.startsWith("<")) return null;
  try {
    let decoded = zlib.inflateRawSync(Buffer.from(raw, "base64")).toString("utf8");
    if (/^%3c/i.test(decoded.trimStart())) {
      decoded = decodeURIComponent(decoded);
    }
    return decoded.includes("<mxGraphModel") ? decoded : null;
  } catch {
    return null;
  }
}

function repairDrawioXml(inputXml) {
  let xml = trimToDiagram(inputXml.replace(/^\uFEFF/, ""));
  const repairs = [];
  if (xml !== inputXml) repairs.push("trimmed non-XML wrapper/BOM");

  let inflatedCount = 0;
  xml = xml.replace(/(<diagram\b[^>]*>)([\s\S]*?)(<\/diagram>)/g, (full, open, body, close) => {
    if (open.endsWith("/>")) return full;
    const trimmed = body.trim();
    if (!trimmed || trimmed.startsWith("<")) return full;
    const decoded = inflateDiagramBody(trimmed);
    if (!decoded) return full;
    inflatedCount++;
    return `${open}\n  ${decoded}\n${close}`;
  });
  if (inflatedCount > 0) {
    xml = xml.replace(/(<mxfile\b[^>]*?)\scompressed="true"/i, '$1 compressed="false"');
    repairs.push(`decompressed ${inflatedCount} <diagram> tab(s)`);
  }

  const tags = scanStartTagsForRepair(xml);
  if (!tags) return { xml, repairs };

  const edits = [];
  let escapedCount = 0;
  let rootId = null;

  for (const tag of tags) {
    for (const a of tag.attrs) {
      const raw = xml.slice(a.start, a.end);
      const fixed = raw.replace(/</g, "&lt;").replace(BARE_AMPERSAND, "&amp;");
      if (fixed !== raw) {
        edits.push({ start: a.start, end: a.end, text: fixed });
        escapedCount++;
      }
    }
    if (tag.name === "mxCell") {
      const idAttr = tag.attrs.find((a) => a.name === "id");
      const parentAttr = tag.attrs.find((a) => a.name === "parent");
      const vAttr = tag.attrs.find((a) => a.name === "vertex");
      const eAttr = tag.attrs.find((a) => a.name === "edge");
      if (rootId == null && idAttr && !parentAttr) {
        rootId = xml.slice(idAttr.start, idAttr.end);
      } else if (
        rootId != null &&
        idAttr &&
        parentAttr &&
        !vAttr &&
        !eAttr &&
        xml.slice(idAttr.start, idAttr.end) === xml.slice(parentAttr.start, parentAttr.end)
      ) {
        edits.push({ start: parentAttr.start, end: parentAttr.end, text: rootId });
        repairs.push("re-parented layer cell to root");
      }
    }
  }

  if (escapedCount > 0) repairs.push(`escaped ${escapedCount} attribute(s)`);
  for (let i = edits.length - 1; i >= 0; i--) {
    xml = xml.slice(0, edits[i].start) + edits[i].text + xml.slice(edits[i].end);
  }
  return { xml, repairs };
}

function decodeEntities(str) {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function lineColAt(xml, idx) {
  const before = xml.slice(0, idx);
  const lines = before.split(/\r?\n/);
  return `${lines.length}:${lines[lines.length - 1].length + 1}`;
}

function parseXmlTree(xml) {
  const errors = [];
  const root = { name: "#document", attrs: {}, rawAttrs: {}, children: [], text: "", pos: 0 };
  const stack = [root];
  let i = 0;

  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt === -1) {
      stack[stack.length - 1].text += xml.slice(i);
      break;
    }
    if (lt > i) {
      stack[stack.length - 1].text += xml.slice(i, lt);
    }

    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      if (end === -1) {
        errors.push(`Unclosed XML comment at ${lineColAt(xml, lt)}`);
        break;
      }
      if (xml.slice(lt + 4, end).includes("--")) {
        errors.push(`Invalid '--' inside XML comment at ${lineColAt(xml, lt)}`);
      }
      i = end + 3;
      continue;
    }

    if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      if (end === -1) {
        errors.push(`Unclosed CDATA section at ${lineColAt(xml, lt)}`);
        break;
      }
      stack[stack.length - 1].text += xml.slice(lt + 9, end);
      i = end + 3;
      continue;
    }

    if (xml.startsWith("<?", lt)) {
      const end = xml.indexOf("?>", lt + 2);
      if (end === -1) {
        errors.push(`Unclosed processing instruction at ${lineColAt(xml, lt)}`);
        break;
      }
      i = end + 2;
      continue;
    }

    if (xml.startsWith("</", lt)) {
      const gt = xml.indexOf(">", lt + 2);
      if (gt === -1) {
        errors.push(`Unclosed end tag at ${lineColAt(xml, lt)}`);
        break;
      }
      const closeName = xml.slice(lt + 2, gt).trim();
      const top = stack[stack.length - 1];
      if (!top || top.name !== closeName) {
        errors.push(
          `Mismatched closing tag </${closeName}> at ${lineColAt(xml, lt)} (expected </${top?.name ?? "EOF"}>)`
        );
        break;
      }
      stack.pop();
      i = gt + 1;
      continue;
    }

    const nm = /^<([A-Za-z_][\w.:-]*)/.exec(xml.slice(lt, lt + 200));
    if (!nm) {
      errors.push(`Malformed '<' or tag name at ${lineColAt(xml, lt)}`);
      break;
    }

    const node = { name: nm[1], attrs: {}, rawAttrs: {}, children: [], text: "", pos: lt };
    let j = lt + 1 + nm[1].length;
    let selfClosing = false;
    let malformedTag = false;

    while (j < xml.length) {
      while (j < xml.length && /\s/.test(xml[j])) j++;
      if (xml.startsWith("/>", j)) {
        selfClosing = true;
        j += 2;
        break;
      }
      if (xml[j] === ">") {
        j += 1;
        break;
      }
      const am = /^([A-Za-z_:][\w.:-]*)/.exec(xml.slice(j, j + 200));
      if (!am) {
        errors.push(`Malformed attribute on <${node.name}> at ${lineColAt(xml, j)}`);
        malformedTag = true;
        break;
      }
      const attrName = am[1];
      j += attrName.length;
      while (j < xml.length && /\s/.test(xml[j])) j++;
      if (xml[j] !== "=") {
        errors.push(`Missing '=' after attribute '${attrName}' on <${node.name}> at ${lineColAt(xml, j)}`);
        malformedTag = true;
        break;
      }
      j++;
      while (j < xml.length && /\s/.test(xml[j])) j++;
      const quote = xml[j];
      if (quote !== '"' && quote !== "'") {
        errors.push(`Unquoted attribute '${attrName}' on <${node.name}> at ${lineColAt(xml, j)}`);
        malformedTag = true;
        break;
      }
      j++;
      let k = j;
      let badVal = false;
      while (k < xml.length && xml[k] !== quote) {
        if (xml[k] === "<") {
          errors.push(`Unescaped '<' inside attribute '${attrName}' at ${lineColAt(xml, k)}`);
          badVal = true;
          break;
        }
        if (xml[k] === "&" && !NAMED_OR_NUM_ENTITY.test(xml.slice(k, k + 16))) {
          errors.push(`Bare unescaped '&' inside attribute '${attrName}' at ${lineColAt(xml, k)}`);
          badVal = true;
          break;
        }
        k++;
      }
      if (badVal || k >= xml.length) {
        if (k >= xml.length) errors.push(`Unclosed quote for '${attrName}' at ${lineColAt(xml, j - 1)}`);
        malformedTag = true;
        break;
      }
      const rawVal = xml.slice(j, k);
      node.rawAttrs[attrName] = rawVal;
      node.attrs[attrName] = decodeEntities(rawVal);
      j = k + 1;
    }

    if (malformedTag) break;
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
    i = j;
  }

  if (errors.length === 0 && stack.length !== 1) {
    errors.push(`Unclosed element <${stack[stack.length - 1].name}> opened at ${lineColAt(xml, stack[stack.length - 1].pos)}`);
  }

  return { root, errors };
}

function parseStyle(styleStr) {
  const map = {};
  let baseShape = null;
  const warnings = [];
  if (!styleStr) return { map, baseShape, warnings };

  const parts = styleStr.split(";").filter((s) => s.length > 0);
  for (let idx = 0; idx < parts.length; idx++) {
    const part = parts[idx];
    const eq = part.indexOf("=");
    if (eq === -1) {
      const k = part.trim();
      if (idx === 0) baseShape = k;
      map[k] = "1";
    } else {
      const k = part.slice(0, eq);
      const v = part.slice(eq + 1);
      if (/^\s|\s$/.test(k) || /^\s|\s$/.test(v)) {
        warnings.push(`Whitespace around '=' in style segment '${part}'`);
      }
      map[k.trim()] = v.trim();
    }
  }
  return { map, baseShape, warnings };
}

function extractDiagramCells(rootEl) {
  const cells = [];
  for (const child of rootEl.children) {
    if (child.name === "mxCell") {
      cells.push({
        id: child.attrs.id ?? "",
        parent: child.attrs.parent ?? null,
        vertex: child.attrs.vertex === "1",
        edge: child.attrs.edge === "1",
        connectable: child.attrs.connectable !== "0",
        source: child.attrs.source ?? null,
        target: child.attrs.target ?? null,
        style: child.attrs.style ?? "",
        value: child.attrs.value ?? "",
        geoEl: child.children.find((c) => c.name === "mxGeometry") ?? null,
        lineCol: child.pos,
      });
    } else if (child.name === "UserObject" || child.name === "object") {
      const inner = child.children.find((c) => c.name === "mxCell");
      if (inner) {
        cells.push({
          id: child.attrs.id ?? inner.attrs.id ?? "",
          parent: inner.attrs.parent ?? null,
          vertex: inner.attrs.vertex === "1",
          edge: inner.attrs.edge === "1",
          connectable: inner.attrs.connectable !== "0",
          source: inner.attrs.source ?? null,
          target: inner.attrs.target ?? null,
          style: inner.attrs.style ?? "",
          value: child.attrs.label ?? inner.attrs.value ?? "",
          geoEl: inner.children.find((c) => c.name === "mxGeometry") ?? null,
          lineCol: child.pos,
        });
      }
    }
  }
  return cells;
}

function getEdgePortCoord(vertexBounds, edgeStyle, prefix) {
  const fx = Number(edgeStyle[`${prefix}X`]);
  const fy = Number(edgeStyle[`${prefix}Y`]);
  if (!Number.isFinite(fx) || !Number.isFinite(fy) || !vertexBounds) return null;
  const onSide = fx === 0 || fx === 1;
  const onEnd = fy === 0 || fy === 1;
  if (onSide === onEnd) return null;
  const dx = Number(edgeStyle[`${prefix}Dx`] ?? 0) || 0;
  const dy = Number(edgeStyle[`${prefix}Dy`] ?? 0) || 0;
  return {
    x: vertexBounds.x + fx * vertexBounds.w + dx,
    y: vertexBounds.y + fy * vertexBounds.h + dy,
    axis: onSide ? "y" : "x",
  };
}

function validateDiagram(diagEl, diagramName, xml, options = {}) {
  const errors = [];
  const warnings = [];

  const modelEl = diagEl.children.find((c) => c.name === "mxGraphModel");
  if (!modelEl) {
    errors.push(`[${diagramName}] Missing <mxGraphModel> element (compressed diagrams are not allowed).`);
    return { errors, warnings, stats: { vertices: 0, edges: 0 } };
  }
  const rootEl = modelEl.children.find((c) => c.name === "root");
  if (!rootEl) {
    errors.push(`[${diagramName}] Missing <root> inside <mxGraphModel>.`);
    return { errors, warnings, stats: { vertices: 0, edges: 0 } };
  }

  const cells = extractDiagramCells(rootEl);
  const byId = new Map();

  for (const c of cells) {
    if (!c.id) {
      errors.push(`[${diagramName}] Cell at ${lineColAt(xml, c.lineCol)} is missing non-empty 'id'.`);
      continue;
    }
    if (byId.has(c.id)) {
      errors.push(`[${diagramName}] Duplicate cell id '${c.id}' at ${lineColAt(xml, c.lineCol)}.`);
    } else {
      byId.set(c.id, c);
    }
  }

  const root0 = byId.get("0");
  const layer1 = byId.get("1");
  if (!root0) errors.push(`[${diagramName}] Missing root structural cell <mxCell id="0"/>.`);
  if (!layer1 || layer1.parent !== "0") {
    errors.push(`[${diagramName}] Layer cell id="1" must exist with parent="0" (found parent='${layer1?.parent ?? "none"}').`);
  }

  const verticesById = new Map();
  let vertexCount = 0;
  let edgeCount = 0;

  for (const c of cells) {
    c.parsedStyle = parseStyle(c.style);
    warnings.push(...c.parsedStyle.warnings.map((w) => `[${diagramName}] (${c.id}) ${w}`));

    if (c.vertex && c.edge) {
      errors.push(`[${diagramName}] Cell '${c.id}' cannot have both vertex="1" and edge="1".`);
    }
    if (c.id !== "0") {
      if (!c.parent || !byId.has(c.parent)) {
        errors.push(`[${diagramName}] Cell '${c.id}' has invalid/missing parent '${c.parent}'.`);
      }
      if (c.parent !== "0" && !c.vertex && !c.edge) {
        errors.push(`[${diagramName}] Non-layer cell '${c.id}' must specify vertex="1" or edge="1".`);
      }
    }

    if (c.value && c.value.trim().length > 0) {
      const hasHtmlMarkup = /<(?:br|b|i|u|p|div|span|table|tr|td|hr)\b/i.test(c.value);
      if (hasHtmlMarkup && c.parsedStyle.map.html !== "1") {
        errors.push(`[${diagramName}] Cell '${c.id}' has HTML tags in value but lacks 'html=1;' in style.`);
      } else if (!c.parsedStyle.map.html && (c.vertex || c.edge)) {
        warnings.push(`[${diagramName}] Cell '${c.id}' has text value without 'html=1;' in style.`);
      }
      if (c.value.includes("\n") && !/<table\b/i.test(c.value)) {
        warnings.push(`[${diagramName}] Cell '${c.id}' contains raw newline in value; use '&lt;br&gt;' instead.`);
      }
      if (c.parsedStyle.map.html === "1" && /<<[A-Za-z_][^<>]*>>/.test(c.value)) {
        warnings.push(
          `[${diagramName}] Cell '${c.id}' uses single-escaped '<<...>>' with html=1 (HTML eats the inner <tag> and renders '<>'); use '&amp;lt;&amp;lt;...&amp;gt;&amp;gt;' or '«...»'.`
        );
      }
    }

    if (c.vertex) {
      vertexCount++;
      if (!c.geoEl) {
        errors.push(`[${diagramName}] Vertex '${c.id}' is missing <mxGeometry as="geometry"/>.`);
        continue;
      }
      const isRel = c.geoEl.attrs.relative === "1";
      const isEdgeLabel = Boolean(c.parsedStyle.map.edgeLabel) || c.parsedStyle.baseShape === "edgeLabel";
      if (!isRel) {
        const x = c.geoEl.attrs.x === undefined ? 0 : Number(c.geoEl.attrs.x);
        const y = c.geoEl.attrs.y === undefined ? 0 : Number(c.geoEl.attrs.y);
        const w = Number(c.geoEl.attrs.width);
        const h = Number(c.geoEl.attrs.height);
        const isLineShape = c.parsedStyle.map.shape === "line";
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          errors.push(`[${diagramName}] Vertex '${c.id}' has non-numeric x/y geometry.`);
          continue;
        }
        if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || (h <= 0 && !isLineShape)) {
          errors.push(`[${diagramName}] Vertex '${c.id}' has invalid width/height (${w}x${h}).`);
          continue;
        }
        verticesById.set(c.id, {
          cell: c,
          x,
          y,
          w,
          h,
          isEdgeLabel,
        });
      }
    }
  }

  // Absolute frame origin helper for waypoint checks
  const absBounds = (id) => {
    const v = verticesById.get(id);
    if (!v) return null;
    let ax = v.x;
    let ay = v.y;
    let p = v.cell.parent;
    const seen = new Set([id]);
    while (p && p !== "0" && p !== "1" && !seen.has(p)) {
      seen.add(p);
      const pv = verticesById.get(p);
      if (!pv) break;
      ax += pv.x;
      ay += pv.y;
      p = pv.cell.parent;
    }
    return { x: ax, y: ay, w: v.w, h: v.h };
  };

  const ancestorsOf = (id) => {
    const list = [];
    let cur = byId.get(id)?.parent;
    const seen = new Set([id]);
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      list.push(cur);
      cur = byId.get(cur)?.parent;
    }
    return list;
  };

  // Validate edges
  for (const c of cells) {
    if (!c.edge) continue;
    edgeCount++;
    if (!c.geoEl || c.geoEl.attrs.relative !== "1") {
      errors.push(`[${diagramName}] Edge '${c.id}' must include <mxGeometry relative="1" as="geometry"/>.`);
    }
    const pts = c.geoEl ? c.geoEl.children.filter((k) => k.name === "mxPoint") : [];
    const hasSrcPt = pts.some((p) => p.attrs.as === "sourcePoint");
    const hasTgtPt = pts.some((p) => p.attrs.as === "targetPoint");

    if (c.source) {
      const s = byId.get(c.source);
      if (!s || (!s.vertex && !s.edge)) {
        errors.push(`[${diagramName}] Edge '${c.id}' source '${c.source}' does not exist.`);
      }
    } else if (!hasSrcPt) {
      errors.push(`[${diagramName}] Edge '${c.id}' has neither 'source' nor <mxPoint as="sourcePoint"/>.`);
    }

    if (c.target) {
      const t = byId.get(c.target);
      if (!t || (!t.vertex && !t.edge)) {
        errors.push(`[${diagramName}] Edge '${c.id}' target '${c.target}' does not exist.`);
      }
    } else if (!hasTgtPt) {
      errors.push(`[${diagramName}] Edge '${c.id}' has neither 'target' nor <mxPoint as="targetPoint"/>.`);
    }

    if (c.source && c.target && byId.has(c.source) && byId.has(c.target)) {
      const sAnc = ancestorsOf(c.source);
      const tSet = new Set(ancestorsOf(c.target));
      const lca = sAnc.find((a) => tSet.has(a));
      if (lca && lca !== "0" && lca !== "1") {
        const containerCell = byId.get(lca);
        const lcaShape = containerCell?.parsedStyle.map.shape;
        const isContainerLike =
          containerCell?.parsedStyle.baseShape === "swimlane" ||
          lcaShape === "swimlane" ||
          containerCell?.parsedStyle.map.container === "1";
        if (
          isContainerLike &&
          c.parent !== lca &&
          lcaShape !== "umlLifeline" &&
          lcaShape !== "table" &&
          lcaShape !== "tableRow"
        ) {
          errors.push(
            `[${diagramName}] Edge '${c.id}' connects vertices inside '${lca}' but has parent='${c.parent}' instead of '${lca}'.`
          );
        }
      }
    }

    // Waypoint alignment check against fixed connection points
    const arr = c.geoEl?.children.find((k) => k.name === "Array" && k.attrs.as === "points");
    const wps = arr ? arr.children.filter((p) => p.name === "mxPoint") : [];
    if (wps.length > 0 && c.source && c.target) {
      let edgeOriginX = 0;
      let edgeOriginY = 0;
      const pBounds = absBounds(c.parent);
      if (pBounds) {
        edgeOriginX = pBounds.x;
        edgeOriginY = pBounds.y;
      }
      const sPort = getEdgePortCoord(absBounds(c.source), c.parsedStyle.map, "exit");
      const tPort = getEdgePortCoord(absBounds(c.target), c.parsedStyle.map, "entry");
      const checkWaypoint = (wp, port, endName, portRole) => {
        if (!port || wp.attrs[port.axis] === undefined) return;
        const origin = port.axis === "y" ? edgeOriginY : edgeOriginX;
        const diff = Math.abs(Number(wp.attrs[port.axis]) + origin - port[port.axis]);
        if (diff > 0.06 && diff < 3) {
          warnings.push(`[${diagramName}] Edge '${c.id}' ${endName} waypoint is ${diff.toFixed(1)}px off ${portRole} port ${port.axis}-axis (may jog arrowhead).`);
        }
      };
      checkWaypoint(wps[0], sPort, "first", "exit");
      checkWaypoint(wps[wps.length - 1], tPort, "last", "entry");
    }
  }

  // Containment check: children inside container/swimlane/table/umlLifeline must fit inside parent
  for (const v of verticesById.values()) {
    const p = verticesById.get(v.cell.parent);
    if (!p) continue;
    const pStyle = p.cell.parsedStyle;
    const isSwimlane = pStyle.baseShape === "swimlane" || pStyle.map.shape === "swimlane";
    const isTable = pStyle.map.shape === "table";
    const isLifeline = pStyle.map.shape === "umlLifeline";
    const startSize = isSwimlane || isTable
      ? Number(pStyle.map.startSize ?? 23)
      : isLifeline
        ? Number(pStyle.map.size ?? 40)
        : 0;
    const horizontalHeaderTop = isSwimlane || isTable ? pStyle.map.horizontal !== "0" : isLifeline;
    const minX = (isSwimlane || isTable) && !horizontalHeaderTop ? startSize : 0;
    const minY = horizontalHeaderTop ? startSize : 0;

    if (v.x < minX || v.y < minY || v.x + v.w > p.w || v.y + v.h > p.h) {
      errors.push(
        `[${diagramName}] Child '${v.cell.id}' (${v.x},${v.y} ${v.w}x${v.h}) escapes container '${p.cell.id}' (${p.w}x${p.h}, safe origin >= ${minX},${minY}).`
      );
    }
  }

  // Sibling overlap check (exclude umlFrame / edgeLabel / sequence activation overlays / borderless text overlays)
  const isActivationOrDestroy = (style) =>
    style.map.targetShapes === "umlLifeline" || style.map.shape === "umlDestroy";
  const isBorderlessText = (style) =>
    style.baseShape === "text" &&
    (!style.map.strokeColor || style.map.strokeColor === "none") &&
    (!style.map.fillColor || style.map.fillColor === "none");

  const siblingsByParent = new Map();
  for (const v of verticesById.values()) {
    const style = v.cell.parsedStyle;
    if (v.isEdgeLabel || style.map.shape === "umlFrame" || style.baseShape === "edgeLabel") continue;
    const list = siblingsByParent.get(v.cell.parent) ?? [];
    list.push(v);
    siblingsByParent.set(v.cell.parent, list);
  }

  for (const [parentId, list] of siblingsByParent.entries()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const aStyle = a.cell.parsedStyle;
        const bStyle = b.cell.parsedStyle;
        const aAct = isActivationOrDestroy(aStyle);
        const bAct = isActivationOrDestroy(bStyle);
        if ((aAct && (bStyle.map.shape === "umlLifeline" || bAct)) || (bAct && aStyle.map.shape === "umlLifeline")) {
          continue;
        }
        if (isBorderlessText(aStyle) !== isBorderlessText(bStyle)) continue;

        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (overlapX > 2 && overlapY > 2) {
          errors.push(
            `[${diagramName}] Sibling overlap (parent='${parentId}'): '${a.cell.id}' and '${b.cell.id}' intersect by ${Math.round(overlapX)}x${Math.round(overlapY)}px.`
          );
        }
      }
    }
  }

  // Optional geometric crossing audit (--audit-crossings): checks explicit polylines/straight edges against leaf vertices
  if (options.auditCrossings) {
    const isContainerShape = (st) =>
      st.baseShape === "swimlane" ||
      st.map.shape === "swimlane" ||
      st.map.shape === "umlFrame" ||
      st.map.shape === "table" ||
      st.map.shape === "tableRow" ||
      st.map.shape === "umlLifeline";

    const leafBoxes = [];
    for (const v of verticesById.values()) {
      const st = v.cell.parsedStyle;
      if (v.isEdgeLabel || isContainerShape(st) || v.cell.id.endsWith("_legend") || v.cell.id.endsWith("_banner")) {
        continue;
      }
      const b = absBounds(v.cell.id);
      if (!b) continue;
      leafBoxes.push({ id: v.cell.id, owner: v.cell.id, x: b.x + 2, y: b.y + 2, w: Math.max(1, b.w - 4), h: Math.max(1, b.h - 4) });
      if (st.map.shape === "umlActor") {
        leafBoxes.push({ id: `${v.cell.id}_label`, owner: v.cell.id, x: b.x - 40, y: b.y + b.h + 2, w: b.w + 80, h: 26 });
      }
    }

    const segEntersBox = (a, b, box) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dirs = [-dx, dx, -dy, dy];
      const dists = [a.x - box.x, box.x + box.w - a.x, a.y - box.y, box.y + box.h - a.y];
      let t0 = 0;
      let t1 = 1;
      for (let k = 0; k < 4; k++) {
        if (dirs[k] === 0) {
          if (dists[k] < 0) return false;
          continue;
        }
        const r = dists[k] / dirs[k];
        if (dirs[k] < 0) {
          if (r > t1) return false;
          t0 = Math.max(t0, r);
        } else {
          if (r < t0) return false;
          t1 = Math.min(t1, r);
        }
      }
      return t1 - t0 > 1e-6;
    };

    const pointOnEdge = (vBounds, stMap, prefix) => {
      const fx = Number(stMap[`${prefix}X`] ?? 0.5);
      const fy = Number(stMap[`${prefix}Y`] ?? 0.5);
      return {
        x: vBounds.x + (Number.isFinite(fx) ? fx : 0.5) * vBounds.w,
        y: vBounds.y + (Number.isFinite(fy) ? fy : 0.5) * vBounds.h,
      };
    };

    for (const c of cells) {
      if (!c.edge || !c.source || !c.target) continue;
      const sb = absBounds(c.source);
      const tb = absBounds(c.target);
      if (!sb || !tb) continue;
      const arr = c.geoEl?.children.find((k) => k.name === "Array" && k.attrs.as === "points");
      const wps = arr ? arr.children.filter((p) => p.name === "mxPoint") : [];
      if (wps.length === 0 && c.parsedStyle.map.edgeStyle) {
        // Straight aligned edge check only when ports force collinear straight axis; skip unrouted browser orthogonal paths
        const sp = pointOnEdge(sb, c.parsedStyle.map, "exit");
        const tp = pointOnEdge(tb, c.parsedStyle.map, "entry");
        if (Math.abs(sp.x - tp.x) > 1 && Math.abs(sp.y - tp.y) > 1) continue;
      }
      const pBounds = absBounds(c.parent);
      const ox = pBounds ? pBounds.x : 0;
      const oy = pBounds ? pBounds.y : 0;
      const poly = [
        pointOnEdge(sb, c.parsedStyle.map, "exit"),
        ...wps.map((p) => ({ x: Number(p.attrs.x) + ox, y: Number(p.attrs.y) + oy })),
        pointOnEdge(tb, c.parsedStyle.map, "entry"),
      ];
      for (let i = 0; i < poly.length - 1; i++) {
        for (const box of leafBoxes) {
          if (box.owner === c.source || box.owner === c.target) continue;
          if (segEntersBox(poly[i], poly[i + 1], box)) {
            errors.push(`[${diagramName}] Edge '${c.id}' cuts through unrelated vertex '${box.id}'.`);
          }
        }
      }
    }
  }

  return { errors, warnings, stats: { vertices: vertexCount, edges: edgeCount } };
}

function validateFile(filePath, options) {
  let xml = fs.readFileSync(filePath, "utf8");
  const appliedRepairs = [];

  if (options.repair) {
    const res = repairDrawioXml(xml);
    if (res.repairs.length > 0) {
      fs.writeFileSync(filePath, res.xml, "utf8");
      xml = res.xml;
      appliedRepairs.push(...res.repairs);
    }
  }

  const parsed = parseXmlTree(xml);
  const errors = [...parsed.errors];
  const warnings = [];
  const tabs = [];

  if (parsed.errors.length === 0) {
    const top = parsed.root.children.find((c) => c.name === "mxfile" || c.name === "mxGraphModel");
    if (!top) {
      errors.push("Root element must be <mxfile> or <mxGraphModel>.");
    } else if (top.name === "mxGraphModel") {
      warnings.push("Standalone <mxGraphModel> without <mxfile><diagram>; prefer wrapping in <mxfile>.");
      const res = validateDiagram({ children: [top] }, "main", xml, options);
      errors.push(...res.errors);
      warnings.push(...res.warnings);
      tabs.push({ id: "main", name: "main", ...res.stats });
    } else {
      const diagrams = top.children.filter((c) => c.name === "diagram");
      if (diagrams.length === 0) {
        errors.push("<mxfile> must contain at least one <diagram> element.");
      }
      const seenDiagIds = new Set();
      for (let i = 0; i < diagrams.length; i++) {
        const d = diagrams[i];
        const did = d.attrs.id ?? "";
        const dname = d.attrs.name ?? did ?? `tab_${i + 1}`;
        if (!did) {
          errors.push(`<diagram name='${dname}'> is missing an 'id' attribute.`);
        } else if (seenDiagIds.has(did)) {
          errors.push(`Duplicate <diagram id='${did}'>.`);
        } else {
          seenDiagIds.add(did);
        }
        const res = validateDiagram(d, dname, xml, options);
        errors.push(...res.errors);
        warnings.push(...res.warnings);
        tabs.push({ id: did, name: dname, ...res.stats });
      }
    }
  }

  return { file: path.resolve(filePath), repairs: appliedRepairs, tabs, errors, warnings };
}

function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const files = args.filter((a) => !a.startsWith("--"));

  if (files.length === 0) {
    console.error("Usage: node validate-drawio.mjs <file.drawio> [--repair] [--strict-warnings] [--audit-crossings] [--json]");
    process.exit(2);
  }

  const options = {
    repair: flags.has("--repair"),
    strictWarnings: flags.has("--strict-warnings"),
    auditCrossings: flags.has("--audit-crossings"),
    json: flags.has("--json"),
  };

  let hasFailure = false;
  const results = [];

  for (const f of files) {
    if (!fs.existsSync(f)) {
      console.error(`[ERROR] File not found: ${f}`);
      hasFailure = true;
      continue;
    }
    const r = validateFile(f, options);
    results.push(r);
    if (r.errors.length > 0 || (options.strictWarnings && r.warnings.length > 0)) {
      hasFailure = true;
    }
  }

  if (options.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      console.log(`File: ${r.file}`);
      if (r.repairs.length > 0) console.log(`  Repaired: ${r.repairs.join(", ")}`);
      for (const t of r.tabs) {
        console.log(`  Tab '${t.name}' (${t.id}): ${t.vertices} vertices, ${t.edges} edges`);
      }
      for (const w of r.warnings) console.warn(`  [WARN] ${w}`);
      for (const e of r.errors) console.error(`  [ERROR] ${e}`);
      if (r.errors.length === 0) {
        console.log(`  PASS (${r.warnings.length} warning(s))`);
      }
    }
  }

  process.exit(hasFailure ? 1 : 0);
}

main();
