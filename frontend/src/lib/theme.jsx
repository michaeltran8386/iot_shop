// Global seasonal / holiday theme context with live sync across tabs and Admin live-preview support.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { useLive } from "./data.js";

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
    [state, active, preview, reload],
  );

  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}
