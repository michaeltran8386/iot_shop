// Dual database adapter: Node 24 built-in SQLite (local/offline default) OR Neon PostgreSQL when DATABASE_URL is set.
// All query helpers are async and share an AsyncLocalStorage transaction context so callers work identically on both engines.
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { HttpError } from "./errors.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(process.env.DATA_DIR?.trim() || path.join(HERE, "..", "data"));
const DATABASE_URL = process.env.DATABASE_URL?.trim() || "";
export const isPostgres = Boolean(DATABASE_URL);

// Parse PostgreSQL BOOLEAN, BIGINT (int8), NUMERIC & JSON/JSONB to match SQLite row types cleanly
if (isPostgres) {
  pg.types.setTypeParser(16, (v) => (v === null ? null : v === "t" || v === true ? 1 : 0));
  pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
  pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
  pg.types.setTypeParser(114, (v) => v);
  pg.types.setTypeParser(3802, (v) => v);
}

/** @type {DatabaseSync | null} */
let sqliteDb = null;
/** @type {pg.Pool | null} */
let pgPool = null;
/** @type {Promise<void> | null} */
let initPromise = null;
const txStore = new AsyncLocalStorage();
let sqliteTxDepth = 0;
let sqliteTxQueue = Promise.resolve();

function openSqlite() {
  if (sqliteDb) return sqliteDb;
  const file = process.env.SQLITE_PATH?.trim() || path.join(DATA_DIR, "app.db");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  sqliteDb = new DatabaseSync(file);
  sqliteDb.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  sqliteDb.exec(fs.readFileSync(path.join(HERE, "schema.sql"), "utf8"));
  return sqliteDb;
}

export async function initDb() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    if (isPostgres) {
      const useSsl = !/localhost|127\.0\.0\.1/i.test(DATABASE_URL);
      pgPool = new pg.Pool({
        connectionString: DATABASE_URL,
        ssl: useSsl ? { rejectUnauthorized: true } : false,
      });
      const ddl = fs.readFileSync(path.join(HERE, "schema.postgres.sql"), "utf8");
      await pgPool.query(ddl);
    } else {
      openSqlite();
    }
  })();
  return initPromise;
}

/** Convert SQLite-style `?` placeholders and `substr(col, 1, 10)` calls for PostgreSQL */
function toPgSql(sql) {
  let idx = 0;
  const normalized = sql.replace(/substr\(\s*([a-zA-Z0-9_.]+)\s*,\s*1\s*,\s*10\s*\)/gi, "substr(CAST($1 AS TEXT), 1, 10)");
  return normalized.replace(/'[^']*'|(\?)/g, (match, q) => (q ? `$${++idx}` : match));
}

const PG_BOOL_COLS = new Set(["requires_external_power", "has_builtin_wifi", "is_common_school_issued"]);
const toBool = (v) => v === true || v === 1 || v === "1" || v === "true";

const bind = (a) =>
  a.map((v) =>
    v === undefined
      ? null
      : typeof v === "boolean"
        ? isPostgres
          ? v
          : Number(v)
        : v instanceof Date
          ? v.toISOString()
          : typeof v === "object" && v !== null
            ? JSON.stringify(v)
            : v,
  );

/** Map database constraint errors to explicit 4xx HTTP errors */
function mapDbError(e) {
  const m = String(e?.message ?? "");
  const code = e?.code;
  if (code === "23505" || /UNIQUE constraint/.test(m)) {
    throw new HttpError(409, `Đã có bản ghi trùng ${e?.constraint ?? m.split(".").pop()}`);
  }
  if (code === "23503" || /FOREIGN KEY constraint/.test(m)) {
    throw new HttpError(400, "Bản ghi liên quan không tồn tại hoặc đang được dùng ở nơi khác");
  }
  if (code === "23514" || code === "23502" || code === "22P02" || /(CHECK|NOT NULL) constraint/.test(m)) {
    throw new HttpError(400, `Dữ liệu không hợp lệ: ${m.replace(/^.*constraint failed: /, "").slice(0, 120)}`);
  }
  throw e;
}

