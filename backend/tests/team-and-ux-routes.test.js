// Integration tests for WP-2: project rename, hardware metrics, team collaboration (project_members), lab-kit endpoint, and admin unmet-request reopen.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, call, mssv, server } from "./helper.js";

await server();

let seq = 0;
async function registerStudent(namePrefix = "SV Nhóm") {
  const idx = ++seq;
  const code = mssv();
  const email = `wp2-sv-${Date.now()}-${idx}@fpt.edu.vn`;
  const r = await call("POST", "/auth/register", {
    full_name: `${namePrefix} ${idx}`,
    email,
    password: "Password123",
    student_code: code,
  });
  assert.equal(r.status, 201, r.body?.error);
  return { token: r.body.token, user: r.body.user, email, studentCode: code };
}

test("WP-2: rename project title in DRAFT and GENERATED without altering status or generation_count, plus owned-items title", async () => {
  const owner = await registerStudent("Chủ Đồ Án");
  const initRes = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Tên ban đầu DRAFT",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
      owned_items: [{ component_code: "SEN_DHT11", qty_owned: 1 }],
    },
    owner.token,
  );
  assert.equal(initRes.status, 201);
  const pid = initRes.body.project.id;

  const badRename = await call("PATCH", `/v1/projects/${pid}/title`, { project_title: "A" }, owner.token);
  assert.equal(badRename.status, 400);

  const renameDraft = await call("PATCH", `/v1/projects/${pid}/title`, { project_title: "Tên mới trong DRAFT" }, owner.token);
  assert.equal(renameDraft.status, 200);
  assert.equal(renameDraft.body.project.project_title, "Tên mới trong DRAFT");
  assert.equal(renameDraft.body.project.status, "DRAFT");
  assert.equal(renameDraft.body.project.generation_count, 0);

  const ownedRename = await call(
    "PUT",
    `/v1/projects/${pid}/owned-items`,
    {
      project_title: "Tên cập nhật qua owned-items",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      items: [{ component_code: "SEN_DHT11", qty_owned: 1 }],
    },
    owner.token,
  );
  assert.equal(ownedRename.status, 200);

  // Add a function and generate v1
  const patchSpec = await call(
    "PATCH",
    `/v1/projects/${pid}/spec-card`,
    {
      functions: [
        {
          func_id: "F1",
          title_vi: "Đo nhiệt độ độ ẩm bật còi",
          enabled: true,
          input_component_codes: ["SEN_DHT11"],
          condition_vi: "Nhiệt độ > 35°C",
          output_component_codes: ["ACT_BUZZER_ACTIVE"],
        },
      ],
    },
    owner.token,
  );
  assert.equal(patchSpec.status, 200);

  const genRes = await call("POST", `/v1/projects/${pid}/generate`, {}, owner.token);
  assert.equal(genRes.status, 201);
  assert.equal(genRes.body.project.status, "GENERATED");
  assert.equal(genRes.body.project.generation_count, 1);

  const renameGenerated = await call("PATCH", `/v1/projects/${pid}/title`, { project_title: "Tên mới sau khi GENERATED" }, owner.token);
  assert.equal(renameGenerated.status, 200);
  assert.equal(renameGenerated.body.project.project_title, "Tên mới sau khi GENERATED");
  assert.equal(renameGenerated.body.project.status, "GENERATED");
  assert.equal(renameGenerated.body.project.generation_count, 1);
});

test("WP-2: validate-hardware returns live hardware metrics (GPIO, rail mA, external 5V, BOM costs)", async () => {
  const owner = await registerStudent("Metrics");
  const initRes = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Test Hardware Metrics",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
      owned_items: [{ component_code: "SEN_DHT11", qty_owned: 1 }],
    },
    owner.token,
  );
  assert.equal(initRes.status, 201);
  const pid = initRes.body.project.id;

  await call(
    "PATCH",
    `/v1/projects/${pid}/spec-card`,
    {
      functions: [
        {
          func_id: "F1",
          title_vi: "Tưới cây tự động",
          enabled: true,
          input_component_codes: ["SEN_DHT11"],
          condition_vi: "Độ ẩm < 40%",
          output_component_codes: ["ACT_SERVO_SG90"],
        },
      ],
    },
    owner.token,
  );

  const valRes = await call("POST", `/v1/projects/${pid}/validate-hardware`, {}, owner.token);
  assert.equal(valRes.status, 200);
  assert.equal(valRes.body.ok, true);
  assert.ok(valRes.body.metrics, "metrics object is returned");
  assert.equal(typeof valRes.body.metrics.gpio_used, "number");
  assert.ok(valRes.body.metrics.gpio_used >= 2);
  assert.equal(typeof valRes.body.metrics.gpio_safe_total, "number");
  assert.ok(valRes.body.metrics.gpio_safe_total >= valRes.body.metrics.gpio_used);
  assert.equal(typeof valRes.body.metrics.board_rail_ma, "number");
  assert.equal(typeof valRes.body.metrics.board_rail_limit_ma, "number");
  assert.ok(valRes.body.metrics.board_rail_limit_ma > 0);
  assert.equal(valRes.body.metrics.external_5v_required, true);
  assert.equal(typeof valRes.body.metrics.total_additional_cost_vnd, "number");
  assert.equal(typeof valRes.body.metrics.total_saved_vnd, "number");
});

