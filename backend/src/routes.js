// Custom domain routes for IOT102 Studio (/api/v1/*) + notifications + AI routes.
import { Router } from "express";
import { ai } from "./ai.js";
import { audit } from "./audit.js";
import { requireRole } from "./auth.js";
import { applyComponentOverride, mergeComponentsCatalog } from "./component-overrides.js";
import { all, get, insert, insertUniqueSnapshot, run, tx, update } from "./db.js";
import { HttpError, h } from "./errors.js";
import { runHardwareRuleEngine } from "./hardware-engine.js";
import { generateFirmwareWithOutputGate, runGuidedChatTurn } from "./iot-ai.js";
import {
  buildArduinoSetupKit,
  buildDefenseQa,
  buildDiagnosticSketch,
  buildTroubleshootingGuide,
  buildWokwiProject,
} from "./lab-companion.js";
import { MODEL } from "./model.gen.js";
import { assertStudentCode } from "./student-identity.js";
import { getSiteTheme, updateSiteTheme } from "./theme-service.js";

export const routes = Router();
routes.use("/ai", ai);

routes.get(
  "/me/notifications",
  h(async (req, res) => {
    if (!MODEL.notifications) return res.json({ items: [], unread: 0 });
    const items = await all("SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30", req.user.id);
    res.json({ items, unread: items.filter((x) => !x.read_at).length });
  }),
);
routes.post(
  "/me/notifications/:id/read",
  h(async (req, res) => {
    if (!MODEL.notifications) return res.json({ ok: true });
    const n = await get("SELECT * FROM notifications WHERE id = ? AND user_id = ?", Number(req.params.id), req.user.id);
    if (!n) throw new HttpError(404, "Không có thông báo này");
    await update("notifications", n.id, { read_at: new Date().toISOString() });
    res.json({ ok: true });
  }),
);

const parseJson = (v, fb = {}) => {
  if (v && typeof v === "object") return v;
  try {
    return JSON.parse(String(v ?? "")) ?? fb;
  } catch {
    return fb;
  }
};

function normalizeExtraOwnedItems(raw) {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 20) throw new HttpError(400, "Tối đa 20 loại linh kiện ngoài danh sách (BR-09)");
  const out = [];
  const seen = new Set();
  for (const it of raw) {
    const name = String(it?.name_vi ?? "").trim();
    if (!name) continue;
    if (name.length < 2 || name.length > 120) {
      throw new HttpError(400, "Tên linh kiện ngoài danh sách phải từ 2 đến 120 ký tự");
    }
    const qty = Number(it?.qty_owned ?? 1);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
      throw new HttpError(400, `Số lượng linh kiện ngoài danh sách (${name}) phải từ 1 đến 20 (BR-09)`);
    }
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name_vi: name, qty_owned: qty });
  }
  return out;
}

const getQuota = async () =>
  (await get("SELECT * FROM system_quotas WHERE id = 1")) ?? {
    max_active_projects: 5,
    max_generations_per_project: 5,
    max_daily_chat_messages: 40,
  };

function todayVnIsoRange() {
  const vnDate = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
  const startUtc = new Date(`${vnDate}T00:00:00+07:00`).toISOString();
  const endUtc = new Date(`${vnDate}T23:59:59.999+07:00`).toISOString();
  return { startUtc, endUtc };
}

async function assertProjectAccess(projectId, user, level = "OWNER") {
  const p = await get("SELECT * FROM projects WHERE id = ?", Number(projectId));
  if (!p) throw new HttpError(404, "Không tìm thấy đồ án IOT102");
  if (user.role === "Quản trị viên" || p.owner_user_id === user.id) {
    p.access_role = "OWNER";
    return p;
  }
  const mem = await get("SELECT member_role FROM project_members WHERE project_id = ? AND user_id = ?", p.id, user.id);
  if (!mem) {
    await audit(user, "truy cập trái phép đồ án", "projects", p.id, null, null, "Bị từ chối");
    throw new HttpError(403, "Bạn không có quyền truy cập đồ án của sinh viên khác (BR-01)");
  }
  if (level === "OWNER") {
    throw new HttpError(403, "Chỉ chủ đồ án mới thực hiện được thao tác này");
  }
  if (level === "EDIT" && mem.member_role !== "EDITOR") {
    throw new HttpError(403, "Bạn đang ở quyền Xem & Cắm mạch, không thể sửa phương án");
  }
  p.access_role = mem.member_role;
  return p;
}

async function buildComponentsMap() {
  const list = mergeComponentsCatalog(await all("SELECT * FROM iot_components"));
  return { list, map: new Map(list.map((c) => [c.component_code, c])) };
}

async function buildOwnedMap(projectId) {
  const rows = await all("SELECT * FROM project_owned_items WHERE project_id = ?", Number(projectId));
  return { rows, map: new Map(rows.map((r) => [r.component_code, Number(r.qty_owned)])) };
}

// ---------------------------------------------------------------- Student Quota & Catalog (F-01, F-02)
routes.get(
  "/v1/quotas/me",
  h(async (req, res) => {
    const q = await getQuota();
    const activeProjects =
      (await get("SELECT COUNT(*) AS n FROM projects WHERE owner_user_id = ? AND status != 'ARCHIVED'", req.user.id))?.n ?? 0;
    const { startUtc, endUtc } = todayVnIsoRange();
    const dailyChats =
      (
        await get(
          "SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND sender_role = 'USER' AND created_at BETWEEN ? AND ?",
          req.user.id,
          startUtc,
          endUtc,
        )
      )?.n ?? 0;
    res.json({
      limits: q,
      usage: { active_projects: activeProjects, daily_chat_messages: dailyChats },
    });
  }),
);

