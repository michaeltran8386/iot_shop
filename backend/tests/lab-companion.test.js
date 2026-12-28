import assert from "node:assert/strict";
import { test } from "node:test";
import { runHardwareRuleEngine } from "../src/hardware-engine.js";
import {
  buildArduinoSetupKit,
  buildDefenseQa,
  buildDiagnosticSketch,
  buildTroubleshootingGuide,
  buildWokwiProject,
} from "../src/lab-companion.js";
import { ROWS } from "../src/seed-data.js";

const catalog = new Map(/** @type {any[]} */ (ROWS.iot_components).map((c) => [c.component_code, c]));

const makeFn = (title_vi, inputs, condition_vi, outputs) => ({
  func_id: title_vi,
  title_vi,
  enabled: true,
  input_component_codes: inputs,
  condition_vi,
  output_component_codes: outputs,
  remote_sync: "",
});

test("buildArduinoSetupKit: ESP32 + Blynk + DHT11 + Servo + RFID + LCD deduplicates libraries and sets ESP32Servo", () => {
  const mcu = catalog.get("MCU_ESP32_DEVKIT_V1");
  const spec = {
    mcu_component_code: "MCU_ESP32_DEVKIT_V1",
    connectivity_mode: "BLYNK",
    functions: [
      makeFn("Giám sát nhiệt độ độ ẩm", ["SEN_DHT11"], "Nhiệt độ > 30°C", ["DSP_LCD_1602_I2C"]),
      makeFn("Mở cửa RFID", ["COM_RFID_RC522"], "Quẹt thẻ hợp lệ", ["ACT_SERVO_SG90"]),
    ],
    required_components_tally: [],
  };
  const hw = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
  assert.equal(hw.ok, true, hw.message_vi);

  const kit = buildArduinoSetupKit({ mcu, lockedSpec: hw.lockedSpec, componentsMap: catalog });
  assert.equal(kit.board_manager_url, "https://espressif.github.io/arduino-esp32/package_esp32_index.json");
  assert.match(kit.board_menu_vi, /DOIT ESP32 DEVKIT V1/);
  assert.match(kit.upload_speed_note_vi, /BOOT/);

  const libNames = kit.libraries.map((l) => l.name);
  assert.ok(libNames.includes("Blynk"));
  assert.ok(libNames.includes("DHT sensor library"));
  assert.ok(libNames.includes("Adafruit Unified Sensor"));
  assert.ok(libNames.includes("LiquidCrystal I2C"));
  assert.ok(libNames.includes("MFRC522"));
  assert.ok(libNames.includes("ESP32Servo"));
  assert.ok(!libNames.includes("Servo"), "ESP32 must use ESP32Servo rather than Servo");
  assert.equal(new Set(libNames.map((n) => n.toLowerCase())).size, libNames.length, "libraries are deduplicated");
  assert.ok(kit.cli_one_liner.includes('arduino-cli lib install "Blynk"'));
  assert.ok(kit.cli_one_liner.includes('arduino-cli lib install "ESP32Servo"'));
});

test("buildArduinoSetupKit: ESP8266 and Uno R3 handle Servo, empty library JSON fallback, and empty cli_one_liner", () => {
  const esp8266 = catalog.get("MCU_ESP8266_NODEMCU");
  const customCatalog = new Map(catalog);
  customCatalog.set("SEN_DHT22", { ...catalog.get("SEN_DHT22"), arduino_libraries_json: "[]" });

  const esp8266Kit = buildArduinoSetupKit({
    mcu: esp8266,
    lockedSpec: {
      mcu_component_code: "MCU_ESP8266_NODEMCU",
      connectivity_mode: "OFFLINE",
      functions: [makeFn("Đo nhiệt độ & kéo rèm", ["SEN_DHT22"], "Nhiệt độ > 30", ["ACT_SERVO_SG90"])],
      required_components_tally: [
        { component_code: "SEN_DHT22", qty_required: 1 },
        { component_code: "ACT_SERVO_SG90", qty_required: 1 },
      ],
    },
    componentsMap: customCatalog,
  });
  assert.equal(esp8266Kit.board_manager_url, "http://arduino.esp8266.com/stable/package_esp8266com_index.json");
  assert.match(esp8266Kit.board_menu_vi, /NodeMCU 1\.0/);
  assert.match(esp8266Kit.upload_speed_note_vi, /CH340/);
  assert.ok(esp8266Kit.libraries.some((l) => l.name === "DHT sensor library"));
  assert.ok(esp8266Kit.libraries.some((l) => l.name === "Adafruit Unified Sensor"));
  assert.ok(esp8266Kit.libraries.some((l) => l.name === "Servo"));

  const uno = catalog.get("MCU_ARDUINO_UNO_R3");
  const unoKit = buildArduinoSetupKit({
    mcu: uno,
    lockedSpec: {
      mcu_component_code: "MCU_ARDUINO_UNO_R3",
      connectivity_mode: "OFFLINE",
      functions: [makeFn("Bật còi khi có chuyển động", ["SEN_PIR_HCSR501"], "Có người", ["ACT_BUZZER_ACTIVE"])],
      required_components_tally: [
        { component_code: "MCU_ARDUINO_UNO_R3", qty_required: 1 },
        { component_code: "SEN_PIR_HCSR501", qty_required: 1 },
        { component_code: "ACT_BUZZER_ACTIVE", qty_required: 1 },
      ],
    },
    componentsMap: catalog,
  });
  assert.equal(unoKit.board_manager_url, null);
  assert.match(unoKit.board_menu_vi, /Arduino Uno/);
  assert.match(unoKit.upload_speed_note_vi, /RX.*TX/);
  assert.deepEqual(unoKit.libraries, []);
  assert.equal(unoKit.cli_one_liner, "");
});

