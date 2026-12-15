#!/usr/bin/env node
/**
 * validate-srs-doc.mjs
 * Zero-dependency quality gate for SRS, NFR, Business Rules, RTM, and Functional Test Case (.md) documents.
 * Enforces Wiegers Ch 11/14/17/29 & SWE Test Case standards:
 * - Unique IDs across FR-XX, NFR-XX, BR-XX, CON-XX, TC-XX
 * - Active obligation modal ('shall' / 'phải') & zero fuzzy words on FR-XX
 * - Quantitative threshold / metric presence on NFR-XX (no '[...]' placeholders)
 * - Complete 4-field structure on TC-XX (Objective, Precondition, Step/Steps, Expected)
 * - Optional bidirectional RTM check (--require-rtm): every FR/NFR traces to >=1 TC-XX
 */

import fs from "node:fs";
import path from "node:path";

const FUZZY_WORDS_RE =
  /(?:^|[\s(*"'])((?:and\/or)|fast|quick|quickly|easy|easily|user-friendly|intuitive|robust|flexible|seamless|adequate|sufficient|several|etc\.|nhanh\s+chóng|dễ\s+dàng|dễ\s+sử\s+dụng|thân\s+thiện|linh\s+hoạt|mượt\s+mà|hợp\s+lý|v\.v\.)(?=$|[\s.,;:!?)*"'])/i;

const QUANT_METRIC_RE =
  /(\d+(?:\.\d+)?\s*(?:ms|s|sec|seconds|giây|phút|minutes|h|hours|giờ|days|ngày|%|px|kb|mb|gb|tb|rps|req\/s|ccu|users|concurrent|kloc|commits|clicks|digits|bits|người|lượt|bản ghi|records)|\bHTTP\s*[1-5]\d\d\b|\b(?:p50|p95|p99|RPO|RTO|MTTF|MTTR|BCrypt|AES-\d+|TLS\s*1\.\d|RBAC)\b|(?:>=|<=|≥|≤|>|<|=)\s*\d+)/i;

const PLACEHOLDER_RE = /(\[\.{2,}\]|\[TBD[^\]]*\]|<TBD>|TODO:)/i;
const BR_TYPES_RE =
  /(?:^|[\s(|*`])(Fact|Constraint|Action\s+Enabler|Inference|Computation|Sự\s+kiện|Ràng\s+buộc|Kích\s+hoạt|Suy\s+diễn|Tính\s+toán)(?=$|[\s)|*`,.;:])/i;

function scanDocument(markdown, options) {
  const lines = markdown.split(/\r?\n/);
  const errors = [];
  const warnings = [];

  const frIds = new Map();
  const nfrIds = new Map();
  const brIds = new Map();
  const tcBlocks = [];

  // Check unfilled placeholders globally
  lines.forEach((line, i) => {
    const pm = PLACEHOLDER_RE.exec(line);
    if (pm) {
      const msg = `Line ${i + 1}: Unfilled placeholder '${pm[1]}' found.`;
      if (options.strict) errors.push(msg);
      else warnings.push(msg);
    }
  });

  // Scan line-by-line for FR-XX, NFR-XX, BR-XX definitions (bullet or heading, not table trace cells)
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (trimmed.startsWith("|")) continue; // skip RTM / CRUD tables during definition scan

    const clean = trimmed.replace(/\*\*/g, "").replace(/`/g, "");

    // Functional Requirement definition: e.g. "- FR-1.1: ..." or "### FR-01: ..."
    const frM = /^(?:[-*•]|\d+\.|#{2,5})\s*(FR-\d+(?:\.\d+)?)\b\s*[:\-–—]?\s*(.*)$/i.exec(clean);
    if (frM) {
      const id = frM[1].toUpperCase();
      // Gather continuation lines until blank line or next item/heading
      let statement = frM[2];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() && !/^(?:[-*•]|\d+\.|#{1,6}|\|)\s/.test(lines[j].trim())) {
        statement += " " + lines[j].trim().replace(/\*\*/g, "").replace(/`/g, "");
        j++;
      }
      if (frIds.has(id)) errors.push(`[${id}] Duplicate Functional Requirement ID at line ${i + 1}.`);
      frIds.set(id, { line: i + 1, statement });

      if (!/(?:^|[\s(*"'])(?:shall|phải)(?=$|[\s.,;:!?)*"'])/i.test(statement)) {
        warnings.push(`[${id}] Line ${i + 1}: Missing explicit obligation verb 'shall' (or 'phải').`);
      }
      const fm = FUZZY_WORDS_RE.exec(statement);
      if (fm) {
        warnings.push(`[${id}] Line ${i + 1}: Contains ambiguous/fuzzy term '${fm[1]}' (Wiegers Ch 11).`);
      }
      continue;
    }

    // Non-Functional Requirement definition: "- NFR-01: ..." or "### NFR-01 ..."
    const nfrM = /^(?:[-*•]|\d+\.|#{2,5})\s*(NFR-\d+(?:\.\d+)?)\b\s*[:\-–—]?\s*(.*)$/i.exec(clean);
    if (nfrM) {
      const id = nfrM[1].toUpperCase();
      let blockText = nfrM[2];
      let j = i + 1;
      while (
        j < lines.length &&
        lines[j].trim() &&
        !/^(?:[-*•]\s*\*?\*?NFR-\d+|#{1,4}\s+(?!NFR)|#{2,5}\s*NFR-\d+)/i.test(lines[j].trim())
      ) {
        if (/^(?:[-*•]|\d+\.)\s*(?:FR-|BR-|TC-)/i.test(lines[j].trim().replace(/\*\*/g, ""))) break;
        blockText += " " + lines[j].trim().replace(/\*\*/g, "").replace(/`/g, "");
        j++;
      }
      if (nfrIds.has(id)) errors.push(`[${id}] Duplicate Non-Functional Requirement ID at line ${i + 1}.`);
      nfrIds.set(id, { line: i + 1, blockText });

      const hasPlanguage = /\bSCALE\s*:/.test(blockText) && /\bGOAL\s*:/.test(blockText);
      if (!QUANT_METRIC_RE.test(blockText) && !hasPlanguage) {
        errors.push(`[${id}] Line ${i + 1}: Non-Functional Requirement lacks a measurable metric/threshold or Planguage SCALE+GOAL.`);
      }
      const fm = FUZZY_WORDS_RE.exec(blockText);
      if (fm && !QUANT_METRIC_RE.test(blockText)) {
        warnings.push(`[${id}] Line ${i + 1}: Fuzzy qualifier '${fm[1]}' without numeric target.`);
      }
      continue;
    }

    // Business Rule definition: "- BR-01 (Constraint): ..."
    const brM = /^(?:[-*•]|\d+\.|#{2,5})\s*(BR-\d+)\b(.*)$/i.exec(clean);
    if (brM) {
      const id = brM[1].toUpperCase();
      if (brIds.has(id)) errors.push(`[${id}] Duplicate Business Rule ID at line ${i + 1}.`);
      brIds.set(id, { line: i + 1, text: brM[2] });
      if (!BR_TYPES_RE.test(brM[2])) {
        warnings.push(`[${id}] Line ${i + 1}: Consider tagging Wiegers taxonomy type (Fact | Constraint | Action Enabler | Inference | Computation).`);
      }
      continue;
    }
  }

  // Also scan BR-XX inside Markdown tables (`| BR-01 | Constraint | ... |`)
  lines.forEach((l, idx) => {
    if (!l.trim().startsWith("|")) return;
    const cells = l.split("|").map((c) => c.trim().replace(/\*\*/g, "").replace(/`/g, ""));
    if (cells[1] && /^BR-\d+$/i.test(cells[1])) {
      const id = cells[1].toUpperCase();
      if (!brIds.has(id)) {
        brIds.set(id, { line: idx + 1, text: l });
        if (!BR_TYPES_RE.test(l)) {
          warnings.push(`[${id}] Line ${idx + 1}: Missing Business Rule taxonomy type in table row.`);
        }
      }
    }
  });

  // Scan Test Case blocks (`### TC-01: ...`)
  let curTc = null;
  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i].trim().replace(/\*\*/g, "").replace(/`/g, "");
    const tcM = /^#{2,5}\s*(TC-\d+)\b\s*[:\-–—]?\s*(.*)$/i.exec(clean);
    if (tcM) {
      if (curTc) tcBlocks.push(curTc);
      curTc = { id: tcM[1].toUpperCase(), title: tcM[2], line: i + 1, body: [] };
    } else if (curTc) {
      if (/^#{1,2}\s+/.test(lines[i].trim()) && !/^#{2,5}\s*TC-\d+/i.test(clean)) {
        tcBlocks.push(curTc);
        curTc = null;
      } else {
        curTc.body.push(lines[i]);
      }
    }
  }
  if (curTc) tcBlocks.push(curTc);

  const seenTc = new Set();
  for (const tc of tcBlocks) {
    if (seenTc.has(tc.id)) errors.push(`[${tc.id}] Duplicate Test Case ID at line ${tc.line}.`);
    seenTc.add(tc.id);
    const text = tc.body.join("\n").replace(/\*\*/g, "");
    const hasObj = /(?:^|[\s\-*•(])(?:Objective|Mục\s+tiêu)\s*:/im.test(text);
    const hasPre = /(?:^|[\s\-*•(])(?:Preconditions?|Điều\s+kiện(?:\s+tiên\s+quyết)?)\s*:/im.test(text);
    const hasSteps = /(?:^|[\s\-*•(])(?:Steps?|Các\s+bước)\s*:/im.test(text);
    const hasExp = /(?:^|[\s\-*•(])(?:Expected(?:\s+Result)?|Kết\s+quả(?:\s+mong\s+đợi|\s+mong\s+muốn)?)\s*:/im.test(text);
    const missing = [];
    if (!hasObj) missing.push("Objective");
    if (!hasPre) missing.push("Precondition");
    if (!hasSteps) missing.push("Steps");
    if (!hasExp) missing.push("Expected Result");
    if (missing.length > 0) {
      errors.push(`[${tc.id}] Line ${tc.line}: Missing mandatory SWE Test Case field(s): ${missing.join(", ")}.`);
    }
  }

  if (frIds.size === 0 && nfrIds.size === 0 && tcBlocks.length === 0) {
    warnings.push("No FR-XX, NFR-XX, or TC-XX items found; verify identifier formatting if this is an SRS or Test doc.");
  }

  // Optional RTM completeness check (`--require-rtm`)
  if (options.requireRtm) {
    const tableLines = lines.filter((l) => l.trim().startsWith("|")).join("\n");
    for (const id of [...frIds.keys(), ...nfrIds.keys()]) {
      const rowRe = new RegExp(`\\|[^\\n]*\\b${id.replace(".", "\\.")}\\b[^\\n]*\\|`, "i");
      const m = rowRe.exec(tableLines);
      if (!m) {
        errors.push(`[RTM] Requirement '${id}' is missing from the Requirements Traceability Matrix.`);
      } else if (!/\bTC-\d+\b/i.test(m[0])) {
        errors.push(`[RTM] Requirement '${id}' appears in table but has no linked Test Case (TC-XX).`);
      }
    }
  }

  return {
    file: null,
    counts: {
      FR: frIds.size,
      NFR: nfrIds.size,
      BR: brIds.size,
      TC: tcBlocks.length,
    },
    errors,
    warnings,
  };
}

function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const files = args.filter((a) => !a.startsWith("--"));

  if (files.length === 0) {
    console.error("Usage: node validate-srs-doc.mjs <doc.md> [--require-rtm] [--strict] [--json]");
    process.exit(2);
  }

  const options = {
    requireRtm: flags.has("--require-rtm"),
    strict: flags.has("--strict"),
    json: flags.has("--json"),
  };

  let failed = false;
  const results = [];

  for (const f of files) {
    if (!fs.existsSync(f)) {
      console.error(`[ERROR] File not found: ${f}`);
      failed = true;
      continue;
    }
    const raw = fs.readFileSync(f, "utf8");
    const res = scanDocument(raw, options);
    res.file = path.resolve(f);
    results.push(res);
    if (res.errors.length > 0 || (options.strict && res.warnings.length > 0)) {
      failed = true;
    }
  }

  if (options.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      console.log(`File: ${r.file} [FR=${r.counts.FR}, NFR=${r.counts.NFR}, BR=${r.counts.BR}, TC=${r.counts.TC}]`);
      for (const w of r.warnings) console.warn(`  [WARN] ${w}`);
      for (const e of r.errors) console.error(`  [ERROR] ${e}`);
      if (r.errors.length === 0) console.log(`  PASS (${r.warnings.length} warning(s))`);
    }
  }

  process.exit(failed ? 1 : 0);
}

main();
