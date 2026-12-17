// Regression tests for the gaps found when the running web was compared with docs/SRS.md on 2026-12-16.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, call, mssv, server } from "./helper.js";
import { cppLint, simulate } from "./sketch-sim.js";
import { buildFirmware, thresholds } from "../src/firmware-template.js";
import { runHardwareRuleEngine } from "../src/hardware-engine.js";
import { validateFirmwareOutputGate } from "../src/output-gate.js";
import { ROWS } from "../src/seed-data.js";

await server();
const catalog = new Map(/** @type {any[]} */ (ROWS.iot_components).map((c) => [c.component_code, c]));
const fn = (title_vi, inputs, condition_vi, outputs, over = {}) => ({ func_id: title_vi, title_vi, enabled: true, input_component_codes: inputs, condition_vi, output_component_codes: outputs, remote_sync: "", ...over });
/** Spec Card functions → Rule Engine → firmware, the same path as POST /generate */
function build(functions, { mcu = "MCU_ESP32_DEVKIT_V1", mode = "OFFLINE", qty = {} } = {}) {
  const spec = { mcu_component_code: mcu, connectivity_mode: mode, functions, required_components_tally: Object.entries(qty).map(([component_code, qty_required]) => ({ component_code, qty_required })) };
  const hw = runHardwareRuleEngine({ mcu: catalog.get(mcu), componentsMap: catalog, specCard: spec, ownedMap: new Map() });
  assert.equal(hw.ok, true, hw.message_vi);
  const out = buildFirmware({ mcu: catalog.get(mcu), spec: hw.lockedSpec, pinConstants: hw.pinConstants });
  return { hw, ...out, code: out.firmware_ino_code };
}
let n = 0;
async function student() {
  const r = await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV Kiểm Thử", email: `severe-${Date.now()}-${++n}@fpt.edu.vn`, password: "Password123" });
  assert.equal(r.status, 201);
  return r.body.token;
}
const init = async (tok, over = {}) => (await call("POST", "/v1/projects/init", { project_title: "Đồ án kiểm thử", mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "OFFLINE", ...over }, tok)).body.project;

// ---------------------------------------------------------------- browser code
test("REQ-03, REQ-04: the topic picker reads the seeded kit with its quantities and the suggested functions", async () => {
  // @spec REQ-03, REQ-04
  const { schoolKit, suggestedFunctions } = await import("../../frontend/src/lib/topics.js");
  const { items } = (await call("GET", "/v1/catalog/topics", undefined, await as("sinh-vien@demo.local"))).body;
  assert.equal(items.length, 5);
  for (const t of items) {
    assert.ok(t.title_vi, "screens show title_vi");
    assert.ok(schoolKit(t).length > 0);
    assert.ok(schoolKit(t).every((x) => catalog.has(x.code) && x.qty >= 1), `${t.topic_slug}: every suggestion is a real component`);
    assert.ok(suggestedFunctions(t).length > 0);
  }
  const parking = items.find((t) => t.topic_slug === "bai-do-xe-thong-minh");
  assert.equal(schoolKit(parking).find((x) => x.code === "SEN_IR_OBSTACLE").qty, 3);
  assert.deepEqual(schoolKit({ default_school_kit_json: "không phải json" }), []);
});

test("REQ-18, REQ-09: the browser client can PUT and keeps the conflict options of a 422 answer", async (t) => {
  // @spec REQ-18, REQ-09
  const none = { getItem: () => null, setItem() {}, removeItem() {} };
  Object.assign(globalThis, { sessionStorage: none, localStorage: none });
  const { api } = await import("../../frontend/src/lib/api.js");
  const sent = [];
  const answer = { error: "Xung đột", code: "ERR_WIFI_UNSUPPORTED_ON_MCU", resolution_options: [{ action: "SWITCH_MCU" }] };
  t.mock.method(globalThis, "fetch", async (url, o) => {
    sent.push([o.method, url]);
    return new Response(JSON.stringify(o.method === "PUT" ? { ok: true } : answer), { status: o.method === "PUT" ? 200 : 422 });
  });
  await api.put("/v1/admin/quotas", {});
  assert.deepEqual(sent, [["PUT", "/api/v1/admin/quotas"]]);
  await assert.rejects(api.post("/v1/projects/1/generate"), (e) => e.status === 422 && e.data.code === answer.code && e.data.resolution_options.length === 1);
});

