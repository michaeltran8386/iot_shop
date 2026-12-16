// Output Gate (BR-06): a firmware text is accepted only when every pin it touches is a locked constant of the Hardware Rule Engine.
// It reads the code as text (no compiler): comments and strings are removed first, then every definition and every pin call is checked.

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
 * @param {string} inoCode
 * @param {{macro_name: string, pin_number_in_code: string}[]} pinConstants
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateFirmwareOutputGate(inoCode, pinConstants) {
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
  return { ok: errors.size === 0, errors: [...errors] };
}
