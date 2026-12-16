// Pure domain catalog and calendar resolution for seasonal / holiday themes.
// Zero I/O, zero database imports — deterministically shared by API, validation, and tests.

/**
 * @typedef {{ primary: string, on_primary: string, accent: string, canvas: string, surface: string, ink: string, ink_muted: string }} ThemeSwatches
 * @typedef {{
 *   id: string,
 *   name_vi: string,
 *   short_vi: string,
 *   season_window_vi: string,
 *   badge_vi: string,
 *   greeting_title: string,
 *   greeting_subtitle: string,
 *   particle_kind: "none" | "blossom" | "sun" | "lantern" | "spooky" | "petal" | "snow" | "star",
 *   motif_kind: string,
 *   description_vi: string,
 *   swatches: ThemeSwatches,
 *   dark_swatches: ThemeSwatches
 * }} HolidayPreset
 */

/** @type {HolidayPreset[]} */
export const HOLIDAY_PRESETS = [
  {
    id: "default",
    name_vi: "Mặc định · IOT102 Lab Chuẩn",
    short_vi: "Mặc định",
    season_window_vi: "Quanh năm (ngoài các dịp lễ)",
    badge_vi: "FPT Lab",
    greeting_title: "Không gian thiết kế mạch IOT102 Studio",
    greeting_subtitle: "Tư vấn phần cứng, kiểm tra chân GPIO và xuất code .ino chuẩn xác.",
    particle_kind: "none",
    motif_kind: "default",
    description_vi: "Bảng màu xanh ngọc PCB và cam đồng gốc, không hiệu ứng trang trí phụ.",
    swatches: {
      primary: "#0d6e6e",
      on_primary: "#ffffff",
      accent: "#c2590a",
      canvas: "#f4f6f4",
      surface: "#ffffff",
      ink: "#141b1a",
      ink_muted: "#4b5956",
    },
    dark_swatches: {
      primary: "#2dd4bf",
      on_primary: "#042f2e",
      accent: "#fb923c",
      canvas: "#0b1212",
      surface: "#121d1c",
      ink: "#e7f1ef",
      ink_muted: "#9eb5b0",
    },
  },
  {
    id: "tet",
    name_vi: "Tết Nguyên Đán · Xuân An Khang",
    short_vi: "Tết Nguyên Đán",
    season_window_vi: "23 tháng Chạp – Mùng 10 Âm lịch",
    badge_vi: "Tết Sum Vầy",
    greeting_title: "Chúc mừng năm mới — Đồ án IOT102 chạy mượt ngay lần nạp đầu!",
    greeting_subtitle: "Tông đỏ son – vàng mai ấm áp cùng hoa mai, hoa đào rơi nhẹ đón xuân sang.",
    particle_kind: "blossom",
    motif_kind: "tet",
    description_vi: "Không khí Tết Việt ấm cúng với hoa mai, hoa đào và đèn lồng đỏ, giữ nguyên nền trắng dễ đọc sơ đồ.",
    swatches: {
      primary: "#b91c1c",
      on_primary: "#ffffff",
      accent: "#b45309",
      canvas: "#fff9f4",
      surface: "#ffffff",
      ink: "#2a1212",
      ink_muted: "#6e4747",
    },
    dark_swatches: {
      primary: "#fb7185",
      on_primary: "#30060d",
      accent: "#fbbf24",
      canvas: "#140b0b",
      surface: "#1e1212",
      ink: "#faecea",
      ink_muted: "#cca7a3",
    },
  },
  {
    id: "summer",
    name_vi: "Mùa Hè · Summer Tech Camp",
    short_vi: "Mùa Hè",
    season_window_vi: "01/06 – 15/08 hằng năm",
    badge_vi: "Hè Sáng Tạo",
    greeting_title: "Kỳ hè bứt tốc đồ án IOT102 cùng bạn bè FPTU!",
    greeting_subtitle: "Tông xanh biển mát mẻ và nắng vàng năng động cho mùa làm mạch thực chiến.",
    particle_kind: "sun",
    motif_kind: "summer",
    description_vi: "Sắc xanh đại dương dịu mắt kết hợp điểm nhấn nắng vàng và bọt sáng nhẹ ở màn chào.",
    swatches: {
      primary: "#0369a1",
      on_primary: "#ffffff",
      accent: "#b45309",
      canvas: "#f1f9fd",
      surface: "#ffffff",
      ink: "#0c2233",
      ink_muted: "#3d5a70",
    },
    dark_swatches: {
      primary: "#38bdf8",
      on_primary: "#062336",
      accent: "#fbbf24",
      canvas: "#09131c",
      surface: "#101e2b",
      ink: "#e6f2fa",
      ink_muted: "#9bb7cc",
    },
  },
  {
    id: "national_day",
    name_vi: "Đại Lễ VN · 30/4 – 1/5 & Quốc Khánh 2/9",
    short_vi: "Đại Lễ VN",
    season_window_vi: "27/04 – 03/05 & 29/08 – 04/09",
    badge_vi: "Tự Hào Việt Nam",
    greeting_title: "Chào mừng Đại lễ Dân tộc — Tự hào kỹ sư trẻ Việt Nam!",
    greeting_subtitle: "Tông đỏ thắm – sao vàng trang trọng kỷ niệm các ngày lễ lớn của đất nước.",
    particle_kind: "star",
    motif_kind: "national_day",
    description_vi: "Sắc đỏ cờ và sao vàng trang nghiêm kèm ánh sao lấp lánh nhẹ trên nền sáng sạch.",
    swatches: {
      primary: "#be123c",
      on_primary: "#ffffff",
      accent: "#a16207",
      canvas: "#fff7f8",
      surface: "#ffffff",
      ink: "#261017",
      ink_muted: "#6b424c",
    },
    dark_swatches: {
      primary: "#fb7185",
      on_primary: "#2d0611",
      accent: "#facc15",
      canvas: "#140a0e",
      surface: "#1f1116",
      ink: "#fbecee",
      ink_muted: "#cba3ab",
    },
  },
  {
    id: "mid_autumn",
    name_vi: "Tết Trung Thu · Đêm Trăng Sáng Tạo",
    short_vi: "Trung Thu",
    season_window_vi: "10/08 – 17/08 Âm lịch",
    badge_vi: "Trăng Rằm",
    greeting_title: "Vui Tết Trung Thu — Thắp sáng ý tưởng phần cứng cùng IOT102 Studio!",
    greeting_subtitle: "Tông chàm đêm rằm – vàng đèn lồng ấm áp cùng ánh sao và lồng đèn bay nhẹ.",
    particle_kind: "lantern",
    motif_kind: "mid_autumn",
    description_vi: "Cảm hứng đêm hội trăng rằm với sắc chàm sâu, hổ phách ấm và đèn ông sao.",
    swatches: {
      primary: "#3730a3",
      on_primary: "#ffffff",
      accent: "#b45309",
      canvas: "#f5f5fc",
      surface: "#ffffff",
      ink: "#181838",
      ink_muted: "#4b4b75",
    },
    dark_swatches: {
      primary: "#818cf8",
      on_primary: "#13123a",
      accent: "#fbbf24",
      canvas: "#0c0d1b",
      surface: "#14162b",
      ink: "#eceeff",
      ink_muted: "#a8abd6",
    },
  },
  {
    id: "halloween",
    name_vi: "Halloween · Spooky Maker Night",
    short_vi: "Halloween",
    season_window_vi: "24/10 – 01/11 hằng năm",
    badge_vi: "Halloween Lab",
    greeting_title: "Happy Halloween — Săn lỗi nối dây trước khi mạch hóa 'ma'!",
    greeting_subtitle: "Tông tím huyền bí – cam bí ngô cá tính cùng dơi nhỏ bay nhẹ ở cổng đăng nhập.",
    particle_kind: "spooky",
    motif_kind: "halloween",
    description_vi: "Phong cách Halloween với tím đậm và cam bí ngô, khu vực sơ đồ mạch vẫn giữ nền sáng rõ.",
    swatches: {
      primary: "#5b21b6",
      on_primary: "#ffffff",
      accent: "#c2410c",
      canvas: "#faf7fd",
      surface: "#ffffff",
      ink: "#1e152e",
      ink_muted: "#574870",
    },
    dark_swatches: {
      primary: "#a78bfa",
      on_primary: "#1e0c3d",
      accent: "#fb923c",
      canvas: "#100c19",
      surface: "#191326",
      ink: "#f2ecfc",
      ink_muted: "#b5a7d1",
    },
  },
  {
    id: "teachers_day",
    name_vi: "Ngày Nhà Giáo VN · 20/11 Tri Ân",
    short_vi: "Nhà Giáo 20/11",
    season_window_vi: "17/11 – 21/11 hằng năm",
    badge_vi: "Tri Ân 20/11",
    greeting_title: "Chúc mừng Ngày Nhà giáo Việt Nam 20/11 — Tri ân thầy cô IOT102!",
    greeting_subtitle: "Tông xanh mực – vàng hướng dương trang nhã gửi lời cảm ơn giảng viên hướng dẫn.",
    particle_kind: "petal",
    motif_kind: "teachers_day",
    description_vi: "Tông xanh mực tri thức và hoa vàng trang trọng tôn vinh ngày 20/11.",
    swatches: {
      primary: "#1e40af",
      on_primary: "#ffffff",
      accent: "#b45309",
      canvas: "#f4f7ff",
      surface: "#ffffff",
      ink: "#121b33",
      ink_muted: "#445175",
    },
    dark_swatches: {
      primary: "#60a5fa",
      on_primary: "#081c3d",
      accent: "#fbbf24",
      canvas: "#0a101e",
      surface: "#111a2e",
      ink: "#e8effd",
      ink_muted: "#9fb0d4",
    },
  },
  {
    id: "christmas",
    name_vi: "Giáng Sinh · Merry Maker Noel",
    short_vi: "Giáng Sinh",
    season_window_vi: "14/12 – 26/12 hằng năm",
    badge_vi: "Noel An Lành",
    greeting_title: "Giáng sinh an lành — Chúc nhóm IOT102 bảo vệ đồ án thật xuất sắc!",
    greeting_subtitle: "Tông xanh thông Noel – đỏ berry ấm áp cùng bông tuyết rơi nhẹ trên màn chào.",
    particle_kind: "snow",
    motif_kind: "christmas",
    description_vi: "Không khí Giáng Sinh với xanh lá thông, đỏ berry và tuyết rơi dịu mắt.",
    swatches: {
      primary: "#166534",
      on_primary: "#ffffff",
      accent: "#b91c1c",
      canvas: "#f3faf6",
      surface: "#ffffff",
      ink: "#112219",
      ink_muted: "#3f5d4b",
    },
    dark_swatches: {
      primary: "#4ade80",
      on_primary: "#052613",
      accent: "#f87171",
      canvas: "#09130e",
      surface: "#101e17",
      ink: "#e6f5ec",
      ink_muted: "#9abaa7",
    },
  },
];

