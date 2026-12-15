// Runs over EVERY table in rules.js: a rule you add there is tested here without writing a new test.
// Tests of your own rules go in tests/<story>.test.js with a comment `// @spec REQ-xx`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { as, call, server, validBody } from "./helper.js";
import { ACCOUNTS_MODE, ROLES } from "../src/config.js";
import { MODEL } from "../src/model.gen.js";
import { RESOURCES } from "../src/rules.js";

const path = (t) => `/${t.replace(/_/g, "-")}`;
const allowed = (roles = []) => ROLES.find((r) => roles.includes("*") || roles.includes(r));
const denied = (roles = []) => ROLES.find((r) => !roles.includes("*") && !roles.includes(r));
await server();

for (const [table, cfg] of Object.entries(RESOURCES)) {
  const fields = MODEL[table].fields;
  if (ACCOUNTS_MODE !== "none") {
    test(`${table}: 401 without login`, async () => assert.equal((await call("GET", path(table))).status, 401));
    const no = denied(cfg.create);
    if (no) test(`${table}: ${no} may not create (403)`, async () => assert.equal((await call("POST", path(table), validBody(table), await as(no))).status, 403));
  }
  const yes = allowed(cfg.create);
  if (!yes) continue;
  const sent = fields.filter((f) => !f.server && !(f.name in (cfg.set ?? {})) && f.name !== cfg.status?.column);
  const need = sent.find((f) => f.required && f.type !== "bool");
  if (need) test(`${table}: 400 when "${need.label}" is missing`, async () => assert.equal((await call("POST", path(table), { ...validBody(table), [need.name]: "" }, await as(yes))).status, 400));
  const num = sent.find((f) => f.max !== undefined && !f.ref);
  if (num) test(`${table}: 400 when "${num.label}" is above ${num.max}`, async () => assert.equal((await call("POST", path(table), { ...validBody(table), [num.name]: num.max + 1 }, await as(yes))).status, 400));
  const list = sent.find((f) => f.enum);
  if (list) test(`${table}: 400 when "${list.label}" is not in the list`, async () => assert.equal((await call("POST", path(table), { ...validBody(table), [list.name]: "abcxyz" }, await as(yes))).status, 400));
  const ref = sent.find((f) => f.ref && f.required);
  if (ref) test(`${table}: 400 when "${ref.label}" does not exist`, async () => assert.equal((await call("POST", path(table), { ...validBody(table), [ref.name]: 999999 }, await as(yes))).status, 400));
}
test("an unknown address answers 404 in JSON", async () => {
  const r = await call("GET", "/khong-co", undefined, await as(ROLES[0]));
  assert.equal(r.status, 404);
  assert.ok(r.body.error);
});
if (ACCOUNTS_MODE !== "none")
  test("a wrong password is refused and never says which part was wrong", async () => {
    const r = await call("POST", "/auth/login", { email: "khong-ton-tai@demo.local", password: "sai" });
    assert.equal(r.status, 401);
    assert.equal(r.body.error, "Email hoặc mật khẩu không đúng");
  });
