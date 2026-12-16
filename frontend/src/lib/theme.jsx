// Global seasonal / holiday theme + light/dark appearance context.
// Holiday preset syncs from the server; Light/Dark/System preference persists locally per browser.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { useLive } from "./data.js";

const COLOR_MODE_KEY = "iot102_color_mode";

function readStoredColorMode() {
  try {
    const v = localStorage.getItem(COLOR_MODE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // ignore storage read error
  }
  return "system";
}

function getSystemColorScheme() {
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

function resolveColorScheme(mode, systemScheme) {
  return mode === "dark" || mode === "light" ? mode : systemScheme;
}

// Apply immediately before React first paint to avoid theme flash
if (typeof document !== "undefined") {
  const initialMode = readStoredColorMode();
  const initialResolved = resolveColorScheme(initialMode, getSystemColorScheme());
  document.documentElement.dataset.theme = initialResolved;
  document.documentElement.style.colorScheme = initialResolved;
  document.documentElement.dataset.holiday ||= "default";
}

const FALLBACK_THEME = {
  id: "default",
  name_vi: "Mặc định · IOT102 Lab Chuẩn",
  short_vi: "Mặc định",
  badge_vi: "FPT Lab",
  greeting_title: "Không gian thiết kế mạch IOT102 Studio",
  greeting_subtitle: "Tư vấn phần cứng, kiểm tra chân GPIO và xuất code .ino chuẩn xác.",
  particle_kind: "none",
  motif_kind: "default",
  effects_enabled: true,
  banner_enabled: false,
  source: "auto",
  detected_holiday_id: "default",
  swatches: {
    primary: "#0d6e6e",
    on_primary: "#ffffff",
    accent: "#c2590a",
    canvas: "#f4f6f4",
    surface: "#ffffff",
    ink: "#141b1a",
    ink_muted: "#4b5956",
  },
};

const FALLBACK_CONFIG = {
  mode: "auto",
  theme_id: "default",
  effects_enabled: true,
  banner_enabled: true,
  custom_title: "",
  custom_subtitle: "",
};

/** @type {import("react").Context<any>} */
const ThemeCtx = createContext(null);

export const useTheme = () => useContext(ThemeCtx);

export function ThemeProvider({ children }) {
  const [state, setState] = useState({
    config: FALLBACK_CONFIG,
    effective: FALLBACK_THEME,
    server_date_vn: "",
    ready: false,
  });
  /** @type {[any, Function]} */
  const [preview, setPreview] = useState(null);
  const [colorMode, setColorModeState] = useState(readStoredColorMode);
  const [systemScheme, setSystemScheme] = useState(getSystemColorScheme);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e) => setSystemScheme(e.matches ? "dark" : "light");
    setSystemScheme(mq.matches ? "dark" : "light");
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  const resolvedColorMode = resolveColorScheme(colorMode, systemScheme);

  const setColorMode = useCallback((next) => {
    const clean = next === "light" || next === "dark" || next === "system" ? next : "system";
    setColorModeState(clean);
    try {
      localStorage.setItem(COLOR_MODE_KEY, clean);
    } catch {
      // ignore storage write error
    }
  }, []);

  const toggleColorMode = useCallback(() => {
    const current = resolveColorScheme(colorMode, systemScheme);
    setColorMode(current === "dark" ? "light" : "dark");
  }, [colorMode, systemScheme, setColorMode]);

  const reload = useCallback(() => {
    return api
      .get("/theme")
      .then((res) => {
        if (res?.effective) {
          setState({
            config: res.config ?? FALLBACK_CONFIG,
            effective: res.effective,
            server_date_vn: res.server_date_vn ?? "",
            ready: true,
          });
        }
      })
      .catch(() => {
        setState((prev) => ({ ...prev, ready: true }));
      });
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  useLive(["site_settings"], reload);

  const active = useMemo(() => {
    if (!preview) return state.effective;
    return {
      ...state.effective,
      ...preview,
    };
  }, [state.effective, preview]);

  useEffect(() => {
    const id = active?.id || "default";
    document.documentElement.dataset.holiday = id;
  }, [active?.id]);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedColorMode;
    document.documentElement.style.colorScheme = resolvedColorMode;
  }, [resolvedColorMode]);

  const value = useMemo(
    () => ({
      config: state.config,
      effective: active,
      savedEffective: state.effective,
      serverDateVn: state.server_date_vn,
      ready: state.ready,
      isPreviewing: Boolean(preview),
      setPreview,
      reload,
      colorMode,
      resolvedColorMode,
      setColorMode,
      toggleColorMode,
      applySavedState: (res) => {
        if (!res?.effective) return;
        setPreview(null);
        setState({
          config: res.config ?? FALLBACK_CONFIG,
          effective: res.effective,
          server_date_vn: res.server_date_vn ?? "",
          ready: true,
        });
      },
    }),
    [state, active, preview, reload, colorMode, resolvedColorMode, setColorMode, toggleColorMode],
  );

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
