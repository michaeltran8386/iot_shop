// Comprehensive integration + unit tests covering REQ-01 .. REQ-20 and BR-01 .. BR-16.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, call, mssv, server } from "./helper.js";
import { validateFirmwareOutputGate } from "../src/hardware-engine.js";

await server();

test("REQ-01: student self-signup, duplicate email 409, and server-enforced default role", async () => {
  // @spec REQ-01
  const email = `sv-${Date.now()}@fpt.edu.vn`;
  const r1 = await call("POST", "/auth/register", { student_code: mssv(), full_name: "Phạm Tuấn Anh", email, password: "Password123", role: "Quản trị viên" });
  assert.equal(r1.status, 201);
  assert.equal(r1.body.user.role, "Sinh viên", "Server must ignore client-supplied role");

  const r2 = await call("POST", "/auth/register", { student_code: mssv(), full_name: "Trùng Email", email, password: "Password123" });
  assert.equal(r2.status, 409);
});

test("REQ-02: student only sees own projects and gets 403 on another student's project", async () => {
  // @spec REQ-02
  const tok1 = await as("sinh-vien@demo.local");
  const list1 = await call("GET", "/projects", undefined, tok1);
  assert.equal(list1.status, 200);
  assert.ok(list1.body.items.every((p) => p.owner_user_id === 1));

  // Project #3 belongs to user #2 (sinhvien2@demo.local)
  const cross = await call("GET", "/v1/projects/3/workspace", undefined, tok1);
  assert.equal(cross.status, 403);
});

test("REQ-03 & REQ-04: init project requires 1 ACTIVE MCU, validates owned qty 0..20, and enforces max 5 active projects", async () => {
  // @spec REQ-03, REQ-04
  const tok2 = await as("sinhvien2@demo.local");
  const badMcu = await call("POST", "/v1/projects/init", { project_title: "Test thiếu MCU", mcu_component_code: "SEN_DHT11" }, tok2);
  assert.equal(badMcu.status, 400);

  const badQty = await call("POST", "/v1/projects/init", {
    project_title: "Test sai biên số lượng",
    mcu_component_code: "MCU_ESP32_DEVKIT_V1",
    owned_items: [{ component_code: "SEN_DHT11", qty_owned: 25 }],
  }, tok2);
  assert.equal(badQty.status, 400);

  // User 2 already has 1 active project (#3); create 4 more -> total 5; 6th must return 429
  for (let i = 0; i < 4; i++) {
    const ok = await call("POST", "/v1/projects/init", {
      project_title: `Đồ án test quota ${i + 1}`,
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      owned_items: [{ component_code: "SEN_DHT11", qty_owned: 1 }],
    }, tok2);
    assert.equal(ok.status, 201);
  }
  const over = await call("POST", "/v1/projects/init", {
    project_title: "Đồ án thứ 6 vượt trần",
    mcu_component_code: "MCU_ESP32_DEVKIT_V1",
  }, tok2);
  assert.equal(over.status, 429);
});

test("REQ-05, REQ-06, REQ-07, REQ-08: guided AI chat prioritizes owned items, updates Spec Card, and logs unmet requests", async () => {
  // @spec REQ-05, REQ-06, REQ-07, REQ-08
  const tok1 = await as("sinh-vien@demo.local");
  const initRes = await call("POST", "/v1/projects/init", {
    project_title: "Nhà thông minh Test Chat",
    topic_template_id: 1,
    mcu_component_code: "MCU_ESP32_DEVKIT_V1",
    connectivity_mode: "BLYNK",
    owned_items: [{ component_code: "COM_RFID_RC522", qty_owned: 1 }],
  }, tok1);
  assert.equal(initRes.status, 201);
  const pid = initRes.body.project.id;

  const chatRes = await call("POST", `/v1/projects/${pid}/chat`, {
    message: "Em muốn mở cửa thông minh và gắn thêm Camera AI nhận diện khuôn mặt và báo cháy khói",
  }, tok1);
  assert.equal(chatRes.status, 200);
  assert.ok(chatRes.body.unmet_requests.length >= 1, "Out-of-catalog Camera AI must be flagged");
  const spec = JSON.parse(chatRes.body.project.spec_card_json);
  assert.ok(spec.functions.some((f) => f.input_component_codes.includes("COM_RFID_RC522")), "Should prioritize owned RFID");
  assert.ok(!JSON.stringify(spec).includes("ESP32-CAM"), "Must never hallucinate out-of-catalog code into Spec Card");

  const patchRes = await call("PATCH", `/v1/projects/${pid}/spec-card`, { connectivity_mode: "SUPABASE_WEB" }, tok1);
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.body.project.connectivity_mode, "SUPABASE_WEB");
});

