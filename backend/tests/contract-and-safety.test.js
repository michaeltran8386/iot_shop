// @ts-nocheck
// Regression & contract tests covering Firmware Contract Gate (A1-A4), Electrical Safety (B1-B4), Chat AI Alignment (C1-C3), and Seed/Uniqueness (D1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeComponentsCatalog } from "../src/component-overrides.js";
import { buildFirmware } from "../src/firmware-template.js";
import { BOARD_RAIL_SAFE_MA, RELAY_ACTIVE_MACRO, runHardwareRuleEngine } from "../src/hardware-engine.js";
import { generateFirmwareWithOutputGate, runGuidedChatTurn } from "../src/iot-ai.js";
import { extractCodeVirtualPins, extractGuideVirtualPins, stripCode, validateFirmwareOutputGate } from "../src/output-gate.js";
import { insertUniqueSnapshot } from "../src/db.js";
import { buildSeedProject1Snapshot, ROWS } from "../src/seed-data.js";
import { server } from "./helper.js";
import { simulate } from "./sketch-sim.js";

await server();
const mergedCatalogList = mergeComponentsCatalog(ROWS.iot_components);
const catalog = new Map(mergedCatalogList.map((c) => [c.component_code, c]));
const activeNonMcu = mergedCatalogList.filter((c) => c.status === "ACTIVE" && c.category !== "MCU");
const fn = (title_vi, inputs, condition_vi, outputs, over = {}) => ({
  func_id: title_vi,
  title_vi,
  enabled: true,
  input_component_codes: inputs,
  condition_vi,
  output_component_codes: outputs,
  remote_sync: "",
  ...over,
});

