// Business rules enforced at the data/CRUD boundary (BR-01 .. BR-16).
// Multi-table hardware generation, guided chat, and analytics live in routes.js using tx(), requireRole(), audit().
import { HttpError } from "./errors.js";
import { assertStudentCode } from "./student-identity.js";

/** used by hooks: refuse(409, "Vì sao", "column") */
export const refuse = (status, message, column) => {
  throw new HttpError(status, message, column ? { [column]: message } : {});
};

// Business rules enforced across rules.js & routes.js:
// BR-01: Sinh viên chỉ xem/sửa/tái sinh Project của chính mình (owner_user_id = me); truy cập chéo trả 403.
// BR-02: Chỉ Quản trị viên mới quản lý system_quotas, iot_components, topic_templates, audit_logs và dashboard thống kê (403).
// BR-03: Arduino Uno R3 (has_builtin_wifi = 0) bị chặn (422) khi chọn BLYNK hoặc SUPABASE_WEB (routes.js + hardware-engine.js).
// BR-04: Backend Hardware Rule Engine phân bổ chân xác định không trùng GPIO, né chân Input-Only/Boot/Flash (hardware-engine.js).
// BR-05: Cảnh báo nguồn phụ 5V ngoài + tự chèn Rơ-le khi tải nặng / >= 2 Servo / > 400 mA (hardware-engine.js).
// BR-06: Output Gate đối chiếu 100% hằng chân code .ino với locked_pin_constants, retry tối đa 2 lần (iot-ai.js + routes.js).
// BR-07: BOM tách 2 nhóm (Tận dụng sẵn có 0 VND vs Cần mua thêm) tính số nguyên VND trên server (hardware-engine.js).
// BR-08: Yêu cầu linh kiện ngoài kho bị từ chối mềm, gợi ý thay thế và ghi unmet_component_requests (iot-ai.js + routes.js).
// BR-09: Quota miễn phí (5 Project, 5 lần sinh/Project, 40 lượt chat AI/ngày) và biên số lượng [0..20] / [1..20].
// BR-10: Vòng đời Project đúng thứ tự DRAFT -> SPEC_LOCKED -> GENERATED -> EDITING -> SPEC_LOCKED -> GENERATED (hoặc ARCHIVED).
// BR-11: Bản chụp Snapshot bất biến (không xóa, chỉ cập nhật checklist_progress_json); xóa linh kiện/chủ đề đã dùng chỉ lưu trữ mềm ARCHIVED.
// BR-12: Email, component_code, topic_slug duy nhất (409).
// BR-13: Chặn linh kiện ARCHIVED khi khai báo/chốt (409) và chặn tài khoản Đã khóa (403).
// BR-14: Audit log bất biến ghi mọi thao tác quản trị & lượt gọi LLM.
// BR-15: Mỗi Project bắt buộc chọn 1 MCU chuẩn ACTIVE (routes.js /projects/init).
// BR-16: Biên an toàn cho cấu hình Quota toàn hệ thống (1..50 Project, 1..20 lần sinh, 5..500 lượt chat).
// BR-17: Mỗi MSSV chỉ thuộc 1 tài khoản; Sinh viên phải có MSSV mới tạo được đồ án (student-identity.js).
// BR-18: MSSV trùng do Quản trị viên quyết định theo minh chứng; ảnh minh chứng không công khai và bị xóa ngay khi xử lý xong.

