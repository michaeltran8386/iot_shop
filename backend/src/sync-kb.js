// Brings the wireable parts of the team's knowledge base into IOT102 Studio's catalog `iot_components`.
// Source: schema `kb` of the same Neon database, or iot-knowledge-base/normalized/*.jsonl when the web runs on SQLite.
// Every number comes from kb.specifications; what the sources do not say stays unknown and is shown as unknown (BR-04, BR-05).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { all, close, get, initDb, insert, isPostgres, tx, update } from "./db.js";
import { KB_MODULES, KB_NOT_WIRED } from "./kb-modules.js";

const KB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../iot-knowledge-base/normalized");
const PREFIX = { SENSOR: "SEN", ACTUATOR: "ACT", DISPLAY: "DSP", COMMUNICATION: "COM", POWER_ACCESSORY: "PWR" };
const RAILS = { POWER_3V3: [3.3], POWER_5V: [5], EXT_5V: [5], POWER_LOGIC: [3.3, 5] };
const LIBRARIES = {
  BME280: [["Adafruit BME280 Library", "Adafruit_BME280.h"]], SHT31: [["Adafruit SHT31 Library", "Adafruit_SHT31.h"]], VEML7700: [["Adafruit VEML7700 Library", "Adafruit_VEML7700.h"]],
  SSD1306: [["Adafruit GFX Library", "Adafruit_GFX.h"], ["Adafruit SSD1306", "Adafruit_SSD1306.h"]], DS18B20: [["OneWire", "OneWire.h"], ["DallasTemperature", "DallasTemperature.h"]],
  SEN_DHT22: [["DHT sensor library", "DHT.h"]], ACT_SERVO_SG90: [["ESP32Servo / Servo", "Servo.h"]],
};
const MA = { A: 1000, mA: 1, uA: 0.001 };
/** numeric column under its JSONL name or its PostgreSQL name */
const num = (s, key) => {
  const v = s?.[key] ?? s?.[`${key}_value`];
  return v === null || v === undefined ? null : Number(v);
};

