// Accounts: scrypt password hashes, server-side sessions (random token, only its SHA-256 is stored), role always read from the database.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { audit } from "./audit.js";
import { ACCOUNTS_MODE, DEFAULT_ROLE, MANAGER_ROLES, ROLES, SCREEN_PATHS } from "./config.js";
import { all, get, insert, run, tx, update } from "./db.js";
import { HttpError, h } from "./errors.js";
import { googleClientId, verifyGoogleToken } from "./google.js";
import { RESOURCES } from "./rules.js";
import { cleanCode, declareCode, studentInfo } from "./student-identity.js";
import { clean } from "./validate.js";

const ACTIVE = "Đang hoạt động";
const HOURS = { login: 12, invite: 72, reset: 0.5 };
const sha = (t) => createHash("sha256").update(t).digest("hex");
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
}
function matches(password, stored) {
  const [salt, hash] = String(stored ?? "").split(":");
  if (!hash) return false;
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32));
}
async function issue(userId, kind) {
  const token = randomBytes(32).toString("hex");
  await insert("sessions", { user_id: userId, token_hash: sha(token), kind, expires_at: new Date(Date.now() + HOURS[kind] * 3600e3).toISOString() });
  return token;
}
async function find(token, kind) {
  const s = token && (await get("SELECT * FROM sessions WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?", sha(String(token)), kind, new Date().toISOString()));
  return s ? { session: s, user: await get("SELECT * FROM users WHERE id = ?", s.user_id) } : null;
}
export const publicUser = (u) => ({
  id: u.id,
  full_name: u.full_name,
  email: u.email,
  phone: u.phone ?? null,
  role: u.role,
  status: u.status ?? ACTIVE,
  avatar_url: u.avatar_url ?? null,
  has_password: Boolean(u.password_hash),
  last_login_at: u.last_login_at ?? null,
  created_at: u.created_at ?? null,
});
/** what the screens may offer this role; the server still checks every request */
const rights = (role) => Object.fromEntries(Object.entries(RESOURCES).map(([t, c]) => [t, ["create", "update", "archive"].filter((a) => c[a]?.some((r) => r === "*" || r === role))]));
const session = async (u) => ({ user: u, can: rights(u.role), student: await studentInfo(u) });

/** sets req.user = { id, role, … } or answers 401 */
export const requireUser = h(async (req, _res, next) => {
  if (String(ACCOUNTS_MODE) === "none") {
    // no login in this product: everyone works as the first role
    req.user = { id: null, full_name: "Khách", email: null, role: ROLES[0] };
    return next();
  }
  const f = await find(req.headers.authorization?.replace(/^Bearer /, ""), "login");
  if (!f || f.user?.status !== ACTIVE) throw new HttpError(401, "Vui lòng đăng nhập");
  req.user = publicUser(f.user);
  req.session_id = f.session.id;
  next();
});
/** 403 unless the logged-in user has one of the roles; the refusal is written to the audit log */
export const requireRole = (...roles) => h(async (req, _res, next) => {
  if (!roles.includes("*") && !roles.includes(req.user.role)) {
    await audit(req.user, `${req.method} ${req.path}`, "quyền truy cập", null, null, null, "Bị từ chối");
    throw new HttpError(403, `Chỉ ${roles.join(", ")} được làm việc này`);
  }
  next();
});
const strong = (p) => {
  if (typeof p !== "string" || p.length < 8 || !/\d/.test(p) || !/\p{L}/u.test(p)) throw new HttpError(400, "Mật khẩu cần ít nhất 8 ký tự, có cả chữ và số", { password: "Ít nhất 8 ký tự, có chữ và số" });
  return hashPassword(p);
};
/** no mail server yet: outside production the link is printed in the server window, never sent to the browser that asked for it */
const deliver = (email, link) => {
  if (process.env.NODE_ENV === "production") console.warn(`[mail] chưa cấu hình máy chủ gửi thư, không gửi được liên kết cho ${email}`);
  else console.log(`[mail] ${email}: ${link}`);
};
/** 5 wrong passwords → 5 minutes pause per email */
const tries = new Map();

