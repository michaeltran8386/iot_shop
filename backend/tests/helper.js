// A real server on a free port with its own empty database; as("<role>") logs the demo account of that role in.
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after } from "node:test";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-"));
process.env.DATA_DIR = dir;
delete process.env.SQLITE_PATH;
delete process.env.DATABASE_URL; // isolated automated tests run against temp SQLite unless explicitly testing Neon
delete process.env.AI_API_KEY; // tests never call a real model
const { app } = await import("../src/app.js");
const { close, initDb } = await import("../src/db.js");
const { ACCOUNTS_MODE } = await import("../src/config.js");
const { DEMO_PASSWORD, demoEmail, seedIfEmpty } = await import("../src/seed.js");
const { MODEL } = await import("../src/model.gen.js");
const { RESOURCES } = await import("../src/rules.js");
let base = "";
export async function server() {
  if (base) return base;
  await initDb();
  await seedIfEmpty();
  const s = app.listen(0);
  await new Promise((r) => s.once("listening", r));
  base = `http://127.0.0.1:${s.address().port}/api`;
  after(async () => {
    s.closeAllConnections();
    s.close();
    await close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return base;
}
export async function call(method, url, body, token) {
  await server();
  const r = await fetch(base + url, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
}
let codes = 0;
/** a student code nobody has used in this test run (BR-17) */
export const mssv = () => `SE9${String(++codes).padStart(5, "0")}`;
const tokens = {};
/** token of the demo account of a role (or of an email) */
export async function as(role) {
  if (ACCOUNTS_MODE === "none") return undefined;
  if (!tokens[role]) {
    const r = await call("POST", "/auth/login", { email: role.includes("@") ? role : demoEmail(role), password: DEMO_PASSWORD });
    if (!r.body?.token) throw new Error(`login ${role}: ${r.status} ${r.body?.error}`);
    tokens[role] = r.body.token;
  }
  return tokens[role];
}
const day = (n) => new Date(Date.now() + n * 864e5).toISOString();
/** a body every input check accepts: change one value to test one rule */
export function validBody(table, over = {}) {
  const row = {};
  const set = RESOURCES[table]?.set ?? {};
  for (const f of MODEL[table].fields) {
    if (f.server || f.name in set || (!f.required && !f.ref)) continue;
    if (f.ref) row[f.name] = 1;
    else if (f.enum) row[f.name] = f.enum[0];
    else if (["int", "real", "money"].includes(f.type)) row[f.name] = f.min ?? Math.min(1, f.max ?? 1);
    else if (f.type === "bool") row[f.name] = 1;
    else if (f.type === "date") row[f.name] = day(f.format === "past" ? -30 : 400).slice(0, 10);
    else if (f.type === "datetime") row[f.name] = /end|_to$/.test(f.name) ? day(400.04) : day(f.format === "past" ? -30 : 400);
    else if (f.type === "time") row[f.name] = "08:00";
    else if (f.type === "email") row[f.name] = `t-${randomUUID().slice(0, 8)}@example.com`;
    else if (f.type === "phone") row[f.name] = "0901234567";
    else if (f.type === "url") row[f.name] = "https://example.com";
    else if (f.type === "file") row[f.name] = "/uploads/a.png";
    else if (f.type === "json") row[f.name] = "{}";
    else row[f.name] = (f.unique ? `T${randomUUID().replace(/-/g, "").slice(0, Math.min((f.maxLength ?? 12) - 1, 11))}` : "Nội dung thử").padEnd(f.minLength ?? 0, ".").slice(0, f.maxLength ?? 200);
  }
  return { ...row, ...over };
}