export const PRESET_MAP = new Map(HOLIDAY_PRESETS.map((p) => [p.id, p]));
export const VALID_THEME_IDS = new Set(HOLIDAY_PRESETS.map((p) => p.id));

/**
 * Exact Vietnamese lunar holiday calendar windows (23 tháng Chạp..Mùng 10 & 10..17/8 Âm lịch)
 * expressed in Asia/Ho_Chi_Minh Gregorian YYYY-MM-DD ranges for 2025..2035.
 */
const LUNAR_WINDOWS = [
  // Tết Nguyên Đán
  { id: "tet", start: "2025-01-22", end: "2025-02-07" },
  { id: "tet", start: "2026-02-10", end: "2026-02-26" },
  { id: "tet", start: "2027-01-30", end: "2027-02-15" },
  { id: "tet", start: "2028-01-19", end: "2028-02-04" },
  { id: "tet", start: "2029-02-06", end: "2029-02-22" },
  { id: "tet", start: "2030-01-27", end: "2030-02-12" },
  { id: "tet", start: "2031-01-16", end: "2031-02-01" },
  { id: "tet", start: "2032-02-04", end: "2032-02-20" },
  { id: "tet", start: "2033-01-24", end: "2033-02-09" },
  { id: "tet", start: "2034-02-12", end: "2034-02-28" },
  { id: "tet", start: "2035-02-01", end: "2035-02-17" },
  // Tết Trung Thu
  { id: "mid_autumn", start: "2025-10-01", end: "2025-10-08" },
  { id: "mid_autumn", start: "2026-09-20", end: "2026-09-27" },
  { id: "mid_autumn", start: "2027-09-10", end: "2027-09-17" },
  { id: "mid_autumn", start: "2028-09-28", end: "2028-10-05" },
  { id: "mid_autumn", start: "2029-09-17", end: "2029-09-24" },
  { id: "mid_autumn", start: "2030-09-07", end: "2030-09-14" },
  { id: "mid_autumn", start: "2031-09-26", end: "2031-10-03" },
  { id: "mid_autumn", start: "2032-09-14", end: "2032-09-21" },
  { id: "mid_autumn", start: "2033-09-03", end: "2033-09-10" },
  { id: "mid_autumn", start: "2034-09-22", end: "2034-09-29" },
  { id: "mid_autumn", start: "2035-09-11", end: "2035-09-18" },
];

