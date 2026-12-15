#!/usr/bin/env node
/**
 * ba-session.mjs — staged BA interview: main flows → constraints → business rules → synthesis → (user confirms) → spec.
 *   node ba-session.mjs init   --topic TOPIC.txt [--out docs/ba-session.json]       # draft flows + question pool for 3 rounds
 *   node ba-session.mjs ask    --session docs/ba-session.json --round 1|2|3 [--max 5] # print the next round message for the user
 *   node ba-session.mjs ground --session docs/ba-session.json --docs <folder> [--fields docs/domain-fields.json]
 *        client documents → glossary + rule questions (round 3) + record kinds the UX/ERD steps reuse
 *   node ba-session.mjs answer --session docs/ba-session.json --id Q-03 --text "…" [--assumed]
 *        "không biết / tùy bạn" → default, ASSUMED; a new role or "tùy/phụ thuộc" opens a follow-up question (≤ 6)
 *   node ba-session.mjs assume-rest --session … --round N                           # user skipped the rest → defaults, status assumed
 *   node ba-session.mjs reconfirm --session … [--user-said "…"]                       # every answer was a default → 3 key assumptions re-asked before the brief
 *   node ba-session.mjs add    --session … --kind flow|constraint|rule --json '{…}'|file.json  # upsert F-xx / C-xx / BR-xx (ids auto)
 *   node ba-session.mjs merge  --session … --into F-01 --from F-05,F-06              # fold small flows into one (their T-xx move along)
 * init lists every topic feature as T-xx (no cap; Excel/TSV paste, "+" bullets, role headings, "Flow N … (REQUIRED)");
 * check fails until each T-xx is in a kept flow or a scope-out constraint ("covers"), every topic role has a flow,
 * and — with several roles / login — an 'accounts' constraint says who creates accounts (mode).
 *   node ba-session.mjs brief  --session docs/ba-session.json [--out docs/ba-brief.md] [--decisions docs/decisions.md]
 *   node ba-session.mjs check  --session docs/ba-session.json [--require-confirmed]   # gate before writing spec/docs
 *   node ba-session.mjs confirm --session … --by-user                                # only after the user approved the brief in chat
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
let stackPhrase = () => null;
try {
  ({ stackPhrase } = await import("../../project-router/scripts/product.mjs"));
} catch {
  // Standalone repo CI does not bundle project-router; fallback avoids init crash while keeping check intact
}
import { groundDocs } from "./ground.mjs";
import { draftRules, familyLabel, ruleFamilies } from "./rule-families.mjs";

export { ruleFamilies };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BANKS = path.resolve(HERE, "../../clarify/references/question-bank");
const ROUND_NAME = { 1: "Luồng chính", 2: "Ràng buộc", 3: "Nghiệp vụ" };
const FEATURE_RE = /(cho phép|có thể|được phép|\bđược\b|muốn|cần|quản lý|xem|tạo|thêm|sửa|xóa|đặt|tìm|thanh toán|đăng ký|đăng nhập|xuất|nhập|gửi|theo dõi|báo cáo|thống kê|duyệt|hủy|chỉnh sửa|đề xuất)/i;
const ROLES = ["quản trị viên", "khách hàng", "nhân viên lễ tân", "nhân viên", "quản lý", "giáo viên", "giảng viên", "học sinh", "sinh viên", "phụ huynh", "bác sĩ", "bệnh nhân", "thủ thư", "độc giả", "người bán", "người mua", "chủ sân", "thành viên", "admin", "product owner", "ba"];

const CONSTRAINT_QS = [
  { cat: "platform", q: "Ứng dụng chạy trên nền tảng nào (web, mobile, desktop)? Có bắt buộc công nghệ cụ thể không?", d: (t) => (/react|node|vue|flutter|spring|\.net/i.exec(t)?.[0] ? `Theo đề: ${/(?:công nghệ[^:\n]*:\s*)([^\n]+)/i.exec(t)?.[1] ?? /react|node|vue|flutter|spring|\.net/i.exec(t)[0]}` : "Web responsive, React + Node.js") },
  { cat: "users", q: "Có bao nhiêu người dùng, cần đăng nhập/phân quyền theo vai trò không?", d: (t, roles = []) => (roles.length >= 2 ? `≤ 100 người dùng; có đăng nhập, phân quyền theo ${roles.length} vai trò (${roles.map((r) => r.name).join(", ")})` : "≤ 50 người dùng; không đăng nhập ở bản MVP") },
  { cat: "accounts", q: "Tài khoản được tạo thế nào: người dùng tự đăng ký, quản lý tạo/mời theo vai trò, hay đăng nhập Google/SSO? Có cần quên mật khẩu không?", d: (t, roles = []) => accountDefault(roles) },
  { cat: "data", q: "Dữ liệu lưu ở đâu, quy mô bao nhiêu, có dữ liệu nhạy cảm (cá nhân, tiền) không?", d: () => "SQLite/PostgreSQL, ≤ 10.000 bản ghi, không lưu dữ liệu nhạy cảm" },
  { cat: "integration", q: "Có tích hợp hệ thống ngoài nào (AI/LLM, thanh toán, email, SSO, API bên thứ ba)?", d: (t) => (/\b(ai|llm|gemini|openai|claude)\b/i.test(t) ? "Có: một LLM API (cần chọn nhà cung cấp) + chế độ Mock offline" : "Không tích hợp ngoài ở MVP") },
  { cat: "nfr", q: "Yêu cầu về tốc độ, độ ổn định, bảo mật tối thiểu là gì?", d: () => "Thao tác thường p95 ≤ 1 s; tác vụ AI ≤ 60 s; khóa bí mật chỉ ở server" },
  { cat: "team", q: "Làm một mình hay theo nhóm? Nếu nhóm: mỗi người tên, GitHub, kỹ năng (frontend/backend/db/ai/test/docs), số điểm mỗi sprint (→ team.json). Thời hạn, mấy sprint, mốc demo?", d: () => teamDefault() },
  { cat: "scope-out", q: "Những gì chắc chắn KHÔNG làm trong phạm vi này?", d: (t) => /ngoài phạm vi[:\s]*([^\n]+)/i.exec(t)?.[1]?.trim() ?? "App mobile native, đa ngôn ngữ, tích hợp hệ thống doanh nghiệp" },
];

// ---------------------------------------------------------------- helpers
// team size comes from team.json when the user already wrote one; otherwise solo is the default (router: harness L3, no team-planning)
function teamDefault() {
  try {
    const m = JSON.parse(fs.readFileSync(path.resolve("team.json"), "utf8")).members ?? [];
    if (m.length > 1) return `Nhóm ${m.length} người theo team.json (${m.map((x) => x.name).join(", ")}); 3 sprint × 2 tuần, demo cuối sprint 3`;
  } catch {}
  return "Một mình (solo), 3 sprint × 2 tuần, demo cuối sprint 3 — nếu là nhóm: ghi team.json rồi chạy lại router với --team team.json";
}
const CONSUMER_RE = /khách hàng|sinh viên|học sinh|độc giả|người mua|bệnh nhân|thành viên|phụ huynh|customer|member|student|guest|buyer|patient/i;
/** internal tools (club, clinic staff…) → accounts created/invited by a manager; consumer apps → self sign-up */
function accountDefault(roles = []) {
  if (roles.length < 2) return "Một loại người dùng: tự đăng ký bằng email + mật khẩu, có quên mật khẩu (mode: self-signup)";
  const admin = roles.find((r) => /quản lý|quản trị|admin|manager/i.test(`${r.name} ${r.alias}`))?.name ?? "Quản trị";
  return roles.some((r) => CONSUMER_RE.test(`${r.name} ${r.alias}`))
    ? `Người dùng cuối tự đăng ký bằng email; tài khoản nhân viên do ${admin} tạo; có quên mật khẩu (mode: self-signup)`
    : `Không tự đăng ký: ${admin} tạo/mời tài khoản và gán vai trò; người được mời đặt mật khẩu qua email; có quên mật khẩu (mode: invite)`;
}
const pad = (n) => String(n).padStart(2, "0");
const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
const load = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const save = (f, s) => {
  fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(s, null, 2) + "\n");
};
function parseBank(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((l) => /^- ([A-Z]+-\d+) — (.+?) → (.+?) · (.+)$/.exec(l.trim()))
    .filter(Boolean)
    .map((m) => ({ ref: m[1], q: m[2], why: m[3], d: m[4] }));
}
async function domainsOf(topic) {
  try {
    const { route } = await import(new URL("../../project-router/scripts/route.mjs", import.meta.url));
    const p = route(topic, { detect: false });
    return { domains: p.domains, ai: p.ai_surface === "runtime_llm" };
  } catch {
    return { domains: [], ai: /\b(ai|llm)\b/i.test(topic) };
  }
}
const RULE_RE = /\b(phải|trước khi|sau khi|chỉ (?:được|khi)|không được|tối đa|tối thiểu|bắt buộc|must|only|before)\b/i;
const FEATURE_HEAD_RE = /chức năng|tính năng|feature|mvp|user stor|phạm vi(?! ngoài)|scope|vai trò của ai|ai role/i;
const SKIP_HEAD_RE = /ngoài phạm vi|out of scope|bàn giao|deliverable|mục tiêu|bài toán|công nghệ/i;
const META_RE = /^(phân loại|công nghệ|mức độ|độ khó|category|level|tech(nology)?|stack|deadline|thời hạn)\b[^:]*:/i;

