// Generic resource routes: every table in rules.js gets list · open · create · update · archive · export with the same strict behaviour.
// You describe the business rule in rules.js; this file enforces it. Special cases: the before/after hooks or an own route in routes.js.
import { Router } from "express";
import { audit, notify } from "./audit.js";
import { requireRole } from "./auth.js";
import { all, get, insert, tx, update } from "./db.js";
import { HttpError, h } from "./errors.js";
import { MODEL } from "./model.gen.js";
import { RESOURCES } from "./rules.js";
import { clean } from "./validate.js";

const route = (t) => `/${t.replace(/_/g, "-")}`;
const has = (t, c) => MODEL[t].fields.some((f) => f.name === c);
const can = (cfg, action, user) => (cfg[action] ?? []).some((r) => r === "*" || r === user.role);
const day = (v) => String(v).slice(0, 10);
const todayVN = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

/** rows this user may see: [sql condition, args] — owners only see what is theirs, directly or through a parent row */
export function scope(table, cfg, user) {
  const o = cfg.owner;
  if (!o?.roles.includes(user.role)) return ["1 = 1", []];
  if (o.via) {
    const p = RESOURCES[o.parent]?.owner;
    return [`t.${o.via} IN (SELECT id FROM ${o.parent} WHERE ${p?.column ?? o.column} = ?)`, [user.id]];
  }
  return [`t.${o.column} = ?`, [user.id]];
}
export async function readOne(table, id, user) {
  const cfg = RESOURCES[table];
  const row = await get(`SELECT * FROM ${table} WHERE id = ?`, Number(id));
  if (!row) throw new HttpError(404, `Không tìm thấy ${MODEL[table].label.toLowerCase()} ${id}`);
  const [w, a] = scope(table, cfg, user);
  if (!(await get(`SELECT t.id FROM ${table} t WHERE t.id = ? AND ${w}`, row.id, ...a))) {
    await audit(user, "xem", table, row.id, null, null, "Bị từ chối");
    throw new HttpError(403, `Bạn không có quyền xem ${MODEL[table].label.toLowerCase()} này`);
  }
  return (await withNames(table, [row]))[0];
}
/** adds <column>_label for every foreign key, so screens show names and never bare ids */
async function withNames(table, rows) {
  for (const f of MODEL[table].fields.filter((x) => x.ref)) {
    const ids = [...new Set(rows.map((r) => r[f.name]).filter(Boolean))];
    if (!ids.length) continue;
    const show = ["full_name", "name", "title", "code"].find((c) => has(f.ref, c)) ?? "id";
    const map = new Map((await all(`SELECT id, ${show} AS label FROM ${f.ref} WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids)).map((x) => [x.id, x.label]));
    for (const r of rows) r[`${f.name}_label`] = map.get(r[f.name]) ?? null;
  }
  if (table === "users") for (const r of rows) delete r.password_hash;
  return rows;
}
export async function list(table, q, user, { max = 200 } = {}) {
  const cfg = RESOURCES[table];
  const [w, scopeArgs] = scope(table, cfg, user);
  /** @type {any[]} */
  const args = [...scopeArgs];
  const where = [w];
  const hide = cfg.archive && has(table, "archived_at") && q.archived !== "1";
  if (hide) where.push("t.archived_at IS NULL");
  for (const f of MODEL[table].fields) {
    if (q[f.name] !== undefined && q[f.name] !== "" && f.name !== "password_hash") {
      where.push(`t.${f.name} = ?`);
      args.push(q[f.name]);
    }
    for (const [suffix, op] of [["_from", ">="], ["_to", "<="]]) {
      if (q[f.name + suffix]) {
        where.push(`substr(t.${f.name}, 1, 10) ${op} ?`);
        args.push(day(q[f.name + suffix]));
      }
    }
  }
  const text = (cfg.search ?? MODEL[table].fields.filter((f) => ["text", "email"].includes(f.type) && !f.enum && f.name !== "password_hash").map((f) => f.name)).slice(0, 6);
  if (q.q && text.length) {
    where.push(`(${text.map((c) => `t.${c} LIKE ? ESCAPE '\\'`).join(" OR ")})`);
    args.push(...text.map(() => `%${String(q.q).normalize("NFC").trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`));
  }
  const [by, dir] = String(q.sort ?? cfg.sort ?? "-id").startsWith("-") ? [String(q.sort ?? cfg.sort ?? "-id").slice(1), "DESC"] : [String(q.sort ?? cfg.sort), "ASC"];
  const order = has(table, by) ? `t.${by} ${dir}, t.id DESC` : "t.id DESC";
  const size = Math.min(Math.max(Number(q.size) || 20, 1), max);
  const page = Math.max(Number(q.page) || 1, 1);
  const total = (await get(`SELECT count(*) AS n FROM ${table} t WHERE ${where.join(" AND ")}`, ...args)).n;
  const items = await all(`SELECT t.* FROM ${table} t WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size);
  return { items: await withNames(table, items), total, page, size };
}

// ---------------------------------------------------------------- business rules from rules.js
async function checkRules(table, cfg, row, { before, user, body }) {
  const now = { ...before, ...row };
  for (const c of cfg.notPast ?? []) if (row[c] && row[c] !== before?.[c] && day(row[c]) < todayVN()) throw new HttpError(400, `${label(table, c)}: ngày đã qua`, { [c]: "Ngày đã qua" });
  for (const [a, b] of cfg.ordered ?? []) if (now[a] && now[b] && now[a] >= now[b]) throw new HttpError(400, `${label(table, b)} phải sau ${label(table, a).toLowerCase()}`, { [b]: `Phải sau ${label(table, a).toLowerCase()}` });
  for (const d of cfg.deadline ?? []) {
    const p = await get(`SELECT * FROM ${d.parent} WHERE id = ?`, now[d.column]);
    if (p?.[d.field] && day(p[d.field]) < todayVN()) throw new HttpError(409, d.message ?? `Đã quá hạn ${day(p[d.field])}`);
  }
  for (const b of cfg.blockedWhen ?? []) {
    const p = b.parent ? await get(`SELECT * FROM ${b.parent} WHERE id = ?`, now[b.column]) : before;
    if (p && [b.is].flat().includes(p[b.field])) throw new HttpError(409, b.message);
  }
  const o = cfg.noOverlap;
  if (o && !(o.ignoreStatus ?? []).includes(now.status) && (!before || [o.start, o.end, ...o.same.flat()].some((c) => c in row && row[c] !== before[c])))
    for (const same of o.same) {
      if (same.some((c) => now[c] === null || now[c] === undefined)) continue;
      const skip = (o.ignoreStatus ?? []).length ? `AND status NOT IN (${o.ignoreStatus.map(() => "?").join(",")})` : "";
      // touching slots (08:00–09:00 and 09:00–10:00) are not a clash
      const hit = await get(`SELECT * FROM ${table} WHERE ${same.map((c) => `${c} = ?`).join(" AND ")} AND ${o.start} < ? AND ${o.end} > ? AND id <> ? ${skip}`, ...same.map((c) => now[c]), now[o.end], now[o.start], before?.id ?? 0, ...(o.ignoreStatus ?? []));
      if (hit) throw new HttpError(409, `Trùng lịch: ${same.map((c) => label(table, c).toLowerCase()).join(", ")} đã có lịch từ ${hit[o.start]} đến ${hit[o.end]}`);
    }
  const s = cfg.status;
  if (s && before && row[s.column] !== undefined && row[s.column] !== before[s.column]) {
    if (!(s.flow[before[s.column]] ?? []).includes(row[s.column])) throw new HttpError(409, `Không thể chuyển từ "${before[s.column]}" sang "${row[s.column]}"`);
    const only = s.only?.[row[s.column]];
    if (only && !only.includes(user.role)) throw new HttpError(403, `Chỉ ${only.join(", ")} được chuyển sang "${row[s.column]}"`);
    if ((s.reason ?? []).includes(row[s.column]) && !String(body?.reason ?? "").trim()) throw new HttpError(400, `Cần ghi lý do khi chuyển sang "${row[s.column]}"`, { reason: "Bắt buộc" });
    if (s.notSelf && before[s.notSelf] === user.id) throw new HttpError(403, "Không được tự duyệt phiếu của chính mình");
    if (s.by) row[s.by] = user.id;
    if (s.at) row[s.at] = new Date().toISOString();
  }
  if (cfg.frozen && before && cfg.frozen.includes(before[s?.column ?? "status"]) && !(s && row[s.column] !== before[s.column])) throw new HttpError(409, `Bản ghi "${before[s?.column ?? "status"]}" không sửa được nữa`);
}
const label = (table, c) => MODEL[table].fields.find((f) => f.name === c)?.label ?? c;
const fixedFor = (cfg, user) => Object.fromEntries(Object.entries(cfg.set ?? {}).map(([k, v]) => [k, v === "me" ? user.id : v === "now" ? new Date().toISOString() : v]));
const history = async (table, cfg, id, from, to, reason, user) => cfg.status?.history && (await insert(cfg.status.history, { [cfg.status.historyKey]: id, from_status: from, to_status: to, reason: reason ?? null, changed_by: user.id, changed_at: new Date().toISOString() }));

/** used by the routes and by your own code (hooks, jobs, AI tools): the same checks every time */
export async function create(table, body, user) {
  const cfg = RESOURCES[table];
  if (!can(cfg, "create", user)) throw new HttpError(403, `Vai trò ${user.role} không được thêm ${MODEL[table].label.toLowerCase()}`);
  const first = cfg.status && { [cfg.status.column]: cfg.status.start ?? Object.keys(cfg.status.flow)[0] };
  const row = await clean(table, body, { fixed: { ...fixedFor(cfg, user), ...first } });
  // an owner may only attach records to what is theirs
  for (const f of MODEL[table].fields) if (f.ref && row[f.name] && RESOURCES[f.ref]?.owner?.roles.includes(user.role)) await readOne(f.ref, row[f.name], user);
  return tx(async () => {
    await checkRules(table, cfg, row, { before: null, user, body });
    await cfg.before?.({ action: "create", row, body, user, get, all });
    const id = await insert(table, row);
    await history(table, cfg, id, null, row[cfg.status?.column], "Tạo mới", user);
    const item = await get(`SELECT * FROM ${table} WHERE id = ?`, id);
    await audit(user, "thêm", table, id, null, item);
    await cfg.after?.({ action: "create", item, user, notify, insert, update, get, all });
    return (await withNames(table, [await get(`SELECT * FROM ${table} WHERE id = ?`, id)]))[0];
  });
}
export async function change(table, id, body, user) {
  const cfg = RESOURCES[table];
  if (!can(cfg, "update", user)) throw new HttpError(403, `Vai trò ${user.role} không được sửa ${MODEL[table].label.toLowerCase()}`);
  await readOne(table, id, user);
  return tx(async () => {
    const before = await get(`SELECT * FROM ${table} WHERE id = ?`, Number(id));
    const row = await clean(table, body, { partial: true });
    for (const k of Object.keys(cfg.set ?? {})) delete row[k]; // "created by" never changes
    const only = cfg.updateOnly?.[user.role];
    if (only) for (const k of Object.keys(row)) if (!only.includes(k)) throw new HttpError(403, `Vai trò ${user.role} không được sửa ${label(table, k).toLowerCase()}`);
    await checkRules(table, cfg, row, { before, user, body });
    await cfg.before?.({ action: "update", row, before, body, user, get, all });
    if (has(table, "updated_at")) row.updated_at = new Date().toISOString();
    await update(table, before.id, row);
    const st = cfg.status?.column;
    if (st && row[st] !== undefined && row[st] !== before[st]) await history(table, cfg, before.id, before[st], row[st], body?.reason, user);
    const item = await get(`SELECT * FROM ${table} WHERE id = ?`, before.id);
    await audit(user, "sửa", table, before.id, before, item);
    await cfg.after?.({ action: "update", item, before, user, notify, insert, update, get, all });
    return (await withNames(table, [item]))[0];
  });
}

const csv = (v) => {
  const s = String(v ?? "");
  // a cell starting with = + - @ would run as a formula in Excel
  return `"${(/^[=+\-@\t]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
export const crud = Router();
for (const [table, cfg] of Object.entries(RESOURCES)) {
  if (!MODEL[table]) throw new Error(`rules.js: "${table}" is not a table in docs/data-model.txt`);
  const p = route(table);
  const read = requireRole(...(cfg.read ?? []));
  crud.get(p, read, h(async (req, res) => res.json(await list(table, req.query, req.user))));
  crud.get(`${p}/export.csv`, read, h(async (req, res) => {
    const cols = MODEL[table].fields.filter((f) => f.name !== "password_hash");
    const { items } = await list(table, { ...req.query, page: 1, size: 5000 }, req.user, { max: 5000 });
    await audit(req.user, "xuất tệp", table);
    res.type("text/csv").attachment(`${table}.csv`).send(`\uFEFF${[cols.map((f) => csv(f.label)), ...items.map((r) => cols.map((f) => csv(r[`${f.name}_label`] ?? r[f.name])))].map((l) => l.join(",")).join("\r\n")}`);
  }));
  crud.get(`${p}/:id`, read, h(async (req, res) => res.json({ item: await readOne(table, req.params.id, req.user) })));
  crud.post(p, h(async (req, res) => res.status(201).json({ item: await create(table, req.body, req.user) })));
  crud.patch(`${p}/:id`, h(async (req, res) => res.json({ item: await change(table, req.params.id, req.body, req.user) })));
  crud.delete(`${p}/:id`, requireRole(...(cfg.archive ?? [])), h(async (req, res) => {
    const before = await readOne(table, req.params.id, req.user);
    if (!has(table, "archived_at")) throw new HttpError(409, `${MODEL[table].label} có lịch sử nên không xóa; hãy đổi trạng thái`);
    await update(table, before.id, { archived_at: new Date().toISOString() });
    await audit(req.user, "lưu trữ", table, before.id, before);
    res.json({ ok: true });
  }));
}
/** id + name of every row a form may point to (no other columns leave the server) */
crud.get("/lookup/:table", h(async (req, res) => {
  const t = req.params.table.replace(/-/g, "_");
  if (!Object.hasOwn(MODEL, t) || ["sessions", "audit_logs", "ai_traces"].includes(t)) throw new HttpError(404, "Không có danh mục này");
  const cfg = RESOURCES[t] ?? {};
  const [w, a] = scope(t, cfg, req.user);
  const show = ["full_name", "name", "title", "code"].find((c) => has(t, c)) ?? "id";
  res.json({ items: await all(`SELECT t.id, t.${show} AS label${t === "users" ? ", t.role" : ""} FROM ${t} t WHERE ${w}${has(t, "archived_at") ? " AND t.archived_at IS NULL" : ""}${req.query.of && t === "users" ? " AND t.role = ?" : ""} ORDER BY label LIMIT 500`, ...a, ...(req.query.of && t === "users" ? [req.query.of] : [])) });
}));