export const kbCode = (category, componentId) => `${PREFIX[category]}_KB_${String(componentId).toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;

/**
 * One kb part → one catalog row, or the reason why it cannot be used.
 * @returns {{ row: any } | { reason: string }}
 */
export function toCatalogRow(comp, pins, specs) {
  const m = KB_MODULES[comp.component_id];
  if (!m) return { reason: KB_NOT_WIRED[comp.component_id] ?? "chưa có trong bảng ánh xạ chân (backend/src/kb-modules.js)" };
  const spec = (key) => specs.find((s) => s.spec_key === key);
  const names = new Set(pins.map((p) => p.pin_name));
  const wired = Object.entries(m.pins).filter(([, v]) => v);
  const missing = wired.filter(([, [pin]]) => !names.has(pin)).map(([, [pin]]) => pin);
  if (missing.length) return { reason: `kho không có chân ${missing.join(", ")}` };

  // the rail we connect must lie inside the supply range of the source; a single rated value allows 5 %
  const supply = spec("supply_voltage");
  if (!supply) return { reason: "kho chưa có điện áp cấp (supply_voltage)" };
  const rated = num(supply, "typical");
  const lo = num(supply, "min") ?? (rated === null ? null : rated * 0.95);
  const hi = num(supply, "max") ?? (rated === null ? null : rated * 1.05);
  const rails = [...new Set(wired.flatMap(([, [, to]]) => RAILS[to] ?? []))];
  const bad = rails.find((v) => lo === null || hi === null || v < lo || v > hi);
  if (bad !== undefined) return { reason: `nguồn ${bad}V nằm ngoài dải ${lo}–${hi}V của linh kiện` };

  const address = m.interface_type === "I2C" ? String(spec("i2c_address")?.original_value ?? "").match(/0x[0-9a-f]{2}/i)?.[0] : undefined;
  if (m.interface_type === "I2C" && !address) return { reason: "kho chưa có địa chỉ I2C" };

  // highest current any source gives; outputs, contacts and idle figures are not what the part draws
  const currents = specs
    .filter((s) => /current/.test(s.spec_key) && !/output|sink|contact|idle|charge|hold|trip/.test(s.spec_key) && MA[s.unit])
    .map((s) => Math.max(num(s, "max") ?? 0, num(s, "typical") ?? 0, num(s, "min") ?? 0) * MA[s.unit]);
  const peak = currents.length ? Math.min(2000, Math.max(1, Math.ceil(Math.max(...currents)))) : 0;

  const reviewed = comp.verification_status === "verified";
  const pinSchema = {
    interface_type: m.interface_type,
    module_terminals: wired.map(([terminal, [, connects_to]]) => ({ terminal, connects_to })),
    ...(address ? { i2c_address: address } : {}),
    ...(m.firmware_as ? { firmware_as: m.firmware_as } : {}),
    ...(m.signal_label_vi ? { signal_label_vi: m.signal_label_vi } : {}),
    ...(m.signal_in_max_v ? { signal_in_max_v: m.signal_in_max_v } : {}),
    ...(m.signal_out_v ? { signal_out_v: m.signal_out_v } : {}),
    ...(currents.length ? {} : { current_unknown: true }),
    usage_note_vi: [m.note_vi, reviewed ? "" : "Thông số lấy từ tài liệu hãng nhưng chưa có người kiểm duyệt."].filter(Boolean).join(" "),
    source: `kb:${comp.component_id}`,
    verification_status: comp.verification_status,
  };
  return {
    row: {
      component_code: kbCode(m.category, comp.component_id),
      name_vi: String(comp.canonical_name).slice(0, 150),
      category: m.category,
      operating_voltage: rails.length > 1 ? "3.3V_5V" : rails[0] === 5 ? "5V" : "3.3V",
      logic_voltage_v: m.signal_out_v ?? 3.3,
      peak_current_ma: peak,
      requires_external_power: m.requires_external_power ? 1 : 0,
      has_builtin_wifi: 0,
      is_common_school_issued: 0,
      arduino_libraries_json: JSON.stringify((LIBRARIES[m.firmware_as] ?? []).map(([name, include]) => ({ name, include }))),
      pin_schema_json: JSON.stringify(pinSchema),
    },
  };
}

const readJsonl = (name) => {
  const file = path.join(KB_DIR, `${name}.jsonl`);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l)) : [];
};

export async function loadKbSource() {
  if (isPostgres && (await get("SELECT to_regclass('kb.components')::text AS t"))?.t) {
    const components = await all("SELECT * FROM kb.components ORDER BY component_id");
    if (components.length) return { source: "Neon, schema kb", components, pins: await all("SELECT * FROM kb.pins"), specs: await all("SELECT * FROM kb.specifications") };
  }
  return { source: "iot-knowledge-base/normalized/*.jsonl", components: readJsonl("components"), pins: readJsonl("pins"), specs: readJsonl("specifications") };
}

export async function syncKnowledgeBase({ includeNeedsReview = false, log = console.log } = {}) {
  await initDb();
  const { source, components, pins, specs } = await loadKbSource();
  const out = { total: components.length, inserted: 0, updated: 0, archived: 0, waiting_review: 0, not_wired: /** @type {{component_id: string, reason: string}[]} */ ([]) };
  if (!components.length) {
    log("Không tìm thấy dữ liệu linh kiện ở schema kb hoặc iot-knowledge-base/normalized.");
    return out;
  }
  const keep = new Set();
  await tx(async () => {
    for (const c of components) {
      const mapped = toCatalogRow(c, pins.filter((p) => p.component_id === c.component_id), specs.filter((s) => s.component_id === c.component_id));
      if ("reason" in mapped) {
        out.not_wired.push({ component_id: c.component_id, reason: mapped.reason });
        continue;
      }
      if (c.verification_status !== "verified" && !(includeNeedsReview && c.verification_status === "needs_review")) {
        out.waiting_review++;
        // a row the team already accepted stays; only a rejected or outdated part is hidden again
        if (!["rejected", "stale"].includes(c.verification_status)) keep.add(mapped.row.component_code);
        continue;
      }
      const { row } = mapped;
      keep.add(row.component_code);
      const old = await get("SELECT id FROM iot_components WHERE component_code = ?", row.component_code);
      if (old) {
        // price, shop link and status belong to the admin once the row exists
        await update("iot_components", old.id, { ...row, updated_at: new Date().toISOString() });
        out.updated++;
      } else {
        await insert("iot_components", { ...row, reference_price_vnd: 0, purchase_url: null, status: "ACTIVE" });
        out.inserted++;
      }
    }
    // rows of an older sync that can no longer be wired are hidden, never deleted (BR-11)
    for (const r of await all("SELECT id, component_code FROM iot_components WHERE component_code LIKE '%\\_KB\\_%' ESCAPE '\\' AND status = 'ACTIVE'")) {
      if (keep.has(r.component_code)) continue;
      await update("iot_components", r.id, { status: "ARCHIVED", updated_at: new Date().toISOString() });
      out.archived++;
    }
  });
  log(`Nguồn: ${source} (${out.total} linh kiện)`);
  log(`  Thêm mới ${out.inserted}, cập nhật ${out.updated}, lưu trữ ${out.archived}`);
  if (out.waiting_review) log(`  Chờ kiểm duyệt ${out.waiting_review}: thêm "-- --include-needs-review" nếu chấp nhận dùng khi chưa duyệt`);
  log(`  Không đưa vào web ${out.not_wired.length}:`);
  for (const x of out.not_wired) log(`    - ${x.component_id}: ${x.reason}`);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await syncKnowledgeBase({ includeNeedsReview: process.argv.includes("--include-needs-review") });
  } finally {
    await close();
  }
}