test("REQ-09: switching the board after a conflict leaves one board in the BOM", async () => {
  // @spec REQ-09, BR-15
  const tok = await student();
  const p = await init(tok, { mcu_component_code: "MCU_ARDUINO_UNO_R3", connectivity_mode: "BLYNK" });
  await call("POST", `/v1/projects/${p.id}/chat`, { message: "Báo cháy khói MQ-2" }, tok);
  assert.equal((await call("POST", `/v1/projects/${p.id}/generate`, {}, tok)).body.resolution_options.length, 3);
  assert.equal((await call("PATCH", `/v1/projects/${p.id}/spec-card`, { mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "BLYNK" }, tok)).status, 200);
  const gen = await call("POST", `/v1/projects/${p.id}/generate`, {}, tok);
  assert.equal(gen.status, 201);
  const bom = JSON.parse(gen.body.snapshot.bom_json);
  const boards = [...bom.reused_items, ...bom.to_buy_items].filter((x) => x.component_code.startsWith("MCU_"));
  assert.deepEqual(boards.map((x) => x.component_code), ["MCU_ESP32_DEVKIT_V1"]);

  const two = await call("PATCH", `/v1/projects/${(await init(tok)).id}/spec-card`, { required_components_tally: [{ component_code: "MCU_ESP32_DEVKIT_V1", qty_required: 1 }, { component_code: "MCU_ARDUINO_UNO_R3", qty_required: 1 }] }, tok);
  assert.equal(two.status, 400);
});

// ---------------------------------------------------------------- relay wiring
test("REQ-11, REQ-13: every pump and fan is fed through the NO contact of its own relay, never straight from 5V", () => {
  // @spec REQ-11, REQ-13, BR-05
  const { hw } = build([fn("Tưới cây", ["SEN_SOIL_MOISTURE"], "< 40%", ["ACT_PUMP_MINI_5V"]), fn("Quạt", ["SEN_DHT11"], "Nhiệt độ > 30°C", ["ACT_FAN_DC_5V"])]);
  const { wires, module_nodes, pin_constants, step_by_step_checklist } = hw.wiringView;
  const node = new Map(module_nodes.map((m) => [m.node_id, m]));
  const feeds = wires.filter((w) => ["ACT_PUMP_MINI_5V", "ACT_FAN_DC_5V"].includes(node.get(w.from_node).component_code) && w.wire_role !== "GND");
  assert.equal(feeds.length, 2);
  for (const w of feeds) {
    assert.equal(node.get(w.to_node)?.component_code, "ACT_RELAY_1CH");
    assert.equal(w.to_terminal, "NO");
    assert.ok(wires.some((x) => x.from_node === w.to_node && x.from_terminal === "COM" && x.to_terminal === "EXT_5V"), "the relay contact is fed from the external supply");
  }
  assert.equal(new Set(feeds.map((w) => w.to_node)).size, 2, "one relay each");
  assert.deepEqual(pin_constants.map((c) => c.drives_component_code).filter(Boolean).sort(), ["ACT_FAN_DC_5V", "ACT_PUMP_MINI_5V"]);
  assert.equal(step_by_step_checklist.filter((s) => /chân NO trên Module Rơ-le/.test(s.instruction_vi)).length, 2);

  const noRelay = new Map(catalog).set("ACT_RELAY_1CH", { ...catalog.get("ACT_RELAY_1CH"), status: "ARCHIVED" });
  const refused = runHardwareRuleEngine({ mcu: catalog.get("MCU_ESP32_DEVKIT_V1"), componentsMap: noRelay, specCard: { functions: [fn("Bơm", [], "", ["ACT_PUMP_MINI_5V"])] }, ownedMap: new Map() });
  assert.equal(refused.httpStatus, 409, "no relay in the catalog: refuse instead of wiring the pump directly");
});

