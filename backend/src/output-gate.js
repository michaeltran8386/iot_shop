// Output Gate & Firmware Contract Gate (BR-06): a firmware text is accepted only when pins AND contract rules hold.
// It reads the code as text (no compiler): comments and strings are removed first, then every definition, pin, mode, non-blocking loop, relay, V-pin and security rule is checked.

import { RELAY_ACTIVE_MACRO, RELAY_IDLE_MACRO } from "./hardware-engine.js";

/** which arguments of a call are pin numbers */
const PIN_CALLS = {
  pinMode: [0], digitalWrite: [0], digitalRead: [0], digitalToggle: [0], analogRead: [0], analogReadMilliVolts: [0], analogWrite: [0],
  tone: [0], noTone: [0], pulseIn: [0], pulseInLong: [0], shiftOut: [0, 1], shiftIn: [0, 1], touchRead: [0], dacWrite: [0],
  ledcAttachPin: [0], ledcAttach: [0], ledcAttachChannel: [0], attachInterrupt: [0], detachInterrupt: [0],
};
/** which constructor arguments of a library class are pin numbers */
const PIN_CLASSES = {
  DHT: [0], MFRC522: [0, 1], SoftwareSerial: [0, 1], OneWire: [0], NewPing: [0, 1], Ultrasonic: [0, 1], UltraSonicDistanceSensor: [0, 1],
  TM1637Display: [0, 1], Adafruit_NeoPixel: [1], LiquidCrystal: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], Stepper: [1, 2, 3, 4], AccelStepper: [1, 2, 3, 4], Keypad: [1, 2],
};
const NUMBER = /^(?:0x[0-9a-f]+|\d+)u?l?$/i;
const BOARD_PIN = /^(?:[AD]\d{1,2}|LED_BUILTIN|GPIO_NUM_\d+)$/;
const DIRECT_REGISTER = /\b(?:(?:PORT|DDR|PIN)[BCD]\s*[|&^]?=(?!=)|gpio_(?:set_level|get_level|set_direction|config|reset_pin|pad_select_gpio)\b|GPIO\s*\.\s*(?:out|enable)|digitalWriteFast\b|digitalReadFast\b)/;
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const bare = (s) => String(s).replace(/\s+/g, "").replace(/^\((.*)\)$/, "$1");

/** comments disappear, the text of strings disappears, everything else stays */
export function stripCode(code) {
  return String(code)
    .replace(/\r\n?/g, "\n")
    .replace(/\\\n/g, " ")
    .replace(/R"([^\s()\\]{0,16})\([\s\S]*?\)\1"|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m.startsWith("/") ? " " : m.startsWith("'") ? "' '" : '""'));
}

/** text after an opening bracket → its top-level comma-separated arguments */
function splitArgs(text, from) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) {
      if (depth === 0) break;
      depth--;
    } else if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}