/**
 * Format a Date as YYYY-MM-DD in Asia/Ho_Chi_Minh timezone.
 * @param {Date} [date]
 * @returns {string}
 */
export function toVnDateString(date = new Date()) {
  return date.toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
}

/**
 * Resolve which holiday theme applies automatically for a given YYYY-MM-DD date (Vietnam timezone).
 * Priority: exact lunar windows -> fixed national/seasonal solar holidays -> summer -> default.
 * @param {string} [vnDateStr]
 * @returns {string}
 */
export function resolveAutoHolidayId(vnDateStr = toVnDateString()) {
  const iso = String(vnDateStr).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "default";

  for (const w of LUNAR_WINDOWS) {
    if (iso >= w.start && iso <= w.end) return w.id;
  }

  const mmdd = iso.slice(5); // MM-DD
  if ((mmdd >= "04-27" && mmdd <= "05-03") || (mmdd >= "08-29" && mmdd <= "09-04")) return "national_day";
  if (mmdd >= "06-01" && mmdd <= "08-15") return "summer";
  if (mmdd >= "10-24" && mmdd <= "11-01") return "halloween";
  if (mmdd >= "11-17" && mmdd <= "11-21") return "teachers_day";
  if (mmdd >= "12-14" && mmdd <= "12-26") return "christmas";

  return "default";
}

