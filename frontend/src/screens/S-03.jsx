// S-03 Khai báo đồ án — Chọn chủ đề, 1 mạch vi điều khiển & tick nhanh linh kiện trường phát gọn trong 1 màn hình (US-003, US-004)
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Failed, Loading } from "../components/States.jsx";
import { toast } from "../components/Toast.jsx";
import { api } from "../lib/api.js";
import { useGet } from "../lib/data.js";
import { bump, changed, shake } from "../lib/motion.js";
import { setLastProjectId } from "../lib/project-context.js";
import { schoolKit } from "../lib/topics.js";

const formatVoltage = (v) => String(v ?? "").replace(/_/g, "/");

const KIT_CATEGORIES = [
  { id: "ALL", label: "Tất cả" },
  { id: "SENSOR", label: "Cảm biến" },
  { id: "ACTUATOR", label: "Chấp hành" },
  { id: "DISPLAY", label: "Hiển thị" },
  { id: "COMMUNICATION", label: "Giao tiếp" },
  { id: "POWER_ACCESSORY", label: "Nguồn" },
];

const MCU_DESCRIPTIONS = {
  MCU_ARDUINO_UNO_R3: {
    badge: "5V · Không WiFi",
    note: "Dùng cho mạch Offline (không hỗ trợ Blynk/Supabase).",
  },
  MCU_ESP8266_NODEMCU: {
    badge: "3.3V · WiFi sẵn",
    note: "Hỗ trợ Blynk/Supabase cho mạch ít cảm biến.",
  },
  MCU_ESP32_DEVKIT_V1: {
    badge: "3.3V · WiFi + BT",
    note: "Khuyên dùng — nhiều chân GPIO, I2C, PWM ổn định.",
  },
};