routes.get(
  "/v1/me/overview",
  h(async (req, res) => {
    const q = await getQuota();
    const myProjects = req.user?.id ? await all("SELECT status, latest_version_no FROM projects WHERE owner_user_id = ?", req.user.id) : [];
    const activeProjects = myProjects.filter((p) => p.status !== "ARCHIVED").length;
    const archivedProjects = myProjects.filter((p) => p.status === "ARCHIVED").length;
    const generatedProjects = myProjects.filter((p) => p.status === "GENERATED" || Number(p.latest_version_no) > 0).length;
    const { startUtc, endUtc } = todayVnIsoRange();
    const dailyChats = req.user?.id
      ? ((
          await get(
            "SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND sender_role = 'USER' AND created_at BETWEEN ? AND ?",
            req.user.id,
            startUtc,
            endUtc,
          )
        )?.n ?? 0)
      : 0;
    const recentActivity = req.user?.id
      ? await all(
          "SELECT id, action, table_name, record_id, result, created_at FROM audit_logs WHERE user_id = ? ORDER BY id DESC LIMIT 12",
          req.user.id,
        )
      : [];
    const unreadNotifications =
      req.user?.id && MODEL.notifications
        ? ((await get("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL", req.user.id))?.n ?? 0)
        : 0;
    res.json({
      quotas: {
        limits: q,
        usage: { active_projects: activeProjects, daily_chat_messages: dailyChats },
      },
      stats: {
        total_projects: myProjects.length,
        active_projects: activeProjects,
        generated_projects: generatedProjects,
        archived_projects: archivedProjects,
        unread_notifications: unreadNotifications,
      },
      recent_activity: recentActivity,
    });
  }),
);

routes.get(
  "/v1/catalog/components",
  h(async (_req, res) => {
    const items = mergeComponentsCatalog(await all("SELECT * FROM iot_components WHERE status = 'ACTIVE' ORDER BY category, id"));
    res.json({ items });
  }),
);

routes.get(
  "/v1/catalog/topics",
  h(async (_req, res) => {
    const items = await all("SELECT * FROM topic_templates WHERE status = 'ACTIVE' ORDER BY id");
    res.json({ items });
  }),
);

// ---------------------------------------------------------------- Initialize Project + Owned Inventory (F-02, BR-09, BR-15)
routes.post(
  "/v1/projects/init",
  requireRole("Sinh viên", "Quản trị viên"),
  h(async (req, res) => {
    const body = req.body ?? {};
    await assertStudentCode(req.user);
    const quota = await getQuota();
    const activeCount =
      (await get("SELECT COUNT(*) AS n FROM projects WHERE owner_user_id = ? AND status != 'ARCHIVED'", req.user.id))?.n ?? 0;
    if (activeCount >= quota.max_active_projects) {
      throw new HttpError(
        429,
        `Bạn đã có ${activeCount}/${quota.max_active_projects} đồ án đang hoạt động. Hãy lưu trữ bớt đồ án cũ để tạo mới.`,
      );
    }
    const title = String(body.project_title ?? "").trim();
    if (title.length < 2 || title.length > 200)
      throw new HttpError(400, "Tên đồ án phải từ 2 đến 200 ký tự", { project_title: "Bắt buộc" });

    const mcuCode = String(body.mcu_component_code ?? "").trim();
    const mcu = applyComponentOverride(
      await get("SELECT * FROM iot_components WHERE component_code = ? AND category = 'MCU' AND status = 'ACTIVE'", mcuCode),
    );
    if (!mcu)
      throw new HttpError(
        400,
        "Mỗi đồ án bắt buộc phải chọn đúng 1 mạch Vi điều khiển chuẩn đang ACTIVE (Arduino Uno R3, ESP8266 hoặc ESP32) (BR-15)",
        { mcu_component_code: "Chọn 1 MCU hợp lệ" },
      );

    const mode = ["OFFLINE", "BLYNK", "SUPABASE_WEB"].includes(body.connectivity_mode) ? body.connectivity_mode : "OFFLINE";
    const topicId = body.topic_template_id ? Number(body.topic_template_id) : null;
    const topic = topicId ? await get("SELECT * FROM topic_templates WHERE id = ? AND status = 'ACTIVE'", topicId) : null;
    if (topicId && !topic) throw new HttpError(400, "Chủ đề mẫu không tồn tại hoặc đã lưu trữ");

    const ownedInput = Array.isArray(body.owned_items) ? body.owned_items : [];
    const { map: compMap } = await buildComponentsMap();
    const cleanOwned = [];
    for (const item of ownedInput) {
      const code = String(item?.component_code ?? "").trim();
      const qty = Number(item?.qty_owned ?? 0);
      if (!Number.isInteger(qty) || qty < 0 || qty > 20) {
        throw new HttpError(400, `Số lượng linh kiện sẵn có (${code}) phải là số nguyên từ 0 đến 20`);
      }
      const comp = compMap.get(code);
      if (!comp) throw new HttpError(400, `Mã linh kiện ${code} không tồn tại trong Kho`);
      if (comp.status !== "ACTIVE") throw new HttpError(409, `Linh kiện ${comp.name_vi} hiện đã ngừng sử dụng`);
      if (qty > 0) cleanOwned.push({ component: comp, qty_owned: qty });
    }
    if (!cleanOwned.some((x) => x.component.component_code === mcuCode)) {
      cleanOwned.push({ component: mcu, qty_owned: 1 });
    }
    const extraOwned = normalizeExtraOwnedItems(body.extra_owned_items);

    const initialSpec = {
      mcu_component_code: mcuCode,
      connectivity_mode: mode,
      functions: [],
      required_components_tally: [{ component_code: mcuCode, qty_required: 1 }],
      ...(extraOwned.length ? { extra_owned_items: extraOwned } : {}),
    };

    const project = await tx(async () => {
      const pid = await insert("projects", {
        owner_user_id: req.user.id,
        topic_template_id: topicId,
        project_title: title,
        mcu_component_code: mcuCode,
        connectivity_mode: mode,
        status: "DRAFT",
        spec_card_json: JSON.stringify(initialSpec),
        generation_count: 0,
        latest_version_no: 0,
      });
      for (const o of cleanOwned) {
        await insert("project_owned_items", {
          project_id: pid,
          component_id: o.component.id,
          component_code: o.component.component_code,
          qty_owned: o.qty_owned,
        });
      }
      await insert("project_status_history", {
        project_id: pid,
        from_status: null,
        to_status: "DRAFT",
        reason: "Khởi tạo đồ án & khai báo đồ trường phát",
        changed_by: req.user.id,
        changed_at: new Date().toISOString(),
      });
      const ownedNames = [
        ...cleanOwned.map((o) => `${o.component.name_vi} (x${o.qty_owned})`),
        ...extraOwned.map((e) => `${e.name_vi} [ngoài kho] (x${e.qty_owned})`),
      ].join(", ");
      await insert("chat_messages", {
        project_id: pid,
        user_id: req.user.id,
        sender_role: "ASSISTANT",
        content: `Chào ${req.user.full_name}! Đồ án "${title}" đã ghi nhận mạch chính **${mcu.name_vi}** và đồ sẵn có: ${ownedNames}. Bạn muốn làm những chức năng gì cho đề tài này?`,
        spec_delta_json: JSON.stringify({}),
        model_name: "system-welcome",
        tokens_used: 0,
      });
      await audit(req.user, "khởi tạo đồ án", "projects", pid, null, { project_title: title, mcu_component_code: mcuCode });
      return await get("SELECT * FROM projects WHERE id = ?", pid);
    });

    res.status(201).json({ project });
  }),
);