export const auth = Router();
auth.post("/login", h(async (req, res) => {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const t = tries.get(email) ?? { n: 0, until: 0 };
  if (t.until > Date.now()) throw new HttpError(429, "Sai quá 5 lần, thử lại sau 5 phút");
  const u = await get("SELECT * FROM users WHERE email = ?", email);
  if (!u || !matches(String(req.body?.password ?? ""), u.password_hash)) {
    tries.set(email, t.n + 1 >= 5 ? { n: 0, until: Date.now() + 300e3 } : { n: t.n + 1, until: 0 });
    throw new HttpError(401, "Email hoặc mật khẩu không đúng");
  }
  if (u.status !== ACTIVE) throw new HttpError(403, "Tài khoản chưa kích hoạt hoặc đã bị khóa");
  tries.delete(email);
  if ("last_login_at" in u) await update("users", u.id, { last_login_at: new Date().toISOString() });
  res.json({ token: await issue(u.id, "login"), ...(await session(publicUser(u))) });
}));
auth.get("/me", requireUser, h(async (req, res) => {
  res.json(await session(req.user));
}));
/** my own name, phone, picture, password — never my role */
auth.patch("/me", requireUser, h(async (req, res) => {
  const u = await get("SELECT * FROM users WHERE id = ?", req.user.id);
  if (!u) throw new HttpError(404, "Không có tài khoản");
  const { full_name, phone, avatar_url } = req.body ?? {};
  const row = await clean("users", { full_name, phone, avatar_url }, { partial: true });
  const changingPassword = Boolean(req.body?.password);
  if (changingPassword) {
    if (!matches(String(req.body.current_password ?? ""), u.password_hash)) {
      throw new HttpError(400, "Mật khẩu hiện tại không đúng", { current_password: "Không đúng" });
    }
    if (req.body.confirm_password !== undefined && String(req.body.confirm_password) !== String(req.body.password)) {
      throw new HttpError(400, "Xác nhận mật khẩu mới chưa khớp", { confirm_password: "Không khớp với mật khẩu mới" });
    }
    if (String(req.body.password) === String(req.body.current_password ?? "")) {
      throw new HttpError(400, "Mật khẩu mới phải khác mật khẩu hiện tại", { password: "Chọn mật khẩu mới khác mật khẩu cũ" });
    }
    row.password_hash = strong(req.body.password);
  }
  if (!Object.keys(row).length) throw new HttpError(400, "Chưa có thông tin nào thay đổi");
  row.updated_at = new Date().toISOString();
  await update("users", u.id, row);
  if (changingPassword && req.body?.revoke_other_sessions && req.session_id) {
    await run(
      "UPDATE sessions SET used_at = ? WHERE user_id = ? AND kind = 'login' AND id != ? AND used_at IS NULL",
      new Date().toISOString(),
      u.id,
      req.session_id,
    );
  }
  const now = await get("SELECT * FROM users WHERE id = ?", u.id);
  await audit(req.user, changingPassword ? "đổi mật khẩu" : "sửa hồ sơ cá nhân", "users", u.id, u, now);
  res.json(await session(publicUser(now)));
}));
auth.get("/sessions", requireUser, h(async (req, res) => {
  if (!req.user?.id) return res.json({ items: [] });
  const rows = await all(
    "SELECT id, created_at, expires_at FROM sessions WHERE user_id = ? AND kind = 'login' AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 10",
    req.user.id,
    new Date().toISOString(),
  );
  res.json({
    items: rows.map((s) => ({
      id: s.id,
      created_at: s.created_at,
      expires_at: s.expires_at,
      is_current: s.id === req.session_id,
    })),
  });
}));
auth.post("/sessions/revoke-others", requireUser, h(async (req, res) => {
  if (!req.user?.id || !req.session_id) return res.json({ ok: true, revoked_count: 0 });
  const r = await run(
    "UPDATE sessions SET used_at = ? WHERE user_id = ? AND kind = 'login' AND id != ? AND used_at IS NULL",
    new Date().toISOString(),
    req.user.id,
    req.session_id,
  );
  await audit(req.user, "đăng xuất các phiên khác", "sessions", req.session_id, null, { revoked_count: Number(r.changes ?? 0) });
  res.json({ ok: true, revoked_count: Number(r.changes ?? 0) });
}));
auth.post("/logout", requireUser, h(async (req, res) => {
  await update("sessions", req.session_id, { used_at: new Date().toISOString() });
  res.json({ ok: true });
}));
auth.post("/forgot-password", h(async (req, res) => {
  const u = await get("SELECT * FROM users WHERE email = ? AND status = ?", String(req.body?.email ?? "").trim().toLowerCase(), ACTIVE);
  if (u) deliver(u.email, `${SCREEN_PATHS.reset}?token=${await issue(u.id, "reset")}`);
  // same answer whether the email exists or not; the link is a key to the account, so it never travels in this answer
  res.json({ ok: true, message: "Nếu email có trong hệ thống, liên kết đặt lại mật khẩu đã được gửi" });
}));
const setPassword = (kind) => h(async (req, res) => {
  const f = await find(req.body?.token, kind);
  if (!f) throw new HttpError(400, "Liên kết không đúng hoặc đã hết hạn");
  const password_hash = strong(req.body?.password);
  const full_name = kind === "invite" ? String(req.body?.full_name ?? "").normalize("NFC").trim().slice(0, 80) : "";
  await update("users", f.user.id, { password_hash, ...(kind === "invite" ? { status: ACTIVE } : {}), ...(full_name.length > 1 ? { full_name } : {}) });
  await run("UPDATE sessions SET used_at = ? WHERE user_id = ? AND used_at IS NULL", new Date().toISOString(), f.user.id);
  await audit(publicUser(f.user), kind === "invite" ? "kích hoạt tài khoản" : "đặt lại mật khẩu", "users", f.user.id);
  res.json({ ok: true });
});
auth.post("/reset-password", setPassword("reset"));
auth.post("/accept-invite", setPassword("invite"));
auth.get("/invite-info", h(async (req, res) => {
  const f = await find(String(req.query.token ?? ""), "invite");
  if (!f) throw new HttpError(400, "Lời mời không đúng hoặc đã hết hạn. Hãy nhờ người quản lý gửi lại.");
  res.json({ email: f.user.email, full_name: f.user.full_name });
}));
if (ACCOUNTS_MODE === "self-signup")
  auth.post("/register", h(async (req, res) => {
    const password_hash = strong(req.body?.password);
    const student_code = cleanCode(req.body?.student_code);
    // the server decides the role: whatever the browser sends is ignored
    const id = await insert("users", await clean("users", req.body, { fixed: { role: DEFAULT_ROLE, status: ACTIVE, password_hash } }));
    await update("users", id, { last_login_at: new Date().toISOString() });
    const u = await get("SELECT * FROM users WHERE id = ?", id);
    await audit(publicUser(u), "đăng ký", "users", id, null, u);
    // a code that is taken does not stop the sign-up: the student needs the account to send the duplicate report
    const taken = await declareCode(publicUser(u), student_code).then(() => null, (e) => {
      if (e.code === "STUDENT_CODE_TAKEN") return student_code;
      throw e;
    });
    res.status(201).json({ token: await issue(id, "login"), ...(await session(publicUser(u))), ...(taken ? { taken_student_code: taken } : {}) });
  }));
