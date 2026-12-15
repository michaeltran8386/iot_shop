#!/usr/bin/env node
/**
 * validate-checklist.mjs — zero-dependency gate for docs/business-rules-checklist.md
 *   node validate-checklist.mjs <checklist.md> [--template <template.md>] [--quiet] [--json]
 * Every template ID (BRC-XX) must be present and marked:
 *   - [x] BRC-.. text — evidence: <non-empty>
 *   - [N/A] BRC-.. text — reason: <non-empty>
 * Fails on: missing IDs (items deleted to cheat), unchecked items, [x] without evidence, [N/A] without reason.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TEMPLATE = path.join(HERE, "..", "resources", "business-rules-checklist.template.md");
const ITEM_RE = /^\s*-\s*\[([ xX]|N\/A|n\/a)\]\s*(BRC-[A-Z]\d+)\b(.*)$/;

export function parseItems(md) {
  const items = new Map();
  md.split(/\r?\n/).forEach((line, i) => {
    const m = ITEM_RE.exec(line);
    if (m) items.set(m[2], { mark: m[1].toUpperCase(), rest: m[3], line: i + 1 });
  });
  return items;
}

export function validateChecklist(md, templateMd) {
  const errors = [];
  const items = parseItems(md);
  const required = [...parseItems(templateMd).keys()];
  for (const id of required) if (!items.has(id)) errors.push(`${id}: missing (items must not be deleted; mark [N/A] with a reason instead)`);
  let done = 0, na = 0;
  for (const [id, it] of items) {
    const at = `line ${it.line} ${id}`;
    if (it.mark === " ") errors.push(`${at}: not checked — add evidence or mark [N/A] with reason`);
    else if (it.mark === "X") {
      const ev = /evidence:\s*(\S.*)$/i.exec(it.rest);
      if (!ev) errors.push(`${at}: [x] needs '— evidence: <test name | BR-XX | screenshot>'`);
      else done++;
    } else {
      const rs = /reason:\s*(\S.*)$/i.exec(it.rest);
      if (!rs) errors.push(`${at}: [N/A] needs '— reason: <why>'`);
      else na++;
    }
  }
  return { errors, total: items.size, done, na, required: required.length };
}

function main() {
  const args = process.argv.slice(2);
  const ti = args.indexOf("--template");
  const template = ti >= 0 ? args[ti + 1] : DEFAULT_TEMPLATE;
  const file = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--template");
  if (!file) {
    console.error("Usage: node validate-checklist.mjs <checklist.md> [--template <template.md>] [--quiet] [--json]");
    process.exit(2);
  }
  const r = validateChecklist(fs.readFileSync(file, "utf8"), fs.readFileSync(template, "utf8"));
  if (args.includes("--json")) console.log(JSON.stringify(r, null, 2));
  else if (r.errors.length) {
    const show = args.includes("--quiet") ? r.errors.slice(0, 10) : r.errors;
    for (const e of show) console.error(`  [ERROR] ${e}`);
    if (show.length < r.errors.length) console.error(`  … ${r.errors.length - show.length} more`);
  } else console.log(`✓ ${file}: ${r.done} with evidence, ${r.na} N/A (${r.required} required items)`);
  process.exit(r.errors.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
