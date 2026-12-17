// Runs a generated .ino inside Node against fake pins and fake libraries, so tests can ask "is the pump on now?".
// It understands only the plain C++ that firmware-template.js writes. It is NOT a compiler: a real Arduino build is still needed.
const TYPES = "(?:unsigned long|const long|const int|const char\\*|const unsigned long|long|int|bool|float|byte|char|String|unsigned)";
const CLASSES = ["DHT", "MFRC522", "Servo", "LiquidCrystal_I2C", "SoftwareSerial", "HardwareSerial", "Adafruit_Fingerprint", "Keypad", "Adafruit_BME280", "Adafruit_SHT31", "Adafruit_VEML7700", "OneWire", "DallasTemperature", "Adafruit_SSD1306"];

function toJs(code) {
  const strings = [];
  let s = code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'|\/\/[^\n]*/g, (m) => (m.startsWith("//") ? "" : `§${strings.push(m) - 1}§`));
  const pins = [];
  s = s
    .replace(/[ \t]+$/gm, "")
    .replace(/\.length\(\)/g, ".length")
    .replace(/^#include.*$/gm, "")
    .replace(/^#define\s+(\w+)\s+(.+)$/gm, (_, name, value) => {
      const v = value.trim();
      if (name.startsWith("PIN_")) pins.push(name);
      return `const ${name} = ${/^[AVD]\d+$/.test(v) ? JSON.stringify(v) : v};`;
    })
    .replace(/BLYNK_WRITE\((\w+)\) \{/g, "api.blynk[$1] = (param) => {")
    .replace(/\(int\)\(/g, "Math.trunc(")
    .replace(/\(void\)\w+;/g, "")
    .replace(/\b(\d+)(?:UL|L)\b/g, "$1")
    .replace(/^void (\w+)\(\) \{/gm, "function $1() {")
    .replace(/^static /gm, "");
  for (const c of CLASSES) s = s.replace(new RegExp(`^${c} (\\w+)\\((.*)\\);$`, "gm"), `const $1 = new api.${c}($2);`).replace(new RegExp(`^${c} (\\w+);$`, "gm"), `const $1 = new api.${c}();`);
  s = s
    .replace(/&(\w+)/g, (m, n, at, all) => (all[at - 1] === "&" ? m : n))
    .replace(new RegExp(`\\b${TYPES} (\\w+)((?:\\[\\d+\\])+) = \\{(.*)\\};`, "g"), (_, n, _d, v) => `const ${n} = [${v.replace(/\{/g, "[").replace(/\}/g, "]")}];`)
    .replace(new RegExp(`\\b${TYPES} (\\w+) =`, "g"), "let $1 =");
  return { js: s.replace(/§(\d+)§/g, (_, i) => strings[Number(i)]), pins };
}

/** @param {string} code a sketch in OFFLINE or BLYNK mode */
export function simulate(code) {
  const { js, pins } = toJs(code);
  const world = { now: 0, inputs: {}, outputs: {}, modes: {}, dht: { t: 25, h: 60 }, cm: -1, lux: 100, i2c: true, oled: [], card: null, finger: false, keys: [], serialIn: [], wifi: true, servo: {}, lcd: [], virtual: {}, log: [] };
  const api = {
    blynk: {},
    DHT: class { begin() {} readTemperature() { return world.dht.t; } readHumidity() { return world.dht.h; } },
    MFRC522: class {
      uid = { size: 4, uidByte: [] };
      PCD_Init() {}
      PICC_IsNewCardPresent() { return Boolean(world.card); }
      PICC_ReadCardSerial() { this.uid.uidByte = world.card; world.card = null; return true; }
      PICC_HaltA() {}
      PCD_StopCrypto1() {}
    },
    Servo: class { attach(p) { this.pin = p; } write(v) { world.servo[this.pin] = v; } },
    LiquidCrystal_I2C: class { init() {} backlight() {} clear() { world.lcd = []; } print(v) { world.lcd.push(String(v)); } setCursor() {} },
    SoftwareSerial: class { begin() {} },
    HardwareSerial: class { begin() {} },
    Adafruit_Fingerprint: class { begin() {} getImage() { return world.finger ? 0 : 2; } image2Tz() { return 0; } fingerSearch() { return 0; } },
    Keypad: class { getKey() { return world.keys.shift() ?? 0; } },
  };
  const climate = class { begin(address) { world.i2cAddress = address; return world.i2c; } readTemperature() { return world.dht.t; } readHumidity() { return world.dht.h; } readPressure() { return 101325; } };
  Object.assign(api, {
    Adafruit_BME280: climate, Adafruit_SHT31: climate,
    Adafruit_VEML7700: class { begin() { return world.i2c; } readLux() { return world.lux; } },
    OneWire: class {},
    DallasTemperature: class { begin() {} setWaitForConversion() {} requestTemperatures() {} getTempCByIndex() { return world.dht.t; } },
    Adafruit_SSD1306: class { begin(_, address) { world.oledAddress = address; return true; } setTextSize() {} setTextColor() {} setCursor() {} display() {} clearDisplay() { world.oled = []; } print(v) { world.oled.push(String(v)); } println(v) { world.oled.push(String(v)); } },
  });
  const env = {
    api, HIGH: 1, LOW: 0, INPUT: "INPUT", OUTPUT: "OUTPUT", HEX: 16, DHT11: 11, DHT22: 22, WIFI_STA: 1, WL_CONNECTED: 3, SERIAL_8N1: 0, FINGERPRINT_OK: 0, DEVICE_DISCONNECTED_C: -127, SSD1306_SWITCHCAPVCC: 2, SSD1306_WHITE: 1, NAN: Number.NaN,
    isnan: Number.isNaN, millis: () => world.now, delay: (ms) => { world.now += ms; }, delayMicroseconds: () => {},
    pinMode: (p, m) => { world.modes[p] = m; },
    digitalWrite: (p, v) => { world.outputs[p] = v; },
    digitalRead: (p) => world.inputs[p] ?? 1,
    analogRead: (p) => world.inputs[p] ?? 0,
    pulseIn: () => (world.cm < 0 ? 0 : world.cm * 58),
    memcmp: (a, b) => (a.every((x, i) => x === b[i]) ? 0 : 1), makeKeymap: (x) => x,
    Serial: { begin() {}, print: (x) => world.log.push(String(x)), println: (x = "") => world.log.push(String(x)), available: () => world.serialIn.length, read: () => world.serialIn.shift() },
    Wire: { begin() {} }, SPI: { begin() {} }, WiFi: { mode() {}, begin() {}, status: () => (world.wifi ? 3 : 0) },
    Blynk: { config() {}, run() {}, virtualWrite: (p, v) => { world.virtual[p] = v; } },
  };
  // strict mode: an undeclared or twice-declared name throws here, the same mistake a compiler would refuse
  const body = `"use strict";\n${js.replace(/^const (V\w+) = (V\d+);$/gm, 'const $1 = "$2";')}\nreturn { setup, loop, pins: { ${pins.join(", ")} } };`;
  const sketch = new Function(...Object.keys(env), body)(...Object.values(env));
  sketch.setup();
  return {
    world,
    pins: sketch.pins,
    blynk: (pin, v) => api.blynk[pin]({ asInt: () => v }),
    run: (ms = 50) => { for (const end = world.now + ms; world.now < end; ) sketch.loop(); },
  };
}

/** lines that a C++ compiler would refuse but JavaScript forgives: a statement without its semicolon, unbalanced brackets */
export function cppLint(code) {
  const problems = [];
  const plain = code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])'/g, "0").replace(/\/\/[^\n]*/g, "");
  for (const [i, line] of plain.split("\n").entries()) {
    const t = line.trim();
    if (t && !t.startsWith("#") && !/[;{}:]$/.test(t)) problems.push(`dòng ${i + 1}: ${t}`);
  }
  for (const [a, b] of ["()", "{}", "[]"]) if (plain.split(a).length !== plain.split(b).length) problems.push(`lệch cặp ${a}${b}`);
  const globals = [...plain.matchAll(/^(?!return|void)[\w:*]+(?: [\w:*]+)* [*&]?(\w+)(?:\[\d+\])*\s*(?:=|\(.*\);|;)/gm)].map((m) => m[1]);
  for (const g of new Set(globals)) if (globals.filter((x) => x === g).length > 1) problems.push(`khai báo trùng ${g}`);
  return problems;
}
