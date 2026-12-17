// The team's knowledge base (64 parts in schema `kb`) → the catalog of the web → wiring and firmware.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, call, mssv, server } from "./helper.js";
import { cppLint, simulate } from "./sketch-sim.js";
import { all, get, update } from "../src/db.js";
import { buildFirmware } from "../src/firmware-template.js";
import { runHardwareRuleEngine } from "../src/hardware-engine.js";
import { namedComponents } from "../src/iot-ai.js";
import { KB_MODULES, KB_NOT_WIRED } from "../src/kb-modules.js";
import { validateFirmwareOutputGate } from "../src/output-gate.js";
import { loadKbSource, syncKnowledgeBase, toCatalogRow } from "../src/sync-kb.js";

await server();
const quiet = { log: () => {} };
const kb = await loadKbSource();
const of = (rows, id) => rows.filter((r) => r.component_id === id);
const catalog = async () => new Map((await all("SELECT * FROM iot_components")).map((c) => [c.component_code, c]));
const fn = (title_vi, inputs, condition_vi, outputs) => ({ func_id: title_vi, title_vi, enabled: true, input_component_codes: inputs, condition_vi, output_component_codes: outputs });
const engine = (map, mcu, functions, over = {}) => runHardwareRuleEngine({ mcu: map.get(mcu), componentsMap: map, specCard: { mcu_component_code: mcu, connectivity_mode: "OFFLINE", functions, required_components_tally: [], ...over }, ownedMap: new Map() });
const sketch = (map, mcu, hw) => buildFirmware({ mcu: map.get(mcu), spec: hw.lockedSpec, pinConstants: hw.pinConstants });

test("REQ-17: all 64 parts are accounted for, and unreviewed data enters only when asked", async () => {
  // @spec REQ-17
  assert.equal(kb.components.length, 64);
  for (const c of kb.components) assert.ok(Boolean(KB_MODULES[c.component_id]) !== Boolean(KB_NOT_WIRED[c.component_id]), `${c.component_id} needs exactly one entry`);

  const careful = await syncKnowledgeBase(quiet);
  assert.deepEqual([careful.inserted, careful.waiting_review, careful.not_wired.length], [0, 27, 37]);
  const first = await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  assert.deepEqual([first.inserted, first.updated, first.not_wired.length], [27, 0, 37]);
  assert.ok(first.not_wired.every((x) => x.reason.length > 5));

  // the admin's price and status survive the next sync; nothing is hidden by a careful run
  const bme = await get("SELECT * FROM iot_components WHERE component_code = 'SEN_KB_BME280'");
  await update("iot_components", bme.id, { reference_price_vnd: 45000 });
  const again = await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  assert.deepEqual([again.inserted, again.updated, again.archived], [0, 27, 0]);
  assert.equal((await syncKnowledgeBase(quiet)).archived, 0);
  assert.equal((await get("SELECT * FROM iot_components WHERE id = ?", bme.id)).reference_price_vnd, 45000);
  const seen = (await call("GET", "/v1/catalog/components", undefined, await as("sinh-vien@demo.local"))).body.items;
  assert.equal(seen.filter((c) => c.component_code.includes("_KB_")).length, 27);
});

test("REQ-17: numbers come from the knowledge base, under its JSONL and its PostgreSQL column names", () => {
  // @spec REQ-17, BR-05
  const part = (id) => kb.components.find((c) => c.component_id === id);
  const row = (id, specs = of(kb.specs, id)) => /** @type {any} */ (toCatalogRow(part(id), of(kb.pins, id), specs));
  const pg = (id) => of(kb.specs, id).map(({ min, typical, max, ...s }) => ({ ...s, min_value: min, typical_value: typical, max_value: max }));
  for (const id of Object.keys(KB_MODULES)) assert.deepEqual(row(id, pg(id)), row(id), id);

  assert.equal(row("scd41").row.peak_current_ma, 205);
  assert.equal(JSON.parse(row("dfrobot-dfr0486").row.pin_schema_json).i2c_address, "0x3C");
  const mq2 = JSON.parse(row("dfrobot-sen0127").row.pin_schema_json);
  assert.equal(mq2.current_unknown, true, "the source gives no heater current, so none is invented");
  assert.match(mq2.usage_note_vi, /chưa có người kiểm duyệt/);

  // changed data is refused instead of wired wrongly
  assert.match(/** @type {any} */ (toCatalogRow(part("bme280"), of(kb.pins, "bme280").filter((p) => p.pin_name !== "SDI"), of(kb.specs, "bme280"))).reason, /SDI/);
  assert.match(row("bme280", of(kb.specs, "bme280").map((s) => (s.spec_key === "supply_voltage" ? { ...s, max: 2 } : s))).reason, /3\.3V nằm ngoài dải/);
});