test("buildDiagnosticSketch: emits standalone offline .ino with all pin macros, I2C scanner, pulse test, and 1s loop", () => {
  const mcu = catalog.get("MCU_ESP32_DEVKIT_V1");
  const spec = {
    mcu_component_code: "MCU_ESP32_DEVKIT_V1",
    connectivity_mode: "BLYNK",
    functions: [
      makeFn("Báo khói và hiển thị LCD", ["SEN_MQ2", "SEN_RAIN"], "Khói > 50% hoặc có mưa", ["ACT_BUZZER_ACTIVE", "DSP_LCD_1602_I2C"]),
    ],
    required_components_tally: [],
  };
  const hw = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
  assert.equal(hw.ok, true, hw.message_vi);

  const sketch = buildDiagnosticSketch({ mcu, wiringView: hw.wiringView });
  assert.ok(!/WiFi|Blynk/i.test(sketch), "diagnostic sketch must NEVER use WiFi or Blynk");
  assert.match(sketch, /115200/);
  assert.match(sketch, /#include <Wire\.h>/);
  assert.match(sketch, /0x01/);
  assert.match(sketch, /0x7E/);
  assert.match(sketch, /Serial\.begin\(115200\);/);
  assert.match(sketch, /delay\(150\);/);
  assert.match(sketch, /millis\(\) - lastPrintMs >= 1000/);
  assert.match(sketch, /analogRead\(/);
  assert.match(sketch, /digitalRead\(/);

  for (const pc of hw.wiringView.pin_constants) {
    assert.ok(sketch.includes(`#define ${pc.macro_name} ${pc.pin_number_in_code}`), `missing macro ${pc.macro_name}`);
  }
});

test("buildDiagnosticSketch: omits Wire.h when no I2C pins are present on Uno R3", () => {
  const mcu = catalog.get("MCU_ARDUINO_UNO_R3");
  const spec = {
    mcu_component_code: "MCU_ARDUINO_UNO_R3",
    connectivity_mode: "OFFLINE",
    functions: [makeFn("Bật đèn khi trời tối", ["SEN_LDR_LIGHT"], "Trời tối", ["ACT_LED_MODULE"])],
    required_components_tally: [],
  };
  const hw = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
  assert.equal(hw.ok, true, hw.message_vi);

  const sketch = buildDiagnosticSketch({ mcu, wiringView: hw.wiringView });
  assert.ok(!sketch.includes("#include <Wire.h>"), "no Wire.h without I2C devices");
  assert.match(sketch, /pinMode\(PIN_.*?, INPUT\);/);
  assert.match(sketch, /pinMode\(PIN_.*?, OUTPUT\);/);
});

test("buildDefenseQa: produces >= 5 tailored Q&A items across ESP32/ESP8266/Uno R3 and external 5V", () => {
  const esp32 = catalog.get("MCU_ESP32_DEVKIT_V1");
  const hw32 = runHardwareRuleEngine({
    mcu: esp32,
    componentsMap: catalog,
    specCard: {
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "BLYNK",
      functions: [makeFn("Tưới cây tự động", ["SEN_RAIN"], "Khô ráo", ["ACT_RELAY_1CH", "ACT_PUMP_MINI_5V"])],
      required_components_tally: [],
    },
    ownedMap: new Map(),
  });
  assert.equal(hw32.ok, true);
  const qa32 = buildDefenseQa({ mcu: esp32, lockedSpec: hw32.lockedSpec, wiringView: hw32.wiringView, bom: hw32.bom });
  assert.ok(qa32.length >= 5);
  for (const item of qa32) {
    assert.ok(item.id && item.category_vi && item.question_vi && item.answer_vi);
  }
  assert.ok(qa32.some((x) => /ADC1/.test(x.answer_vi)));
  assert.ok(qa32.some((x) => /GND/.test(x.answer_vi) && /5V/.test(x.answer_vi)));
  assert.ok(qa32.some((x) => /DO = LOW/.test(x.answer_vi)));
  assert.ok(qa32.some((x) => /millis\(\)/.test(x.answer_vi)));
  assert.ok(qa32.some((x) => /BLYNK/.test(x.answer_vi)));

  const esp8266 = catalog.get("MCU_ESP8266_NODEMCU");
  const hw8266 = runHardwareRuleEngine({
    mcu: esp8266,
    componentsMap: catalog,
    specCard: {
      mcu_component_code: "MCU_ESP8266_NODEMCU",
      connectivity_mode: "SUPABASE_WEB",
      functions: [makeFn("Đo nhiệt độ", ["SEN_DHT11"], "Nhiệt độ > 30", ["ACT_LED_MODULE"])],
      required_components_tally: [],
    },
    ownedMap: new Map(),
  });
  assert.equal(hw8266.ok, true);
  const qa8266 = buildDefenseQa({ mcu: esp8266, lockedSpec: hw8266.lockedSpec, wiringView: hw8266.wiringView, bom: hw8266.bom });
  assert.ok(qa8266.length >= 5);
  assert.ok(qa8266.some((x) => /D3\/GPIO0|D3/.test(x.answer_vi)));
  assert.ok(qa8266.some((x) => /SUPABASE_WEB/.test(x.answer_vi)));
});

test("buildTroubleshootingGuide: filters issues accurately to MCU, connectivity mode, and hardware", () => {
  const uno = catalog.get("MCU_ARDUINO_UNO_R3");
  const hwUno = runHardwareRuleEngine({
    mcu: uno,
    componentsMap: catalog,
    specCard: {
      mcu_component_code: "MCU_ARDUINO_UNO_R3",
      connectivity_mode: "OFFLINE",
      functions: [makeFn("Bật đèn theo PIR", ["SEN_PIR_HCSR501"], "Có chuyển động", ["ACT_LED_MODULE"])],
      required_components_tally: [],
    },
    ownedMap: new Map(),
  });
  assert.equal(hwUno.ok, true);
  const tsUno = buildTroubleshootingGuide({ mcu: uno, lockedSpec: hwUno.lockedSpec, wiringView: hwUno.wiringView });
  assert.ok(tsUno.some((x) => x.id === "TS-UPLOAD-UNO"));
  assert.ok(!tsUno.some((x) => x.id === "TS-WIFI-24GHZ"), "OFFLINE Uno must not show WiFi troubleshooting");
  assert.ok(!tsUno.some((x) => x.id === "TS-LCD-I2C"));
  assert.ok(!tsUno.some((x) => x.id === "TS-ACTUATOR-BROWNOUT"));
  assert.ok(!tsUno.some((x) => x.id === "TS-SENSOR-THRESHOLD"));

  const esp32 = catalog.get("MCU_ESP32_DEVKIT_V1");
  const hwEsp32 = runHardwareRuleEngine({
    mcu: esp32,
    componentsMap: catalog,
    specCard: {
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "BLYNK",
      functions: [makeFn("Cảnh báo mưa & đóng cửa", ["SEN_RAIN"], "Có mưa", ["ACT_SERVO_SG90", "DSP_LCD_1602_I2C"])],
      required_components_tally: [],
    },
    ownedMap: new Map(),
  });
  assert.equal(hwEsp32.ok, true);
  const tsEsp32 = buildTroubleshootingGuide({ mcu: esp32, lockedSpec: hwEsp32.lockedSpec, wiringView: hwEsp32.wiringView });
  assert.ok(tsEsp32.some((x) => x.id === "TS-UPLOAD-ESP32"));
  assert.ok(tsEsp32.some((x) => x.id === "TS-WIFI-24GHZ"));
  assert.ok(tsEsp32.some((x) => x.id === "TS-LCD-I2C"));
  assert.ok(tsEsp32.some((x) => x.id === "TS-ACTUATOR-BROWNOUT"));
  assert.ok(tsEsp32.some((x) => x.id === "TS-SENSOR-THRESHOLD"));
});

test("buildWokwiProject: maps ESP32/Uno R3, marks ESP8266 unsupported with reference JSON, and handles unknown KB modules safely", () => {
  const esp32 = catalog.get("MCU_ESP32_DEVKIT_V1");
  const hw32 = runHardwareRuleEngine({
    mcu: esp32,
    componentsMap: catalog,
    specCard: {
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
      functions: [
        makeFn("Giám sát và bật bơm", ["SEN_DHT11", "SEN_HCSR04"], "Nhiệt độ > 30", [
          "ACT_RELAY_1CH",
          "ACT_PUMP_MINI_5V",
          "DSP_LCD_1602_I2C",
        ]),
      ],
      required_components_tally: [],
    },
    ownedMap: new Map(),
  });
  assert.equal(hw32.ok, true);

  // Inject an unknown knowledge-base module node to verify graceful skipping
  const wiringWithUnknown = {
    ...hw32.wiringView,
    module_nodes: [
      ...hw32.wiringView.module_nodes,
      {
        node_id: "MOD_KB_CUSTOM",
        component_code: "SEN_KB_PMS5003",
        instance_label_vi: "Cảm biến bụi mịn PMS5003",
        terminals: ["VCC", "GND", "TX"],
      },
    ],
    wires: [
      ...hw32.wiringView.wires,
      {
        wire_id: "W-99",
        from_node: "MOD_KB_CUSTOM",
        from_terminal: "TX",
        to_node: "NODE_MCU",
        to_terminal: "GPIO16",
        wire_role: "SIGNAL_GPIO",
        color_hex: "#16A34A",
      },
    ],
  };

  const wokwi32 = buildWokwiProject({ mcu: esp32, wiringView: wiringWithUnknown, firmwareInoCode: "void setup(){} void loop(){}" });
  assert.equal(wokwi32.supported, true);
  assert.equal(wokwi32.diagram_json.version, 1);
  assert.equal(wokwi32.diagram_json.editor, "wokwi");
  assert.equal(wokwi32.diagram_json.parts[0].type, "board-esp32-devkit-c-v4");
  assert.ok(wokwi32.diagram_json.parts.some((p) => p.type === "wokwi-dht22"));
  assert.ok(wokwi32.diagram_json.parts.some((p) => p.type === "wokwi-hc-sr04"));
  assert.ok(wokwi32.diagram_json.parts.some((p) => p.type === "wokwi-relay-module"));
  const lcdPart = wokwi32.diagram_json.parts.find((p) => p.type === "wokwi-lcd1602");
  assert.deepEqual(lcdPart?.attrs, { pins: "i2c" });

  // PWR_EXT_5V_2A is excluded from unsupported_modules_vi; pump and custom KB module are recorded
  assert.ok(wokwi32.unsupported_modules_vi.some((s) => /bơm/i.test(s)));
  assert.ok(wokwi32.unsupported_modules_vi.includes("Cảm biến bụi mịn PMS5003"));
  assert.ok(!wokwi32.unsupported_modules_vi.some((s) => /Nguồn phụ/i.test(s)));
  assert.ok(wokwi32.diagram_json.connections.length > 0);
  assert.ok(!wokwi32.diagram_json.connections.some((c) => c[0].startsWith("MOD_KB_CUSTOM:")));

  // Uno R3 supported
  const uno = catalog.get("MCU_ARDUINO_UNO_R3");
  const hwUno = runHardwareRuleEngine({
    mcu: uno,
    componentsMap: catalog,
    specCard: {
      mcu_component_code: "MCU_ARDUINO_UNO_R3",
      connectivity_mode: "OFFLINE",
      functions: [makeFn("Servo quay", ["SEN_PIR_HCSR501"], "Có người", ["ACT_SERVO_SG90", "ACT_LED_MODULE"])],
      required_components_tally: [],
    },
    ownedMap: new Map(),
  });
  assert.equal(hwUno.ok, true);
  const wokwiUno = buildWokwiProject({ mcu: uno, wiringView: hwUno.wiringView, firmwareInoCode: "void setup(){}" });
  assert.equal(wokwiUno.supported, true);
  assert.equal(wokwiUno.diagram_json.parts[0].type, "wokwi-arduino-uno");

  // ESP8266 unsupported natively, still builds reference diagram_json
  const esp8266 = catalog.get("MCU_ESP8266_NODEMCU");
  const hw8266 = runHardwareRuleEngine({
    mcu: esp8266,
    componentsMap: catalog,
    specCard: {
      mcu_component_code: "MCU_ESP8266_NODEMCU",
      connectivity_mode: "OFFLINE",
      functions: [makeFn("Bật còi", ["SEN_MQ2"], "Có khói", ["ACT_BUZZER_ACTIVE"])],
      required_components_tally: [],
    },
    ownedMap: new Map(),
  });
  assert.equal(hw8266.ok, true);
  const wokwi8266 = buildWokwiProject({ mcu: esp8266, wiringView: hw8266.wiringView, firmwareInoCode: "" });
  assert.equal(wokwi8266.supported, false);
  assert.ok(wokwi8266.diagram_json.parts.length >= 2);
  assert.match(wokwi8266.instructions_vi, /chưa hỗ trợ/i);
});
