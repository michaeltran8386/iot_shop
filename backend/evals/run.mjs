// Golden questions for the assistant: npm --prefix backend run eval. Without AI_API_KEY it checks the offline answers; with a key, the real model.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eval-"));
process.env.DATA_DIR = tmp;
delete process.env.DATABASE_URL;
const { seedIfEmpty } = await import("../src/seed.js");
const { answer } = await import("../src/ai.js");
const { close, get, initDb } = await import("../src/db.js");
await initDb();
await seedIfEmpty();
const golden = JSON.parse(fs.readFileSync(new URL("./golden.json", import.meta.url), "utf8"));
const low = (s) => String(s).toLowerCase();
let bad = 0;
for (const g of golden) {
  const user = await get("SELECT * FROM users WHERE role = ? LIMIT 1", g.role);
  const why = [];
  if (JSON.stringify(g).includes("TODO(kit)")) why.push("write this question first");
  else if (!user) why.push(`no seed account for role "${g.role}"`);
  else {
    const a = await answer(g.ask, user);
    if (a.in_scope !== g.in_scope) why.push(`in_scope ${a.in_scope}, expected ${g.in_scope}`);
    for (const m of g.must ?? []) if (!low(a.answer).includes(low(m))) why.push(`"${m}" is not in the answer`);
    for (const m of g.never ?? []) if (low(a.answer).includes(low(m))) why.push(`"${m}" must never appear`);
    if (why.length) why.push(`answer: ${a.answer.slice(0, 160).replace(/\n/g, " ")}`);
  }
  if (why.length) {
    bad++;
    console.log(`✗ ${g.id} ${g.ask.slice(0, 70)} — ${why.join(" · ")}`);
  }
}
console.log(`${bad ? "✗" : "✓"} ${golden.length - bad}/${golden.length} golden questions · ${process.env.AI_API_KEY ? process.env.AI_MODEL : "offline answers"}`);
await close?.();
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
process.exit(bad ? 1 : 0);
