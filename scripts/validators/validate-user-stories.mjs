#!/usr/bin/env node
/**
 * validate-user-stories.mjs
 * Zero-dependency linter for Markdown User Story backlog files.
 * Validates story headers (US-XXX), unique IDs, As-a/I-want/So-that (or Vietnamese equivalents),
 * specific domain roles (rejecting generic/tech-only horizontal stories),
 * Given/When/Then acceptance criteria coverage, vague qualifiers, and [NEEDS CLARIFICATION] gates.
 */

import fs from "node:fs";
import path from "node:path";

const STORY_HEADING_RE = /^#{2,4}\s+(?:\*\*)?(US-\d+)(?:\*\*)?(?:\s*[:\-–—]?\s*(.*))?$/i;

// English & Vietnamese narrative role/goal/benefit cues (evaluated on markdown-stripped text)
const EN_PLAIN_RE = /(?:^|\s)As\s+an?\s+([^,\n]+)[\s\S]*?\bI\s+want(?:\s+to)?\s+([\s\S]*?)\bso\s+that(?=$|\s)/i;
// Role = text up to the optional comma before "tôi muốn". (A lazy group followed by [\s\S]*? captured only 1 char,
// so generic roles like "người dùng" were never detected.)
const VI_NARRATIVE_RE = /(?:^|\s)(?:Là\s+một|Với\s+vai\s+trò(?:\s+là)?)\s+([^,\n]+?)\s*,?\s*tôi\s+muốn\s+([\s\S]*?)(?:\s+để(?=$|\s))/i;

const GENERIC_ROLE_RE = /^(user|a\s+user|end\s+user|the\s+user|người\s+dùng|nguoi\s+dung|customer\s+user|guest\/user)$/i;
const TECH_ROLE_RE = /^(developer|dev|backend\s+dev|frontend\s+dev|software\s+engineer|engineer|dba|database\s+admin|system|lập\s+trình\s+viên|lap\s+trinh\s+vien)$/i;
const TECH_SLICE_TASK_RE = /(?:^|\s)(create\s+table|migration|add\s+column|setup\s+repo|refactor\s+class|tạo\s+bảng|viết\s+api\s+thô)(?=$|[\s.,;:!?])/i;

const VAGUE_AC_QUALIFIERS_RE = /(?:^|\s)(fast|quickly|easy|easily|user-friendly|intuitive|securely|robust|cleanly|appropriately|nhanh\s+chóng|mượt\s+mà|dễ\s+dàng|thân\s+thiện|tốt\s+nhất|hợp\s+lý)(?=$|[\s.,;:!?])/i;
const MEASURABLE_SIGNAL_RE = /(\d+\s*(?:ms|s|sec|giây|phút|h|giờ|%|px|kb|mb|rows|items|credit|lượt)|\bHTTP\s*[1-5]\d\d\b|\b(?:>=|<=|>|<|=)\s*\d+)/i;

function parseStories(markdown) {
  const lines = markdown.split(/\r?\n/);
  const stories = [];
  let current = null;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const m = STORY_HEADING_RE.exec(line.trim());
    if (m) {
      if (current) stories.push(current);
      current = {
        id: m[1].toUpperCase(),
        title: (m[2] || "").replace(/\*\*$/g, "").trim(),
        line: idx + 1,
        bodyLines: [],
      };
    } else if (current) {
      current.bodyLines.push(line);
    }
  }
  if (current) stories.push(current);
  return stories;
}

function countGwtScenarios(plainBody) {
  const lines = plainBody.split(/\r?\n/);

  const enGiven = (plainBody.match(/(?:^|[\s\-•:])Given(?=$|[\s.,:])/gi) || []).length;
  const enWhen = (plainBody.match(/(?:^|[\s\-•:])When(?=$|[\s.,:])/gi) || []).length;
  const enThen = (plainBody.match(/(?:^|[\s\-•:])Then(?=$|[\s.,:])/gi) || []).length;
  const enCount = Math.min(enGiven, enWhen, enThen);

  const viGiven = (plainBody.match(/(?:^|[\s\-•:])Cho(?:\s+rằng)?(?=$|[\s.,:])/gi) || []).length;
  const viWhen = (plainBody.match(/(?:^|[\s\-•:])Khi(?=$|[\s.,:])/gi) || []).length;
  const viThen = (plainBody.match(/(?:^|[\s\-•:])Thì(?=$|[\s.,:])/gi) || []).length;
  const viCount = Math.min(viGiven, viWhen, viThen);

  let acItemCount = 0;
  for (const l of lines) {
    if (/^\s*(?:[-*]|\d+\.)\s+AC-\d+/i.test(l)) acItemCount++;
  }

  return {
    completeGwt: enCount + viCount,
    acItems: acItemCount,
    hasAnyBoundaryHint: /(error|fail|invalid|reject|forbid|403|400|404|409|expired|timeout|empty|conflict|thất\s+bại|lỗi|từ\s+chối|quá\s+hạn|không\s+hợp\s+lệ|trùng|tối\s+thiểu|âm)/i.test(plainBody),
  };
}

