// Reads the JSON columns of topic_templates (US-003, US-004). Pure functions, tested in backend/tests/severe-fixes.test.js.
function parseArray(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** default_school_kit_json → [{ code, qty }]; accepts { component_code, default_qty } and plain codes */
export function schoolKit(topic) {
  return parseArray(topic?.default_school_kit_json)
    .map((entry) => {
      const code = String((typeof entry === "string" ? entry : entry?.component_code) ?? "").trim();
      const qty = Math.trunc(Number((typeof entry === "string" ? 1 : entry?.default_qty) ?? 1));
      return { code, qty: Number.isFinite(qty) ? Math.max(1, Math.min(20, qty)) : 1 };
    })
    .filter((entry) => entry.code);
}

/** suggested_functions_json → non-empty strings */
export const suggestedFunctions = (topic) => parseArray(topic?.suggested_functions_json).filter((x) => typeof x === "string" && x.trim());
