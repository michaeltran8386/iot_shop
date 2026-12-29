// Festive Illustrated Countdown Hero Banner (inspired by celebratory community portals).
// Shows fairy lights, real-time countdown tiles, seasonal artwork, and collapse toggle.
import { useEffect, useMemo, useState } from "react";
import { HolidayEmblem } from "./HolidayMotifs.jsx";
import { HolidayBannerAmbient, HolidayIllustration } from "./HolidayScenes.jsx";

const BULB_PALETTES = {
  christmas: ["#ef4444", "#facc15", "#22c55e", "#38bdf8", "#f97316"],
  tet: ["#facc15", "#ef4444", "#fb923c", "#fde047", "#f43f5e"],
  halloween: ["#f97316", "#a855f7", "#84cc16", "#facc15", "#fb923c"],
  mid_autumn: ["#facc15", "#f97316", "#fde047", "#60a5fa", "#fbbf24"],
  summer: ["#38bdf8", "#facc15", "#4ade80", "#fb923c", "#ffffff"],
  teachers_day: ["#facc15", "#93c5fd", "#fde047", "#ffffff", "#f59e0b"],
  national_day: ["#facc15", "#ef4444", "#fde047", "#ffffff", "#f59e0b"],
};

function computeCountdown(targetIso) {
  if (!targetIso) return null;
  const diff = new Date(targetIso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, arrived: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, arrived: false };
}

const pad2 = (n) => String(n).padStart(2, "0");

/**
 * @param {{ effective: any, onCollapse?: () => void, compact?: boolean, still?: boolean }} props `still` freezes every banner animation.
 */
export function HolidayHeroBanner({ effective, onCollapse, compact = false, still = false }) {
  const [tick, setTick] = useState(() => computeCountdown(effective?.target_iso));

  useEffect(() => {
    setTick(computeCountdown(effective?.target_iso));
    if (!effective?.target_iso) return undefined;
    const id = setInterval(() => {
      setTick(computeCountdown(effective?.target_iso));
    }, 1000);
    return () => clearInterval(id);
  }, [effective?.target_iso]);

  const bulbs = useMemo(() => {
    const pal = BULB_PALETTES[effective?.motif_kind] ?? BULB_PALETTES.christmas;
    return Array.from({ length: compact ? 10 : 16 }, (_, i) => ({
      id: i,
      color: pal[i % pal.length],
    }));
  }, [effective?.motif_kind, compact]);

  if (!effective || effective.id === "default" || !effective.banner_enabled) return null;

  return (
    <section
      className={`holiday-hero-banner ${compact ? "is-compact" : ""} ${still ? "is-still" : ""}`}
      data-motif={effective.motif_kind}
      aria-label={`Không khí ${effective.name_vi}`}
    >
      <div className="holiday-fairy-lights" aria-hidden="true">
        {bulbs.map((b) => (
          <span key={b.id} className="holiday-bulb-wire">
            <span className="holiday-bulb" style={/** @type {any} */ ({ "--bulb-color": b.color, "--d": b.id })} />
          </span>
        ))}
      </div>
      <HolidayBannerAmbient kind={effective.motif_kind} />

      <div className="holiday-hero-content">
        <div className="holiday-hero-left">
          <div className="holiday-hero-eyebrow">
            <HolidayEmblem kind={effective.motif_kind} size={15} />
            <span>{effective.badge_vi}</span>
          </div>
          <h2 className="holiday-hero-title">{effective.countdown_label || effective.greeting_title}</h2>
          <p className="holiday-hero-sub">{effective.greeting_subtitle}</p>

          {tick && !tick.arrived && (
            <div className="holiday-countdown-row">
              <div className="holiday-cd-box">
                <strong>{tick.days}</strong>
                <span>ngày</span>
              </div>
              <div className="holiday-cd-box">
                <strong>{pad2(tick.hours)}</strong>
                <span>giờ</span>
              </div>
              <div className="holiday-cd-box">
                <strong>{pad2(tick.minutes)}</strong>
                <span>phút</span>
              </div>
              <div className="holiday-cd-box">
                <strong key={tick.seconds} className="holiday-cd-tick">
                  {pad2(tick.seconds)}
                </strong>
                <span>giây</span>
              </div>
            </div>
          )}

          {tick?.arrived && (
            <div className="holiday-arrived-pill">
              <HolidayEmblem kind={effective.motif_kind} size={14} />
              <span>Đang trong dịp lễ — Chúc mừng {effective.short_vi}!</span>
            </div>
          )}
        </div>

        <div className="holiday-hero-right">
          <HolidayIllustration kind={effective.motif_kind} />
        </div>
      </div>

      {onCollapse && (
        <button
          type="button"
          className="holiday-hero-collapse"
          onClick={onCollapse}
          aria-label="Thu gọn banner lễ hội"
          title="Thu gọn banner lễ hội"
        >
          Thu gọn
        </button>
      )}
    </section>
  );
}