export const DEFAULT_THEME_CONFIG = {
  mode: "auto",
  theme_id: "default",
  effects_enabled: true,
  banner_enabled: true,
  custom_title: "",
  custom_subtitle: "",
};

/**
 * Validate and normalize an incoming theme configuration payload.
 * Returns { ok: true, config } or { ok: false, error, fields }.
 * @param {unknown} raw
 */
export function validateThemeConfig(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Dữ liệu cấu hình giao diện không hợp lệ", fields: { mode: "Bắt buộc" } };
  }
  const input = /** @type {Record<string, unknown>} */ (raw);
  const mode = String(input.mode ?? "").trim();
  if (!["auto", "manual"].includes(mode)) {
    return { ok: false, error: "Chế độ áp dụng phải là 'auto' hoặc 'manual'", fields: { mode: "Chọn auto hoặc manual" } };
  }

  const themeId = String(input.theme_id ?? "default").trim();
  if (!VALID_THEME_IDS.has(themeId)) {
    return { ok: false, error: `Chủ đề giao diện '${themeId}' không tồn tại`, fields: { theme_id: "Chủ đề không hợp lệ" } };
  }

  if (input.effects_enabled !== undefined && typeof input.effects_enabled !== "boolean") {
    return { ok: false, error: "effects_enabled phải là kiểu boolean", fields: { effects_enabled: "Phải là true/false" } };
  }
  if (input.banner_enabled !== undefined && typeof input.banner_enabled !== "boolean") {
    return { ok: false, error: "banner_enabled phải là kiểu boolean", fields: { banner_enabled: "Phải là true/false" } };
  }

  const customTitle = String(input.custom_title ?? "").trim();
  if (customTitle.length > 100) {
    return { ok: false, error: "Tiêu đề chúc mừng tùy chỉnh không được vượt quá 100 ký tự", fields: { custom_title: "Tối đa 100 ký tự" } };
  }

  const customSubtitle = String(input.custom_subtitle ?? "").trim();
  if (customSubtitle.length > 200) {
    return { ok: false, error: "Mô tả ngắn tùy chỉnh không được vượt quá 200 ký tự", fields: { custom_subtitle: "Tối đa 200 ký tự" } };
  }

  return {
    ok: true,
    config: {
      mode,
      theme_id: themeId,
      effects_enabled: typeof input.effects_enabled === "boolean" ? input.effects_enabled : true,
      banner_enabled: typeof input.banner_enabled === "boolean" ? input.banner_enabled : true,
      custom_title: customTitle,
      custom_subtitle: customSubtitle,
    },
  };
}

const LUNAR_FESTIVAL_DAYS = {
  tet: [
    "2025-01-29",
    "2026-02-17",
    "2027-02-06",
    "2028-01-26",
    "2029-02-13",
    "2030-02-03",
    "2031-01-23",
    "2032-02-11",
    "2033-01-31",
    "2034-02-19",
    "2035-02-08",
  ],
  mid_autumn: [
    "2025-10-06",
    "2026-09-25",
    "2027-09-15",
    "2028-10-03",
    "2029-09-22",
    "2030-09-12",
    "2031-10-01",
    "2032-09-19",
    "2033-09-08",
    "2034-09-27",
    "2035-09-16",
  ],
};

