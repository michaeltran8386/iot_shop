// Deterministic firmware writer (FR-14, FR-15): the offline twin of the LLM. Spec Card + locked pins → a complete .ino and a matching guide.
// Rules it keeps: every pin is a locked constant, every loop step is non-blocking, an actuator is off until a condition or a person turns it on,
// and the Virtual Pins / telemetry names of the guide come from the same list as the code.

import { RELAY_ACTIVE_MACRO, RELAY_ACTIVE_VALUE, RELAY_IDLE_MACRO, SENSOR_DIGITAL_LOGIC } from "./hardware-engine.js";

const fold = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
/** free text from the Spec Card → safe inside a // comment */
const comment = (s) => String(s ?? "").replace(/[\p{Cc}\\]+/gu, " ").trim().slice(0, 160);
/** free text → plain ASCII that is safe inside a "string" */
const ascii = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\x20-\x7e]|["\\]/g, "").trim().slice(0, 60);
const ident = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

const COMPARE = /(>=|<=|≥|≤|>|<|tren|lon hon|cao hon|vuot qua|vuot|duoi|nho hon|thap hon|kho hon|gan hon|it hon)\s*(?:nguong\s*)?(\d+(?:[.,]\d+)?)\s*(°\s*c|do c|do\b|%|cm|c\b)?/g;
/** "Nhiệt độ > 30°C" → [{ op: ">", value: 30, unit: "c", before: "nhiet do " }] */
export function thresholds(text) {
  const t = fold(text);
  return [...t.matchAll(COMPARE)].map((m) => ({
    op: /^(>|≥|tren|lon|cao|vuot)/.test(m[1]) ? (/[=≥]/.test(m[1]) ? ">=" : ">") : /[=≤]/.test(m[1]) ? "<=" : "<",
    value: Number(m[2].replace(",", ".")),
    unit: !m[3] ? "" : m[3] === "%" ? "%" : m[3] === "cm" ? "cm" : "c",
    before: t.slice(0, m.index),
  }));
}
const float = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));

const EVENT_CODES = new Set(["COM_RFID_RC522", "SEN_FINGERPRINT_AS608", "SEN_KEYPAD_4X4"]);
const isDisplay = (code) => code.startsWith("DSP_");

/**
 * What one input module needs in each part of the sketch.
 * cond(text, showOnly): the C++ condition, or null when the module only supplies numbers to show.
 */
