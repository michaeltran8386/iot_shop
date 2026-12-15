// GET /api/reports/S-01: the KPIs and charts of a dashboard, computed in SQL from reports.gen.js (written by kit.mjs from the
// blueprint labels + the data model). Every number respects the same "who may see which rows" rule as the lists (scope).
// A wrong number? Fix the label in docs/ux-blueprint.json and run kit.mjs reports — do not hand-edit reports.gen.js.
import fs from "node:fs";
import { Router } from "express";
import { scope } from "./crud.js";
import { all, get, isPostgres } from "./db.js";
import { HttpError, h } from "./errors.js";
import { MODEL } from "./model.gen.js";
import { RESOURCES } from "./rules.js";

const GEN = new URL("./reports.gen.js", import.meta.url);
const { REPORTS = {} } = fs.existsSync(GEN) ? await import(GEN.href) : {};
const has = (t, c) => MODEL[t]?.fields.some((f) => f.name === c);
const showOf = (t) => ["full_name", "name", "title", "code"].find((c) => has(t, c)) ?? "id";
const safe = (t, c) => {
  if (!has(t, c)) throw new HttpError(500, `reports.gen.js: ${t}.${c} is not in the data model — run kit.mjs reports again`);
  return c;
};
const GRAIN = { day: ["%Y-%m-%d", "-30 days"], week: ["%Y-W%W", "-84 days"], month: ["%Y-%m", "-12 months"], quarter: ["%Y-%m", "-24 months"], year: ["%Y", "-5 years"] };
const PG_GRAIN = { day: ["YYYY-MM-DD", "30 days"], week: ['IYYY-"W"IW', "84 days"], month: ["YYYY-MM", "12 months"], quarter: ["YYYY-MM", "24 months"], year: ["YYYY", "5 years"] };
const SINCE = { today: ["start of day"], week: ["start of day", "-6 days"], month: ["start of month"], year: ["start of year"] };
const typeOf = (t, c) => MODEL[t].fields.find((f) => f.name === c)?.type;
/** "now" in the same text format as the column: dates are YYYY-MM-DD, date-times are ISO instants (…Z) */
const now = (t, c, ...mods) => {
  if (isPostgres) {
    const mod = mods.join(" ");
    const interval = mod.match(/-(\d+\s+(?:hour|day|month|year)s?)/i)?.[1];
    const baseExpr = interval ? `(NOW() - INTERVAL '${interval}')` : /start of day/i.test(mod) ? "(date_trunc('day', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')" : /start of month/i.test(mod) ? "(date_trunc('month', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')" : /start of year/i.test(mod) ? "(date_trunc('year', NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')" : "NOW()";
    return typeOf(t, c) === "date" ? `to_char((${baseExpr} AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')` : baseExpr;
  }
  return typeOf(t, c) === "date" ? `date('now', 'localtime'${mods.map((m) => `, '${m}'`).join("")})` : `strftime('%Y-%m-%dT%H:%M:%fZ', 'now'${mods.length && !/hours|minutes/.test(mods[0]) ? ", 'localtime'" : ""}${mods.map((m) => `, '${m}'`).join("")}${mods.length && !/hours|minutes/.test(mods[0]) ? ", 'utc'" : ""})`;
};
const late = (t, f) => `t.${safe(t, f.column)} < ${now(t, f.column)}${f.unless ? ` AND t.${safe(t, f.unless)} IS NULL` : ""}`;

/** FROM + WHERE for one spec: owner scope, archived rows hidden, filters, period */
function base(spec, user) {
  const t = spec.table;
  const [w, scopeArgs] = scope(t, RESOURCES[t] ?? {}, user);
  /** @type {any[]} */
  const args = [...scopeArgs];
  const where = [w];
  const joins = [];
  if (has(t, "archived_at")) where.push("t.archived_at IS NULL");
  for (const f of spec.filter ?? []) {
    if (f.late) where.push(late(t, f));
    else {
      where.push(`t.${safe(t, f.column)} IN (${f.values.map(() => "?").join(",")})`);
      args.push(...f.values);
    }
  }
  const p = spec.period;
  if (p?.column) {
    const m = String(p.last).match(/^(\d+)([hd])$/);
    where.push(`t.${safe(t, p.column)} >= ${now(t, p.column, ...(m ? [`-${m[1]} ${m[2] === "h" ? "hours" : "days"}`] : SINCE[p.last] ?? ["-30 days"]))}`);
  }
  for (const d of [spec.by, spec.by2].filter((x) => x?.via)) {
    const a = `v_${d.via.column}`;
    if (!joins.some((j) => j.includes(` ${a} `))) joins.push(`LEFT JOIN ${d.via.table} ${a} ON ${a}.id = t.${safe(t, d.via.column)}`);
  }
  return { from: `FROM ${t} t ${joins.join(" ")}`, where: `WHERE ${where.join(" AND ")}`, args };
}
const col = (spec, d) => (d.via ? `v_${d.via.column}.${safe(d.via.table, d.column)}` : `t.${safe(spec.table, d.column)}`);
function value(spec, measure = spec.measures?.[0]) {
  if (spec.agg === "sum") return `COALESCE(SUM(t.${safe(spec.table, measure)}), 0)`;
  if (spec.agg === "avg") return `ROUND(AVG(t.${safe(spec.table, measure)}), 1)`;
  return "COUNT(*)";
}
/** label of a split: the period, the enum value, Có/Không, or the name of the row a key points at
 * @returns {[string, (b: any) => void]}
 */
