// S-07 Chủ đề & Quota — Quản lý danh mục Chủ đề đồ án mẫu IOT102 kèm đồ trường thường phát và điều chỉnh trần Quota miễn phí toàn hệ thống (US-013)
import { useEffect, useRef, useState } from "react";
import { DataTable } from "../components/DataTable.jsx";
import { HolidayEmblem } from "../components/HolidayMotifs.jsx";
import { HolidayThemeModal } from "../components/HolidayThemeModal.jsx";
import { SchoolKitBuilder, SuggestedFunctionsBuilder } from "../components/JsonVisualBuilders.jsx";
import { Modal } from "../components/Modal.jsx";
import { RecordForm } from "../components/RecordForm.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useGet } from "../lib/data.js";
import { changed, shake } from "../lib/motion.js";
import { useTheme } from "../lib/theme.jsx";

const TOPIC_ENUM_LABELS = {
  status: {
    ACTIVE: "Đang mở",
    ARCHIVED: "Đã ẩn",
  },
};

const COLUMNS = [
  { name: "topic_slug", label: "Mã chủ đề", render: (r) => <span className="mono">{r.topic_slug}</span> },
  { name: "title_vi", label: "Tên chủ đề" },
  {
    name: "status",
    label: "Trạng thái",
    render: (r) => (
      <span className={`tag ${r.status === "ACTIVE" ? "status-ok" : "status-muted"}`}>
        {TOPIC_ENUM_LABELS.status[r.status] ?? r.status}
      </span>
    ),
  },
  { name: "description_vi", label: "Mô tả đề tài" },
];
const FIELDS = [
  { name: "topic_slug", label: "Mã chủ đề" },
  { name: "title_vi", label: "Tên chủ đề" },
  { name: "description_vi", label: "Mô tả đề tài" },
  { name: "status", label: "Trạng thái" },
];

