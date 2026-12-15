#!/usr/bin/env node
/**
 * validate-decisions.mjs — zero-dependency linter for docs/decisions.md
 *   node validate-decisions.mjs docs/decisions.md [--require-closed] [--quiet] [--json]
 * Table columns (header row required): ID | Question | Decision | Status | [Source] | [Date]
 * Rules: unique D-NN ids · status in CONFIRMED|ASSUMED|REJECTED|OPEN · non-empty question
 *        non-empty decision unless OPEN · --require-closed fails on OPEN rows.
 * Prints the ASSUMED list (to repeat in the final report).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const STATUSES = new Set(["CONFIRMED", "ASSUMED", "REJECTED", "OPEN"]);

export function parseDecisions(md) {
  const rows = [];
  let header = null;
  md.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t.startsWith("|")) return;
    const cells = t.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    if (cells.every((c) => /^:?-{3,}:?$/.test(c))) return;
    if (!header && cells.some((c) => /^id$/i.test(c)) && cells.some((c) => /^status$/i.test(c))) {
      header = cells.map((c) => c.toLowerCase());
      return;
    }
    if (!header) return;
    const get = (name) => cells[header.indexOf(name)] ?? "";
    rows.push({ line: i + 1, id: get("id"), question: get("question"), decision: get("decision"), status: get("status").toUpperCase(), source: get("source") });
  });
  return { header, rows };
}

export function validateDecisions(md, { requireClosed = false } = {}) {
  const errors = [];
  const { header, rows } = parseDecisions(md);
  if (!header) return { errors: ["No decisions table found (header must contain ID and Status columns)."], rows: [] };
  for (const col of ["question", "decision"]) if (!header.includes(col)) errors.push(`Missing column '${col}'.`);
  if (rows.length === 0) errors.push("Decisions table is empty.");
  const seen = new Set();
  for (const r of rows) {
    const at = `line ${r.line} (${r.id || "?"})`;
    if (!/^D-\d{2,}$/.test(r.id)) errors.push(`${at}: ID must look like D-01.`);
    if (seen.has(r.id)) errors.push(`${at}: duplicate ID.`);
    seen.add(r.id);
    if (!STATUSES.has(r.status)) errors.push(`${at}: status '${r.status}' not in ${[...STATUSES].join("|")}.`);
    if (!r.question) errors.push(`${at}: empty question.`);
    if (r.status !== "OPEN" && !r.decision) errors.push(`${at}: empty decision for status ${r.status}.`);
    if (requireClosed && r.status === "OPEN") errors.push(`${at}: still OPEN — answer it or convert to ASSUMED with a default.`);
  }
  return { errors, rows };
}

function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    console.error("Usage: node validate-decisions.mjs <decisions.md> [--require-closed] [--quiet] [--json]");
    process.exit(2);
  }
  const { errors, rows } = validateDecisions(fs.readFileSync(file, "utf8"), { requireClosed: args.includes("--require-closed") });
  const assumed = rows.filter((r) => r.status === "ASSUMED");
  if (args.includes("--json")) console.log(JSON.stringify({ errors, assumed }, null, 2));
  else {
    for (const e of errors) console.error(`  [ERROR] ${e}`);
    if (!errors.length) {
      const counts = [...STATUSES].map((s) => `${s}=${rows.filter((r) => r.status === s).length}`).join(" ");
      console.log(`✓ ${file}: ${rows.length} decisions (${counts})`);
      if (assumed.length && !args.includes("--quiet")) {
        console.log("  ASSUMED — repeat these in the final report:");
        for (const a of assumed) console.log(`   - ${a.id}: ${a.question} → ${a.decision}`);
      }
    }
  }
  process.exit(errors.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