// ---------------------------------------------------------------- Team Collaboration (Shared Projects & Members)
routes.get(
  "/v1/projects/shared-with-me",
  h(async (req, res) => {
    const items = await all(
      "SELECT p.*, pm.member_role, u.full_name AS owner_name, u.email AS owner_email FROM project_members pm JOIN projects p ON p.id = pm.project_id JOIN users u ON u.id = p.owner_user_id WHERE pm.user_id = ? AND p.status != 'ARCHIVED' ORDER BY pm.id DESC",
      req.user.id,
    );
    res.json({ items });
  }),
);

routes.get(
  "/v1/projects/:id/members",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "VIEW");
    const ownerRow = await get("SELECT id, full_name, email FROM users WHERE id = ?", p.owner_user_id);
    const items = await all(
      "SELECT pm.user_id, u.full_name, u.email, si.student_code, pm.member_role, pm.created_at FROM project_members pm JOIN users u ON u.id = pm.user_id LEFT JOIN student_identities si ON si.user_id = u.id WHERE pm.project_id = ? ORDER BY pm.id ASC",
      p.id,
    );
    res.json({
      owner: ownerRow ? { id: ownerRow.id, full_name: ownerRow.full_name, email: ownerRow.email } : null,
      items,
    });
  }),
);

routes.post(
  "/v1/projects/:id/members",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "OWNER");
    const rawId = String(req.body?.identifier ?? "").trim();
    const memberRole = req.body?.member_role === "VIEWER" ? "VIEWER" : "EDITOR";
    if (!rawId) throw new HttpError(400, "Vui lòng nhập Email hoặc MSSV của thành viên");

    let targetUser = null;
    if (rawId.includes("@")) {
      targetUser = await get("SELECT * FROM users WHERE LOWER(email) = ?", rawId.toLowerCase());
    } else {
      const ident = await get("SELECT user_id FROM student_identities WHERE student_code = ?", rawId.toUpperCase());
      if (ident) {
        targetUser = await get("SELECT * FROM users WHERE id = ?", ident.user_id);
      }
    }
    if (!targetUser) {
      throw new HttpError(404, "Không tìm thấy tài khoản sinh viên với Email/MSSV này");
    }
    if (targetUser.id === p.owner_user_id) {
      throw new HttpError(400, "Sinh viên này đã là chủ đồ án");
    }

    const existing = await get("SELECT * FROM project_members WHERE project_id = ? AND user_id = ?", p.id, targetUser.id);
    if (existing) {
      await update("project_members", existing.id, { member_role: memberRole });
      await audit(req.user, "cập nhật quyền thành viên đồ án", "project_members", existing.id, existing, { member_role: memberRole });
      const member = await get(
        "SELECT pm.user_id, u.full_name, u.email, si.student_code, pm.member_role, pm.created_at FROM project_members pm JOIN users u ON u.id = pm.user_id LEFT JOIN student_identities si ON si.user_id = u.id WHERE pm.id = ?",
        existing.id,
      );
      return res.status(200).json({ member });
    }

    const countRow = await get("SELECT COUNT(*) AS n FROM project_members WHERE project_id = ?", p.id);
    if (Number(countRow?.n ?? 0) >= 6) {
      throw new HttpError(400, "Mỗi nhóm đồ án tối đa 6 thành viên cộng tác");
    }

    const memberId = await insert("project_members", {
      project_id: p.id,
      user_id: targetUser.id,
      member_role: memberRole,
      added_by: req.user.id,
    });
    if (MODEL.notifications) {
      await insert("notifications", {
        user_id: targetUser.id,
        title: "Bạn được mời vào nhóm đồ án",
        body: `${req.user.full_name} đã mời bạn vào đồ án "${p.project_title}"`,
        link: `/chat-ai-spec-card/${p.id}`,
      });
    }
    await audit(req.user, "mời thành viên vào đồ án", "project_members", memberId, null, {
      project_id: p.id,
      user_id: targetUser.id,
      member_role: memberRole,
    });
    const member = await get(
      "SELECT pm.user_id, u.full_name, u.email, si.student_code, pm.member_role, pm.created_at FROM project_members pm JOIN users u ON u.id = pm.user_id LEFT JOIN student_identities si ON si.user_id = u.id WHERE pm.id = ?",
      memberId,
    );
    return res.status(201).json({ member });
  }),
);

routes.delete(
  "/v1/projects/:id/members/:memberUserId",
  h(async (req, res) => {
    const p = await get("SELECT * FROM projects WHERE id = ?", Number(req.params.id));
    if (!p) throw new HttpError(404, "Không tìm thấy đồ án IOT102");
    const targetId = Number(req.params.memberUserId);
    if (req.user.role !== "Quản trị viên" && p.owner_user_id !== req.user.id && req.user.id !== targetId) {
      throw new HttpError(403, "Bạn không có quyền xóa thành viên này");
    }
    await run("DELETE FROM project_members WHERE project_id = ? AND user_id = ?", p.id, targetId);
    await audit(req.user, "xóa thành viên khỏi đồ án", "project_members", p.id, { user_id: targetId }, null);
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------- Workspace Read, Rename & Owned Inventory Update
routes.get(
  "/v1/projects/:id/workspace",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "VIEW");
    const owned = await all(
      "SELECT o.*, c.name_vi, c.category, c.reference_price_vnd FROM project_owned_items o JOIN iot_components c ON c.id = o.component_id WHERE o.project_id = ?",
      p.id,
    );
    const messages = await all("SELECT * FROM chat_messages WHERE project_id = ? ORDER BY id ASC", p.id);
    const snapshots = await all("SELECT * FROM project_version_snapshots WHERE project_id = ? ORDER BY version_number DESC", p.id);
    const topic = p.topic_template_id ? await get("SELECT * FROM topic_templates WHERE id = ?", p.topic_template_id) : null;
    const specObj = parseJson(p.spec_card_json, {});
    res.json({
      project: p,
      access_role: p.access_role,
      topic,
      owned_items: owned,
      extra_owned_items: specObj.extra_owned_items ?? [],
      messages,
      snapshots,
    });
  }),
);