export default function Screen() {
  const { can } = useAuth();
  const { effective, config } = useTheme();
  const [edit, setEdit] = useState(null); // null | {} (new) | row
  const [kitJson, setKitJson] = useState("[]");
  const [funcsJson, setFuncsJson] = useState("[]");
  const [quotaOpen, setQuotaOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const { data: quotaData, reload: reloadQuota } = useGet("/v1/quotas/me", ["system_quotas"]);
  const { data: compData } = useGet("/v1/catalog/components", ["iot_components"]);
  const components = compData?.items ?? [];

  const openEdit = (row) => {
    setKitJson(row?.default_school_kit_json ?? "[]");
    setFuncsJson(row?.suggested_functions_json ?? "[]");
    setEdit(row);
  };

  const [maxProjects, setMaxProjects] = useState("5");
  const [maxGenerations, setMaxGenerations] = useState("5");
  const [maxChats, setMaxChats] = useState("40");
  const [quotaErr, setQuotaErr] = useState(null);
  const [quotaBusy, setQuotaBusy] = useState(false);
  const quotaFormRef = useRef(null);

  useEffect(() => {
    const limits = quotaData?.limits;
    if (!limits) return;
    setMaxProjects(String(limits.max_active_projects ?? 5));
    setMaxGenerations(String(limits.max_generations_per_project ?? 5));
    setMaxChats(String(limits.max_daily_chat_messages ?? 40));
  }, [quotaData]);

  const saveQuota = async (e) => {
    e.preventDefault();
    setQuotaErr(null);
    setQuotaBusy(true);
    try {
      await api.put("/v1/admin/quotas", {
        max_active_projects: Number(maxProjects),
        max_generations_per_project: Number(maxGenerations),
        max_daily_chat_messages: Number(maxChats),
      });
      changed(quotaFormRef.current);
      toast("Đã cập nhật cấu hình Quota miễn phí toàn hệ thống (BR-16)");
      await reloadQuota();
      setQuotaOpen(false);
    } catch (err) {
      setQuotaErr(err?.message ?? "Giá trị Quota nằm ngoài ngưỡng an toàn");
      shake(quotaFormRef.current);
      toast(err);
    } finally {
      setQuotaBusy(false);
    }
  };

  const limits = quotaData?.limits ?? {
    max_active_projects: 5,
    max_generations_per_project: 5,
    max_daily_chat_messages: 40,
  };

  return (
    <main className="page" data-screen="S-07">
      <header>
        <div>
          <h1>Chủ đề & Quota</h1>
          <p>Quản lý danh mục Chủ đề đồ án mẫu IOT102 kèm đồ trường thường phát và điều chỉnh trần Quota miễn phí toàn hệ thống</p>
        </div>
        <div className="row-actions">
          <button type="button" className="btn quiet" onClick={() => setThemeOpen(true)}>
            <HolidayEmblem kind={effective?.motif_kind} size={16} /> Giao diện lễ hội
          </button>
          {can("update", "system_quotas") && (
            <button type="button" className="btn quiet" onClick={() => setQuotaOpen(true)}>
              Cấu hình Quota miễn phí
            </button>
          )}
          {can("create", "topic_templates") && (
            <button type="button" className="btn primary" onClick={() => openEdit({})}>
              Thêm chủ đề mẫu
            </button>
          )}
        </div>
      </header>

      <section className="quota-strip" aria-label="Cấu hình Quota miễn phí và Giao diện hiện hành">
        <div className="quota-pill">
          <span>Số Project tối đa / tài khoản (1–50)</span>
          <strong>{limits.max_active_projects}</strong>
        </div>
        <div className="quota-pill">
          <span>Số lần sinh giải pháp / Project (1–20)</span>
          <strong>{limits.max_generations_per_project}</strong>
        </div>
        <div className="quota-pill">
          <span>Lượt chat AI tối đa / ngày (5–500)</span>
          <strong>{limits.max_daily_chat_messages}</strong>
        </div>
        <div className="quota-pill quota-pill-theme">
          <div className="quota-pill-meta">
            <span>Giao diện lễ hội</span>
            <small className="muted">{config?.mode === "auto" ? "Tự động theo lịch" : "Admin chọn thủ công"}</small>
          </div>
          <button type="button" className="btn quiet sm quota-theme-btn" onClick={() => setThemeOpen(true)}>
            <HolidayEmblem kind={effective?.motif_kind} size={15} />
            <strong>{effective?.short_vi ?? "Mặc định"}</strong>
          </button>
        </div>
      </section>

      <DataTable
        table="topic_templates"
        columns={COLUMNS}
        filters={["status"]}
        enumLabels={TOPIC_ENUM_LABELS}
        empty='Chưa có chủ đề mẫu nào. Bấm "Thêm chủ đề mẫu" để tạo bộ gợi ý cho sinh viên.'
        error="Chưa tải được danh mục chủ đề mẫu hoặc cấu hình Quota. Bấm Thử lại."
        actions={(row) => (
          <>
            {can("update", "topic_templates") && (
              <button type="button" className="btn quiet" onClick={() => openEdit(row)}>
                Chỉnh sửa chủ đề
              </button>
            )}
          </>
        )}
      />
      {edit && (
        <Modal title={edit.id ? "Chỉnh sửa chủ đề đồ án mẫu IOT102" : "Thêm chủ đề mẫu"} onClose={() => setEdit(null)} wide>
          <RecordForm
            table="topic_templates"
            fields={FIELDS}
            item={edit.id ? edit : undefined}
            initial={edit}
            fixed={{ default_school_kit_json: kitJson, suggested_functions_json: funcsJson }}
            submit={edit.id ? "Lưu cập nhật" : "Thêm chủ đề mẫu"}
            done={() => setEdit(null)}
            onCancel={() => setEdit(null)}
          >
            <SchoolKitBuilder components={components} value={kitJson} onChange={setKitJson} />
            <SuggestedFunctionsBuilder value={funcsJson} onChange={setFuncsJson} />
          </RecordForm>
        </Modal>
      )}
      {quotaOpen && (
        <Modal title="Cấu hình Quota miễn phí toàn hệ thống (BR-16)" onClose={() => setQuotaOpen(false)}>
          <form ref={quotaFormRef} onSubmit={saveQuota} noValidate style={{ display: "grid", gap: "12px" }}>
            <label className="field">
              <span>Số Project tối đa mỗi tài khoản (1–50)</span>
              <input type="number" min={1} max={50} value={maxProjects} onChange={(e) => setMaxProjects(e.target.value)} />
            </label>
            <label className="field">
              <span>Số lần sinh giải pháp tối đa mỗi Project (1–20)</span>
              <input type="number" min={1} max={20} value={maxGenerations} onChange={(e) => setMaxGenerations(e.target.value)} />
            </label>
            <label className="field">
              <span>Số tin nhắn AI tối đa mỗi ngày (5–500)</span>
              <input type="number" min={5} max={500} value={maxChats} onChange={(e) => setMaxChats(e.target.value)} />
            </label>
            {quotaErr && (
              <p className="error" role="alert">
                {quotaErr}
              </p>
            )}
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setQuotaOpen(false)}>
                Hủy
              </button>
              <button type="submit" data-motion="save" className="btn primary" disabled={quotaBusy}>
                {quotaBusy ? "Đang lưu..." : "Lưu cấu hình Quota"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {themeOpen && <HolidayThemeModal onClose={() => setThemeOpen(false)} />}
    </main>
  );
}
