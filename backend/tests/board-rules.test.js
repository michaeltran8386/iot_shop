// @ts-nocheck
// Deterministic board hardware rules (E1-E5), external 5V owned/buy split (B3/B3b), and concurrent generate guard (D2).
import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeComponentsCatalog } from "../src/component-overrides.js";
import { buildFirmware } from "../src/firmware-template.js";
import { runHardwareRuleEngine } from "../src/hardware-engine.js";
import { validateFirmwareOutputGate } from "../src/output-gate.js";
import { ROWS } from "../src/seed-data.js";
import { as, call, server } from "./helper.js";

await server();
const catalogList = mergeComponentsCatalog(ROWS.iot_components);
const catalog = new Map(catalogList.map((c) => [c.component_code, c]));
const fn = (title_vi, inputs, condition_vi, outputs) => ({
  func_id: title_vi,
  title_vi,
  enabled: true,
  input_component_codes: inputs,
  condition_vi,
  output_component_codes: outputs,
  remote_sync: "",
});

test("REQ-10, REQ-14: Keypad 4x4 on ESP32 avoids GPIO34-39 for pull-up rows & outputs (E1)", () => {
  // @spec REQ-10, REQ-14
  const mcu = catalog.get("MCU_ESP32_DEVKIT_V1");
  const INPUT_ONLY = new Set(["GPIO34", "GPIO35", "GPIO36", "GPIO39"]);

  for (const extraFns of [
    [],
    [
      fn("Mưa", ["SEN_RAIN"], "Có mưa", ["ACT_LED_MODULE"]),
      fn("Lửa", ["SEN_FLAME"], "Có lửa", ["ACT_BUZZER_ACTIVE"]),
      fn("Vật cản", ["SEN_IR_OBSTACLE"], "Có vật", ["ACT_LED_MODULE"]),
      fn("Người", ["SEN_PIR_HCSR501"], "Có người", ["ACT_LED_MODULE"]),
    ],
  ]) {
    const spec = {
      mcu_component_code: mcu.component_code,
      connectivity_mode: "OFFLINE",
      functions: [fn("Mở khóa mật mã", ["SEN_KEYPAD_4X4"], "Nhập đúng mã", ["ACT_SERVO_SG90"]), ...extraFns],
      required_components_tally: [],
    };
    const hw = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
    assert.equal(hw.ok, true, hw.message_vi);

    const keypadPins = hw.pinConstants.filter((p) => p.component_code === "SEN_KEYPAD_4X4");
    assert.equal(keypadPins.length, 8);
    for (const kp of keypadPins) {
      assert.equal(INPUT_ONLY.has(kp.pin_id), false, `Keypad pin ${kp.terminal} mapped to input-only ${kp.pin_id}`);
      if (/^R[1-4]$/.test(kp.terminal)) assert.equal(kp.connects_to, "DIGITAL_IN_PULLUP");
      if (/^C[1-4]$/.test(kp.terminal)) assert.equal(kp.connects_to, "DIGITAL_OUT");
    }

    const fw = buildFirmware({ mcu, spec: hw.lockedSpec, pinConstants: hw.pinConstants });
    const rowMacros = keypadPins.filter((p) => /^R[1-4]$/.test(p.terminal)).map((p) => p.macro_name);
    const colMacros = keypadPins.filter((p) => /^C[1-4]$/.test(p.terminal)).map((p) => p.macro_name);
    const hangLine = fw.firmware_ino_code.match(/byte hang_\w+\[4\] = \{([^}]+)\}/)?.[1] ?? "";
    const cotLine = fw.firmware_ino_code.match(/byte cot_\w+\[4\] = \{([^}]+)\}/)?.[1] ?? "";
    for (const m of rowMacros) assert.ok(hangLine.includes(m), `Row macro ${m} missing from Keypad rowPins`);
    for (const m of colMacros) assert.ok(cotLine.includes(m), `Col macro ${m} missing from Keypad colPins`);
  }
});

