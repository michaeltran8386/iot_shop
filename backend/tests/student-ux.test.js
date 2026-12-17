// @spec REQ-01, REQ-06, REQ-08, REQ-13, REQ-14, REQ-15, REQ-16
// Regression tests for student-flow UX/UI fixes (checklist vs breadboard, beginner guides, AI Vietnamese names, registration last_login_at & VN timezone).
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, mssv, server } from "./helper.js";
import { classifyPowerTarget, runHardwareRuleEngine } from "../src/hardware-engine.js";
import { buildFirmware } from "../src/firmware-template.js";
import { humanizeComponentCodesInText, runGuidedChatTurn } from "../src/iot-ai.js";
import { ROWS } from "../src/seed-data.js";

await server();
const catalog = new Map(/** @type {any[]} */ (ROWS.iot_components).map((c) => [c.component_code, c]));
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

test("REQ-13: step-by-step wiring checklist derives breadboard left/right rails from exact schematic wires", () => {
  // @spec REQ-13
  const spec = {
    mcu_component_code: "MCU_ESP32_DEVKIT_V1",
    connectivity_mode: "BLYNK",
    functions: [
      fn("Thu sào phơi đồ tự động khi trời mưa", ["SEN_RAIN"], "Cảm biến mưa phát hiện nước", ["ACT_SERVO_SG90", "DSP_LCD_1602_I2C"]),
    ],
    required_components_tally: [],
  };
  const hw = runHardwareRuleEngine({
    mcu: catalog.get("MCU_ESP32_DEVKIT_V1"),
    componentsMap: catalog,
    specCard: spec,
    ownedMap: new Map(),
  });
  assert.equal(hw.ok, true, hw.message_vi);

  const { wires, module_nodes: nodes, step_by_step_checklist: checklist } = hw.wiringView;
  const nodeSide = new Map(nodes.map((n) => [n.node_id, n.side]));
  const lcdNode = nodes.find((n) => n.component_code === "DSP_LCD_1602_I2C");
  assert.ok(lcdNode, "LCD node exists");
  assert.ok(lcdNode.side === "left" || lcdNode.side === "right", "module node carries precomputed schematic column side");

  const lcdGndWire = wires.find((w) => w.from_node === lcdNode.node_id && w.wire_role === "GND");
  assert.ok(lcdGndWire, "LCD GND wire exists");
  assert.equal(lcdGndWire.via_breadboard, true);
  assert.equal(lcdGndWire.breadboard_side, nodeSide.get(lcdNode.node_id));

  const lcdGndStep = checklist.find((s) => s.wire_id === lcdGndWire.wire_id);
  assert.ok(lcdGndStep, "LCD GND wire has matching checklist step");
  const expectedSideVi = lcdNode.side === "left" ? "breadboard trái" : "breadboard phải";
  assert.ok(
    lcdGndStep.instruction_vi.includes(`thanh -GND của ${expectedSideVi}`),
    `Expected checklist to reference '${expectedSideVi}', got: ${lcdGndStep.instruction_vi}`,
  );
  assert.ok(!/vào chân GND trên ESP32/.test(lcdGndStep.instruction_vi), "module GND checklist must not claim direct pin on ESP32 when wired via breadboard");

  for (const w of wires.filter((x) => classifyPowerTarget(x))) {
    const step = checklist.find((s) => s.wire_id === w.wire_id);
    assert.ok(step, `wire ${w.wire_id} should have checklist step`);
    assert.ok(w.schematic_to_label && w.checklist_target_vi, "wire stores unified breadboard route labels");
    assert.ok(step.instruction_vi.includes(w.checklist_target_vi), "checklist wording matches wire's unified target");
  }
});