function inputModule(inst, board) {
  const { pins, id } = inst;
  const code = inst.driver; // a module from the knowledge base names the driver it behaves like
  const any = Object.values(pins)[0];
  const digital = (pin, level, note) => ({
    globals: [`bool kich_${id} = false; // ${note}`],
    setup: [`  pinMode(${pin}, INPUT);`],
    read: [`  kich_${id} = digitalRead(${pin}) == ${level};`],
    metrics: [],
    cond: () => `kich_${id}`,
  });
  const analog = (pin, { name, label, inverted, op, limit }) => ({
    globals: [`int ${name}_${id} = 0; // ${label}, đơn vị %`],
    setup: [],
    read: [`  ${name}_${id} = ${inverted ? "100 - " : ""}(int)(analogRead(${pin}) * 100L / ADC_MAX);`],
    metrics: [{ var: `${name}_${id}`, label, unit: "%", type: "Integer" }],
    cond: (text, showOnly) => {
      const t = thresholds(text).find((x) => x.unit === "%" || x.unit === "");
      if (!t && showOnly) return null;
      // a raw ADC number ("MQ-2 > 1800") is turned into a percentage of the range of this board
      const v = t ? (t.unit === "" && t.value > 100 ? Math.round((t.value * 100) / board.adcMax) : t.value) : limit;
      return `${name}_${id} ${t?.op ?? op} ${v}`;
    },
  });

  /** condition on a temperature and, when the sensor has it, a humidity value */
  const climate = (temp, humid) => (text, showOnly) => {
    // "đất < 40%" in the same sentence belongs to the soil sensor, not to the air humidity
    const parts = thresholds(text).filter((t) => !(t.unit === "%" && (!humid || (t.before.lastIndexOf("dat") > t.before.lastIndexOf("khong khi") && /\bdat\b/.test(t.before))))).map((t) => {
      const v = humid && (t.unit === "%" || (t.unit === "" && t.before.lastIndexOf("do am") > t.before.lastIndexOf("nhiet"))) ? humid : temp;
      return `(!isnan(${v}) && ${v} ${t.op} ${float(t.value)})`;
    });
    if (parts.length) return parts.length > 1 ? `(${parts.join(/\bhoac\b/.test(fold(text)) ? " || " : " && ")})` : parts[0];
    return showOnly ? null : `(!isnan(${temp}) && ${temp} > 30.0)`;
  };
  const tempMetric = { var: `nhietDo_${id}`, label: "Nhiệt độ", unit: "C", type: "Double", float: true };
  const humidMetric = { var: `doAm_${id}`, label: "Độ ẩm không khí", unit: "%", type: "Double", float: true };

  if (code === "BME280" || code === "SHT31") {
    const cls = code === "BME280" ? "Adafruit_BME280" : "Adafruit_SHT31";
    const pressure = code === "BME280";
    return {
      include: [`${cls}.h`],
      globals: [`${cls} camBien_${id};`, `bool sanSang_${id} = false;`, `float nhietDo_${id} = NAN;`, `float doAm_${id} = NAN;`, ...(pressure ? [`float apSuat_${id} = NAN;`] : []), `unsigned long moc_${id} = 0;`],
      setup: [`  sanSang_${id} = camBien_${id}.begin(${inst.address});`, `  if (!sanSang_${id}) Serial.println("Khong thay ${code} tren I2C, kiem tra day SDA/SCL");`],
      read: [`  if (sanSang_${id} && millis() - moc_${id} >= 1000) {`, `    moc_${id} = millis();`, `    nhietDo_${id} = camBien_${id}.readTemperature();`, `    doAm_${id} = camBien_${id}.readHumidity();`, ...(pressure ? [`    apSuat_${id} = camBien_${id}.readPressure() / 100.0;`] : []), "  }"],
      metrics: [tempMetric, humidMetric, ...(pressure ? [{ var: `apSuat_${id}`, label: "Áp suất", unit: "hPa", type: "Double", float: true }] : [])],
      cond: climate(`nhietDo_${id}`, `doAm_${id}`),
    };
  }
  if (code === "VEML7700") {
    return {
      include: ["Adafruit_VEML7700.h"],
      globals: [`Adafruit_VEML7700 camBien_${id};`, `bool sanSang_${id} = false;`, `float anhSang_${id} = NAN;`, `unsigned long moc_${id} = 0;`],
      setup: [`  sanSang_${id} = camBien_${id}.begin();`, `  if (!sanSang_${id}) Serial.println("Khong thay VEML7700 tren I2C, kiem tra day SDA/SCL");`],
      read: [`  if (sanSang_${id} && millis() - moc_${id} >= 1000) {`, `    moc_${id} = millis();`, `    anhSang_${id} = camBien_${id}.readLux();`, "  }"],
      metrics: [{ var: `anhSang_${id}`, label: "Ánh sáng", unit: "lux", type: "Double", float: true }],
      cond: (text, showOnly) => {
        const t = thresholds(text).find((x) => x.unit === "");
        if (!t && showOnly) return null;
        return `(!isnan(anhSang_${id}) && anhSang_${id} ${t?.op ?? "<"} ${float(t?.value ?? 50)})`;
      },
    };
  }
  if (code === "DS18B20") {
    return {
      include: ["OneWire.h", "DallasTemperature.h"],
      globals: [`OneWire day_${id}(${any.macro_name});`, `DallasTemperature camBien_${id}(&day_${id});`, `float nhietDo_${id} = NAN;`, `unsigned long moc_${id} = 0;`],
      setup: [`  camBien_${id}.begin();`, `  camBien_${id}.setWaitForConversion(false);`, `  camBien_${id}.requestTemperatures();`],
      read: [`  if (millis() - moc_${id} >= 1000) { // DS18B20 cần 750 ms cho mỗi lần đo`, `    moc_${id} = millis();`, `    nhietDo_${id} = camBien_${id}.getTempCByIndex(0);`, `    if (nhietDo_${id} == DEVICE_DISCONNECTED_C) nhietDo_${id} = NAN;`, `    camBien_${id}.requestTemperatures();`, "  }"],
      metrics: [tempMetric],
      cond: climate(`nhietDo_${id}`, null),
    };
  }
  if (code === "LM35") {
    return {
      globals: [`float nhietDo_${id} = NAN; // LM35: 10 mV cho mỗi độ C`],
      setup: [],
      read: [`  nhietDo_${id} = analogRead(${any.macro_name}) * ${board.uno ? "500.0" : "330.0"} / ADC_MAX;`],
      metrics: [tempMetric],
      cond: climate(`nhietDo_${id}`, null),
    };
  }
  if (code === "SEN_DHT11" || code === "SEN_DHT22") {
    return {
      include: ["DHT.h"],
      globals: [`DHT dht_${id}(${any.macro_name}, ${code === "SEN_DHT22" ? "DHT22" : "DHT11"});`, `float nhietDo_${id} = NAN;`, `float doAm_${id} = NAN;`, `unsigned long mocDht_${id} = 0;`],
      setup: [`  dht_${id}.begin();`],
      read: [`  if (millis() - mocDht_${id} >= 2000) { // DHT chỉ cho đọc mỗi 2 giây`, `    mocDht_${id} = millis();`, `    nhietDo_${id} = dht_${id}.readTemperature();`, `    doAm_${id} = dht_${id}.readHumidity();`, "  }"],
      metrics: [tempMetric, humidMetric],
      cond: climate(`nhietDo_${id}`, `doAm_${id}`),
    };
  }
  if (code === "SEN_MQ2" && any.digital_fallback) {
    return digital(any.macro_name, SENSOR_DIGITAL_LOGIC.SEN_MQ2?.active_level ?? "LOW", "chân DO của MQ-2 xuống LOW khi có khói, chỉnh ngưỡng bằng biến trở");
  }
  if (code === "SEN_SOIL_MOISTURE" && any.digital_fallback) {
    const d = digital(any.macro_name, "HIGH", "chân DO lên HIGH khi đất khô, chỉnh ngưỡng bằng biến trở");
    return { ...d, cond: (text) => (/du am|dat uot|am cao/.test(fold(text)) ? `!kich_${id}` : `kich_${id}`) };
  }
  if (code === "SEN_MQ2") return analog(any.macro_name, { name: "khoi", label: "Nồng độ khói/gas", inverted: false, op: ">", limit: 45 });
  if (code === "SEN_SOIL_MOISTURE") return analog(any.macro_name, { name: "amDat", label: "Độ ẩm đất", inverted: true, op: "<", limit: 40 });
  if (code === "SEN_HCSR04" && pins.TRIG && pins.ECHO) {
    return {
      globals: [`float khoangCach_${id} = -1; // cm, -1 là không có tiếng vọng`, `unsigned long mocSieuAm_${id} = 0;`],
      setup: [`  pinMode(${pins.TRIG.macro_name}, OUTPUT);`, `  pinMode(${pins.ECHO.macro_name}, INPUT);`],
      read: [
        `  if (millis() - mocSieuAm_${id} >= 100) {`,
        `    mocSieuAm_${id} = millis();`,
        `    digitalWrite(${pins.TRIG.macro_name}, LOW);`,
        "    delayMicroseconds(2);",
        `    digitalWrite(${pins.TRIG.macro_name}, HIGH);`,
        "    delayMicroseconds(10);",
        `    digitalWrite(${pins.TRIG.macro_name}, LOW);`,
        `    unsigned long echo_${id} = pulseIn(${pins.ECHO.macro_name}, HIGH, 25000UL);`,
        `    khoangCach_${id} = echo_${id} == 0 ? -1 : echo_${id} / 58.0;`,
        "  }",
      ],
      metrics: [{ var: `khoangCach_${id}`, label: "Khoảng cách", unit: "cm", type: "Double", float: true }],
      cond: (text, showOnly) => {
        const t = thresholds(text).find((x) => x.unit === "cm" || x.unit === "");
        if (!t && showOnly) return null;
        return `(khoangCach_${id} > 0 && khoangCach_${id} ${t?.op ?? "<"} ${float(t?.value ?? 25)})`;
      },
    };
  }
  if (code === "SEN_PIR_HCSR501") return digital(any.macro_name, SENSOR_DIGITAL_LOGIC.SEN_PIR_HCSR501.active_level, SENSOR_DIGITAL_LOGIC.SEN_PIR_HCSR501.active_meaning_vi);
  if (code === "SEN_FLAME") return digital(any.macro_name, SENSOR_DIGITAL_LOGIC.SEN_FLAME.active_level, SENSOR_DIGITAL_LOGIC.SEN_FLAME.active_meaning_vi);
  if (code === "SEN_IR_OBSTACLE") return digital(any.macro_name, SENSOR_DIGITAL_LOGIC.SEN_IR_OBSTACLE.active_level, SENSOR_DIGITAL_LOGIC.SEN_IR_OBSTACLE.active_meaning_vi);
  if (code === "SEN_RAIN") {
    const d = digital(any.macro_name, SENSOR_DIGITAL_LOGIC.SEN_RAIN.active_level, SENSOR_DIGITAL_LOGIC.SEN_RAIN.active_meaning_vi);
    return { ...d, cond: (text) => (/khong mua|tanh|het mua|troi nang/.test(fold(text)) ? `!kich_${id}` : `kich_${id}`) };
  }
  if (code === "SEN_LDR_LIGHT") {
    const d = digital(any.macro_name, SENSOR_DIGITAL_LOGIC.SEN_LDR_LIGHT.inactive_level, `${SENSOR_DIGITAL_LOGIC.SEN_LDR_LIGHT.active_meaning_vi}; ${SENSOR_DIGITAL_LOGIC.SEN_LDR_LIGHT.inactive_meaning_vi}`);
    return { ...d, cond: (text) => (/troi nang|du sang|troi sang/.test(fold(text)) && !/\btoi\b/.test(fold(text)) ? `!kich_${id}` : `kich_${id}`) };
  }
  if (code === "COM_RFID_RC522" && pins.SDA && pins.RST) {
    const spi = [pins.SCK, pins.MISO, pins.MOSI];
    return {
      include: ["SPI.h", "MFRC522.h"],
      globals: [
        `MFRC522 rfid_${id}(${pins.SDA.macro_name}, ${pins.RST.macro_name});`,
        `byte uidHopLe_${id}[4] = {0x00, 0x00, 0x00, 0x00}; // Quẹt thẻ, xem UID trên Serial Monitor rồi điền vào đây`,
        `bool kich_${id} = false;`,
      ],
      setup: [board.esp32 && spi.every(Boolean) ? `  SPI.begin(${spi.map((p) => p.macro_name).join(", ")});` : "  SPI.begin();", `  rfid_${id}.PCD_Init();`],
      read: [
        `  kich_${id} = false;`,
        `  if (rfid_${id}.PICC_IsNewCardPresent() && rfid_${id}.PICC_ReadCardSerial()) {`,
        '    Serial.print("UID the:");',
        `    for (byte i = 0; i < rfid_${id}.uid.size; i++) {`,
        '      Serial.print(" ");',
        `      Serial.print(rfid_${id}.uid.uidByte[i], HEX);`,
        "    }",
        "    Serial.println();",
        `    kich_${id} = memcmp(rfid_${id}.uid.uidByte, uidHopLe_${id}, 4) == 0;`,
        `    rfid_${id}.PICC_HaltA();`,
        `    rfid_${id}.PCD_StopCrypto1();`,
        "  }",
      ],
      metrics: [],
      cond: () => `kich_${id}`,
    };
  }
  if (code === "SEN_FINGERPRINT_AS608" && pins.TX && pins.RX) {
    return {
      include: [...(board.esp32 ? [] : ["SoftwareSerial.h"]), "Adafruit_Fingerprint.h"],
      globals: [
        board.esp32 ? `HardwareSerial uart_${id}(2);` : `SoftwareSerial uart_${id}(${pins.TX.macro_name}, ${pins.RX.macro_name});`,
        `Adafruit_Fingerprint vanTay_${id}(&uart_${id});`,
        `bool kich_${id} = false;`,
        `unsigned long mocVanTay_${id} = 0;`,
      ],
      setup: [...(board.esp32 ? [`  uart_${id}.begin(57600, SERIAL_8N1, ${pins.TX.macro_name}, ${pins.RX.macro_name}); // TX của AS608 vào RX của mạch`] : []), `  vanTay_${id}.begin(57600);`],
      read: [
        `  kich_${id} = false;`,
        `  if (millis() - mocVanTay_${id} >= 300) {`,
        `    mocVanTay_${id} = millis();`,
        `    kich_${id} = vanTay_${id}.getImage() == FINGERPRINT_OK && vanTay_${id}.image2Tz() == FINGERPRINT_OK && vanTay_${id}.fingerSearch() == FINGERPRINT_OK;`,
        "  }",
      ],
      metrics: [],
      cond: () => `kich_${id}`,
    };
  }
  if (code === "SEN_KEYPAD_4X4" && ["R1", "R2", "R3", "R4", "C1", "C2", "C3", "C4"].every((t) => pins[t])) {
    const row = (a) => a.map((t) => pins[t].macro_name).join(", ");
    return {
      include: ["Keypad.h"],
      globals: [
        `char phim_${id}[4][4] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};`,
        `byte hang_${id}[4] = {${row(["R1", "R2", "R3", "R4"])}};`,
        `byte cot_${id}[4] = {${row(["C1", "C2", "C3", "C4"])}};`,
        `Keypad banPhim_${id}(makeKeymap(phim_${id}), hang_${id}, cot_${id}, 4, 4);`,
        `const char* matMa_${id} = "1234"; // Đổi mật mã tại đây. Nhập số rồi bấm #, bấm * để xóa`,
        `String dangNhap_${id} = "";`,
        `bool kich_${id} = false;`,
      ],
      setup: [],
      read: [
        `  kich_${id} = false;`,
        `  char nut_${id} = banPhim_${id}.getKey();`,
        `  if (nut_${id} == '#') {`,
        `    kich_${id} = dangNhap_${id} == matMa_${id};`,
        `    dangNhap_${id} = "";`,
        `  } else if (nut_${id} == '*') {`,
        `    dangNhap_${id} = "";`,
        `  } else if (nut_${id} && dangNhap_${id}.length() < 8) {`,
        `    dangNhap_${id} += nut_${id};`,
        "  }",
      ],
      metrics: [],
      cond: () => `kich_${id}`,
    };
  }
  // a module the admin added later: one plain signal pin (or digital fallback) can still be read
  if (Object.keys(pins).length === 1 && (any.connects_to === "DIGITAL_IN" || any.connects_to === "DIGITAL_IN_PULLUP" || any.digital_fallback)) {
    return digital(any.macro_name, "HIGH", any.digital_fallback ? "dùng chân DO đọc ngưỡng biến trở trên module" : "module mới trong Kho: kiểm tra lại mức tín hiệu khi kích");
  }
  if (Object.keys(pins).length === 1 && any.connects_to === "ADC") return analog(any.macro_name, { name: "giaTri", label: any.signal_label_vi ?? "Giá trị analog", inverted: false, op: ">", limit: 50 });
  return null;
}

