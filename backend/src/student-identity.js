// Student code (MSSV): one code belongs to one account (BR-17). A code that is taken is settled by an admin from evidence (BR-18).
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { audit, notify } from "./audit.js";
import { DATA_DIR, all, get, insert, run, tx, update } from "./db.js";
import { HttpError } from "./errors.js";

export const STUDENT = "Sinh viên";
const ADMIN = "Quản trị viên";
const FILE_KINDS = ["card", "schedule", "other"];
const MAX_FILES = 4;
const MAX_CLAIMS_PER_30_DAYS = 3;
const DRAFT_DAYS = 7;
const CODE = /^[A-Z]{2}\d{6}$/;
const now = () => new Date().toISOString();
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();

/** evidence pictures live outside /uploads, which everybody can open */
export const EVIDENCE_DIR = path.join(DATA_DIR, "private", "student-evidence");
const evidencePath = (name) => path.join(EVIDENCE_DIR, path.basename(name));

export function cleanCode(raw) {
  const code = String(raw ?? "").replace(/\s+/g, "").toUpperCase();
  if (!code) throw new HttpError(400, "Vui lòng nhập MSSV", { student_code: "Vui lòng nhập MSSV." });
  if (!CODE.test(code)) throw new HttpError(400, "MSSV gồm 2 chữ cái và 6 chữ số, ví dụ SE170001", { student_code: "MSSV gồm 2 chữ cái và 6 chữ số, ví dụ SE170001." });
  return code;
}
/** anhnvse170001@fpt.edu.vn → SE170001 */
export const codeInMail = (email) => String(email ?? "").match(/([a-z]{2}\d{6})@fpt\.edu\.vn$/i)?.[1].toUpperCase() ?? null;

const holderOf = (code) => get("SELECT * FROM student_identities WHERE student_code = ?", code);
const codeOf = (userId) => get("SELECT * FROM student_identities WHERE user_id = ?", userId);
/** the code in the school mail, only when Google confirmed that this person owns that mail */
async function provenCode(userId) {
  const g = await get("SELECT email, is_fpt FROM google_accounts WHERE user_id = ?", userId);
  return Number(g?.is_fpt) ? codeInMail(g.email) : null;
}

/** what the student's screens need to know; null for other roles */
export async function studentInfo(user) {
  if (user?.role !== STUDENT || !user.id) return null;
  const mine = await codeOf(user.id);
  const claim = await get("SELECT id, student_code, reason, status, decision_note, submitted_at, decided_at FROM student_code_claims WHERE user_id = ? AND status <> 'Đã hủy' ORDER BY id DESC LIMIT 1", user.id);
  return {
    student_code: mine?.student_code ?? null,
    source: mine?.source ?? null,
    suggested_code: await provenCode(user.id),
    claim: claim ? { ...claim, files: await all("SELECT id, kind FROM student_claim_files WHERE claim_id = ? ORDER BY id", claim.id) } : null,
  };
}

/** BR-17: a student needs a code before starting a project */
export async function assertStudentCode(user) {
  if (user.role !== STUDENT || (await codeOf(user.id))) return;
  const e = new HttpError(403, "Bạn cần khai báo MSSV trước khi tạo đồ án");
  e.code = "STUDENT_CODE_REQUIRED";
  throw e;
}

function taken(code) {
  const e = new HttpError(409, `MSSV ${code} đã được một tài khoản khác sử dụng`, { student_code: "MSSV này đã được tài khoản khác sử dụng." });
  e.code = "STUDENT_CODE_TAKEN";
  return e;
}

async function checkMayUse(user, code) {
  if (await codeOf(user.id)) throw new HttpError(409, "Tài khoản đã có MSSV. Nếu khai sai, hãy liên hệ Quản trị viên.");
  const proven = await provenCode(user.id);
  if (proven && proven !== code) throw new HttpError(400, `MSSV không khớp với mail FPT của bạn (${proven})`, { student_code: `Không khớp với mail FPT của bạn (${proven}).` });
  return proven;
}

/** gives a free code to the account; error code STUDENT_CODE_TAKEN when someone already has it */
export async function declareCode(user, raw) {
  const code = cleanCode(raw);
  const proven = await checkMayUse(user, code);
  if (await get("SELECT id FROM student_code_claims WHERE user_id = ? AND status = 'Chờ duyệt'", user.id)) throw new HttpError(409, "Báo cáo trùng MSSV của bạn đang chờ duyệt. Hãy hủy báo cáo nếu muốn khai MSSV khác.");
  if (await holderOf(code)) throw taken(code);
  let id;
  try {
    id = await insert("student_identities", { user_id: user.id, student_code: code, source: proven ? "Mail FPT" : "Tự khai báo" });
  } catch (e) {
    if (e.status === 409 && (await holderOf(code))) throw taken(code); // two people sent it in the same moment
    throw e;
  }
  for (const c of await all("SELECT id FROM student_code_claims WHERE user_id = ? AND status = 'Nháp'", user.id)) await closeDraft(c.id);
  await audit(user, "khai báo MSSV", "student_identities", id, null, { student_code: code });
}

