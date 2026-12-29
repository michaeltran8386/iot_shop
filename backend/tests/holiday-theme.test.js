// Unit and integration tests for seasonal / holiday theming, auto calendar, contrast AA, and Admin RBAC.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { as, call, server } from "./helper.js";
import { HOLIDAY_PRESETS, resolveAutoHolidayId, resolveHolidayCountdown, validateThemeConfig } from "../src/theme-catalog.js";

await server();

function relLuminance(hex) {
  const clean = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => {
    const v = Number.parseInt(clean.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrastRatio(a, b) {
  const l1 = relLuminance(a);
  const l2 = relLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("REQ-THEME-01: all 8 holiday presets satisfy WCAG AA contrast (>= 4.5) in both light and dark modes", () => {
  // @spec HOLIDAY-THEME-CONTRAST
  assert.equal(HOLIDAY_PRESETS.length, 8);
  for (const p of HOLIDAY_PRESETS) {
    for (const [label, s] of [
      ["light", p.swatches],
      ["dark", p.dark_swatches],
    ]) {
      assert.ok(contrastRatio(s.ink, s.canvas) >= 4.5, `${p.id} (${label}): ink/canvas contrast`);
      assert.ok(contrastRatio(s.ink, s.surface) >= 4.5, `${p.id} (${label}): ink/surface contrast`);
      assert.ok(contrastRatio(s.ink_muted, s.surface) >= 4.5, `${p.id} (${label}): ink_muted/surface contrast`);
      assert.ok(contrastRatio(s.on_primary, s.primary) >= 4.5, `${p.id} (${label}): on_primary/primary contrast`);
      assert.ok(contrastRatio(s.primary, s.canvas) >= 3.0, `${p.id} (${label}): primary/canvas UI contrast`);
      assert.ok(contrastRatio(s.accent, s.surface) >= 3.0, `${p.id} (${label}): accent/surface UI contrast`);
    }
  }
});

test("REQ-THEME-02: auto holiday calendar resolves Vietnamese lunar & solar seasons accurately", () => {
  // @spec HOLIDAY-THEME-CALENDAR
  assert.equal(resolveAutoHolidayId("2026-02-17"), "tet", "Mùng 1 Tết Bính Ngọ 2026");
  assert.equal(resolveAutoHolidayId("2027-02-06"), "tet", "Mùng 1 Tết Đinh Mão/Mùi 2027");
  assert.equal(resolveAutoHolidayId("2026-04-30"), "national_day", "30/4");
  assert.equal(resolveAutoHolidayId("2026-09-02"), "national_day", "Quốc khánh 2/9");
  assert.equal(resolveAutoHolidayId("2026-07-10"), "summer", "Mùa hè");
  assert.equal(resolveAutoHolidayId("2026-09-25"), "mid_autumn", "Rằm Trung Thu 2026");
  assert.equal(resolveAutoHolidayId("2026-10-31"), "halloween", "Halloween");
  assert.equal(resolveAutoHolidayId("2026-11-20"), "teachers_day", "Nhà giáo VN 20/11");
  assert.equal(resolveAutoHolidayId("2026-12-16"), "christmas", "Giáng sinh");
  assert.equal(resolveAutoHolidayId("2026-03-18"), "default", "Ngày thường ngoài dịp lễ");

  const xmas = resolveHolidayCountdown("christmas", "2026-12-16");
  assert.equal(xmas.target_iso, "2026-12-25T00:00:00+07:00");
  assert.match(xmas.countdown_label, /Giáng sinh/);
  const tet = resolveHolidayCountdown("tet", "2026-12-16");
  assert.equal(tet.target_iso, "2027-02-06T00:00:00+07:00");
  assert.equal(resolveHolidayCountdown("default", "2026-12-16").target_iso, null);
});

test("REQ-THEME-03: theme config validation rejects unknown themes, bad modes, and oversized strings", () => {
  // @spec HOLIDAY-THEME-VALIDATION
  assert.equal(validateThemeConfig(null).ok, false);
  assert.equal(validateThemeConfig({ mode: "weird", theme_id: "default" }).ok, false);
  assert.equal(validateThemeConfig({ mode: "manual", theme_id: "nonexistent" }).ok, false);
  assert.equal(validateThemeConfig({ mode: "manual", theme_id: "tet", effects_enabled: "yes" }).ok, false);
  assert.equal(validateThemeConfig({ mode: "manual", theme_id: "tet", custom_title: "x".repeat(101) }).ok, false);
  assert.equal(validateThemeConfig({ mode: "manual", theme_id: "tet", custom_subtitle: "x".repeat(201) }).ok, false);
  assert.equal(validateThemeConfig({ mode: "manual", theme_id: "tet", effects_enabled: true, banner_enabled: true }).ok, true);
});

test("REQ-THEME-04: public GET /api/theme works unauthenticated, while admin theme endpoints enforce RBAC and persist + audit", async () => {
  // @spec HOLIDAY-THEME-RBAC
  const pub = await call("GET", "/theme");
  assert.equal(pub.status, 200);
  assert.ok(pub.body.effective?.id);

  const unauthAdmin = await call("GET", "/v1/admin/theme");
  assert.equal(unauthAdmin.status, 401);

  const studentTok = await as("sinh-vien@demo.local");
  const studentGet = await call("GET", "/v1/admin/theme", undefined, studentTok);
  assert.equal(studentGet.status, 403);
  const studentPut = await call("PUT", "/v1/admin/theme", { mode: "manual", theme_id: "halloween" }, studentTok);
  assert.equal(studentPut.status, 403);

  const adminTok = await as("Quản trị viên");
  const adminGet = await call("GET", "/v1/admin/theme", undefined, adminTok);
  assert.equal(adminGet.status, 200);
  assert.equal(adminGet.body.presets.length, 8);

  const badPut = await call("PUT", "/v1/admin/theme", { mode: "manual", theme_id: "invalid_slug" }, adminTok);
  assert.equal(badPut.status, 400);

  const sinceBefore = Date.now() - 5;
  const tetPut = await call(
    "PUT",
    "/v1/admin/theme",
    {
      mode: "manual",
      theme_id: "tet",
      effects_enabled: true,
      banner_enabled: true,
      custom_title: "Chúc mừng năm mới Bính Ngọ 2026!",
      custom_subtitle: "Nhóm IOT102 vạn sự như ý.",
    },
    adminTok,
  );
  assert.equal(tetPut.status, 200);
  assert.equal(tetPut.body.effective.id, "tet");
  assert.equal(tetPut.body.effective.greeting_title, "Chúc mừng năm mới Bính Ngọ 2026!");
  assert.equal(tetPut.body.effective.source, "manual");

  // Public endpoint immediately reflects persisted manual theme for login/register screens
  const pubAfter = await call("GET", "/theme");
  assert.equal(pubAfter.status, 200);
  assert.equal(pubAfter.body.effective.id, "tet");
  assert.equal(pubAfter.body.effective.greeting_title, "Chúc mừng năm mới Bính Ngọ 2026!");

  // Live polling reports site_settings changed
  const changes = await call("GET", `/changes?since=${sinceBefore}`, undefined, studentTok);
  assert.equal(changes.status, 200);
  assert.ok(changes.body.tables.includes("site_settings"));

  // Audit log recorded
  const logs = await call("GET", "/audit-logs?table_name=site_settings", undefined, adminTok);
  assert.equal(logs.status, 200);
  assert.ok(logs.body.items.some((l) => l.table_name === "site_settings" && l.action === "cập nhật giao diện lễ hội"));

  // Reset back to default auto mode cleanly
  const restore = await call(
    "PUT",
    "/v1/admin/theme",
    { mode: "auto", theme_id: "default", effects_enabled: true, banner_enabled: true, custom_title: "", custom_subtitle: "" },
    adminTok,
  );
  assert.equal(restore.status, 200);
  assert.equal(restore.body.config.mode, "auto");
});

test("REQ-THEME-05: every holiday preset has its own artwork and banner motion respects reduced motion", () => {
  // @spec HOLIDAY-THEME-ARTWORK
  const read = (file) => readFileSync(new URL(`../../frontend/src/${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  // Body of a top-level `const NAME = { ... };` table, whose keys are indented by two spaces
  const keysOf = (source, name) => {
    const body = source.slice(source.indexOf(`const ${name} = {`)).split("\n};")[0];
    return [...body.matchAll(/^ {2}(\w+): /gm)].map((m) => m[1]);
  };
  const motifs = read("components/HolidayMotifs.jsx");
  const scenes = read("components/HolidayScenes.jsx");
  const painters = keysOf(read("components/HolidayEffects.jsx"), "PAINTERS");
  const tables = {
    EMBLEMS: keysOf(motifs, "EMBLEMS"),
    HATS: keysOf(motifs, "HATS"),
    TRIMS: keysOf(motifs, "TRIMS"),
    SCENES: keysOf(scenes, "SCENES"),
    AMBIENT: keysOf(scenes, "AMBIENT"),
  };
  for (const p of HOLIDAY_PRESETS.filter((x) => x.id !== "default")) {
    for (const [name, keys] of Object.entries(tables)) assert.ok(keys.includes(p.motif_kind), `${name} thiếu ${p.motif_kind}`);
    assert.ok(painters.includes(p.particle_kind), `PAINTERS thiếu ${p.particle_kind}`);
  }

  const css = read("themes.css");
  const start = css.indexOf("@media (prefers-reduced-motion: no-preference) {");
  const end = css.indexOf("\n}\n", start);
  assert.ok(start > 0 && end > start);
  const outside = css.slice(0, start) + css.slice(end);
  assert.doesNotMatch(outside, /animation(-name)?: hm-/, "banner motion must sit inside the no-preference block");
  assert.match(css.slice(start, end), /\.holiday-hero-banner\.is-still \*/, "the effects switch stops the banner");
});