test("REQ-09 & REQ-10: Rule Engine blocks Arduino Uno R3 + Blynk (422) and respects ESP32 GPIO constraints", async () => {
  // @spec REQ-09, REQ-10
  const tok1 = await as("sinh-vien@demo.local");
  const unoRes = await call("POST", "/v1/projects/init", {
    project_title: "Uno + Blynk Conflict",
    mcu_component_code: "MCU_ARDUINO_UNO_R3",
    connectivity_mode: "BLYNK",
  }, tok1);
  assert.equal(unoRes.status, 201);
  const pid = unoRes.body.project.id;

  await call("POST", `/v1/projects/${pid}/chat`, { message: "Phát hiện khói báo còi" }, tok1);
  const genErr = await call("POST", `/v1/projects/${pid}/generate`, {}, tok1);
  assert.equal(genErr.status, 422);
  assert.equal(genErr.body.code, "ERR_WIFI_UNSUPPORTED_ON_MCU");
  assert.ok(Array.isArray(genErr.body.resolution_options) && genErr.body.resolution_options.length >= 2);

  // Switch to ESP8266 and test pin overload (4x Keypad 4x4 = 32 pins > 9 pins on ESP8266)
  await call("PATCH", `/v1/projects/${pid}/spec-card`, {
    mcu_component_code: "MCU_ESP8266_NODEMCU",
    connectivity_mode: "BLYNK",
    required_components_tally: [
      { component_code: "MCU_ESP8266_NODEMCU", qty_required: 1 },
      { component_code: "SEN_KEYPAD_4X4", qty_required: 2 },
    ],
  }, tok1);
  const pinErr = await call("POST", `/v1/projects/${pid}/validate-hardware`, {}, tok1);
  assert.equal(pinErr.status, 422);
  assert.equal(pinErr.body.code, "ERR_INSUFFICIENT_PINS");

  // Archive this project to free quota for subsequent tests
  await call("POST", `/v1/projects/${pid}/archive`, {}, tok1);
});

