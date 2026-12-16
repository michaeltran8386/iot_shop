// Admin Holiday Theme Studio Modal — choose auto-schedule or manual holiday presets,
// customize optional festive banner text, preview live across the app, and save.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { changed, shake } from "../lib/motion.js";
import { useTheme } from "../lib/theme.jsx";
import { HolidayEmblem } from "./HolidayMotifs.jsx";
import { Modal } from "./Modal.jsx";
import { Failed, Loading } from "./States.jsx";
import { toast } from "./Toast.jsx";

export function HolidayThemeModal({ onClose }) {
  const { setPreview, applySavedState, colorMode, setColorMode } = useTheme();
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState(null);
  const [presets, setPresets] = useState(/** @type {any[]} */ ([]));
  const [serverDate, setServerDate] = useState("");
  const [detectedId, setDetectedId] = useState("default");

  const [form, setForm] = useState({
    mode: "auto",
    theme_id: "default",
    effects_enabled: true,
    banner_enabled: true,
    custom_title: "",
    custom_subtitle: "",
  });
  const [livePreview, setLivePreview] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState(null);
  const formRef = useRef(null);

  const loadAdminTheme = useCallback(() => {
    setLoading(true);
    setLoadErr(null);
    api
      .get("/v1/admin/theme")
      .then((res) => {
        setPresets(res.presets ?? []);
        setServerDate(res.server_date_vn ?? "");
        setDetectedId(res.effective?.detected_holiday_id ?? "default");
        setForm({
          mode: res.config?.mode ?? "auto",
          theme_id: res.config?.theme_id ?? "default",
          effects_enabled: res.config?.effects_enabled ?? true,
          banner_enabled: res.config?.banner_enabled ?? true,
          custom_title: res.config?.custom_title ?? "",
          custom_subtitle: res.config?.custom_subtitle ?? "",
        });
      })
      .catch((err) => setLoadErr(err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAdminTheme();
    return () => setPreview(null);
  }, [loadAdminTheme, setPreview]);

  // Push live preview onto <html> while Admin tests themes inside the studio
  useEffect(() => {
    if (!livePreview || !presets.length) {
      setPreview(null);
      return;
    }
    const targetId = form.mode === "auto" ? detectedId : form.theme_id;
    const preset = presets.find((p) => p.id === targetId) ?? presets[0];
    if (!preset) return;
    setPreview({
      id: preset.id,
      name_vi: preset.name_vi,
      short_vi: preset.short_vi,
      badge_vi: preset.badge_vi,
      greeting_title: form.custom_title.trim() || preset.greeting_title,
      greeting_subtitle: form.custom_subtitle.trim() || preset.greeting_subtitle,
      particle_kind: form.effects_enabled ? preset.particle_kind : "none",
      motif_kind: preset.motif_kind,
      effects_enabled: form.effects_enabled,
      banner_enabled: form.banner_enabled && preset.id !== "default",
      source: form.mode,
      detected_holiday_id: detectedId,
      swatches: preset.swatches,
    });
  }, [livePreview, form, presets, detectedId, setPreview]);

  const activePreset = presets.find((p) => p.id === (form.mode === "auto" ? detectedId : form.theme_id));
  const detectedPreset = presets.find((p) => p.id === detectedId);

  const handleClose = () => {
    setPreview(null);
    onClose();
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormErr(null);
    setBusy(true);
    try {
      const saved = await api.put("/v1/admin/theme", {
        mode: form.mode,
        theme_id: form.theme_id,
        effects_enabled: form.effects_enabled,
        banner_enabled: form.banner_enabled,
        custom_title: form.custom_title,
        custom_subtitle: form.custom_subtitle,
      });
      applySavedState(saved);
      if (formRef.current) changed(formRef.current);
      toast(`Đã áp dụng giao diện "${saved.effective?.short_vi}" cho toàn hệ thống`);
      onClose();
    } catch (err) {
      setFormErr(err?.message ?? "Không lưu được cấu hình giao diện");
      if (formRef.current) shake(formRef.current);
      toast(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Tùy chỉnh giao diện theo ngày lễ (Admin Studio)" onClose={handleClose} wide>
      {loading && <Loading />}
      {loadErr && !loading && (
        <Failed error={loadErr} retry={loadAdminTheme}>
          Không tải được cấu hình giao diện ngày lễ.
        </Failed>
      )}
      {!loading && !loadErr && (
        <form ref={formRef} className="holiday-studio" onSubmit={handleSave} noValidate>
          <div className="holiday-studio-mode-row">
            <div>
              <strong>Chế độ Sáng / Tối (cá nhân)</strong>
              <div className="holiday-preset-meta">
                Lưu trên trình duyệt của bạn, kết hợp mượt với mọi chủ đề lễ hội.
              </div>
            </div>
            <div className="holiday-mode-pills">
              {[
                ["light", "Giao diện Sáng"],
                ["dark", "Giao diện Tối"],
                ["system", "Theo thiết bị"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={colorMode === id}
                  className={`holiday-mode-btn ${colorMode === id ? "active" : ""}`}
                  onClick={() => setColorMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="holiday-studio-mode-row">
            <div>
              <strong>Chế độ chọn chủ đề</strong>
              <div className="holiday-preset-meta">
                {serverDate ? `Lịch hệ thống (${serverDate}): ` : "Hôm nay: "}
                <b>{detectedPreset?.name_vi ?? "Mặc định"}</b>
              </div>
            </div>
            <div className="holiday-mode-pills">
              <button
                type="button"
                aria-pressed={form.mode === "auto"}
                className={`holiday-mode-btn ${form.mode === "auto" ? "active" : ""}`}
                onClick={() => setForm((f) => ({ ...f, mode: "auto" }))}
              >
                Tự động theo ngày lễ
              </button>
              <button
                type="button"
                aria-pressed={form.mode === "manual"}
                className={`holiday-mode-btn ${form.mode === "manual" ? "active" : ""}`}
                onClick={() => setForm((f) => ({ ...f, mode: "manual" }))}
              >
                Admin chọn thủ công
              </button>
            </div>
          </div>

          <div className="holiday-studio-grid">
            {presets.map((p) => {
              const selected = form.mode === "manual" ? form.theme_id === p.id : detectedId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={selected}
                  className={`holiday-preset-card ${selected ? "selected" : ""}`}
                  onClick={() => setForm((f) => ({ ...f, mode: "manual", theme_id: p.id }))}
                >
                  <div className="holiday-preset-top">
                    <div className="holiday-preset-head">
                      <HolidayEmblem kind={p.motif_kind} size={20} />
                      <strong>{p.short_vi}</strong>
                    </div>
                    <span className="holiday-swatch-dots" aria-hidden="true">
                      <i style={{ background: p.swatches.primary }} />
                      <i style={{ background: p.swatches.accent }} />
                      <i style={{ background: p.swatches.canvas }} />
                    </span>
                  </div>
                  <span className="holiday-preset-meta">{p.season_window_vi}</span>
                  <span className="holiday-preset-meta">{p.description_vi}</span>
                </button>
              );
            })}
          </div>

          <div className="holiday-studio-toggles">
            <label className="check">
              <input
                type="checkbox"
                checked={form.effects_enabled}
                onChange={(e) => setForm((f) => ({ ...f, effects_enabled: e.target.checked }))}
              />
              <span>Hiệu ứng rơi nhẹ theo mùa</span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={form.banner_enabled}
                onChange={(e) => setForm((f) => ({ ...f, banner_enabled: e.target.checked }))}
              />
              <span>Hiển thị banner chúc mừng đầu trang</span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={livePreview}
                onChange={(e) => setLivePreview(e.target.checked)}
              />
              <span>Xem thử trực tiếp trước khi lưu</span>
            </label>
          </div>

          <div className="holiday-studio-fields">
            <label className="field">
              <span>Tiêu đề lời chúc tùy chỉnh (tùy chọn)</span>
              <input
                type="text"
                maxLength={100}
                placeholder={activePreset?.greeting_title ?? "Dùng câu chúc mặc định của chủ đề"}
                value={form.custom_title}
                onChange={(e) => setForm((f) => ({ ...f, custom_title: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Mô tả phụ trên banner (tùy chọn)</span>
              <input
                type="text"
                maxLength={200}
                placeholder={activePreset?.greeting_subtitle ?? "Dùng mô tả mặc định của chủ đề"}
                value={form.custom_subtitle}
                onChange={(e) => setForm((f) => ({ ...f, custom_subtitle: e.target.value }))}
              />
            </label>
          </div>

          {formErr && (
            <p className="error" role="alert">
              {formErr}
            </p>
          )}

          <div className="row-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
            <button
              type="button"
              className="btn quiet"
              onClick={() =>
                setForm({
                  mode: "auto",
                  theme_id: "default",
                  effects_enabled: true,
                  banner_enabled: true,
                  custom_title: "",
                  custom_subtitle: "",
                })
              }
            >
              Khôi phục tự động mặc định
            </button>
            <div className="row-actions">
              <button type="button" className="btn quiet" onClick={handleClose}>
                Hủy
              </button>
              <button type="submit" data-motion="save" className="btn primary" disabled={busy}>
                {busy ? "Đang áp dụng..." : "Áp dụng toàn hệ thống"}
              </button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