// ---------------------------------------------------------------- firmware
test("REQ-14: the generated sketch really switches pump, fan and door", () => {
  // @spec REQ-14
  const { code, hw } = build([
    fn("Tưới cây", ["SEN_SOIL_MOISTURE"], "Độ ẩm đất khô hơn ngưỡng (< 40%)", ["ACT_PUMP_MINI_5V"]),
    fn("Quạt", ["SEN_DHT11"], "Nhiệt độ > 32°C", ["ACT_FAN_DC_5V"]),
    fn("Mở cửa", ["COM_RFID_RC522"], "Quẹt đúng thẻ", ["ACT_SERVO_SG90"]),
  ]);
  const s = simulate(code.replace("{0x00, 0x00, 0x00, 0x00}", "{0xDE, 0xAD, 0xBE, 0xEF}"));
  const relay = (c) => s.world.outputs[hw.pinConstants.find((x) => x.drives_component_code === c).pin_number_in_code];
  const door = () => s.world.servo[s.pins.PIN_ACT_SERVO_SG90_PWM];
  const soil = s.pins.PIN_SEN_SOIL_MOISTURE_A0;
  assert.equal(relay("ACT_PUMP_MINI_5V"), 0, "pump is off before the first reading");

  s.world.inputs[soil] = 4095 * 0.8; // dry: 20 % moisture
  s.run();
  assert.equal(relay("ACT_PUMP_MINI_5V"), 1);
  s.world.inputs[soil] = 4095 * 0.3; // wet: 70 % moisture
  s.run();
  assert.equal(relay("ACT_PUMP_MINI_5V"), 0);

  s.world.dht.t = 35;
  s.run(2100);
  assert.equal(relay("ACT_FAN_DC_5V"), 1);
  s.world.dht.t = Number.NaN; // a loose wire must not keep the fan running
  s.run(2100);
  assert.equal(relay("ACT_FAN_DC_5V"), 0);

  s.world.card = [1, 2, 3, 4];
  s.run();
  assert.equal(door(), 0, "unknown card");
  s.world.card = [0xde, 0xad, 0xbe, 0xef];
  s.run();
  assert.equal(door(), 90);
  s.run(5200);
  assert.equal(door(), 0, "closes again after 5 seconds");

  s.world.serialIn.push("1");
  s.run();
  assert.equal(relay("ACT_PUMP_MINI_5V"), 1, "typing 1 in the Serial Monitor switches function 1 by hand");
});

test("REQ-14: two servos, two sensors of one kind and shared outputs give one declaration each and the right behaviour", () => {
  // @spec REQ-14
  const a = build([fn("Cổng", ["SEN_HCSR04"], "Khoảng cách < 20 cm", ["ACT_SERVO_SG90"]), fn("Sào phơi", ["SEN_RAIN"], "Trời mưa", ["ACT_SERVO_SG90", "ACT_BUZZER_ACTIVE"]), fn("Báo cháy", ["SEN_FLAME"], "Có lửa", ["ACT_BUZZER_ACTIVE"])], { qty: { ACT_SERVO_SG90: 2 } });
  assert.deepEqual(cppLint(a.code), []);
  const s = simulate(a.code);
  s.world.inputs[s.pins.PIN_SEN_RAIN_DO] = 0;
  s.run();
  assert.deepEqual([s.world.servo[s.pins.PIN_ACT_SERVO_SG90_1_PWM], s.world.servo[s.pins.PIN_ACT_SERVO_SG90_2_PWM]], [0, 90], "each function moves its own servo");
  assert.equal(s.world.outputs[s.pins.PIN_ACT_BUZZER_ACTIVE_IN], 1);
  s.world.inputs[s.pins.PIN_SEN_RAIN_DO] = 1;
  s.world.inputs[s.pins.PIN_SEN_FLAME_DO] = 0;
  s.world.cm = 10;
  s.run(250);
  assert.deepEqual([s.world.servo[s.pins.PIN_ACT_SERVO_SG90_1_PWM], s.world.servo[s.pins.PIN_ACT_SERVO_SG90_2_PWM]], [90, 0]);
  assert.equal(s.world.outputs[s.pins.PIN_ACT_BUZZER_ACTIVE_IN], 1, "the buzzer answers to both functions");

  const park = build([fn("Đếm chỗ trống", ["SEN_IR_OBSTACLE"], "Phát hiện xe vào ô", ["DSP_LCD_1602_I2C"])], { qty: { SEN_IR_OBSTACLE: 3 }, mode: "BLYNK" });
  const p = simulate(park.code);
  p.world.inputs[p.pins.PIN_SEN_IR_OBSTACLE_2_OUT] = 0;
  p.run(2100);
  const vp = park.virtual_pins.find((v) => v.label === "Số chỗ trống");
  assert.equal(p.world.virtual[vp.pin], 2);
});