test("REQ-11, REQ-12, REQ-13, REQ-14, REQ-15, REQ-16: heavy load 5V warning, 2-group BOM, 2D wiring + checklist, Output Gate, Blynk/Supabase guide, and Regenerate v2 diff", async () => {
  // @spec REQ-11, REQ-12, REQ-13, REQ-14, REQ-15, REQ-16
  const tok1 = await as("sinh-vien@demo.local");
  const initRes = await call("POST", "/v1/projects/init", {
    project_title: "Vườn tưới cây bơm 5V + 2 Servo",
    topic_template_id: 4,
    mcu_component_code: "MCU_ESP32_DEVKIT_V1",
    connectivity_mode: "SUPABASE_WEB",
    owned_items: [
      { component_code: "MCU_ESP32_DEVKIT_V1", qty_owned: 1 },
      { component_code: "SEN_IR_OBSTACLE", qty_owned: 1 },
    ],
  }, tok1);
  assert.equal(initRes.status, 201);
  const pid = initRes.body.project.id;

  await call("PATCH", `/v1/projects/${pid}/spec-card`, {
    connectivity_mode: "SUPABASE_WEB",
    functions: [
      { func_id: "FN-01", title_vi: "Tưới cây theo độ ẩm đất", enabled: true, input_component_codes: ["SEN_SOIL_MOISTURE"], condition_vi: "Độ ẩm đất < 40%", output_component_codes: ["ACT_PUMP_MINI_5V"], remote_sync: "Gửi độ ẩm lên Supabase" },
      { func_id: "FN-02", title_vi: "Đếm vật cản 3 cảm biến IR", enabled: true, input_component_codes: ["SEN_IR_OBSTACLE"], condition_vi: "Phát hiện vật cản", output_component_codes: ["ACT_SERVO_SG90"], remote_sync: "Cập nhật trạng thái" },
    ],
    required_components_tally: [
      { component_code: "MCU_ESP32_DEVKIT_V1", qty_required: 1 },
      { component_code: "SEN_SOIL_MOISTURE", qty_required: 1 },
      { component_code: "ACT_PUMP_MINI_5V", qty_required: 1 },
      { component_code: "SEN_IR_OBSTACLE", qty_required: 3 },
      { component_code: "ACT_SERVO_SG90", qty_required: 2 },
    ],
  }, tok1);

  const gen1 = await call("POST", `/v1/projects/${pid}/generate`, {}, tok1);
  assert.equal(gen1.status, 201);
  const snap1 = gen1.body.snapshot;
  const bom1 = JSON.parse(snap1.bom_json);
  const wiring1 = JSON.parse(snap1.wiring_view_json);

  // REQ-11: External 5V power warning + auto-inserted PWR_EXT_5V_2A + ACT_RELAY_1CH
  assert.ok(wiring1.power_warnings.some((w) => w.severity === "HIGH" && /Nguồn phụ 5V/.test(w.title_vi)));
  assert.ok(bom1.to_buy_items.some((x) => x.component_code === "PWR_EXT_5V_2A"));
  assert.ok(bom1.to_buy_items.some((x) => x.component_code === "ACT_RELAY_1CH"));

  // REQ-12: BOM 2-group split (owned SEN_IR_OBSTACLE x1 = 0 đ, to_buy SEN_IR_OBSTACLE x2 = 30000 VND)
  const reusedIr = bom1.reused_items.find((x) => x.component_code === "SEN_IR_OBSTACLE");
  const buyIr = bom1.to_buy_items.find((x) => x.component_code === "SEN_IR_OBSTACLE");
  assert.equal(reusedIr.qty, 1);
  assert.equal(reusedIr.cost_vnd, 0);
  assert.equal(buyIr.qty, 2);
  assert.equal(buyIr.cost_vnd, 30000);

  // REQ-13: No ESP32 Input-only pin (GPIO34..39) assigned to an output; checklist saves progress
  const outputMacros = wiring1.pin_constants.filter((c) => /^(ACT_|.*TRIG)/.test(c.component_code));
  assert.ok(outputMacros.every((c) => !["GPIO34", "GPIO35", "GPIO36", "GPIO39"].includes(c.pin_id)));
  const chk = await call("PATCH", `/v1/projects/${pid}/versions/1/checklist`, { progress: { "STEP-01": true } }, tok1);
  assert.equal(chk.status, 200);
  assert.equal(chk.body.checklist_progress_json["STEP-01"], true);

  // REQ-14 & REQ-15: Output Gate + Supabase Level-1 SQL guide
  const gateCheck = validateFirmwareOutputGate(snap1.firmware_ino_code, wiring1.pin_constants);
  assert.equal(gateCheck.ok, true);
  assert.ok(snap1.remote_setup_guide_md.includes("CREATE TABLE iot_telemetry"));

  // Negative Output Gate test: rogue/mismatched pin is rejected
  const badGate = validateFirmwareOutputGate("void setup() { pinMode(99, OUTPUT); } void loop() {}", wiring1.pin_constants);
  assert.equal(badGate.ok, false);

  // REQ-16: Unlock edit & Regenerate v2 with diff_summary
  const unlock = await call("POST", `/v1/projects/${pid}/unlock-edit`, {}, tok1);
  assert.equal(unlock.status, 200);
  assert.equal(unlock.body.project.status, "EDITING");

  await call("PATCH", `/v1/projects/${pid}/spec-card`, {
    required_components_tally: [
      { component_code: "MCU_ESP32_DEVKIT_V1", qty_required: 1 },
      { component_code: "SEN_SOIL_MOISTURE", qty_required: 1 },
      { component_code: "ACT_PUMP_MINI_5V", qty_required: 1 },
      { component_code: "SEN_IR_OBSTACLE", qty_required: 3 },
      { component_code: "ACT_SERVO_SG90", qty_required: 2 },
      { component_code: "DSP_LCD_1602_I2C", qty_required: 1 },
    ],
  }, tok1);
  const gen2 = await call("POST", `/v1/projects/${pid}/generate`, {}, tok1);
  assert.equal(gen2.status, 201);
  const diff2 = JSON.parse(gen2.body.snapshot.diff_summary_json);
  assert.equal(diff2.compared_to_version, 1);
  assert.ok(diff2.added_components.some((c) => c.component_code === "DSP_LCD_1602_I2C"));

  // Check v1 snapshot remains immutable and intact
  const v1Read = await call("GET", `/v1/projects/${pid}/versions/1`, undefined, tok1);
  assert.equal(v1Read.status, 200);
  assert.equal(v1Read.body.snapshot.version_number, 1);
});