// ---------------------------------------------------------------- duplicate report
async function removeFile(f) {
  fs.rmSync(evidencePath(f.file_name), { force: true });
  await run("DELETE FROM student_claim_files WHERE id = ?", f.id);
}
async function removeFiles(claimId) {
  for (const f of await all("SELECT id, file_name FROM student_claim_files WHERE claim_id = ?", claimId)) await removeFile(f);
}
async function closeDraft(id) {
  await update("student_code_claims", id, { status: "Đã hủy", updated_at: now() });
  await removeFiles(id);
}
/** forgotten drafts must not keep pictures of student cards for ever */
export async function dropOldDrafts() {
  for (const c of await all("SELECT id FROM student_code_claims WHERE status = 'Nháp' AND created_at < ?", daysAgo(DRAFT_DAYS))) await closeDraft(c.id);
}
async function ownClaim(user, id, ...statuses) {
  const c = await get("SELECT * FROM student_code_claims WHERE id = ? AND user_id = ?", Number(id) || 0, user.id);
  if (!c) throw new HttpError(404, "Không tìm thấy báo cáo này");
  if (!statuses.includes(c.status)) throw new HttpError(409, `Báo cáo đang ở trạng thái "${c.status}", không thay đổi được nữa`);
  return c;
}

export async function openClaim(user, raw) {
  const code = cleanCode(raw);
  await checkMayUse(user, code);
  await dropOldDrafts();
  if (!(await holderOf(code))) throw new HttpError(409, "MSSV này chưa ai sử dụng, bạn có thể khai báo trực tiếp");
  const open = await get("SELECT * FROM student_code_claims WHERE user_id = ? AND status IN ('Nháp', 'Chờ duyệt')", user.id);
  if (open?.status === "Chờ duyệt") throw new HttpError(409, "Bạn đã có một báo cáo đang chờ duyệt");
  if (open?.student_code === code) return;
  const sent = await get("SELECT count(*) AS n FROM student_code_claims WHERE user_id = ? AND submitted_at > ?", user.id, daysAgo(30));
  if (Number(sent.n) >= MAX_CLAIMS_PER_30_DAYS) throw new HttpError(429, `Bạn đã gửi ${MAX_CLAIMS_PER_30_DAYS} báo cáo trong 30 ngày. Hãy liên hệ trực tiếp Quản trị viên.`);
  if (open) await closeDraft(open.id);
  await insert("student_code_claims", { user_id: user.id, student_code: code, status: "Nháp" });
}

export async function addFile(user, claimId, kind, ext, bytes) {
  const c = await ownClaim(user, claimId, "Nháp");
  if (!FILE_KINDS.includes(kind)) throw new HttpError(400, "Loại minh chứng không hợp lệ");
  const n = await get("SELECT count(*) AS n FROM student_claim_files WHERE claim_id = ?", c.id);
  if (Number(n.n) >= MAX_FILES) throw new HttpError(409, `Mỗi báo cáo tối đa ${MAX_FILES} ảnh`);
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const file_name = `${randomBytes(16).toString("hex")}.${ext}`;
  fs.writeFileSync(evidencePath(file_name), bytes);
  await insert("student_claim_files", { claim_id: c.id, kind, file_name });
}
export async function dropFile(user, claimId, fileId) {
  const c = await ownClaim(user, claimId, "Nháp");
  const f = await get("SELECT * FROM student_claim_files WHERE id = ? AND claim_id = ?", Number(fileId) || 0, c.id);
  if (!f) throw new HttpError(404, "Không tìm thấy ảnh này");
  await removeFile(f);
}
export async function submitClaim(user, claimId, reasonRaw) {
  const c = await ownClaim(user, claimId, "Nháp");
  const reason = String(reasonRaw ?? "").normalize("NFC").trim();
  if (reason.length > 500) throw new HttpError(400, "Ghi chú tối đa 500 ký tự", { reason: "Tối đa 500 ký tự." });
  // a school mail confirmed by Google already proves the code; everyone else shows the card
  const proven = (await provenCode(user.id)) === c.student_code;
  if (!proven && !(await get("SELECT id FROM student_claim_files WHERE claim_id = ? AND kind = 'card'", c.id))) {
    throw new HttpError(400, "Cần ít nhất 1 ảnh thẻ sinh viên để đối chiếu", { card: "Cần ảnh thẻ sinh viên." });
  }
  const r = await run("UPDATE student_code_claims SET status = 'Chờ duyệt', reason = ?, submitted_at = ?, updated_at = ? WHERE id = ? AND status = 'Nháp'", reason || null, now(), now(), c.id);
  if (!Number(r.changes)) throw new HttpError(409, "Báo cáo đã được gửi");
  await audit(user, "gửi báo cáo trùng MSSV", "student_code_claims", c.id, null, { student_code: c.student_code });
  await notify(ADMIN, `Báo cáo trùng MSSV ${c.student_code}`, `${user.full_name} gửi minh chứng để nhận lại MSSV.`, "/duyet-mssv");
}
export async function cancelClaim(user, claimId) {
  const c = await ownClaim(user, claimId, "Nháp", "Chờ duyệt");
  const r = await run("UPDATE student_code_claims SET status = 'Đã hủy', updated_at = ? WHERE id = ? AND status = ?", now(), c.id, c.status);
  if (!Number(r.changes)) throw new HttpError(409, "Báo cáo vừa được xử lý, hãy tải lại trang");
  await removeFiles(c.id);
  await audit(user, "hủy báo cáo trùng MSSV", "student_code_claims", c.id);
}

