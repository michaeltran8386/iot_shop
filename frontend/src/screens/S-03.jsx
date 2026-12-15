// S-03 Khai báo đồ án — Chọn chủ đề mẫu IOT102, chọn đúng 1 mạch vi điều khiển chính và khai báo số lượng linh kiện trường phát sẵn có (US-003, US-004)
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { DataTable } from "../components/DataTable.jsx";
import { Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useGet } from "../lib/data.js";
import { changed, shake } from "../lib/motion.js";

const formatVoltage = (v) => String(v ?? "").replace(/_/g, "/");

const MCU_DESCRIPTIONS = {
  MCU_ARDUINO_UNO_R3: {
    badge: "5V Logic · Không WiFi",
    note: "Phù hợp đồ án Offline cơ bản (LCD, Servo, Siêu âm, Relay). Không hỗ trợ trực tiếp Blynk/Supabase (BR-03).",
  },
  MCU_ESP8266_NODEMCU: {
    badge: "3.3V Logic · WiFi tích hợp",
    note: "Có WiFi sẵn cho Blynk/Supabase, nhưng ít chân GPIO khả dụng (chú ý nếu nối nhiều cảm biến/relay).",
  },
  MCU_ESP32_DEVKIT_V1: {
    badge: "3.3V Logic · WiFi + Bluetooth",
    note: "Khuyên dùng cho đồ án nhiều cảm biến + Blynk/Supabase Web nhờ nhiều chân GPIO, I2C, PWM và ADC.",
  },
};

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function Screen() {
  const { id } = useParams();
  const go = useNavigate();
  const { user } = useAuth();
  const isEdit = Boolean(id);

  const { data: topicsData, error: topicsErr, reload: reloadTopics } = useGet("/v1/catalog/topics", ["topic_templates"]);
  const { data: compData, error: compErr, reload: reloadComps } = useGet("/v1/catalog/components", ["iot_components"]);
  const { data: quota } = useGet("/v1/quotas/me", ["projects"]);
  const { data: workspace, loading: wsLoading, error: wsErr } = useGet(id ? `/v1/projects/${id}/workspace` : null, ["projects", "project_owned_items"]);

  const topics = topicsData?.items ?? [];
  const components = compData?.items ?? [];
  const mcus = useMemo(() => components.filter((c) => c.category === "MCU"), [components]);
  const peripherals = useMemo(() => components.filter((c) => c.category !== "MCU"), [components]);

  const [projectTitle, setProjectTitle] = useState("");
  const [topicId, setTopicId] = useState("");
  const [mcuCode, setMcuCode] = useState("MCU_ESP32_DEVKIT_V1");
  const [connectivity, setConnectivity] = useState("BLYNK");
  const [ownedQty, setOwnedQty] = useState({});
  const [busy, setBusy] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [err, setErr] = useState(null);
  const formRef = useRef(null);

  useEffect(() => {
    if (!workspace?.project) return;
    const p = workspace.project;
    setProjectTitle(p.project_title ?? "");
    setTopicId(p.topic_template_id ? String(p.topic_template_id) : "");
    setMcuCode(p.mcu_component_code ?? "MCU_ESP32_DEVKIT_V1");
    setConnectivity(p.connectivity_mode ?? "OFFLINE");
    const nextMap = {};
    for (const item of workspace.owned_items ?? []) {
      nextMap[item.component_code] = Number(item.qty_owned ?? 0);
    }
    setOwnedQty(nextMap);
  }, [workspace]);

  const selectedTopic = useMemo(
    () => topics.find((t) => String(t.id) === String(topicId)) ?? null,
    [topics, topicId],
  );

  const suggestedCodes = useMemo(
    () => new Set(parseJsonArray(selectedTopic?.default_school_kit_json)),
    [selectedTopic],
  );

  const handleTopicChange = (nextTopicId) => {
    setTopicId(nextTopicId);
    const t = topics.find((item) => String(item.id) === String(nextTopicId));
    if (!t) return;
    if (!isEdit && !projectTitle.trim()) {
      setProjectTitle(`${t.title} — Nhóm IOT102`);
    }
    const defaults = parseJsonArray(t.default_school_kit_json);
    const defaultMcu = defaults.find((code) => code.startsWith("MCU_"));
    if (defaultMcu && mcus.some((m) => m.component_code === defaultMcu)) {
      setMcuCode(defaultMcu);
      if (defaultMcu === "MCU_ARDUINO_UNO_R3" && connectivity !== "OFFLINE") {
        setConnectivity("OFFLINE");
      }
    }
    setOwnedQty((prev) => {
      const next = { ...prev };
      for (const code of defaults) {
        if (!code.startsWith("MCU_") && (next[code] ?? 0) === 0) {
          next[code] = 1;
        }
      }
      return next;
    });
  };

  const setQty = (code, rawValue) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(0, Math.min(20, Math.trunc(num)));
    setOwnedQty((prev) => ({ ...prev, [code]: clamped }));
  };

  const recentColumns = useMemo(
    () => [
      { name: "owner_user_id", label: "Sinh viên sở hữu", render: () => user?.full_name ?? "Sinh viên" },
      { name: "topic_template_id", label: "Chủ đề mẫu", render: (r) => topics.find((t) => t.id === r.topic_template_id)?.title ?? "Tự chọn" },
      { name: "project_title", label: "Tên đồ án" },
      { name: "mcu_component_code", label: "Mạch vi điều khiển chính" },
      { name: "generation_count", label: "Số lần đã sinh giải pháp", render: (r) => `${r.generation_count ?? 0}/5` },
      { name: "latest_version_no", label: "Phiên bản mới nhất", render: (r) => (r.latest_version_no ? `v${r.latest_version_no}` : "Chưa sinh") },
    ],
    [topics, user],
  );

  const activeFull = !isEdit && quota && quota.usage.active_projects >= quota.limits.max_active_projects;
  const unoWifiConflict = mcuCode === "MCU_ARDUINO_UNO_R3" && connectivity !== "OFFLINE";

  const onSubmit = async (e) => {
    e.preventDefault();
    setErr(null);
    if (!projectTitle.trim() || projectTitle.trim().length < 2) {
      setErr("Vui lòng nhập Tên đồ án (tối thiểu 2 ký tự).");
      shake(formRef.current?.querySelector(".field-title") ?? formRef.current);
      return;
    }
    const ownedPayload = peripherals
      .map((c) => ({ component_code: c.component_code, qty_owned: Number(ownedQty[c.component_code] ?? 0) }))
      .filter((item) => item.qty_owned > 0);
    if (mcuCode) {
      ownedPayload.push({ component_code: mcuCode, qty_owned: 1 });
    }

    setBusy(true);
    try {
      let targetId = id;
      if (isEdit) {
        await api.put(`/v1/projects/${id}/owned-items`, {
          mcu_component_code: mcuCode,
          items: ownedPayload,
        });
        await api.patch(`/v1/projects/${id}/spec-card`, {
          mcu_component_code: mcuCode,
          connectivity_mode: connectivity,
        });
        toast("Đã cập nhật linh kiện trường phát sẵn có");
      } else {
        const res = await api.post("/v1/projects/init", {
          project_title: projectTitle.trim(),
          topic_template_id: topicId ? Number(topicId) : null,
          mcu_component_code: mcuCode,
          connectivity_mode: connectivity,
          owned_items: ownedPayload,
        });
        targetId = res.project.id;
        toast("Đã khởi tạo đồ án IOT102 thành công");
      }
      setSavedOk(true);
      changed(formRef.current);
      setTimeout(() => go(`/chat-ai-spec-card/${targetId}`), 180);
    } catch (e2) {
      setErr(e2?.message ?? "Không thể lưu đồ án");
      shake(formRef.current);
      toast(e2);
    } finally {
      setBusy(false);
    }
  };

  const loadError = topicsErr || compErr || (id ? wsErr : null);
  const retryLoad = () => {
    if (topicsErr) reloadTopics();
    if (compErr) reloadComps();
  };

  return (
    <main className="page" data-screen="S-03">
      <header>
        <div>
          <h1>{isEdit ? "Cập nhật linh kiện sẵn có & MCU" : "Khai báo đồ án"}</h1>
          <p>Chọn chủ đề mẫu IOT102, chọn đúng 1 mạch vi điều khiển chính và khai báo số lượng linh kiện trường phát sẵn có</p>
        </div>
        {quota && (
          <div className="quota-pill">
            <span>Đồ án hoạt động</span>
            <strong>
              {quota.usage.active_projects} / {quota.limits.max_active_projects}
            </strong>
          </div>
        )}
      </header>

      {loadError && (
        <Failed error={loadError} retry={retryLoad}>
          Chưa tải được dữ liệu danh mục hoặc đồ án IOT102.
        </Failed>
      )}
      {id && wsLoading && !workspace && <Loading rows={4} />}

      {activeFull && (
        <section className="alert-banner warn" role="alert">
          <strong>Đã chạm trần {quota.limits.max_active_projects} đồ án hoạt động (BR-09)</strong>
          <span>Vui lòng quay lại Đồ án của tôi để Lưu trữ bớt đồ án cũ trước khi tạo đồ án mới.</span>
        </section>
      )}

      <form ref={formRef} className="panel" onSubmit={onSubmit} noValidate style={{ display: "grid", gap: "18px" }}>
        <div className="form-grid" style={{ display: "grid", gap: "14px", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          <label className="field">
            <span>Chủ đề mẫu</span>
            <select value={topicId} onChange={(e) => handleTopicChange(e.target.value)} disabled={isEdit}>
              <option value="">-- Tự thiết kế chủ đề riêng --</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>

          <label className="field field-title">
            <span>Tên đồ án</span>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="Ví dụ: Nhà thông minh chống cháy & mở cửa RFID"
              aria-invalid={Boolean(err)}
              required
              disabled={isEdit}
            />
          </label>

          <label className="field">
            <span>Mạch vi điều khiển chính</span>
            <select value={mcuCode} onChange={(e) => setMcuCode(e.target.value)}>
              {mcus.map((m) => (
                <option key={m.component_code} value={m.component_code}>
                  {m.name_vi} ({formatVoltage(m.operating_voltage)})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Chế độ điều khiển từ xa</span>
            <select value={connectivity} onChange={(e) => setConnectivity(e.target.value)}>
              <option value="OFFLINE">OFFLINE — Chạy độc lập không cần mạng</option>
              <option value="BLYNK">BLYNK — App Blynk Cloud trên điện thoại</option>
              <option value="SUPABASE_WEB">SUPABASE_WEB — Web Dashboard qua REST API</option>
            </select>
          </label>
        </div>

        <div className="kit-grid" role="radiogroup" aria-label="Chọn 1 vi điều khiển trường phát">
          {mcus.map((m) => {
            const active = m.component_code === mcuCode;
            const meta = MCU_DESCRIPTIONS[m.component_code];
            return (
              <button
                key={m.component_code}
                type="button"
                className={`kit-card ${active ? "owned" : ""}`}
                onClick={() => setMcuCode(m.component_code)}
                style={{ textAlign: "left", cursor: "pointer" }}
              >
                <div className="fn-head">
                  <strong>{m.name_vi}</strong>
                  <span className="tag">{active ? "Đang chọn" : formatVoltage(m.operating_voltage)}</span>
                </div>
                <small>{meta?.badge ?? m.component_code}</small>
                <small>{meta?.note ?? m.specs_summary}</small>
              </button>
            );
          })}
        </div>

        {unoWifiConflict && (
          <div className="alert-banner" role="alert">
            <strong>Cảnh báo xung đột phần cứng (BR-03): Arduino Uno R3 không có WiFi tích hợp</strong>
            <span>Hãy đổi sang ESP8266 NodeMCU / ESP32 DevKit V1 hoặc chọn chế độ OFFLINE trước khi chốt giải pháp.</span>
          </div>
        )}

        <section style={{ display: "grid", gap: "10px" }}>
          <div className="fn-head">
            <div>
              <h2>Linh kiện trường phát sẵn có (0–20 món/loại)</h2>
              <p className="muted">
                {selectedTopic
                  ? `Đã đánh dấu trước các linh kiện gợi ý cho chủ đề "${selectedTopic.title}". Điều chỉnh số lượng nhóm bạn đã được giáo viên phát.`
                  : "Chọn các cảm biến và cơ cấu chấp hành nhóm đã có sẵn để AI ưu tiên tái sử dụng trước (tiết kiệm chi phí)."}
              </p>
            </div>
            <span className="tag">
              Đã khai báo: {Object.values(ownedQty).filter((q) => q > 0).length} loại
            </span>
          </div>

          <div className="kit-grid">
            {peripherals.map((c) => {
              const qty = Number(ownedQty[c.component_code] ?? 0);
              const isSuggested = suggestedCodes.has(c.component_code);
              return (
                <div key={c.component_code} className={`kit-card ${qty > 0 ? "owned" : ""}`}>
                  <div className="fn-head">
                    <strong>{c.name_vi}</strong>
                    {isSuggested && <span className="tag status-info">Gợi ý chủ đề</span>}
                  </div>
                  <small>
                    {c.category} · {formatVoltage(c.operating_voltage)} · ~{Number(c.reference_price_vnd ?? 0).toLocaleString("vi-VN")} đ
                  </small>
                  <label className="field" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                    <span>Số lượng đang có</span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={qty}
                      onChange={(e) => setQty(c.component_code, e.target.value)}
                      style={{ width: "84px" }}
                    />
                  </label>
                </div>
              );
            })}
          </div>
        </section>

        <details>
          <summary style={{ cursor: "pointer", fontSize: "var(--text-1)", color: "var(--color-ink-muted)" }}>
            Thông số mặc định của đồ án mới
          </summary>
          <div style={{ display: "grid", gap: "12px", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", marginTop: "10px" }}>
            <label className="field">
              <span>Sinh viên sở hữu</span>
              <input type="text" readOnly value={user?.full_name ?? "Sinh viên"} />
            </label>
            <label className="field">
              <span>Số lần đã sinh giải pháp</span>
              <input type="number" readOnly value={workspace?.project?.generation_count ?? 0} />
            </label>
            <label className="field">
              <span>Phiên bản mới nhất</span>
              <input type="number" readOnly value={workspace?.project?.latest_version_no ?? 0} />
            </label>
            <label className="field">
              <span>Bảng phương án chốt (Spec Card)</span>
              <input type="text" readOnly value={workspace?.project?.spec_card_json ? "Đã có Spec Card" : "Khởi tạo rỗng — chỉnh ở bước Chat AI"} />
            </label>
          </div>
        </details>

        {err && <p className="error" role="alert">{err}</p>}

        <div className="row-actions" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn quiet" onClick={() => go("/do-an-cua-toi")}>
            Quay lại
          </button>
          <button type="submit" data-motion="save" className={`btn primary${savedOk ? " done" : ""}`} disabled={busy || Boolean(activeFull)}>
            {busy ? "Đang lưu..." : savedOk ? "✓ Đã lưu" : isEdit ? "Cập nhật đồ sẵn có & Mở Chat AI" : "Lưu & Bắt đầu chat AI"}
          </button>
        </div>
      </form>

      <section>
        <h2>Gần đây</h2>
        <DataTable
          table="projects"
          columns={recentColumns}
          size={5}
          exportable={false}
          onOpen={(r) => go(`/chat-ai-spec-card/${r.id}`)}
          empty="Chưa có đồ án IOT102 nào."
          error="Không thể tải danh sách đồ án gần đây."
        />
      </section>
    </main>
  );
}