test("REQ-10: ESP8266 boot-strapping protection (D3/D4/D8) + D0 outputs + clear error on exhaustion (E2)", () => {
  // @spec REQ-10
  const mcu = catalog.get("MCU_ESP8266_NODEMCU");
  const BOOT_PINS = new Set(["D3", "D4", "D8"]);

  // Valid case: [rain, flame, ir, pir] -> [relay, led, buzzer]
  const validSpec = {
    mcu_component_code: mcu.component_code,
    connectivity_mode: "OFFLINE",
    functions: [
      fn("Báo mưa", ["SEN_RAIN"], "Có mưa", ["ACT_FAN_DC_5V"]), // auto-inserts ACT_RELAY_1CH
      fn("Báo lửa", ["SEN_FLAME"], "Có lửa", ["ACT_BUZZER_ACTIVE"]),
      fn("Vật cản & người", ["SEN_IR_OBSTACLE", "SEN_PIR_HCSR501"], "Có vật hoặc người", ["ACT_LED_MODULE"]),
    ],
    required_components_tally: [],
  };
  const hwOk = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: validSpec, ownedMap: new Map() });
  assert.equal(hwOk.ok, true, hwOk.message_vi);
  const inputPins = hwOk.pinConstants.filter((p) => p.component_code.startsWith("SEN_"));
  assert.equal(inputPins.length, 4);
  for (const ip of inputPins) {
    assert.equal(BOOT_PINS.has(ip.pin_id), false, `Input ${ip.component_code} must never use boot pin ${ip.pin_id}`);
  }
  assert.ok(hwOk.pinConstants.some((p) => p.component_code.startsWith("ACT_") && (p.pin_id === "D0" || p.pin_id === "D8")));

  // Exhausting safe input pins on ESP8266 must fail cleanly with ERR_INSUFFICIENT_PINS + ESP32 suggestion
  const overSpec = {
    mcu_component_code: mcu.component_code,
    connectivity_mode: "OFFLINE",
    functions: [
      ...validSpec.functions,
      fn("Siêu âm + LDR", ["SEN_HCSR04", "SEN_LDR_LIGHT"], "< 20 cm", ["ACT_LED_MODULE"]),
    ],
    required_components_tally: [],
  };
  const hwErr = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: overSpec, ownedMap: new Map() });
  assert.equal(hwErr.ok, false);
  assert.equal(hwErr.httpStatus, 422);
  assert.equal(hwErr.code, "ERR_INSUFFICIENT_PINS");
  assert.ok(hwErr.resolution_options.some((o) => o.target_mcu === "MCU_ESP32_DEVKIT_V1"));

  // ESP32 keeps strapping pins 0, 2, 5, 12, 15 forbidden
  const esp32Schema = JSON.parse(catalog.get("MCU_ESP32_DEVKIT_V1").pin_schema_json);
  for (const p of ["GPIO0", "GPIO2", "GPIO5", "GPIO12", "GPIO15"]) {
    assert.ok(esp32Schema.forbidden_pins.includes(p), `ESP32 missing strapping pin ${p} in forbidden_pins`);
  }
});