routes.patch(
  "/v1/projects/:id/title",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "OWNER");
    if (p.status === "ARCHIVED") {
      throw new HttpError(409, "Không thể đổi tên đồ án đã lưu trữ");
    }
    const title = String(req.body?.project_title ?? "").trim();
    if (title.length < 2 || title.length > 200) {
      throw new HttpError(400, "Tên đồ án phải từ 2 đến 200 ký tự", { project_title: "Từ 2 đến 200 ký tự" });
    }
    await update("projects", p.id, { project_title: title, updated_at: new Date().toISOString() });
    await audit(req.user, "đổi tên đồ án", "projects", p.id, { project_title: p.project_title }, { project_title: title });
    const updated = await get("SELECT * FROM projects WHERE id = ?", p.id);
    updated.access_role = p.access_role;
    res.json({ project: updated });
  }),
);

routes.put(
  "/v1/projects/:id/owned-items",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "EDIT");
    if (!["DRAFT", "EDITING"].includes(p.status)) {
      throw new HttpError(409, "Hãy bấm 'Chỉnh sửa phương án' trước khi thay đổi danh sách linh kiện sẵn có (BR-10)");
    }
    let nextTitle;
    if (req.body?.project_title !== undefined) {
      nextTitle = String(req.body.project_title ?? "").trim();
      if (nextTitle.length < 2 || nextTitle.length > 200) {
        throw new HttpError(400, "Tên đồ án phải từ 2 đến 200 ký tự", { project_title: "Từ 2 đến 200 ký tự" });
      }
    }
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const extraOwned = req.body?.extra_owned_items !== undefined ? normalizeExtraOwnedItems(req.body.extra_owned_items) : undefined;
    const { map: compMap } = await buildComponentsMap();
    const nextMcuCode = req.body?.mcu_component_code ? String(req.body.mcu_component_code).trim() : p.mcu_component_code;
    const mcu = compMap.get(nextMcuCode);
    if (mcu?.category !== "MCU" || mcu.status !== "ACTIVE") {
      throw new HttpError(400, "Mạch Vi điều khiển chính không hợp lệ hoặc không ACTIVE (BR-15)");
    }

    await tx(async () => {
      await run("DELETE FROM project_owned_items WHERE project_id = ?", p.id);
      for (const it of items) {
        const code = String(it?.component_code ?? "").trim();
        const qty = Number(it?.qty_owned ?? 0);
        if (!Number.isInteger(qty) || qty < 0 || qty > 20) throw new HttpError(400, `Số lượng ${code} phải từ 0 đến 20 (BR-09)`);
        const comp = compMap.get(code);
        if (comp?.status !== "ACTIVE") throw new HttpError(409, `Linh kiện ${code} không khả dụng (BR-13)`);
        if (qty > 0) await insert("project_owned_items", { project_id: p.id, component_id: comp.id, component_code: code, qty_owned: qty });
      }
      const spec = parseJson(p.spec_card_json, {});
      spec.mcu_component_code = nextMcuCode;
      if (extraOwned !== undefined) spec.extra_owned_items = extraOwned;
      await update("projects", p.id, {
        ...(nextTitle !== undefined ? { project_title: nextTitle } : {}),
        mcu_component_code: nextMcuCode,
        spec_card_json: JSON.stringify(spec),
        updated_at: new Date().toISOString(),
      });
    });
    res.json({ ok: true });
  }),
);

routes.patch(
  "/v1/projects/:id/spec-card",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "EDIT");
    if (!["DRAFT", "EDITING"].includes(p.status)) {
      throw new HttpError(409, "Đồ án đã khóa hoặc đã sinh giải pháp; hãy bấm 'Chỉnh sửa phương án' để sửa thêm.");
    }
    const incoming = req.body?.spec_card ?? req.body ?? {};
    const { map: compMap } = await buildComponentsMap();
    const nextMcu = String(incoming.mcu_component_code ?? p.mcu_component_code);
    const mcu = compMap.get(nextMcu);
    if (mcu?.category !== "MCU" || mcu.status !== "ACTIVE") {
      throw new HttpError(400, "Mạch vi điều khiển chính chưa hợp lệ hoặc đã ngừng hỗ trợ");
    }
    const mode = ["OFFLINE", "BLYNK", "SUPABASE_WEB"].includes(incoming.connectivity_mode)
      ? incoming.connectivity_mode
      : p.connectivity_mode;

    // Validate no archived/unknown component codes (BR-13)
    const tally = Array.isArray(incoming.required_components_tally) ? incoming.required_components_tally : [];
    for (const item of tally) {
      const comp = compMap.get(item.component_code);
      if (!comp) throw new HttpError(400, `Linh kiện ${item.component_code} không có trong Kho`);
      if (comp.status !== "ACTIVE") throw new HttpError(409, `Linh kiện ${comp.name_vi} hiện đã ngừng sử dụng`);
      const q = Number(item.qty_required ?? 1);
      if (!Number.isInteger(q) || q < 1 || q > 20) throw new HttpError(400, `Số lượng ${comp.name_vi} phải từ 1 đến 20`);
    }

    const isMcu = (code) => compMap.get(code)?.category === "MCU";
    if (new Set(tally.map((x) => x.component_code).filter(isMcu)).size > 1) {
      throw new HttpError(400, "Mỗi đồ án chỉ được chọn đúng 1 mạch vi điều khiển chính");
    }

    const prevSpec = parseJson(p.spec_card_json, {});
    const parts = (Array.isArray(incoming.required_components_tally) ? tally : (prevSpec.required_components_tally ?? [])).filter(
      (x) => !isMcu(x.component_code),
    );
    const nextSpec = {
      ...prevSpec,
      ...incoming,
      // after a board switch the old board leaves the list, otherwise it would stay in the BOM
      required_components_tally: [{ component_code: nextMcu, qty_required: 1 }, ...parts],
      mcu_component_code: nextMcu,
      connectivity_mode: mode,
      ...(prevSpec.extra_owned_items?.length && incoming.extra_owned_items === undefined
        ? { extra_owned_items: prevSpec.extra_owned_items }
        : {}),
    };
    await update("projects", p.id, {
      mcu_component_code: nextMcu,
      connectivity_mode: mode,
      spec_card_json: JSON.stringify(nextSpec),
      updated_at: new Date().toISOString(),
    });
    res.json({ project: await get("SELECT * FROM projects WHERE id = ?", p.id) });
  }),
);