// ---------------------------------------------------------------- admin
async function person(id) {
  const u = id && (await get("SELECT id, full_name, email, phone, created_at, last_login_at FROM users WHERE id = ?", id));
  if (!u) return null;
  const g = await get("SELECT id FROM google_accounts WHERE user_id = ?", id);
  return { ...u, google: Boolean(g), mail_code: await provenCode(id) };
}
export async function listClaims(done) {
  const rows = await all(
    done
      ? "SELECT * FROM student_code_claims WHERE status IN ('Chấp nhận', 'Từ chối') ORDER BY decided_at DESC LIMIT 100"
      : "SELECT * FROM student_code_claims WHERE status = 'Chờ duyệt' ORDER BY submitted_at LIMIT 100",
  );
  const items = [];
  for (const c of rows) {
    const held = done ? null : await holderOf(c.student_code);
    const holder = await person(done ? c.previous_holder_id : held?.user_id);
    items.push({
      ...c,
      claimant: await person(c.user_id),
      holder: holder && { ...holder, source: held?.source ?? null, declared_at: held?.created_at ?? null },
      decided_by_name: c.decided_by ? (await get("SELECT full_name FROM users WHERE id = ?", c.decided_by))?.full_name : null,
      files: await all("SELECT id, kind FROM student_claim_files WHERE claim_id = ? ORDER BY id", c.id),
    });
  }
  return items;
}
export async function decideClaim(admin, claimId, approve, noteRaw) {
  const note = String(noteRaw ?? "").normalize("NFC").trim().slice(0, 500);
  if (!approve && note.length < 3) throw new HttpError(400, "Cần ghi lý do từ chối để sinh viên biết cần bổ sung gì", { note: "Cần ghi lý do từ chối." });
  const c = await get("SELECT * FROM student_code_claims WHERE id = ?", Number(claimId) || 0);
  if (!c || ["Nháp", "Đã hủy"].includes(c.status)) throw new HttpError(404, "Không tìm thấy báo cáo này");
  const holder = await tx(async () => {
    const held = await holderOf(c.student_code);
    const r = await run(
      "UPDATE student_code_claims SET status = ?, decision_note = ?, previous_holder_id = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ? AND status = 'Chờ duyệt'",
      approve ? "Chấp nhận" : "Từ chối", note || null, held?.user_id ?? null, admin.id, now(), now(), c.id,
    );
    if (!Number(r.changes)) throw new HttpError(409, "Báo cáo này đã được xử lý");
    if (approve) {
      if (held) await run("DELETE FROM student_identities WHERE id = ?", held.id);
      await insert("student_identities", { user_id: c.user_id, student_code: c.student_code, source: "Quản trị viên duyệt" });
    }
    return held;
  });
  await removeFiles(c.id); // the pictures did their job
  const before = { student_code: c.student_code, holder_user_id: holder?.user_id ?? null };
  await audit(admin, approve ? "chấp nhận báo cáo trùng MSSV" : "từ chối báo cáo trùng MSSV", "student_code_claims", c.id, before, { ...before, ...(approve ? { holder_user_id: c.user_id } : {}), note });
  if (!approve) return notify(c.user_id, `Báo cáo trùng MSSV ${c.student_code} bị từ chối`, note, "/khai-bao-mssv");
  await notify(c.user_id, `MSSV ${c.student_code} đã được xác nhận cho bạn`, "Bạn có thể tạo đồ án ngay.", "/do-an-cua-toi");
  if (holder) await notify(holder.user_id, `MSSV ${c.student_code} đã chuyển sang tài khoản khác`, "Các đồ án cũ vẫn giữ nguyên. Hãy khai báo lại MSSV đúng của bạn, hoặc gửi báo cáo kèm thẻ sinh viên nếu đây là nhầm lẫn.", "/khai-bao-mssv");
}
/** path of a picture, for its owner or an admin */
export async function openFile(user, fileId) {
  const f = await get("SELECT f.file_name, f.claim_id, c.user_id FROM student_claim_files f JOIN student_code_claims c ON c.id = f.claim_id WHERE f.id = ?", Number(fileId) || 0);
  if (!f || (user.role !== ADMIN && f.user_id !== user.id)) throw new HttpError(404, "Không tìm thấy ảnh này");
  if (user.role === ADMIN) await audit(user, "xem minh chứng MSSV", "student_code_claims", f.claim_id);
  return evidencePath(f.file_name);
}
