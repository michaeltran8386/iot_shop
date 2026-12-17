// /api/v1/student/* (declare the MSSV, report a duplicate) and /api/v1/admin/student-claims (decide)
import express, { Router } from "express";
import { requireRole } from "./auth.js";
import { HttpError, h } from "./errors.js";
import { STUDENT, addFile, cancelClaim, decideClaim, declareCode, dropFile, listClaims, openClaim, openFile, studentInfo, submitClaim } from "./student-identity.js";
import { kind } from "./uploads.js";

export const student = Router();
const onlyStudent = requireRole(STUDENT);
const onlyAdmin = requireRole("Quản trị viên");
const answer = async (req, res, status = 200) => res.status(status).json({ student: await studentInfo(req.user) });

/** trying codes one by one would show which ones are in use: 10 tries per account and hour */
const tries = new Map();
function limit(userId) {
  const t = tries.get(userId);
  const cur = t && t.until > Date.now() ? t : { n: 0, until: Date.now() + 3600e3 };
  if (cur.n >= 10) throw new HttpError(429, "Bạn đã thử quá nhiều MSSV, vui lòng quay lại sau 1 giờ");
  tries.set(userId, { ...cur, n: cur.n + 1 });
}

student.get("/student/identity", onlyStudent, h((req, res) => answer(req, res)));
student.post("/student/code", onlyStudent, h(async (req, res) => {
  limit(req.user.id);
  await declareCode(req.user, req.body?.student_code);
  await answer(req, res, 201);
}));
student.post("/student/claims", onlyStudent, h(async (req, res) => {
  limit(req.user.id);
  await openClaim(req.user, req.body?.student_code);
  await answer(req, res, 201);
}));
student.post("/student/claims/:id/files", onlyStudent, express.raw({ type: () => true, limit: "8mb" }), h(async (req, res) => {
  const ext = Buffer.isBuffer(req.body) && req.body.length > 12 ? kind(req.body) : null;
  if (!["png", "jpg", "webp"].includes(String(ext))) throw new HttpError(400, "Chỉ nhận ảnh PNG, JPG hoặc WebP");
  await addFile(req.user, req.params.id, String(req.query.kind ?? ""), ext, req.body);
  await answer(req, res, 201);
}));
student.delete("/student/claims/:id/files/:fileId", onlyStudent, h(async (req, res) => {
  await dropFile(req.user, req.params.id, req.params.fileId);
  await answer(req, res);
}));
student.post("/student/claims/:id/submit", onlyStudent, h(async (req, res) => {
  await submitClaim(req.user, req.params.id, req.body?.reason);
  await answer(req, res);
}));
student.post("/student/claims/:id/cancel", onlyStudent, h(async (req, res) => {
  await cancelClaim(req.user, req.params.id);
  await answer(req, res);
}));
student.get("/student/claim-files/:id", h(async (req, res) => {
  const file = await openFile(req.user, req.params.id);
  res.set("Cache-Control", "private, no-store");
  await new Promise((ok, no) => {
    res.sendFile(file, { cacheControl: false, dotfiles: "allow" }, (e) => (e ? no(new HttpError(404, "Không tìm thấy ảnh này")) : ok(null)));
  });
}));

student.get("/admin/student-claims", onlyAdmin, h(async (req, res) => {
  res.json({ items: await listClaims(req.query.done === "1") });
}));
student.post("/admin/student-claims/:id/decision", onlyAdmin, h(async (req, res) => {
  if (!["approve", "reject"].includes(req.body?.decision)) throw new HttpError(400, "Quyết định không hợp lệ");
  await decideClaim(req.user, req.params.id, req.body.decision === "approve", req.body?.note);
  res.json({ ok: true });
}));
