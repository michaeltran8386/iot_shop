// S-02 Đồ án của tôi — Quản lý đồ án IOT102 gọn rõ: tách tab Đang hoạt động / Đã lưu trữ, Xóa bớt giải phóng slot & Khôi phục, kèm mẹo hướng dẫn (US-002)
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNarrow } from "../components/DataTable.jsx";
import { Modal } from "../components/Modal.jsx";
import { useFlip } from "../components/Motion.jsx";
import { launchOnboardingTour } from "../components/OnboardingTour.jsx";
import { Empty, Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { openWith } from "../lib/motion.js";

const MCU_LABEL = {
  MCU_ARDUINO_UNO_R3: "Uno R3",
  MCU_ESP8266_NODEMCU: "ESP8266",
  MCU_ESP32_DEVKIT_V1: "ESP32",
};

const CONN_LABEL = {
  OFFLINE: "Offline",
  BLYNK: "Blynk",
  SUPABASE_WEB: "Supabase",
};

const STATUS_META = {
  DRAFT: { label: "Nháp", tone: "neutral" },
  EDITING: { label: "Đang chỉnh sửa", tone: "warn" },
  SPEC_LOCKED: { label: "Đã chốt Spec", tone: "info" },
  GENERATED: { label: "Đã sinh giải pháp", tone: "ok" },
  ARCHIVED: { label: "Đã lưu trữ", tone: "muted" },
};

const TIP_KEY = "iot102_hide_s02_tip";

export default function Screen() {
  const go = useNavigate();
  const narrow = useNarrow(760);

  const { data: listData, loading, error, reload } = useGet("/projects?size=100", ["projects"]);
  const { data: quota, reload: reloadQuota } = useGet("/v1/quotas/me", ["projects", "chat_messages"]);
  const { data: catalogTopics } = useGet("/v1/catalog/topics", ["topic_templates"]);

  const [tab, setTab] = useState("active");
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortAsc, setSortAsc] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [hideTip, setHideTip] = useState(() => localStorage.getItem(TIP_KEY) === "1");
  const listRef = useRef(null);

  const topicMap = useMemo(
    () => new Map((catalogTopics?.items ?? []).map((t) => [t.id, t.title_vi])),
    [catalogTopics],
  );

  const allProjects = listData?.items ?? [];
  const activeCount = useMemo(() => allProjects.filter((p) => p.status !== "ARCHIVED").length, [allProjects]);
  const archivedCount = allProjects.length - activeCount;

  const visibleRows = useMemo(() => {
    const keyword = q.trim().toLowerCase();
    const filtered = allProjects.filter((p) => {
      const inTab = tab === "archived" ? p.status === "ARCHIVED" : p.status !== "ARCHIVED";
      if (!inTab) return false;
      if (tab === "active" && statusFilter && p.status !== statusFilter) return false;
      if (!keyword) return true;
      const topicTitle = topicMap.get(p.topic_template_id) ?? "";
      return `${p.project_title} ${topicTitle} ${MCU_LABEL[p.mcu_component_code] ?? p.mcu_component_code}`.toLowerCase().includes(keyword);
    });
    return sortAsc ? [...filtered].sort((a, b) => a.project_title.localeCompare(b.project_title, "vi")) : filtered;
  }, [allProjects, tab, statusFilter, q, topicMap, sortAsc]);

  useFlip(listRef, [visibleRows.map((r) => r.id).join()]);

  const dismissTip = () => {
    localStorage.setItem(TIP_KEY, "1");
    setHideTip(true);
  };

  const doArchive = async (row) => {
    setBusyId(row.id);
    try {
      await api.post(`/v1/projects/${row.id}/archive`, {});
      setConfirmArchive(null);
      toast(`Đã chuyển "${row.project_title}" sang Đã lưu trữ — giải phóng 1 chỗ tạo mới`);
      await Promise.all([reload(), reloadQuota()]);
    } catch (err) {
      toast(err);
    } finally {
      setBusyId(null);
    }
  };

  const doRestore = async (row) => {
    setBusyId(row.id);
    try {
      await api.post(`/v1/projects/${row.id}/restore`, {});
      toast(`Đã khôi phục "${row.project_title}" về danh sách Đang hoạt động`);
      setTab("active");
      await Promise.all([reload(), reloadQuota()]);
    } catch (err) {
      toast(err);
    } finally {
      setBusyId(null);
    }
  };

  const renderActions = (row) => (
    <div className="row-actions">
      <button
        type="button"
        className="btn quiet sm"
        data-motion="open"
        onClick={(e) => openWith(e.currentTarget.closest("[data-flip]"), () => go(`/chat-ai-spec-card/${row.id}`))}
      >
        Mở Chat AI
      </button>
      {row.latest_version_no > 0 && (
        <button type="button" className="btn quiet sm" onClick={() => go(`/ho-so-mach-noi-day/${row.id}`)}>
          Hồ sơ v{row.latest_version_no}
        </button>
      )}
      {row.status !== "ARCHIVED" ? (
        <button
          type="button"
          className="btn quiet danger-ghost sm"
          data-motion="remove"
          disabled={busyId === row.id}
          title="Chuyển vào Đã lưu trữ để giải phóng 1 slot tạo đồ án mới (vẫn xem lại hoặc khôi phục được)"
          onClick={() => setConfirmArchive(row)}
        >
          Xóa bớt
        </button>
      ) : (
        <button
          type="button"
          className="btn quiet sm"
          data-motion="status"
          disabled={busyId === row.id}
          onClick={() => doRestore(row)}
        >
          {busyId === row.id ? "Đang khôi phục..." : "Khôi phục"}
        </button>
      )}
    </div>
  );

  return (
    <main className="page compact" data-screen="S-02">
      <header className="compact-header">
        <div>
          <h1>Đồ án của tôi</h1>
          <p>Chọn đồ án để chat AI chốt giải pháp, hoặc xóa bớt đồ án cũ để nhường chỗ tạo mới</p>
        </div>
        <div className="row-actions">
          {quota && (
            <section className="inline-quotas" aria-label="Hạn mức hiện tại">
              <span className="tag">
                Hoạt động: <strong>{quota.usage.active_projects}/{quota.limits.max_active_projects}</strong>
              </span>
              <span className="tag">
                Chat hôm nay: <strong>{quota.usage.daily_chat_messages}/{quota.limits.max_daily_chat_messages}</strong>
              </span>
            </section>
          )}
          <button type="button" className="btn primary" data-tour="create-project" onClick={() => go("/khai-bao-do-an")}>
            + Tạo đồ án mới
          </button>
        </div>
      </header>

      {!hideTip && (
        <section className="guide-strip" aria-label="Mẹo sử dụng nhanh">
          <div className="guide-strip-text">
            <strong>Mẹo nhanh:</strong> Bấm <b>Mở Chat AI</b> ở dòng đồ án để chỉnh chức năng &amp; sinh code <code>.ino</code>. Khi đầy giới hạn <b>{quota?.limits?.max_active_projects ?? 5} đồ án</b>, bấm <b>Xóa bớt</b> để chuyển sang tab <i>Đã lưu trữ</i> — giải phóng slot mà không mất lịch sử cũ.
          </div>
          <div className="row-actions">
            <button type="button" className="btn quiet sm" onClick={launchOnboardingTour}>
              ▶ Tour tương tác
            </button>
            <button type="button" className="btn quiet sm" onClick={dismissTip}>
              Đã hiểu
            </button>
          </div>
        </section>
      )}

      <div className="list-toolbar">
        <div className="seg-tabs" role="tablist" aria-label="Lọc trạng thái lưu trữ">
          <button
            type="button"
            role="tab"
            className="seg-tab"
            aria-selected={tab === "active"}
            onClick={() => setTab("active")}
          >
            Đang hoạt động ({activeCount})
          </button>
          <button
            type="button"
            role="tab"
            className="seg-tab"
            aria-selected={tab === "archived"}
            onClick={() => setTab("archived")}
          >
            Đã lưu trữ ({archivedCount})
          </button>
        </div>

        <div className="toolbar-filters">
          <input
            type="search"
            className="compact-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm tên đồ án, chủ đề, mạch..."
            aria-label="Tìm kiếm đồ án"
          />
          {tab === "active" && (
            <select
              className="compact-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Lọc trạng thái"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="DRAFT">Nháp</option>
              <option value="EDITING">Đang chỉnh sửa</option>
              <option value="GENERATED">Đã sinh giải pháp</option>
            </select>
          )}
        </div>
      </div>

      {error && !listData && (
        <Failed error={error} retry={reload}>
          Chưa tải được danh sách đồ án IOT102. Kiểm tra kết nối rồi bấm Thử lại.
        </Failed>
      )}
      {loading && !listData && <Loading rows={4} />}

      {!loading && visibleRows.length === 0 && !error && (
        <Empty
          action={
            tab === "active" ? (
              <button type="button" className="btn primary" onClick={() => go("/khai-bao-do-an")}>
                + Tạo đồ án mới
              </button>
            ) : null
          }
        >
          {tab === "active"
            ? 'Chưa có đồ án đang hoạt động phù hợp. Bấm "+ Tạo đồ án mới" để bắt đầu.'
            : "Chưa có đồ án nào được chuyển vào kho lưu trữ."}
        </Empty>
      )}

      {visibleRows.length > 0 && (
        narrow ? (
          <ul className="cards" ref={listRef} data-motion="flip">
            {visibleRows.map((row) => {
              const sm = STATUS_META[row.status] ?? { label: row.status, tone: "neutral" };
              return (
                <li key={row.id} data-flip={row.id}>
                  <div className="lead">
                    <span>Đồ án</span>
                    <b>{row.project_title}</b>
                  </div>
                  <div>
                    <span>Mạch &amp; Kết nối</span>
                    <b>{MCU_LABEL[row.mcu_component_code] ?? row.mcu_component_code} · {CONN_LABEL[row.connectivity_mode] ?? row.connectivity_mode}</b>
                  </div>
                  <div>
                    <span>Trạng thái</span>
                    <span className={`tag status-${sm.tone}`}>{sm.label} ({row.generation_count ?? 0}/5)</span>
                  </div>
                  {renderActions(row)}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="scroll" data-motion="flip">
            <table className="compact-table">
              <thead>
                <tr>
                  <th aria-sort={sortAsc ? "ascending" : "none"}>
                    <button type="button" onClick={() => setSortAsc(!sortAsc)}>
                      Đồ án &amp; Chủ đề {sortAsc ? "↑" : "↕"}
                    </button>
                  </th>
                  <th>Mạch &amp; Kết nối</th>
                  <th>Trạng thái &amp; Bản sinh</th>
                  <th style={{ textAlign: "right" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody ref={listRef}>
                {visibleRows.map((row) => {
                  const sm = STATUS_META[row.status] ?? { label: row.status, tone: "neutral" };
                  const topicTitle = topicMap.get(row.topic_template_id) ?? "Chủ đề tự chọn";
                  return (
                    <tr key={row.id} data-flip={row.id}>
                      <td>
                        <div className="project-title-cell">{row.project_title}</div>
                        <div className="muted" style={{ fontSize: "12px" }}>{topicTitle}</div>
                      </td>
                      <td>
                        <div className="chip-row">
                          <span className="tag">{MCU_LABEL[row.mcu_component_code] ?? row.mcu_component_code}</span>
                          <span className="tag">{CONN_LABEL[row.connectivity_mode] ?? row.connectivity_mode}</span>
                        </div>
                      </td>
                      <td>
                        <div className="chip-row" style={{ alignItems: "center" }}>
                          <span className={`tag status-${sm.tone}`}>{sm.label}</span>
                          <span className="mono muted" style={{ fontSize: "12px" }}>
                            {row.latest_version_no ? `v${row.latest_version_no} · ` : ""}{row.generation_count ?? 0}/5
                          </span>
                        </div>
                      </td>
                      <td>{renderActions(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {confirmArchive && (
        <Modal title="Xóa bớt đồ án (chuyển vào Đã lưu trữ)" onClose={() => setConfirmArchive(null)}>
          <div style={{ display: "grid", gap: "14px" }}>
            <p style={{ margin: 0 }}>
              Bạn có muốn chuyển đồ án <strong>{confirmArchive.project_title}</strong> sang tab <b>Đã lưu trữ</b> không?
            </p>
            <p className="muted" style={{ margin: 0, fontSize: "14px" }}>
              Đồ án sẽ giải phóng ngay <b>1 chỗ</b> trong hạn mức đang hoạt động (nhưng vẫn giữ nguyên toàn bộ lịch sử chat &amp; code <code>.ino</code> để bạn xem lại hoặc khôi phục bất kỳ lúc nào).
            </p>
            <div className="row-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn quiet" onClick={() => setConfirmArchive(null)}>
                Giữ lại
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busyId === confirmArchive.id}
                onClick={() => doArchive(confirmArchive)}
              >
                {busyId === confirmArchive.id ? "Đang xử lý..." : "Xác nhận xóa bớt"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </main>
  );
}
