// S-08 Thống kê vận hành — Theo dõi tỷ lệ sinh viên chốt giải pháp, Top chủ đề hot, Top linh kiện cần mua thêm và xử lý danh sách nhu cầu ngoài kho (US-014)
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chart, Kpis } from "../components/Charts.jsx";
import { DataTable } from "../components/DataTable.jsx";
import { Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { changed, shake } from "../lib/motion.js";

const UNMET_STATUS_LABEL = {
  OPEN: { text: "Chờ xử lý", tone: "warn" },
  ADDED_TO_CATALOG: { text: "Đã bổ sung vào kho", tone: "ok" },
  WONT_SUPPORT: { text: "Không hỗ trợ", tone: "muted" },
};

const UNMET_COLUMNS = [
  { name: "requested_keyword", label: "Từ khóa yêu cầu" },
  { name: "suggested_alternative", label: "Gợi ý thay thế", render: (r) => r.suggested_alternative || "—" },
  {
    name: "resolution_status",
    label: "Trạng thái",
    render: (r) => {
      const st = UNMET_STATUS_LABEL[r.resolution_status] ?? { text: r.resolution_status, tone: "neutral" };
      return <span className={`tag status-${st.tone}`}>{st.text}</span>;
    },
  },
];

export default function Screen() {
  const go = useNavigate();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [appliedRange, setAppliedRange] = useState({ from: "", to: "" });
  const [filterErr, setFilterErr] = useState(null);
  const filterFormRef = useRef(null);

  const overviewQuery =
    appliedRange.from && appliedRange.to
      ? `/v1/admin/analytics/overview?from_date=${encodeURIComponent(appliedRange.from)}&to_date=${encodeURIComponent(appliedRange.to)}`
      : "/v1/admin/analytics/overview";

  const { data, error, loading, reload } = useGet("/reports/S-08", [
    "projects",
    "project_version_snapshots",
    "unmet_component_requests",
    "iot_components",
    "chat_messages",
  ]);
  const {
    data: overview,
    error: ovError,
    reload: reloadOverview,
  } = useGet(overviewQuery, ["projects", "project_version_snapshots", "unmet_component_requests"]);

  const applyDateFilter = (e) => {
    e.preventDefault();
    setFilterErr(null);
    if ((fromDate && !toDate) || (!fromDate && toDate)) {
      setFilterErr("Vui lòng chọn đầy đủ cả Từ ngày và Đến ngày.");
      shake(filterFormRef.current);
      return;
    }
    if (fromDate && toDate && fromDate > toDate) {
      setFilterErr("Khoảng ngày lọc không hợp lệ: Từ ngày phải nhỏ hơn hoặc bằng Đến ngày.");
      shake(filterFormRef.current);
      return;
    }
    setAppliedRange({ from: fromDate, to: toDate });
    changed(filterFormRef.current);
  };

  const resetDateFilter = () => {
    setFromDate("");
    setToDate("");
    setFilterErr(null);
    setAppliedRange({ from: "", to: "" });
  };

  const updateUnmetStatus = async (row, nextStatus, reloadTable, ev) => {
    const btn = ev?.currentTarget;
    try {
      await api.patch(`/v1/admin/unmet-requests/${row.id}`, { resolution_status: nextStatus });
      if (btn) changed(btn);
      toast(`Đã cập nhật nhu cầu "${row.requested_keyword}"`);
      reloadTable?.();
      await Promise.all([reload(), reloadOverview()]);
    } catch (err) {
      toast(err);
    }
  };

  return (
    <main className="page" data-screen="S-08">
      <header>
        <div>
          <h1>Thống kê vận hành</h1>
          <p>Theo dõi tỷ lệ sinh viên chốt giải pháp, Top chủ đề hot, Top linh kiện cần mua thêm và xử lý danh sách nhu cầu ngoài kho</p>
        </div>
        <form ref={filterFormRef} className="row-actions" onSubmit={applyDateFilter} noValidate style={{ alignItems: "flex-end" }}>
          <label className="field">
            <span>Từ ngày</span>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Đến ngày</span>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </label>
          <button type="submit" data-motion="status" className="btn primary">
            Lọc khoảng ngày
          </button>
          {(fromDate || toDate || appliedRange.from) && (
            <button type="button" className="btn quiet" onClick={resetDateFilter}>
              Đặt lại
            </button>
          )}
        </form>
      </header>

      {filterErr && (
        <p className="error" role="alert">
          {filterErr}
        </p>
      )}
      {(error || ovError) && !data && (
        <Failed error={error || ovError} retry={reload}>
          Khoảng ngày lọc không hợp lệ (ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc) hoặc lỗi tải dữ liệu.
        </Failed>
      )}
      {loading && !data && <Loading />}

      {data && (
        <>
          <Kpis items={data.kpis} />
          <div className="dash">
            {data.charts.map((c) => (
              <section key={c.label} className="panel">
                <Chart c={c} />
              </section>
            ))}
          </div>
        </>
      )}

      {overview && (
        <section className="panel" style={{ display: "grid", gap: "12px" }}>
          <div className="fn-head">
            <div>
              <h2>Top linh kiện sinh viên cần mua thêm</h2>
              <small className="muted">
                Tỷ lệ chốt giải pháp: <strong>{overview.funnel?.conversion_rate_pct ?? 0}%</strong> (
                {overview.funnel?.generated_projects ?? 0}/{overview.funnel?.total_projects ?? 0} đồ án)
              </small>
            </div>
            <span className="tag status-info">{overview.top_to_buy_components?.length ?? 0} mã</span>
          </div>
          <ul className="fn-list">
            {(overview.top_to_buy_components ?? []).map((item) => (
              <li key={item.component_code} className="fn-item">
                <div className="fn-head">
                  <div>
                    <strong>{item.name_vi}</strong>
                    <div className="mono" style={{ fontSize: "var(--text-0)", color: "var(--color-ink-muted)" }}>
                      {item.component_code}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <strong>{Number(item.total_estimated_vnd ?? 0).toLocaleString("vi-VN")} đ</strong>
                    <div style={{ fontSize: "var(--text-0)", color: "var(--color-ink-muted)" }}>SL mua: {item.total_qty_to_buy}</div>
                  </div>
                </div>
              </li>
            ))}
            {(overview.top_to_buy_components ?? []).length === 0 && (
              <li className="fn-item">Chưa có dữ liệu mua thêm trong khoảng ngày đã chọn.</li>
            )}
          </ul>
        </section>
      )}

      <section style={{ display: "grid", gap: "10px" }}>
        <div className="fn-head">
          <div>
            <h2>Nhu cầu linh kiện ngoài Kho IOT102 (BR-08)</h2>
            <small className="muted">Ghi nhận tự động khi sinh viên hỏi linh kiện chưa có trong Kho chuẩn</small>
          </div>
          {overview && <span className="tag status-warn">Chờ xử lý: {overview.open_unmet_count ?? 0}</span>}
        </div>
        <DataTable
          table="unmet_component_requests"
          columns={UNMET_COLUMNS}
          filters={["resolution_status"]}
          empty="Chưa có yêu cầu linh kiện ngoài kho nào."
          error="Không tải được danh sách nhu cầu ngoài kho."
          actions={(u, reloadTable) => (
            <>
              {u.resolution_status === "OPEN" && (
                <button
                  type="button"
                  className="btn quiet"
                  onClick={() => go(`/kho-linh-kien?prefill=${encodeURIComponent(u.requested_keyword)}`)}
                >
                  + Nhập vào Kho
                </button>
              )}
              {u.resolution_status !== "ADDED_TO_CATALOG" && (
                <button
                  type="button"
                  data-motion="approve"
                  className="btn quiet"
                  onClick={(ev) => updateUnmetStatus(u, "ADDED_TO_CATALOG", reloadTable, ev)}
                >
                  Đã bổ sung vào kho
                </button>
              )}
              {u.resolution_status !== "WONT_SUPPORT" && (
                <button
                  type="button"
                  data-motion="reject"
                  className="btn quiet"
                  onClick={(ev) => updateUnmetStatus(u, "WONT_SUPPORT", reloadTable, ev)}
                >
                  Không hỗ trợ
                </button>
              )}
              {u.resolution_status !== "OPEN" && (
                <button
                  type="button"
                  data-motion="status"
                  className="btn quiet"
                  onClick={(ev) => updateUnmetStatus(u, "OPEN", reloadTable, ev)}
                >
                  Mở lại
                </button>
              )}
            </>
          )}
        />
      </section>
    </main>
  );
}