/** setup and loop text of one output module; on = C++ condition */
function outputModule(inst) {
  const { pins, id } = inst;
  const code = inst.driver;
  const any = Object.values(pins)[0];
  if (code === "ACT_SERVO_SG90") {
    return {
      include: ["SERVO"],
      globals: [`Servo servo_${id};`],
      setup: [`  servo_${id}.attach(${any.macro_name});`, `  servo_${id}.write(GOC_DONG);`],
      write: (on) => [`  servo_${id}.write(${on} ? GOC_MO : GOC_DONG);`],
    };
  }
  if (code === "ACT_RELAY_1CH") {
    const what = any.drives_component_code ? `Rơ-le đóng điện cho ${any.drives_component_code}` : "Rơ-le";
    return {
      relay: true,
      globals: [],
      setup: [`  digitalWrite(${any.macro_name}, RELAY_MUC_TAT); // ${what}: nhả trước khi bật chế độ OUTPUT`, `  pinMode(${any.macro_name}, OUTPUT);`, `  digitalWrite(${any.macro_name}, RELAY_MUC_TAT);`],
      write: (on) => [`  digitalWrite(${any.macro_name}, ${on} ? RELAY_MUC_BAT : RELAY_MUC_TAT); // ${what}`],
    };
  }
  if (Object.keys(pins).length === 1 && any.connects_to === "DIGITAL_OUT") {
    return { globals: [], setup: [`  pinMode(${any.macro_name}, OUTPUT);`, `  digitalWrite(${any.macro_name}, LOW);`], write: (on) => [`  digitalWrite(${any.macro_name}, ${on} ? HIGH : LOW);`] };
  }
  return null;
}

