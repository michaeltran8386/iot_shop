// Deterministic firmware writer (FR-14, FR-15): the offline twin of the LLM. Spec Card + locked pins → a complete .ino and a matching guide.
// Rules it keeps: every pin is a locked constant, every loop step is non-blocking, an actuator is off until a condition or a person turns it on,
// and the Virtual Pins / telemetry names of the guide come from the same list as the code.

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
  const { code, pins, id } = inst;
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

  if (code === "SEN_DHT11" || code === "SEN_DHT22") {
    return {
      include: ["DHT.h"],
      globals: [`DHT dht_${id}(${any.macro_name}, ${code === "SEN_DHT22" ? "DHT22" : "DHT11"});`, `float nhietDo_${id} = NAN;`, `float doAm_${id} = NAN;`, `unsigned long mocDht_${id} = 0;`],
      setup: [`  dht_${id}.begin();`],
      read: [`  if (millis() - mocDht_${id} >= 2000) { // DHT chỉ cho đọc mỗi 2 giây`, `    mocDht_${id} = millis();`, `    nhietDo_${id} = dht_${id}.readTemperature();`, `    doAm_${id} = dht_${id}.readHumidity();`, "  }"],
      metrics: [
        { var: `nhietDo_${id}`, label: "Nhiệt độ", unit: "C", type: "Double", float: true },
        { var: `doAm_${id}`, label: "Độ ẩm không khí", unit: "%", type: "Double", float: true },
      ],
      cond: (text, showOnly) => {
        // "đất < 40%" in the same sentence belongs to the soil sensor, not to the air humidity
        const parts = thresholds(text).filter((t) => !(t.unit === "%" && t.before.lastIndexOf("dat") > t.before.lastIndexOf("khong khi") && /\bdat\b/.test(t.before))).map((t) => {
          const humid = t.unit === "%" || (t.unit === "" && t.before.lastIndexOf("do am") > t.before.lastIndexOf("nhiet"));
          const v = `${humid ? "doAm" : "nhietDo"}_${id}`;
          return `(!isnan(${v}) && ${v} ${t.op} ${float(t.value)})`;
        });
        if (parts.length) return parts.length > 1 ? `(${parts.join(/\bhoac\b/.test(fold(text)) ? " || " : " && ")})` : parts[0];
        return showOnly ? null : `(!isnan(nhietDo_${id}) && nhietDo_${id} > 30.0)`;
      },
    };
  }
  if ((code === "SEN_MQ2" || code === "SEN_SOIL_MOISTURE") && any.digital_fallback) {
    return digital(any.macro_name, code === "SEN_MQ2" ? "LOW" : "HIGH", code === "SEN_MQ2" ? "chân DO của MQ-2 xuống LOW khi có khói, chỉnh ngưỡng bằng biến trở" : "chân DO lên HIGH khi đất khô, chỉnh ngưỡng bằng biến trở");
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
  if (code === "SEN_PIR_HCSR501") return digital(any.macro_name, "HIGH", "PIR lên HIGH khi có người");
  if (code === "SEN_FLAME") return digital(any.macro_name, "LOW", "chân DO xuống LOW khi thấy lửa");
  if (code === "SEN_IR_OBSTACLE") return digital(any.macro_name, "LOW", "chân OUT xuống LOW khi có vật cản");
  if (code === "SEN_RAIN") {
    const d = digital(any.macro_name, "LOW", "chân DO xuống LOW khi có nước mưa");
    return { ...d, cond: (text) => (/khong mua|tanh|het mua|troi nang/.test(fold(text)) ? `!kich_${id}` : `kich_${id}`) };
  }
  if (code === "SEN_LDR_LIGHT") {
    const d = digital(any.macro_name, "HIGH", "chân DO lên HIGH khi trời tối");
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
  // a module the admin added later: one plain signal pin can still be read
  if (Object.keys(pins).length === 1 && any.connects_to === "DIGITAL_IN") return digital(any.macro_name, "HIGH", "module mới trong Kho: kiểm tra lại mức tín hiệu khi kích");
  if (Object.keys(pins).length === 1 && any.connects_to === "ADC") return analog(any.macro_name, { name: "giaTri", label: "Giá trị analog", inverted: false, op: ">", limit: 50 });
  return null;
}

/** setup and loop text of one output module; on = C++ condition */
function outputModule(inst) {
  const { code, pins, id } = inst;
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
    const inst = instances.get(c.instance_key) ?? { key: c.instance_key, code: c.component_code, id: ident(c.instance_key), pins: {} };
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
  for (const inst of instances.values()) if (isDisplay(inst.code) && inst.code !== "DSP_LCD_1602_I2C") unsupported.add(inst.code);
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
    L.push('#define BLYNK_TEMPLATE_ID "TMPL_IOT102_FPT" // Thay bằng Template ID của bạn', '#define BLYNK_TEMPLATE_NAME "IOT102_Project"', '#define BLYNK_AUTH_TOKEN "NHAP_TOKEN_BLYNK_CUA_BAN"', "");
    L.push(...(esp32 ? ["#include <WiFi.h>", "#include <BlynkSimpleEsp32.h>"] : ["#include <ESP8266WiFi.h>", "#include <BlynkSimpleEsp8266.h>"]));
  } else if (mode === "SUPABASE_WEB") {
    L.push(...(esp32 ? ["#include <WiFi.h>", "#include <HTTPClient.h>"] : ["#include <ESP8266WiFi.h>", "#include <ESP8266HTTPClient.h>"]), "#include <WiFiClientSecure.h>");
  }
  const includes = new Set(used.flatMap((m) => m.include ?? []).map((x) => (x === "SERVO" ? (esp32 ? "ESP32Servo.h" : "Servo.h") : x)));
  if (lcds.length) for (const x of ["Wire.h", "LiquidCrystal_I2C.h"]) includes.add(x);
  L.push(...[...includes].map((x) => `#include <${x}>`));

  L.push("", "// ===== Bảng chân khóa cứng từ Hardware Rule Engine (khớp sơ đồ 2D, không sửa số chân) =====");
  for (const c of pinConstants) L.push(`#define ${c.macro_name} ${c.pin_number_in_code} // ${comment(c.board_label)}`);

  L.push("", "// ===== Cấu hình =====");
  if (mode !== "OFFLINE") L.push('const char* WIFI_SSID = "TEN_WIFI_CUA_BAN"; // WiFi 2.4 GHz', 'const char* WIFI_PASS = "MAT_KHAU_WIFI";');
  if (mode === "SUPABASE_WEB") L.push('const char* SUPABASE_URL = "https://YOUR_PROJECT.supabase.co/rest/v1/iot_telemetry";', 'const char* SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";');
  if (mode === "BLYNK") for (const v of virtualPins) L.push(`#define ${v.macro} ${v.pin} // ${comment(v.label)}`);
  if (inputs.some((m) => m.read.some((x) => x.includes("ADC_MAX")))) L.push(`const long ADC_MAX = ${board.adcMax}; // Dải đọc analog của mạch này`);
  if (outputs.some((m) => m.include?.includes("SERVO"))) L.push("const int GOC_DONG = 0; // Góc servo khi nghỉ", "const int GOC_MO = 90; // Góc servo khi kích");
  if (outputs.some((m) => m.relay)) L.push("// Module Rơ-le kích mức CAO. Nếu Rơ-le đóng ngay khi chưa kích, đổi HIGH thành LOW trước khi nối Bơm/Quạt.", "const int RELAY_MUC_BAT = HIGH;", "const int RELAY_MUC_TAT = RELAY_MUC_BAT == HIGH ? LOW : HIGH;");
  if (plan.some((f) => f.events.length)) L.push("const unsigned long GIU_MS = 5000; // Giữ thiết bị mở 5 giây sau khi xác thực đúng");

  L.push("", "// ===== Cảm biến, thiết bị và trạng thái =====");
  for (const m of used) L.push(...m.globals);
  for (const l of lcds) L.push(`LiquidCrystal_I2C lcd_${l.id}(0x27, 16, 2); // Nếu màn hình không hiện chữ, thử địa chỉ 0x3F`);
  if (lcds.length) L.push("int trangLcd = 0;");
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
  L.push("}");

  L.push("", "void setup() {", "  Serial.begin(115200);");
  if (lcds.length) {
    const p = lcds[0].pins;
    L.push(!uno && p.SDA && p.SCL ? `  Wire.begin(${p.SDA.macro_name}, ${p.SCL.macro_name});` : "  Wire.begin();");
    for (const l of lcds) L.push(`  lcd_${l.id}.init();`, `  lcd_${l.id}.backlight();`);
  }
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
    virtual_pins: virtualPins.map(({ pin, macro, label, type }) => ({ pin, macro, label, type })),
    unsupported: [...unsupported],
  };
}

