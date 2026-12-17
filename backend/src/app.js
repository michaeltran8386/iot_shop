import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { changesSince } from "./audit.js";
import { auth, requireUser } from "./auth.js";
import { crud } from "./crud.js";
import { HttpError, errorHandler, h } from "./errors.js";
import { reports } from "./reports.js";
import { routes } from "./routes.js";
import { student } from "./student-routes.js";
import { getSiteTheme } from "./theme-service.js";
import { UPLOAD_DIR, uploads } from "./uploads.js";

export const app = express();
app.disable("x-powered-by");
// Referrer-Policy: the Google sign-in button needs our origin (never the path, which may hold a reset token)
app.use((_req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "SAMEORIGIN" });
  next();
});
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/theme", h(async (_req, res) => res.json(await getSiteTheme())));
app.use("/uploads", express.static(UPLOAD_DIR, { index: false, maxAge: "1h" }));
app.use("/api/uploads", requireUser, uploads);
app.use(express.json({ limit: "200kb" }));
app.use("/api/auth", auth);
app.use("/api", requireUser);
// open screens ask every few seconds which tables changed, then reload only those
app.get("/api/changes", (req, res) => res.json({ now: Date.now(), tables: changesSince(Number(req.query.since) || Date.now()) }));
app.use("/api/v1", student);
app.use("/api", routes); // your own routes win over the generic ones
app.use("/api", reports); // dashboards: reports.gen.js (kit.mjs reports)
app.use("/api", crud);
app.use("/api", (req, _res, next) => next(new HttpError(404, `Không có ${req.method} ${req.path}`)));
// one process serves the built UI too: npm --prefix frontend run build, then npm --prefix backend start
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../frontend/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/(api|uploads)\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}
app.use(errorHandler);