test("REQ-10, REQ-13, REQ-14: each imported module is fully wired on the boards it suits and refused on the others", async () => {
  // @spec REQ-10, REQ-13, REQ-14, BR-04
  await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  const map = await catalog();
  const wired = { MCU_ESP32_DEVKIT_V1: 0, MCU_ESP8266_NODEMCU: 0, MCU_ARDUINO_UNO_R3: 0 };
  const open = new Set();
  for (const mcu of Object.keys(wired))
    for (const c of [...map.values()].filter((x) => x.component_code.includes("_KB_"))) {
      const out = /^(ACT|DSP)_/.test(c.component_code);
      const hw = engine(map, mcu, [fn("Thử", out ? ["SEN_FLAME"] : [c.component_code], "", out ? [c.component_code] : ["ACT_LED_MODULE"])]);
      const where = `${mcu} ${c.component_code}`;
      if (!hw.ok) {
        assert.equal(hw.code, "ERR_LOGIC_VOLTAGE", where);
        continue;
      }
      wired[mcu]++;
      const node = hw.wiringView.module_nodes.find((m) => m.component_code === c.component_code);
      const schema = JSON.parse(c.pin_schema_json);
      assert.equal(hw.wiringView.wires.filter((w) => w.from_node === node.node_id).length, schema.module_terminals.length, `${where}: one wire per terminal`);
      const f = sketch(map, mcu, hw);
      assert.deepEqual(validateFirmwareOutputGate(f.firmware_ino_code, hw.pinConstants).errors, [], where);
      assert.deepEqual(cppLint(f.firmware_ino_code), [], where);
      simulate(f.firmware_ino_code).run(2500);
      for (const u of f.unsupported) {
        open.add(u);
        assert.ok(f.remote_setup_guide_md.includes(u), "missing sample code is said openly");
      }
    }
  assert.deepEqual(wired, { MCU_ESP32_DEVKIT_V1: 23, MCU_ESP8266_NODEMCU: 23, MCU_ARDUINO_UNO_R3: 19 });
  assert.deepEqual([...open].sort(), ["COM_KB_DFROBOT_DFR0231", "SEN_KB_BME680", "SEN_KB_BMP390", "SEN_KB_DFROBOT_SEN0388", "SEN_KB_OPT3001DNP", "SEN_KB_SCD41", "SEN_KB_SHT40_AD1B", "SEN_KB_TMP117AIDRV"]);

  const echo = engine(map, "MCU_ESP32_DEVKIT_V1", [fn("Đo", ["SEN_KB_HC_SR04"], "", ["ACT_LED_MODULE"])]);
  assert.equal(echo.httpStatus, 422);
  assert.equal(echo.resolution_options[0].target_mcu, "MCU_ARDUINO_UNO_R3");
});

test("REQ-10: TC-09 with LCD and OLED on one I2C bus, and two parts with one address are refused", async () => {
  // @spec REQ-10
  await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  const map = await catalog();
  const hw = engine(map, "MCU_ESP32_DEVKIT_V1", [fn("Hiển thị", ["SEN_DHT11", "SEN_PIR_HCSR501", "SEN_MQ2"], "", ["DSP_LCD_1602_I2C", "DSP_KB_DFROBOT_DFR0486"]), fn("Báo động", ["SEN_PIR_HCSR501"], "", ["ACT_SERVO_SG90", "ACT_BUZZER_ACTIVE"])]);
  assert.equal(hw.ok, true, hw.message_vi);
  const sda = hw.pinConstants.filter((c) => c.connects_to === "I2C_SDA");
  assert.deepEqual(sda.map((c) => c.pin_id), ["GPIO21", "GPIO21"]);
  const s = simulate(sketch(map, "MCU_ESP32_DEVKIT_V1", hw).firmware_ino_code);
  s.run(2100);
  assert.equal(s.world.oledAddress, 0x3c);
  assert.ok(s.world.oled.includes("Nhiet do: ") && s.world.lcd.length > 0);

  assert.equal(engine(map, "MCU_ESP32_DEVKIT_V1", [fn("Hai cảm biến", ["SEN_KB_BME280", "SEN_KB_BMP390"], "", ["ACT_LED_MODULE"])]).code, "ERR_I2C_ADDRESS_CONFLICT");
});

