// Demo data. seedIfEmpty() runs when the server starts on an empty database; `npm run seed` starts over.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { hashPassword } from "./auth.js";
import { ROLES } from "./config.js";
import { applyComponentOverride } from "./component-overrides.js";
import { DATA_DIR, close, get, initDb, insert, insertUniqueSnapshot, isPostgres, run, tx } from "./db.js";
import { MODEL } from "./model.gen.js";
import { ROWS } from "./seed-data.js";
import { UPLOAD_DIR } from "./uploads.js";

export const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "Demo@2026";
const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const demoEmail = (role) => `${slug(role)}@demo.local`;
const dayAt = (n) => new Date(Date.now() + n * 864e5).toISOString();

/** a plain picture for columns that need a file, so galleries are not empty; put real photos in seed-data.js */
function demoPicture(i) {
  const [w, h] = [480, 320];
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const hill = h * 0.62 + Math.sin(x / (60 + i * 9) + i) * 26;
      const c = y > hill ? [70 + i * 8, 92, 66] : [214 - (y / h) * 60, 205 - (y / h) * 40, 186];
      raw.set(c.map((v) => v & 255), o);
    }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const name = `demo-${i + 1}.png`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
  return `/uploads/${name}`;
}

/** rows for a table you did not write in seed-data.js: correct types, limits and parents — plain, so write the visible tables yourself */
async function auto(table, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const row = {};
    for (const f of MODEL[table].fields) {
      if (f.server || (!f.required && i % 3 === 2)) continue;
      if (f.ref) {
        const c = (await get(`SELECT count(*) AS n FROM ${f.ref}`)).n;
        if (c) row[f.name] = f.unique ? i + 1 : (i % c) + 1;
      } else if (f.enum) row[f.name] = f.enum[i % f.enum.length];
      else if (["int", "real", "money"].includes(f.type)) {
        // believable sizes even when the model only says "0..100 tỷ": money 20 000 – 2 000 000 đ, counts up to 1 000
        const money = f.type === "money" || /price|cost|amount|fee|total|salary|budget|prize/.test(f.name);
        const lo = Math.max(f.min ?? 0, money ? 20000 : 0);
        const span = (f.max ?? lo + 100) - lo;
        const hi = Math.min(f.max ?? Infinity, lo + Math.max(10, Math.min(span * 0.8, money ? 2000000 : 1000)));
        const v = lo + ((hi - lo) * ((i * 37) % 100)) / 100;
        row[f.name] = f.type === "real" ? Math.round(v * 10) / 10 : money ? Math.round(v / 10000) * 10000 || lo : Math.round(v);
      } else if (f.type === "bool") row[f.name] = i % 2;
      else if (f.type === "date") row[f.name] = dayAt(f.format === "future" ? i + 1 : f.format === "past" ? -30 * (i + 1) : i - 2).slice(0, 10);
      else if (f.type === "datetime") row[f.name] = dayAt(/end/.test(f.name) ? i - 1.95 : i - 2);
      else if (f.type === "time") row[f.name] = `${String(6 + (i % 12)).padStart(2, "0")}:00`;
      else if (f.type === "json") row[f.name] = "{}";
      else if (f.type === "file") {
        if (f.required || /photo|image|anh/.test(f.name)) row[f.name] = demoPicture(i);
      } else if (f.type === "url") row[f.name] = `https://example.com/${i + 1}`;
      else if (f.type === "email") row[f.name] = `lien-he-${i + 1}@example.com`;
      else if (f.type === "phone") row[f.name] = `09012345${String(10 + i)}`;
      else if (/^(name|title|full_name)$/.test(f.name)) row[f.name] = `${MODEL[table].label ?? f.label} ${i + 1}`; // "Sân 1", not "NAM-001"
      else row[f.name] = f.unique ? `${f.name.slice(0, 3).toUpperCase()}-${String(i + 1).padStart(3, "0")}` : `${f.label} ${["buổi sáng", "đợt một", "bổ sung", "định kỳ", "theo yêu cầu"][i % 5]}`;
    }
    out.push(row);
  }
  return out;
}
async function isEmpty() {
  for (const t of Object.keys(MODEL)) {
    const r = await get(`SELECT count(*) AS n FROM ${t}`);
    if (Number(r?.n ?? 0) > 0) return false;
  }
  return true;
}
export async function seedIfEmpty() {
  await initDb();
  if (!(await isEmpty())) return false;
  await tx(async () => {
    const password_hash = hashPassword(DEMO_PASSWORD);
    const own = ROWS.users ?? [];
    const users = !MODEL.users ? [] : [...ROLES.filter((r) => !own.some((u) => u.role === r)).map((role) => ({ full_name: `Tài khoản ${role}`, email: demoEmail(role), role })), ...own];
    const active = MODEL.users?.fields.find((f) => f.name === "status")?.enum?.[0]; // only when the model has a status
    for (const u of users) await insert("users", { ...(active ? { status: active } : {}), password_hash, ...u });
    for (const s of ROWS.student_identities ?? []) await insert("student_identities", s);
    const skip = new Set(["users", "sessions", "audit_logs", "ai_traces"]);
    const left = Object.keys(MODEL).filter((t) => !skip.has(t));
    const done = new Set(["users"]);
    // parents before children
    while (left.length) {
      const i = Math.max(0, left.findIndex((t) => MODEL[t].fields.every((f) => !f.ref || f.ref === t || done.has(f.ref) || skip.has(f.ref))));
      const [t] = left.splice(i, 1);
      for (const row of ROWS[t] ?? (await auto(t, 5))) {
        if (t === "project_version_snapshots") await insertUniqueSnapshot(row);
        else if (t === "iot_components") await insert(t, applyComponentOverride(row));
        else await insert(t, row);
      }
      done.add(t);
    }
  });
  return true;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await initDb();
  if (process.argv.includes("--reset") && !(await isEmpty())) {
    if (isPostgres) {
      await run(`TRUNCATE ${Object.keys(MODEL).join(", ")} RESTART IDENTITY CASCADE`);
      await close();
      console.log("Đã xóa dữ liệu cũ trên PostgreSQL. Chạy lại lệnh này để nạp dữ liệu mẫu.");
    } else {
      await close();
      for (const f of ["app.db", "app.db-wal", "app.db-shm"]) fs.rmSync(path.join(DATA_DIR, f), { force: true });
      console.log("Đã xóa dữ liệu cũ. Chạy lại lệnh này để nạp dữ liệu mẫu.");
    }
  } else {
    await seedIfEmpty();
    await close();
    console.log(`Tài khoản thử (mật khẩu ${DEMO_PASSWORD}):\n${ROLES.map((r) => `  ${r}: ${demoEmail(r)}`).join("\n")}`);
  }
}
