// Input checks come from model.gen.js (docs/data-model.txt): required, limits, allowed values, dates, existing parents.
import { get } from "./db.js";
import { HttpError } from "./errors.js";
import { MODEL } from "./model.gen.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9 .-]{8,16}$/;
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

/** one value → [clean value, error message | null] */
async function one(f, v) {
  if (f.ref) {
    const id = Number(v);
    return Number.isInteger(id) && id > 0 && (await get(`SELECT id FROM ${f.ref} WHERE id = ?`, id)) ? [id, null] : [v, `${f.label}: không tìm thấy bản ghi ${v}`];
  }
  if (f.enum) return f.enum.includes(v) ? [v, null] : [v, `${f.label}: chỉ nhận ${f.enum.join(", ")}`];
  if (["int", "real", "money"].includes(f.type)) {
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    if (typeof n !== "number" || !Number.isFinite(n)) return [v, `${f.label}: phải là số`];
    if (f.type !== "real" && !Number.isInteger(n)) return [v, `${f.label}: phải là số nguyên`];
    if (f.min !== undefined && n < f.min) return [v, `${f.label}: nhỏ nhất là ${f.min}`];
    if (f.max !== undefined && n > f.max) return [v, `${f.label}: lớn nhất là ${f.max}`];
    return [n, null];
  }
  if (f.type === "bool") return [v === true || v === 1 || v === "1" || v === "true" ? 1 : 0, null];
  if (f.type === "date" || f.type === "datetime") {
    const d = new Date(v);
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(v) || Number.isNaN(d.getTime())) return [v, `${f.label}: ngày không hợp lệ`];
    const day = v.slice(0, 10);
    if (f.format === "past" && day > today()) return [v, `${f.label}: không được ở tương lai`];
    if (f.format === "future" && day < today()) return [v, `${f.label}: không được ở quá khứ`];
    return [f.type === "date" ? day : d.toISOString(), null];
  }
  if (f.type === "time") return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? [v, null] : [v, `${f.label}: giờ dạng HH:mm`];
  if (f.type === "json") return [typeof v === "string" ? v : JSON.stringify(v), null];
  const s = String(v).normalize("NFC").trim();
  if (f.type === "email" && !EMAIL.test(s)) return [v, `${f.label}: email không hợp lệ`];
  if (f.type === "phone" && !PHONE.test(s)) return [v, `${f.label}: số điện thoại không hợp lệ`];
  if (f.type === "url" && !/^https?:\/\//.test(s)) return [v, `${f.label}: phải bắt đầu bằng http(s)://`];
  if (f.type === "file" && !/^\/uploads\/[\w.-]+$/.test(s)) return [v, `${f.label}: hãy tải tệp lên trước`];
  if (s.length < (f.minLength ?? 1)) return [v, `${f.label}: ít nhất ${f.minLength ?? 1} ký tự`];
  if (s.length > (f.maxLength ?? (f.type === "longtext" ? 5000 : 200))) return [v, `${f.label}: nhiều nhất ${f.maxLength ?? (f.type === "longtext" ? 5000 : 200)} ký tự`];
  return [f.type === "email" ? s.toLowerCase() : s, null];
}
/**
 * body → a row with known columns only. Unknown keys are ignored, server-owned columns cannot be sent.
 * @param {string} table
 * @param {any} body
 * @param {{partial?: boolean, fixed?: Record<string, unknown>}} [options] fixed = values the server decides (who, status…)
 */
export async function clean(table, body, options = {}) {
  const { partial = false, fixed = {} } = options;
  const row = {};
  const fields = {};
  for (const f of MODEL[table].fields) {
    if (f.server) continue;
    if (f.name in fixed) {
      row[f.name] = fixed[f.name];
      continue;
    }
    const v = body?.[f.name];
    const empty = v === undefined || v === null || v === "";
    if (empty) {
      if (f.required && f.type !== "bool" && !(partial && v === undefined)) fields[f.name] = `${f.label}: bắt buộc`;
      else if (v !== undefined && !f.required) row[f.name] = null;
      continue;
    }
    const [x, e] = await one(f, v);
    if (e) fields[f.name] = e;
    else row[f.name] = x;
  }
  if (Object.keys(fields).length) throw new HttpError(400, Object.values(fields).join(" · "), fields);
  return row;
}