test("REQ-14: BME280 and DS18B20 drive an output, and a missing I2C sensor leaves it off", async () => {
  // @spec REQ-14
  await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  const map = await catalog();
  for (const code of ["SEN_KB_BME280", "SEN_KB_DFROBOT_DFR0198", "SEN_KB_LM35DZ"]) {
    const hw = engine(map, "MCU_ESP32_DEVKIT_V1", [fn("Nóng", [code], "Nhiệt độ > 30°C", ["ACT_LED_MODULE"])]);
    const s = simulate(sketch(map, "MCU_ESP32_DEVKIT_V1", hw).firmware_ino_code);
    const led = () => s.world.outputs[s.pins.PIN_ACT_LED_MODULE_IN];
    const heat = (t) => {
      s.world.dht.t = t;
      const adc = s.pins.PIN_SEN_KB_LM35DZ_VOUT;
      if (adc !== undefined) s.world.inputs[adc] = (t * 4095) / 330;
      s.run(1100);
    };
    heat(25);
    assert.equal(led(), 0, code);
    heat(35);
    assert.equal(led(), 1, code);
    heat(-127);
    assert.equal(led(), 0, code);
  }
});

test("REQ-12: an unknown price is marked and never counted as free without saying so", async () => {
  // @spec REQ-12, BR-07
  await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  const hw = engine(await catalog(), "MCU_ESP32_DEVKIT_V1", [fn("Nóng", ["SEN_KB_SHT31_DIS"], "", ["ACT_LED_MODULE"])]);
  assert.equal(hw.bom.to_buy_items.find((x) => x.component_code === "SEN_KB_SHT31_DIS").price_unknown, true);
  assert.equal(hw.bom.unpriced_items_count, 1);
});