export const RESOURCES = {
  // BR-02, BR-16: Cấu hình hạn mức Quota
  system_quotas: {
    read: ["Quản trị viên"],
    create: ["Quản trị viên"],
    update: ["Quản trị viên"],
    before({ row }) {
      if (row.max_active_projects !== undefined && (row.max_active_projects < 1 || row.max_active_projects > 50)) {
        refuse(400, "Số Project tối đa phải từ 1 đến 50 (BR-16)", "max_active_projects");
      }
      if (row.max_generations_per_project !== undefined && (row.max_generations_per_project < 1 || row.max_generations_per_project > 20)) {
        refuse(400, "Số lần sinh mỗi Project phải từ 1 đến 20 (BR-16)", "max_generations_per_project");
      }
      if (row.max_daily_chat_messages !== undefined && (row.max_daily_chat_messages < 5 || row.max_daily_chat_messages > 500)) {
        refuse(400, "Số lượt chat mỗi ngày phải từ 5 đến 500 (BR-16)", "max_daily_chat_messages");
      }
    },
  },
  // BR-02, BR-11, BR-12: Kho linh kiện chuẩn IOT102
  iot_components: {
    read: ["*"],
    create: ["Quản trị viên"],
    update: ["Quản trị viên"],
    async before({ action, row, before, get }) {
      if (row.component_code) row.component_code = String(row.component_code).trim().toUpperCase();
      if (action === "update" && before && row.status === "ARCHIVED" && before.status === "ACTIVE") {
        const usedInTemplate = await get("SELECT id FROM topic_templates WHERE status = 'ACTIVE' AND CAST(default_school_kit_json AS TEXT) LIKE ?", `%${before.component_code}%`);
        if (usedInTemplate) {
          // Cho phép lưu trữ mềm ARCHIVED nhưng giữ nguyên bản ghi lịch sử (BR-11)
        }
      }
    },
  },
  // BR-02, BR-12, BR-13: Chủ đề đồ án mẫu IOT102
  topic_templates: {
    read: ["*"],
    create: ["Quản trị viên"],
    update: ["Quản trị viên"],
    async before({ row, get }) {
      if (row.topic_slug) row.topic_slug = String(row.topic_slug).trim().toLowerCase();
      if (row.default_school_kit_json) {
        try {
          const kit = typeof row.default_school_kit_json === "string" ? JSON.parse(row.default_school_kit_json) : row.default_school_kit_json;
          if (Array.isArray(kit)) {
            for (const entry of kit) {
              if (!entry?.component_code) continue;
              const comp = await get("SELECT status, name_vi FROM iot_components WHERE component_code = ?", entry.component_code);
              if (comp && comp.status !== "ACTIVE") {
                refuse(409, `Chủ đề mẫu không được tham chiếu linh kiện đang ARCHIVED (${comp.name_vi}) (BR-13)`, "default_school_kit_json");
              }
            }
          }
        } catch {
          refuse(400, "Cấu trúc danh sách linh kiện gợi ý không hợp lệ", "default_school_kit_json");
        }
      }
    },
  },
  // BR-01, BR-09, BR-10: Đồ án IOT102
  projects: {
    read: ["Sinh viên", "Quản trị viên"],
    create: ["Sinh viên", "Quản trị viên"],
    update: ["Sinh viên", "Quản trị viên"],
    owner: { roles: ["Sinh viên"], column: "owner_user_id" },
    set: { owner_user_id: "me" },
    updateOnly: {
      // board, mode and Spec Card change only through /v1/projects/:id/spec-card, which checks them (BR-10, BR-13, BR-15)
      "Sinh viên": ["project_title", "topic_template_id", "status"],
      "Quản trị viên": ["project_title", "status"],
    },
    status: {
      column: "status",
      start: "DRAFT",
      flow: {
        DRAFT: ["SPEC_LOCKED", "ARCHIVED"],
        SPEC_LOCKED: ["GENERATED", "DRAFT", "ARCHIVED"],
        GENERATED: ["EDITING", "ARCHIVED"],
        EDITING: ["SPEC_LOCKED", "ARCHIVED"],
        ARCHIVED: ["DRAFT"],
      },
      history: "project_status_history",
      historyKey: "project_id",
    },
    async before({ action, row, before, user, get }) {
      if (action === "create") {
        await assertStudentCode(user);
        const mcu = await get("SELECT id FROM iot_components WHERE component_code = ? AND category = 'MCU' AND status = 'ACTIVE'", row.mcu_component_code);
        if (!mcu) refuse(400, "Mỗi đồ án phải chọn đúng 1 mạch Vi điều khiển đang ACTIVE (BR-15)", "mcu_component_code");
        // a new project starts empty whatever the browser sends (BR-09, BR-10)
        row.generation_count = 0;
        row.latest_version_no = 0;
        row.spec_card_json = JSON.stringify({ mcu_component_code: row.mcu_component_code, connectivity_mode: row.connectivity_mode, functions: [], required_components_tally: [{ component_code: row.mcu_component_code, qty_required: 1 }] });
        const quota = (await get("SELECT max_active_projects FROM system_quotas WHERE id = 1")) ?? { max_active_projects: 5 };
        const count = (await get("SELECT COUNT(*) AS n FROM projects WHERE owner_user_id = ? AND status != 'ARCHIVED'", user.id))?.n ?? 0;
        if (count >= quota.max_active_projects) {
          refuse(429, `Bạn đã đạt giới hạn tối đa ${quota.max_active_projects} đồ án đang hoạt động (BR-09). Hãy lưu trữ bớt đồ án cũ.`);
        }
      }
      // locking, generating, unlocking and restoring have their own routes with the Rule Engine, quota and snapshot checks (BR-09, BR-10)
      if (action === "update" && row.status !== undefined && row.status !== before.status && row.status !== "ARCHIVED") {
        refuse(409, "Trạng thái đồ án chỉ đổi qua các nút Chốt & Sinh giải pháp, Mở khóa chỉnh sửa hoặc Khôi phục (BR-10)", "status");
      }
    },
  },
  // BR-01, BR-09, BR-13: Linh kiện sẵn có (đồ trường phát)
  project_owned_items: {
    read: ["Sinh viên", "Quản trị viên"],
    create: ["Sinh viên", "Quản trị viên"],
    update: ["Sinh viên", "Quản trị viên"],
    owner: { roles: ["Sinh viên"], via: "project_id", parent: "projects" },
    updateOnly: { "Sinh viên": ["qty_owned"], "Quản trị viên": ["qty_owned"] },
    blockedWhen: [
      { parent: "projects", column: "project_id", field: "status", is: ["GENERATED", "SPEC_LOCKED", "ARCHIVED"], message: "Đồ án đã chốt không thể sửa linh kiện sẵn có khi chưa mở khóa chỉnh sửa (BR-10)" },
    ],
    async before({ row, get }) {
      if (row.qty_owned !== undefined && (row.qty_owned < 0 || row.qty_owned > 20)) {
        refuse(400, "Số lượng linh kiện sẵn có phải nằm trong đoạn 0..20 (BR-09)", "qty_owned");
      }
      if (row.component_id) {
        const comp = await get("SELECT component_code, status, name_vi FROM iot_components WHERE id = ?", row.component_id);
        if (comp && comp.status !== "ACTIVE") {
          refuse(409, `Linh kiện "${comp.name_vi}" đã ngừng kích hoạt (ARCHIVED) (BR-13)`, "component_id");
        }
        if (comp) row.component_code = comp.component_code; // the code always follows the chosen component
      }
    },
  },
  // BR-01, BR-09: Lịch sử hội thoại AI
  chat_messages: {
    read: ["Sinh viên", "Quản trị viên"],
    create: ["Sinh viên", "Quản trị viên"],
    update: [],
    owner: { roles: ["Sinh viên"], via: "project_id", parent: "projects" },
    set: { user_id: "me" },
    before({ row }) {
      if (row.sender_role !== "USER") refuse(403, "Chỉ máy chủ được ghi câu trả lời của AI", "sender_role");
      row.model_name = null;
      row.tokens_used = 0;
      row.spec_delta_json = "{}";
    },
  },
  // BR-11: Bản chụp giải pháp bất biến (Sinh qua /api/v1/projects/:id/generate; chỉ cho phép cập nhật checklist cắm dây)
  project_version_snapshots: {
    read: ["Sinh viên", "Quản trị viên"],
    create: [],
    update: ["Sinh viên", "Quản trị viên"],
    owner: { roles: ["Sinh viên"], via: "project_id", parent: "projects" },
    updateOnly: {
      "Sinh viên": ["checklist_progress_json"],
      "Quản trị viên": ["checklist_progress_json"],
    },
  },
  // BR-02, BR-08: Nhu cầu linh kiện ngoài kho
  unmet_component_requests: {
    read: ["Quản trị viên"],
    create: ["Sinh viên", "Quản trị viên"],
    update: ["Quản trị viên"],
    set: { user_id: "me" },
    status: {
      column: "resolution_status",
      start: "OPEN",
      flow: {
        OPEN: ["ADDED_TO_CATALOG", "WONT_SUPPORT"],
        ADDED_TO_CATALOG: ["WONT_SUPPORT"],
        WONT_SUPPORT: ["ADDED_TO_CATALOG"],
      },
      only: {
        ADDED_TO_CATALOG: ["Quản trị viên"],
        WONT_SUPPORT: ["Quản trị viên"],
      },
    },
  },
  // Lịch sử trạng thái đồ án (server append-only)
  project_status_history: {
    read: ["Sinh viên", "Quản trị viên"],
    create: [],
    update: [],
    owner: { roles: ["Sinh viên"], via: "project_id", parent: "projects" },
    set: { changed_by: "me", changed_at: "now" },
  },
  users: {
    read: ["Quản trị viên"],
    create: [],
    update: ["Quản trị viên"],
  },
  audit_logs: {
    read: ["Quản trị viên"],
    create: [],
    update: [],
  },
};
