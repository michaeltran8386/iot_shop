/**
 * ground.mjs — read the client's own domain documents (rules, forms, glossaries, sample sheets) so the interview
 * starts from their words instead of guesses. Used by `ba-session.mjs ground --docs <folder>`.
 *
 * Extracts, deterministically (no LLM):
 *   glossary  — "Term: definition" lines and 2-column tables headed Thuật ngữ/Term/Khái niệm
 *   rules     — sentences with phải / không được / tối đa / tối thiểu / bắt buộc / must / only (+ a number or a hard verb)
 *   entities  — tables with ≥ 4 header cells (and CSV/TSV headers) → record kinds with real field names,
 *               written to docs/domain-fields.json; fields.mjs / ux.mjs prefer them over the built-in bank
 */
import fs from "node:fs";
import path from "node:path";

export const fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/\s+/g, " ").trim();
const DOC_EXT = /\.(md|markdown|txt|csv|tsv)$/i;
const RULE_RE = /(^|[^\p{L}])(phải|không được|tối đa|tối thiểu|bắt buộc|chỉ được|chỉ khi|trước khi|sau khi|must|only|at most|at least|no later than)([^\p{L}]|$)/iu;
const HARD_RE = /(không được|bắt buộc|must|cấm|không cho phép|trước khi|sau khi|before|after)/i;
const NOT_TERM = /^(buoc|step|luu y|note|vi du|vd|ngay|date|tac gia|author|version|phien ban|muc|phan|chuong|bang|hinh|trang|page|lien he|email|sdt|dien thoai|dia chi|http|https)\b/;
const GLOSS_HEAD = /thuat ngu|khai niem|tu viet tat|term|glossary|definition|dinh nghia/;

export function listDocs(dir, depth = 0, out = []) {
  if (!fs.existsSync(dir) || depth > 2) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listDocs(p, depth + 1, out);
    else if (DOC_EXT.test(e.name) && fs.statSync(p).size < 1_000_000) out.push(p);
  }
  return out.sort();
}

const cells = (line, sep) => (sep === "|" ? line.trim().replace(/^\||\|$/g, "").split("|") : line.split(sep)).map((c) => c.trim().replace(/^\*\*|\*\*$/g, "").replace(/^"|"$/g, ""));
const isSep = (row) => row.every((c) => /^:?-{2,}:?$/.test(c));

/** type + required guess for a column header → "Nhãn (kiểu, bắt buộc|tùy chọn)" */
export function fieldLabel(name, i) {
  const f = ` ${fold(name).replace(/[^a-z0-9%]+/g, " ")} `;
  // whole words only: "Giống" is not "giờ", "Phiếu" is not "phí"
  const w = (alts) => new RegExp(` (${alts}) `).test(f);
  const type = w("ngay|date|han|thoi han|sinh nhat|deadline") ? "ngày"
    : w("gio|time|ca lam|khung gio") ? "giờ"
    : w("email|e mail") ? "email"
    : w("dien thoai|sdt|phone") ? "điện thoại"
    : w("gia|tien|phi|chi phi|amount|price|cost|luong|thanh tien|vnd") ? "tiền"
    : w("so|so luong|sl|tuoi|can nang|kg|cm|chieu cao|diem|qty|count|tong|%|ty le") ? "số"
    : w("trang thai|status|loai|type|muc do|hang|cap|gioi tinh|giong") ? "chọn"
    : w("ghi chu|mo ta|note|description|nhan xet|chan doan|di ung") ? "ghi chú"
    : w("anh|hinh|photo|image") ? "ảnh"
    : w("tep|file|dinh kem") ? "tệp"
    : "văn bản";
  const req = i < 3 || /^ (ma|id|ten|ho ten) /.test(f) ? "bắt buộc" : "tùy chọn";
  return `${name} (${type}, ${req})`;
}

export function groundDocs(dir, { maxRules = 20, maxTerms = 40 } = {}) {
  const sources = listDocs(dir);
  const glossary = [];
  const rules = [];
  const entities = {};
  const seenTerm = new Set();
  const seenRule = new Set();
  const addTerm = (term, def, source) => {
    const t = term.trim().replace(/[*_`]/g, "");
    const k = fold(t);
    if (!t || seenTerm.has(k) || t.split(/\s+/).length > 6 || NOT_TERM.test(k) || /^\d/.test(k) || def.trim().split(/\s+/).length < 3) return;
    seenTerm.add(k);
    if (glossary.length < maxTerms) glossary.push({ term: t, definition: def.trim().replace(/\s+/g, " ").slice(0, 200), source });
  };
  const addEntity = (label, headers, source) => {
    const fields = headers.map((h) => h.trim()).filter((h) => h && !/^(stt|#|no\.?|tt)$/i.test(h));
    if (fields.length < 4) return;
    const id = `doc-${fold(label).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "record"}`;
    if (entities[id]) return;
    entities[id] = { label_vi: label, match: [fold(label)], min_fields: Math.min(6, fields.length), core: fields.slice(0, 2).map(fold), fields: fields.map(fieldLabel), columns: fields.slice(0, 5), source };
  };
  for (const file of sources) {
    const rel = path.relative(process.cwd(), file).split(path.sep).join("/");
    const text = fs.readFileSync(file, "utf8").replace(/^﻿/, "");
    const base = path.basename(file).replace(DOC_EXT, "").replace(/[-_]+/g, " ");
    if (/\.(csv|tsv)$/i.test(file)) {
      const first = text.split(/\r?\n/).find((l) => l.trim());
      if (first) addEntity(base, cells(first, /\.tsv$/i.test(file) ? "\t" : first.includes(";") ? ";" : ","), rel);
      continue;
    }
    const lines = text.split(/\r?\n/);
    let heading = base;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const h = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
      if (h) {
        heading = h[1].replace(/^\d+(\.\d+)*[.)]?\s*/, "").trim();
        continue;
      }
      if (/^\s*\|/.test(line)) {
        const block = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) block.push(cells(lines[i++], "|"));
        i--;
        const [head, ...body] = block;
        const rows = body.filter((r) => !isSep(r));
        if (GLOSS_HEAD.test(fold(head.join(" "))) && head.length <= 3) for (const r of rows) addTerm(r[0] ?? "", r[1] ?? "", rel);
        else addEntity(heading, head, rel);
        continue;
      }
      const g = line.match(/^\s*(?:[-*+]\s+)?\*{0,2}([^:*\n]{2,48}?)\*{0,2}\s*(?::|\s[–—-]\s)\s*(.{12,})$/);
      if (g && !RULE_RE.test(g[1])) addTerm(g[1], g[2], rel);
      const body = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").trim();
      if (body.length >= 15 && body.length <= 300 && RULE_RE.test(body) && (/\d/.test(body) || HARD_RE.test(body))) {
        const k = fold(body);
        if (!seenRule.has(k) && rules.length < maxRules) {
          seenRule.add(k);
          rules.push({ text: body, source: rel });
        }
      }
    }
  }
  return { sources: sources.map((f) => path.relative(process.cwd(), f).split(path.sep).join("/")), glossary, rules, entities };
}