/**
 * @param {{ mcu: any, spec: any, pinConstants: any[] }} input
 * @returns {{ firmware_ino_code: string, remote_setup_guide_md: string, virtual_pins: {pin: string, macro: string, label: string, type: string}[], unsupported: string[] }}
 */
export function buildFirmware({ mcu, spec, pinConstants }) {
  const mode = spec.connectivity_mode ?? "OFFLINE";
  const esp32 = mcu.component_code === "MCU_ESP32_DEVKIT_V1";
  const uno = mcu.component_code === "MCU_ARDUINO_UNO_R3";
  const board = { esp32, uno, adcMax: esp32 ? 4095 : 1023 };

  // modules on the board, in the order of the locked table
  const instances = new Map();
  for (const c of pinConstants) {
    const inst = instances.get(c.instance_key) ?? { key: c.instance_key, code: c.component_code, driver: c.driver ?? c.component_code, address: c.i2c_address, id: ident(c.instance_key), pins: {} };
    inst.pins[c.terminal] = c;
    instances.set(c.instance_key, inst);
  }
  const byCode = new Map();
  const reach = (code, inst) => byCode.set(code, [...(byCode.get(code) ?? []), inst]);
  for (const inst of instances.values()) {
    reach(inst.code, inst);
    const load = Object.values(inst.pins)[0].drives_component_code;
    if (load) reach(load, inst); // a pump or fan is driven through its relay
  }

  const fns = (spec.functions ?? []).filter((f) => f.enabled !== false).map((f, i) => ({ ...f, n: i + 1, inputs: f.input_component_codes ?? [], outputs: f.output_component_codes ?? [] }));
  /** two functions with two servos: one each; two functions with one servo: both use it */
  const instancesFor = (code, fn) => {
    const all = byCode.get(code) ?? [];
    const users = fns.filter((f) => f.inputs.includes(code) || f.outputs.includes(code));
    const k = users.indexOf(fn);
    if (users.length < 2 || all.length < users.length) return all;
    return k === users.length - 1 ? all.slice(k) : [all[k]];
  };

  const unsupported = new Set();
  const modules = new Map(); // instance key → text parts
  const part = (inst, make) => {
    if (!modules.has(inst.key)) modules.set(inst.key, { inst, ...(make(inst) ?? { missing: true }) });
    return modules.get(inst.key);
  };
  const requests = new Map(); // output instance key → function numbers
  const plan = fns.map((fn) => {
    const acts = fn.outputs.filter((c) => !isDisplay(c));
    const showOnly = acts.length === 0;
    const conds = [];
    const events = [];
    let spots = null;
    for (const code of new Set(fn.inputs)) {
      const list = instancesFor(code, fn);
      const parts = list.map((i) => part(i, (x) => inputModule(x, board)));
      if (!list.length || parts.some((p) => p.missing)) {
        unsupported.add(code);
        if (!showOnly) conds.push("false");
        continue;
      }
      const c = parts.map((p) => p.cond(fn.condition_vi, showOnly)).filter(Boolean);
      const joined = c.length > 1 ? `(${c.join(" || ")})` : c[0];
      if (joined) (EVENT_CODES.has(code) ? events : conds).push(joined);
      if (code === "SEN_IR_OBSTACLE" && (list.length > 1 || /cho trong|\bdem\b/.test(fold(`${fn.title_vi} ${fn.condition_vi}`)))) {
        spots = { var: `choTrong_${fn.n}`, label: "Số chỗ trống", unit: "", type: "Integer", expr: `${list.length} - (${c.map((x) => `(${x} ? 1 : 0)`).join(" + ")})` };
      }
    }
    for (const code of new Set(acts)) {
      const list = instancesFor(code, fn);
      if (!list.length) unsupported.add(code);
      for (const i of list) {
        if (part(i, outputModule).missing) unsupported.add(code);
        requests.set(i.key, [...(requests.get(i.key) ?? []), fn.n]);
      }
    }
    const glue = /\bhoac\b/.test(fold(fn.condition_vi)) ? " || " : " && ";
    const state = conds.length ? conds.join(glue) : events.length ? "" : showOnly ? "true" : "false";
    return { ...fn, acts, showOnly, events, state, glue, spots };
  });
  // outputs that no enabled function uses still get a safe OFF state
  for (const inst of instances.values()) if (/^ACT_/.test(inst.code)) part(inst, outputModule);

  const lcds = byCode.get("DSP_LCD_1602_I2C") ?? [];
  const oleds = [...instances.values()].filter((i) => i.driver === "SSD1306");
  for (const inst of instances.values()) if (isDisplay(inst.code) && !lcds.includes(inst) && !oleds.includes(inst)) unsupported.add(inst.code);
  const used = [...modules.values()].filter((m) => !m.missing);
  const inputs = used.filter((m) => m.read);
  const outputs = used.filter((m) => m.write);
  const metrics = [...inputs.flatMap((m) => m.metrics), ...plan.flatMap((f) => (f.spots ? [f.spots] : []))];
  const twice = (label) => metrics.filter((m) => m.label === label).length > 1;
  const labels = new Map(metrics.map((m, i) => [m.var, twice(m.label) ? `${m.label} ${metrics.slice(0, i + 1).filter((x) => x.label === m.label).length}` : m.label]));
  const manual = plan.filter((f) => f.acts.length);

  // one list for code and guide, so they can never disagree (FR-15)
  const virtualPins = [
    ...plan.map((f) => ({ macro: `VP_CN_${f.n}`, label: `${f.title_vi} (trạng thái)`, type: "Integer", range: "0 / 1", widget: "LED", value: `chucNang_${f.n} ? 1 : 0` })),
    ...metrics.map((m) => ({ macro: `VP_${m.var.toUpperCase()}`, label: `${labels.get(m.var)}${m.unit ? ` (${m.unit === "C" ? "°C" : m.unit})` : ""}`, type: m.type, range: "theo cảm biến", widget: "Gauge / Label", value: m.var, float: m.float })),
    ...manual.map((f) => ({ macro: `VP_TAY_${f.n}`, label: `${f.title_vi} (bật tay)`, type: "Integer", range: "0 / 1", widget: "Switch", write: `batTay_${f.n}` })),
  ].map((v, i) => ({ ...v, pin: `V${i}` }));

  const L = [];
  if (mode === "BLYNK") {
    L.push('#define BLYNK_TEMPLATE_ID "TMPLxxxxxx" // Thay TMPLxxxxxx bằng Template ID lấy ở Tab 4', '#define BLYNK_TEMPLATE_NAME "IOT102_Project" // Thay bằng tên Template của bạn', '#define BLYNK_AUTH_TOKEN "your_token_here" // Thay your_token_here bằng Auth Token ở Tab 4', "");
    L.push(...(esp32 ? ["#include <WiFi.h>", "#include <BlynkSimpleEsp32.h>"] : ["#include <ESP8266WiFi.h>", "#include <BlynkSimpleEsp8266.h>"]));
  } else if (mode === "SUPABASE_WEB") {
    L.push(...(esp32 ? ["#include <WiFi.h>", "#include <HTTPClient.h>"] : ["#include <ESP8266WiFi.h>", "#include <ESP8266HTTPClient.h>"]), "#include <WiFiClientSecure.h>");
  }
  const includes = new Set(used.flatMap((m) => m.include ?? []).map((x) => (x === "SERVO" ? (esp32 ? "ESP32Servo.h" : "Servo.h") : x)));
  const sda = pinConstants.find((c) => c.connects_to === "I2C_SDA");
  const scl = pinConstants.find((c) => c.connects_to === "I2C_SCL");
  if (sda && scl) includes.add("Wire.h");
  if (lcds.length) includes.add("LiquidCrystal_I2C.h");
  if (oleds.length) for (const x of ["Adafruit_GFX.h", "Adafruit_SSD1306.h"]) includes.add(x);
  L.push(...[...includes].map((x) => `#include <${x}>`));

  L.push("", "// ===== Bảng chân khóa cứng từ Hardware Rule Engine (khớp sơ đồ 2D, không sửa số chân) =====");
  for (const c of pinConstants) L.push(`#define ${c.macro_name} ${c.pin_number_in_code} // ${comment(c.board_label)}`);

  L.push("", "// ===== Cấu hình =====");
  if (mode !== "OFFLINE") L.push('const char* WIFI_SSID = "TEN_WIFI_CUA_BAN"; // WiFi 2.4 GHz', 'const char* WIFI_PASS = "MAT_KHAU_WIFI";');
  if (mode === "SUPABASE_WEB") L.push('const char* SUPABASE_URL = "https://YOUR_PROJECT.supabase.co/rest/v1/iot_telemetry";', 'const char* SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";');
  if (mode === "BLYNK") for (const v of virtualPins) L.push(`#define ${v.macro} ${v.pin} // ${comment(v.label)}`);
  if (inputs.some((m) => m.read.some((x) => x.includes("ADC_MAX")))) L.push(`const long ADC_MAX = ${board.adcMax}; // Dải đọc analog của mạch này`);
  if (outputs.some((m) => m.include?.includes("SERVO"))) L.push("const int GOC_DONG = 0; // Góc servo khi nghỉ", "const int GOC_MO = 90; // Góc servo khi kích");
  if (outputs.some((m) => m.relay)) {
    L.push(
      "// Module Rơ-le kích mức CAO. Nếu Rơ-le đóng ngay khi chưa kích, đổi HIGH thành LOW trước khi nối Bơm/Quạt.",
      `#define ${RELAY_ACTIVE_MACRO} ${RELAY_ACTIVE_VALUE}`,
      `const int ${RELAY_IDLE_MACRO} = ${RELAY_ACTIVE_MACRO} == HIGH ? LOW : HIGH;`,
    );
  }
  if (plan.some((f) => f.events.length)) L.push("const unsigned long GIU_MS = 5000; // Giữ thiết bị mở 5 giây sau khi xác thực đúng");

  L.push("", "// ===== Cảm biến, thiết bị và trạng thái =====");
  for (const m of used) L.push(...m.globals);
  for (const l of lcds) L.push(`LiquidCrystal_I2C lcd_${l.id}(0x27, 16, 2); // Nếu màn hình không hiện chữ, thử địa chỉ 0x3F`);
  if (lcds.length) L.push("int trangLcd = 0;");
  for (const o of oleds) L.push(`Adafruit_SSD1306 oled_${o.id}(128, 64, &Wire, -1);`, `bool coOled_${o.id} = false;`);
  for (const f of plan) {
    L.push(`bool chucNang_${f.n} = false; // ${comment(f.title_vi)}`);
    if (f.acts.length) L.push(`bool batTay_${f.n} = false;`);
    if (f.events.length) L.push(`bool dangGiu_${f.n} = false;`, `unsigned long mocGiu_${f.n} = 0;`);
    if (f.spots) L.push(`int ${f.spots.var} = 0;`);
  }
  L.push("unsigned long mocDongBo = 0;");

  if (mode === "BLYNK") {
    L.push("", "// ===== Nút bật tay trên app Blynk =====");
    for (const v of virtualPins.filter((x) => x.write)) L.push(`BLYNK_WRITE(${v.macro}) {`, `  ${v.write} = param.asInt() == 1;`, "}");
  }

  L.push("", "void docCamBien() {", ...inputs.flatMap((m) => m.read), "}");

  L.push("", "void docLenhSerial() {", "  // Gõ số thứ tự chức năng vào Serial Monitor để bật/tắt tay khi thử mạch", "  if (!Serial.available()) return;", "  char lenh = Serial.read();");
  for (const f of manual.filter((x) => x.n <= 9)) L.push(`  if (lenh == '${f.n}') batTay_${f.n} = !batTay_${f.n};`);
  L.push("  (void)lenh;", "}");

  L.push("", "void xuLyChucNang() {");
  for (const f of plan) {
    L.push(`  // ${f.n}. ${comment(f.title_vi)}: ${comment(f.condition_vi)}`);
    let auto = f.state;
    if (f.events.length) {
      const ev = f.events.length > 1 ? `(${f.events.join(" || ")})` : f.events[0];
      L.push(`  if (${f.state ? `${ev}${f.glue}(${f.state})` : ev}) {`, `    dangGiu_${f.n} = true;`, `    mocGiu_${f.n} = millis();`, "  }", `  if (millis() - mocGiu_${f.n} >= GIU_MS) dangGiu_${f.n} = false;`);
      auto = `dangGiu_${f.n}`;
    }
    if (f.spots) L.push(`  ${f.spots.var} = ${f.spots.expr};`);
    L.push(`  chucNang_${f.n} = ${f.acts.length ? (auto === "false" ? `batTay_${f.n}` : `batTay_${f.n} || (${auto})`) : auto};`);
  }
  L.push("}");

  L.push("", "void xuatThietBi() {");
  for (const m of outputs) {
    const ns = requests.get(m.inst.key) ?? [];
    L.push(...m.write(ns.length ? (ns.length > 1 ? `(${ns.map((n) => `chucNang_${n}`).join(" || ")})` : `chucNang_${ns[0]}`) : "false"));
  }
  L.push("}");

  if (lcds.length) {
    L.push("", "void hienThiLcd() {");
    for (const l of lcds) {
      const lcd = `lcd_${l.id}`;
      L.push(`  ${lcd}.clear();`);
      if (metrics.length) {
        L.push(`  switch (trangLcd % ${metrics.length}) {`);
        metrics.forEach((m, i) => {
          const name = ascii(labels.get(m.var)).slice(0, 9);
          L.push(`    case ${i}:`, `      ${lcd}.print("${name}: ");`, m.float ? `      ${lcd}.print(${m.var}, 1);` : `      ${lcd}.print(${m.var});`, "      break;");
        });
        L.push("  }");
      } else L.push(`  ${lcd}.print("IOT102 dang chay");`);
      L.push(`  ${lcd}.setCursor(0, 1);`);
      for (const f of plan.slice(0, 4)) L.push(`  ${lcd}.print(chucNang_${f.n} ? "${f.n}:1 " : "${f.n}:0 ");`);
    }
    L.push("  trangLcd++;", "}");
  }

  if (oleds.length) {
    L.push("", "void hienThiOled() {");
    for (const o of oleds) {
      const oled = `oled_${o.id}`;
      L.push(`  if (coOled_${o.id}) {`, `    ${oled}.clearDisplay();`, `    ${oled}.setCursor(0, 0);`);
      if (!metrics.length) L.push(`    ${oled}.println("IOT102 dang chay");`);
      for (const m of metrics.slice(0, 4)) L.push(`    ${oled}.print("${ascii(labels.get(m.var)).slice(0, 13)}: ");`, m.float ? `    ${oled}.println(${m.var}, 1);` : `    ${oled}.println(${m.var});`);
      for (const f of plan.slice(0, 4)) L.push(`    ${oled}.println(chucNang_${f.n} ? "CN${f.n}: BAT" : "CN${f.n}: TAT");`);
      L.push(`    ${oled}.display();`, "  }");
    }
    L.push("}");
  }

  if (mode === "SUPABASE_WEB") {
    L.push(
      "", "void themSoLieu(String &json, const char* ten, float giaTri) {", "  if (isnan(giaTri)) return;", '  if (json.length() > 1) json += ",";', '  json += "{\\"metric_name\\":\\"";', "  json += ten;", '  json += "\\",\\"metric_value\\":";', "  json += String(giaTri, 2);", '  json += "}";', "}",
      "", "void guiSupabase() {", "  if (WiFi.status() != WL_CONNECTED) return;", '  String json = "[";',
    );
    for (const v of virtualPins.filter((x) => x.value)) L.push(`  themSoLieu(json, "${v.macro.slice(3).toLowerCase()}", ${v.value});`);
    L.push(
      '  json += "]";', "  WiFiClientSecure client;", "  client.setInsecure(); // Bản học tập: có mã hóa nhưng chưa kiểm tra chứng chỉ máy chủ", "  HTTPClient http;", "  if (!http.begin(client, SUPABASE_URL)) return;",
      '  http.addHeader("Content-Type", "application/json");', '  http.addHeader("apikey", SUPABASE_ANON_KEY);', "  int ma = http.POST(json);", '  Serial.print("Supabase HTTP ");', "  Serial.println(ma); // 201 là ghi thành công", "  http.end();", "}",
    );
  }

  L.push("", "void dongBo() {");
  for (const v of virtualPins.filter((x) => x.value)) {
    L.push(`  Serial.print("${ascii(v.label)}: ");`, `  Serial.println(${v.value});`);
    if (mode === "BLYNK") L.push(v.float ? `  if (!isnan(${v.value})) Blynk.virtualWrite(${v.macro}, ${v.value});` : `  Blynk.virtualWrite(${v.macro}, ${v.value});`);
  }
  if (lcds.length) L.push("  hienThiLcd();");
  if (oleds.length) L.push("  hienThiOled();");
  L.push("}");

  L.push("", "void setup() {", "  Serial.begin(115200);");
  if (sda && scl) L.push(uno ? "  Wire.begin();" : `  Wire.begin(${sda.macro_name}, ${scl.macro_name});`);
  for (const l of lcds) L.push(`  lcd_${l.id}.init();`, `  lcd_${l.id}.backlight();`);
  for (const o of oleds) L.push(`  coOled_${o.id} = oled_${o.id}.begin(SSD1306_SWITCHCAPVCC, ${o.address});`, `  if (coOled_${o.id}) {`, `    oled_${o.id}.setTextSize(1);`, `    oled_${o.id}.setTextColor(SSD1306_WHITE);`, "  }");
  for (const m of used) L.push(...m.setup);
  if (mode !== "OFFLINE") L.push("  WiFi.mode(WIFI_STA);", "  WiFi.begin(WIFI_SSID, WIFI_PASS); // Không chờ mạng: mạch vẫn tự chạy tại chỗ khi mất WiFi");
  if (mode === "BLYNK") L.push("  Blynk.config(BLYNK_AUTH_TOKEN);");
  L.push("}");

  L.push("", "void loop() {");
  if (mode === "BLYNK") L.push("  if (WiFi.status() == WL_CONNECTED) Blynk.run();");
  L.push("  docCamBien();", "  docLenhSerial();", "  xuLyChucNang();", "  xuatThietBi();", "  if (millis() - mocDongBo >= 2000) {", "    mocDongBo = millis();", "    dongBo();", "  }");
  if (mode === "SUPABASE_WEB") L.push("  static unsigned long mocGui = 0;", "  if (millis() - mocGui >= 10000) {", "    mocGui = millis();", "    guiSupabase();", "  }");
  L.push("  delay(10);", "}", "");

  return {
    firmware_ino_code: L.join("\n"),
    remote_setup_guide_md: guide({ mode, board, plan, virtualPins, includes, manual, relay: outputs.some((m) => m.relay), events: plan.some((f) => f.inputs.includes("COM_RFID_RC522")), unsupported }),
    virtual_pins: virtualPins.map(({ pin, macro, label, type, widget, range, write }) => ({ pin, macro, label, type, widget, range, direction: write ? "CONTROL" : "TELEMETRY" })),
    unsupported: [...unsupported],
  };
}