test("WP-2: team collaboration via email & MSSV, role permissions (VIEWER/EDITOR/OWNER), lab-kit, and BR-01 isolation", async () => {
  const owner = await registerStudent("Trưởng Nhóm");
  const viewer = await registerStudent("Thành Viên Xem");
  const editor = await registerStudent("Thành Viên Sửa");
  const outsider = await registerStudent("Người Ngoài");

  const initRes = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Đồ án Nhóm IOT102",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "BLYNK",
      owned_items: [{ component_code: "SEN_DHT11", qty_owned: 1 }],
    },
    owner.token,
  );
  assert.equal(initRes.status, 201);
  const pid = initRes.body.project.id;

  // Prepare spec & generate v1 while DRAFT
  await call(
    "PATCH",
    `/v1/projects/${pid}/spec-card`,
    {
      functions: [
        {
          func_id: "F1",
          title_vi: "Cảnh báo nhiệt độ cao",
          enabled: true,
          input_component_codes: ["SEN_DHT11"],
          condition_vi: "Nhiệt độ > 33°C",
          output_component_codes: ["ACT_LED_MODULE"],
        },
      ],
    },
    owner.token,
  );
  const genRes = await call("POST", `/v1/projects/${pid}/generate`, {}, owner.token);
  assert.equal(genRes.status, 201);

  // Invite VIEWER by email
  const invViewer = await call("POST", `/v1/projects/${pid}/members`, { identifier: viewer.email, member_role: "VIEWER" }, owner.token);
  assert.equal(invViewer.status, 201);
  assert.equal(invViewer.body.member.member_role, "VIEWER");
  assert.equal(invViewer.body.member.user_id, viewer.user.id);

  // Invite EDITOR by MSSV (lowercase input should still resolve uppercase student_code)
  const invEditor = await call(
    "POST",
    `/v1/projects/${pid}/members`,
    { identifier: editor.studentCode.toLowerCase(), member_role: "EDITOR" },
    owner.token,
  );
  assert.equal(invEditor.status, 201);
  assert.equal(invEditor.body.member.member_role, "EDITOR");
  assert.equal(invEditor.body.member.student_code, editor.studentCode);

  // VIEWER checks shared-with-me, workspace, lab-kit, members, validate-hardware, and checklist
  const sharedRes = await call("GET", "/v1/projects/shared-with-me", undefined, viewer.token);
  assert.equal(sharedRes.status, 200);
  assert.ok(sharedRes.body.items.some((it) => it.id === pid && it.member_role === "VIEWER"));

  const wsViewer = await call("GET", `/v1/projects/${pid}/workspace`, undefined, viewer.token);
  assert.equal(wsViewer.status, 200);
  assert.equal(wsViewer.body.access_role, "VIEWER");

  const kitRes = await call("GET", `/v1/projects/${pid}/versions/1/lab-kit`, undefined, viewer.token);
  assert.equal(kitRes.status, 200);
  assert.ok(kitRes.body.arduino_setup);
  assert.equal(typeof kitRes.body.diagnostic_ino, "string");
  assert.ok(kitRes.body.diagnostic_ino.includes("void setup()"));
  assert.ok(Array.isArray(kitRes.body.defense_qa) && kitRes.body.defense_qa.length > 0);
  assert.ok(Array.isArray(kitRes.body.troubleshooting) && kitRes.body.troubleshooting.length > 0);
  assert.ok(kitRes.body.wokwi?.diagram_json);

  const memViewer = await call("GET", `/v1/projects/${pid}/members`, undefined, viewer.token);
  assert.equal(memViewer.status, 200);
  assert.equal(memViewer.body.owner.id, owner.user.id);
  assert.equal(memViewer.body.items.length, 2);

  const ckRes = await call("PATCH", `/v1/projects/${pid}/versions/1/checklist`, { progress: { "STEP-01": true } }, viewer.token);
  assert.equal(ckRes.status, 200);
  assert.equal(ckRes.body.checklist_progress_json["STEP-01"], true);

  // VIEWER is blocked from EDIT & OWNER actions
  const viewerChat = await call("POST", `/v1/projects/${pid}/chat`, { message: "Thêm cảm biến" }, viewer.token);
  assert.equal(viewerChat.status, 403);
  const viewerArchive = await call("POST", `/v1/projects/${pid}/archive`, {}, viewer.token);
  assert.equal(viewerArchive.status, 403);

  // Unlock edit as OWNER so EDITOR can edit spec-card
  assert.equal((await call("POST", `/v1/projects/${pid}/unlock-edit`, {}, owner.token)).status, 200);
  const editorPatch = await call("PATCH", `/v1/projects/${pid}/spec-card`, { connectivity_mode: "SUPABASE_WEB" }, editor.token);
  assert.equal(editorPatch.status, 200);
  assert.equal(editorPatch.body.project.connectivity_mode, "SUPABASE_WEB");

  // EDITOR cannot rename or archive (OWNER-only)
  assert.equal((await call("PATCH", `/v1/projects/${pid}/title`, { project_title: "Editor rename" }, editor.token)).status, 403);
  assert.equal((await call("POST", `/v1/projects/${pid}/archive`, {}, editor.token)).status, 403);

  // Uninvited 3rd student still receives 403 BR-01
  const outWs = await call("GET", `/v1/projects/${pid}/workspace`, undefined, outsider.token);
  assert.equal(outWs.status, 403);
  assert.match(outWs.body.error, /BR-01/);
  assert.equal((await call("GET", `/v1/projects/${pid}/versions/1/lab-kit`, undefined, outsider.token)).status, 403);

  // Max 6 collaborators check (currently 2, add 4 more -> ok, 7th -> 400)
  for (let i = 0; i < 4; i++) {
    const extra = await registerStudent("Extra");
    const addOk = await call("POST", `/v1/projects/${pid}/members`, { identifier: extra.email, member_role: "VIEWER" }, owner.token);
    assert.equal(addOk.status, 201);
  }
  const seventh = await registerStudent("Seventh");
  const overLimit = await call("POST", `/v1/projects/${pid}/members`, { identifier: seventh.email, member_role: "VIEWER" }, owner.token);
  assert.equal(overLimit.status, 400);

  // Viewer cannot delete another member, but can leave themselves
  assert.equal((await call("DELETE", `/v1/projects/${pid}/members/${editor.user.id}`, undefined, viewer.token)).status, 403);
  assert.equal((await call("DELETE", `/v1/projects/${pid}/members/${viewer.user.id}`, undefined, viewer.token)).status, 200);
  assert.equal((await call("GET", `/v1/projects/${pid}/workspace`, undefined, viewer.token)).status, 403);
});