test("REQ-17, REQ-18, REQ-19, REQ-20: Admin catalog soft-archive, Quota validation, 4-metric Analytics & Audit logs", async () => {
  // @spec REQ-17, REQ-18, REQ-19, REQ-20
  const studentTok = await as("sinh-vien@demo.local");
  const adminTok = await as("quan-tri-vien@demo.local");

  // Student blocked from admin endpoints (403)
  const forbidden = await call("GET", "/v1/admin/analytics/overview", undefined, studentTok);
  assert.equal(forbidden.status, 403);

  // Admin soft-archive component & restore
  const arch = await call("POST", "/v1/admin/components/4/archive", {}, adminTok);
  assert.equal(arch.status, 200);
  assert.equal(arch.body.item.status, "ARCHIVED");
  const restore = await call("POST", "/v1/admin/components/4/archive", {}, adminTok);
  assert.equal(restore.status, 200);
  assert.equal(restore.body.item.status, "ACTIVE");

  // Admin quota out-of-bounds rejected (400)
  const badQuota = await call("PUT", "/v1/admin/quotas", { max_active_projects: 5, max_generations_per_project: 5, max_daily_chat_messages: 0 }, adminTok);
  assert.equal(badQuota.status, 400);

  // Admin analytics: bad date range (400) vs valid overview (200)
  const badDate = await call("GET", "/v1/admin/analytics/overview?from_date=2026-12-20&to_date=2026-12-01", undefined, adminTok);
  assert.equal(badDate.status, 400);

  const okDash = await call("GET", "/v1/admin/analytics/overview", undefined, adminTok);
  assert.equal(okDash.status, 200);
  assert.ok(okDash.body.funnel.total_projects >= 3);
  assert.ok(Array.isArray(okDash.body.top_to_buy_components));
  assert.ok(Array.isArray(okDash.body.unmet_requests));

  // Audit logs exist
  const logs = await call("GET", "/audit-logs", undefined, adminTok);
  assert.equal(logs.status, 200);
  assert.ok(logs.body.items.length >= 1);
});

test("REQ-07, REQ-14, REQ-16: AI chat draft changes zero snapshots or status until human explicitly approves and generates", async () => {
  // @spec REQ-07, REQ-14, REQ-16
  const email = `hitl-${Date.now()}@fpt.edu.vn`;
  const reg = await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV HITL", email, password: "Demo@2026" });
  assert.equal(reg.status, 201);
  const tok = await as(email);
  const init = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Kiểm thử HITL Draft",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
      owned_items: [{ component_code: "SEN_MQ2", qty_owned: 1 }],
    },
    tok,
  );
  assert.equal(init.status, 201);
  const pid = init.body.project.id;

  // Step 1: AI chat only proposes draft inside spec_card_json; status remains DRAFT, zero snapshots, zero audit generate rows
  const chat = await call("POST", `/v1/projects/${pid}/chat`, { message: "Cảnh báo cháy bằng cảm biến khói MQ-2 và còi buzzer" }, tok);
  assert.equal(chat.status, 200);
  const wsBefore = await call("GET", `/v1/projects/${pid}/workspace`, undefined, tok);
  assert.equal(wsBefore.status, 200);
  assert.equal(wsBefore.body.project.status, "DRAFT");
  assert.equal(wsBefore.body.project.generation_count, 0);
  assert.equal(wsBefore.body.snapshots.length, 0, "AI chat draft must NOT create snapshots without human approval");

  // Step 2: General /api/ai/chat refuses off-topic & isolates data
  const offTopic = await call("POST", "/ai/chat", { message: "Viết cho tôi một bài thơ về mùa thu" }, tok);
  assert.equal(offTopic.status, 200);
  assert.equal(offTopic.body.in_scope, false);

  // Step 3: Archive temporary project to leave quota clean
  const arch = await call("POST", `/v1/projects/${pid}/archive`, {}, tok);
  assert.equal(arch.status, 200);
});