const LIBRARY = {
  "DHT.h": "DHT sensor library (Adafruit)", "MFRC522.h": "MFRC522", "LiquidCrystal_I2C.h": "LiquidCrystal I2C", "ESP32Servo.h": "ESP32Servo", "Servo.h": "Servo", "Keypad.h": "Keypad", "Adafruit_Fingerprint.h": "Adafruit Fingerprint Sensor Library",
};

function guide({ mode, board, plan, virtualPins, includes, manual, relay, events, unsupported }) {
  const libs = [...(mode === "BLYNK" ? ["Blynk"] : []), ...[...includes].map((x) => LIBRARY[x]).filter(Boolean)];
  const out = [];
  const install = `Mở **Arduino IDE** → *Sketch > Include Library > Manage Libraries*, cài: ${libs.length ? libs.map((x) => `**${x}**`).join(", ") : "không cần thư viện ngoài"}.`;
  if (mode === "BLYNK") {
    out.push(
      "### Hướng dẫn Cấu hình Điều khiển qua Blynk (Mức 1)",
      `1. ${install}`,
      `2. Truy cập [blynk.cloud](https://blynk.cloud), tạo **Template mới** với phần cứng \`${board.esp32 ? "ESP32" : "ESP8266"}\`, kết nối \`WiFi\`.`,
      "3. Tạo đúng các **Datastream (Virtual Pin)** sau, khớp với hằng số trong file `.ino`:",
      ...virtualPins.map((v) => `   - **${v.pin}** (\`${v.macro}\`): Kiểu *${v.type}*, giá trị ${v.range}, widget ${v.widget} — ${v.label}`),
      "4. Chép `BLYNK_TEMPLATE_ID`, `BLYNK_TEMPLATE_NAME`, `BLYNK_AUTH_TOKEN` và thông tin WiFi 2.4 GHz vào đầu file `.ino` rồi nạp code.",
    );
  } else if (mode === "SUPABASE_WEB") {
    out.push(
      "### Hướng dẫn Kết nối Dữ liệu Web trên Supabase (Mức 1)",
      `1. ${install}`,
      "2. Tạo Project trên [supabase.com](https://supabase.com), mở **SQL Editor** và chạy:",
      "```sql",
      "CREATE TABLE iot_telemetry (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, metric_name TEXT NOT NULL, metric_value DOUBLE PRECISION, created_at TIMESTAMPTZ DEFAULT now());",
      "ALTER TABLE iot_telemetry ENABLE ROW LEVEL SECURITY;",
      'CREATE POLICY "mach ghi so lieu" ON iot_telemetry FOR INSERT TO anon WITH CHECK (true);',
      'CREATE POLICY "web doc so lieu" ON iot_telemetry FOR SELECT TO anon USING (true);',
      "```",
      "3. Vào *Project Settings → API*, chép **Project URL** và **anon public key** vào `SUPABASE_URL` (giữ phần `/rest/v1/iot_telemetry`) và `SUPABASE_ANON_KEY`. Không dùng khóa `service_role`.",
      "4. Mạch gửi mỗi 10 giây một lần, các giá trị `metric_name` gồm:",
      ...virtualPins.filter((v) => v.value).map((v) => `   - \`${v.macro.slice(3).toLowerCase()}\` — ${v.label}`),
      "5. Trang Web đọc số liệu mới nhất bằng `GET /rest/v1/iot_telemetry?select=*&order=created_at.desc&limit=20` với header `apikey`.",
    );
  } else {
    out.push(
      "### Hướng dẫn Nạp Code & Kiểm tra Tại chỗ (Chế độ Offline)",
      `1. ${install}`,
      "2. Mở file `.ino` bằng **Arduino IDE 2.x**, chọn đúng Board và cổng COM.",
      "3. Bấm **Verify (✓)** để biên dịch, sau đó bấm **Upload (→)**.",
      "4. Mở **Serial Monitor** ở tốc độ `115200 baud` để xem trạng thái chức năng và số liệu cảm biến mỗi 2 giây.",
    );
  }
  out.push("", "### Kiểm tra từng chức năng");
  if (relay) out.push("- **Rơ-le:** thử khi CHƯA nối Bơm/Quạt. Rơ-le phải nhả lúc nghỉ; nếu đóng ngay thì đổi `RELAY_MUC_BAT` thành `LOW` rồi nạp lại.");
  if (manual.length) out.push(`- **Bật tay:** gõ ${manual.filter((f) => f.n <= 9).map((f) => `\`${f.n}\` (${f.title_vi})`).join(", ")} trong Serial Monitor để bật, gõ lại để tắt.`);
  if (events) out.push("- **Thẻ RFID:** quẹt thẻ, chép UID hiện trên Serial Monitor vào `uidHopLe_...`. Khi chưa điền, không thẻ nào mở được cửa.");
  out.push(...plan.filter((f) => f.condition_vi).map((f) => `- **${f.n}. ${f.title_vi}:** ${f.condition_vi}`), "- Ngưỡng cảm biến là giá trị khởi đầu, hãy chỉnh lại theo số đo thực tế trên Serial Monitor.");
  if (unsupported.size) out.push("", `> ⚠️ Chưa có code mẫu cho: ${[...unsupported].map((x) => `\`${x}\``).join(", ")}. Phần này bạn cần tự viết thêm.`);
  return out.join("\n");
}