test("WP-2: admin can resolve and reopen an unmet component request back to OPEN", async () => {
  const student = await registerStudent("Unmet");
  const initRes = await call(
    "POST",
    "/v1/projects/init",
    {
      project_title: "Test Unmet Reopen",
      mcu_component_code: "MCU_ESP32_DEVKIT_V1",
      connectivity_mode: "OFFLINE",
    },
    student.token,
  );
  assert.equal(initRes.status, 201);
  const pid = initRes.body.project.id;

  const chatRes = await call("POST", `/v1/projects/${pid}/chat`, { message: "Em muốn gắn thêm Camera AI ESP32-CAM" }, student.token);
  assert.equal(chatRes.status, 200);
  assert.ok(chatRes.body.unmet_requests.length >= 1);

  const adminToken = await as("Quản trị viên");
  const overview = await call("GET", "/v1/admin/analytics/overview", undefined, adminToken);
  assert.equal(overview.status, 200);
  const reqRow = overview.body.unmet_requests.find((u) => u.project_id === pid);
  assert.ok(reqRow, "unmet request created for project");

  const closeRes = await call("PATCH", `/v1/admin/unmet-requests/${reqRow.id}`, { resolution_status: "WONT_SUPPORT" }, adminToken);
  assert.equal(closeRes.status, 200);
  assert.equal(closeRes.body.item.resolution_status, "WONT_SUPPORT");

  const reopenRes = await call("PATCH", `/v1/admin/unmet-requests/${reqRow.id}`, { resolution_status: "OPEN" }, adminToken);
  assert.equal(reopenRes.status, 200);
  assert.equal(reopenRes.body.item.resolution_status, "OPEN");
});
