// Who did what, when, before → after. Append-only: no route updates or deletes audit_logs.
import { all, insert } from "./db.js";
import { MODEL } from "./model.gen.js";

const HIDE = /password|token|secret/i;
const safe = (row) => (row ? JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => !HIDE.test(k)))) : null);
/** last change per table, read by GET /api/changes so open screens refresh themselves */
const changed = new Map();

export async function audit(user, action, table, recordId, before, after, result = "Thành công") {
  if (result === "Thành công") changed.set(table, Date.now());
  if (!MODEL.audit_logs) return;
  await insert("audit_logs", { user_id: user?.id ?? null, action, table_name: table, record_id: recordId ?? null, before_json: safe(before), after_json: safe(after), result });
}
export const changesSince = (t) => [...changed].filter(([, at]) => at > t).map(([table]) => table);

/** in-app notification for one user or for every active user of a role */
export async function notify(to, title, body = "", link = "") {
  if (!MODEL.notifications) return;
  const ids = typeof to === "number" ? [to] : (await all("SELECT id FROM users WHERE role = ? AND status = 'Đang hoạt động'", to)).map((u) => u.id);
  for (const user_id of ids) await insert("notifications", { user_id, title: title.slice(0, 160), body, link });
  changed.set("notifications", Date.now());
}