async function guard(fn) {
  try {
    return await fn();
  } catch (e) {
    mapDbError(e);
  }
}

function normalizeRow(r) {
  if (!r || typeof r !== "object") return r;
  const out = {};
  for (const [k, v] of Object.entries(r)) {
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}

export async function all(sql, ...a) {
  await initDb();
  return guard(async () => {
    const params = bind(a);
    if (isPostgres) {
      const client = txStore.getStore() ?? pgPool;
      const res = await client.query(toPgSql(sql), params);
      return res.rows.map(normalizeRow);
    }
    return sqliteDb.prepare(sql).all(...params).map((r) => ({ ...r }));
  });
}

export async function get(sql, ...a) {
  const rows = await all(sql, ...a);
  return rows[0];
}

export async function run(sql, ...a) {
  await initDb();
  return guard(async () => {
    const params = bind(a);
    if (isPostgres) {
      const client = txStore.getStore() ?? pgPool;
      const res = await client.query(toPgSql(sql), params);
      return { changes: res.rowCount ?? 0, lastInsertRowid: res.rows?.[0]?.id ?? 0 };
    }
    return sqliteDb.prepare(sql).run(...params);
  });
}

export async function tx(fn) {
  await initDb();
  if (isPostgres) {
    const active = txStore.getStore();
    if (active) return fn();
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      const out = await txStore.run(client, fn);
      await client.query("COMMIT");
      return out;
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  // SQLite: reuse if already inside txStore, otherwise serialize outermost async transactions cleanly
  if (txStore.getStore()) return fn();
  let releaseLock = () => {};
  const wait = sqliteTxQueue;
  sqliteTxQueue = new Promise((res) => {
    releaseLock = res;
  });
  await wait;
  sqliteTxDepth++;
  try {
    if (sqliteTxDepth === 1) sqliteDb.exec("BEGIN IMMEDIATE");
    const out = await txStore.run({ sqlite: true }, fn);
    if (sqliteTxDepth === 1) sqliteDb.exec("COMMIT");
    return out;
  } catch (e) {
    if (sqliteTxDepth === 1) {
      try {
        sqliteDb.exec("ROLLBACK");
      } catch {
        // already rolled back
      }
    }
    throw e;
  } finally {
    sqliteTxDepth--;
    releaseLock();
  }
}

function normalizeWriteRow(row) {
  if (!isPostgres) return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = PG_BOOL_COLS.has(k) && v !== undefined && v !== null ? toBool(v) : v;
  }
  return out;
}

/** table and column names come from model.gen.js only, never from the request */
export async function insert(table, row) {
  const clean = normalizeWriteRow(row);
  const keys = Object.keys(clean);
  const cols = keys.join(", ");
  const vals = keys.map(() => "?").join(", ");
  const suffix = isPostgres ? " RETURNING id" : "";
  const r = await run(`INSERT INTO ${table} (${cols}) VALUES (${vals})${suffix}`, ...Object.values(clean));
  return Number(r.lastInsertRowid);
}

/** Enforces unique (project_id, version_number) at the application layer without altering applied migrations. */
export async function insertUniqueSnapshot(row) {
  const existing = await get(
    "SELECT id FROM project_version_snapshots WHERE project_id = ? AND version_number = ?",
    Number(row.project_id),
    Number(row.version_number),
  );
  if (existing) {
    throw new HttpError(409, `Phiên bản v${row.version_number} của đồ án #${row.project_id} đã tồn tại (không được ghi trùng).`);
  }
  return await insert("project_version_snapshots", row);
}

export async function update(table, id, row) {
  const clean = normalizeWriteRow(row);
  const keys = Object.keys(clean);
  if (keys.length) {
    await run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`, ...Object.values(clean), id);
  }
}

export async function close() {
  initPromise = null;
  if (pgPool) {
    const p = pgPool;
    pgPool = null;
    await p.end();
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}