test("REQ-14, REQ-15: firmware guides provide complete step-by-step beginner steps for Blynk, Supabase, and Offline", () => {
  // @spec REQ-14, REQ-15
  const functions = [
    fn("Thu sào phơi đồ tự động khi trời mưa", ["SEN_RAIN"], "Cảm biến mưa phát hiện nước", ["ACT_SERVO_SG90"]),
  ];
  const mcu = catalog.get("MCU_ESP32_DEVKIT_V1");
  for (const mode of ["BLYNK", "SUPABASE_WEB", "OFFLINE"]) {
    const hw = runHardwareRuleEngine({
      mcu,
      componentsMap: catalog,
      specCard: { mcu_component_code: mcu.component_code, connectivity_mode: mode, functions, required_components_tally: [] },
      ownedMap: new Map(),
    });
    assert.equal(hw.ok, true);
    const { firmware_ino_code, remote_setup_guide_md } = buildFirmware({ mcu, spec: hw.lockedSpec, pinConstants: hw.pinConstants });
    assert.ok(/Arduino IDE/.test(remote_setup_guide_md), `${mode}: mentions Arduino IDE library install`);
    assert.ok(/Tools > Board/.test(remote_setup_guide_md) && /Upload/.test(remote_setup_guide_md), `${mode}: includes board selection and upload steps`);
    if (mode === "BLYNK") {
      assert.ok(firmware_ino_code.includes('#define BLYNK_TEMPLATE_ID "TMPLxxxxxx"'));
      assert.ok(firmware_ino_code.includes('#define BLYNK_AUTH_TOKEN "your_token_here"'));
      assert.ok(
        /Tạo tài khoản Blynk/.test(remote_setup_guide_md) &&
          /Tạo Template/.test(remote_setup_guide_md) &&
          /Datastream \/ Virtual Pin/.test(remote_setup_guide_md) &&
          /Tạo Device/.test(remote_setup_guide_md) &&
          /BLYNK_TEMPLATE_ID/.test(remote_setup_guide_md) &&
          /WIFI_SSID/.test(remote_setup_guide_md),
        "Blynk guide covers account -> Template -> Datastream -> Device -> #define -> WiFi -> upload",
      );
    }
    if (mode === "SUPABASE_WEB") {
      assert.ok(/CREATE TABLE iot_telemetry/.test(remote_setup_guide_md) && /SUPABASE_URL/.test(remote_setup_guide_md) && /WIFI_SSID/.test(remote_setup_guide_md));
    }
  }
});

test("REQ-06, REQ-08: AI chat replies humanize catalog component codes to Vietnamese names without altering spec_card", async () => {
  // @spec REQ-06, REQ-08
  const raw = "Cần Cảm biến mưa (`SEN_RAIN`) nối ACT_SERVO_SG90 và dùng thêm PWR_EXT_5V_2A.";
  const cleaned = humanizeComponentCodesInText(raw, ROWS.iot_components);
  assert.ok(!/SEN_RAIN|ACT_SERVO_SG90|PWR_EXT_5V_2A/.test(cleaned), `Still has raw code: ${cleaned}`);
  assert.ok(/Cảm biến mưa/.test(cleaned) && /Servo SG90/.test(cleaned) && /Nguồn phụ/.test(cleaned));

  const res = await runGuidedChatTurn({
    user: { id: 1, role: "Sinh viên", full_name: "SV Test" },
    project: { id: 999, project_title: "Sào phơi đồ", mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "BLYNK" },
    message: "Tôi muốn dùng cảm biến mưa thu sào phơi và camera AI",
    activeComponents: ROWS.iot_components,
    ownedItems: [{ component_code: "SEN_RAIN", qty_owned: 1 }],
    currentSpec: { mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "BLYNK", functions: [] },
  });
  assert.ok(!/\b(?:SEN_|ACT_|DSP_|COM_|PWR_|MCU_)[A-Z0-9_]+\b/.test(res.assistant_reply_vi), `AI reply exposed raw code: ${res.assistant_reply_vi}`);
  assert.ok(res.updated_spec_card.functions.some((f) => f.input_component_codes.includes("SEN_RAIN")), "spec_card still keeps valid catalog codes");
});

test("REQ-01, REQ-16: self-signup records initial last_login_at and formats dates in Asia/Ho_Chi_Minh timezone", async () => {
  // @spec REQ-01, REQ-16
  const email = `signup-vn-${Date.now()}@demo.local`;
  const reg = await call("POST", "/auth/register", {
    student_code: mssv(),
    full_name: "SV Đăng Ký Mới",
    email,
    phone: "0901234567",
    password: "Password123",
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.body.user?.last_login_at, "register populates last_login_at immediately for S-12");

  const { date, dateIsoVn } = await import("../../frontend/src/lib/format.js");
  // 2026-12-16T18:00:00Z is already 2026-12-17 01:00 in Asia/Ho_Chi_Minh (+07:00)
  assert.equal(dateIsoVn("2026-12-16T18:00:00.000Z"), "2026-12-17");
  assert.equal(date("2026-12-16T18:00:00.000Z"), "17/12/2026");
});