/** public settings of the sign-in page; the client id is not a secret */
auth.get("/config", (_req, res) => res.json({ google_client_id: googleClientId() || null }));
auth.post("/google", h(async (req, res) => {
  const g = await verifyGoogleToken(req.body?.credential);
  const at = new Date().toISOString();
  const { user, isNew, linked } = await tx(async () => {
    const known = await get("SELECT * FROM google_accounts WHERE google_sub = ?", g.sub);
    if (known) {
      await update("google_accounts", known.id, { email: g.email, is_fpt: g.isFpt ? 1 : 0, updated_at: at });
      return { user: await get("SELECT * FROM users WHERE id = ?", known.user_id), isNew: false, linked: false };
    }
    const same = await get("SELECT * FROM users WHERE email = ?", g.email);
    if (same && same.role !== DEFAULT_ROLE) throw new HttpError(403, "Tài khoản quản trị đăng nhập bằng email và mật khẩu");
    if (same && same.status !== ACTIVE) throw new HttpError(403, "Tài khoản chưa kích hoạt hoặc đã bị khóa");
    let id = same?.id;
    if (same) {
      if (await get("SELECT id FROM google_accounts WHERE user_id = ?", id)) throw new HttpError(409, "Tài khoản này đã liên kết với một tài khoản Google khác");
      // sign-up by password never proved who owns the mail, so whoever typed it first loses that password and its sessions
      await update("users", id, { password_hash: null, updated_at: at });
      await run("UPDATE sessions SET used_at = ? WHERE user_id = ? AND used_at IS NULL", at, id);
    } else {
      const full_name = g.name.length > 1 ? g.name : g.email.split("@")[0].slice(0, 80);
      id = await insert("users", await clean("users", { full_name, email: g.email }, { fixed: { role: DEFAULT_ROLE, status: ACTIVE, password_hash: null } }));
    }
    await insert("google_accounts", { user_id: id, google_sub: g.sub, email: g.email, is_fpt: g.isFpt ? 1 : 0 });
    return { user: await get("SELECT * FROM users WHERE id = ?", id), isNew: !same, linked: Boolean(same) };
  });
  if (user.status !== ACTIVE) throw new HttpError(403, "Tài khoản chưa kích hoạt hoặc đã bị khóa");
  await update("users", user.id, { last_login_at: at });
  if (isNew || linked) await audit(publicUser(user), isNew ? "đăng ký bằng Google" : "liên kết Google", "users", user.id);
  res.status(isNew ? 201 : 200).json({ token: await issue(user.id, "login"), ...(await session(publicUser({ ...user, last_login_at: at }))), is_new: isNew, linked });
}));
auth.post("/invite", requireUser, requireRole(...MANAGER_ROLES), h(async (req, res) => {
  const id = await insert("users", await clean("users", req.body, { fixed: { status: "Chờ kích hoạt", password_hash: null } }));
  const u = await get("SELECT * FROM users WHERE id = ?", id);
  await audit(req.user, "mời tài khoản", "users", id, null, u);
  const link = `${SCREEN_PATHS.invite}?token=${await issue(id, "invite")}`;
  deliver(u.email, link);
  // the manager who invites may hand the link over personally while there is no mail server
  res.status(201).json({ user: publicUser(u), ...(process.env.NODE_ENV === "production" ? {} : { dev_link: link }) });
}));
