// Sync tool: imports verified (or --include-needs-review) components from the team's Neon `kb` schema
// or local `iot-knowledge-base/normalized/*.jsonl` into IOT102 Studio's `iot_components` catalog.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyComponentOverride } from "./component-overrides.js";
import { all, close, get, initDb, insert, isPostgres, update } from "./db.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const KB_DIR = path.resolve(HERE, "../../iot-knowledge-base/normalized");

const CATEGORY_MAP = {
  sensor: "SENSOR",
  actuator: "ACTUATOR",
  display: "DISPLAY",
  communication: "COMMUNICATION",
  power: "POWER_ACCESSORY",
  other: "POWER_ACCESSORY",
  passive: "POWER_ACCESSORY",
};

function mapComponentCode(kbComp) {
  const cat = CATEGORY_MAP[kbComp.category] ?? "SENSOR";
  const prefix = cat === "SENSOR" ? "SEN" : cat === "ACTUATOR" ? "ACT" : cat === "DISPLAY" ? "DSP" : cat === "COMMUNICATION" ? "COM" : "PWR";
  return `${prefix}_KB_${String(kbComp.component_id).toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
}

function buildPinSchemaFromKb(kbComp, pins) {
  const caps = new Set(pins.flatMap((p) => p.capabilities ?? []));
  const hasI2c = caps.has("i2c") || pins.some((p) => /^(SDA|SCL|SDI|SCK)$/i.test(p.pin_name));
  const terminals = [];
  if (pins.some((p) => /^(VCC|VDD|5V|VIN)$/i.test(p.pin_name))) terminals.push({ terminal: "VCC", role: "POWER", connect_to: "5V" });
  if (pins.some((p) => /GND/i.test(p.pin_name))) terminals.push({ terminal: "GND", role: "GND", connect_to: "GND" });
  if (hasI2c) {
    terminals.push({ terminal: "SDA", role: "SIGNAL", connect_to: "I2C_SDA" });
    terminals.push({ terminal: "SCL", role: "SIGNAL", connect_to: "I2C_SCL" });
  } else {
    const sig = pins.find((p) => ["input", "output", "bidirectional"].includes(p.direction) && !/VCC|VDD|GND/i.test(p.pin_name));
    if (sig) {
      terminals.push({
        terminal: sig.pin_name.toUpperCase(),
        role: "SIGNAL",
        connect_to: caps.has("adc") ? "ADC" : kbComp.category === "actuator" ? "DIGITAL_OUT" : "DIGITAL_IN",
      });
    }
  }
  return {
    protocol: hasI2c ? "I2C" : "GPIO",
    terminals,
    source: `kb:${kbComp.component_id}`,
  };
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

async function loadKbSource() {
  if (isPostgres) {
    try {
      const components = await all("SELECT * FROM kb.components");
      const pins = await all("SELECT * FROM kb.pins");
      if (components.length > 0) return { source: "Neon PostgreSQL schema `kb`", components, pins };
    } catch {
      // `kb` schema may not exist in target DB; fall back to local JSONL files if present
    }
  }
  const components = readJsonl(path.join(KB_DIR, "components.jsonl"));
  const pins = readJsonl(path.join(KB_DIR, "pins.jsonl"));
  return { source: "local iot-knowledge-base/normalized/*.jsonl", components, pins };
}

export async function syncKnowledgeBase({ includeNeedsReview = false } = {}) {
  await initDb();
  const { source, components, pins } = await loadKbSource();
  if (!components.length) {
    console.log("Không tìm thấy dữ liệu `kb.components` hoặc `iot-knowledge-base/normalized/components.jsonl`.");
    return { inserted: 0, updated: 0, skipped: 0 };
  }

  const pinsByComp = new Map();
  for (const p of pins) {
    const arr = pinsByComp.get(p.component_id) ?? [];
    arr.push(p);
    pinsByComp.set(p.component_id, arr);
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const c of components) {
    if (c.category === "microcontroller") {
      skipped++;
      continue;
    }
    if (!includeNeedsReview && c.verification_status !== "verified") {
      skipped++;
      continue;
    }
    const category = CATEGORY_MAP[c.category];
    if (!category) {
      skipped++;
      continue;
    }
    const code = mapComponentCode(c);
    const compPins = pinsByComp.get(c.component_id) ?? [];
    const pinSchema = buildPinSchemaFromKb(c, compPins);
    const is3v3 = compPins.some((p) => /3\.3|VDDIO/i.test(String(p.voltage_domain ?? "")));
    const existing = await get("SELECT id, reference_price_vnd, purchase_url FROM iot_components WHERE component_code = ?", code);

    const payload = applyComponentOverride({
      component_code: code,
      name_vi: String(c.canonical_name ?? c.component_id).slice(0, 120),
      category,
      operating_voltage: is3v3 ? "3.3V_5V" : "5V",
      logic_voltage_v: is3v3 ? 3.3 : 5,
      peak_current_ma: category === "ACTUATOR" ? 250 : 30,
      requires_external_power: category === "ACTUATOR" ? 1 : 0,
      has_builtin_wifi: 0,
      is_common_school_issued: 0,
      reference_price_vnd: existing?.reference_price_vnd ?? 0,
      purchase_url: existing?.purchase_url ?? null,
      arduino_libraries_json: JSON.stringify([]),
      pin_schema_json: JSON.stringify(pinSchema),
      status: "ACTIVE",
    });

    if (existing) {
      await update("iot_components", existing.id, { ...payload, updated_at: new Date().toISOString() });
      updated++;
    } else {
      await insert("iot_components", payload);
      inserted++;
    }
  }

  console.log(`Đồng bộ từ ${source}: +${inserted} mới, ~${updated} cập nhật, bỏ qua ${skipped} mục (${includeNeedsReview ? "gồm cả needs_review" : "chỉ lấy bản đã verified"}).`);
  return { inserted, updated, skipped };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const includeNeedsReview = process.argv.includes("--include-needs-review");
  try {
    await syncKnowledgeBase({ includeNeedsReview });
  } finally {
    await close();
  }
}