/** Split a topic into markdown sections: [{head, lines}] (text before the first heading has head ""). */
function sections(topic) {
  const out = [{ head: "", lines: [] }];
  for (const raw of topic.replace(/\r/g, "").split("\n")) {
    const h = /^\s*#{1,6}\s+(.*)$/.exec(raw);
    if (h) out.push({ head: h[1].trim(), lines: [] });
    else out[out.length - 1].lines.push(raw);
  }
  return out;
}
const BULLET_RE = /^\s*(?:[-*•+–]|\d+[.)])\s+/;
const clean = (s) => s.replace(/^\s*(?:[-*•+–]|\d+[.)])\s*(?:\[[ xX]\]\s*)?/, "").replace(/[.;]\s*$/, "").replace(/\s+/g, " ").trim();
const FLOW_LINE_RE = /^\s*(?:flow|luồng)\s*\d+\s*(\([^)]*\))?\s*[:.\-–]\s*(.+)$/i;
const REQUIRED_RE = /\(\s*(?:required|bắt buộc|must)\s*\)|\b(?:required|bắt buộc)\b/i;

/**
 * Topics pasted from Excel/Google Sheets arrive as tab-separated, quoted cells ("a""b" escapes, newlines inside cells).
 * Turn them into plain text: first cell → "# title", every other cell → its own paragraph block.
 */
export function normalizeTopic(raw) {
  let t = String(raw).replace(/\r/g, "").replace(/^﻿/, "");
  if (/\t/.test(t) && /(^|\t)"/.test(t)) {
    const cells = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) {
        if (c === '"' && t[i + 1] === '"') (cur += '"'), i++;
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"' && cur.trim() === "") (q = true), (cur = "");
      else if (c === "\t" || c === "\n") cells.push(cur), (cur = "");
      else cur += c;
    }
    cells.push(cur);
    const parts = cells.map((x) => x.trim()).filter(Boolean);
    if (parts.length) t = [`# ${parts[0].replace(/\n+/g, " — ")}`, ...parts.slice(1)].join("\n\n");
  }
  return t;
}

/** "Head Trainer (Huấn luyện viên Trưởng)" → { name: "Head Trainer", alias: "Huấn luyện viên Trưởng" } when it heads a bullet list */
function roleHeading(line) {
  const s = line.trim().replace(/[:：]\s*$/, "");
  if (!s || s.length > 80 || BULLET_RE.test(line) || /^#/.test(s) || FEATURE_HEAD_RE.test(s) || SKIP_HEAD_RE.test(s) || META_RE.test(s) || /[.!?]$/.test(s)) return null;
  const m = /^([^()]+?)\s*\(([^)]+)\)\s*$/.exec(s);
  const name = (m ? m[1] : s).trim();
  if (name.split(/\s+/).length > 6) return null;
  return { name, alias: m ? m[2].trim() : "" };
}

/**
 * Every feature the topic asks for (T-xx), so that nothing is silently dropped. Sources, in order:
 * bullets (- * • + –, numbered) with the role heading above them, "Flow N: … (REQUIRED)" lines, and — for
 * markdown feature sections without bullets — feature-like sentences. Skipped: out-of-scope / deliverable /
 * technology sections and meta lines ("Công nghệ gợi ý: …").
 */
export function extractFeatures(rawTopic) {
  const topic = normalizeTopic(rawTopic);
  const secs = sections(topic);
  const features = [];
  const roles = [];
  const addRole = (r) => r && !roles.some((x) => fold(x.name) === fold(r.name)) && roles.push(r);
  const seen = new Set();
  const push = (text, extra) => {
    const t = clean(text).replace(REQUIRED_RE, "").replace(/\(\s*\)/g, "").trim();
    if (t.length < 6 || META_RE.test(t) || seen.has(fold(t))) return;
    seen.add(fold(t));
    features.push({ id: `T-${pad(features.length + 1)}`, text: t, role: "", required: false, kind: "feature", ...extra });
  };
  const scan = (sec) => {
    let ctx = null;
    const lines = sec.lines;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim()) continue;
      const fl = FLOW_LINE_RE.exec(l);
      if (fl) {
        push(fl[2], { kind: "flow", required: REQUIRED_RE.test(`${fl[1] ?? ""} ${fl[2]}`) && !/optional|tùy chọn/i.test(fl[1] ?? "") });
        continue;
      }
      if (BULLET_RE.test(l)) {
        const text = clean(l);
        const named = ROLES.find((r) => new RegExp(`(^|\\s)${r}(\\s|$)`, "i").test(text));
        push(text, { role: ctx?.name ?? (named ? named[0].toUpperCase() + named.slice(1) : "") });
        continue;
      }
      const next = lines.slice(i + 1).find((x) => x.trim());
      const rh = next && BULLET_RE.test(next) ? roleHeading(l) : null;
      if (rh) {
        ctx = rh;
        addRole(rh);
      } else ctx = null;
    }
  };
  const featureSecs = secs.slice(1).filter((s) => FEATURE_HEAD_RE.test(s.head) && !SKIP_HEAD_RE.test(s.head));
  for (const s of featureSecs) {
    const before = features.length;
    scan(s);
    if (features.length === before) for (const x of s.lines.join(" ").split(/(?<=[.!?])\s+/).map(clean)) if (x.length > 8 && FEATURE_RE.test(x) && !RULE_RE.test(x)) push(x);
  }
  if (!features.length) for (const s of secs.filter((x) => !SKIP_HEAD_RE.test(x.head))) scan(s);
  if (!features.length)
    for (const x of secs.filter((s) => !SKIP_HEAD_RE.test(s.head)).flatMap((s) => s.lines.join(" ").split(/(?<=[.!?])\s+|\s+-\s+/)).map(clean))
      if (x.length > 8 && FEATURE_RE.test(x) && !RULE_RE.test(x)) push(x);
  // roles named inside features (thủ thư, độc giả…) count too
  for (const f of features) if (f.role) addRole({ name: f.role, alias: "" });
  return { topic, features, roles };
}

