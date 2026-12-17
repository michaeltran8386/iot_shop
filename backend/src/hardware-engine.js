// T0 Deterministic Hardware Rule Engine + BOM Calculator + Output Gate (BR-03, BR-04, BR-05, BR-06, BR-07).
// LLM NEVER assigns GPIO pins or computes BOM prices — this module owns 100% of electronic correctness.

import { COMPONENT_OVERRIDES, applyComponentOverride } from "./component-overrides.js";

export const BOARD_RAIL_SAFE_MA = 300;
export const RELAY_ACTIVE_MACRO = "RELAY_MUC_BAT";
export const RELAY_ACTIVE_VALUE = "HIGH";
export const RELAY_IDLE_MACRO = "RELAY_MUC_TAT";
export const SENSOR_DIGITAL_LOGIC = {
  SEN_RAIN: { terminal: "DO", active_level: "LOW", active_meaning_vi: "có nước mưa/ướt (DO = LOW)", inactive_level: "HIGH", inactive_meaning_vi: "khô ráo (DO = HIGH)" },
  SEN_LDR_LIGHT: { terminal: "DO", active_level: "LOW", active_meaning_vi: "trời sáng (DO = LOW)", inactive_level: "HIGH", inactive_meaning_vi: "trời tối (DO = HIGH)" },
  SEN_FLAME: { terminal: "DO", active_level: "LOW", active_meaning_vi: "có lửa (DO = LOW)", inactive_level: "HIGH", inactive_meaning_vi: "không có lửa (DO = HIGH)" },
  SEN_IR_OBSTACLE: { terminal: "OUT", active_level: "LOW", active_meaning_vi: "có vật cản (OUT = LOW)", inactive_level: "HIGH", inactive_meaning_vi: "không có vật cản (OUT = HIGH)" },
  SEN_PIR_HCSR501: { terminal: "OUT", active_level: "HIGH", active_meaning_vi: "có người/chuyển động (OUT = HIGH)", inactive_level: "LOW", inactive_meaning_vi: "không có người (OUT = LOW)" },
};

const WIRE_COLORS = {
  POWER_5V: { hex: "#DC2626", name: "Đỏ" },
  EXT_5V: { hex: "#DC2626", name: "Đỏ (Nguồn phụ 5V)" },
  POWER_3V3: { hex: "#EA580C", name: "Cam" },
  GND: { hex: "#171717", name: "Đen" },
  I2C_SDA: { hex: "#2563EB", name: "Xanh dương" },
  I2C_SCL: { hex: "#CA8A04", name: "Vàng" },
};
const SIGNAL_PALETTE = [
  { hex: "#16A34A", name: "Xanh lá" },
  { hex: "#9333EA", name: "Tím" },
  { hex: "#0891B2", name: "Ngọc" },
  { hex: "#DB2777", name: "Hồng" },
];

const parseJson = (v, fallback = {}) => {
  if (v && typeof v === "object") return v;
  try {
    return JSON.parse(String(v ?? "")) ?? fallback;
  } catch {
    return fallback;
  }
};

const RELAY_CODE = "ACT_RELAY_1CH";
/** Pump / DC fan: switched by a relay contact, never connected straight to the supply */
const isRelayLoad = (schema) => schema.interface_type === "RELAY_LOAD" || Boolean(schema.requires_relay_channel);

/** what firmware-template.js must know about a module beyond its pins */
const driverInfo = (s) => ({ ...(s.firmware_as ? { driver: s.firmware_as } : {}), ...(s.i2c_address ? { i2c_address: s.i2c_address } : {}), ...(s.signal_label_vi ? { signal_label_vi: s.signal_label_vi } : {}) });

/** @param {string} code */
const macroBase = (code) => code.replace(/[^A-Z0-9]+/gi, "_").toUpperCase();
const normTerm = (raw) => String(raw ?? "").trim().toUpperCase();
const isMcuPowerPin = (pin) => ["GND", "3V3", "3.3V", "5V", "VCC", "VIN"].includes(normTerm(pin));

/** Formats a board pin using its physical silkscreen label (E3), e.g. "VIN (5V)" on ESP32/ESP8266. */
export function formatSilkscreenPin(pinId, silkscreenMap = {}) {
  const norm = normTerm(pinId);
  const silk = silkscreenMap?.[norm] ?? silkscreenMap?.[pinId];
  if (!silk || normTerm(silk) === norm) return pinId;
  if (norm === "5V") return `${silk} (5V)`;
  if (norm === "GPIO36" || norm === "GPIO39") return `${pinId} (${silk})`;
  return `${silk} (${pinId})`;
}

/**
 * Classifies whether a wire routes via shared Breadboard power/ground rails rather than direct GPIO or relay load.
 * Matches S-05 schematic routing so checklist text and 2D diagram share a single source of truth.
 * @param {any} w
 * @returns {"GND" | "3V3" | "5V" | null}
 */
export function classifyPowerTarget(w) {
  if (!w) return null;
  if (w.to_node && w.to_node !== "NODE_MCU") return null;
  const toNorm = normTerm(w.to_terminal);
  if (w.wire_role === "GND" || toNorm === "GND") return "GND";
  if (w.wire_role === "POWER_3V3" || toNorm === "3V3" || toNorm === "3.3V") return "3V3";
  if (w.wire_role === "POWER_5V" || w.wire_role === "EXT_5V" || ["5V", "EXT_5V", "VCC", "VIN"].includes(toNorm)) return "5V";
  return null;
}

/**
 * Computes consistent Left/Right Breadboard rail metadata onto modules & wires so checklist and SVG never disagree.
 * @param {{ mcuName: string, silkscreenMap?: Record<string, string>, moduleNodes: any[], wires: any[], activeLeft: Set<string>, activeRight: Set<string> }} args
 */