/** every #define and every initialised integer or array → Map name → values */
function definitions(code) {
  const defs = new Map();
  const add = (name, value) => defs.set(name, [...(defs.get(name) ?? []), value.trim()]);
  for (const m of code.matchAll(/^[ \t]*#[ \t]*define[ \t]+(\w+)[ \t]+([^\n]+)$/gm)) add(m[1], m[2]);
  const type = "(?:(?:static|const|constexpr|volatile|unsigned)\\s+)*(?:int|byte|char|short|long|auto|size_t|gpio_num_t|u?int(?:8|16|32)_t)";
  for (const m of code.matchAll(new RegExp(`\\b${type}\\s+(\\w+)\\s*(?:\\[[^\\]]*\\]\\s*)*([={])`, "g"))) {
    const at = (m.index ?? 0) + m[0].length;
    if (m[2] === "{") {
      add(m[1], splitArgs(code, at).join(","));
      continue;
    }
    const [first, ...rest] = splitArgs(code.slice(at, code.indexOf(";", at) < 0 ? undefined : code.indexOf(";", at)), 0);
    add(m[1], first ?? "");
    for (const r of rest) {
      const more = r.match(/^(\w+)\s*(?:\[[^\]]*\]\s*)*=\s*([\s\S]+)$/);
      if (more) add(more[1], more[2]);
    }
  }
  return defs;
}

/**
 * Extracts top-level C++ function bodies so setup(), loop() and helpers called from loop() can be audited deterministically.
 * @param {string} code
 * @returns {Map<string, string>}
 */
function extractTopLevelFunctions(code) {
  const fns = new Map();
  let depth = 0;
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    if (depth === 0) {
      const m = code.slice(i).match(/^(?:(?:static|inline|constexpr)\s+)*(?:[\w:*&<>]+\s+)+(\w+)\s*\([^;{}]*\)\s*\{/);
      if (m && !["if", "for", "while", "switch", "catch", "else"].includes(m[1])) {
        const bodyStart = i + m[0].length;
        let inner = 1;
        let j = bodyStart;
        while (j < code.length && inner > 0) {
          if (code[j] === "{") inner++;
          else if (code[j] === "}") inner--;
          j++;
        }
        fns.set(m[1], code.slice(bodyStart, Math.max(bodyStart, j - 1)));
        i = j;
        continue;
      }
    }
    if (ch === "{") depth++;
    else if (ch === "}" && depth > 0) depth--;
    i++;
  }
  return fns;
}

/** Resolves a V-pin identifier or #define macro (e.g. VP_CN_1 -> V0) to canonical "V<n>". */
function resolveVPin(expr, defs, seen = new Set()) {
  const clean = bare(expr);
  if (/^V\d+$/.test(clean)) return clean;
  if (!/^\w+$/.test(clean) || seen.has(clean) || !defs.has(clean)) return null;
  for (const v of defs.get(clean) ?? []) {
    const found = resolveVPin(v, defs, new Set([...seen, clean]));
    if (found) return found;
  }
  return null;
}

/** Extracts all Blynk Virtual Pins touched by Blynk.virtualWrite / BLYNK_WRITE / syncVirtual in stripped code. */
export function extractCodeVirtualPins(inoCode) {
  const code = stripCode(inoCode);
  const defs = definitions(code);
  const pins = new Set();
  for (const m of code.matchAll(/\bBlynk\s*\.\s*(?:virtualWrite|syncVirtual)\s*\(/g)) {
    const [arg0] = splitArgs(code, (m.index ?? 0) + m[0].length);
    const vp = resolveVPin(arg0, defs);
    if (vp) pins.add(vp);
  }
  for (const m of code.matchAll(/\b(?:BLYNK_WRITE|BLYNK_READ)\s*\(/g)) {
    const [arg0] = splitArgs(code, (m.index ?? 0) + m[0].length);
    const vp = resolveVPin(arg0, defs);
    if (vp) pins.add(vp);
  }
  return pins;
}

/** Extracts Virtual Pin identifiers (V0, V1, ...) mentioned in a beginner guide Markdown document. */
export function extractGuideVirtualPins(guideMd) {
  const stripped = String(guideMd ?? "").replace(/https?:\/\/\S+/gi, "").replace(/\b(?:DevKit|LoLin)\s+V\d+/gi, ""); // board names, not Virtual Pins
  const pins = new Set();
  for (const m of stripped.matchAll(/(?<![A-Za-z0-9_.])V(\d{1,2})\b(?!\.\d)/g)) {
    pins.add(`V${m[1]}`);
  }
  return pins;
}

/** Rule A1a: Virtual Pin parity between code, deterministic virtualPins contract and guide. */
function checkVirtualPinContract({ code, inoCode, defs, virtualPins, guideMd, errors }) {
  const codeVPins = extractCodeVirtualPins(inoCode);
  if (Array.isArray(virtualPins)) {
    const expected = new Set(virtualPins.map((v) => v.pin));
    for (const v of virtualPins) {
      if (!codeVPins.has(v.pin)) errors.add(`Thiếu xử lý Virtual Pin ${v.pin} (${v.label ?? v.macro ?? ""}) trong code`);
    }
    for (const p of codeVPins) {
      if (!expected.has(p)) errors.add(`Code sử dụng Virtual Pin lạ ${p} không nằm trong danh sách đồng bộ`);
    }
  }
  if (typeof guideMd === "string" && guideMd.trim()) {
    const guideVPins = extractGuideVirtualPins(guideMd);
    for (const p of guideVPins) {
      if (!codeVPins.has(p)) errors.add(`Hướng dẫn liệt kê ${p} nhưng code .ino không xử lý ${p}`);
    }
    for (const p of codeVPins) {
      if (!guideVPins.has(p)) errors.add(`Code xử lý ${p} nhưng hướng dẫn không liệt kê ${p}`);
    }
  }
  void code;
  void defs;
}

/** Rule A1b: Mode headers and cloud protocol contract (BLYNK, SUPABASE_WEB, OFFLINE). */
function checkModeContract({ code, mode, errors }) {
  if (mode === "BLYNK") {
    if (/\bBLYNK_DEVICE_NAME\b/.test(code)) errors.add("Không dùng BLYNK_DEVICE_NAME (chuẩn cũ); phải dùng BLYNK_TEMPLATE_NAME");
    const tplIdIdx = code.search(/^[ \t]*#[ \t]*define[ \t]+BLYNK_TEMPLATE_ID\b/m);
    const tplNameIdx = code.search(/^[ \t]*#[ \t]*define[ \t]+BLYNK_TEMPLATE_NAME\b/m);
    const authIdx = code.search(/\bBLYNK_AUTH_TOKEN\b/);
    const incIdx = code.search(/^[ \t]*#[ \t]*include\s*[<"]Blynk/m);
    if (tplIdIdx < 0) errors.add("Chế độ BLYNK thiếu #define BLYNK_TEMPLATE_ID");
    if (tplNameIdx < 0) errors.add("Chế độ BLYNK thiếu #define BLYNK_TEMPLATE_NAME");
    if (authIdx < 0) errors.add("Chế độ BLYNK thiếu BLYNK_AUTH_TOKEN");
    if (incIdx < 0) errors.add("Chế độ BLYNK thiếu #include thư viện Blynk");
    if (incIdx >= 0 && ((tplIdIdx >= 0 && tplIdIdx > incIdx) || (tplNameIdx >= 0 && tplNameIdx > incIdx))) {
      errors.add("#define BLYNK_TEMPLATE_ID và BLYNK_TEMPLATE_NAME phải đặt TRƯỚC #include <Blynk...>");
    }
    return;
  }
  if (mode === "SUPABASE_WEB") {
    if (!/\bWiFi\s*\.\s*begin\s*\(/.test(code)) errors.add("Chế độ SUPABASE_WEB bắt buộc kết nối WiFi (WiFi.begin)");
    if (!/\b(?:HTTPClient|ESP8266HTTPClient|WiFiClientSecure)\b/.test(code) || !/\.\s*POST\s*\(/.test(code)) {
      errors.add("Chế độ SUPABASE_WEB bắt buộc gửi HTTP POST lên Supabase (HTTPClient / WiFiClientSecure)");
    }
    if (!/\bSUPABASE_URL\b/.test(code) || !/\bSUPABASE_ANON_KEY\b/.test(code)) {
      errors.add("Chế độ SUPABASE_WEB bắt buộc khai báo cấu hình SUPABASE_URL và SUPABASE_ANON_KEY");
    }
    return;
  }
  if (/\bWiFi\s*\.\s*begin\s*\(/.test(code) || /^[ \t]*#[ \t]*include\s*[<"](?:WiFi|ESP8266WiFi|Blynk)[^>"]*[>"]/m.test(code) || /\bBlynk\s*\./.test(code)) {
    errors.add("Chế độ OFFLINE không được sử dụng WiFi hay Blynk");
  }
}

/** Rule A1b+: Ensures Arduino libraries match the selected MCU board family (prevents compile failures). */
function checkBoardLibraries({ code, mcu, errors }) {
  const mcuCode = mcu?.component_code;
  if (!mcuCode) return;
  if (mcuCode === "MCU_ESP8266_NODEMCU") {
    if (/ESP32Servo\.h|BlynkSimpleEsp32\.h|#include\s*[<"]WiFi\.h[>"]/i.test(code)) {
      errors.add("Mạch ESP8266 không dùng được thư viện ESP32 (phải dùng ESP8266WiFi.h, BlynkSimpleEsp8266.h, Servo.h)");
    }
  } else if (mcuCode === "MCU_ESP32_DEVKIT_V1") {
    if (/#include\s*[<"]Servo\.h[>"]|ESP8266WiFi\.h|ESP8266HTTPClient\.h|BlynkSimpleEsp8266\.h/i.test(code)) {
      errors.add("Mạch ESP32 phải dùng ESP32Servo.h, WiFi.h, HTTPClient.h, BlynkSimpleEsp32.h (không dùng Servo.h / ESP8266)");
    }
  } else if (mcuCode === "MCU_ARDUINO_UNO_R3") {
    if (/ESP32Servo\.h|ESP8266WiFi\.h|#include\s*[<"]WiFi\.h[>"]|BlynkSimple/i.test(code)) {
      errors.add("Mạch Arduino Uno R3 không hỗ trợ thư viện WiFi/ESP32Servo/Blynk");
    }
  }
}

/** Rule A1c: Non-blocking loop(), no blocking delay >= 200ms, rate-limited cloud writes, non-blocking Blynk. */
function checkNonBlockingAndRateLimit({ code, mode, fns, errors }) {
  const loopBody = fns.get("loop") ?? "";
  const queue = ["loop"];
  const visited = new Set(["loop"]);
  const reachable = new Map([["loop", loopBody]]);
  // Include timer callbacks (e.g. timer.setInterval(2000L, docCamBien))
  for (const m of code.matchAll(/\.setInterval\s*\(\s*[^,]+,\s*(\w+)\s*\)/g)) {
    if (fns.has(m[1]) && !visited.has(m[1])) {
      visited.add(m[1]);
      queue.push(m[1]);
      reachable.set(m[1], fns.get(m[1]));
    }
  }
  while (queue.length) {
    const curName = queue.shift();
    const body = reachable.get(curName) ?? "";
    for (const m of body.matchAll(/\b(\w+)\s*\(/g)) {
      const callee = m[1];
      if (callee !== "setup" && fns.has(callee) && !visited.has(callee)) {
        visited.add(callee);
        queue.push(callee);
        reachable.set(callee, fns.get(callee));
      }
    }
  }

  for (const [fnName, body] of reachable.entries()) {
    for (const m of body.matchAll(/\bdelay\s*\(/g)) {
      const [arg0] = splitArgs(body, (m.index ?? 0) + m[0].length);
      const numMatch = String(arg0 ?? "").trim().match(/^(\d+)\s*(?:u?l)?$/i);
      if (numMatch && Number(numMatch[1]) >= 200) {
        errors.add(`Hàm ${fnName}() dùng delay(${arg0}) >= 200ms gây nghẽn vòng lặp; hãy dùng millis() hoặc BlynkTimer`);
      }
    }
  }

  const sendsCloud = /\bBlynk\s*\.\s*virtualWrite\s*\(/.test(code) || /\.\s*POST\s*\(/.test(code);
  if (sendsCloud) {
    const hasTimer = /\.setInterval\s*\(/.test(code) || /\bmillis\s*\(\s*\)\s*-/.test(code);
    if (!hasTimer) errors.add("Gửi Blynk.virtualWrite / HTTP phải dùng millis() hoặc BlynkTimer định kỳ, không gửi mỗi vòng lặp");
    const rawCloudInLoop = /\bBlynk\s*\.\s*virtualWrite\s*\(/.test(loopBody) || /\.\s*POST\s*\(/.test(loopBody);
    if (rawCloudInLoop && !/\bmillis\s*\(\s*\)\s*-/.test(loopBody)) {
      errors.add("Không gọi trực tiếp Blynk.virtualWrite / HTTP POST mỗi vòng loop() mà thiếu điều kiện millis()");
    }
  }

  if (mode === "BLYNK") {
    if (/\bBlynk\s*\.\s*begin\s*\(/.test(code)) {
      errors.add("Không dùng Blynk.begin() vì gây treo mạch khi mất WiFi; dùng WiFi.begin() + Blynk.config() + Blynk.run() có điều kiện");
    }
    if (!/\bWiFi\s*\.\s*begin\s*\(/.test(code) || !/\bBlynk\s*\.\s*config\s*\(/.test(code) || !/\bBlynk\s*\.\s*run\s*\(/.test(code)) {
      errors.add("Chế độ BLYNK bắt buộc dùng WiFi.begin() + Blynk.config() và Blynk.run() không chặn");
    }
    if (!/\bWL_CONNECTED\b|\bWiFi\s*\.\s*status\s*\(/.test(loopBody)) {
      errors.add("Blynk.run() trong loop() phải kiểm tra trạng thái WiFi (WL_CONNECTED)");
    }
  }
}

/** Rule A1d: Relay active-level macro (RELAY_MUC_BAT), indirect writes, and safe OFF state in setup(). */
function checkRelaySafety({ code, pinConstants, fns, errors }) {
  const relayPins = pinConstants.filter((c) => c.component_code === "ACT_RELAY_1CH" || c.driver === "ACT_RELAY_1CH" || Boolean(c.drives_component_code));
  if (!relayPins.length) return;
  const macroRe = new RegExp(`^[ \\t]*#[ \\t]*define[ \\t]+${escapeRe(RELAY_ACTIVE_MACRO)}[ \\t]+(?:HIGH|LOW)\\b`, "m");
  if (!macroRe.test(code)) {
    errors.add(`Có rơ-le nên bắt buộc khai báo #define ${RELAY_ACTIVE_MACRO} HIGH (hoặc LOW nếu rơ-le kích mức thấp)`);
  }
  const relayMacros = new Set(relayPins.map((c) => c.macro_name));
  const usesRelayConst = new RegExp(`\\b(?:${escapeRe(RELAY_ACTIVE_MACRO)}|${escapeRe(RELAY_IDLE_MACRO)})\\b`);
  for (const m of code.matchAll(/\bdigitalWrite\s*\(/g)) {
    const [pinArg, valArg] = splitArgs(code, (m.index ?? 0) + m[0].length);
    if (!relayMacros.has(bare(pinArg))) continue;
    if (!usesRelayConst.test(valArg ?? "") || /\b(?:HIGH|LOW)\b/.test(valArg ?? "")) {
      errors.add(`Lệnh digitalWrite(${pinArg}, ${valArg}) lên rơ-le phải đi qua hằng ${RELAY_ACTIVE_MACRO} / ${RELAY_IDLE_MACRO} (không dùng HIGH/LOW trực tiếp)`);
    }
  }
  const setupBody = fns.get("setup") ?? "";
  for (const rp of relayPins) {
    let releasedInSetup = false;
    for (const m of setupBody.matchAll(/\bdigitalWrite\s*\(/g)) {
      const [pinArg, valArg] = splitArgs(setupBody, (m.index ?? 0) + m[0].length);
      if (bare(pinArg) !== rp.macro_name) continue;
      if (new RegExp(`\\b${escapeRe(RELAY_IDLE_MACRO)}\\b|!\\s*${escapeRe(RELAY_ACTIVE_MACRO)}|\\?\\s*LOW\\s*:\\s*HIGH`).test(valArg ?? "")) {
        releasedInSetup = true;
      }
    }
    if (!releasedInSetup) {
      errors.add(`setup() bắt buộc nhả rơ-le ${rp.macro_name} về trạng thái tắt (${RELAY_IDLE_MACRO}) khi khởi động`);
    }
  }
}

/** Rule A1e: Every locked pin constant must be referenced outside #define (hardware default SPI/I2C on Uno/ESP8266 exempted). */
function checkPinUsage({ code, pinConstants, mcu, unsupported = [], errors }) {
  const codeNoDefines = code.replace(/^[ \t]*#[ \t]*define\b[^\n]*$/gm, "");
  const hasDefaultSpi = /\bSPI\s*\.\s*begin\s*\(/.test(code);
  const hasDefaultWire =
    /\bWire\s*\.\s*begin\s*\(\s*\)|\bLiquidCrystal_I2C\b/.test(code) &&
    mcu?.component_code !== "MCU_ESP32_DEVKIT_V1";
  for (const c of pinConstants) {
    if (c.component_code && unsupported.includes(c.component_code)) continue; // the template says openly that this module has no sample code yet
    if (["SPI_MOSI", "SPI_MISO", "SPI_SCK"].includes(c.connects_to) && hasDefaultSpi) continue;
    if (["I2C_SDA", "I2C_SCL"].includes(c.connects_to) && hasDefaultWire) continue;
    // several I2C modules share one bus: Wire.begin() with the constants of one of them is enough
    const same = ["I2C_SDA", "I2C_SCL"].includes(c.connects_to) ? pinConstants.filter((x) => x.connects_to === c.connects_to && x.pin_id === c.pin_id) : [c];
    if (!same.some((x) => new RegExp(`\\b${escapeRe(x.macro_name)}\\b`).test(codeNoDefines))) {
      errors.add(`Hằng chân ${c.macro_name} đã khóa nhưng chưa được dùng trong code xử lý`);
    }
  }
}

/** Rule A1f: RFID unlocks only against an allowlisted UID array, never arbitrary scanned cards. */
function checkRfidAllowlist({ code, pinConstants, spec, errors }) {
  const hasRfid =
    pinConstants.some((c) => c.component_code === "COM_RFID_RC522") ||
    (spec?.functions ?? []).some((f) => f.enabled !== false && (f.input_component_codes ?? []).includes("COM_RFID_RC522"));
  if (!hasRfid) return;
  const hasUidArray =
    /(?:byte|uint8_t|char|String|int)\s+\w*(?:uid|the|card|hople|valid|allow|auth)\w*\s*(?:\[[^\]]*\])*\s*=\s*\{|(?:byte|uint8_t)\s+\w+\s*\[\s*4\s*\](?:\s*\[\s*\d+\s*\])?\s*=\s*\{/i.test(code);
  const hasUidCompare = /\bmemcmp\s*\(/.test(code) || /\.uid\.uidByte\s*\[/.test(code);
  if (!hasUidArray || !hasUidCompare) {
    errors.add("Bảo mật RFID: bắt buộc khai báo mảng UID thẻ hợp lệ và so sánh uid.uidByte trước khi mở khóa (không mở với mọi thẻ)");
  }
}

/**
 * Validates pin locks unconditionally and runs the full Firmware Contract Gate (A1a-f) when contract metadata is provided.
 * @param {string} inoCode
 * @param {{macro_name: string, pin_number_in_code: string, component_code?: string, connects_to?: string, drives_component_code?: string}[]} pinConstants
 * @param {{spec?: any, mcu?: any, mode?: string, virtualPins?: any[], guideMd?: string, unsupported?: string[]} | null} [contract]
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateFirmwareOutputGate(inoCode, pinConstants, contract = null) {
  if (!inoCode || typeof inoCode !== "string") return { ok: false, errors: ["Mã nguồn .ino trống"] };
  const errors = new Set();
  const code = stripCode(inoCode);
  if (!/void\s+setup\s*\(\s*(?:void)?\s*\)/.test(code)) errors.add("Thiếu hàm void setup()");
  if (!/void\s+loop\s*\(\s*(?:void)?\s*\)/.test(code)) errors.add("Thiếu hàm void loop()");
  const defs = definitions(code);
  const locked = new Set(pinConstants.map((c) => c.macro_name));

  // 1. each locked constant is defined exactly once, with the locked value, and never changes afterwards
  for (const c of pinConstants) {
    const values = defs.get(c.macro_name) ?? [];
    if (!values.length || values.some((v) => bare(v) !== String(c.pin_number_in_code))) errors.add(`Thiếu hoặc sai hằng chân ${c.macro_name} = ${c.pin_number_in_code}`);
    else if (values.length > 1) errors.add(`Hằng chân ${c.macro_name} bị khai báo ${values.length} lần`);
    const name = escapeRe(c.macro_name);
    if (new RegExp(`#[ \\t]*undef[ \\t]+${name}\\b`).test(code)) errors.add(`Không được #undef hằng chân ${c.macro_name}`);
    const writes = [...code.matchAll(new RegExp(`\\b${name}\\s*(?:[-+*/|&^%]?=(?!=)|\\+\\+|--)`, "g"))].length;
    const declared = new RegExp(`#[ \\t]*define[ \\t]+${name}\\b`).test(code) ? 0 : 1;
    if (writes > declared) errors.add(`Không được gán lại hằng chân ${c.macro_name}`);
  }

  /** true when the text can only mean a locked pin: the constant itself, an alias of it, or an array made of them */
  const isLocked = (arg, seen = new Set()) => {
    let a = String(arg ?? "").trim();
    a = a.replace(/^(?:digitalPinToInterrupt|static_cast\s*<[^>]*>)\s*\(([\s\S]*)\)$/, "$1").trim();
    a = a.replace(/^\(\s*(?:int|byte|uint8_t|gpio_num_t)\s*\)\s*/, "").trim();
    while (/^\([\s\S]*\)$/.test(a)) a = a.slice(1, -1).trim();
    if (locked.has(a)) return true;
    const list = a.match(/^\{([\s\S]*)\}$/) ?? (a.includes(",") ? [a, a] : null);
    if (list) {
      const items = splitArgs(list[1], 0).filter(Boolean);
      return items.length > 0 && items.every((x) => isLocked(x, seen));
    }
    const name = a.match(/^(\w+)(?:\s*\[[^\]]*\])?$/)?.[1];
    if (!name || seen.has(name) || !defs.has(name)) return false;
    return (defs.get(name) ?? []).every((v) => isLocked(v, new Set([...seen, name])));
  };
  const check = (args, indexes, where) => {
    for (const i of indexes) {
      if (args[i] === undefined || args[i] === "" || args[i] === "-1") continue;
      if (!isLocked(args[i])) errors.add(`Phát hiện chân lạ "${args[i]}" trong ${where}, không nằm trong bảng pin_mapping đã khóa`);
    }
  };

  // 2. every call that takes a pin uses a locked constant
  for (const m of code.matchAll(/(\.|->)?\s*\b(\w+)\s*\(/g)) {
    const idx = Object.hasOwn(PIN_CALLS, m[2]) && !m[1] ? PIN_CALLS[m[2]] : null;
    const args = () => splitArgs(code, (m.index ?? 0) + m[0].length);
    if (idx) check(args(), idx, `${m[2]}()`);
    else if (m[1] && m[2] === "attach") check(args(), [0], ".attach()");
  }
  for (const m of code.matchAll(/\b(\w+)\s*\.\s*(begin|setPins)\s*\(/g)) {
    const args = splitArgs(code, (m.index ?? 0) + m[0].length);
    if (m[1] === "SPI" || /^Wire\d?$/.test(m[1])) {
      if (args.length >= 2) check(args, m[1] === "SPI" ? [0, 1, 2, 3] : [0, 1], `${m[1]}.${m[2]}()`);
    } else if (args.length >= 4 && /^SERIAL_/.test(args[1])) check(args, [2, 3], `${m[1]}.${m[2]}()`);
  }

  // 3. library objects built on a pin
  for (const [cls, idx] of Object.entries(PIN_CLASSES)) {
    for (const m of code.matchAll(new RegExp(`\\b${cls}(?:\\s+\\w+)?\\s*[({]`, "g"))) check(splitArgs(code, (m.index ?? 0) + m[0].length), idx, cls);
  }

  // 4. a constant that calls itself a pin but is not a locked one, and register access that avoids the calls above
  for (const [name, values] of defs) {
    if (locked.has(name) || /^V(?:IRTUAL)?_?PIN/i.test(name) || !/(?:^|_)(?:PIN|GPIO)\d*(?:_|$)|PIN\d*$|Pin\d*$/.test(name)) continue;
    for (const v of values.map(bare)) if ((NUMBER.test(v) && Number.parseInt(v, v.startsWith("0x") ? 16 : 10) <= 48) || BOARD_PIN.test(v)) errors.add(`Phát hiện hằng chân lạ ${name} = ${v} ngoài bảng pin_mapping đã khóa`);
  }
  const reg = code.match(DIRECT_REGISTER);
  if (reg) errors.add(`Không được ghi trực tiếp thanh ghi GPIO ("${reg[0].trim()}")`);

  if (contract && typeof contract === "object") {
    const mode = contract.mode ?? contract.spec?.connectivity_mode ?? "OFFLINE";
    const fns = extractTopLevelFunctions(code);
    checkModeContract({ code, mode, errors });
    checkBoardLibraries({ code, mcu: contract.mcu, errors });
    if (mode === "BLYNK") checkVirtualPinContract({ code, inoCode, defs, virtualPins: contract.virtualPins, guideMd: contract.guideMd, errors });
    checkNonBlockingAndRateLimit({ code, mode, fns, errors });
    checkRelaySafety({ code, pinConstants, fns, errors });
    checkPinUsage({ code, pinConstants, mcu: contract.mcu, unsupported: contract.unsupported, errors });
    checkRfidAllowlist({ code, pinConstants, spec: contract.spec, errors });
  }
  return { ok: errors.size === 0, errors: [...errors] };
}