// ---------------------------------------------------------------- Guided AI Chat Turn (F-03, BR-08, BR-09)
routes.post(
  "/v1/projects/:id/chat",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "EDIT");
    if (!["DRAFT", "EDITING"].includes(p.status)) {
      throw new HttpError(409, "Đồ án đang ở trạng thái Đã sinh; hãy bấm 'Chỉnh sửa phương án' để tiếp tục chat AI.");
    }
    const message = String(req.body?.message ?? "").trim();
    if (!message) throw new HttpError(400, "Vui lòng nhập nội dung câu hỏi hoặc chức năng mong muốn", { message: "Bắt buộc" });

    const quota = await getQuota();
    const { startUtc, endUtc } = todayVnIsoRange();
    const usedToday =
      (
        await get(
          "SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND sender_role = 'USER' AND created_at BETWEEN ? AND ?",
          req.user.id,
          startUtc,
          endUtc,
        )
      )?.n ?? 0;
    if (usedToday >= quota.max_daily_chat_messages) {
      throw new HttpError(
        429,
        `Bạn đã dùng hết ${quota.max_daily_chat_messages} lượt chat AI hôm nay. Hạn mức sẽ mở lại lúc 00:00 ngày mai.`,
      );
    }

    const activeComponents = mergeComponentsCatalog(await all("SELECT * FROM iot_components WHERE status = 'ACTIVE'"));
    const ownedItems = await all("SELECT * FROM project_owned_items WHERE project_id = ?", p.id);
    const currentSpec = parseJson(p.spec_card_json, {});

    const aiResult = await runGuidedChatTurn({ user: req.user, project: p, message, activeComponents, ownedItems, currentSpec });

    const saved = await tx(async () => {
      await insert("chat_messages", {
        project_id: p.id,
        user_id: req.user.id,
        sender_role: "USER",
        content: message,
        spec_delta_json: JSON.stringify({}),
        model_name: null,
        tokens_used: 0,
      });
      const botMsgId = await insert("chat_messages", {
        project_id: p.id,
        user_id: req.user.id,
        sender_role: "ASSISTANT",
        content: aiResult.assistant_reply_vi,
        spec_delta_json: JSON.stringify(aiResult.updated_spec_card),
        model_name: aiResult.model_name,
        tokens_used: aiResult.tokens_used,
      });
      for (const u of aiResult.unmet_requests ?? []) {
        await insert("unmet_component_requests", {
          project_id: p.id,
          user_id: req.user.id,
          requested_keyword: u.requested_keyword,
          user_message_excerpt: message.slice(0, 500),
          suggested_alternative: u.suggested_alternative ?? "",
          resolution_status: "OPEN",
        });
      }
      await update("projects", p.id, {
        connectivity_mode: aiResult.updated_spec_card.connectivity_mode ?? p.connectivity_mode,
        spec_card_json: JSON.stringify(aiResult.updated_spec_card),
        updated_at: new Date().toISOString(),
      });
      return {
        assistant_message: await get("SELECT * FROM chat_messages WHERE id = ?", botMsgId),
        project: await get("SELECT * FROM projects WHERE id = ?", p.id),
      };
    });

    res.json({
      ...saved,
      unmet_requests: aiResult.unmet_requests,
      used_fallback: Boolean(aiResult.used_fallback),
      quota: { used_today: usedToday + 1, limit: quota.max_daily_chat_messages },
    });
  }),
);

// ---------------------------------------------------------------- Hardware Validation + Generate Snapshot (F-04, BR-03..07, BR-10, BR-11)
routes.post(
  "/v1/projects/:id/validate-hardware",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "VIEW");
    const { map: compMap } = await buildComponentsMap();
    const { map: ownedMap } = await buildOwnedMap(p.id);
    const specCard = parseJson(p.spec_card_json, {});
    const mcu = compMap.get(specCard.mcu_component_code ?? p.mcu_component_code);
    if (!mcu) throw new HttpError(400, "Thiếu thông tin Vi điều khiển chính (BR-15)");
    const prevSnap =
      p.latest_version_no > 0
        ? await get("SELECT * FROM project_version_snapshots WHERE project_id = ? AND version_number = ?", p.id, p.latest_version_no)
        : null;

    const result = runHardwareRuleEngine({ mcu, componentsMap: compMap, specCard, ownedMap, previousSnapshot: prevSnap });
    if (!result.ok) {
      return res
        .status(result.httpStatus)
        .json({ error: result.message_vi, code: result.code, resolution_options: result.resolution_options ?? [] });
    }
    const mcuSchema = parseJson(mcu.pin_schema_json, {});
    const forbidden = new Set(mcuSchema.forbidden_pins ?? []);
    const gpioSafeTotal = (mcuSchema.pins ?? []).filter((pin) => !forbidden.has(pin.pin_id)).length;
    const gpioUsed = new Set((result.pinConstants ?? []).map((pc) => pc.pin_id)).size;
    let boardRailMa = 0;
    for (const item of result.lockedSpec?.required_components_tally ?? []) {
      if (!item?.component_code || item.component_code === mcu.component_code || item.component_code === "PWR_EXT_5V_2A") continue;
      const comp = compMap.get(item.component_code);
      if (!comp || comp.category === "MCU" || Number(comp.requires_external_power)) continue;
      boardRailMa += Number(comp.peak_current_ma ?? 0) * Number(item.qty_required ?? 1);
    }
    const boardRailLimitMa = Math.min(Number(mcu.peak_current_ma ?? 300), 300);

    res.json({
      ok: true,
      bom: result.bom,
      wiring_preview: result.wiringView,
      metrics: {
        gpio_used: gpioUsed,
        gpio_safe_total: gpioSafeTotal,
        board_rail_ma: boardRailMa,
        board_rail_limit_ma: boardRailLimitMa,
        external_5v_required: Boolean(result.bom?.external_5v_required),
        total_additional_cost_vnd: Number(result.bom?.total_additional_cost_vnd ?? 0),
        total_saved_vnd: Number(result.bom?.total_saved_vnd ?? 0),
      },
    });
  }),
);