function annotateSchematicRouting({ mcuName, silkscreenMap = {}, moduleNodes, wires, activeLeft, activeRight }) {
  const extModNode = moduleNodes.find((m) => m.component_code === "PWR_EXT_5V_2A") ?? null;
  const hasExt5v = wires.some((w) => w.to_terminal === "EXT_5V" || w.wire_role === "EXT_5V") || Boolean(extModNode);
  const schematicMods = extModNode ? moduleNodes.filter((m) => m.node_id !== extModNode.node_id) : moduleNodes;
  const modById = new Map(moduleNodes.map((m) => [m.node_id, m]));

  const extraLeft = new Set([...activeLeft].filter((p) => normTerm(p) !== "EXT_5V"));
  const extraRight = new Set([...activeRight].filter((p) => normTerm(p) !== "EXT_5V"));
  for (const w of wires) {
    if (normTerm(w.to_terminal) === "EXT_5V" || (w.to_node && w.to_node !== "NODE_MCU")) continue;
    if (!extraLeft.has(w.to_terminal) && !extraRight.has(w.to_terminal)) {
      if (isMcuPowerPin(w.to_terminal)) extraLeft.add(w.to_terminal);
      else extraRight.add(w.to_terminal);
    }
  }

  const feederOf = new Map(wires.filter((w) => w.to_node && w.to_node !== "NODE_MCU").map((w) => [w.from_node, w.to_node]));
  const leftMods = [];
  const rightMods = [];
  for (const m of schematicMods.filter((x) => !feederOf.has(x.node_id))) {
    const mWires = wires.filter((w) => w.from_node === m.node_id && !classifyPowerTarget(w) && (!w.to_node || w.to_node === "NODE_MCU"));
    const goesLeft = mWires.some((w) => extraLeft.has(w.to_terminal));
    const goesRight = mWires.some((w) => extraRight.has(w.to_terminal));
    if (goesLeft && !goesRight) leftMods.push(m);
    else if (goesRight && leftMods.length > rightMods.length) rightMods.push(m);
    else if (leftMods.length <= rightMods.length) leftMods.push(m);
    else rightMods.push(m);
  }
  for (const m of schematicMods.filter((x) => feederOf.has(x.node_id))) {
    const targetCol = [leftMods, rightMods].find((col) => col.some((x) => x.node_id === feederOf.get(m.node_id))) ?? leftMods;
    const feederIdx = targetCol.findIndex((x) => x.node_id === feederOf.get(m.node_id));
    targetCol.splice(feederIdx + 1, 0, m);
  }

  const modSideMap = new Map();
  for (const m of leftMods) {
    m.side = "left";
    modSideMap.set(m.node_id, "left");
  }
  for (const m of rightMods) {
    m.side = "right";
    modSideMap.set(m.node_id, "right");
  }
  if (extModNode) extModNode.side = "center";

  const railUsage = {
    GND: wires.some((w) => classifyPowerTarget(w) === "GND"),
    "3V3": wires.some((w) => classifyPowerTarget(w) === "3V3"),
    "5V": wires.some((w) => classifyPowerTarget(w) === "5V"),
  };

  const annotatedWires = wires.map((w) => {
    const pwr = classifyPowerTarget(w);
    const side = extModNode && w.from_node === extModNode.node_id ? "left" : (modSideMap.get(w.from_node) ?? "left");
    const sideVi = side === "left" ? "trái" : "phải";
    if (pwr) {
      const breadboardRail = pwr === "GND" ? "-GND" : pwr === "3V3" ? "+3V3" : hasExt5v ? "+5V*" : "+5V";
      const railHuman = pwr === "GND" ? "-GND" : pwr === "3V3" ? "+3V3" : hasExt5v ? "+5V* (Nguồn ngoài)" : "+5V";
      const schematicRail = pwr === "GND" ? "−GND" : pwr === "3V3" ? "+3V3" : hasExt5v ? "+5V* (Nguồn ngoài)" : "+5V";
      return {
        ...w,
        via_breadboard: true,
        breadboard_side: side,
        breadboard_rail: breadboardRail,
        schematic_to_label: `Breadboard (${sideVi}) ${schematicRail}`,
        checklist_target_vi: `thanh ${railHuman} của breadboard ${sideVi}`,
      };
    }
    if (w.to_node && w.to_node !== "NODE_MCU") {
      const targetMod = modById.get(w.to_node);
      return {
        ...w,
        via_breadboard: false,
        checklist_target_vi: `chân ${w.to_terminal} trên ${targetMod?.instance_label_vi ?? w.to_node}`,
      };
    }
    const pinText = formatSilkscreenPin(w.to_terminal, silkscreenMap);
    return {
      ...w,
      via_breadboard: false,
      checklist_target_vi: `chân ${pinText} trên ${mcuName}`,
    };
  });

  return { annotatedWires, railUsage, hasExt5v };
}

/**
 * Validate connectivity vs MCU built-in WiFi (BR-03) and normalize required components + automatic relay/power accessories (BR-05).
 */