/**
 * Compute the next target date ISO (+07:00) and countdown title for a holiday preset.
 * @param {string} themeId
 * @param {string} vnDateStr
 * @returns {{ target_iso: string | null, countdown_label: string }}
 */
export function resolveHolidayCountdown(themeId, vnDateStr = toVnDateString()) {
  const iso = String(vnDateStr).slice(0, 10);
  const year = Number(iso.slice(0, 4)) || 2026;
  const nextFixed = (mmdd) => {
    const candidate = `${year}-${mmdd}`;
    return candidate >= iso ? candidate : `${year + 1}-${mmdd}`;
  };

  if (themeId === "christmas") {
    const d = nextFixed("12-25");
    return { target_iso: `${d}T00:00:00+07:00`, countdown_label: "Đếm ngược tới Giáng sinh" };
  }
  if (themeId === "halloween") {
    const d = nextFixed("10-31");
    return { target_iso: `${d}T00:00:00+07:00`, countdown_label: "Đếm ngược tới Đêm Halloween" };
  }
  if (themeId === "teachers_day") {
    const d = nextFixed("11-20");
    return { target_iso: `${d}T00:00:00+07:00`, countdown_label: "Đếm ngược tới Ngày Nhà giáo 20/11" };
  }
  if (themeId === "national_day") {
    const apr = `${year}-04-30`;
    const sep = `${year}-09-02`;
    if (iso <= apr) return { target_iso: `${apr}T00:00:00+07:00`, countdown_label: "Đếm ngược tới Đại lễ 30/4" };
    if (iso <= sep) return { target_iso: `${sep}T00:00:00+07:00`, countdown_label: "Đếm ngược tới Quốc khánh 2/9" };
    return { target_iso: `${year + 1}-04-30T00:00:00+07:00`, countdown_label: "Đếm ngược tới Đại lễ 30/4" };
  }
  if (themeId === "summer") {
    const start = `${year}-06-01`;
    const end = `${year}-08-15`;
    if (iso >= start && iso <= end) {
      return { target_iso: `${end}T23:59:59+07:00`, countdown_label: "Summer Tech Camp — Tăng tốc kỳ Hè" };
    }
    const nextStart = iso < start ? start : `${year + 1}-06-01`;
    return { target_iso: `${nextStart}T00:00:00+07:00`, countdown_label: "Đếm ngược tới Mùa Hè Sáng Tạo" };
  }
  if (themeId === "tet" || themeId === "mid_autumn") {
    const list = LUNAR_FESTIVAL_DAYS[themeId];
    const nextLunar = list.find((d) => d >= iso) ?? list[list.length - 1];
    return {
      target_iso: `${nextLunar}T00:00:00+07:00`,
      countdown_label: themeId === "tet" ? "Đếm ngược tới Giao thừa Tết Nguyên Đán" : "Đếm ngược tới Đêm Rằm Trung Thu",
    };
  }
  return { target_iso: null, countdown_label: "" };
}

/**
 * Resolve the effective theme payload served to clients.
 * @param {typeof DEFAULT_THEME_CONFIG} config
 * @param {string} [vnDateStr]
 */
export function resolveEffectiveTheme(config, vnDateStr = toVnDateString()) {
  const safe = { ...DEFAULT_THEME_CONFIG, ...config };
  const detectedHolidayId = resolveAutoHolidayId(vnDateStr);
  const effectiveId = safe.mode === "auto" ? detectedHolidayId : VALID_THEME_IDS.has(safe.theme_id) ? safe.theme_id : "default";
  const preset = PRESET_MAP.get(effectiveId) ?? PRESET_MAP.get("default");
  const countdown = resolveHolidayCountdown(preset.id, vnDateStr);

  return {
    id: preset.id,
    name_vi: preset.name_vi,
    short_vi: preset.short_vi,
    badge_vi: preset.badge_vi,
    greeting_title: safe.custom_title || preset.greeting_title,
    greeting_subtitle: safe.custom_subtitle || preset.greeting_subtitle,
    countdown_label: safe.custom_title || countdown.countdown_label,
    target_iso: countdown.target_iso,
    particle_kind: safe.effects_enabled ? preset.particle_kind : "none",
    motif_kind: preset.motif_kind,
    effects_enabled: Boolean(safe.effects_enabled),
    banner_enabled: Boolean(safe.banner_enabled) && preset.id !== "default",
    source: safe.mode,
    detected_holiday_id: detectedHolidayId,
    swatches: preset.swatches,
    dark_swatches: preset.dark_swatches,
  };
}
