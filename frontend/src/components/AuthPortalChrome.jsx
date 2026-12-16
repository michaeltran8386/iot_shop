// Shared decorative animated background & logo mark for Login (S-01) and Register (S-09) portals.
import { HolidayEmblem, HolidayHat } from "./HolidayMotifs.jsx";

const WAVE_ROWS = 7;
const WAVE_COLS = 12;
const MOBILE_COLS = 6;
const WAVE_TILES = Array.from({ length: WAVE_ROWS * WAVE_COLS }, (_, idx) => {
  const row = Math.floor(idx / WAVE_COLS);
  const col = idx % WAVE_COLS;
  const mRow = Math.floor(idx / MOBILE_COLS);
  const mCol = idx % MOBILE_COLS;
  return {
    id: `sq-${row}-${col}`,
    wavePhase: row + col,
    mobilePhase: mRow + mCol,
    warm: (row * 3 + col) % 9 === 0,
  };
});

export function BrandLogoMark({ motifKind = "default" }) {
  return (
    <span className="portal-logo-badge" aria-hidden="true">
      {motifKind !== "default" ? (
        <HolidayEmblem kind={motifKind} size={22} />
      ) : (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="6" y="6" width="12" height="12" rx="3" />
          <path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3" />
          <circle className="logo-core-pulse" cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      )}
      <HolidayHat kind={motifKind} />
    </span>
  );
}

export function AuthPortalBg() {
  return (
    <div className="auth-portal-bg" aria-hidden="true">
      <div className="wave-grid">
        {WAVE_TILES.map((t) => (
          <span
            key={t.id}
            className={`wave-square ${t.warm ? "warm" : ""}`}
            style={/** @type {any} */ ({ "--wave-i": t.wavePhase, "--wave-m": t.mobilePhase })}
          />
        ))}
      </div>
      <span className="portal-orb portal-orb-a" />
      <span className="portal-orb portal-orb-b" />
    </div>
  );
}
