const TZ = "Asia/Ho_Chi_Minh";
const fmt = (o) => new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, ...o });
const DATE = fmt({ day: "2-digit", month: "2-digit", year: "numeric" });
const DATETIME = fmt({ day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const NUM = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
export const number = (n) => NUM.format(n ?? 0);
export const money = (n) => `${number(n)} đ`;
export function initials(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
export const date = (v) => (v ? DATE.format(new Date(v)) : "—");
export const dateIsoVn = (v) => (v ? new Date(v).toLocaleDateString("en-CA", { timeZone: TZ }) : "—");
export const datetime = (v) => (v ? DATETIME.format(new Date(v)) : "—");
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ });
/** how a column is shown, from its type in the data model */
export function show(field, row) {
  const v = row[`${field.name}_label`] ?? row[field.name];
  if (v === null || v === undefined || v === "") return "—";
  if (field.type === "money") return money(v);
  if (field.type === "date") return date(v);
  if (field.type === "datetime") return datetime(v);
  if (field.type === "bool") return v ? "Có" : "Không";
  if (["int", "real"].includes(field.type) && !field.ref) return number(v);
  return String(v);
}
/** words in a status → colour of its chip; add the words of your domain */
export function tone(v) {
  const s = String(v ?? "").toLowerCase();
  if (/từ chối|hủy|khóa|quá hạn|chấn thương|cách ly|^cao|nặng|thất|lỗi|hết|trễ/.test(s)) return "bad";
  if (/chờ|cần|sắp|đang xử lý|bảo trì|trung bình|vừa|nháp|^mới/.test(s)) return "warn";
  if (/đã|đủ|hoàn|đang hoạt động|sẵn sàng|^còn|thành công|nhẹ|^thấp/.test(s)) return "good";
  return "plain";
}
