// One SQLite file, opened with Node's built-in driver (no native package to install). Moving to PostgreSQL later: data-model.mjs code
// --dialect postgres gives the schema; these functions become async, so their callers in crud.js, auth.js and routes.js get `await`.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { HttpError } from "./errors.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(HERE, "..", "data"));
const FILE = process.env.SQLITE_PATH ?? path.join(DATA_DIR, "app.db");
if (FILE !== ":memory:") fs.mkdirSync(path.dirname(FILE), { recursive: true });

const db = new DatabaseSync(FILE);
db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
db.exec(fs.readFileSync(path.join(HERE, "schema.sql"), "utf8"));

const bind = (a) => a.map((v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v instanceof Date ? v.toISOString() : typeof v === "object" && v !== null ? JSON.stringify(v) : v));
/** a constraint the code forgot to check still ends as a clear 4xx, never as a crash */
function guard(fn) {
  try {
    return fn();
  } catch (e) {
    const m = String(e.message);
    if (/UNIQUE constraint/.test(m)) throw new HttpError(409, `Đã có bản ghi trùng ${m.split(".").pop()}`);
    if (/FOREIGN KEY constraint/.test(m)) throw new HttpError(400, "Bản ghi liên quan không tồn tại hoặc đang được dùng ở nơi khác");
    if (/(CHECK|NOT NULL) constraint/.test(m)) throw new HttpError(400, `Dữ liệu không hợp lệ: ${m.replace(/^.*constraint failed: /, "").slice(0, 120)}`);
    throw e;
  }
}
export const all = (sql, ...a) => guard(() => db.prepare(sql).all(...bind(a)).map((r) => ({ ...r })));
export const get = (sql, ...a) => all(sql, ...a)[0];
export const run = (sql, ...a) => guard(() => db.prepare(sql).run(...bind(a)));
export function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
/** table and column names come from model.gen.js only, never from the request */
export function insert(table, row) {
  const keys = Object.keys(row);
  const r = run(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, ...Object.values(row));
  return Number(r.lastInsertRowid);
}
export function update(table, id, row) {
  const keys = Object.keys(row);
  if (keys.length) run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, ...Object.values(row), id);
}
export const close = () => db.close();