const LIBRARY = {
  "DHT.h": "DHT sensor library (Adafruit)", "MFRC522.h": "MFRC522", "LiquidCrystal_I2C.h": "LiquidCrystal I2C", "ESP32Servo.h": "ESP32Servo", "Servo.h": "Servo", "Keypad.h": "Keypad", "Adafruit_Fingerprint.h": "Adafruit Fingerprint Sensor Library",
  "Adafruit_BME280.h": "Adafruit BME280 Library", "Adafruit_SHT31.h": "Adafruit SHT31 Library", "Adafruit_VEML7700.h": "Adafruit VEML7700 Library", "Adafruit_GFX.h": "Adafruit GFX Library", "Adafruit_SSD1306.h": "Adafruit SSD1306", "OneWire.h": "OneWire", "DallasTemperature.h": "DallasTemperature",
};

function guide({ mode, board, plan, virtualPins, includes, manual, relay, events, unsupported }) {
  const libs = [...(mode === "BLYNK" ? ["Blynk"] : []), ...[...includes].map((x) => LIBRARY[x]).filter(Boolean)];
  const out = [];
  const boardName = board.esp32 ? "ESP32 Dev Module" : board.esp8266 ? "NodeMCU 1.0 (ESP-12E Module)" : "Arduino Uno";
  const install = `Mở **Arduino IDE** → *Sketch > Include Library > Manage Libraries*, tìm và cài: ${libs.length ? libs.map((x) => `**${x}**`).join(", ") : "không cần thêm thư viện ngoài"}.`;
  if (mode === "BLYNK") {
    out.push(
      "### Hướng dẫn Cấu hình Điều khiển qua Blynk từng bước",
      "1. **Tạo tài khoản Blynk:** Truy cập [blynk.cloud](https://blynk.cloud), đăng ký miễn phí hoặc đăng nhập tài khoản sẵn có.",
      `2. **Tạo Template mới:** Vào mục *Templates > + New Template*, đặt tên đồ án, chọn Hardware là \`${board.esp32 ? "ESP32" : "ESP8266"}\` và Connection là \`WiFi\`.`,
      "3. **Tạo Datastream / Virtual Pin theo đúng đồ án:** Trong tab *Datastreams > + New Datastream > Virtual Pin*, tạo lần lượt các chân ảo khớp với file `.ino`:",
      ...(virtualPins.length
        ? virtualPins.map((v) => `   - **${v.pin}** (\`${v.macro}\`): Kiểu *${v.type}*, dải ${v.range}, Widget gợi ý: **${v.widget}** — ${v.label}`)
        : ["   - Dự án chưa có cảm biến/điều khiển Virtual Pin riêng."]),
      "4. **Tạo Device & lấy mã xác thực:** Vào *Devices > + New Device > From template*, chọn Template vừa tạo. Mở tab *Device Info* để copy `BLYNK_TEMPLATE_ID`, `BLYNK_TEMPLATE_NAME` và `BLYNK_AUTH_TOKEN`.",
      "5. **Dán mã và cấu hình WiFi vào đầu file `.ino` (Tab 3):**",
      "   - Thay `TMPLxxxxxx` trong `#define BLYNK_TEMPLATE_ID` bằng Template ID vừa copy.",
      "   - Thay `IOT102_Project` trong `#define BLYNK_TEMPLATE_NAME` bằng tên Template của bạn.",
      "   - Thay `your_token_here` trong `#define BLYNK_AUTH_TOKEN` bằng Auth Token của Device.",
      "   - Nhập tên WiFi (`WIFI_SSID`) và mật khẩu (`WIFI_PASS`) dùng mạng **WiFi 2.4 GHz**.",
      `6. **Cài thư viện trong Arduino IDE:** ${install}`,
      `7. **Chọn Board & Nạp code:** Vào *Tools > Board* chọn **${boardName}**, vào *Tools > Port* chọn cổng COM đang cắm mạch, bấm **Verify (✓)** rồi bấm **Upload (→)**. Mở *Serial Monitor* tốc độ \`115200 baud\` để kiểm tra kết nối WiFi và Blynk.`,
    );
  } else if (mode === "SUPABASE_WEB") {
    out.push(
      "### Hướng dẫn Kết nối Dữ liệu Web trên Supabase từng bước",
      "1. **Tạo Project Supabase:** Đăng ký/đăng nhập tại [supabase.com](https://supabase.com), bấm *New Project* và chờ khởi tạo cơ sở dữ liệu.",
      "2. **Tạo bảng dữ liệu:** Mở mục **SQL Editor**, dán và bấm *Run* đoạn lệnh sau:",
      "```sql",
      "CREATE TABLE iot_telemetry (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, metric_name TEXT NOT NULL, metric_value DOUBLE PRECISION, created_at TIMESTAMPTZ DEFAULT now());",
      "ALTER TABLE iot_telemetry ENABLE ROW LEVEL SECURITY;",
      'CREATE POLICY "mach ghi so lieu" ON iot_telemetry FOR INSERT TO anon WITH CHECK (true);',
      'CREATE POLICY "web doc so lieu" ON iot_telemetry FOR SELECT TO anon USING (true);',
      "```",
      "3. **Lấy URL & khóa API:** Vào *Project Settings > API*, copy **Project URL** và **anon public key**. Tuyệt đối không dùng khóa `service_role`.",
      "4. **Dán cấu hình & WiFi vào file `.ino` (Tab 3):** Thay `SUPABASE_URL` (giữ đuôi `/rest/v1/iot_telemetry`), `SUPABASE_ANON_KEY`, `WIFI_SSID` và `WIFI_PASS` (WiFi **2.4 GHz**).",
      `5. **Cài thư viện trong Arduino IDE:** ${install}`,
      `6. **Chọn Board & Nạp code:** Vào *Tools > Board* chọn **${boardName}**, chọn đúng cổng COM ở *Tools > Port*, bấm **Upload (→)** và mở *Serial Monitor* (\`115200 baud\`) để kiểm tra mạch gửi dữ liệu mỗi 10 giây:`,
      ...virtualPins.filter((v) => v.value).map((v) => `   - \`${v.macro.slice(3).toLowerCase()}\` — ${v.label}`),
      "7. **Đọc dữ liệu lên Web:** Gọi `GET /rest/v1/iot_telemetry?select=*&order=created_at.desc&limit=20` kèm header `apikey` là khóa anon.",
    );
  } else {
    out.push(
      "### Hướng dẫn Nạp Code & Chạy Tại chỗ (Chế độ Offline) từng bước",
      `1. **Cài thư viện trong Arduino IDE:** ${install}`,
      "2. **Mở file `.ino`:** Tải file từ Tab 3 và mở bằng **Arduino IDE 2.x**.",
      `3. **Chọn đúng Board & cổng COM:** Vào *Tools > Board* chọn **${boardName}**; vào *Tools > Port* chọn đúng cổng COM của cáp USB đang cắm mạch.`,
      "4. **Biên dịch & Nạp code:** Bấm **Verify (✓)** để kiểm tra không có lỗi cú pháp, sau đó bấm **Upload (→)** và chờ thông báo *Done uploading*.",
      "5. **Kiểm tra trên Serial Monitor:** Mở *Tools > Serial Monitor*, chọn tốc độ `115200 baud` để theo dõi số liệu cảm biến và trạng thái kích hoạt mỗi 2 giây.",
    );
  }
  out.push("", "### Kiểm tra từng chức năng & Lưu ý chân board");
  if (board.esp32) out.push("- **Tên chân in trên ESP32 DevKit V1:** Chân nguồn 5V in là **VIN (5V)**, chân 36/39 in là **VP/VN** (các module 5V cấp qua nguồn phụ 5V ngoài, nối chung **GND**).");
  else if (board.esp8266) out.push("- **Tên chân in trên NodeMCU ESP8266:** Chân nguồn 5V in là **VIN (5V)** (hoặc **VU** trên bản LoLin V3); các module 5V cấp qua nguồn phụ 5V ngoài, nối chung **GND**. Chân **D3/D4/D8** liên quan boot nên hệ thống chỉ dùng đầu ra an toàn.");
  if (relay) out.push("- **Rơ-le:** thử khi CHƯA nối Bơm/Quạt. Rơ-le phải nhả lúc nghỉ; nếu đóng ngay thì đổi `RELAY_MUC_BAT` thành `LOW` rồi nạp lại.");
  if (manual.length) out.push(`- **Bật tay:** gõ ${manual.filter((f) => f.n <= 9).map((f) => `\`${f.n}\` (${f.title_vi})`).join(", ")} trong Serial Monitor để bật, gõ lại để tắt.`);
  if (events) out.push("- **Thẻ RFID:** quẹt thẻ, chép UID hiện trên Serial Monitor vào `uidHopLe_...`. Khi chưa điền, không thẻ nào mở được cửa.");
  out.push(...plan.filter((f) => f.condition_vi).map((f) => `- **${f.n}. ${f.title_vi}:** ${f.condition_vi}`), "- Ngưỡng cảm biến là giá trị khởi đầu, hãy chỉnh lại theo số đo thực tế trên Serial Monitor.");
  if (unsupported.size) out.push("", `> ⚠️ Chưa có code mẫu cho: ${[...unsupported].map((x) => `\`${x}\``).join(", ")}. Phần này bạn cần tự viết thêm.`);
  return out.join("\n");
}