export function runHardwareRuleEngine({ mcu: rawMcu, componentsMap: rawComponentsMap, specCard, ownedMap, previousSnapshot = null }) {
  const mcu = applyComponentOverride(rawMcu);
  const componentsMap = new Map([...rawComponentsMap.entries()].map(([k, v]) => [k, applyComponentOverride(v)]));
  const mode = specCard.connectivity_mode ?? "OFFLINE";
  if ((mode === "BLYNK" || mode === "SUPABASE_WEB") && !Number(mcu.has_builtin_wifi)) {
    return {
      ok: false,
      httpStatus: 422,
      code: "ERR_WIFI_UNSUPPORTED_ON_MCU",
      message_vi: `Mạch ${mcu.name_vi} không có WiFi tích hợp nên không thể kết nối trực tiếp với ${mode === "BLYNK" ? "Blynk" : "Web Supabase"}.`,
      resolution_options: [
        { action: "SWITCH_MCU", target_mcu: "MCU_ESP32_DEVKIT_V1", label_vi: "Đổi sang mạch ESP32 DevKit V1 (có WiFi + nhiều chân GPIO)" },
        { action: "SWITCH_MCU", target_mcu: "MCU_ESP8266_NODEMCU", label_vi: "Đổi sang mạch ESP8266 NodeMCU (có WiFi)" },
        { action: "SWITCH_CONNECTIVITY", target_mode: "OFFLINE", label_vi: "Giữ mạch Arduino Uno R3 và chuyển sang chế độ Offline tại chỗ" },
      ],
    };
  }

  // Gather active component counts from specCard
  const tally = new Map();
  tally.set(mcu.component_code, 1);
  for (const item of specCard.required_components_tally ?? []) {
    if (!item?.component_code || item.component_code === mcu.component_code) continue;
    const qty = Number(item.qty_required ?? 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      return { ok: false, httpStatus: 400, code: "ERR_INVALID_QTY", message_vi: `Số lượng linh kiện ${item.component_code} phải là số nguyên trong đoạn [1, 20].` };
    }
    const comp = componentsMap.get(item.component_code);
    if (!comp) return { ok: false, httpStatus: 400, code: "ERR_UNKNOWN_COMPONENT", message_vi: `Không tìm thấy linh kiện ${item.component_code} trong Kho.` };
    // BR-15: the tally of a Spec Card saved before an MCU switch may still hold the old board; only the chosen one is used
    if (comp.category === "MCU") continue;
    if (comp.status !== "ACTIVE") return { ok: false, httpStatus: 409, code: "ERR_ARCHIVED_COMPONENT", message_vi: `Linh kiện ${comp.name_vi} đã ngừng sử dụng, vui lòng thay thế bằng linh kiện đang hỗ trợ.` };
    tally.set(item.component_code, (tally.get(item.component_code) ?? 0) + qty);
  }

  // Ensure every component referenced in enabled functions is included
  for (const fn of specCard.functions ?? []) {
    if (fn.enabled === false) continue;
    for (const code of [...(fn.input_component_codes ?? []), ...(fn.output_component_codes ?? [])]) {
      const comp = componentsMap.get(code);
      if (!comp) return { ok: false, httpStatus: 400, code: "ERR_UNKNOWN_COMPONENT", message_vi: `Chức năng "${fn.title_vi}" tham chiếu linh kiện chưa có trong Kho: ${code}.` };
      if (comp.status !== "ACTIVE") return { ok: false, httpStatus: 409, code: "ERR_ARCHIVED_COMPONENT", message_vi: `Linh kiện ${comp.name_vi} hiện đang ngừng sử dụng.` };
      if (!tally.has(code)) tally.set(code, 1);
    }
  }

  // BR-05: Relay auto-insertion for heavy relay loads (Pump / DC Fan), one relay channel per load
  let relayLoadsCount = 0;
  for (const [code, qty] of tally.entries()) {
    if (isRelayLoad(parseJson(componentsMap.get(code)?.pin_schema_json, {}))) relayLoadsCount += qty;
  }
  const existingRelays = tally.get(RELAY_CODE) ?? 0;
  if (relayLoadsCount > existingRelays) {
    if (componentsMap.get(RELAY_CODE)?.status !== "ACTIVE") {
      return { ok: false, httpStatus: 409, code: "ERR_ARCHIVED_COMPONENT", message_vi: "Bơm/Quạt cần Module Rơ-le nhưng Rơ-le đang không khả dụng trong Kho, nên không thể nối dây an toàn." };
    }
    tally.set(RELAY_CODE, relayLoadsCount);
  }

  // BR-05 / B3: Power consumption & external 5V check (any 5V module, >= 1 Servo, relay load, or > 300mA triggers PWR_EXT_5V_2A + common GND)
  let totalBoardRailMa = 0;
  let hasExternalPowerComponent = false;
  let hasAny5VModule = false;
  // POWER_LOGIC = the rail equal to the logic level of the chosen board, so on Uno it is a 5V module like any other
  const logicV = Number(mcu.logic_voltage_v ?? 3.3);
  const logicRail = logicV > 4 ? "POWER_5V" : "POWER_3V3";
  const servoCount = tally.get("ACT_SERVO_SG90") ?? 0;
  for (const [code, qty] of tally.entries()) {
    if (code === mcu.component_code || code === "PWR_EXT_5V_2A") continue;
    const comp = componentsMap.get(code);
    if (!comp) continue;
    if (Number(comp.requires_external_power)) hasExternalPowerComponent = true;
    else totalBoardRailMa += Number(comp.peak_current_ma ?? 0) * qty;
    const sch = parseJson(comp.pin_schema_json, {});
    if ((sch.module_terminals ?? []).some((t) => ["POWER_5V", "EXT_5V"].includes(t.connects_to === "POWER_LOGIC" ? logicRail : t.connects_to))) {
      hasAny5VModule = true;
    }
  }
  const boardMaxMa = Math.min(Number(mcu.peak_current_ma ?? BOARD_RAIL_SAFE_MA), BOARD_RAIL_SAFE_MA);
  const needsExternal5V = hasAny5VModule || hasExternalPowerComponent || servoCount >= 1 || totalBoardRailMa > boardMaxMa;
  if (needsExternal5V && !tally.has("PWR_EXT_5V_2A") && componentsMap.get("PWR_EXT_5V_2A")?.status === "ACTIVE") {
    tally.set("PWR_EXT_5V_2A", 1);
  }

  // BR-04: a signal must suit both ends, otherwise the board or the module can be damaged
  for (const code of tally.keys()) {
    const comp = componentsMap.get(code);
    const s = parseJson(comp?.pin_schema_json, {});
    const tooHighForModule = s.signal_in_max_v && logicV > Number(s.signal_in_max_v);
    const tooHighForBoard = s.signal_out_v && Number(s.signal_out_v) > logicV + 0.3;
    if (!tooHighForModule && !tooHighForBoard) continue;
    return {
      ok: false,
      httpStatus: 422,
      code: "ERR_LOGIC_VOLTAGE",
      message_vi: tooHighForBoard
        ? `${comp.name_vi} xuất tín hiệu ${s.signal_out_v}V, có thể làm hỏng chân ${logicV}V của ${mcu.name_vi}. Hãy chọn linh kiện tương đương loại 3.3V hoặc dùng mạch 5V.`
        : `${comp.name_vi} chỉ chịu tín hiệu tới ${s.signal_in_max_v}V, không nối thẳng được vào chân ${logicV}V của ${mcu.name_vi}. Hãy dùng mạch 3.3V.`,
      resolution_options: tooHighForBoard
        ? mode === "OFFLINE" ? [{ action: "SWITCH_MCU", target_mcu: "MCU_ARDUINO_UNO_R3", label_vi: "Đổi sang mạch Arduino Uno R3 (tín hiệu 5V)" }] : []
        : [{ action: "SWITCH_MCU", target_mcu: "MCU_ESP32_DEVKIT_V1", label_vi: "Đổi sang mạch ESP32 DevKit V1 (tín hiệu 3.3V)" }],
    };
  }

  // Build deterministic pin allocation (BR-04)
  const mcuSchema = parseJson(mcu.pin_schema_json, {});
  const pins = [...(mcuSchema.pins ?? [])];
  const forbidden = new Set(mcuSchema.forbidden_pins ?? []);
  const pinMap = new Map(pins.map((p) => [p.pin_id, p]));
  const usedPins = new Set();
  let i2cClaimed = false;
  const usedI2cAddresses = new Set();
  let spiClaimed = false;
  let uartClaimed = false;

  // Pin Affinity from previous version (UC-05)
  const prevMap = new Map();
  if (previousSnapshot?.wiring_view_json) {
    const prevWiring = parseJson(previousSnapshot.wiring_view_json, {});
    for (const c of prevWiring.pin_constants ?? []) {
      prevMap.set(`${c.instance_key}:${c.terminal}`, c.pin_id);
    }
  }

  // Expand module instances excluding MCU & PWR_EXT
  /** @type {{instance_key: string, node_id: string, component_code: string, comp: any, schema: any, label: string}[]} */
  const instances = [];
  let modIdx = 1;
  for (const [code, qty] of tally.entries()) {
    if (code === mcu.component_code) continue;
    const comp = componentsMap.get(code);
    const schema = parseJson(comp.pin_schema_json, {});
    for (let i = 1; i <= qty; i++) {
      instances.push({
        instance_key: qty > 1 ? `${code}#${i}` : code,
        node_id: `NODE_MOD_${modIdx++}`,
        component_code: code,
        comp,
        schema,
        label: qty > 1 ? `${comp.name_vi} #${i}` : comp.name_vi,
      });
    }
  }

  // Sort by highest constraint priority: I2C -> SPI -> UART_AUX -> ADC -> PWM -> ONEWIRE -> DIGITAL_OUT -> DIGITAL_IN
  const priorityScore = (inst) => {
    const t = inst.schema.interface_type;
    if (t === "I2C") return 1;
    if (t === "SPI") return 2;
    if (t === "UART_AUX") return 3;
    if (t === "ADC") return 4;
    if (t === "PWM") return 5;
    if (t === "ONEWIRE" || t === "DIGITAL_ARRAY" || t === "DIGITAL_DUAL") return 6;
    if (t === "DIGITAL_IN" || t === "DIGITAL_IN_PULLUP") return 7;
    if (t === "DIGITAL_OUT") return 8;
    return 9;
  };
  instances.sort((a, b) => priorityScore(a) - priorityScore(b));

  // BR-05: pair every relay load with its own relay channel: EXT_5V -> COM, NO -> load (+)
  const relayInstances = instances.filter((i) => i.component_code === RELAY_CODE);
  const relayLoads = instances.filter((i) => isRelayLoad(i.schema));
  const relayOfLoad = new Map(relayLoads.map((load, i) => [load.instance_key, relayInstances[i]]));
  const loadOfRelay = new Map(relayLoads.map((load, i) => [relayInstances[i].instance_key, load]));

  const allocatePin = (cap, preferredPinId, allowDigitalFallback = false, termMeta = {}) => {
    const isInputCap = ["DIGITAL_IN", "DIGITAL_IN_PULLUP", "ADC", "ONEWIRE", "UART_RX"].includes(cap);
    const isBootPinSafe = (p, requiredCap) => {
      if (!p.boot_level) return true;
      if (["DIGITAL_IN", "DIGITAL_IN_PULLUP", "ADC", "ONEWIRE", "UART_RX"].includes(requiredCap)) {
        // Push-pull sensors switch between active_level and idle_level; never assign if either opposes boot_level
        return Boolean(termMeta.active_level && termMeta.idle_level && termMeta.active_level === p.boot_level && termMeta.idle_level === p.boot_level);
      }
      const idleOut = termMeta.idle_output_level ?? "LOW";
      return p.boot_level === idleOut && termMeta.output_safe_for_low_boot !== false;
    };

    const isOk = (p, requiredCap) =>
      p &&
      !forbidden.has(p.pin_id) &&
      !usedPins.has(p.pin_id) &&
      (p.caps ?? []).includes(requiredCap) &&
      !(["DIGITAL_OUT", "PWM", "DIGITAL_IN_PULLUP"].includes(requiredCap) && p.input_only) &&
      !(requiredCap === "DIGITAL_IN_PULLUP" && p.no_pullup) &&
      isBootPinSafe(p, requiredCap);

    if (preferredPinId && isOk(pinMap.get(preferredPinId), cap)) {
      usedPins.add(preferredPinId);
      return pinMap.get(preferredPinId);
    }

    const orderFor = (targetCap) =>
      [...pins].sort((a, b) => {
        if (targetCap === "DIGITAL_IN" && Boolean(a.input_only) !== Boolean(b.input_only)) return a.input_only ? -1 : 1;
        if (targetCap === "DIGITAL_OUT" && Boolean(a.prefer_simple_output) !== Boolean(b.prefer_simple_output)) {
          return a.prefer_simple_output ? -1 : 1;
        }
        if (targetCap === "DIGITAL_IN" && Boolean(a.prefer_simple_output) !== Boolean(b.prefer_simple_output)) {
          return a.prefer_simple_output ? 1 : -1;
        }
        if (Boolean(a.boot_sensitive) !== Boolean(b.boot_sensitive)) return a.boot_sensitive ? 1 : -1;
        return 0;
      });

    const ordered = orderFor(cap);
    const match = ordered.find((p) => isOk(p, cap));
    if (match) {
      usedPins.add(match.pin_id);
      return match;
    }
    if (cap === "ONEWIRE") {
      // a one-wire line works on any free two-way pin that does not decide how the board boots (D6, D7 on ESP8266; D0 has no pull-up and is too limited)
      const two = ordered.find((p) => !p.boot_sensitive && !p.input_only && !p.no_pullup && isOk(p, "DIGITAL_IN") && isOk(p, "DIGITAL_OUT"));
      if (two) {
        usedPins.add(two.pin_id);
        return two;
      }
    }
    if (allowDigitalFallback && isInputCap) {
      const fb = orderFor("DIGITAL_IN").find((p) => isOk(p, "DIGITAL_IN"));
      if (fb) {
        usedPins.add(fb.pin_id);
        return { ...fb, used_fallback_digital: true };
      }
    }
    return null;
  };

  /** @type {{macro_name: string, pin_number_in_code: string, pin_id: string, board_label: string, component_code: string, instance_key: string, terminal: string, connects_to: string, digital_fallback?: boolean, driver?: string, i2c_address?: string, signal_label_vi?: string, drives_component_code?: string, drives_instance_key?: string}[]} */
  const pinConstants = [];
  /** @type {any[]} */
  const wires = [];
  /** @type {any[]} */
  const powerWarnings = [];
  const moduleNodes = [];
  const activeLeft = new Set(["3V3", "GND"]);
  const activeRight = new Set(["GND"]);
  let wireIdx = 1;
  let colorIdx = 0;

  if (needsExternal5V) {
    const pin5vName = formatSilkscreenPin("5V", mcuSchema.board_silkscreen);
    powerWarnings.push({
      severity: "HIGH",
      title_vi: "Bắt buộc dùng Nguồn phụ 5V ngoài & Nối chung GND",
      message_vi: `Mạch có linh kiện dùng 5V (${totalBoardRailMa} mA trên rail mạch${servoCount > 0 ? `, gồm ${servoCount} Servo` : ""}${hasExternalPowerComponent ? ", có Bơm/Quạt/Rơ-le" : ""}). Tuyệt đối không lấy nguồn 5V trực tiếp từ chân ${pin5vName} của ${mcu.name_vi}; hệ thống đã cấp toàn bộ đường +5V qua Nguồn phụ 5V-2A ngoài — BẮT BUỘC nối chung dây GND với ${mcu.name_vi}.`,
    });
  }

  if (relayLoads.length) {
    powerWarnings.push({
      severity: "HIGH",
      title_vi: "Thử Rơ-le trước khi nối Bơm/Quạt",
      message_vi: `Dương nguồn phụ 5V vào chân COM, chân NO của Rơ-le ra cực dương Bơm/Quạt. Nạp code và kiểm tra Rơ-le nhả khi chưa kích rồi mới nối tải; nếu Rơ-le đóng ngay lúc nghỉ thì module kích mức THẤP, hãy đổi ${RELAY_ACTIVE_MACRO} trong code thành LOW.`,
    });
  }

  for (const code of tally.keys()) {
    const comp = componentsMap.get(code);
    const note = parseJson(comp?.pin_schema_json, {}).usage_note_vi;
    if (note) powerWarnings.push({ severity: "INFO", title_vi: `Lưu ý khi dùng ${comp.name_vi}`, message_vi: `${comp.name_vi}: ${note}` });
  }
  const noCurrent = [...tally.keys()].map((c) => componentsMap.get(c)).filter((c) => parseJson(c?.pin_schema_json, {}).current_unknown);
  if (noCurrent.length) {
    powerWarnings.push({ severity: "INFO", title_vi: "Chưa đủ số liệu dòng điện", message_vi: `Kho chưa có dòng tiêu thụ của ${noCurrent.map((c) => c.name_vi).join(", ")}, nên tổng dòng thực tế có thể cao hơn ${totalBoardRailMa} mA. Nếu mạch tự khởi động lại, hãy dùng nguồn phụ 5V.` });
  }

  for (const inst of instances) {
    const terminals = inst.schema.module_terminals ?? [];
    const drivenLoad = loadOfRelay.get(inst.instance_key);
    moduleNodes.push({
      node_id: inst.node_id,
      component_code: inst.component_code,
      instance_label_vi: inst.label,
      terminals: [...new Set([...terminals.map((t) => t.terminal), ...(drivenLoad ? ["COM", "NO"] : [])])],
    });
    if (drivenLoad) {
      wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: "COM", to_node: "NODE_MCU", to_terminal: "EXT_5V", wire_role: "EXT_5V", color_hex: WIRE_COLORS.EXT_5V.hex, color_name_vi: WIRE_COLORS.EXT_5V.name });
      activeRight.add("EXT_5V");
    }

    if (inst.component_code === "COM_RFID_RC522") {
      powerWarnings.push({
        severity: "HIGH",
        title_vi: "Cảnh báo điện áp 3.3V cho RFID RC522",
        message_vi: inst.schema.voltage_warning_vi ?? "Chân 3.3V của RFID RC522 BẮT BUỘC cắm vào chân 3V3 (cấm cắm 5V gây cháy chip).",
      });
    }

    const mcuLogicV = Number(mcu.logic_voltage_v ?? 3.3);
    const compLogicV = Number(inst.comp.logic_voltage_v ?? 3.3);
    const inputSignalTerms = terminals.filter((t) => ["DIGITAL_IN", "ADC", "ONEWIRE", "UART_RX"].includes(t.connects_to));
    const needsInputDivider = compLogicV > mcuLogicV && inputSignalTerms.length > 0;
    if (needsInputDivider) {
      const termList = inputSignalTerms.map((t) => t.terminal).join(", ");
      powerWarnings.push({
        severity: "HIGH",
        title_vi: `Cần chia áp tín hiệu ${compLogicV}V → ${mcuLogicV}V cho ${inst.label}`,
        message_vi: `Chân ${termList} của ${inst.label} xuất tín hiệu mức ${compLogicV}V trong khi ${mcu.name_vi} dùng logic ${mcuLogicV}V. Hãy mắc bộ chia áp (trở 1 kΩ từ chân ${termList} tới chân GPIO, trở 2 kΩ từ chân GPIO xuống GND) để bảo vệ vi điều khiển.`,
      });
    }
    const mcuOutputTerms = terminals.filter((t) => ["SPI_MOSI", "SPI_SCK", "DIGITAL_OUT", "PWM", "UART_TX"].includes(t.connects_to));
    if (mcuLogicV > compLogicV && inst.comp.operating_voltage === "3.3V" && mcuOutputTerms.length > 0) {
      powerWarnings.push({
        severity: "HIGH",
        title_vi: `Cảnh báo mức logic ${mcuLogicV}V → 3.3V cho ${inst.label}`,
        message_vi: `${mcu.name_vi} xuất tín hiệu mức ${mcuLogicV}V trong khi ${inst.label} là chip 3.3V. Khuyên dùng module chuyển mức logic ${mcuLogicV}V↔3.3V hoặc bộ chia áp (1 kΩ + 2 kΩ) trên các chân nhận tín hiệu từ MCU (${mcuOutputTerms.map((t) => t.terminal).join(", ")}).`,
      });
    }

    // Reserve I2C bus if I2C module
    if (inst.schema.interface_type === "I2C") {
      const addr = inst.schema.i2c_address ?? "0x27";
      if (usedI2cAddresses.has(addr)) {
        return { ok: false, httpStatus: 422, code: "ERR_I2C_ADDRESS_CONFLICT", message_vi: `Xung đột địa chỉ I2C (${addr}) giữa 2 thiết bị dùng chung bus I2C.` };
      }
      usedI2cAddresses.add(addr);
      if (!i2cClaimed && mcuSchema.i2c_default) {
        usedPins.add(mcuSchema.i2c_default.sda);
        usedPins.add(mcuSchema.i2c_default.scl);
        i2cClaimed = true;
      }
    }

    // Reserve SPI bus if SPI module
    if (inst.schema.interface_type === "SPI" && !spiClaimed && mcuSchema.spi_default) {
      usedPins.add(mcuSchema.spi_default.mosi);
      usedPins.add(mcuSchema.spi_default.miso);
      usedPins.add(mcuSchema.spi_default.sck);
      spiClaimed = true;
    }

    for (const term of terminals) {
      const cto = term.connects_to === "POWER_LOGIC" ? logicRail : term.connects_to;
      if (cto === "RELAY_COM" || cto === "RELAY_NO") continue;
      if (cto === "GND") {
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: "GND", wire_role: "GND", color_hex: WIRE_COLORS.GND.hex, color_name_vi: WIRE_COLORS.GND.name });
        continue;
      }
      if (cto === "POWER_3V3") {
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: "3V3", wire_role: "POWER_3V3", color_hex: WIRE_COLORS.POWER_3V3.hex, color_name_vi: WIRE_COLORS.POWER_3V3.name });
        continue;
      }
      const relay = relayOfLoad.get(inst.instance_key);
      if (relay && (cto === "POWER_5V" || cto === "EXT_5V")) {
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: relay.node_id, to_terminal: "NO", wire_role: "EXT_5V", color_hex: WIRE_COLORS.EXT_5V.hex, color_name_vi: WIRE_COLORS.EXT_5V.name });
        continue;
      }
      if (cto === "POWER_5V" || cto === "EXT_5V") {
        const useExt = cto === "EXT_5V" || needsExternal5V;
        wires.push({
          wire_id: `W-${String(wireIdx++).padStart(2, "0")}`,
          from_node: inst.node_id,
          from_terminal: term.terminal,
          to_node: "NODE_MCU",
          to_terminal: useExt ? "EXT_5V" : "5V",
          wire_role: useExt ? "EXT_5V" : "POWER_5V",
          color_hex: WIRE_COLORS.POWER_5V.hex,
          color_name_vi: useExt ? WIRE_COLORS.EXT_5V.name : WIRE_COLORS.POWER_5V.name,
        });
        if (useExt) activeRight.add("EXT_5V");
        continue;
      }
      if (cto === "I2C_SDA" || cto === "I2C_SCL") {
        const pinId = cto === "I2C_SDA" ? mcuSchema.i2c_default?.sda : mcuSchema.i2c_default?.scl;
        const p = pinMap.get(pinId);
        activeRight.add(pinId);
        wires.push({
          wire_id: `W-${String(wireIdx++).padStart(2, "0")}`,
          from_node: inst.node_id,
          from_terminal: term.terminal,
          to_node: "NODE_MCU",
          to_terminal: pinId,
          wire_role: cto,
          color_hex: WIRE_COLORS[cto].hex,
          color_name_vi: WIRE_COLORS[cto].name,
        });
        pinConstants.push({
          macro_name: `PIN_${macroBase(inst.instance_key)}_${term.terminal}`,
          pin_number_in_code: p?.code_id ?? pinId,
          pin_id: pinId,
          board_label: p?.label ?? pinId,
          component_code: inst.component_code,
          instance_key: inst.instance_key,
          terminal: term.terminal,
          connects_to: cto,
          ...driverInfo(inst.schema),
        });
        continue;
      }
      if (cto === "SPI_MOSI" || cto === "SPI_MISO" || cto === "SPI_SCK") {
        const key = cto.replace("SPI_", "").toLowerCase();
        const pinId = mcuSchema.spi_default?.[key];
        const col = SIGNAL_PALETTE[colorIdx++ % SIGNAL_PALETTE.length];
        activeRight.add(pinId);
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: pinId, wire_role: "SIGNAL_GPIO", color_hex: col.hex, color_name_vi: col.name });
        pinConstants.push({
          macro_name: `PIN_${macroBase(inst.instance_key)}_${macroBase(term.terminal)}`,
          pin_number_in_code: pinMap.get(pinId)?.code_id ?? pinId,
          pin_id: pinId,
          board_label: pinMap.get(pinId)?.label ?? pinId,
          component_code: inst.component_code,
          instance_key: inst.instance_key,
          terminal: term.terminal,
          connects_to: cto,
          ...driverInfo(inst.schema),
        });
        continue;
      }
      if (cto === "UART_RX" || cto === "UART_TX") {
        const aux = mcuSchema.uart_aux?.[0];
        if (!aux) return { ok: false, httpStatus: 422, code: "ERR_INSUFFICIENT_PINS", message_vi: `Mạch ${mcu.name_vi} không có cổng UART phụ cho ${inst.label}.` };
        const pinId = cto === "UART_RX" ? aux.rx : aux.tx;
        if (!uartClaimed) {
          if (usedPins.has(aux.rx) || usedPins.has(aux.tx)) {
            return { ok: false, httpStatus: 422, code: "ERR_INSUFFICIENT_PINS", message_vi: `Chân UART phụ (${aux.rx}/${aux.tx}) đã bị chiếm bởi linh kiện khác.` };
          }
          usedPins.add(aux.rx);
          usedPins.add(aux.tx);
          uartClaimed = true;
        }
        const p = pinMap.get(pinId);
        const col = SIGNAL_PALETTE[colorIdx++ % SIGNAL_PALETTE.length];
        activeLeft.add(pinId);
        wires.push({ wire_id: `W-${String(wireIdx++).padStart(2, "0")}`, from_node: inst.node_id, from_terminal: term.terminal, to_node: "NODE_MCU", to_terminal: pinId, wire_role: "SIGNAL_GPIO", color_hex: col.hex, color_name_vi: col.name });
        pinConstants.push({
          macro_name: `PIN_${macroBase(inst.instance_key)}_${term.terminal}`,
          pin_number_in_code: p?.code_id ?? pinId,
          pin_id: pinId,
          board_label: p?.label ?? pinId,
          component_code: inst.component_code,
          instance_key: inst.instance_key,
          terminal: term.terminal,
          connects_to: cto,
          ...driverInfo(inst.schema),
        });
        continue;
      }

      // Single GPIO / ADC / PWM / ONEWIRE / DIGITAL_IN_PULLUP pin
      const preferred = prevMap.get(`${inst.instance_key}:${term.terminal}`);
      const termMeta = {
        active_level: term.active_level ?? inst.schema.active_level,
        idle_level: term.idle_level ?? inst.schema.idle_level,
        idle_output_level: term.idle_output_level ?? inst.schema.idle_output_level,
        // a knowledge-base module (e.g. another servo) follows the boot rule of the driver it behaves like
        output_safe_for_low_boot: inst.schema.output_safe_for_low_boot ?? COMPONENT_OVERRIDES[inst.schema.firmware_as]?.schema_extra?.output_safe_for_low_boot,
      };
      const allocated = allocatePin(cto, preferred, Boolean(inst.schema.supports_digital_fallback), termMeta);
      if (!allocated) {
        return {
          ok: false,
          httpStatus: 422,
          code: "ERR_INSUFFICIENT_PINS",
          message_vi: `Mạch ${mcu.name_vi} không đủ chân an toàn loại ${cto} cho linh kiện "${inst.label}"${mcu.component_code === "MCU_ESP8266_NODEMCU" ? " (các chân D3/D4/D8 bị khóa để tránh lỗi khởi động boot)" : ""}. Hãy đổi lên mạch ESP32 DevKit V1 hoặc giảm bớt chức năng phụ.`,
          resolution_options: mcu.component_code !== "MCU_ESP32_DEVKIT_V1" ? [{ action: "SWITCH_MCU", target_mcu: "MCU_ESP32_DEVKIT_V1", label_vi: "Đổi sang ESP32 DevKit V1 (nhiều chân GPIO & 6 chân ADC1)" }] : [],
        };
      }
      if (allocated.used_fallback_digital) {
        const wantsAnalog = (specCard.functions ?? []).some(
          (f) =>
            f.enabled !== false &&
            (f.input_component_codes ?? []).includes(inst.component_code) &&
            (/%|phan tram|gia tri|lcd|dht|nhiet do|do am|nong do/i.test(`${f.title_vi} ${f.condition_vi}`) ||
              (f.output_component_codes ?? []).includes("DSP_LCD_1602_I2C") ||
              mode !== "OFFLINE"),
        );
        powerWarnings.push({
          severity: "INFO",
          title_vi: `${inst.label} chuyển sang chân DO (ngưỡng biến trở)`,
          message_vi: `${inst.label} dùng chân DO (bật/tắt theo ngưỡng chỉnh bằng biến trở trên module) vì ${mcu.name_vi} chỉ có 1 chân analog A0.${wantsAnalog ? " Chức năng có nhu cầu đo giá trị analog/phần trăm — gợi ý đổi sang ESP32 DevKit V1 để có 6 kênh ADC1." : ""}`,
        });
      }
      // An analog module read as a digital threshold is wired from its DO pin, not from A0
      const terminalName = allocated.used_fallback_digital ? "DO" : term.terminal;
      const col = SIGNAL_PALETTE[colorIdx++ % SIGNAL_PALETTE.length];
      if (allocated.input_only || cto === "ADC") activeLeft.add(allocated.pin_id);
      else activeRight.add(allocated.pin_id);
      const wireNotes = [];
      if (allocated.used_fallback_digital) wireNotes.push("Dùng chân DO (bật/tắt theo ngưỡng chỉnh bằng biến trở trên module vì ESP8266 chỉ có 1 chân A0).");
      if (needsInputDivider && ["DIGITAL_IN", "ADC", "ONEWIRE"].includes(cto)) wireNotes.push(`Mắc qua cầu chia áp 1 kΩ + 2 kΩ (hạ tín hiệu ${compLogicV}V → ${mcuLogicV}V an toàn cho chân MCU).`);
      wires.push({
        wire_id: `W-${String(wireIdx++).padStart(2, "0")}`,
        from_node: inst.node_id,
        from_terminal: terminalName,
        to_node: "NODE_MCU",
        to_terminal: allocated.pin_id,
        wire_role: "SIGNAL_GPIO",
        color_hex: col.hex,
        color_name_vi: col.name,
        note_vi: wireNotes.length ? wireNotes.join(" ") : undefined,
      });
      pinConstants.push({
        macro_name: `PIN_${macroBase(inst.instance_key)}_${macroBase(terminalName)}`,
        pin_number_in_code: allocated.code_id ?? allocated.pin_id,
        pin_id: allocated.pin_id,
        board_label: allocated.label ?? allocated.pin_id,
        component_code: inst.component_code,
        instance_key: inst.instance_key,
        terminal: terminalName,
        connects_to: cto,
        ...driverInfo(inst.schema),
        ...(allocated.used_fallback_digital ? { digital_fallback: true } : {}),
        ...(drivenLoad ? { drives_component_code: drivenLoad.component_code, drives_instance_key: drivenLoad.instance_key } : {}),
      });
    }
  }

  const { annotatedWires, railUsage, hasExt5v } = annotateSchematicRouting({
    mcuName: mcu.name_vi,
    silkscreenMap: mcuSchema.board_silkscreen ?? {},
    moduleNodes,
    wires,
    activeLeft,
    activeRight,
  });
  if (!hasExt5v && railUsage["5V"]) activeRight.add("5V");

  // Step-by-step wiring checklist (Safety first: GND -> 3.3V -> 5V/EXT_5V -> Signals), derived from annotatedWires
  const sortedWires = [...annotatedWires].sort((a, b) => {
    const rank = (r) => (r === "GND" ? 1 : r === "POWER_3V3" ? 2 : r === "POWER_5V" || r === "EXT_5V" ? 3 : 4);
    return rank(a.wire_role) - rank(b.wire_role);
  });
  const modMap = new Map(moduleNodes.map((m) => [m.node_id, m]));
  const rawSteps = [];
  if (railUsage.GND || hasExt5v) {
    rawSteps.push({
      phase_vi: "Bước nối đất chung (GND)",
      wire_id: "FEED_GND_TOP",
      color_hex: WIRE_COLORS.GND.hex,
      instruction_vi: `Dùng dây màu Đen nối chân GND trên ${mcu.name_vi} vào thanh -GND của breadboard (nối thông cả 2 dải trái & phải).`,
    });
  }
  if (hasExt5v) {
    rawSteps.push({
      phase_vi: "Bước nối đất chung (GND)",
      wire_id: "FEED_EXT_GND",
      color_hex: WIRE_COLORS.GND.hex,
      instruction_vi: "Dùng dây màu Đen nối cực âm (-) của Nguồn phụ 5V ngoài vào thanh -GND của breadboard để nối chung mass.",
    });
  }
  for (const w of sortedWires.filter((x) => x.wire_role === "GND")) {
    const mod = modMap.get(w.from_node);
    rawSteps.push({
      phase_vi: "Bước nối đất chung (GND)",
      wire_id: w.wire_id,
      color_hex: w.color_hex,
      instruction_vi: `Dùng dây màu ${w.color_name_vi} nối chân ${w.from_terminal} của ${mod?.instance_label_vi ?? w.from_node} vào ${w.checklist_target_vi}.${w.note_vi ? ` (${w.note_vi})` : ""}`,
    });
  }
  if (railUsage["3V3"]) {
    rawSteps.push({
      phase_vi: "Bước cấp nguồn 3.3V (Lưu ý chống cháy)",
      wire_id: "FEED_3V3_TOP",
      color_hex: WIRE_COLORS.POWER_3V3.hex,
      instruction_vi: `Dùng dây màu Cam nối chân 3V3 trên ${mcu.name_vi} vào thanh +3V3 của breadboard.`,
    });
  }
  for (const w of sortedWires.filter((x) => x.wire_role === "POWER_3V3")) {
    const mod = modMap.get(w.from_node);
    rawSteps.push({
      phase_vi: "Bước cấp nguồn 3.3V (Lưu ý chống cháy)",
      wire_id: w.wire_id,
      color_hex: w.color_hex,
      instruction_vi: `Dùng dây màu ${w.color_name_vi} nối chân ${w.from_terminal} của ${mod?.instance_label_vi ?? w.from_node} vào ${w.checklist_target_vi}.${w.note_vi ? ` (${w.note_vi})` : ""}`,
    });
  }
  if (hasExt5v) {
    const pin5vName = formatSilkscreenPin("5V", mcuSchema.board_silkscreen);
    rawSteps.push({
      phase_vi: "Bước cấp nguồn 5V",
      wire_id: "FEED_EXT_5V",
      color_hex: WIRE_COLORS.POWER_5V.hex,
      instruction_vi: `Dùng dây màu Đỏ nối cực dương (+) của Nguồn phụ 5V ngoài vào thanh +5V* (Nguồn ngoài) của breadboard (KHÔNG lấy nguồn từ chân ${pin5vName} trên ${mcu.name_vi}).`,
    });
  } else if (railUsage["5V"]) {
    const pin5vName = formatSilkscreenPin("5V", mcuSchema.board_silkscreen);
    rawSteps.push({
      phase_vi: "Bước cấp nguồn 5V",
      wire_id: "FEED_5V_TOP",
      color_hex: WIRE_COLORS.POWER_5V.hex,
      instruction_vi: `Dùng dây màu Đỏ nối chân ${pin5vName} trên ${mcu.name_vi} vào thanh +5V của breadboard.`,
    });
  }
  for (const w of sortedWires.filter((x) => x.wire_role === "POWER_5V" || x.wire_role === "EXT_5V")) {
    const mod = modMap.get(w.from_node);
    rawSteps.push({
      phase_vi: "Bước cấp nguồn 5V",
      wire_id: w.wire_id,
      color_hex: w.color_hex,
      instruction_vi: `Dùng dây màu ${w.color_name_vi} nối chân ${w.from_terminal} của ${mod?.instance_label_vi ?? w.from_node} vào ${w.checklist_target_vi}.${w.note_vi ? ` (${w.note_vi})` : ""}`,
    });
  }
  for (const w of sortedWires.filter((x) => !["GND", "POWER_3V3", "POWER_5V", "EXT_5V"].includes(x.wire_role))) {
    const mod = modMap.get(w.from_node);
    rawSteps.push({
      phase_vi: "Bước đấu dây tín hiệu",
      wire_id: w.wire_id,
      color_hex: w.color_hex,
      instruction_vi: `Dùng dây màu ${w.color_name_vi} nối chân ${w.from_terminal} của ${mod?.instance_label_vi ?? w.from_node} vào ${w.checklist_target_vi}.${w.note_vi ? ` (${w.note_vi})` : ""}`,
    });
  }
  const stepByStepChecklist = rawSteps.map((s, idx) => {
    const esp32VpVn = idx === 0 && mcu.component_code === "MCU_ESP32_DEVKIT_V1" ? " · Chân 36/39 in là VP/VN trên board" : "";
    return {
      step_id: `STEP-${String(idx + 1).padStart(2, "0")}`,
      phase_vi: `${idx === 0 ? "Rút cáp USB trước khi cắm • " : ""}${s.phase_vi}${esp32VpVn}`,
      wire_id: s.wire_id,
      color_hex: s.color_hex,
      instruction_vi: s.instruction_vi,
    };
  });

  // Compute 2-group BOM (BR-07)
  const reusedItems = [];
  const toBuyItems = [];
  let totalAdditionalCostVnd = 0;
  let totalSavedVnd = 0;
  for (const [code, qtyRequired] of tally.entries()) {
    const comp = componentsMap.get(code);
    const qtyOwned = ownedMap.get(code) ?? 0;
    const qtyReused = Math.min(qtyRequired, qtyOwned);
    const qtyToBuy = Math.max(0, qtyRequired - qtyOwned);
    const unitPrice = Number(comp.reference_price_vnd ?? 0);
    if (qtyReused > 0) {
      totalSavedVnd += qtyReused * unitPrice;
      reusedItems.push({ component_code: code, name_vi: comp.name_vi, qty: qtyReused, unit_price_vnd: unitPrice, cost_vnd: 0 });
    }
    if (qtyToBuy > 0) {
      const lineCost = qtyToBuy * unitPrice;
      totalAdditionalCostVnd += lineCost;
      toBuyItems.push({ component_code: code, name_vi: comp.name_vi, qty: qtyToBuy, unit_price_vnd: unitPrice, cost_vnd: lineCost, purchase_url: comp.purchase_url ?? "", ...(unitPrice > 0 ? {} : { price_unknown: true }) });
    }
  }

  const unusedOwnedItems = [];
  for (const [code, qtyOwned] of ownedMap.entries()) {
    const qtyUsed = tally.get(code) ?? 0;
    const qtyUnused = qtyOwned - qtyUsed;
    if (qtyUnused > 0) {
      const comp = componentsMap.get(code);
      unusedOwnedItems.push({
        component_code: code,
        name_vi: comp?.name_vi ?? code,
        qty: qtyUnused,
      });
    }
  }
  const extraOwnedItems = Array.isArray(specCard.extra_owned_items) ? specCard.extra_owned_items : [];

  // Diff summary against previous snapshot (UC-05)
  let diffSummary = null;
  if (previousSnapshot) {
    const prevBom = parseJson(previousSnapshot.bom_json, {});
    const prevWiring = parseJson(previousSnapshot.wiring_view_json, {});
    const prevCounts = new Map();
    for (const x of [...(prevBom.reused_items ?? []), ...(prevBom.to_buy_items ?? [])]) {
      prevCounts.set(x.component_code, (prevCounts.get(x.component_code) ?? 0) + x.qty);
    }
    const addedComponents = [];
    const removedComponents = [];
    for (const [code, qty] of tally.entries()) {
      const oldQty = prevCounts.get(code) ?? 0;
      if (qty > oldQty) addedComponents.push({ component_code: code, name_vi: componentsMap.get(code)?.name_vi ?? code, delta_qty: qty - oldQty });
    }
    for (const [code, oldQty] of prevCounts.entries()) {
      const newQty = tally.get(code) ?? 0;
      if (oldQty > newQty) removedComponents.push({ component_code: code, name_vi: componentsMap.get(code)?.name_vi ?? code, delta_qty: oldQty - newQty });
    }
    const sig = (w) => `${w.from_terminal}->${w.to_terminal}:${w.wire_role}`;
    const oldWireSet = new Set((prevWiring.wires ?? []).map(sig));
    const newWireSet = new Set(wires.map(sig));
    const wiresUnchanged = wires.filter((w) => oldWireSet.has(sig(w))).length;
    const wiresAdded = wires.filter((w) => !oldWireSet.has(sig(w))).map((w) => `${w.from_terminal} → ${w.to_terminal} (${w.color_name_vi})`);
    const wiresRemoved = (prevWiring.wires ?? []).filter((w) => !newWireSet.has(sig(w))).map((w) => `${w.from_terminal} → ${w.to_terminal}`);
    diffSummary = {
      compared_to_version: previousSnapshot.version_number,
      added_components: addedComponents,
      removed_components: removedComponents,
      wires_unchanged_count: wiresUnchanged,
      wires_added: wiresAdded,
      wires_removed: wiresRemoved,
    };
  }

  return {
    ok: true,
    lockedSpec: { ...specCard, mcu_component_code: mcu.component_code, connectivity_mode: mode, required_components_tally: [...tally.entries()].map(([component_code, qty_required]) => ({ component_code, qty_required })) },
    bom: {
      reused_items: reusedItems,
      to_buy_items: toBuyItems,
      unused_owned_items: unusedOwnedItems,
      extra_owned_items: extraOwnedItems,
      total_additional_cost_vnd: totalAdditionalCostVnd,
      unpriced_items_count: toBuyItems.filter((x) => x.price_unknown).length,
      total_saved_vnd: totalSavedVnd,
      external_5v_required: needsExternal5V,
      external_5v_owned: (ownedMap.get("PWR_EXT_5V_2A") ?? 0) > 0,
      external_5v_note_vi: needsExternal5V
        ? "Mọi module 5V cấp qua Nguồn phụ 5V ngoài (Adapter 5V-2A, sạc dự phòng 5V cắt dây hoặc pin 18650 kèm mạch hạ áp 5V) và bắt buộc nối chung dây GND với vi điều khiển."
        : null,
    },
    wiringView: {
      layout_mode: "HUB_AND_SPOKE_2D",
      power_warnings: powerWarnings,
      board_node: {
        node_id: "NODE_MCU",
        component_code: mcu.component_code,
        title_vi: `Mạch chính: ${mcu.name_vi}`,
        active_pins_left: [...activeLeft],
        active_pins_right: [...activeRight],
        silkscreen_map: mcuSchema.board_silkscreen ?? {},
        silkscreen_note_vi: mcuSchema.silkscreen_note_vi ?? null,
      },
      module_nodes: moduleNodes,
      wires: annotatedWires,
      pin_constants: pinConstants,
      step_by_step_checklist: stepByStepChecklist,
    },
    pinConstants,
    diffSummary,
  };
}

export { validateFirmwareOutputGate } from "./output-gate.js";
