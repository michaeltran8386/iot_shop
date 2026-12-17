// Pictures and short videos: checked by their first bytes (not by name), random file name, 25 MB at most.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { Router } from "express";
import { DATA_DIR } from "./db.js";
import { HttpError, h } from "./errors.js";

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const at = (b, i, s) => b.subarray(i, i + s.length).toString("latin1") === s;
/** what a file really is, from its first bytes */
export function kind(b) {
  if (at(b, 0, "\x89PNG")) return "png";
  if (b[0] === 0xff && b[1] === 0xd8) return "jpg";
  if (at(b, 0, "RIFF") && at(b, 8, "WEBP")) return "webp";
  if (at(b, 0, "GIF8")) return "gif";
  if (at(b, 4, "ftyp")) return "mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (at(b, 0, "%PDF")) return "pdf";
  return null;
}
export const uploads = Router();
uploads.post("/", express.raw({ type: () => true, limit: "25mb" }), h((req, res) => {
  const ext = Buffer.isBuffer(req.body) && req.body.length > 12 ? kind(req.body) : null;
  if (!ext) throw new HttpError(400, "Chỉ nhận ảnh PNG/JPG/WebP/GIF, video MP4/WebM hoặc PDF");
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), req.body);
  res.status(201).json({ url: `/uploads/${name}`, type: ["mp4", "webm"].includes(ext) ? "video" : ext === "pdf" ? "pdf" : "image" });
}));