const generatingProjects = new Set();

routes.post(
  "/v1/projects/:id/generate",
  h(async (req, res) => {
    const lockId = Number(req.params.id);
    if (Number.isFinite(lockId) && generatingProjects.has(lockId)) {
      throw new HttpError(409, "Hệ thống đang sinh giải pháp cho đồ án này, vui lòng chờ giây lát.");
    }
    if (Number.isFinite(lockId)) generatingProjects.add(lockId);
    try {
      const p = await assertProjectAccess(req.params.id, req.user, "OWNER");
      if (!["DRAFT", "EDITING", "SPEC_LOCKED"].includes(p.status)) {
        throw new HttpError(409, "Đồ án đang ở trạng thái Đã sinh hoặc Đã lưu trữ; hãy bấm 'Chỉnh sửa phương án' trước khi tái sinh.");
      }
      const quota = await getQuota();
      if (p.generation_count >= quota.max_generations_per_project) {
        throw new HttpError(429, `Đồ án đã đạt giới hạn tối đa ${quota.max_generations_per_project} lần sinh giải pháp.`);
      }

      const { map: compMap } = await buildComponentsMap();
      const { map: ownedMap } = await buildOwnedMap(p.id);
      const specCard = parseJson(p.spec_card_json, {});
      if (!(specCard.functions ?? []).some((f) => f.enabled !== false)) {
        throw new HttpError(400, "Phương án chưa có chức năng nào được bật. Hãy chat với AI hoặc thêm ít nhất 1 chức năng trước khi chốt.");
      }
      const mcu = compMap.get(specCard.mcu_component_code ?? p.mcu_component_code);
      if (!mcu) throw new HttpError(400, "Thiếu thông tin mạch vi điều khiển chính");
      const prevSnap =
        p.latest_version_no > 0
          ? await get("SELECT * FROM project_version_snapshots WHERE project_id = ? AND version_number = ?", p.id, p.latest_version_no)
          : null;

      const hw = runHardwareRuleEngine({ mcu, componentsMap: compMap, specCard, ownedMap, previousSnapshot: prevSnap });
      if (!hw.ok) {
        return res.status(hw.httpStatus).json({ error: hw.message_vi, code: hw.code, resolution_options: hw.resolution_options ?? [] });
      }

      // Transition -> SPEC_LOCKED before LLM call (BR-10)
      if (p.status !== "SPEC_LOCKED") {
        await tx(async () => {
          await update("projects", p.id, { status: "SPEC_LOCKED", updated_at: new Date().toISOString() });
          await insert("project_status_history", {
            project_id: p.id,
            from_status: p.status,
            to_status: "SPEC_LOCKED",
            reason: "Vượt qua kiểm tra Hardware Rule Engine",
            changed_by: req.user.id,
            changed_at: new Date().toISOString(),
          });
        });
      }

      // Call LLM Task 2 + Output Gate (BR-06)
      const codeOut = await generateFirmwareWithOutputGate({
        user: req.user,
        project: p,
        mcu,
        spec: hw.lockedSpec,
        pinConstants: hw.pinConstants,
        components: [...compMap.values()],
      });
      if (!codeOut.ok) {
        // Output Gate failed -> 502, DO NOT increment generation_count (BR-06)
        return res.status(502).json({
          error: `Hệ thống kiểm tra mã nguồn từ chối vì không khớp bảng chân cắm sau tối đa 2 lần sửa: ${codeOut.errors.join("; ")}`,
          code: "ERR_OUTPUT_GATE_FAILED",
          run_id: codeOut.run_id,
        });
      }

      const nextVer = Number(p.latest_version_no ?? 0) + 1;
      const nextGenCount = Number(p.generation_count ?? 0) + 1;

      const snapshot = await tx(async () => {
        const snapId = await insertUniqueSnapshot({
          project_id: p.id,
          version_number: nextVer,
          locked_spec_json: JSON.stringify(hw.lockedSpec),
          bom_json: JSON.stringify(hw.bom),
          total_additional_cost_vnd: hw.bom.total_additional_cost_vnd,
          wiring_view_json: JSON.stringify(hw.wiringView),
          firmware_ino_code: codeOut.firmware_ino_code,
          remote_setup_guide_md: codeOut.remote_setup_guide_md,
          diff_summary_json: hw.diffSummary ? JSON.stringify(hw.diffSummary) : null,
          checklist_progress_json: JSON.stringify({}),
        });
        await update("projects", p.id, {
          status: "GENERATED",
          spec_card_json: JSON.stringify(hw.lockedSpec),
          generation_count: nextGenCount,
          latest_version_no: nextVer,
          updated_at: new Date().toISOString(),
        });
        await insert("project_status_history", {
          project_id: p.id,
          from_status: "SPEC_LOCKED",
          to_status: "GENERATED",
          reason: `Sinh thành công phiên bản v${nextVer}`,
          changed_by: req.user.id,
          changed_at: new Date().toISOString(),
        });
        await audit(req.user, "sinh giải pháp", "project_version_snapshots", snapId, null, { project_id: p.id, version_number: nextVer });
        return await get("SELECT * FROM project_version_snapshots WHERE id = ?", snapId);
      });

      return res.status(201).json({ snapshot, project: await get("SELECT * FROM projects WHERE id = ?", p.id) });
    } finally {
      if (Number.isFinite(lockId)) generatingProjects.delete(lockId);
    }
  }),
);

