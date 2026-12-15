// S-02 Đồ án của tôi — Quản lý danh sách đồ án IOT102 của chính sinh viên kèm trạng thái, số lần đã sinh giải pháp và bộ đếm Quota miễn phí (US-002)
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { DataTable } from "../components/DataTable.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";

const MCU_LABEL = {
  MCU_ARDUINO_UNO_R3: "Arduino Uno R3",
  MCU_ESP8266_NODEMCU: "ESP8266 NodeMCU",
  MCU_ESP32_DEVKIT_V1: "ESP32 DevKit V1",
};

const CONN_LABEL = {
  OFFLINE: "Offline",
  BLYNK: "Blynk Cloud",
  SUPABASE_WEB: "Supabase Web",
};

const STATUS_META = {
  DRAFT: { label: "Nháp", tone: "neutral" },
  EDITING: { label: "Đang chỉnh sửa", tone: "warn" },
  SPEC_LOCKED: { label: "Đã chốt Spec", tone: "info" },
  GENERATED: { label: "Đã sinh giải pháp", tone: "ok" },
  ARCHIVED: { label: "Đã lưu trữ", tone: "muted" },
};

export default function Screen() {
  const go = useNavigate();
  const { data: quota, reload: reloadQuota } = useGet("/v1/quotas/me", ["projects", "chat_messages"]);
  const { data: catalogTopics } = useGet("/v1/catalog/topics", ["topic_templates"]);
  const topicMap = useMemo(
    () => new Map((catalogTopics?.items ?? []).map((t) => [t.id, t.title])),
    [catalogTopics],
  );

  const columns = useMemo(
    () => [
      {
        name: "project_title",
        label: "Tên đồ án",
        render: (r) => <span className="project-title-cell">{r.project_title}</span>,
      },
      {
        name: "topic_template_id",
        label: "Chủ đề mẫu",
        render: (r) => topicMap.get(r.topic_template_id) ?? (r.topic_template_id ? `Chủ đề #${r.topic_template_id}` : "Tự chọn"),
      },
      {
        name: "mcu_component_code",
        label: "Mạch vi điều khiển chính",
        render: (r) => MCU_LABEL[r.mcu_component_code] ?? r.mcu_component_code,
      },
      {
        name: "connectivity_mode",
        label: "Chế độ điều khiển từ xa",
        render: (r) => <span className="tag">{CONN_LABEL[r.connectivity_mode] ?? r.connectivity_mode}</span>,
      },
      {
        name: "status",
        label: "Trạng thái",
        render: (r) => {
          const m = STATUS_META[r.status] ?? { label: r.status, tone: "neutral" };
          return <span className={`tag status-${m.tone}`}>{m.label}</span>;
        },
      },
      {
        name: "generation_count",
        label: "Số lần đã sinh giải pháp",
        render: (r) => <span className="mono">{r.generation_count ?? 0}/5</span>,
      },
    ],
    [topicMap],
  );

  const archiveProject = async (row, reload) => {
    try {
      await api.post(`/v1/projects/${row.id}/archive`, {});
      toast(`Đã lưu trữ đồ án "${row.project_title}"`);
      reload();
      reloadQuota();
    } catch (err) {
      toast(err);
    }
  };

  return (
    <main className="page" data-screen="S-02">
      <header>
        <div>
          <h1>Đồ án của tôi</h1>
          <p>Quản lý danh sách đồ án IOT102 của nhóm, trạng thái chốt phương án và hạn mức miễn phí</p>
        </div>
        <button type="button" className="btn primary" onClick={() => go("/khai-bao-do-an")}>
          Tạo đồ án mới
        </button>
      </header>

      {quota && (
        <section className="quota-strip" aria-label="Hạn mức miễn phí">
          <div className="quota-pill">
            <span>Đồ án đang hoạt động</span>
            <strong>
              {quota.usage.active_projects} / {quota.limits.max_active_projects}
            </strong>
          </div>
          <div className="quota-pill">
            <span>Lượt chat AI hôm nay</span>
            <strong>
              {quota.usage.daily_chat_messages} / {quota.limits.max_daily_chat_messages}
            </strong>
          </div>
          <div className="quota-pill">
            <span>Lượt tái sinh tối đa / đồ án</span>
            <strong>{quota.limits.max_generations_per_project} lần</strong>
          </div>
        </section>
      )}

      <DataTable
        table="projects"
        columns={columns}
        filters={["status", "connectivity_mode"]}
        empty='Bạn chưa có đồ án IOT102 nào. Bấm "Tạo đồ án mới" để chọn chủ đề và khai báo linh kiện trường phát.'
        error="Chưa tải được danh sách đồ án IOT102. Kiểm tra kết nối rồi bấm Thử lại."
        actions={(row, reload) => (
          <>
            <button type="button" className="btn quiet" onClick={() => go(`/chat-ai-spec-card/${row.id}`)}>
              Mở không gian tư vấn
            </button>
            {row.latest_version_no > 0 && (
              <button type="button" className="btn quiet" onClick={() => go(`/ho-so-mach-noi-day/${row.id}`)}>
                Hồ sơ giải pháp (v{row.latest_version_no})
              </button>
            )}
            {row.status !== "ARCHIVED" && (
              <button type="button" className="btn quiet" onClick={() => archiveProject(row, reload)}>
                Lưu trữ
              </button>
            )}
          </>
        )}
      />
    </main>
  );
}