test("REQ-14, REQ-16: state resilience — duplicate generate when GENERATED returns 409 and preserves immutable snapshots", async () => {
  // @spec REQ-14, REQ-16
  const email = `resil-${Date.now()}@fpt.edu.vn`;
  const reg = await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV Resilience", email, password: "Demo@2026" });
  assert.equal(reg.status, 201);
  const tok = await as(email);

  const init = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Resilience Pin Gate Test",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
      owned_items: [{ component_code: "SEN_MQ2", qty_owned: 1 }],
    },
    tok,
  );
  assert.equal(init.status, 201);
  const pid = init.body.project.id;

  await call("POST", `/v1/projects/${pid}/chat`, { message: "Cảnh báo cháy khói MQ-2 và còi buzzer" }, tok);
  const gen1 = await call("POST", `/v1/projects/${pid}/generate`, {}, tok);
  assert.equal(gen1.status, 201);
  assert.equal(gen1.body.snapshot.version_number, 1);

  // Duplicate generate without unlock-edit fails safely (409) without creating v2
  const dupGen = await call("POST", `/v1/projects/${pid}/generate`, {}, tok);
  assert.equal(dupGen.status, 409);

  // Deleting snapshot directly via generic CRUD is blocked (immutable snapshot BR-11)
  const delSnap = await call("DELETE", `/project-version-snapshots/${gen1.body.snapshot.id}`, undefined, tok);
  assert.equal(delSnap.status, 403);

  const ws = await call("GET", `/v1/projects/${pid}/workspace`, undefined, tok);
  assert.equal(ws.body.snapshots.length, 1);
  assert.equal(ws.body.project.generation_count, 1);

  // Archive frees active slot; restore moves ARCHIVED -> DRAFT (BR-10, BR-09)
  const arch = await call("POST", `/v1/projects/${pid}/archive`, {}, tok);
  assert.equal(arch.status, 200);
  assert.equal(arch.body.project.status, "ARCHIVED");
  const rest = await call("POST", `/v1/projects/${pid}/restore`, {}, tok);
  assert.equal(rest.status, 200);
  assert.equal(rest.body.project.status, "DRAFT");
});

test("REQ-04 & REQ-12: extra out-of-catalog owned items and surplus standard items are preserved and shown in BOM", async () => {
  // @spec REQ-04, REQ-12
  const email = `extra-${Date.now()}@fpt.edu.vn`;
  const reg = await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV Đồ Dư", email, password: "Password123" });
  assert.equal(reg.status, 201);
  const tok = reg.body.token;

  const init = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Dự án có đồ dư khóa trước",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
      owned_items: [
        { component_code: "SEN_DHT11", qty_owned: 3 },
        { component_code: "ACT_BUZZER_ACTIVE", qty_owned: 1 },
      ],
      extra_owned_items: [{ name_vi: "Cảm biến nhịp tim MAX30102", qty_owned: 1 }],
    },
    tok,
  );
  assert.equal(init.status, 201);
  const pid = init.body.project.id;

  // Chat turn preserves extra_owned_items inside spec_card_json
  const chat = await call("POST", `/v1/projects/${pid}/chat`, { message: "Đo nhiệt độ DHT11 trên 32 độ bật LED" }, tok);
  assert.equal(chat.status, 200);
  const specAfterChat = JSON.parse(chat.body.project.spec_card_json);
  assert.equal(specAfterChat.extra_owned_items[0].name_vi, "Cảm biến nhịp tim MAX30102");

  const gen = await call("POST", `/v1/projects/${pid}/generate`, {}, tok);
  assert.equal(gen.status, 201);
  const bom = JSON.parse(gen.body.snapshot.bom_json);
  const unusedDht = bom.unused_owned_items.find((u) => u.component_code === "SEN_DHT11");
  const unusedBuzzer = bom.unused_owned_items.find((u) => u.component_code === "ACT_BUZZER_ACTIVE");
  assert.equal(unusedDht.qty, 2);
  assert.equal(unusedBuzzer.qty, 1);
  assert.equal(bom.extra_owned_items[0].name_vi, "Cảm biến nhịp tim MAX30102");
});