test("REQ-06, REQ-07: the student gets the module that was named, and an agreed function is never overwritten", async () => {
  // @spec REQ-06, REQ-07, BR-08
  await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  const active = [...(await catalog()).values()];
  const codes = (m, owned = []) => namedComponents(m, active, owned).map((c) => c.component_code);
  assert.deepEqual(codes("Thêm DHT11 và màn OLED"), ["SEN_DHT11", "DSP_KB_DFROBOT_DFR0486"]);
  assert.deepEqual(codes("dùng MQ-2"), ["SEN_MQ2"], "the school's standard part first");
  assert.deepEqual(codes("dùng MQ2", ["SEN_KB_DFROBOT_SEN0127"]), ["SEN_KB_DFROBOT_SEN0127"], "unless the student owns the other one");
  assert.deepEqual(codes("báo cháy và mở cửa"), []);

  const tok = (await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV Kho Linh Kiện", email: `kb-${Date.now()}@fpt.edu.vn`, password: "Password123" })).body.token;
  const p = (await call("POST", "/v1/projects/init", { project_title: "Kho kb", mcu_component_code: "MCU_ESP8266_NODEMCU", connectivity_mode: "OFFLINE" }, tok)).body.project;
  const chat = async (message) => JSON.parse((await call("POST", `/v1/projects/${p.id}/chat`, { message }, tok)).body.project.spec_card_json);
  let spec = await chat("Thêm cảm biến nhiệt độ độ ẩm DHT11 và hiển thị lên LCD");
  assert.deepEqual(spec.functions.map((f) => [f.input_component_codes, f.output_component_codes]), [[["SEN_DHT11"], ["DSP_LCD_1602_I2C"]]]);
  spec = await chat("Trời mưa thì thu sào");
  // LCD holds D1/D2 and the servo D5: the one-wire sensor must fall back to D6, not be refused
  assert.equal((await call("POST", `/v1/projects/${p.id}/validate-hardware`, {}, tok)).status, 200);

  await call("PATCH", `/v1/projects/${p.id}/spec-card`, { spec_card: { ...spec, functions: spec.functions.slice(1) } }, tok);
  spec = await chat("Đọc cảm biến ánh sáng VEML7700");
  assert.equal(spec.functions.length, 2);
  assert.ok(spec.functions.some((f) => f.input_component_codes.includes("SEN_RAIN")), "the agreed function is still there");
  assert.ok(spec.functions.some((f) => f.input_component_codes.includes("SEN_KB_VEML7700")));
});

test("REQ-11, REQ-14: every imported module passes the full Firmware Contract Gate in every mode", async () => {
  // @spec REQ-11, REQ-14, BR-05, BR-06
  await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  const map = await catalog();
  let checked = 0;
  for (const [mcu, modes] of Object.entries({ MCU_ESP32_DEVKIT_V1: ["OFFLINE", "BLYNK", "SUPABASE_WEB"], MCU_ESP8266_NODEMCU: ["OFFLINE", "BLYNK", "SUPABASE_WEB"], MCU_ARDUINO_UNO_R3: ["OFFLINE"] }))
    for (const mode of modes)
      for (const c of [...map.values()].filter((x) => x.component_code.includes("_KB_"))) {
        const out = /^(ACT|DSP)_/.test(c.component_code);
        const hw = engine(map, mcu, [fn("Thử", out ? ["SEN_FLAME"] : [c.component_code], "", out ? [c.component_code] : ["ACT_LED_MODULE"])], { connectivity_mode: mode });
        if (!hw.ok) continue; // refused for its signal voltage: covered above
        const f = sketch(map, mcu, hw);
        const contract = { spec: hw.lockedSpec, mcu: map.get(mcu), mode, virtualPins: f.virtual_pins, guideMd: f.remote_setup_guide_md, unsupported: f.unsupported };
        assert.deepEqual(validateFirmwareOutputGate(f.firmware_ino_code, hw.pinConstants, contract).errors, [], `${mcu} ${mode} ${c.component_code}`);
        checked++;
      }
  assert.equal(checked, 157);
});

test("REQ-10, REQ-11: imported modules follow the external 5V, boot pin and relay rules of the standard parts", async () => {
  // @spec REQ-10, REQ-11, BR-04, BR-05
  await syncKnowledgeBase({ includeNeedsReview: true, ...quiet });
  const map = await catalog();
  // D-17: a module on the logic rail is a 5V module on Uno, a 3.3V one on ESP32
  const soil = (mcu) => engine(map, mcu, [fn("Đất", ["SEN_KB_DFROBOT_SEN0193"], "", ["ACT_LED_MODULE"])]);
  const vcc = (hw) => hw.wiringView.wires.find((w) => w.from_terminal === "VCC" && w.from_node === hw.wiringView.module_nodes.find((m) => m.component_code === "SEN_KB_DFROBOT_SEN0193").node_id).to_terminal;
  assert.equal(soil("MCU_ARDUINO_UNO_R3").bom.external_5v_required, true);
  assert.equal(vcc(soil("MCU_ARDUINO_UNO_R3")), "EXT_5V");
  assert.equal(vcc(soil("MCU_ESP32_DEVKIT_V1")), "3V3");

  // ESP8266: a servo never sits on the boot pin D8, a one-wire sensor never on D0 or a boot pin
  const pinsOf = (hw, code) => hw.pinConstants.filter((c) => c.component_code === code).map((c) => c.pin_id);
  for (let qty = 1; qty <= 6; qty++) {
    const hw = engine(map, "MCU_ESP8266_NODEMCU", [fn("Mở", ["SEN_KB_DFROBOT_DFR0198"], "", ["ACT_KB_PARALLAX_900_00005"])], { required_components_tally: [{ component_code: "ACT_KB_PARALLAX_900_00005", qty_required: qty }] });
    if (!hw.ok) {
      assert.equal(hw.code, "ERR_INSUFFICIENT_PINS");
      continue;
    }
    for (const p of [...pinsOf(hw, "ACT_KB_PARALLAX_900_00005"), ...pinsOf(hw, "SEN_KB_DFROBOT_DFR0198")]) assert.ok(!["D0", "D3", "D4", "D8"].includes(p), `${qty} servos: ${p}`);
  }

  // the gate protects an imported relay exactly like the standard one
  const hw = engine(map, "MCU_ESP32_DEVKIT_V1", [fn("Bật", ["SEN_FLAME"], "", ["ACT_KB_DFROBOT_DFR0473"])]);
  const code = sketch(map, "MCU_ESP32_DEVKIT_V1", hw).firmware_ino_code.replace("#define RELAY_MUC_BAT HIGH", "");
  assert.match(validateFirmwareOutputGate(code, hw.pinConstants, { spec: hw.lockedSpec, mcu: map.get("MCU_ESP32_DEVKIT_V1"), mode: "OFFLINE" }).errors.join(), /RELAY_MUC_BAT/);
});

test("REQ-06: asking for 'nhiệt độ độ ẩm' does not add a parking function", async () => {
  // @spec REQ-06: "nhiet do do am" contains the letters "o do" (ô đỗ)
  const tok = (await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV Nhiệt Độ", email: `nd-${Date.now()}@fpt.edu.vn`, password: "Password123" })).body.token;
  const p = (await call("POST", "/v1/projects/init", { project_title: "Nhiệt độ", mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "OFFLINE" }, tok)).body.project;
  const inputs = async (message) => JSON.parse((await call("POST", `/v1/projects/${p.id}/chat`, { message }, tok)).body.project.spec_card_json).functions.flatMap((f) => f.input_component_codes);
  assert.ok(!(await inputs("Đo nhiệt độ độ ẩm hiện lên LCD")).includes("SEN_IR_OBSTACLE"));
  assert.ok((await inputs("Đếm ô đỗ xe còn trống")).includes("SEN_IR_OBSTACLE"));
});