function split(spec, d) {
  if (d.type === "time") {
    if (isPostgres) {
      const colExpr = typeOf(spec.table, d.column) === "date" ? `t.${safe(spec.table, d.column)}::timestamptz` : `t.${safe(spec.table, d.column)}`;
      return [`to_char((${colExpr} AT TIME ZONE 'Asia/Ho_Chi_Minh'), '${PG_GRAIN[d.grain][0]}')`, (b) => (b.where += ` AND t.${d.column} >= ${now(spec.table, d.column, `-${PG_GRAIN[d.grain][1]}`)}`)];
    }
    return [`strftime('${GRAIN[d.grain][0]}', t.${safe(spec.table, d.column)}${typeOf(spec.table, d.column) === "date" ? "" : ", 'localtime'"})`, (b) => (b.where += ` AND t.${d.column} >= ${now(spec.table, d.column, GRAIN[d.grain][1])}`)];
  }
  if (d.type === "ref") {
    const a = `r_${d.column}`;
    return [`COALESCE(CAST(${a}.${showOf(d.ref)} AS TEXT), '—')`, (b) => (b.from += ` LEFT JOIN ${d.ref} ${a} ON ${a}.id = ${col(spec, d)}`)];
  }
  if (d.type === "bool") return [`CASE WHEN ${col(spec, d)} = ${isPostgres ? "true" : "1"} THEN 'Có' ELSE 'Không' END`, () => {}];
  return [`COALESCE(CAST(${col(spec, d)} AS TEXT), '—')`, () => {}];
}
const quarter = (k) => `${k.slice(0, 4)}-Q${Math.ceil(Number(k.slice(5, 7)) / 3)}`;

export async function kpi(spec, user) {
  if (spec.todo) return { label: spec.label, value: null, todo: spec.todo };
  const b = base(spec, user);
  if (spec.agg === "percent") {
    const hitArgs = spec.hit.flatMap((f) => (f.late ? [] : f.values));
    const hit = spec.hit.map((f) => (f.late ? late(spec.table, f) : `t.${safe(spec.table, f.column)} IN (${f.values.map(() => "?").join(",")})`)).join(" AND ") || "1 = 1";
    const r = await get(`SELECT COUNT(*) AS n, SUM(CASE WHEN ${hit} THEN 1 ELSE 0 END) AS k ${b.from} ${b.where}`, ...hitArgs, ...b.args);
    return { label: spec.label, value: r.n ? Math.round((1000 * r.k) / r.n) / 10 : 0, unit: "%", of: r.n };
  }
  const r = await get(`SELECT ${value(spec)} AS v ${b.from} ${b.where}`, ...b.args);
  return { label: spec.label, value: r.v ?? 0, unit: spec.unit ?? "", ...(spec.target ? { target: spec.target } : {}) };
}

/** time buckets the way people say them: Tuần 49, 12/2026, 14/12, Q4/2026 */
const when = (k) =>
  String(k)
    .replace(/^(\d{4})-W(\d+)$/, (_, y, w) => `Tuần ${Number(w)}`)
    .replace(/^(\d{4})-Q(\d)$/, "Q$2/$1")
    .replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2")
    .replace(/^(\d{4})-(\d{2})$/, "$2/$1");