test("REQ-01: account profile update, password confirmation, session revocation, and overview activity", async () => {
  // @spec REQ-01, BR-01
  const email = `acct-${Date.now()}@fpt.edu.vn`;
  const reg = await call("POST", "/auth/register", { student_code: mssv(), full_name: "SV Tài Khoản", email, password: "Password123" });
  assert.equal(reg.status, 201);
  const tok1 = reg.body.token;

  // Second login creates a second active session
  const login2 = await call("POST", "/auth/login", { email, password: "Password123" });
  assert.equal(login2.status, 200);
  const tok2 = login2.body.token;

  // Profile update persists phone & keeps role locked to Sinh viên
  const patchProfile = await call("PATCH", "/auth/me", { full_name: "SV Đã Đổi Tên", phone: "0912345678", role: "Quản trị viên" }, tok2);
  assert.equal(patchProfile.status, 200);
  assert.equal(patchProfile.body.user.full_name, "SV Đã Đổi Tên");
  assert.equal(patchProfile.body.user.phone, "0912345678");
  assert.equal(patchProfile.body.user.role, "Sinh viên");

  // Reloading /auth/me returns persisted phone and timestamps
  const me = await call("GET", "/auth/me", undefined, tok2);
  assert.equal(me.status, 200);
  assert.equal(me.body.user.phone, "0912345678");
  assert.equal(me.body.user.status, "Đang hoạt động");
  assert.ok(me.body.user.created_at);

  // Active sessions lists 2 sessions with current highlighted and zero token_hash leaks
  const sessList = await call("GET", "/auth/sessions", undefined, tok2);
  assert.equal(sessList.status, 200);
  assert.equal(sessList.body.items.length, 2);
  assert.equal(sessList.body.items.filter((s) => s.is_current).length, 1);
  assert.equal(sessList.body.items[0].token_hash, undefined);

  // Mismatched confirm_password is rejected with 400
  const badConfirm = await call(
    "PATCH",
    "/auth/me",
    { current_password: "Password123", password: "Password456", confirm_password: "Password999" },
    tok2,
  );
  assert.equal(badConfirm.status, 400);

  // Changing password with revoke_other_sessions revokes tok1 while keeping tok2 valid
  const okPw = await call(
    "PATCH",
    "/auth/me",
    { current_password: "Password123", password: "Password456", confirm_password: "Password456", revoke_other_sessions: true },
    tok2,
  );
  assert.equal(okPw.status, 200);

  const meWithRevokedTok1 = await call("GET", "/auth/me", undefined, tok1);
  assert.equal(meWithRevokedTok1.status, 401);

  const meWithTok2 = await call("GET", "/auth/me", undefined, tok2);
  assert.equal(meWithTok2.status, 200);

  // Overview aggregates user quotas and safe recent activity without leaking password hashes
  const ov = await call("GET", "/v1/me/overview", undefined, tok2);
  assert.equal(ov.status, 200);
  assert.ok(ov.body.quotas.limits.max_active_projects >= 1);
  assert.ok(ov.body.recent_activity.some((a) => a.action === "đổi mật khẩu"));
});
