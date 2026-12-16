// Service layer for site-wide holiday theme configuration stored in `site_settings`.
import { audit } from "./audit.js";
import { get, insert, update } from "./db.js";
import { HttpError } from "./errors.js";
import {
  DEFAULT_THEME_CONFIG,
  HOLIDAY_PRESETS,
  resolveEffectiveTheme,
  toVnDateString,
  validateThemeConfig,
} from "./theme-catalog.js";

const SETTING_KEY = "holiday_theme";

function parseSettingJson(raw) {
  if (raw && typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw ?? "")) ?? {};
  } catch {
    return {};
  }
}

function sanitizeConfig(raw) {
  const checked = validateThemeConfig({ ...DEFAULT_THEME_CONFIG, ...parseSettingJson(raw) });
  return checked.ok ? checked.config : { ...DEFAULT_THEME_CONFIG };
}

/**
 * Load current holiday theme config and resolved effective theme.
 * @param {{ includePresets?: boolean, date?: Date }} [opts]
 */
export async function getSiteTheme({ includePresets = false, date = new Date() } = {}) {
  const row = await get("SELECT * FROM site_settings WHERE setting_key = ?", SETTING_KEY);
  const config = row ? sanitizeConfig(row.value_json) : { ...DEFAULT_THEME_CONFIG };
  const serverDateVn = toVnDateString(date);
  const effective = resolveEffectiveTheme(config, serverDateVn);
  return {
    config,
    effective,
    server_date_vn: serverDateVn,
    ...(includePresets ? { presets: HOLIDAY_PRESETS } : {}),
  };
}

/**
 * Validate, persist, and audit an Admin theme update.
 * @param {any} user
 * @param {unknown} payload
 * @param {Date} [date]
 */
export async function updateSiteTheme(user, payload, date = new Date()) {
  const checked = validateThemeConfig(payload);
  if (!checked.ok) {
    throw new HttpError(400, checked.error, checked.fields);
  }
  const next = checked.config;
  const nowIso = new Date().toISOString();
  const existing = await get("SELECT * FROM site_settings WHERE setting_key = ?", SETTING_KEY);
  const before = existing ? sanitizeConfig(existing.value_json) : { ...DEFAULT_THEME_CONFIG };

  let rowId = existing?.id ?? 1;
  if (existing) {
    await update("site_settings", existing.id, {
      value_json: JSON.stringify(next),
      updated_by: user?.id ?? null,
      updated_at: nowIso,
    });
  } else {
    rowId = await insert("site_settings", {
      setting_key: SETTING_KEY,
      value_json: JSON.stringify(next),
      updated_by: user?.id ?? null,
      updated_at: nowIso,
    });
  }

  await audit(user, "cập nhật giao diện lễ hội", "site_settings", rowId, before, next);

  const serverDateVn = toVnDateString(date);
  return {
    config: next,
    effective: resolveEffectiveTheme(next, serverDateVn),
    server_date_vn: serverDateVn,
    presets: HOLIDAY_PRESETS,
  };
}