// ---------------------------------------------------------------- Unlock Edit / Regenerate / Archive / Checklist (F-05)
routes.post(
  "/v1/projects/:id/unlock-edit",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "OWNER");
    if (p.status !== "GENERATED") throw new HttpError(409, "Chỉ có thể mở khóa chỉnh sửa khi đồ án đang ở trạng thái Đã sinh");
    const quota = await getQuota();
    if (p.generation_count >= quota.max_generations_per_project) {
      throw new HttpError(
        429,
        `Đồ án đã dùng hết ${quota.max_generations_per_project}/${quota.max_generations_per_project} lượt sinh giải pháp`,
      );
    }
    await tx(async () => {
      await update("projects", p.id, { status: "EDITING", updated_at: new Date().toISOString() });
      await insert("project_status_history", {
        project_id: p.id,
        from_status: "GENERATED",
        to_status: "EDITING",
        reason: "Sinh viên mở khóa chỉnh sửa để tái sinh phiên bản mới",
        changed_by: req.user.id,
        changed_at: new Date().toISOString(),
      });
    });
    res.json({ project: await get("SELECT * FROM projects WHERE id = ?", p.id) });
  }),
);

routes.post(
  "/v1/projects/:id/archive",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "OWNER");
    if (p.status === "ARCHIVED") return res.json({ project: p });
    await tx(async () => {
      await update("projects", p.id, { status: "ARCHIVED", updated_at: new Date().toISOString() });
      await insert("project_status_history", {
        project_id: p.id,
        from_status: p.status,
        to_status: "ARCHIVED",
        reason: "Sinh viên lưu trữ đồ án",
        changed_by: req.user.id,
        changed_at: new Date().toISOString(),
      });
    });
    res.json({ project: await get("SELECT * FROM projects WHERE id = ?", p.id) });
  }),
);

routes.post(
  "/v1/projects/:id/restore",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "OWNER");
    if (p.status !== "ARCHIVED") throw new HttpError(409, "Chỉ có thể khôi phục đồ án đang ở trạng thái Đã lưu trữ");
    const quota = await getQuota();
    const activeCount =
      (await get("SELECT COUNT(*) AS n FROM projects WHERE owner_user_id = ? AND status != 'ARCHIVED'", req.user.id))?.n ?? 0;
    if (activeCount >= quota.max_active_projects) {
      throw new HttpError(
        429,
        `Bạn đang có ${activeCount}/${quota.max_active_projects} đồ án hoạt động. Hãy lưu trữ bớt đồ án khác trước khi khôi phục.`,
      );
    }
    await tx(async () => {
      await update("projects", p.id, { status: "DRAFT", updated_at: new Date().toISOString() });
      await insert("project_status_history", {
        project_id: p.id,
        from_status: "ARCHIVED",
        to_status: "DRAFT",
        reason: "Sinh viên khôi phục đồ án từ kho lưu trữ",
        changed_by: req.user.id,
        changed_at: new Date().toISOString(),
      });
    });
    res.json({ project: await get("SELECT * FROM projects WHERE id = ?", p.id) });
  }),
);

routes.get(
  "/v1/projects/:id/versions/:ver",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "VIEW");
    const snap = await get(
      "SELECT * FROM project_version_snapshots WHERE project_id = ? AND version_number = ?",
      p.id,
      Number(req.params.ver),
    );
    if (!snap) throw new HttpError(404, "Không tìm thấy phiên bản giải pháp này");
    res.json({ snapshot: snap, project: p });
  }),
);

routes.get(
  "/v1/projects/:id/versions/:ver/lab-kit",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "VIEW");
    const snap = await get(
      "SELECT * FROM project_version_snapshots WHERE project_id = ? AND version_number = ?",
      p.id,
      Number(req.params.ver),
    );
    if (!snap) throw new HttpError(404, "Không tìm thấy phiên bản giải pháp này");
    const lockedSpec = parseJson(snap.locked_spec_json, {});
    const wiringView = parseJson(snap.wiring_view_json, {});
    const bom = parseJson(snap.bom_json, {});
    const { map: compMap } = await buildComponentsMap();
    const mcu = compMap.get(lockedSpec.mcu_component_code ?? p.mcu_component_code);
    res.json({
      arduino_setup: buildArduinoSetupKit({ mcu, lockedSpec, componentsMap: compMap }),
      diagnostic_ino: buildDiagnosticSketch({ mcu, wiringView }),
      defense_qa: buildDefenseQa({ mcu, lockedSpec, wiringView, bom }),
      troubleshooting: buildTroubleshootingGuide({ mcu, lockedSpec, wiringView }),
      wokwi: buildWokwiProject({ mcu, wiringView, firmwareInoCode: snap.firmware_ino_code ?? "" }),
    });
  }),
);

routes.patch(
  "/v1/projects/:id/versions/:ver/checklist",
  h(async (req, res) => {
    const p = await assertProjectAccess(req.params.id, req.user, "VIEW");
    const snap = await get(
      "SELECT * FROM project_version_snapshots WHERE project_id = ? AND version_number = ?",
      p.id,
      Number(req.params.ver),
    );
    if (!snap) throw new HttpError(404, "Không tìm thấy phiên bản giải pháp này");
    const cur = parseJson(snap.checklist_progress_json, {});
    const next = { ...cur, ...(req.body?.progress ?? {}) };
    await update("project_version_snapshots", snap.id, { checklist_progress_json: JSON.stringify(next) });
    res.json({ checklist_progress_json: next });
  }),
);

// ---------------------------------------------------------------- Admin Operations & Analytics (F-06, F-07, F-08)
routes.post(
  "/v1/admin/components/:id/archive",
  requireRole("Quản trị viên"),
  h(async (req, res) => {
    const comp = await get("SELECT * FROM iot_components WHERE id = ?", Number(req.params.id));
    if (!comp) throw new HttpError(404, "Không tìm thấy linh kiện");
    const nextStatus = comp.status === "ARCHIVED" ? "ACTIVE" : "ARCHIVED";
    await update("iot_components", comp.id, { status: nextStatus, updated_at: new Date().toISOString() });
    await audit(
      req.user,
      nextStatus === "ARCHIVED" ? "lưu trữ mềm linh kiện" : "kích hoạt lại linh kiện",
      "iot_components",
      comp.id,
      comp,
      { status: nextStatus },
    );
    res.json({ item: await get("SELECT * FROM iot_components WHERE id = ?", comp.id) });
  }),
);

