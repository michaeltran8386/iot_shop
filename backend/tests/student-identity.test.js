// Google sign-in, the MSSV of a student, and the report when a MSSV is already in use.
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, sign } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { as, call, mssv, server, validBody } from "./helper.js";
import { DATA_DIR, all, get, insert, update } from "../src/db.js";
import { EVIDENCE_DIR, codeInMail, dropOldDrafts } from "../src/student-identity.js";

const base = await server();
const CLIENT = "test-client.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_ID = CLIENT;

// ---------------------------------------------------------------- a Google of our own: same token format, our key
const ours = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 });
const realFetch = globalThis.fetch;
globalThis.fetch = /** @type {any} */ (async (url, init) =>
  String(url).startsWith("https://www.googleapis.com/")
    ? new Response(JSON.stringify({ keys: [{ ...ours.publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" }] }))
    : realFetch(url, init));
after(() => {
  globalThis.fetch = realFetch;
  delete process.env.GOOGLE_CLIENT_ID;
});
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
let sub = 0;
const claims = (over = {}) => ({ iss: "https://accounts.google.com", aud: CLIENT, sub: `g-${++sub}`, email: `sv${sub}@gmail.com`, email_verified: true, name: "Nguyễn Văn A", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, ...over });
function credential(payload, { key = ours.privateKey, head = { alg: "RS256", kid: "k1", typ: "JWT" } } = {}) {
  const body = `${b64(head)}.${b64(payload)}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), key).toString("base64url")}`;
}
const google = (payload, o) => call("POST", "/auth/google", { credential: credential(payload, o) });
const fpt = (code, over = {}) => claims({ email: `anhnv${code.toLowerCase()}@fpt.edu.vn`, hd: "fpt.edu.vn", ...over });

const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(64, 7)]);
async function raw(method, url, token, body) {
  const r = await fetch(base + url, { method, headers: { "content-type": "image/png", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, type, cache: r.headers.get("cache-control"), body: type.includes("json") ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const register = (over = {}) => call("POST", "/auth/register", { full_name: "SV Đăng Ký", email: `id-${++sub}@example.com`, password: "Password123", student_code: mssv(), ...over });
const project = (token) => call("POST", "/v1/projects/init", { project_title: "Đồ án", mcu_component_code: "MCU_ESP32_DEVKIT_V1", connectivity_mode: "OFFLINE" }, token);
const filesOnDisk = () => (fs.existsSync(EVIDENCE_DIR) ? fs.readdirSync(EVIDENCE_DIR).length : 0);
/** a second student who wants the same code, with a draft report open */
async function dispute(code) {
  const r = await register({ student_code: code });
  assert.equal(r.status, 201);
  const token = r.body.token;
  const c = await call("POST", "/v1/student/claims", { student_code: code }, token);
  assert.equal(c.status, 201);
  return { token, user: r.body.user, id: c.body.student.claim.id };
}

// ---------------------------------------------------------------- Google
test("REQ-01: Google sign-in creates one student per Google account and never an admin", async () => {
  // @spec REQ-01, BR-02
  const who = claims({ role: "Quản trị viên" });
  const first = await google(who);
  assert.equal(first.status, 201);
  assert.equal(first.body.user.role, "Sinh viên");
  assert.equal(first.body.user.has_password, false);
  assert.equal(first.body.student.student_code, null);
  const again = await google({ ...who, iat: who.iat + 1 });
  assert.equal(again.status, 200);
  assert.equal(again.body.user.id, first.body.user.id);
  assert.equal((await call("GET", "/auth/me", undefined, again.body.token)).body.user.email, who.email);
  // there is no password to guess
  assert.equal((await call("POST", "/auth/login", { email: who.email, password: "" })).status, 401);

  // an admin account cannot be taken over through a Google account with the same address
  await insert("users", { full_name: "Admin Gmail", email: "admin.that@gmail.com", role: "Quản trị viên", status: "Đang hoạt động" });
  assert.equal((await google(claims({ email: "admin.that@gmail.com" }))).status, 403);
});

test("REQ-01: forged, expired, foreign and unconfirmed Google tokens are refused", async () => {
  // @spec REQ-01, NFR-05
  const t = Math.floor(Date.now() / 1000);
  const none = `${b64({ alg: "none", kid: "k1" })}.${b64(claims())}.`;
  const hsBody = `${b64({ alg: "HS256", kid: "k1" })}.${b64(claims())}`;
  const hs = `${hsBody}.${createHmac("sha256", ours.publicKey.export({ type: "spki", format: "pem" })).update(hsBody).digest("base64url")}`;
  const good = credential(claims()).split(".");
  for (const [name, c] of Object.entries({
    "signed by someone else": credential(claims(), { key: stranger.privateKey }),
    "alg none": none,
    "public key used as a password": hs,
    "unknown key": credential(claims(), { head: { alg: "RS256", kid: "k9", typ: "JWT" } }),
    "content changed after signing": [good[0], b64(claims({ email: "nan-nhan@gmail.com" })), good[2]].join("."),
    "made for another app": credential(claims({ aud: "another-app" })),
    "another issuer": credential(claims({ iss: "https://evil.example" })),
    expired: credential(claims({ exp: t - 3600 })),
    "mail not confirmed": credential(claims({ email_verified: false })),
    "not a token": "abc",
    missing: undefined,
  })) assert.equal((await call("POST", "/auth/google", { credential: c })).status, 401, name);

  // Google only vouches for Gmail and for the school domain
  assert.equal((await google(claims({ email: "ai-do@yahoo.com" }))).status, 403);
  assert.equal((await google(claims({ email: "giaSE170009@fpt.edu.vn" }))).status, 403, "FPT address without the FPT domain claim");
});

test("REQ-01: without GOOGLE_CLIENT_ID the button is off and the route refuses", async () => {
  // @spec REQ-01
  assert.equal((await call("GET", "/auth/config")).body.google_client_id, CLIENT);
  process.env.GOOGLE_CLIENT_ID = "";
  assert.equal((await call("GET", "/auth/config")).body.google_client_id, null);
  const off = await google(claims());
  assert.equal(off.status, 503);
  assert.match(off.body.error, /chưa được cấu hình/);
  process.env.GOOGLE_CLIENT_ID = CLIENT;
});

test("REQ-01: whoever registered somebody else's mail first is locked out when the real owner arrives with Google", async () => {
  // @spec REQ-01, NFR-05
  const email = `chu-that-${Date.now()}@gmail.com`;
  const squatter = await register({ email });
  const owner = await google(claims({ email }));
  assert.equal(owner.status, 200);
  assert.equal(owner.body.linked, true);
  assert.equal(owner.body.user.id, squatter.body.user.id);
  assert.equal((await call("GET", "/auth/me", undefined, squatter.body.token)).status, 401, "old session ended");
  assert.equal((await call("POST", "/auth/login", { email, password: "Password123" })).status, 401, "old password ended");
  // the same address under another Google account is not the same person
  assert.equal((await google(claims({ email }))).status, 409);

  await update("users", owner.body.user.id, { status: "Đã khóa" });
  const g = await get("SELECT google_sub FROM google_accounts WHERE user_id = ?", owner.body.user.id);
  assert.equal((await google(claims({ email, sub: g.google_sub }))).status, 403);
});

// ---------------------------------------------------------------- MSSV
test("REQ-21: sign-up needs a valid MSSV, and a project needs an account with one", async () => {
  // @spec REQ-21, BR-17
  assert.equal(codeInMail("AnhNVse170001@fpt.edu.vn"), "SE170001");
  assert.equal(codeInMail("se170001@gmail.com"), null);
  for (const bad of [undefined, "", "170001", "SE17000", "SEE170001", "SE170001'; --"]) {
    const r = await register({ student_code: bad });
    assert.equal(r.status, 400, String(bad));
    assert.ok(r.body.fields.student_code);
  }
  const code = mssv();
  const ok = await register({ student_code: ` ${code.slice(0, 2).toLowerCase()} ${code.slice(2)} ` });
  assert.equal(ok.body.student.student_code, code);
  assert.equal(ok.body.student.source, "Tự khai báo");
  assert.equal((await project(ok.body.token)).status, 201);

  const g = (await google(claims())).body;
  const refused = await project(g.token);
  assert.deepEqual([refused.status, refused.body.code], [403, "STUDENT_CODE_REQUIRED"]);
  assert.equal((await call("POST", "/projects", validBody("projects", { mcu_component_code: "MCU_ESP32_DEVKIT_V1", topic_template_id: 1 }), g.token)).status, 403, "generic route too");
  assert.equal((await call("POST", "/v1/student/code", { student_code: mssv() }, g.token)).status, 201);
  assert.equal((await project(g.token)).status, 201);
  assert.equal((await call("POST", "/v1/student/code", { student_code: mssv() }, g.token)).status, 409, "a code is declared once");
  assert.equal((await call("POST", "/v1/student/code", { student_code: mssv() }, await as("Quản trị viên"))).status, 403);
});

test("REQ-21: a school mail confirmed by Google proves its own MSSV and no other", async () => {
  // @spec REQ-21, BR-17
  const code = mssv();
  const g = (await google(fpt(code))).body;
  assert.equal(g.student.suggested_code, code);
  assert.equal((await call("POST", "/v1/student/code", { student_code: mssv() }, g.token)).status, 400);
  const r = await call("POST", "/v1/student/code", { student_code: code }, g.token);
  assert.equal(r.body.student.source, "Mail FPT");
});

test("REQ-21: two people sending one MSSV at the same moment: one gets it, the other is told it is taken", async () => {
  // @spec REQ-21, BR-17
  const code = mssv();
  const tokens = await Promise.all([google(claims()), google(claims())]).then((x) => x.map((r) => r.body.token));
  const r = await Promise.all(tokens.map((t) => call("POST", "/v1/student/code", { student_code: code }, t)));
  assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
  assert.equal(r.find((x) => x.status === 409).body.code, "STUDENT_CODE_TAKEN");
  assert.equal((await all("SELECT id FROM student_identities WHERE student_code = ?", code)).length, 1);
});

// ---------------------------------------------------------------- duplicate report
test("REQ-22: a taken MSSV is reported with a card, approved by an admin, and moves to the reporter", async () => {
  // @spec REQ-22, BR-18
  const code = mssv();
  const holder = (await register({ student_code: code })).body;
  const twin = await register({ student_code: code });
  assert.equal(twin.status, 201, "the account is made so that the report can be sent");
  assert.equal(twin.body.taken_student_code, code);
  assert.equal(twin.body.student.student_code, null);
  assert.ok(!JSON.stringify(twin.body).includes(holder.user.email), "who holds the code is not shown");
  const tok = twin.body.token;

  assert.equal((await call("POST", "/v1/student/claims", { student_code: mssv() }, tok)).status, 409, "a free code needs no report");
  const c = (await call("POST", "/v1/student/claims", { student_code: code }, tok)).body.student.claim;
  assert.equal((await call("POST", `/v1/student/claims/${c.id}/submit`, {}, tok)).status, 400, "no card, no report");
  assert.equal((await raw("POST", `/v1/student/claims/${c.id}/files?kind=schedule`, tok, PNG)).status, 201);
  assert.equal((await call("POST", `/v1/student/claims/${c.id}/submit`, {}, tok)).status, 400, "a timetable alone is not enough");
  const withCard = await raw("POST", `/v1/student/claims/${c.id}/files?kind=card`, tok, PNG);
  const file = withCard.body.student.claim.files.find((f) => f.kind === "card").id;
  assert.equal((await call("POST", `/v1/student/claims/${c.id}/submit`, { reason: "Thẻ của em" }, tok)).body.student.claim.status, "Chờ duyệt");
  assert.equal((await raw("POST", `/v1/student/claims/${c.id}/files?kind=other`, tok, PNG)).status, 409, "sent means closed");

  // while it waits the holder works on and the reporter does not
  assert.equal((await project(holder.token)).status, 201);
  assert.equal((await project(tok)).status, 403);
  assert.equal((await call("POST", "/v1/student/code", { student_code: mssv() }, tok)).status, 409);

  // only the reporter and the admin may open the pictures; nothing is under /uploads
  const admin = await as("Quản trị viên");
  assert.equal((await raw("GET", `/v1/student/claim-files/${file}`)).status, 401);
  assert.equal((await raw("GET", `/v1/student/claim-files/${file}`, holder.token)).status, 404);
  const seen = await raw("GET", `/v1/student/claim-files/${file}`, admin);
  assert.deepEqual([seen.status, seen.type, seen.cache], [200, "image/png", "private, no-store"]);
  assert.ok(seen.body.equals(PNG));
  const name = (await get("SELECT file_name FROM student_claim_files WHERE id = ?", file)).file_name;
  assert.ok(!fs.existsSync(path.join(DATA_DIR, "uploads", name)));
  assert.equal((await realFetch(`${base.replace(/\/api$/, "")}/uploads/${name}`)).status, 404);

  // students cannot decide
  assert.equal((await call("GET", "/v1/admin/student-claims", undefined, tok)).status, 403);
  assert.ok((await call("GET", "/me/notifications", undefined, admin)).body.items.some((n) => n.title.includes(code) && n.link === "/duyet-mssv"), "the admin is told");
  assert.equal((await call("POST", `/v1/admin/student-claims/${c.id}/decision`, { decision: "approve" }, tok)).status, 403);

  const item = (await call("GET", "/v1/admin/student-claims", undefined, admin)).body.items.find((x) => x.id === c.id);
  assert.deepEqual([item.claimant.email, item.holder.email, item.holder.source, item.files.length], [twin.body.user.email, holder.user.email, "Tự khai báo", 2]);
  const decide = () => call("POST", `/v1/admin/student-claims/${c.id}/decision`, { decision: "approve" }, admin);
  assert.deepEqual((await Promise.all([decide(), decide()])).map((r) => r.status).sort(), [200, 409], "a double click decides once");

  const mine = (await call("GET", "/v1/student/identity", undefined, tok)).body.student;
  assert.deepEqual([mine.student_code, mine.source, mine.claim.status, mine.claim.files.length], [code, "Quản trị viên duyệt", "Chấp nhận", 0]);
  assert.equal((await project(tok)).status, 201);
  assert.equal((await call("GET", "/v1/student/identity", undefined, holder.token)).body.student.student_code, null);
  assert.equal((await call("GET", "/projects", undefined, holder.token)).body.total, 1, "the old holder keeps the projects");
  assert.match((await call("GET", "/me/notifications", undefined, holder.token)).body.items[0].title, new RegExp(code));
  assert.ok(!fs.existsSync(path.join(EVIDENCE_DIR, name)), "pictures are deleted after the decision");
  assert.ok(await get("SELECT id FROM audit_logs WHERE action = 'xem minh chứng MSSV' AND record_id = ?", c.id), "opening a card is logged");
});

test("REQ-22: a refusal needs a reason, keeps the holder, deletes the pictures and lets the student try again", async () => {
  // @spec REQ-22, BR-18
  const code = mssv();
  const holder = (await register({ student_code: code })).body;
  const d = await dispute(code);
  const admin = await as("Quản trị viên");
  const before = filesOnDisk();
  await raw("POST", `/v1/student/claims/${d.id}/files?kind=card`, d.token, PNG);
  await call("POST", `/v1/student/claims/${d.id}/submit`, {}, d.token);
  assert.equal((await call("POST", `/v1/admin/student-claims/${d.id}/decision`, { decision: "reject" }, admin)).status, 400);
  assert.equal((await call("POST", `/v1/admin/student-claims/${d.id}/decision`, { decision: "reject", note: "Ảnh thẻ bị mờ" }, admin)).status, 200);
  assert.equal(filesOnDisk(), before);
  const s = (await call("GET", "/v1/student/identity", undefined, d.token)).body.student;
  assert.deepEqual([s.student_code, s.claim.status, s.claim.decision_note], [null, "Từ chối", "Ảnh thẻ bị mờ"]);
  assert.equal((await call("GET", "/v1/student/identity", undefined, holder.token)).body.student.student_code, code);

  // three reports in 30 days, then talk to a person
  for (let i = 0; i < 2; i++) {
    const c = (await call("POST", "/v1/student/claims", { student_code: code }, d.token)).body.student.claim;
    await raw("POST", `/v1/student/claims/${c.id}/files?kind=card`, d.token, PNG);
    await call("POST", `/v1/student/claims/${c.id}/submit`, {}, d.token);
    await call("POST", `/v1/admin/student-claims/${c.id}/decision`, { decision: "reject", note: "Chưa rõ" }, admin);
  }
  assert.equal((await call("POST", "/v1/student/claims", { student_code: code }, d.token)).status, 429);
});

test("REQ-22: evidence is checked by its content, limited in number, and private to its report", async () => {
  // @spec REQ-22, BR-18, NFR-05
  const code = mssv();
  await register({ student_code: code });
  const a = await dispute(code);
  const b = await dispute(code);
  const add = (tok, id, body = PNG, kind = "card") => raw("POST", `/v1/student/claims/${id}/files?kind=${kind}`, tok, body);
  assert.equal((await add(a.token, a.id, Buffer.from("<script>alert(1)</script>"))).status, 400);
  assert.equal((await add(a.token, a.id, Buffer.from("%PDF-1.7 not a picture"))).status, 400);
  assert.equal((await add(a.token, a.id, PNG, "../../x")).status, 400);
  assert.equal((await add(b.token, a.id)).status, 404, "not into somebody else's report");
  for (let i = 0; i < 4; i++) assert.equal((await add(a.token, a.id)).status, 201);
  assert.equal((await add(a.token, a.id)).status, 409);
  const { files } = (await call("GET", "/v1/student/identity", undefined, a.token)).body.student.claim;
  assert.equal((await raw("GET", `/v1/student/claim-files/${files[0].id}`, b.token)).status, 404);
  assert.equal((await call("DELETE", `/v1/student/claims/${a.id}/files/${files[0].id}`, undefined, b.token)).status, 404);
  assert.equal((await call("DELETE", `/v1/student/claims/${a.id}/files/${files[0].id}`, undefined, a.token)).status, 200);

  // cancelling and forgetting both remove the pictures
  const before = filesOnDisk();
  assert.equal((await call("POST", `/v1/student/claims/${a.id}/cancel`, {}, a.token)).status, 200);
  assert.equal(filesOnDisk(), before - 3);
  await add(b.token, b.id);
  await update("student_code_claims", b.id, { created_at: new Date(Date.now() - 8 * 864e5).toISOString() });
  await dropOldDrafts();
  assert.equal(filesOnDisk(), before - 3);
  assert.equal((await get("SELECT status FROM student_code_claims WHERE id = ?", b.id)).status, "Đã hủy");
});

test("REQ-22: the owner of the school mail needs no pictures, but an admin still decides", async () => {
  // @spec REQ-22, BR-18
  const code = mssv();
  const holder = (await register({ student_code: code })).body;
  const g = (await google(fpt(code))).body;
  assert.equal((await call("POST", "/v1/student/code", { student_code: code }, g.token)).body.code, "STUDENT_CODE_TAKEN");
  const c = (await call("POST", "/v1/student/claims", { student_code: code }, g.token)).body.student.claim;
  assert.equal((await call("POST", `/v1/student/claims/${c.id}/submit`, {}, g.token)).status, 200);
  assert.equal((await call("GET", "/v1/student/identity", undefined, holder.token)).body.student.student_code, code);
  const item = (await call("GET", "/v1/admin/student-claims", undefined, await as("Quản trị viên"))).body.items.find((x) => x.id === c.id);
  assert.equal(item.claimant.mail_code, code);
  assert.equal(item.holder.mail_code, null);
});

test("REQ-21: trying many MSSV to see which are in use is stopped", async () => {
  // @spec REQ-21, NFR-05
  const code = mssv();
  await register({ student_code: code });
  const tok = (await google(claims())).body.token;
  for (let i = 0; i < 10; i++) assert.equal((await call("POST", "/v1/student/code", { student_code: code }, tok)).status, 409);
  assert.equal((await call("POST", "/v1/student/code", { student_code: code }, tok)).status, 429);
});