/** One draft flow per feature (no cap): the interview merges small ones (merge) or moves them out of scope — never silently. */
function draftFlows(rawTopic) {
  const { topic, features, roles } = extractFeatures(rawTopic);
  const flows = features.map((f, i) => ({ id: `F-${pad(i + 1)}`, name: f.text.slice(0, 90), actor: f.role || "", trigger: "", steps: [], outcome: "", alternatives: [], status: "draft", source: f.text, covers: [f.id], ...(f.required ? { required: true } : {}) }));
  const secs = sections(topic);
  const ruleCandidates = [...new Set(secs.flatMap((s) => s.lines.join(" ").split(/(?<=[.!?])\s+/)).map(clean).filter((s) => s.length > 8 && RULE_RE.test(s)))].slice(0, 6);
  return { flows, ruleCandidates, features, roles, topic };
}

const ACCOUNT_MODES = ["self-signup", "invite", "sso", "none"];
/** a flow that only shows data: it needs no failure path of its own */
export const isViewOnly = (f) => /^(xem|theo doi|nhan bao cao|tra cuu|hien thi|view|see)\b/.test(fold(f.name ?? "")) && !/(xac nhan|dang ky|ghi|lap|cap nhat|tao|gui|duyet|dat|sua|xoa)/.test(fold(f.name ?? ""));
const activeFlows = (s) => s.flows.filter((f) => !["dropped", "merged"].includes(f.status));
/** does the project need accounts? several roles, or the users answer mentions login */
function needsAccounts(s) {
  const users = s.constraints.find((c) => c.category === "users")?.statement ?? "";
  const roles = (s.roles ?? []).length || new Set(activeFlows(s).map((f) => fold(f.actor || "")).filter((a) => a && a !== "he thong")).size;
  return roles >= 2 || (/đăng nhập|login|tài khoản|phân quyền/i.test(users) && !/không (?:cần )?đăng nhập/i.test(users));
}
/** topic coverage: every T-xx sits in a kept flow or in an out-of-scope constraint; every topic role has a flow */
export function coverage(s) {
  if (!Array.isArray(s.features) || !s.features.length) return { errors: [], kept: [], out: [], missing: [] };
  const kept = new Set(activeFlows(s).flatMap((f) => f.covers ?? []));
  const outC = s.constraints.filter((c) => c.category === "scope-out");
  const out = new Set(outC.flatMap((c) => c.covers ?? []));
  const errors = [];
  const missing = s.features.filter((t) => !kept.has(t.id) && !out.has(t.id));
  for (const t of missing.slice(0, 10))
    errors.push(`flows: ${t.id} '${t.text.slice(0, 60)}'${t.role ? ` (${t.role})` : ""} is in the topic but in no flow — merge it into a flow (merge --into F-xx --from F-yy) or record it out of scope: add --kind constraint --json '{"category":"scope-out","statement":"…","covers":["${t.id}"]}' after the user agreed`);
  if (missing.length > 10) errors.push(`flows: … ${missing.length - 10} more topic features in no flow`);
  for (const t of s.features.filter((x) => x.required && out.has(x.id) && !kept.has(x.id))) errors.push(`flows: ${t.id} '${t.text.slice(0, 60)}' is REQUIRED by the topic — it cannot be out of scope`);
  const actors = activeFlows(s).map((f) => fold(f.actor || ""));
  const outText = fold(outC.map((c) => c.statement).join(" "));
  for (const r of s.roles ?? []) {
    const names = [r.name, r.alias].filter(Boolean).map(fold);
    if (!names.some((n) => actors.some((a) => a && (a.includes(n) || n.includes(a)))) && !names.some((n) => outText.includes(n)))
      errors.push(`flows: role '${r.name}' from the topic is the actor of no flow — give it its flows or name it in a scope-out constraint the user agreed to`);
  }
  return { errors, kept: s.features.filter((t) => kept.has(t.id)), out: s.features.filter((t) => out.has(t.id) && !kept.has(t.id)), missing };
}

