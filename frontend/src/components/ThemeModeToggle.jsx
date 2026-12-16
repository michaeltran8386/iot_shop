// Compact Light / Dark appearance toggle button synced with ThemeProvider.
import { useTheme } from "../lib/theme.jsx";

function SunIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
    </svg>
  );
}

/**
 * @param {{ showLabel?: boolean, className?: string }} props
 */
export function ThemeModeToggle({ showLabel = false, className = "" }) {
  const { resolvedColorMode, toggleColorMode } = useTheme();
  const isDark = resolvedColorMode === "dark";
  const actionLabel = isDark ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối";

  return (
    <button
      type="button"
      className={`theme-mode-toggle${className ? ` ${className}` : ""}`}
      onClick={toggleColorMode}
      aria-pressed={isDark}
      aria-label={actionLabel}
      title={actionLabel}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
      {showLabel && <span className="theme-mode-label">{isDark ? "Tối" : "Sáng"}</span>}
    </button>
  );
}