test("REQ-15: Virtual Pins of the Blynk guide are exactly those of the code, and the switches work", () => {
  // @spec REQ-15
  const r = build([fn("Bật quạt", ["SEN_DHT22"], "Nhiệt độ > 30°C", ["ACT_FAN_DC_5V"]), fn("Đèn", ["SEN_PIR_HCSR501", "SEN_LDR_LIGHT"], "Trời tối và có người", ["ACT_LED_MODULE"]), fn("Tắt hẳn", ["SEN_MQ2"], "", ["ACT_BUZZER_ACTIVE"], { enabled: false })], { mode: "BLYNK" });
  const inCode = [...r.code.matchAll(/^#define (VP_\w+) (V\d+)/gm)].map((m) => `${m[2]} ${m[1]}`);
  const inGuide = [...r.remote_setup_guide_md.matchAll(/\*\*(V\d+)\*\* \(`(VP_\w+)`\)/g)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(inGuide, inCode);
  assert.deepEqual(inCode.map((x) => x.split(" ")[0]), inCode.map((_, i) => `V${i}`), "V0..Vn without gaps");
  for (const macro of inCode.map((x) => x.split(" ")[1])) assert.match(r.code, new RegExp(`(?:virtualWrite|BLYNK_WRITE)\\(${macro}\\b`));
  assert.ok(!r.remote_setup_guide_md.includes("Tắt hẳn"), "a disabled function has no Datastream");

  const s = simulate(r.code);
  s.world.inputs[s.pins.PIN_SEN_PIR_HCSR501_OUT] = 1;
  s.world.inputs[s.pins.PIN_SEN_LDR_LIGHT_DO] = 0; // people, but daylight
  s.run();
  assert.equal(s.world.outputs[s.pins.PIN_ACT_LED_MODULE_IN], 0);
  s.world.inputs[s.pins.PIN_SEN_LDR_LIGHT_DO] = 1;
  s.run(2100);
  assert.equal(s.world.outputs[s.pins.PIN_ACT_LED_MODULE_IN], 1);
  assert.equal(s.world.virtual[r.virtual_pins.find((v) => v.label === "Nhiệt độ (°C)").pin], 25);
  s.blynk(r.virtual_pins.find((v) => v.label === "Bật quạt (bật tay)").pin, 1);
  s.run();
  assert.equal(s.world.outputs[s.pins.PIN_ACT_RELAY_1CH_IN], 1);
});

test("REQ-14, REQ-15: each catalog module on each board gives a sketch that passes the gate and has no double declaration", () => {
  // @spec REQ-14, REQ-15, BR-06
  let built = 0;
  for (const mcu of ["MCU_ESP32_DEVKIT_V1", "MCU_ESP8266_NODEMCU", "MCU_ARDUINO_UNO_R3"])
    for (const mode of mcu === "MCU_ARDUINO_UNO_R3" ? ["OFFLINE"] : ["OFFLINE", "BLYNK", "SUPABASE_WEB"])
      for (const c of catalog.values()) {
        if (c.category === "MCU" || c.category === "POWER_ACCESSORY") continue;
        const output = /^(ACT|DSP)_/.test(c.component_code);
        const spec = { connectivity_mode: mode, functions: [fn(`Thử "${c.name_vi}" \\`, output ? ["SEN_FLAME"] : [c.component_code], "dòng 1\ndigitalWrite(99, HIGH);", output ? [c.component_code] : ["ACT_LED_MODULE"])], required_components_tally: [] };
        const hw = runHardwareRuleEngine({ mcu: catalog.get(mcu), componentsMap: catalog, specCard: spec, ownedMap: new Map() });
        if (!hw.ok) {
          assert.equal(hw.code, "ERR_INSUFFICIENT_PINS", `${mcu} ${c.component_code}`);
          continue;
        }
        const out = buildFirmware({ mcu: catalog.get(mcu), spec: hw.lockedSpec, pinConstants: hw.pinConstants });
        const where = `${mcu} ${mode} ${c.component_code}`;
        assert.deepEqual(out.unsupported, [], where);
        assert.deepEqual(validateFirmwareOutputGate(out.firmware_ino_code, hw.pinConstants).errors, [], where);
        assert.deepEqual(cppLint(out.firmware_ino_code), [], where);
        if (mode !== "SUPABASE_WEB") simulate(out.firmware_ino_code).run(2500);
        built++;
      }
  assert.ok(built >= 120, `${built} sketches`);
});

test("REQ-14: keypad, fingerprint and ESP8266 analog fallback", () => {
  // @spec REQ-14
  const k = build([fn("Cửa mật mã", ["SEN_KEYPAD_4X4"], "Nhập đúng mã", ["ACT_SERVO_SG90"])]);
  const s = simulate(k.code);
  const door = () => s.world.servo[s.pins.PIN_ACT_SERVO_SG90_PWM];
  s.world.keys.push(..."9999#");
  s.run(100);
  assert.equal(door(), 0);
  s.world.keys.push(..."1234#");
  s.run(100);
  assert.equal(door(), 90);

  const f = simulate(build([fn("Cửa vân tay", ["SEN_FINGERPRINT_AS608"], "Khớp vân tay", ["ACT_LED_MODULE"])]).code);
  f.world.finger = true;
  f.run(400);
  assert.equal(f.world.outputs[f.pins.PIN_ACT_LED_MODULE_IN], 1);

  const e = build([fn("Khói", ["SEN_MQ2"], "Khói > 45%", ["ACT_BUZZER_ACTIVE"]), fn("Đất", ["SEN_SOIL_MOISTURE"], "< 40%", ["ACT_LED_MODULE"])], { mcu: "MCU_ESP8266_NODEMCU" });
  const digital = e.hw.pinConstants.find((c) => c.digital_fallback);
  assert.equal(digital.terminal, "DO", "a module read as a threshold is wired from DO");
  assert.ok(e.code.includes(`digitalRead(${digital.macro_name})`) && !e.code.includes(`analogRead(${digital.macro_name})`));
});

test("REQ-14: thresholds are read from the Vietnamese condition text", () => {
  // @spec REQ-14
  const read = (t) => thresholds(t).map((x) => [x.op, x.value, x.unit]);
  assert.deepEqual(read("Nhiệt độ > 30,5°C và độ ẩm dưới 40%"), [[">", 30.5, "c"], ["<", 40, "%"]]);
  assert.deepEqual(read("Nhiệt độ trên 32 độ bật quạt"), [[">", 32, "c"]]);
  assert.deepEqual(read("Khoảng cách siêu âm HC-SR04 < 25 cm"), [["<", 25, "cm"]]);
  assert.deepEqual(read("Nồng độ khói vượt ngưỡng an toàn (MQ-2 > ngưỡng cảnh báo)"), []);
});

// ---------------------------------------------------------------- output gate
test("REQ-14: the Output Gate refuses every way of touching a pin outside the locked table", () => {
  // @spec REQ-14, BR-06
  const pins = [{ macro_name: "PIN_SEN_DHT11_DATA", pin_number_in_code: "4" }, { macro_name: "PIN_ACT_SERVO_SG90_PWM", pin_number_in_code: "13" }];
  const base = "#define PIN_SEN_DHT11_DATA 4\n#define PIN_ACT_SERVO_SG90_PWM 13\n";
  const gate = (extra, head = base) => validateFirmwareOutputGate(`${head}${extra}\nvoid setup() {}\nvoid loop() {}`, pins).ok;
  for (const bad of [
    "#define DHTPIN 5\nDHT dht(DHTPIN, DHT11);",
    "Servo s; void x() { s.attach(99); }",
    "void x() { analogWrite(5, 1); }",
    "void x() { pinMode(4, OUTPUT); }",
    "const int LED = 2; void x() { digitalWrite(LED, HIGH); }",
    "int a = 1, b = 2; void x() { digitalWrite(b, HIGH); }",
    "int leds[] = {PIN_SEN_DHT11_DATA, 2}; void x() { digitalWrite(leds[1], HIGH); }",
    "#undef PIN_SEN_DHT11_DATA\n#define PIN_SEN_DHT11_DATA 5",
    "#define PIN_SEN_DHT11_DATA 5",
    "MFRC522 r(5, PIN_SEN_DHT11_DATA);",
    "SoftwareSerial s(2, 3);",
    "void x() { Wire.begin(25, 26); }",
    "void x() { Serial2.begin(57600, SERIAL_8N1, 16, 17); }",
    "void x() { attachInterrupt(digitalPinToInterrupt(2), y, RISING); }",
    "void x() { PORTB |= 1; }",
    "const int ledPin = 2;",
  ]) assert.equal(gate(bad), false, bad);
  for (const good of [
    "DHT dht(PIN_SEN_DHT11_DATA, DHT11); Servo s; void x() { s.attach(PIN_ACT_SERVO_SG90_PWM); }",
    "#define DHTPIN PIN_SEN_DHT11_DATA\nDHT dht(DHTPIN, DHT11);",
    "const int all[] = {PIN_SEN_DHT11_DATA, PIN_ACT_SERVO_SG90_PWM}; void x() { pinMode(all[0], INPUT); }",
    '// digitalWrite(99, HIGH);\nvoid x() { Serial.println("pinMode(5)"); /* s.attach(7) */ }',
    "#define VPIN_QUAT 1\nvoid x() { Wire.begin(); WiFi.begin(a, b); }",
  ]) assert.equal(gate(good), true, good);
  assert.equal(gate("", "// #define PIN_SEN_DHT11_DATA 4\n#define PIN_ACT_SERVO_SG90_PWM 13\n"), false, "a definition inside a comment does not count");
  assert.equal(gate("", base.replace("DATA 4", "DATA 45")), false);
});

// ---------------------------------------------------------------- no way around the rules
test("REQ-03, REQ-16: the generic project routes cannot skip the board, the Rule Engine, the quota or the snapshot", async () => {
  // @spec REQ-03, REQ-16, BR-09, BR-10, BR-15
  const tok = await student();
  const body = { project_title: "Đi cửa sau", mcu_component_code: "SEN_DHT11", connectivity_mode: "OFFLINE", spec_card_json: "{}", generation_count: 0, latest_version_no: 0 };
  assert.equal((await call("POST", "/projects", body, tok)).status, 400, "a sensor is not a board");
  const made = await call("POST", "/projects", { ...body, mcu_component_code: "MCU_ESP32_DEVKIT_V1", generation_count: 3, latest_version_no: 2, spec_card_json: '{"functions":[{"title_vi":"lậu"}]}' }, tok);
  assert.equal(made.status, 201);
  assert.deepEqual([made.body.item.generation_count, made.body.item.latest_version_no, JSON.parse(made.body.item.spec_card_json).functions], [0, 0, []]);

  const id = made.body.item.id;
  for (const status of ["SPEC_LOCKED", "GENERATED", "EDITING"]) assert.equal((await call("PATCH", `/projects/${id}`, { status }, tok)).status, 409, status);
  for (const row of [{ spec_card_json: "{}" }, { mcu_component_code: "KHONG_CO" }, { generation_count: 0 }]) assert.equal((await call("PATCH", `/projects/${id}`, row, tok)).status, 403);
  assert.equal((await call("PATCH", `/projects/${id}`, { project_title: "Tên mới" }, tok)).status, 200);

  assert.equal((await call("PATCH", `/projects/${id}`, { status: "ARCHIVED" }, tok)).status, 200);
  for (let i = 0; i < 5; i++) assert.ok(await init(tok));
  assert.equal((await call("PATCH", `/projects/${id}`, { status: "DRAFT" }, tok)).status, 409);
  assert.equal((await call("POST", `/v1/projects/${id}/restore`, {}, tok)).status, 429);
  assert.equal((await call("GET", "/v1/quotas/me", undefined, tok)).body.usage.active_projects, 5);
});

test("REQ-02, REQ-05: a student cannot write as the AI nor move stock into another project", async () => {
  // @spec REQ-02, REQ-05, BR-01
  const tok = await student();
  const p = await init(tok);
  const msg = { project_id: p.id, content: "Giả lời AI", tokens_used: 5 };
  assert.equal((await call("POST", "/chat-messages", { ...msg, sender_role: "ASSISTANT" }, tok)).status, 403);
  const own = await call("POST", "/chat-messages", { ...msg, sender_role: "USER", model_name: "gpt" }, tok);
  assert.deepEqual([own.status, own.body.item.tokens_used, own.body.item.model_name], [201, 0, null]);

  const item = await call("POST", "/project-owned-items", { project_id: p.id, component_id: 4, component_code: "ACT_SERVO_SG90", qty_owned: 1 }, tok);
  assert.equal(item.body.item.component_code, "SEN_DHT11", "the code follows component_id");
  assert.equal((await call("PATCH", `/project-owned-items/${item.body.item.id}`, { project_id: 3 }, tok)).status, 403);
  assert.equal((await call("PATCH", `/project-owned-items/${item.body.item.id}`, { qty_owned: 2 }, tok)).status, 200);
});

test("REQ-01: the reset link never comes back to whoever typed the email, but the link in the server window works once", async (t) => {
  // @spec REQ-01
  const printed = [];
  t.mock.method(console, "log", (x) => printed.push(String(x)));
  const email = `reset-${Date.now()}@fpt.edu.vn`;
  await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV Quên Mật Khẩu", email, password: "Password123" });
  const known = await call("POST", "/auth/forgot-password", { email });
  const unknown = await call("POST", "/auth/forgot-password", { email: "khong-co@fpt.edu.vn" });
  assert.deepEqual(known.body, unknown.body, "the answer does not say whether the email exists");
  assert.ok(!/token=/.test(JSON.stringify(known.body)));
  const token = printed.join("\n").match(/token=([0-9a-f]+)/)[1];
  assert.equal((await call("POST", "/auth/reset-password", { token, password: "MatKhau456" })).status, 200);
  assert.equal((await call("POST", "/auth/login", { email, password: "MatKhau456" })).status, 200);
  assert.equal((await call("POST", "/auth/reset-password", { token, password: "MatKhau789" })).status, 400);

  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  printed.length = 0;
  t.mock.method(console, "warn", (x) => printed.push(String(x)));
  await call("POST", "/auth/forgot-password", { email });
  if (before === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = before;
  assert.ok(printed.length === 1 && !/token=/.test(printed[0]), "no key to an account in production logs");
});