// ---------------------------------------------------------------- commands
async function init(topicArg, out) {
  const raw = fs.existsSync(topicArg) ? fs.readFileSync(topicArg, "utf8") : topicArg;
  const { flows, ruleCandidates, features, roles, topic } = draftFlows(raw);
  const { domains, ai } = await domainsOf(topic);
  const qs = [];
  const add = (round, text, def, why = "", ref = "") => qs.push({ id: `Q-${pad(qs.length + 1)}`, round, text, default: def, why, ref, answer: null, status: "open" });
  // round 1 — main flows: confirm the draft, find the missing ones, then the happy path of the most important flow
  add(1, flows.length ? `Đề có ${features.length} chức năng${roles.length ? ` của ${roles.length} vai trò` : ""} — mình đã phác ${flows.length} luồng ở trên. Đúng chưa? Thiếu, thừa, gộp luồng nào? Chức năng nào để NGOÀI phạm vi (nói rõ, mình sẽ ghi lại)?` : "Hệ thống cần những luồng chính nào (ai làm gì để đạt mục tiêu gì)?", "Đúng, giữ đủ các chức năng của đề; gộp các việc nhỏ cùng vai trò thành một luồng", "Xác định phạm vi chức năng — không bỏ chức năng nào mà người dùng chưa đồng ý");
  add(1, "Ai là người dùng chính của từng luồng? Có vai trò nào khác (quản trị, khách, hệ thống ngoài)?", roles.length ? `Theo đề: ${roles.map((r) => r.name).join(", ")}` : flows.some((f) => f.actor) ? `Theo đề: ${[...new Set(flows.map((f) => f.actor).filter(Boolean))].join(", ")}` : "Một vai trò người dùng chính + quản trị", "Actor → use case, phân quyền");
  add(1, "Luồng quan trọng nhất diễn ra thế nào từ đầu đến cuối (bắt đầu từ đâu, các bước, kết quả cuối cùng)?", flows[0] ? `${flows[0].name}: mở màn hình → nhập → hệ thống xử lý → hiển thị kết quả` : "Mở màn hình → nhập → xử lý → kết quả", "Happy path → sequence/activity");
  add(1, "Khi nào luồng thất bại hoặc rẽ nhánh (dữ liệu sai, không đủ quyền, hệ thống ngoài lỗi)? Người dùng thấy gì?", "Báo lỗi rõ ràng, giữ nguyên dữ liệu đã nhập, cho thử lại", "Alternative/exception flows → AC tiêu cực");
  add(1, "Luồng nào là bắt buộc cho bản đầu tiên (MVP), luồng nào để sau?", "Các luồng nêu trong mục chức năng cốt lõi của đề là Must", "MoSCoW → backlog");
  // round 2 — constraints
  // the router's kickoff already asked team size / time box / AI: never ask those again
  let kick = null;
  try {
    kick = JSON.parse(fs.readFileSync(path.resolve("kickoff.json"), "utf8"));
  } catch {}
  const when = kick?.timebox ? (kick.timebox.kind === "hackathon" ? `hackathon ${kick.timebox.hours} giờ` : `${kick.timebox.weeks} tuần`) : "";
  for (const c of CONSTRAINT_QS) {
    if (c.cat === "team" && kick?.team_size === 1) {
      qs.push({ id: `Q-${pad(qs.length + 1)}`, round: 2, text: c.q, default: "Một mình", why: "Ràng buộc: team", ref: "team", kind: "kickoff", answer: `Một mình, ${when} (đã trả lời lúc bắt đầu: "${String(kick.user_said ?? "").slice(0, 80)}")`, status: "answered" });
      continue;
    }
    if (c.cat === "team" && kick?.team_size > 1) {
      add(2, `Nhóm ${kick.team_size} người, ${when} (đã trả lời lúc bắt đầu). Mỗi người: tên, GitHub, kỹ năng (frontend/backend/db/ai/test/docs), số điểm mỗi sprint (→ team.json)? Mốc demo?`, teamDefault(), "Ràng buộc: team", "team");
      continue;
    }
    // another technology in the topic: the running kit (React + Express + SQLite) only if the user gives it up
    const tech = c.cat === "platform" && stackPhrase(topic);
    if (tech) {
      add(2, `Đề nhắc tới ${tech}. Bộ skill có sẵn một khung chạy được ngay bằng React + Express + SQLite (đăng nhập, phân quyền, nhật ký, bảng lọc, form, lịch, biểu đồ, tải ảnh), giúp làm nhanh và chắc hơn. Bạn dùng khung này, hay bắt buộc ${tech} như đề?`, `Bắt buộc ${tech} như đề (không dùng khung)`, "Ràng buộc: platform — ghi \"kit\": true nếu người dùng nhận khung, false nếu giữ công nghệ của đề", "platform");
      continue;
    }
    // accounts were already decided at kickoff: no login
    if (c.cat === "accounts" && kick?.product?.addons?.accounts === false) {
      qs.push({ id: `Q-${pad(qs.length + 1)}`, round: 2, text: c.q, default: "Không cần đăng nhập", why: "Ràng buộc: accounts", ref: "accounts", kind: "kickoff", answer: "Không cần tài khoản (đã chọn lúc bắt đầu)", status: "answered" });
      continue;
    }
    if (c.cat === "integration" && kick && typeof kick.ai === "boolean") {
      add(2, c.q, kick.ai ? "Có: một LLM API (cần chọn nhà cung cấp) + chế độ Mock offline" : "Không gọi AI/LLM (đã trả lời lúc bắt đầu); không tích hợp ngoài khác ở MVP", `Ràng buộc: ${c.cat}`, c.cat);
      continue;
    }
    add(2, c.q, c.d(topic, roles), `Ràng buộc: ${c.cat}`, c.cat);
  }
  // round 3 — business rules: domain banks first, then generic lifecycle rules, then AI rules
  const bankFiles = [...domains.map((d) => (["healthcare", "hr", "finance"].includes(d) ? "regulated" : d)), ...(ai ? ["ai-feature"] : [])];
  for (const rc of ruleCandidates)
    add(3, `Đề có câu "${rc}". Quy tắc này áp dụng chính xác thế nào (ai, khi nào, ngoại lệ, vi phạm thì sao)?`, "Áp dụng đúng như câu trong đề, không có ngoại lệ", "Quy tắc nêu trong đề", "topic");
  for (const b of [...new Set(bankFiles)]) for (const q of parseBank(path.join(BANKS, `${b}.md`)).slice(0, 6)) add(3, q.q, q.d, q.why, q.ref);
  for (const ref of ["G-04", "G-05", "G-07", "G-08", "G-09"]) {
    const q = parseBank(path.join(BANKS, "generic.md")).find((x) => x.ref === ref);
    if (q) add(3, q.q, q.d, q.why, q.ref);
  }
  // the numbers each role decides with → the dashboard KPIs and the chart kinds (ui-ux-blueprint reads this answer)
  if (kick?.product?.kind !== "creative")
    add(
      3,
      "Mỗi vai trò cần nhìn con số nào để quyết định việc gì? (ví dụ: quản lý nhìn doanh thu theo tháng để quyết định khuyến mãi; nhân viên nhìn số việc chờ duyệt để biết hôm nay làm gì)",
      roles.length ? roles.slice(0, 3).map((r, i) => `${r.name}: ${i === 0 ? "số việc đang chờ và số quá hạn" : "số lượng theo trạng thái, xu hướng theo tháng"}`).join("; ") : "Quản lý: số lượng theo trạng thái và xu hướng theo tháng; người làm: số việc đang chờ",
      "Số liệu này thành KPI và biểu đồ của trang tổng quan — loại biểu đồ chọn theo dữ liệu",
      "numbers",
    );
  const constraints = kick?.product?.addons?.accounts === false ? [{ id: "C-01", category: "accounts", statement: "Không cần tài khoản: ai mở cũng dùng được (đã chọn lúc bắt đầu)", mode: "none", status: "confirmed" }] : [];
  const session = { topic_excerpt: topic.replace(/^#+\s*|^\s*[-*+]\s+/gm, "").replace(/\s+/g, " ").trim().slice(0, 300), domains, ai, round: 1, features, roles, flows, rule_candidates: ruleCandidates, constraints, rules: [], questions: qs, confirmed: false, createdAt: new Date().toISOString() };
  save(out, session);
  console.log(`✓ ${out}: ${features.length} topic features (T-xx) → ${flows.length} draft flows${roles.length ? `, roles: ${roles.map((r) => r.name).join(", ")}` : ""}${features.some((f) => f.required) ? `, REQUIRED: ${features.filter((f) => f.required).map((f) => f.id).join(", ")}` : ""}`);
  console.log(`  questions — round 1: ${qs.filter((q) => q.round === 1).length}, round 2: ${qs.filter((q) => q.round === 2).length}, round 3: ${qs.filter((q) => q.round === 3).length} (domains: ${domains.join(", ") || "-"})`);
  console.log("  Every T-xx must end in a kept flow or an out-of-scope constraint the user agreed to (check enforces it). Small features of one role: merge --into F-xx --from F-yy,F-zz.");
}

/** merge small flows into one: covers move to the target, sources stay visible as status "merged" */
function merge(file, into, from) {
  const s = load(file);
  const t = s.flows.find((f) => f.id === into);
  if (!t) throw new Error(`no flow ${into}`);
  for (const id of from) {
    const f = s.flows.find((x) => x.id === id);
    if (!f || f === t) throw new Error(`no flow ${id} to merge`);
    t.covers = [...new Set([...(t.covers ?? []), ...(f.covers ?? [])])];
    if (f.required) t.required = true;
    Object.assign(f, { status: "merged", merged_into: into });
  }
  save(file, s);
  console.log(`✓ ${from.join(", ")} → ${into} (covers ${t.covers.join(", ")})`);
}

function ask(file, round, max) {
  const s = load(file);
  // follow-ups opened by earlier answers come first: they are about what the user just said
  let proposed = s.rules.filter((r) => r.status === "draft");
  if (round === 3 && !s.questions.some((q) => q.kind === "families")) {
    for (const r of draftRules(s)) addItem(s, "rule", { ...r, status: "draft" });
    proposed = s.rules.filter((r) => r.status === "draft");
    if (proposed.length) {
      const n = s.questions.map((q) => Number(q.id.split("-")[1]) || 0).reduce((a, b) => Math.max(a, b), 0) + 1;
      s.questions.push({ id: `Q-${pad(n)}`, round: 3, kind: "families", text: "Trong các quy tắc mình đề xuất ở trên, quy tắc nào SAI với thực tế của bạn, và còn thiếu quy tắc nào?", default: "Đúng hết, dùng như đề xuất", why: "Quy tắc cốt lõi", ref: "families", answer: null, status: "open" });
    }
  }
  const rank = (q) => (q.kind === "families" ? 2 : q.kind === "followup" ? 1 : 0);
  const open = s.questions.filter((q) => q.round === round && q.status === "open").sort((a, b) => rank(b) - rank(a));
  const pick = open.slice(0, max);
  if (!pick.length) {
    console.log(`(Vòng ${round} — ${ROUND_NAME[round]}: không còn câu hỏi mở)`);
    return;
  }
  let intro = "";
  if (round === 1 && s.flows.length) {
    const act = activeFlows(s);
    const groups = new Map();
    for (const f of act) groups.set(f.actor || "Chưa rõ vai trò", [...(groups.get(f.actor || "Chưa rõ vai trò") ?? []), f]);
    const head = s.features?.length ? `\n\nĐề có **${s.features.length} chức năng**${s.roles?.length ? ` của **${s.roles.length} vai trò** (${s.roles.map((r) => r.name).join(", ")})` : ""}. Mình phác ${act.length} luồng, nhóm theo vai trò (bạn sửa giúp nếu sai):` : "\n\nMình đã đọc đề và phác ra các luồng sau (bạn sửa giúp nếu sai):";
    intro = head + [...groups].map(([r, fs]) => `\n\n_${r}_\n` + fs.map((f) => `- ${f.id} ${f.name}${f.required ? " **(đề ghi bắt buộc)**" : ""}`).join("\n")).join("");
  }
  if (round === 1 && s.grounding?.sources?.length) intro += `\n\nMình cũng đã đọc ${s.grounding.sources.length} tài liệu nghiệp vụ bạn gửi (${s.grounding.glossary.length} thuật ngữ, ${s.grounding.rules.length} quy tắc, ${s.grounding.entities.length} loại hồ sơ) — các câu hỏi dưới đây đã bỏ qua những gì tài liệu nói rõ.`;
  if (round === 3 && proposed.length) intro = `\n\nĐề chưa nói rõ ${proposed.length} nhóm quy tắc mà hệ thống thật nào cũng cần. Mình đề xuất sẵn, bạn chỉ cần sửa chỗ sai:\n\n${proposed.map((r) => `- ${r.id} _(${familyLabel(r.family)})_ ${r.statement}`).join("\n")}`;
  const L = [`**Vòng ${round}/3 — ${ROUND_NAME[round]}**${intro}`, ""];
  for (const q of pick) L.push(`${q.id}. ${q.text}\n   _Gợi ý nếu bạn chưa có ý: ${q.default}_`);
  L.push("", `Trả lời theo mã câu (ví dụ "Q-03: …"); câu nào bỏ qua mình sẽ dùng gợi ý và ghi là giả định.${open.length > pick.length ? ` (Còn ${open.length - pick.length} câu ít quan trọng hơn ở vòng này — mình sẽ dùng gợi ý nếu bạn không muốn trả lời thêm.)` : ""}`);
  s.round = round;
  save(file, s);
  console.log(L.join("\n"));
  // agent-only note on stderr (not part of the message to the user)
  if (open.length > pick.length) console.error(`\n[agent] ${open.length - pick.length} lower-priority question(s) not asked (cap ${max}). After recording the user's answers: assume-rest --round ${round} (their defaults become ASSUMED).`);
}

/** "không biết / tùy bạn / you decide" is not an answer: the recommended default is used and marked assumed */
export const UNSURE_RE = /^\s*(khong biet|chua biet|chua ro|khong chac|minh khong chac|tuy ban|ban quyet|ban chon|sao cung duoc|gi cung duoc|idk|not sure|dont know|don't know|you decide|whatever)\b/;
const DEPENDS_RE = /(^|[^a-z])(tuy truong hop|tuy theo|tuy vao|phu thuoc|it depends|depends on)([^a-z]|$)/;
const MAX_FOLLOWUPS = 6;
/** roles users mention in answers that topics rarely list (follow-up detection only; init keeps ROLES) */
const MORE_ROLES = ["kế toán", "thu ngân", "kỹ thuật viên", "y tá", "dược sĩ", "tài xế", "shipper", "giám đốc", "trưởng phòng", "điều phối viên", "huấn luyện viên", "nhà cung cấp", "đối tác", "kiểm duyệt viên", "chủ cửa hàng", "chủ nhà", "người thuê", "kho", "thủ kho", "bảo vệ", "accountant", "cashier", "manager", "driver", "supplier", "moderator"];

/**
 * Adaptive interview: an answer can open new questions (the interview "frontier").
 *  - a role the topic did not list → what does it do, who creates its account
 *  - "tùy / phụ thuộc" → the exact condition
 * At most 2 per answer and MAX_FOLLOWUPS per session, so a small model cannot loop forever.
 */
export function followUps(s, q, text) {
  const f = fold(text);
  const found = [];
  const known = (s.roles ?? []).flatMap((r) => [r.name, r.alias]).filter(Boolean).map(fold);
  const asked = new Set(s.questions.filter((x) => x.kind === "followup").map((x) => x.about));
  for (const r of [...ROLES, ...MORE_ROLES]) {
    const k = fold(r);
    if (r.length < 4 || known.some((n) => n.includes(k) || k.includes(n)) || asked.has(`role:${k}`) || found.some((x) => x.about.includes(k))) continue;
    if (new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(f)) found.push({ about: `role:${k}`, text: `Bạn vừa nhắc "${r}" — vai trò này làm gì trong hệ thống (luồng nào, xem/sửa dữ liệu gì) và ai tạo tài khoản cho họ?`, def: `"${r}" chỉ được nhắc tới, không có luồng riêng trong bản này (ghi ngoài phạm vi)` });
  }
  if (DEPENDS_RE.test(f) && !asked.has(`cond:${q.id}`)) found.push({ about: `cond:${q.id}`, text: `Ở ${q.id} bạn nói "${text.slice(0, 80)}" — cụ thể phụ thuộc điều kiện nào? (dạng: nếu … thì …, còn lại thì …)`, def: "Một mức chung cho mọi trường hợp, chưa phân biệt (ghi là giả định)" });
  const room = Math.max(0, MAX_FOLLOWUPS - asked.size);
  return found.slice(0, Math.min(2, room)).map((x, i) => ({ id: `Q-${pad(s.questions.length + i + 1)}`, round: Math.min(3, Math.max(q.round, s.round ?? 1)), text: x.text, default: x.def, why: `Hỏi nối tiếp từ ${q.id}`, ref: q.id, kind: "followup", about: x.about, answer: null, status: "open" }));
}

function answer(file, id, text, assumed) {
  const s = load(file);
  const q = s.questions.find((x) => x.id === id);
  if (!q) throw new Error(`no question ${id}`);
  const unsure = !assumed && !!text && UNSURE_RE.test(fold(text));
  q.answer = unsure || !text ? q.default : text;
  q.status = assumed || unsure ? "assumed" : "answered";
  if (unsure) q.user_said = text;
  if (q.kind === "families") settleDrafts(s, q.status === "assumed" ? "assumed" : "confirmed");
  const more = q.status === "answered" && q.kind !== "families" ? followUps(s, q, text) : [];
  s.questions.push(...more);
  save(file, s);
  console.log(`✓ ${id} → ${q.status}: ${q.answer}${unsure ? `  (người dùng nói "${text}" → dùng gợi ý, ghi là giả định)` : ""}`);
  if (q.kind === "families") console.log("  [agent] for every rule the user corrected: add --kind rule --json '{\"id\":\"BR-xx\",\"statement\":\"<their version>\"}'; a rule they rejected: {\"id\":\"BR-xx\",\"status\":\"dropped\"} + none --family <id> --reason \"…\"");
  for (const m of more) console.log(`  + ${m.id} (vòng ${m.round}, hỏi nối tiếp): ${m.text}\n    → ask it before closing round ${m.round}: ask --round ${m.round} prints it first`);
}

/** `ground --docs <folder>`: the client's documents → glossary, rule questions, record kinds (docs/domain-fields.json) */
function ground(file, dir, fieldsOut) {
  const s = load(file);
  const g = groundDocs(dir);
  if (!g.sources.length) throw new Error(`no .md/.txt/.csv/.tsv documents under ${dir}`);
  const known = new Set(s.questions.map((q) => fold(q.text)));
  let added = 0;
  // the most specific rules become round-3 questions (confirm, not invent); the rest stay listed in the brief
  for (const r of g.rules.slice(0, 5)) {
    const text = `Tài liệu ${path.basename(r.source)} ghi: "${r.text.slice(0, 160)}". Hệ thống áp dụng đúng như vậy chứ (có ngoại lệ nào không)?`;
    if (known.has(fold(text))) continue;
    s.questions.push({ id: `Q-${pad(s.questions.length + 1)}`, round: 3, text, default: "Áp dụng đúng như tài liệu, không có ngoại lệ", why: "Quy tắc trong tài liệu nghiệp vụ", ref: r.source, kind: "grounded", answer: null, status: "open" });
    added++;
  }
  s.grounding = { sources: g.sources, glossary: g.glossary, rules: g.rules, entities: Object.keys(g.entities) };
  save(file, s);
  let overlay = { entities: {} };
  try {
    overlay = JSON.parse(fs.readFileSync(fieldsOut, "utf8"));
  } catch {}
  overlay = { note: "Record kinds from the client's documents (ba-session.mjs ground). fields.mjs and ux.mjs prefer these over the built-in bank. Edit freely.", entities: { ...(overlay.entities ?? {}), ...g.entities } };
  if (Object.keys(g.entities).length) {
    fs.mkdirSync(path.dirname(fieldsOut), { recursive: true });
    fs.writeFileSync(fieldsOut, JSON.stringify(overlay, null, 2) + "\n");
  }
  console.log(`✓ grounded on ${g.sources.length} document(s): ${g.glossary.length} term(s), ${g.rules.length} rule sentence(s) (${added} → round-3 questions), ${Object.keys(g.entities).length} record kind(s)${Object.keys(g.entities).length ? ` → ${fieldsOut}` : ""}`);
  for (const [id, e] of Object.entries(g.entities)) console.log(`  ${id}: ${e.label_vi} — ${e.fields.length} fields (${e.source})`);
}

/** the user saw the proposed rules: drafts become confirmed (real answer) or assumed (defaults) */
function settleDrafts(s, status) {
  for (const r of s.rules) if (r.status === "draft") r.status = status;
}
/** Mark every still-open question of a round as assumed (its default becomes the answer). */
function assumeRest(file, round) {
  const s = load(file);
  const open = s.questions.filter((q) => q.round === round && q.status === "open");
  for (const q of open) {
    Object.assign(q, { answer: q.default, status: "assumed" });
    if (q.kind === "families") settleDrafts(s, "assumed");
  }
  save(file, s);
  console.log(`✓ round ${round}: ${open.length} question(s) → assumed (defaults)`);
}

const KINDS = {
  flow: { list: "flows", prefix: "F", need: ["name"], defaults: { actor: "", trigger: "", steps: [], outcome: "", alternatives: [], status: "confirmed", source: "user" } },
  constraint: { list: "constraints", prefix: "C", need: ["category", "statement"], defaults: { measure: "", status: "confirmed" } },
  rule: { list: "rules", prefix: "BR", need: ["flow", "statement"], defaults: { type: "Constraint", status: "confirmed" } },
};
/** Upsert a flow / constraint / rule: with "id" it merges into the existing item, without it a new id is assigned. */
export function addItem(s, kind, item) {
  const k = KINDS[kind];
  if (!k) throw new Error(`--kind must be ${Object.keys(KINDS).join("|")}`);
  const list = s[k.list];
  const cur = item.id && list.find((x) => x.id === item.id);
  if (cur) return Object.assign(cur, item);
  for (const f of k.need) if (!item[f]) throw new Error(`${kind} needs '${f}'`);
  const n = list.map((x) => Number(String(x.id).split("-")[1]) || 0).reduce((a, b) => Math.max(a, b), 0);
  const created = { id: item.id ?? `${k.prefix}-${pad(n + 1)}`, ...k.defaults, ...item };
  list.push(created);
  return created;
}

/** kept flows F-xx that the SRS never names (each needs an FR with "Origin: F-xx") */
export function untracedFlows(s, srs) {
  return activeFlows(s).map((f) => f.id).filter((id) => id && !new RegExp(`\\b${id}\\b`).test(srs));
}
/** the user accepted every default ("ok", "như bạn đề xuất"): nothing in the brief was really heard from them */
export function allAssumedGap(s) {
  const done = (s.questions ?? []).filter((q) => q.status !== "open");
  if (done.length < 5 || done.some((q) => q.status === "answered" && q.kind !== "kickoff") || s.reconfirmed?.user_said) return null;
  return `all ${done.length} answers are assumptions (every default accepted) — before the brief: node ba-session.mjs reconfirm --session <file>, send its 3 questions, then record the reply with reconfirm --user-said "<their words>"`;
}
/** the 3 assumptions that change the product most: scope (round 1), then accounts/platform (round 2), then a business rule (round 3) */
export function reconfirmPicks(s) {
  const assumed = (s.questions ?? []).filter((q) => q.status === "assumed");
  const picks = [];
  for (const r of [1, 2, 3]) {
    const q = assumed.find((x) => x.round === r && !picks.includes(x));
    if (q) picks.push(q);
  }
  for (const q of assumed) if (picks.length < 3 && !picks.includes(q)) picks.push(q);
  return picks.slice(0, 3);
}
function reconfirm(file, said) {
  const s = load(file);
  const picks = reconfirmPicks(s);
  if (said) {
    s.reconfirmed = { at: new Date().toISOString(), user_said: said, ids: picks.map((q) => q.id) };
    save(file, s);
    console.log(`✓ reconfirmed ${picks.map((q) => q.id).join(", ")} — if the user changed one, record it: answer --id Q-xx --text "…"`);
    return;
  }
  const req = activeFlows(s).filter((f) => f.required).map((f) => f.id);
  const short = (t, n = 150) => (String(t).length > n ? `${String(t).slice(0, n - 1)}…` : String(t));
  console.log([
    `Bạn đã đồng ý mọi gợi ý (${(s.questions ?? []).filter((q) => q.status === "assumed").length} câu). Trước khi chốt brief, kiểm giúp mình 3 giả định ảnh hưởng nhiều nhất:`,
    "",
    ...picks.map((q, i) => `${i + 1}. ${short(q.text)}\n   → Mình đang giả định: **${short(q.answer ?? q.default)}**`),
    "",
    `Sản phẩm sẽ có ${activeFlows(s).length} luồng${req.length ? `, trong đó ${req.length} luồng bắt buộc theo đề` : ""}. Trả lời "đúng cả 3" hoặc sửa theo số (ví dụ: "2: chỉ quản trị viên tạo tài khoản").`,
  ].join("\n"));
  console.error("[agent] send this EXACTLY, END YOUR TURN; then: reconfirm --user-said \"<their words>\" and `answer` any item they changed");
}
export function check(s, { requireConfirmed = false } = {}) {
  const errors = [];
  const warnings = [];
  if (!s.flows.length) errors.push("no main flows (F-xx) — round 1 is not done");
  errors.push(...coverage(s).errors);
  for (const f of s.flows) {
    if (f.status === "dropped" || f.status === "merged") continue;
    const miss = [!f.actor && "actor", !f.trigger && "trigger", (f.steps ?? []).length < 3 && "≥ 3 steps (who does what → what the system checks → what changes and who sees it)", !f.outcome && "outcome"].filter(Boolean);
    if (miss.length) errors.push(`${f.id} '${f.name}': missing ${miss.join(", ")}`);
    if (!(f.alternatives ?? []).length && !isViewOnly(f)) errors.push(`${f.id} '${f.name}': no alternative — say what happens when it fails (wrong data, not allowed, already taken, locked): add --kind flow --json '{"id":"${f.id}","alternatives":["<case>: <what the system does, HTTP code>"]}'`);
    if (f.status === "draft") errors.push(`${f.id}: still 'draft' — after the user answered: add --kind flow --json '{"id":"${f.id}","status":"confirmed"}' (or "assumed")`);
    if (!s.rules.some((r) => r.flow === f.id) && !f.rules_none) warnings.push(`${f.id}: no business rule recorded (add BR-xx or set rules_none: true)`);
  }
  for (const r of [1, 2, 3]) {
    const open = s.questions.filter((q) => q.round === r && q.status === "open");
    if (open.length) errors.push(`round ${r} (${ROUND_NAME[r]}): ${open.length} open question(s) — answer or mark assumed (${open.map((q) => q.id).join(", ")})`);
  }
  const cats = new Set(s.constraints.map((c) => c.category));
  for (const need of ["platform", "scope-out"]) if (!cats.has(need)) errors.push(`constraints: no '${need}' constraint (C-xx)`);
  const acc = s.constraints.find((c) => c.category === "accounts");
  if (acc && !ACCOUNT_MODES.includes(acc.mode)) errors.push(`constraints: ${acc.id} accounts needs "mode": ${ACCOUNT_MODES.join(" | ")}`);
  else if (!acc && needsAccounts(s)) errors.push(`constraints: no 'accounts' constraint — several roles/login: record who creates accounts: add --kind constraint --json '{"category":"accounts","statement":"…","mode":"invite"}' (mode: ${ACCOUNT_MODES.join(" | ")})`);
  else if (acc?.mode === "none" && needsAccounts(s)) warnings.push(`${acc.id}: mode "none" with several roles — anyone could act as any role`);
  if (s.constraints.length < 3) warnings.push(`only ${s.constraints.length} constraint(s) recorded`);
  for (const r of s.rules) if (!r.flow || !s.flows.some((f) => f.id === r.flow) && r.flow !== "*") errors.push(`${r.id}: rule must reference a flow id (or "*")`);
  const drafts = s.rules.filter((r) => r.status === "draft");
  if (drafts.length) errors.push(`rules: ${drafts.map((r) => r.id).join(", ")} are still drafts — ask round 3, then answer / assume-rest`);
  const fam = ruleFamilies(s);
  const gap = fam.need.filter((x) => !fam.have.includes(x));
  if (gap.length) errors.push(`rules: no rule about ${gap.map((x) => `${x} (${familyLabel(x)})`).join(", ")} — run ask --round 3 to get a proposal, or record why it does not apply: none --family ${gap[0]} --reason "…"`);
  const thin = activeFlows(s).filter((f) => (f.steps ?? []).length < 3).length;
  if (activeFlows(s).length > 16 && thin > 5) errors.push(`flows: ${activeFlows(s).length} flows and ${thin} of them are fragments — merge the small ones of one role into 8–14 real flows (merge --into F-xx --from F-yy,F-zz)`);
  const allAssumed = allAssumedGap(s);
  if (allAssumed) errors.push(allAssumed);
  if (requireConfirmed && s.confirmed !== true) errors.push("brief not confirmed by the user — show docs/ba-brief.md and get an explicit OK before writing spec/docs");
  return { errors, warnings };
}

function brief(s) {
  const st = { confirmed: "✔ xác nhận", answered: "✔ đã trả lời", assumed: "≈ giả định", draft: "? nháp", open: "? mở" };
  const L = [`# BA brief`, "", `> Tổng hợp từ phỏng vấn 3 vòng (luồng chính → ràng buộc → nghiệp vụ). ${s.confirmed ? "**Đã được xác nhận.**" : "**Chưa xác nhận** — vui lòng đọc và trả lời OK hoặc sửa trước khi làm spec."}`, "", `**Đề bài:** ${s.topic_excerpt}`, ""];
  if (s.features?.length) {
    const cv = coverage(s);
    L.push("## 0. Độ phủ đề", "", `Đề có **${s.features.length} chức năng**${s.roles?.length ? ` của **${s.roles.length} vai trò** (${s.roles.map((r) => r.name).join(", ")})` : ""}. Brief giữ **${cv.kept.length}**, ngoài phạm vi **${cv.out.length}**, chưa xử lý **${cv.missing.length}**.`, "");
    if (cv.out.length) L.push("**Ngoài phạm vi (bạn đã đồng ý):**", "", ...cv.out.map((t) => `- ${t.id} ${t.text}${t.role ? ` — ${t.role}` : ""}`), "");
    if (cv.missing.length) L.push("**Chưa xử lý (phải đưa vào luồng hoặc ngoài phạm vi):**", "", ...cv.missing.map((t) => `- ${t.id} ${t.text}${t.role ? ` — ${t.role}` : ""}`), "");
  }
  if (s.grounding?.sources?.length) {
    const g = s.grounding;
    L.push("## 0b. Tài liệu nghiệp vụ đã đọc", "", `Nguồn: ${g.sources.join(", ")}.`, "");
    if (g.glossary.length) L.push("| Thuật ngữ | Nghĩa | Nguồn |", "|---|---|---|", ...g.glossary.slice(0, 25).map((t) => `| ${t.term} | ${t.definition.replace(/\|/g, "/")} | ${path.basename(t.source)} |`), "");
    if (g.rules.length) L.push("**Câu quy tắc trong tài liệu** (đưa vào mục 3 khi bạn xác nhận):", "", ...g.rules.slice(0, 20).map((r) => `- ${r.text} _(${path.basename(r.source)})_`), "");
    if (g.entities.length) L.push(`**Loại hồ sơ lấy từ tài liệu** (dùng cho ERD và biểu mẫu): ${g.entities.join(", ")} — chi tiết trong docs/domain-fields.json.`, "");
  }
  L.push("## 1. Luồng chính", "", "| ID | Luồng | Actor | Kích hoạt | Các bước | Kết quả | Chức năng đề | Trạng thái |", "|---|---|---|---|---|---|---|---|");
  for (const f of activeFlows(s))
    L.push(`| ${f.id} | ${f.name}${f.required ? " (bắt buộc)" : ""} | ${f.actor || "—"} | ${f.trigger || "—"} | ${(f.steps ?? []).map((x, i) => `${i + 1}. ${x}`).join("<br>") || "—"} | ${f.outcome || "—"} | ${(f.covers ?? []).join(", ") || "—"} | ${st[f.status] ?? f.status} |`);
  const alts = s.flows.flatMap((f) => (f.alternatives ?? []).map((a) => `- ${f.id}: ${a}`));
  if (alts.length) L.push("", "**Luồng thay thế / ngoại lệ**", "", ...alts);
  L.push("", "## 2. Ràng buộc", "", "| ID | Nhóm | Ràng buộc | Đo bằng | Trạng thái |", "|---|---|---|---|---|");
  for (const c of s.constraints) L.push(`| ${c.id} | ${c.category} | ${c.statement} | ${c.measure ?? "—"} | ${st[c.status] ?? c.status ?? "—"} |`);
  L.push("", "## 3. Quy tắc nghiệp vụ", "", "| ID | Luồng | Loại | Quy tắc | Trạng thái |", "|---|---|---|---|---|");
  for (const r of s.rules) L.push(`| ${r.id} | ${r.flow} | ${r.type ?? "Constraint"} | ${r.statement} | ${st[r.status] ?? r.status ?? "—"} |`);
  const answered = s.questions.filter((q) => q.status !== "open");
  L.push("", "## 4. Câu hỏi đã làm rõ", "", "| ID | Vòng | Câu hỏi | Trả lời | |", "|---|---|---|---|---|");
  for (const q of answered) L.push(`| ${q.id} | ${q.round} | ${q.text.replace(/\|/g, "/")} | ${String(q.answer).replace(/\|/g, "/")} | ${st[q.status]} |`);
  const open = s.questions.filter((q) => q.status === "open");
  if (open.length) L.push("", "## 5. Còn mở", "", ...open.map((q) => `- ${q.id} (vòng ${q.round}): ${q.text}`));
  const assumedN = answered.filter((q) => q.status === "assumed").length + s.flows.filter((f) => f.status === "assumed").length;
  L.push("", "## Bước tiếp theo", "", `Sau khi bạn xác nhận: viết SRS/spec (requirements-agent), user story, sơ đồ use case + sequence cho từng luồng F-xx. ${assumedN} mục đang là giả định sẽ được ghi vào docs/decisions.md.`, "");
  return L.join("\n");
}

function decisionsRows(s, existing) {
  const have = new Set((existing.match(/^\| D-\d+ \| (.+?) \|/gm) ?? []).map((l) => l.split("|")[2].trim()));
  let n = (existing.match(/^\| D-(\d+)/gm) ?? []).map((l) => Number(l.slice(4))).reduce((a, b) => Math.max(a, b), 0);
  const today = new Date().toISOString().slice(0, 10);
  return s.questions
    .filter((q) => q.status !== "open" && !have.has(q.text.replace(/\|/g, "/")))
    .map((q) => `| D-${pad(++n)} | ${q.text.replace(/\|/g, "/")} | ${String(q.answer).replace(/\|/g, "/")} | ${q.status === "answered" ? "CONFIRMED" : "ASSUMED"} | ba-interview ${q.id} | ${today} |`);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
  const sessionFile = opt("--session", "docs/ba-session.json");
  if (cmd === "init") return init(opt("--topic", "TOPIC.txt"), opt("--out", "docs/ba-session.json"));
  if (cmd === "ask") return ask(sessionFile, Number(opt("--round", 1)), Number(opt("--max", 5)));
  if (cmd === "ground") return ground(sessionFile, opt("--docs", "docs/domain"), opt("--fields", "docs/domain-fields.json"));
  if (cmd === "answer") return answer(sessionFile, opt("--id"), opt("--text"), args.includes("--assumed"));
  if (cmd === "reconfirm") return reconfirm(sessionFile, opt("--user-said", ""));
  if (cmd === "none") {
    const s = load(sessionFile);
    const why = opt("--reason", "");
    if (why.trim().length < 10) throw new Error("none needs --family <id> and --reason (≥ 10 characters)");
    if (!s.families_none) s.families_none = {};
    s.families_none[opt("--family")] = why;
    save(sessionFile, s);
    return console.log(`✓ no "${opt("--family")}" rule: ${why}`);
  }
  if (cmd === "assume-rest") return assumeRest(sessionFile, Number(opt("--round", 1)));
  if (cmd === "merge") return merge(sessionFile, opt("--into"), String(opt("--from", "")).split(",").map((x) => x.trim()).filter(Boolean));
  if (cmd === "add") {
    const s = load(sessionFile);
    const raw = opt("--json");
    const items = JSON.parse(raw && fs.existsSync(raw) ? fs.readFileSync(raw, "utf8") : raw);
    const out = (Array.isArray(items) ? items : [items]).map((it) => addItem(s, opt("--kind"), it));
    save(sessionFile, s);
    for (const it of out) console.log(`✓ ${it.id} ${it.name ?? it.statement}`);
    return;
  }
  if (cmd === "confirm") {
    const s = load(sessionFile);
    const { errors } = check(s);
    if (errors.length) {
      for (const e of errors) console.error(`  [ERROR] ${e}`);
      console.error("✗ cannot confirm: the interview is incomplete");
      process.exit(1);
    }
    if (!args.includes("--by-user")) {
      console.error("✗ pass --by-user only after the user explicitly approved docs/ba-brief.md in chat");
      process.exit(2);
    }
    Object.assign(s, { confirmed: true, confirmedAt: new Date().toISOString() });
    save(sessionFile, s);
    console.log("✓ brief confirmed — regenerate it with `brief`, then continue with spec/docs");
    return;
  }
  if (cmd === "brief") {
    const s = load(sessionFile);
    const out = opt("--out", "docs/ba-brief.md");
    fs.writeFileSync(out, brief(s));
    const dec = opt("--decisions");
    if (dec) {
      const existing = fs.existsSync(dec) ? fs.readFileSync(dec, "utf8") : "| ID | Question | Decision | Status | Source | Date |\n|---|---|---|---|---|---|\n";
      const rows = decisionsRows(s, existing);
      fs.writeFileSync(dec, existing.trimEnd() + (rows.length ? "\n" + rows.join("\n") : "") + "\n");
      console.log(`  + ${rows.length} row(s) → ${dec}`);
    }
    console.log(`✓ ${out}`);
    return;
  }
  if (cmd === "check") {
    const { errors, warnings } = check(load(sessionFile), { requireConfirmed: args.includes("--require-confirmed") });
    for (const e of errors) console.error(`  [ERROR] ${e}`);
    for (const w of warnings) console.warn(`  [WARN] ${w}`);
    console.log(errors.length ? `✗ ${errors.length} error(s): finish the interview before writing spec/docs` : "✓ interview complete — ready for spec/docs");
    process.exit(errors.length ? 1 : 0);
  }
  console.error("Usage: ba-session.mjs init|ask|answer|brief|check (see header)");
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