function validateFile(filePath, options) {
  const raw = fs.readFileSync(filePath, "utf8");
  const errors = [];
  const warnings = [];
  const stories = parseStories(raw);

  if (stories.length === 0) {
    errors.push("No User Story headings found (expected '### US-001: <Title>').");
    return { file: path.resolve(filePath), stories: [], errors, warnings };
  }

  const seenIds = new Set();
  const reportStories = [];

  for (const s of stories) {
    const body = s.bodyLines.join("\n");
    if (seenIds.has(s.id)) {
      errors.push(`[${s.id}] Duplicate story ID at line ${s.line}.`);
    }
    seenIds.add(s.id);

    const cleanBody = body.replace(/^>\s?/gm, "");
    const plainBody = cleanBody.replace(/\*\*/g, "").replace(/__/g, "").replace(/[`*]/g, "");
    const narrativeMatch = EN_PLAIN_RE.exec(plainBody) || VI_NARRATIVE_RE.exec(plainBody);

    let role = "";
    if (!narrativeMatch) {
      errors.push(`[${s.id}] Missing narrative ('As a <role>, I want <goal>, so that <value>' or 'Là một <vai trò>, tôi muốn <mục tiêu>, để <giá trị>').`);
    } else {
      role = narrativeMatch[1].trim();
      const goal = narrativeMatch[2].trim();
      if (GENERIC_ROLE_RE.test(role)) {
        warnings.push(`[${s.id}] Role '${role}' is too generic; name a specific domain persona.`);
      }
      if (TECH_ROLE_RE.test(role)) {
        errors.push(`[${s.id}] Technical role '${role}' violates user-value slicing; rewrite from a domain actor's viewpoint.`);
      } else if (TECH_SLICE_TASK_RE.test(goal)) {
        warnings.push(`[${s.id}] Goal describes an internal implementation layer ('${goal.slice(0, 60)}...'); consider vertical slicing.`);
      }
    }

    const gwt = countGwtScenarios(plainBody);
    if (gwt.completeGwt < 1) {
      errors.push(`[${s.id}] Must include at least 1 complete Given/When/Then (or Cho/Khi/Thì) Acceptance Criterion.`);
    } else if (gwt.completeGwt < 2 && !gwt.hasAnyBoundaryHint) {
      warnings.push(`[${s.id}] Only ${gwt.completeGwt} Acceptance Criterion without obvious error/boundary case; add negative/auth/limit AC.`);
    }

    // Check vague qualifiers in AC lines that lack nearby quantitative bounds
    for (let i = 0; i < s.bodyLines.length; i++) {
      const cleanLine = s.bodyLines[i].replace(/\*\*/g, "").replace(/__/g, "").replace(/[`*]/g, "");
      const vm = VAGUE_AC_QUALIFIERS_RE.exec(cleanLine);
      if (vm && !MEASURABLE_SIGNAL_RE.test(cleanLine)) {
        warnings.push(`[${s.id}] Line ${s.line + i + 1}: vague qualifier '${vm[1]}' without measurable metric/HTTP/threshold.`);
      }
    }

    // Clarifications & REQ traceability
    const clarifs = (cleanBody.match(/\[NEEDS\s+CLARIFICATION\b[^\]]*\]/gi) || []).length;
    if (clarifs > 0) {
      const msg = `[${s.id}] Contains ${clarifs} unresolved [NEEDS CLARIFICATION] marker(s).`;
      if (options.requireReady) errors.push(msg);
      else warnings.push(msg);
    }

    const reqRefs = [...new Set(cleanBody.match(/\bREQ-\d+\b/g) || [])];
    if (options.requireReq && reqRefs.length === 0) {
      errors.push(`[${s.id}] Missing SDD requirement link (REQ-XX) required by --require-req.`);
    }

    reportStories.push({
      id: s.id,
      title: s.title,
      role,
      gwtCount: gwt.completeGwt,
      reqRefs,
      clarifications: clarifs,
    });
  }

  return { file: path.resolve(filePath), stories: reportStories, errors, warnings };
}

function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const files = args.filter((a) => !a.startsWith("--"));

  if (files.length === 0) {
    console.error("Usage: node validate-user-stories.mjs <stories.md> [--require-ready] [--require-req] [--strict] [--json]");
    process.exit(2);
  }

  const options = {
    requireReady: flags.has("--require-ready"),
    requireReq: flags.has("--require-req"),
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
    const r = validateFile(f, options);
    results.push(r);
    if (r.errors.length > 0 || (options.strict && r.warnings.length > 0)) {
      failed = true;
    }
  }

  if (options.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      console.log(`File: ${r.file} (${r.stories.length} stories)`);
      for (const s of r.stories) {
        console.log(`  - ${s.id}${s.title ? `: ${s.title}` : ""} [Role=${s.role || "?"}, GWT=${s.gwtCount}, REQs=${s.reqRefs.join(",") || "none"}]`);
      }
      for (const w of r.warnings) console.warn(`  [WARN] ${w}`);
      for (const e of r.errors) console.error(`  [ERROR] ${e}`);
      if (r.errors.length === 0) console.log(`  PASS (${r.warnings.length} warning(s))`);
    }
  }

  process.exit(failed ? 1 : 0);
}

main();