function buildCase(functions, { mcu = "MCU_ESP32_DEVKIT_V1", mode = "BLYNK" } = {}) {
  const mcuRow = catalog.get(mcu);
  const spec = { mcu_component_code: mcu, connectivity_mode: mode, functions, required_components_tally: [] };
  const hw = runHardwareRuleEngine({ mcu: mcuRow, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
  assert.equal(hw.ok, true, hw.message_vi);
  const fw = buildFirmware({ mcu: mcuRow, spec: hw.lockedSpec, pinConstants: hw.pinConstants });
  return { mcuRow, hw, fw };
}

test("REQ-14, FR-14, BR-06: Firmware Contract Gate (A1a-f) rejects bad LLM snippets individually", () => {
  // @spec REQ-14, FR-14, BR-06
  // Baseline valid Blynk + Relay + RFID sketch
  const base = buildCase(
    [
      fn("Bật quạt khi nóng", ["SEN_DHT11"], "Nhiệt độ > 30°C", ["ACT_FAN_DC_5V"]),
      fn("Mở cửa thẻ từ", ["COM_RFID_RC522"], "Quẹt đúng thẻ hợp lệ", ["ACT_SERVO_SG90"]),
    ],
    { mcu: "MCU_ESP32_DEVKIT_V1", mode: "BLYNK" },
  );
  const contract = {
    spec: base.hw.lockedSpec,
    mcu: base.mcuRow,
    mode: "BLYNK",
    virtualPins: base.fw.virtual_pins,
    guideMd: base.fw.remote_setup_guide_md,
  };
  assert.deepEqual(validateFirmwareOutputGate(base.fw.firmware_ino_code, base.hw.pinConstants, contract), { ok: true, errors: [] });

  // A1a: missing Virtual Pin (omit last BLYNK_WRITE handler) & extra unknown Virtual Pin (V99) & guide mismatch
  const lastV = base.fw.virtual_pins.at(-1);
  const missingVCode = base.fw.firmware_ino_code.replace(new RegExp(`BLYNK_WRITE\\(${lastV.macro}\\)\\s*\\{[^}]*\\}`, "g"), "");
  const rA1a = validateFirmwareOutputGate(missingVCode, base.hw.pinConstants, contract);
  assert.equal(rA1a.ok, false);
  assert.ok(rA1a.errors.some((e) => e.includes(lastV.pin)), `Expected missing ${lastV.pin}, got ${rA1a.errors}`);
  const extraVCode = base.fw.firmware_ino_code.replace("void dongBo() {", "void dongBo() {\n  Blynk.virtualWrite(V99, 1);");
  assert.equal(validateFirmwareOutputGate(extraVCode, base.hw.pinConstants, contract).ok, false);
  const mismatchedGuide = `${base.fw.remote_setup_guide_md}\n- **V88** (Switch): Nút không có trong code`;
  assert.equal(validateFirmwareOutputGate(base.fw.firmware_ino_code, base.hw.pinConstants, { ...contract, guideMd: mismatchedGuide }).ok, false);

  // A1b (Blynk): using deprecated BLYNK_DEVICE_NAME or placing BLYNK_TEMPLATE_ID after #include
  const badDeviceName = base.fw.firmware_ino_code.replace("#define BLYNK_TEMPLATE_NAME", "#define BLYNK_DEVICE_NAME");
  assert.equal(validateFirmwareOutputGate(badDeviceName, base.hw.pinConstants, contract).ok, false);
  const lateTemplate = base.fw.firmware_ino_code.replace('#define BLYNK_TEMPLATE_ID "TMPLxxxxxx"', "").concat('\n#define BLYNK_TEMPLATE_ID "TMPLxxxxxx"\n');
  assert.equal(validateFirmwareOutputGate(lateTemplate, base.hw.pinConstants, contract).ok, false);

  // A1b (Supabase): missing HTTP POST or URL
  const supa = buildCase([fn("Theo dõi nhiệt độ", ["SEN_DHT11"], "Định kỳ", ["DSP_LCD_1602_I2C"])], { mcu: "MCU_ESP32_DEVKIT_V1", mode: "SUPABASE_WEB" });
  const supaContract = { spec: supa.hw.lockedSpec, mcu: supa.mcuRow, mode: "SUPABASE_WEB", virtualPins: supa.fw.virtual_pins };
  assert.equal(validateFirmwareOutputGate(supa.fw.firmware_ino_code, supa.hw.pinConstants, supaContract).ok, true);
  const noPostSupa = supa.fw.firmware_ino_code.replace("http.POST(json)", "http.GET()");
  assert.equal(validateFirmwareOutputGate(noPostSupa, supa.hw.pinConstants, supaContract).ok, false);

  // A1b (Offline): forbids WiFi / Blynk
  const off = buildCase([fn("Cảnh báo lửa", ["SEN_FLAME"], "Thấy lửa", ["ACT_BUZZER_ACTIVE"])], { mcu: "MCU_ARDUINO_UNO_R3", mode: "OFFLINE" });
  const offContract = { spec: off.hw.lockedSpec, mcu: off.mcuRow, mode: "OFFLINE", virtualPins: off.fw.virtual_pins };
  const badOfflineWifi = `#include <WiFi.h>\n${off.fw.firmware_ino_code.replace("void setup() {", "void setup() {\n  WiFi.begin(\"a\", \"b\");")}`;
  assert.equal(validateFirmwareOutputGate(badOfflineWifi, off.hw.pinConstants, offContract).ok, false);

  // A1c: Blynk.begin() blocking OR delay(2000) in loop()
  const badBlynkBegin = base.fw.firmware_ino_code.replace("Blynk.config(BLYNK_AUTH_TOKEN);", 'Blynk.begin(BLYNK_AUTH_TOKEN, "a", "b");');
  assert.equal(validateFirmwareOutputGate(badBlynkBegin, base.hw.pinConstants, contract).ok, false);
  const badDelayLoop = base.fw.firmware_ino_code.replace("delay(10);", "delay(2000);");
  assert.equal(validateFirmwareOutputGate(badDelayLoop, base.hw.pinConstants, contract).ok, false);

  // A1d: Relay without #define RELAY_MUC_BAT OR direct HIGH write OR setup() missing release
  const noRelayDefine = base.fw.firmware_ino_code.replace(`#define ${RELAY_ACTIVE_MACRO} HIGH`, "");
  assert.equal(validateFirmwareOutputGate(noRelayDefine, base.hw.pinConstants, contract).ok, false);
  const directRelayHigh = base.fw.firmware_ino_code.replace(/RELAY_MUC_BAT/g, "HIGH").replace(/#define HIGH HIGH/, `#define ${RELAY_ACTIVE_MACRO} HIGH`);
  assert.equal(validateFirmwareOutputGate(directRelayHigh, base.hw.pinConstants, contract).ok, false);
  const noSetupRelease = base.fw.firmware_ino_code.replace(/digitalWrite\((PIN_ACT_RELAY_1CH_IN),\s*RELAY_MUC_TAT\);/g, "digitalWrite($1, RELAY_MUC_BAT);");
  assert.equal(validateFirmwareOutputGate(noSetupRelease, base.hw.pinConstants, contract).ok, false);

  // A1e: Locked pin defined but unused outside #define
  const offLed = buildCase([fn("Bật đèn PIR", ["SEN_PIR_HCSR501"], "Có người", ["ACT_LED_MODULE"])], { mcu: "MCU_ARDUINO_UNO_R3", mode: "OFFLINE" });
  const unusedPinCode = offLed.fw.firmware_ino_code.replaceAll("PIN_ACT_LED_MODULE_IN", "99").replace("#define 99", "#define PIN_ACT_LED_MODULE_IN");
  assert.equal(
    validateFirmwareOutputGate(unusedPinCode, offLed.hw.pinConstants, { spec: offLed.hw.lockedSpec, mcu: offLed.mcuRow, mode: "OFFLINE", virtualPins: [] }).ok,
    false,
  );

  // A1f: RFID unlocks without UID allowlist array / comparison
  const badRfidCode = base.fw.firmware_ino_code
    .replace(/byte uidHopLe_[^\n]+\n/, "")
    .replace(/memcmp\([^)]+\)\s*==\s*0/, "true");
  const rA1f = validateFirmwareOutputGate(badRfidCode, base.hw.pinConstants, contract);
  assert.equal(rA1f.ok, false);
  assert.ok(rA1f.errors.some((e) => /RFID/i.test(e)));
});

test("REQ-14, BR-06: generateFirmwareWithOutputGate falls back cleanly to deterministic buildFirmware() after <= 2 failed repairs (A2)", async () => {
  // @spec REQ-14, BR-06
  const base = buildCase([fn("Thu sào khi mưa", ["SEN_RAIN"], "Có mưa", ["ACT_SERVO_SG90"])], { mcu: "MCU_ESP8266_NODEMCU", mode: "BLYNK" });
  const prevEnv = { key: process.env.AI_API_KEY, model: process.env.AI_MODEL, provider: process.env.LLM_PROVIDER };
  const prevFetch = globalThis.fetch;
  let fetchCalls = 0;

  process.env.AI_API_KEY = "test-fake-key";
  process.env.AI_MODEL = "test-fake-model";
  process.env.LLM_PROVIDER = "openai";
  globalThis.fetch = async () => {
    fetchCalls++;
    // Bad LLM code violating Blynk.begin + missing V-pins every single time
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                firmware_ino_code: "void setup() { Blynk.begin(\"t\", \"w\", \"p\"); } void loop() { delay(2000); }",
                remote_setup_guide_md: "Hướng dẫn mẫu thiếu V-pin",
              }),
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 10 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  try {
    const out = await generateFirmwareWithOutputGate({
      user: { id: 1, role: "Sinh viên" },
      project: { id: 1 },
      mcu: base.mcuRow,
      spec: base.hw.lockedSpec,
      pinConstants: base.hw.pinConstants,
      components: ROWS.iot_components,
    });
    assert.equal(fetchCalls, 3); // 1 initial attempt + max 2 repair attempts
    assert.equal(out.ok, true);
    assert.equal(out.gate_status, "FALLBACK");
    assert.equal(out.firmware_ino_code, base.fw.firmware_ino_code);
    assert.equal(out.remote_setup_guide_md, base.fw.remote_setup_guide_md);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevEnv.key === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = prevEnv.key;
    if (prevEnv.model === undefined) delete process.env.AI_MODEL;
    else process.env.AI_MODEL = prevEnv.model;
    if (prevEnv.provider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = prevEnv.provider;
  }
});

test("REQ-10, REQ-11, REQ-14, REQ-15: all 67 stress combinations pass Firmware Contract Gate & cross-checks in mock mode", () => {
  // @spec REQ-10, REQ-11, REQ-14, REQ-15
  const S = (cat) => ROWS.iot_components.filter((x) => x.category === cat).map((x) => x.component_code);
  const sensors = [...S("SENSOR"), ...S("COMMUNICATION")];
  const acts = [...S("ACTUATOR"), ...S("DISPLAY")];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  const pick = (a, n) => [...a].sort(() => rnd() - 0.5).slice(0, n);
  const fixed = [
    ["MCU_ESP32_DEVKIT_V1", "BLYNK", [["SEN_RAIN"], ["ACT_SERVO_SG90", "DSP_LCD_1602_I2C"]]],
    ["MCU_ESP32_DEVKIT_V1", "BLYNK", [["SEN_MQ2", "SEN_FLAME"], ["ACT_BUZZER_ACTIVE", "ACT_FAN_DC_5V"]], [["COM_RFID_RC522"], ["ACT_SERVO_SG90"]], [["SEN_DHT11"], ["DSP_LCD_1602_I2C"]]],
    ["MCU_ESP32_DEVKIT_V1", "SUPABASE_WEB", [["SEN_SOIL_MOISTURE"], ["ACT_PUMP_MINI_5V"]], [["SEN_DHT22"], ["DSP_LCD_1602_I2C"]]],
    ["MCU_ARDUINO_UNO_R3", "OFFLINE", [["SEN_HCSR04"], ["ACT_SERVO_SG90", "DSP_LCD_1602_I2C"]], [["SEN_IR_OBSTACLE"], ["ACT_LED_MODULE"]]],
    ["MCU_ARDUINO_UNO_R3", "OFFLINE", [["SEN_FINGERPRINT_AS608", "SEN_KEYPAD_4X4"], ["ACT_SERVO_SG90", "ACT_BUZZER_ACTIVE"]]],
    ["MCU_ESP8266_NODEMCU", "BLYNK", [["SEN_PIR_HCSR501", "SEN_LDR_LIGHT"], ["ACT_LED_MODULE"]], [["SEN_DHT11"], ["DSP_LCD_1602_I2C"]]],
    ["MCU_ESP8266_NODEMCU", "BLYNK", [["SEN_KEYPAD_4X4", "COM_RFID_RC522"], ["ACT_SERVO_SG90", "DSP_LCD_1602_I2C"]]],
  ];
  const cases = fixed.map(([mcu, mode, ...fns]) => ({ mcu, mode, fns }));
  for (let i = 0; i < 60; i++) {
    const mcu = pick(S("MCU"), 1)[0];
    const mode = mcu === "MCU_ARDUINO_UNO_R3" ? "OFFLINE" : pick(["OFFLINE", "BLYNK", "SUPABASE_WEB"], 1)[0];
    const n = 1 + Math.floor(rnd() * 3);
    cases.push({ mcu, mode, fns: Array.from({ length: n }, () => [pick(sensors, 1 + Math.floor(rnd() * 2)), pick(acts, 1 + Math.floor(rnd() * 2))]) });
  }

  let validated = 0;
  for (const [ci, c] of cases.entries()) {
    const functions = c.fns.map(([i, o], k) => ({
      func_id: `F${k}`,
      title_vi: `Chức năng ${k}`,
      enabled: true,
      input_component_codes: i,
      condition_vi: "Khi vượt ngưỡng 30",
      output_component_codes: o,
      remote_sync: c.mode,
    }));
    const codes = [...new Set(c.fns.flat(2))];
    const spec = { mcu_component_code: c.mcu, connectivity_mode: c.mode, functions, required_components_tally: codes.map((x) => ({ component_code: x, qty_required: 1 })) };
    const mcu = catalog.get(c.mcu);
    const hw = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
    if (!hw.ok) continue;

    const fw = buildFirmware({ mcu, spec: hw.lockedSpec, pinConstants: hw.pinConstants });
    const gate = validateFirmwareOutputGate(fw.firmware_ino_code, hw.pinConstants, {
      spec: hw.lockedSpec,
      mcu,
      mode: c.mode,
      virtualPins: fw.virtual_pins,
      guideMd: fw.remote_setup_guide_md,
    });
    assert.equal(gate.ok, true, `Case ${ci} (${c.mcu}/${c.mode}) failed gate: ${gate.errors.join("; ")}`);

    // Check bidirectional V-pin parity & stripped code sanity
    if (c.mode === "BLYNK") {
      const codeV = extractCodeVirtualPins(fw.firmware_ino_code);
      const guideV = extractGuideVirtualPins(fw.remote_setup_guide_md);
      assert.deepEqual([...codeV].sort(), [...guideV].sort(), `Case ${ci} guide/code V-pins diverged`);
    }
    assert.ok(stripCode(fw.firmware_ino_code).length > 20);
    validated++;
  }
  assert.ok(validated >= 45, `Expected many valid combinations, got ${validated}`);
});

test("REQ-14: SEN_LDR_LIGHT 'trời tối bật đèn' activates output when DO == HIGH (A4)", () => {
  // @spec REQ-14
  const ldrSchema = JSON.parse(catalog.get("SEN_LDR_LIGHT").pin_schema_json);
  assert.equal(ldrSchema.active_level, "LOW");
  assert.equal(ldrSchema.dark_level, "HIGH");
  const { fw } = buildCase([fn("Trời tối bật đèn", ["SEN_LDR_LIGHT"], "Khi trời tối thì bật đèn", ["ACT_LED_MODULE"])], {
    mcu: "MCU_ESP32_DEVKIT_V1",
    mode: "OFFLINE",
  });
  const sim = simulate(fw.firmware_ino_code);
  const ldrPin = sim.pins.PIN_SEN_LDR_LIGHT_DO;
  const ledPin = sim.pins.PIN_ACT_LED_MODULE_IN;

  sim.world.inputs[ldrPin] = sim.world.HIGH ?? 1; // Dark (DO == HIGH)
  sim.run();
  assert.equal(sim.world.outputs[ledPin], 1, "LED must turn ON when LDR DO == HIGH (dark)");

  sim.world.inputs[ldrPin] = 0; // Bright (DO == LOW)
  sim.run();
  assert.equal(sim.world.outputs[ledPin], 0, "LED must turn OFF when LDR DO == LOW (bright)");
});

test("REQ-11: Electrical safety (B1 HC-SR04 divider vs PIR, B2 RFID on Uno, B3 1-Servo external 5V, B4 Uno A4/A5 & Relay COM/NO)", () => {
  // @spec REQ-11, BR-05, BR-04
  // B1: SEN_HCSR04 (5V ECHO) on ESP32 (3.3V) emits HIGH warning + wire note_vi; SEN_PIR_HCSR501 (3.3V logic) does NOT
  const hc = buildCase([fn("Đo khoảng cách", ["SEN_HCSR04"], "< 20 cm", ["ACT_BUZZER_ACTIVE"])], { mcu: "MCU_ESP32_DEVKIT_V1", mode: "OFFLINE" });
  assert.ok(hc.hw.wiringView.power_warnings.some((w) => w.severity === "HIGH" && /chia áp/i.test(w.message_vi)));
  const echoWire = hc.hw.wiringView.wires.find((w) => w.from_terminal === "ECHO");
  assert.ok(/chia áp/i.test(echoWire?.note_vi ?? ""));

  const pir = buildCase([fn("Phát hiện người", ["SEN_PIR_HCSR501"], "Có người", ["ACT_LED_MODULE"])], { mcu: "MCU_ESP32_DEVKIT_V1", mode: "OFFLINE" });
  assert.equal(pir.hw.wiringView.power_warnings.some((w) => /chia áp/i.test(w.message_vi)), false);

  // B2: RFID RC522 (3.3V) on Uno (5V) emits logic level-shifter/divider warning
  const rfidUno = buildCase([fn("Mở khóa thẻ", ["COM_RFID_RC522"], "Đúng thẻ", ["ACT_LED_MODULE"])], { mcu: "MCU_ARDUINO_UNO_R3", mode: "OFFLINE" });
  assert.ok(rfidUno.hw.wiringView.power_warnings.some((w) => w.severity === "HIGH" && /chuyển mức|chia áp/i.test(w.message_vi)));

  // B3 Cách A: 1 Servo + LCD on ESP32 requires PWR_EXT_5V_2A, emits HIGH warning, AND routes all 5V power wires to EXT_5V
  const servoLcd = buildCase([fn("Mở cổng", ["SEN_HCSR04"], "< 25 cm", ["ACT_SERVO_SG90", "DSP_LCD_1602_I2C"])], {
    mcu: "MCU_ESP32_DEVKIT_V1",
    mode: "OFFLINE",
  });
  const bomCodes = new Set([...servoLcd.hw.bom.reused_items, ...servoLcd.hw.bom.to_buy_items].map((x) => x.component_code));
  assert.ok(bomCodes.has("PWR_EXT_5V_2A"), "Cách A must include PWR_EXT_5V_2A whenever Servo >= 1");
  assert.ok(servoLcd.hw.wiringView.power_warnings.some((w) => w.severity === "HIGH" && /Nguồn phụ 5V/i.test(w.title_vi)));
  assert.equal(
    servoLcd.hw.wiringView.wires.some((w) => w.to_terminal === "5V" && w.wire_role === "POWER_5V"),
    false,
    "All +5V consumers must route to EXT_5V when external 5V is active",
  );
  assert.ok(BOARD_RAIL_SAFE_MA === 300);

  // B4: Arduino Uno pins include A4/A5; ACT_RELAY_1CH includes COM/NO
  const unoPins = JSON.parse(catalog.get("MCU_ARDUINO_UNO_R3").pin_schema_json).pins.map((p) => p.pin_id);
  assert.ok(unoPins.includes("A4") && unoPins.includes("A5"));
  const relayTerms = JSON.parse(catalog.get("ACT_RELAY_1CH").pin_schema_json).module_terminals.map((t) => t.terminal);
  assert.ok(relayTerms.includes("COM") && relayTerms.includes("NO"));
});

test("REQ-06, REQ-07, REQ-08: AI Chat alignment (C1 ext5V/spec truth, C2 pins, C3 Uno WiFi guard, 5 topics, fallback flag)", async () => {
  // @spec REQ-06, REQ-07, REQ-08
  const user = { id: 1, role: "Sinh viên" };

  // C2: Requesting explicit pins returns auto-allocation explanation and never confirms pin lock
  const pinChat = await runGuidedChatTurn({
    user,
    project: { id: 1, project_title: "Nhà thông minh", mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "OFFLINE" },
    message: "Nối cảm biến MQ2 vào chân GPIO 5 và LED chân D3 giúp em",
    activeComponents: activeNonMcu.concat(catalog.get("MCU_ESP32_DEVKIT_V1")),
    ownedItems: [],
    currentSpec: { mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "OFFLINE", functions: [], required_components_tally: [] },
  });
  assert.ok(pinChat.assistant_reply_vi.includes("Chân cắm do hệ thống tự phân bổ để tránh xung đột; xem sơ đồ sau khi chốt."));
  assert.equal(/đã ghi nhận chân/i.test(pinChat.assistant_reply_vi), false);
  assert.ok(pinChat.assistant_reply_vi.includes("Phương án hiện tại gồm:"));
  assert.equal(pinChat.used_fallback, true);

  // C3: Uno offline project asking for Blynk stays OFFLINE and suggests ESP32/ESP8266
  const unoChat = await runGuidedChatTurn({
    user,
    project: { id: 2, project_title: "Bãi đỗ xe", mcu_component_code: "MCU_ARDUINO_UNO_R3", connectivity_mode: "OFFLINE" },
    message: "Làm barie bãi đỗ xe dùng siêu âm HC-SR04 và servo, điều khiển qua Blynk",
    activeComponents: activeNonMcu.concat(catalog.get("MCU_ARDUINO_UNO_R3")),
    ownedItems: [],
    currentSpec: { mcu_component_code: "MCU_ARDUINO_UNO_R3", connectivity_mode: "OFFLINE", functions: [], required_components_tally: [] },
  });
  assert.equal(unoChat.updated_spec_card.connectivity_mode, "OFFLINE");
  assert.ok(/ESP32|ESP8266/i.test(unoChat.assistant_reply_vi));
  // Parking barrier with ultrasonic MUST NOT get trash-bin title "mở nắp"
  const titles = unoChat.updated_spec_card.functions.map((f) => f.title_vi);
  assert.ok(titles.some((t) => /barie bãi đỗ xe/i.test(t)), `Expected parking barrier title, got: ${titles}`);
  assert.equal(titles.some((t) => /mở nắp/i.test(t)), false, `Must not use trash-bin title for parking barrier: ${titles}`);

  // C3: 5 sample topics produce appropriate deterministic functions & no "bên phải" wording
  const samplePrompts = [
    ["Nhà thông minh chống cháy MQ-2, có người bật đèn PIR, đo DHT11 bật quạt", /báo cháy|khói/i],
    ["Sào phơi đồ thông minh gặp trời mưa kéo vào bằng servo", /sào phơi/i],
    ["Bãi đỗ xe đếm chỗ trống bằng cảm biến hồng ngoại và LCD", /bãi đỗ/i],
    ["Vườn tưới cây theo độ ẩm đất tự bật máy bơm", /tưới cây/i],
    ["Thùng rác thông minh dùng siêu âm HC-SR04 tự mở nắp", /mở nắp/i],
  ];
  for (const [msg, re] of samplePrompts) {
    const res = await runGuidedChatTurn({
      user,
      project: { id: 3, project_title: "Test", mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "OFFLINE" },
      message: msg,
      activeComponents: activeNonMcu.concat(catalog.get("MCU_ESP32_DEVKIT_V1")),
      ownedItems: [],
      currentSpec: { mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "OFFLINE", functions: [], required_components_tally: [] },
    });
    assert.ok(res.updated_spec_card.functions.some((f) => re.test(f.title_vi)), `Prompt "${msg}" missed ${re}`);
    assert.equal(/bên phải/i.test(res.assistant_reply_vi), false, `Found wrong 'bên phải' text in reply: ${res.assistant_reply_vi}`);
  }
});

test("REQ-16, BR-11: Seed Project #1 snapshot is generated cleanly and duplicate (project_id, version_number) is rejected (D1)", async () => {
  // @spec REQ-16, BR-11
  const seeded = buildSeedProject1Snapshot();
  assert.ok(seeded.wiring_view_json.pin_constants.length >= 8);
  assert.ok(seeded.wiring_view_json.wires.length >= 20);
  const gate = validateFirmwareOutputGate(seeded.firmware_ino_code, seeded.wiring_view_json.pin_constants, {
    spec: seeded.locked_spec_json,
    mcu: catalog.get("MCU_ESP32_DEVKIT_V1"),
    mode: "BLYNK",
    virtualPins: seeded.virtual_pins,
    guideMd: seeded.remote_setup_guide_md,
  });
  assert.deepEqual(gate, { ok: true, errors: [] });

  // Attempt inserting duplicate (project_id = 1, version_number = 1) must reject with 409
  await assert.rejects(
    () =>
      insertUniqueSnapshot({
        project_id: 1,
        version_number: 1,
        locked_spec_json: "{}",
        bom_json: "{}",
        total_additional_cost_vnd: 0,
        wiring_view_json: "{}",
        firmware_ino_code: "void setup(){} void loop(){}",
        remote_setup_guide_md: "guide",
      }),
    (err) => err.status === 409,
  );
});