routes.put(
  "/v1/admin/quotas",
  requireRole("Quản trị viên"),
  h(async (req, res) => {
    const b = req.body ?? {};
    const maxP = Number(b.max_active_projects);
    const maxG = Number(b.max_generations_per_project);
    const maxC = Number(b.max_daily_chat_messages);
    if (!Number.isInteger(maxP) || maxP < 1 || maxP > 50) throw new HttpError(400, "Số Project tối đa phải nằm trong khoảng 1..50 (BR-16)");
    if (!Number.isInteger(maxG) || maxG < 1 || maxG > 20)
      throw new HttpError(400, "Số lần Regenerate tối đa phải nằm trong khoảng 1..20 (BR-16)");
    if (!Number.isInteger(maxC) || maxC < 5 || maxC > 500)
      throw new HttpError(400, "Số tin nhắn AI/ngày phải nằm trong khoảng 5..500 (BR-16)");
    const before = await getQuota();
    await update("system_quotas", 1, {
      max_active_projects: maxP,
      max_generations_per_project: maxG,
      max_daily_chat_messages: maxC,
      note: String(b.note ?? ""),
      updated_by: req.user.id,
      updated_at: new Date().toISOString(),
    });
    const after = await getQuota();
    await audit(req.user, "cập nhật Quota", "system_quotas", 1, before, after);
    res.json({ quota: after });
  }),
);

routes.get(
  "/v1/admin/analytics/overview",
  requireRole("Quản trị viên"),
  h(async (req, res) => {
    const fromDate = req.query.from_date ? String(req.query.from_date) : null;
    const toDate = req.query.to_date ? String(req.query.to_date) : null;
    if (fromDate && toDate && fromDate > toDate) {
      throw new HttpError(400, "Khoảng ngày lọc không hợp lệ: ngày bắt đầu không được lớn hơn ngày kết thúc (UC-08)");
    }

    const dateCond = fromDate && toDate ? "WHERE substr(created_at, 1, 10) BETWEEN ? AND ?" : "";
    const dateArgs = fromDate && toDate ? [fromDate, toDate] : [];

    const allProjects = await all(`SELECT * FROM projects ${dateCond}`, ...dateArgs);
    const generatedCount = allProjects.filter((p) => p.status === "GENERATED" || p.latest_version_no > 0).length;
    const conversionPct = allProjects.length ? Math.round((generatedCount * 1000) / allProjects.length) / 10 : 0;

    const topics = await all("SELECT id, title_vi FROM topic_templates");
    const topicMap = new Map(topics.map((t) => [t.id, t.title_vi]));
    const topicCounts = new Map();
    for (const p of allProjects) {
      const label = topicMap.get(p.topic_template_id) ?? "Chủ đề tự nhập";
      topicCounts.set(label, (topicCounts.get(label) ?? 0) + 1);
    }
    const topTopics = [...topicCounts.entries()]
      .map(([title_vi, project_count]) => ({ title_vi, project_count }))
      .sort((a, b) => b.project_count - a.project_count);

    const snaps = await all(`SELECT * FROM project_version_snapshots ${dateCond}`, ...dateArgs);
    const buyAgg = new Map();
    for (const s of snaps) {
      const bom = parseJson(s.bom_json, {});
      for (const item of bom.to_buy_items ?? []) {
        const cur = buyAgg.get(item.component_code) ?? {
          component_code: item.component_code,
          name_vi: item.name_vi,
          total_qty_to_buy: 0,
          total_estimated_vnd: 0,
        };
        cur.total_qty_to_buy += Number(item.qty ?? 0);
        cur.total_estimated_vnd += Number(item.cost_vnd ?? 0);
        buyAgg.set(item.component_code, cur);
      }
    }
    const topToBuyComponents = [...buyAgg.values()].sort((a, b) => b.total_qty_to_buy - a.total_qty_to_buy);

    const unmet = await all(
      "SELECT u.*, p.project_title FROM unmet_component_requests u LEFT JOIN projects p ON p.id = u.project_id ORDER BY u.id DESC",
    );
    const openUnmetCount = unmet.filter((u) => u.resolution_status === "OPEN").length;

    res.json({
      funnel: {
        total_projects: allProjects.length,
        generated_projects: generatedCount,
        conversion_rate_pct: conversionPct,
      },
      top_topics: topTopics,
      top_to_buy_components: topToBuyComponents,
      unmet_requests: unmet,
      open_unmet_count: openUnmetCount,
    });
  }),
);

routes.patch(
  "/v1/admin/unmet-requests/:id",
  requireRole("Quản trị viên"),
  h(async (req, res) => {
    const row = await get("SELECT * FROM unmet_component_requests WHERE id = ?", Number(req.params.id));
    if (!row) throw new HttpError(404, "Không tìm thấy yêu cầu ngoài kho");
    const nextStatus = String(req.body?.resolution_status ?? "");
    if (!["OPEN", "ADDED_TO_CATALOG", "WONT_SUPPORT"].includes(nextStatus)) {
      throw new HttpError(400, "Trạng thái xử lý phải là OPEN, ADDED_TO_CATALOG hoặc WONT_SUPPORT");
    }
    await update("unmet_component_requests", row.id, { resolution_status: nextStatus, updated_at: new Date().toISOString() });
    await audit(req.user, "xử lý nhu cầu ngoài kho", "unmet_component_requests", row.id, row, { resolution_status: nextStatus });
    res.json({ item: await get("SELECT * FROM unmet_component_requests WHERE id = ?", row.id) });
  }),
);

// ---------------------------------------------------------------- Admin Seasonal / Holiday Theme Control
routes.get(
  "/v1/admin/theme",
  requireRole("Quản trị viên"),
  h(async (_req, res) => {
    res.json(await getSiteTheme({ includePresets: true }));
  }),
);

routes.put(
  "/v1/admin/theme",
  requireRole("Quản trị viên"),
  h(async (req, res) => {
    res.json(await updateSiteTheme(req.user, req.body));
  }),
);