export async function chart(spec, user) {
  const c = await rawChart(spec, user);
  return spec.by?.type === "time" && "points" in c && Array.isArray(c.points) ? { ...c, points: c.points.map((p) => ({ ...p, label: when(p.label) })) } : c;
}
async function rawChart(spec, user) {
  const out = { label: spec.label, kind: spec.kind, why: spec.why };
  if (spec.todo) return { ...out, todo: spec.todo, points: [] };
  const b = base(spec, user);
  const measures = spec.measures?.length ? spec.measures : [null];
  if (spec.kind === "progress") return { ...out, value: (await get(`SELECT ${value(spec)} AS v ${b.from} ${b.where}`, ...b.args)).v ?? 0, target: spec.target };
  if (spec.kind === "histogram") {
    const xs = (await all(`SELECT t.${safe(spec.table, spec.measures[0])} AS x ${b.from} ${b.where} AND t.${spec.measures[0]} IS NOT NULL`, ...b.args)).map((r) => Number(r.x));
    if (!xs.length) return { ...out, points: [] };
    const lo = Math.min(...xs);
    const step = (Math.max(...xs) - lo) / 8 || 1;
    const bins = Array.from({ length: 8 }, (_, i) => ({ label: `${+(lo + i * step).toFixed(1)}`, value: 0 }));
    for (const x of xs) bins[Math.min(7, Math.floor((x - lo) / step))].value++;
    return { ...out, points: bins };
  }
  if (spec.kind === "heatmap") {
    const c = `t.${safe(spec.table, spec.by.column)}`;
    const rows = isPostgres
      ? await all(`SELECT EXTRACT(DOW FROM (${c} AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS d, EXTRACT(HOUR FROM (${c} AT TIME ZONE 'Asia/Ho_Chi_Minh'))::int AS hr, COUNT(*) AS v ${b.from} ${b.where} AND ${c} >= NOW() - INTERVAL '90 days' GROUP BY d, hr`, ...b.args)
      : await all(`SELECT CAST(strftime('%w', ${c}, 'localtime') AS INTEGER) AS d, CAST(strftime('%H', ${c}, 'localtime') AS INTEGER) AS hr, COUNT(*) AS v ${b.from} ${b.where} AND ${c} >= date('now', '-90 days') GROUP BY d, hr`, ...b.args);
    const cells = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const r of rows) cells[(r.d + 6) % 7][r.hr] = r.v;
    return { ...out, cells };
  }
  if (!spec.by) return { ...out, points: [] };
  const [k1, j1] = split(spec, spec.by);
  j1(b);
  if (spec.by2) {
    const [k2, j2] = split(spec, spec.by2);
    j2(b);
    const rows = await all(`SELECT ${k1} AS a, ${k2} AS s, ${value(spec)} AS v ${b.from} ${b.where} GROUP BY a, s ORDER BY a`, ...b.args);
    const series = spec.by2.values ?? [...new Set(rows.map((r) => r.s))].slice(0, 6);
    const keys = [...new Set(rows.map((r) => (spec.by.grain === "quarter" ? quarter(r.a) : r.a)))];
    return { ...out, series, points: keys.map((k) => ({ label: k, values: series.map((s) => rows.filter((r) => (spec.by.grain === "quarter" ? quarter(r.a) : r.a) === k && r.s === s).reduce((a, r) => a + r.v, 0)) })) };
  }
  if (measures.length > 1) {
    const rows = await all(`SELECT ${k1} AS a, ${measures.map((m, i) => `${value(spec, m)} AS v${i}`).join(", ")} ${b.from} ${b.where} GROUP BY a ORDER BY a`, ...b.args);
    return { ...out, series: measures.map((m) => MODEL[spec.table].fields.find((f) => f.name === m)?.label ?? m), points: rows.map((r) => ({ label: r.a, values: measures.map((_, i) => r[`v${i}`] ?? 0) })) };
  }
  const order = spec.by.type === "time" ? "a" : "v DESC";
  let rows = await all(`SELECT ${k1} AS a, ${value(spec)} AS v ${b.from} ${b.where} GROUP BY a ORDER BY ${order}${spec.top ? ` LIMIT ${Number(spec.top)}` : ""}`, ...b.args);
  if (spec.by.grain === "quarter") rows = Object.entries(rows.reduce((m, r) => ({ ...m, [quarter(r.a)]: (m[quarter(r.a)] ?? 0) + r.v }), {})).map(([a, v]) => ({ a, v }));
  if (spec.by.values) {
    // every allowed value shows, in the order of the model, even when it has no rows yet
    const got = new Map(rows.map((r) => [r.a, r.v]));
    let pts = spec.by.values.map((v) => ({ label: v, value: got.get(v) ?? 0 }));
    if (spec.kind === "funnel") pts = pts.map((p, i) => ({ ...p, value: pts.slice(i).reduce((a, x) => a + x.value, 0) }));
    return { ...out, points: pts };
  }
  let pts = rows.map((r) => ({ label: String(r.a), value: r.v ?? 0 }));
  if (spec.kind === "area") pts = pts.reduce((a, p) => [...a, { ...p, value: (a.at(-1)?.value ?? 0) + p.value }], []);
  return { ...out, points: pts };
}

export const reports = Router();
reports.get("/reports/:id", h(async (req, res) => {
  const r = REPORTS[req.params.id.toUpperCase()];
  if (!r) throw new HttpError(404, `Không có báo cáo ${req.params.id} — chạy kit.mjs reports sau khi sửa blueprint`);
  if (!r.roles.includes(req.user.role)) throw new HttpError(403, "Báo cáo này không dành cho vai trò của bạn");
  res.json({ kpis: await Promise.all(r.kpis.map((s) => kpi(s, req.user))), charts: await Promise.all(r.charts.map((s) => chart(s, req.user))), at: new Date().toISOString() });
}));