export default function Screen() {
  const { id } = useParams();
  const go = useNavigate();
  const isEdit = Boolean(id);

  const { data: topicsData, error: topicsErr, reload: reloadTopics } = useGet("/v1/catalog/topics", ["topic_templates"]);
  const { data: compData, error: compErr, reload: reloadComps } = useGet("/v1/catalog/components", ["iot_components"]);
  const { data: quota } = useGet("/v1/quotas/me", ["projects"]);
  const {
    data: workspace,
    loading: wsLoading,
    error: wsErr,
  } = useGet(id ? `/v1/projects/${id}/workspace` : null, ["projects", "project_owned_items"]);

  const topics = topicsData?.items ?? [];
  const components = compData?.items ?? [];
  const mcus = useMemo(() => components.filter((c) => c.category === "MCU"), [components]);
  const peripherals = useMemo(() => components.filter((c) => c.category !== "MCU"), [components]);

  const [projectTitle, setProjectTitle] = useState("");
  const [topicId, setTopicId] = useState("");
  const [mcuCode, setMcuCode] = useState("MCU_ESP32_DEVKIT_V1");
  const [connectivity, setConnectivity] = useState("BLYNK");
  const [ownedQty, setOwnedQty] = useState(/** @type {Record<string, number>} */ ({}));
  const [extraItems, setExtraItems] = useState([]);
  const [extraName, setExtraName] = useState("");
  const [extraQty, setExtraQty] = useState(1);
  const [kitTab, setKitTab] = useState("common");
  const [kitCategory, setKitCategory] = useState("ALL");
  const [kitQuery, setKitQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [err, setErr] = useState(null);
  const formRef = useRef(null);

  useEffect(() => {
    if (!workspace?.project) return;
    const p = workspace.project;
    setLastProjectId(p.id);
    setProjectTitle(p.project_title ?? "");
    setTopicId(p.topic_template_id ? String(p.topic_template_id) : "");
    setMcuCode(p.mcu_component_code ?? "MCU_ESP32_DEVKIT_V1");
    setConnectivity(p.connectivity_mode ?? "OFFLINE");
    const nextMap = {};
    for (const item of workspace.owned_items ?? []) {
      nextMap[item.component_code] = Number(item.qty_owned ?? 0);
    }
    setOwnedQty(nextMap);
    setExtraItems(Array.isArray(workspace.extra_owned_items) ? workspace.extra_owned_items : []);
  }, [workspace]);

  const selectedTopic = useMemo(() => topics.find((t) => String(t.id) === String(topicId)) ?? null, [topics, topicId]);

  const suggestedCodes = useMemo(() => new Set(schoolKit(selectedTopic).map((x) => x.code)), [selectedTopic]);

  const handleTopicChange = (nextTopicId) => {
    setTopicId(nextTopicId);
    const t = topics.find((item) => String(item.id) === String(nextTopicId));
    if (!t) {
      setKitTab("common");
      return;
    }
    setKitTab("common");
    if (!isEdit && !projectTitle.trim()) {
      setProjectTitle(`${t.title_vi} — Nhóm IOT102`);
    }
    const defaults = schoolKit(t);
    const defaultMcu = defaults.find((x) => x.code.startsWith("MCU_"))?.code;
    if (defaultMcu && mcus.some((m) => m.component_code === defaultMcu)) {
      setMcuCode(defaultMcu);
      if (defaultMcu === "MCU_ARDUINO_UNO_R3" && connectivity !== "OFFLINE") {
        setConnectivity("OFFLINE");
      }
    }
    setOwnedQty((prev) => {
      const next = { ...prev };
      for (const { code, qty } of defaults) {
        if (!code.startsWith("MCU_") && (next[code] ?? 0) === 0) {
          next[code] = qty;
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

  const addExtraItem = (rawName = extraName, rawQty = extraQty) => {
    const clean = String(rawName ?? "").trim();
    if (clean.length < 2) {
      toast("Vui lòng nhập tên linh kiện ngoài danh sách (tối thiểu 2 ký tự)");
      return;
    }
    const qtyNum = Math.max(1, Math.min(20, Math.trunc(Number(rawQty) || 1)));
    setExtraItems((prev) => {
      const idx = prev.findIndex((x) => x.name_vi.toLowerCase() === clean.toLowerCase());
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qty_owned: Math.min(20, x.qty_owned + qtyNum) } : x));
      }
      if (prev.length >= 20) {
        toast("Tối đa 20 loại linh kiện ngoài danh sách");
        return prev;
      }
      return [...prev, { name_vi: clean, qty_owned: qtyNum }];
    });
    setExtraName("");
    setExtraQty(1);
    setKitQuery("");
  };

  const removeExtraItem = (idx) => {
    setExtraItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const extendedCount = useMemo(() => peripherals.filter((c) => Number(c.is_common_school_issued) !== 1).length, [peripherals]);

  const visiblePeripherals = useMemo(() => {
    const kw = kitQuery.trim().toLowerCase();
    return peripherals.filter((c) => {
      if (kitTab === "common") {
        const isCommon = Number(c.is_common_school_issued) === 1;
        const hasOwned = Number(ownedQty[c.component_code] ?? 0) > 0;
        const isSuggested = suggestedCodes.has(c.component_code);
        if (!isCommon && !hasOwned && !isSuggested) return false;
      } else if (kitTab === "extended") {
        if (Number(c.is_common_school_issued) === 1) return false;
      }
      if (kitCategory !== "ALL" && c.category !== kitCategory) {
        return false;
      }
      if (kw) {
        return `${c.name_vi} ${c.component_code} ${c.category}`.toLowerCase().includes(kw);
      }
      return true;
    });
  }, [peripherals, kitTab, kitCategory, kitQuery, suggestedCodes, ownedQty]);

  const activeFull = !isEdit && quota && quota.usage.active_projects >= quota.limits.max_active_projects;
  const unoWifiConflict = mcuCode === "MCU_ARDUINO_UNO_R3" && connectivity !== "OFFLINE";
  const selectedOwnedCount = Object.values(ownedQty).filter((q) => q > 0).length;

  const submitForm = async (e) => {
    if (e) e.preventDefault();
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
      const cleanTitle = projectTitle.trim();
      if (isEdit) {
        await api.put(`/v1/projects/${id}/owned-items`, {
          project_title: cleanTitle,
          mcu_component_code: mcuCode,
          items: ownedPayload,
          extra_owned_items: extraItems,
        });
        if (cleanTitle !== (workspace?.project?.project_title ?? "").trim()) {
          await api.patch(`/v1/projects/${id}/title`, { project_title: cleanTitle }).catch(() => {});
        }
        await api.patch(`/v1/projects/${id}/spec-card`, {
          mcu_component_code: mcuCode,
          connectivity_mode: connectivity,
        });
        setLastProjectId(targetId);
        toast("Đã cập nhật thông tin & linh kiện trường phát sẵn có");
      } else {
        const res = await api.post("/v1/projects/init", {
          project_title: cleanTitle,
          topic_template_id: topicId ? Number(topicId) : null,
          mcu_component_code: mcuCode,
          connectivity_mode: connectivity,
          owned_items: ownedPayload,
          extra_owned_items: extraItems,
        });
        targetId = res.project.id;
        setLastProjectId(targetId);
        toast("Đã khởi tạo đồ án IOT102 thành công");
      }
      setSavedOk(true);
      changed(formRef.current);
      setTimeout(() => go(`/chat-ai-spec-card/${targetId}`), 160);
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
    <main className="page compact" data-screen="S-03">
      <header className="compact-header">
        <div>
          <h1>{isEdit ? "Cập nhật mạch & Linh kiện sẵn có" : "Khai báo đồ án mới"}</h1>
          <p>Điền tên &amp; chủ đề, chọn 1 vi điều khiển và tick nhanh đồ trường đã phát</p>
        </div>
        <div className="row-actions">
          {quota && (
            <span className="tag">
              Hoạt động:{" "}
              <strong>
                {quota.usage.active_projects}/{quota.limits.max_active_projects}
              </strong>
            </span>
          )}
          <button type="button" className="btn quiet" onClick={() => go("/do-an-cua-toi")}>
            Quay lại
          </button>
          <button
            type="button"
            data-motion="save"
            data-tour="submit-init"
            className={`btn primary${savedOk ? " done" : ""}`}
            disabled={busy || Boolean(activeFull)}
            onClick={() => submitForm()}
          >
            {busy ? "Đang lưu..." : savedOk ? "✓ Đã lưu" : isEdit ? "Lưu & Mở Chat AI" : "Lưu & Bắt đầu chat AI"}
          </button>
        </div>
      </header>

      {loadError && (
        <Failed error={loadError} retry={retryLoad}>
          Chưa tải được dữ liệu danh mục hoặc đồ án IOT102.
        </Failed>
      )}
      {id && wsLoading && !workspace && <Loading rows={4} />}

      {activeFull && (
        <section className="alert-banner warn" role="alert">
          <div className="fn-head">
            <div>
              <strong>Đã đạt giới hạn {quota.limits.max_active_projects} đồ án hoạt động</strong>
              <div>Bạn cần xóa bớt đồ án cũ để có chỗ tạo đồ án mới.</div>
            </div>
            <button type="button" className="btn primary sm" onClick={() => go("/do-an-cua-toi")}>
              Về Đồ án của tôi để Xóa bớt
            </button>
          </div>
        </section>
      )}

      <form ref={formRef} className="panel compact-form" onSubmit={submitForm} noValidate>
        <div className="setup-row-3" data-tour="project-title">
          <label className="field">
            <span>1. Chủ đề mẫu IOT102</span>
            <select value={topicId} onChange={(e) => handleTopicChange(e.target.value)} disabled={isEdit}>
              <option value="">-- Tự thiết kế chủ đề riêng --</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title_vi}
                </option>
              ))}
            </select>
          </label>

          <label className="field field-title">
            <span>2. Tên đồ án của nhóm</span>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="Ví dụ: Nhà thông minh chống cháy"
              aria-invalid={Boolean(err)}
              required
            />
          </label>

          <label className="field">
            <span>3. Điều khiển từ xa</span>
            <select value={connectivity} onChange={(e) => setConnectivity(e.target.value)}>
              <option value="OFFLINE">Offline (không cần mạng)</option>
              <option value="BLYNK">Blynk Cloud (app điện thoại)</option>
              <option value="SUPABASE_WEB">Supabase Web Dashboard</option>
            </select>
          </label>
        </div>

        <section className="setup-section" data-tour="mcu-picker">
          <div className="fn-head">
            <strong>4. Chọn đúng 1 mạch vi điều khiển chính</strong>
            <small className="muted">Bấm chọn 1 thẻ bên dưới</small>
          </div>
          <div className="mcu-strip">
            {mcus.map((m) => {
              const active = m.component_code === mcuCode;
              const meta = MCU_DESCRIPTIONS[m.component_code];
              return (
                <button
                  key={m.component_code}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${m.name_vi}${active ? " (đang chọn)" : ""}`}
                  className={`kit-card mcu-card ${active ? "owned" : ""}`}
                  onClick={(e) => {
                    setMcuCode(m.component_code);
                    changed(e.currentTarget);
                  }}
                >
                  <div className="fn-head">
                    <strong>{m.name_vi}</strong>
                    <span className={`tag ${active ? "status-ok" : ""}`}>
                      {active ? "✓ Đang chọn" : (meta?.badge ?? formatVoltage(m.operating_voltage))}
                    </span>
                  </div>
                  <small className="muted">{meta?.note ?? m.specs_summary}</small>
                </button>
              );
            })}
          </div>
        </section>

        {unoWifiConflict && (
          <div className="alert-banner" role="alert">
            <strong>Cảnh báo: Arduino Uno R3 không có WiFi tích hợp</strong>
            <span>Hãy chọn ESP8266 / ESP32 hoặc đổi sang chế độ Offline.</span>
            <div className="row-actions" style={{ marginTop: "4px", flexWrap: "wrap" }}>
              <button type="button" className="btn primary sm" onClick={() => setMcuCode("MCU_ESP32_DEVKIT_V1")}>
                Đổi sang ESP32
              </button>
              <button type="button" className="btn quiet sm" onClick={() => setConnectivity("OFFLINE")}>
                Đổi sang Offline
              </button>
            </div>
          </div>
        )}

        <section className="setup-section" data-tour="owned-kit">
          <div className="kit-filter-bar">
            <div className="list-toolbar">
              <div>
                <strong>5. Linh kiện trường phát / nhóm đã có sẵn (đã chọn: {selectedOwnedCount} loại)</strong>
                <small className="muted" style={{ display: "block" }}>
                  {selectedTopic
                    ? `Đang ưu tiên bộ Kit FPT phổ biến & gợi ý cho "${selectedTopic.title_vi}". Chọn tab Mở rộng hoặc Tất cả để tìm thêm.`
                    : "Bấm + để khai báo món đã có sẵn (giúp AI ưu tiên dùng lại 0đ)."}
                </small>
              </div>
              <div className="toolbar-filters">
                <div className="seg-tabs kit-tier-tabs" role="tablist" aria-label="Phân loại nhóm linh kiện">
                  <button
                    type="button"
                    role="tab"
                    className="seg-tab"
                    aria-selected={kitTab === "common"}
                    onClick={() => setKitTab("common")}
                  >
                    Kit FPT phổ biến
                  </button>
                  <button
                    type="button"
                    role="tab"
                    className="seg-tab"
                    aria-selected={kitTab === "extended"}
                    onClick={() => setKitTab("extended")}
                  >
                    Mở rộng ({extendedCount})
                  </button>
                  <button type="button" role="tab" className="seg-tab" aria-selected={kitTab === "all"} onClick={() => setKitTab("all")}>
                    Tất cả ({peripherals.length})
                  </button>
                </div>
                <input
                  type="search"
                  className="compact-search"
                  value={kitQuery}
                  onChange={(e) => setKitQuery(e.target.value)}
                  placeholder="Tìm tên hoặc mã linh kiện..."
                  aria-label="Tìm linh kiện"
                />
              </div>
            </div>

            <div className="chip-row" style={{ marginTop: "8px" }}>
              {KIT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`btn sm ${kitCategory === cat.id ? "primary" : "quiet"}`}
                  aria-pressed={kitCategory === cat.id}
                  onClick={() => setKitCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ext5v-question-box">
            <div className="ext5v-question-copy">
              <strong>Nhóm đã có nguồn 5V ngoài chưa?</strong>
              <small className="muted">
                Hầu hết đồ án dùng LCD, Servo, Relay hay Siêu âm cần nguồn phụ 5V (Adapter 5V-2A, sạc dự phòng 5V cắt dây hoặc pin 18650 kèm
                mạch hạ áp).
              </small>
            </div>
            <div className="ext5v-question-actions">
              <button
                type="button"
                className={`btn sm ${Number(ownedQty.PWR_EXT_5V_2A ?? 0) === 0 ? "primary" : "quiet"}`}
                aria-pressed={Number(ownedQty.PWR_EXT_5V_2A ?? 0) === 0}
                onClick={() => setQty("PWR_EXT_5V_2A", 0)}
              >
                Chưa có (tính mua thêm)
              </button>
              <button
                type="button"
                className={`btn sm ${Number(ownedQty.PWR_EXT_5V_2A ?? 0) > 0 ? "primary" : "quiet"}`}
                aria-pressed={Number(ownedQty.PWR_EXT_5V_2A ?? 0) > 0}
                onClick={() => setQty("PWR_EXT_5V_2A", Math.max(1, Number(ownedQty.PWR_EXT_5V_2A ?? 0)))}
              >
                Đã có sẵn (0 đ)
              </button>
            </div>
          </div>

          <div className="kit-scroll-grid">
            {visiblePeripherals.map((c) => {
              const qty = Number(ownedQty[c.component_code] ?? 0);
              const isSuggested = suggestedCodes.has(c.component_code);
              return (
                <div key={c.component_code} className={`kit-row ${qty > 0 ? "owned" : ""}`}>
                  <div className="kit-row-info">
                    <div className="kit-row-title">
                      <strong>{c.name_vi}</strong>
                    </div>
                    <small className="muted kit-row-meta">
                      <span className="kit-volt">{formatVoltage(c.operating_voltage)}</span>
                      <span className={Number(c.reference_price_vnd) > 0 ? "kit-price" : "kit-price none"}>
                        {Number(c.reference_price_vnd) > 0
                          ? `khoảng ${Number(c.reference_price_vnd).toLocaleString("vi-VN")} đ`
                          : "chưa có giá"}
                      </span>
                      {isSuggested && <span className="tag status-info kit-suggest-badge">Gợi ý</span>}
                    </small>
                  </div>
                  <div className="qty-stepper">
                    <button
                      type="button"
                      className="btn quiet step-btn"
                      onClick={(e) => {
                        setQty(c.component_code, qty - 1);
                        bump(e.currentTarget.closest(".kit-row"));
                      }}
                      disabled={qty <= 0}
                      aria-label={`Giảm ${c.name_vi}`}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={qty}
                      aria-label={`Nhập số lượng ${c.name_vi}`}
                      onChange={(e) => setQty(c.component_code, e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn quiet step-btn"
                      onClick={(e) => {
                        setQty(c.component_code, qty + 1);
                        bump(e.currentTarget.closest(".kit-row"));
                      }}
                      disabled={qty >= 20}
                      aria-label={`Tăng ${c.name_vi}`}
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
            {visiblePeripherals.length === 0 && (
              <div
                className="muted"
                style={{ gridColumn: "1 / -1", padding: "12px", display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}
              >
                <span>
                  Không thấy linh kiện phù hợp trong kho chuẩn — thử chuyển sang tab <b>Tất cả</b>
                </span>
                {kitQuery.trim().length >= 2 && (
                  <button type="button" className="btn quiet sm" onClick={() => addExtraItem(kitQuery.trim(), 1)}>
                    + Thêm &ldquo;{kitQuery.trim()}&rdquo; vào đồ dư ngoài danh sách
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="setup-section extra-kit-box">
          <div className="fn-head">
            <div>
              <strong>6. Linh kiện ngoài danh sách (đồ dư khóa trước để lại / đồ cá nhân)</strong>
              <small className="muted" style={{ display: "block" }}>
                Nếu trong hộp kit có món không nằm ở danh sách trên (VD: OLED 0.96&quot;, MAX30102, HC-05...), ghi thêm vào đây để AI lưu ý
                &amp; tư vấn thay thế.
              </small>
            </div>
            <span className="tag">Đồ ngoài: {extraItems.length}</span>
          </div>

          <div className="extra-kit-form">
            <input
              type="text"
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addExtraItem();
                }
              }}
              placeholder="Nhập tên linh kiện ngoài kho (VD: Cảm biến nhịp tim MAX30102)..."
              aria-label="Tên linh kiện ngoài danh sách"
            />
            <input
              type="number"
              min={1}
              max={20}
              value={extraQty}
              onChange={(e) => setExtraQty(Math.max(1, Math.min(20, Math.trunc(Number(e.target.value) || 1))))}
              aria-label="Số lượng linh kiện ngoài danh sách"
              style={{ width: "74px" }}
            />
            <button type="button" className="btn quiet" onClick={() => addExtraItem()}>
              + Thêm món ngoài
            </button>
          </div>

          {extraItems.length > 0 && (
            <div className="chip-row">
              {extraItems.map((it, idx) => (
                <span key={it.name_vi} className="tag status-info" style={{ gap: "6px", display: "inline-flex", alignItems: "center" }}>
                  {it.name_vi} (x{it.qty_owned})
                  <button type="button" className="chip-del-btn" aria-label={`Xóa ${it.name_vi}`} onClick={() => removeExtraItem(idx)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        {err && (
          <p className="error" role="alert">
            {err}
          </p>
        )}
      </form>
    </main>
  );
}