test("REQ-11, REQ-13: Silkscreen labels (VIN (5V) & VP/VN) and B3b external 5V owned/buy split (E3, B3b)", () => {
  // @spec REQ-11, REQ-12, REQ-13
  const esp32 = catalog.get("MCU_ESP32_DEVKIT_V1");
  const spec = {
    mcu_component_code: esp32.component_code,
    connectivity_mode: "OFFLINE",
    functions: [fn("Đo khoảng cách LCD", ["SEN_HCSR04"], "< 20 cm", ["DSP_LCD_1602_I2C"])],
    required_components_tally: [],
  };

  // Without owning PWR_EXT_5V_2A -> goes to to_buy_items
  const hwBuy = runHardwareRuleEngine({ mcu: esp32, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
  assert.equal(hwBuy.ok, true);
  assert.ok(hwBuy.bom.to_buy_items.some((x) => x.component_code === "PWR_EXT_5V_2A"));
  assert.equal(hwBuy.bom.reused_items.some((x) => x.component_code === "PWR_EXT_5V_2A"), false);
  assert.equal(hwBuy.wiringView.board_node.silkscreen_map["5V"], "VIN");
  assert.ok(/Chân 36\/39 in là VP\/VN trên board/.test(hwBuy.wiringView.board_node.silkscreen_note_vi));
  assert.ok(hwBuy.wiringView.step_by_step_checklist.some((s) => s.instruction_vi.includes("VIN (5V)")));

  // Owning PWR_EXT_5V_2A -> goes to reused_items with 0 đ
  const hwOwned = runHardwareRuleEngine({
    mcu: esp32,
    componentsMap: catalog,
    specCard: spec,
    ownedMap: new Map([["PWR_EXT_5V_2A", 1]]),
  });
  assert.equal(hwOwned.ok, true);
  const reusedExt = hwOwned.bom.reused_items.find((x) => x.component_code === "PWR_EXT_5V_2A");
  assert.ok(reusedExt && reusedExt.cost_vnd === 0);
  assert.equal(hwOwned.bom.to_buy_items.some((x) => x.component_code === "PWR_EXT_5V_2A"), false);
});

test("REQ-10, REQ-14: ESP8266 single A0 analog fallback uses DO + digitalRead + INFO notice + ESP32 suggestion (E4)", () => {
  // @spec REQ-10, REQ-14
  const mcu = catalog.get("MCU_ESP8266_NODEMCU");
  const spec = {
    mcu_component_code: mcu.component_code,
    connectivity_mode: "OFFLINE",
    functions: [
      fn("Báo khói MQ2", ["SEN_MQ2"], "MQ-2 > 50%", ["ACT_BUZZER_ACTIVE"]),
      fn("Đo độ ẩm đất hiển thị %", ["SEN_SOIL_MOISTURE"], "Độ ẩm đất < 40%", ["ACT_PUMP_MINI_5V", "DSP_LCD_1602_I2C"]),
    ],
    required_components_tally: [],
  };
  const hw = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
  assert.equal(hw.ok, true, hw.message_vi);

  const a0Pin = hw.pinConstants.find((p) => p.pin_id === "A0");
  const doFallback = hw.pinConstants.find((p) => p.digital_fallback);
  assert.ok(a0Pin, "First analog sensor takes A0");
  assert.ok(doFallback, "Second analog sensor falls back to DO");
  assert.equal(doFallback.terminal, "DO");
  assert.ok(!["D3", "D4", "D8"].includes(doFallback.pin_id));

  const infoWarn = hw.wiringView.power_warnings.find((w) => w.severity === "INFO" && /chỉ có 1 chân analog A0/i.test(w.message_vi));
  assert.ok(infoWarn, "Must include INFO note explaining DO potentiometer threshold");
  assert.ok(/ESP32/i.test(infoWarn.message_vi), "Must suggest ESP32 when numeric/% reading is desired");

  const fw = buildFirmware({ mcu, spec: hw.lockedSpec, pinConstants: hw.pinConstants });
  assert.ok(new RegExp(`digitalRead\\(${doFallback.macro_name}\\)`).test(fw.firmware_ino_code));
  assert.equal(new RegExp(`analogRead\\(${doFallback.macro_name}\\)`).test(fw.firmware_ino_code), false);
});

test("REQ-10, REQ-11, REQ-14: board-rules exhaustive stress verification across all 3 MCUs (E5)", () => {
  // @spec REQ-10, REQ-11, REQ-14, BR-04, BR-05
  const S = (cat) => catalogList.filter((x) => x.category === cat).map((x) => x.component_code);
  const sensors = [...S("SENSOR"), ...S("COMMUNICATION")];
  const acts = [...S("ACTUATOR"), ...S("DISPLAY")];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  const pick = (a, n) => [...a].sort(() => rnd() - 0.5).slice(0, n);
  const cases = [];
  for (let i = 0; i < 67; i++) {
    const mcuCode = S("MCU")[i % 3];
    const mode = mcuCode === "MCU_ARDUINO_UNO_R3" ? "OFFLINE" : ["OFFLINE", "BLYNK", "SUPABASE_WEB"][i % 3];
    const n = 1 + Math.floor(rnd() * 3);
    cases.push({ mcuCode, mode, fns: Array.from({ length: n }, () => [pick(sensors, 1 + Math.floor(rnd() * 2)), pick(acts, 1 + Math.floor(rnd() * 2))]) });
  }

  const ESP32_ADC1 = new Set(["GPIO32", "GPIO33", "GPIO34", "GPIO35", "GPIO36", "GPIO39"]);
  let checked = 0;
  for (const [ci, c] of cases.entries()) {
    const mcu = catalog.get(c.mcuCode);
    const mcuSchema = JSON.parse(mcu.pin_schema_json);
    const pinMap = new Map((mcuSchema.pins ?? []).map((p) => [p.pin_id, p]));
    const forbidden = new Set(mcuSchema.forbidden_pins ?? []);
    const spec = {
      mcu_component_code: c.mcuCode,
      connectivity_mode: c.mode,
      functions: c.fns.map(([i, o], k) => ({
        func_id: `F${k}`,
        title_vi: `Chức năng ${k}`,
        enabled: true,
        input_component_codes: i,
        condition_vi: "Vượt ngưỡng 30",
        output_component_codes: o,
        remote_sync: "",
      })),
      required_components_tally: [],
    };
    const hw = runHardwareRuleEngine({ mcu, componentsMap: catalog, specCard: spec, ownedMap: new Map() });
    if (!hw.ok) continue;

    for (const pc of hw.pinConstants) {
      const pDef = pinMap.get(pc.pin_id);
      assert.ok(pDef, `Case ${ci}: unknown MCU pin ${pc.pin_id}`);
      assert.equal(forbidden.has(pc.pin_id), false, `Case ${ci}: forbidden pin ${pc.pin_id} assigned`);
      if (["DIGITAL_OUT", "PWM", "DIGITAL_IN_PULLUP"].includes(pc.connects_to)) {
        assert.notEqual(Boolean(pDef.input_only), true, `Case ${ci}: ${pc.connects_to} assigned to input-only ${pc.pin_id}`);
      }
      if (["DIGITAL_IN", "DIGITAL_IN_PULLUP", "ADC", "ONEWIRE"].includes(pc.connects_to) && pc.component_code.startsWith("SEN_")) {
        assert.equal(Boolean(pDef.boot_level), false, `Case ${ci}: input ${pc.component_code} assigned to boot pin ${pc.pin_id}`);
      }
      if (c.mcuCode === "MCU_ESP32_DEVKIT_V1" && pc.connects_to === "ADC" && !pc.digital_fallback) {
        assert.ok(ESP32_ADC1.has(pc.pin_id), `Case ${ci}: ESP32 ADC pin ${pc.pin_id} must be ADC1`);
      }
      if (pc.connects_to === "I2C_SDA") assert.equal(pc.pin_id, mcuSchema.i2c_default.sda);
      if (pc.connects_to === "I2C_SCL") assert.equal(pc.pin_id, mcuSchema.i2c_default.scl);
      if (pc.connects_to === "SPI_MOSI") assert.equal(pc.pin_id, mcuSchema.spi_default.mosi);
      if (pc.connects_to === "SPI_MISO") assert.equal(pc.pin_id, mcuSchema.spi_default.miso);
      if (pc.connects_to === "SPI_SCK") assert.equal(pc.pin_id, mcuSchema.spi_default.sck);
    }

    // No POWER_5V wire directly to MCU 5V/VIN pin when external 5V rules apply
    assert.equal(
      hw.wiringView.wires.some((w) => w.to_node === "NODE_MCU" && w.to_terminal === "5V" && w.wire_role === "POWER_5V"),
      false,
      `Case ${ci}: direct 5V wire to MCU board not allowed`,
    );
    const has5vComp = hw.lockedSpec.required_components_tally.some((it) => {
      const comp = catalog.get(it.component_code);
      if (!comp || it.component_code === c.mcuCode || it.component_code === "PWR_EXT_5V_2A") return false;
      const sch = JSON.parse(comp.pin_schema_json || "{}");
      return (sch.module_terminals ?? []).some((t) => t.connects_to === "POWER_5V" || t.connects_to === "EXT_5V");
    });
    if (has5vComp) {
      const bomCodes = new Set([...hw.bom.reused_items, ...hw.bom.to_buy_items].map((x) => x.component_code));
      assert.ok(bomCodes.has("PWR_EXT_5V_2A"), `Case ${ci}: 5V component requires PWR_EXT_5V_2A in BOM`);
      assert.ok(hw.wiringView.step_by_step_checklist.some((s) => s.wire_id === "FEED_EXT_GND"));
    }

    const fw = buildFirmware({ mcu, spec: hw.lockedSpec, pinConstants: hw.pinConstants });
    const gate = validateFirmwareOutputGate(fw.firmware_ino_code, hw.pinConstants, {
      spec: hw.lockedSpec,
      mcu,
      mode: c.mode,
      virtualPins: fw.virtual_pins,
      guideMd: fw.remote_setup_guide_md,
    });
    assert.equal(gate.ok, true, `Case ${ci}: gate failed: ${gate.errors.join("; ")}`);
    checked++;
  }
  assert.ok(checked >= 40, `Expected broad stress coverage, got ${checked}`);
});

test("REQ-16, BR-11: concurrent parallel POST /generate calls only create 1 version (D2)", async () => {
  // @spec REQ-16, BR-11
  const tok = await as("sinh-vien@demo.local");
  const initRes = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Test song song generate D2",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
    },
    tok,
  );
  assert.equal(initRes.status, 201);
  const pid = initRes.body.project.id;

  const chatRes = await call("POST", `/v1/projects/${pid}/chat`, { message: "Phát hiện khói báo còi" }, tok);
  assert.equal(chatRes.status, 200);

  const [r1, r2] = await Promise.all([call("POST", `/v1/projects/${pid}/generate`, {}, tok), call("POST", `/v1/projects/${pid}/generate`, {}, tok)]);
  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409], `Expected one 201 and one 409 lock rejection, got ${statuses}`);

  const ws = await call("GET", `/v1/projects/${pid}/workspace`, undefined, tok);
  assert.equal(ws.status, 200);
  assert.equal(ws.body.snapshots.length, 1);
  assert.equal(ws.body.snapshots[0].version_number, 1);
});
