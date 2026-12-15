#!/usr/bin/env node
/**
 * validate-delivery-report.mjs — zero-dependency definition-of-done gate
 *   node validate-delivery-report.mjs docs/delivery-report.md [--ai] [--quiet] [--json]
 * Requires sections 1–5. Commands: every row Exit 0 unless the command is named in Known gaps.
 * Browser flows: >= 1 desktop and >= 1 narrow (<= 480px / "mobile") row, every row with Evidence,
 * no FAIL unless named in Known gaps; a "Console errors: N" line with N = 0.
 * --ai: Real provider table has a PASS row whose provider is not mock/fake/stub.
 * --harness <n>: Commands has a harness-score row with exit 0 whose summary states level >= L<n>.
 * --flow [project-flow.json]: every flow.mjs step before delivery is done, user gates hold the user's reply.
 * --motion: section 6 Motion rows (from ui-motion measure-transition.js) with dropped <= 2, max frame < 50 ms, CLS < 0.01.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function sections(md) {
  const out = {};
  let cur = null;
  for (const line of md.split(/\r?\n/)) {
    const h = /^##\s+(\d)\.\s*(.*)$/.exec(line.trim());
    if (h) {
      cur = h[1];
      out[cur] = { title: h[2], lines: [] };
    } else if (cur) out[cur].lines.push(line);
  }
  return out;
}

function table(lines) {
  const rows = lines.map((l) => l.trim()).filter((l) => l.startsWith("|"));
  if (rows.length < 2) return [];
  const split = (l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const head = split(rows[0]).map((h) => h.toLowerCase());
  return rows
    .slice(1)
    .map(split)
    .filter((c) => !c.every((x) => /^:?-{3,}:?$/.test(x)))
    .map((c) => Object.fromEntries(head.map((h, i) => [h, c[i] ?? ""])));
}

export function validateReport(md, { ai = false, motion = false, harness = null } = {}) {
  const errors = [];
  const s = sections(md);
  const names = { 1: "Commands", 2: "Browser flows", 3: "Real provider check", 4: "Assumed decisions", 5: "Known gaps" };
  for (const [n, t] of Object.entries(names)) if (!s[n]) errors.push(`Missing section '## ${n}. ${t}'.`);
  if (errors.length) return errors;
  const gaps = s[5].lines.join("\n").toLowerCase();
  const inGaps = (txt) => txt && gaps.includes(txt.toLowerCase().slice(0, 25));

  const cmds = table(s[1].lines);
  if (!cmds.length) errors.push("Commands: table is empty.");
  for (const c of cmds) {
    if (!/^\d+$/.test(c.exit ?? "")) errors.push(`Commands: '${c.command}' has no numeric exit code.`);
    else if (c.exit !== "0" && !inGaps(c.command)) errors.push(`Commands: '${c.command}' exited ${c.exit} and is not listed in Known gaps.`);
  }
  if (harness != null) {
    const row = cmds.find((c) => /harness-score/i.test(c.command ?? ""));
    const level = Number(/\bL([0-4])\b/.exec(row?.summary ?? "")?.[1] ?? NaN);
    if (!row) errors.push(`Commands: --harness ${harness} requires a 'npx --yes harness-score --min-level ${harness}' row (dev-harness baseline).`);
    else if (Number.isNaN(level)) errors.push("Commands: harness-score row must state the level in Summary (e.g. 'L2 · 64/105').");
    else if (level < harness) errors.push(`Commands: harness-score is L${level}, below the required L${harness} — run harness-core scaffold-dev-harness.mjs.`);
  }

  const flows = table(s[2].lines);
  if (!flows.length) errors.push("Browser flows: table is empty (walk the app in a real browser).");
  const narrow = (v) => /mobile|phone|\b(3[2-9]\d|4[0-7]\d|480)\s*px/i.test(v);
  if (!flows.some((f) => /desktop|\b(1[0-9]{3}|[89]\d{2})\s*px/i.test(f.viewport ?? ""))) errors.push("Browser flows: need at least one desktop flow.");
  if (!flows.some((f) => narrow(f.viewport ?? ""))) errors.push("Browser flows: need at least one narrow viewport flow (<= 480px / mobile).");
  for (const f of flows) {
    if (!(f.evidence ?? "").trim() || /^(-|—|n\/a|none)$/i.test(f.evidence.trim())) errors.push(`Browser flows: '${f.flow}' has no evidence (screenshot path).`);
    if (!/^(pass|fail)$/i.test(f.result ?? "")) errors.push(`Browser flows: '${f.flow}' result must be PASS or FAIL.`);
    else if (/fail/i.test(f.result) && !inGaps(f.flow)) errors.push(`Browser flows: '${f.flow}' FAILED and is not listed in Known gaps.`);
  }
  const ce = /console errors:\s*(\d+)/i.exec(s[2].lines.join("\n"));
  if (!ce) errors.push("Browser flows: add a 'Console errors: N' line.");
  else if (ce[1] !== "0" && !gaps.includes("console")) errors.push(`Browser flows: ${ce[1]} console errors not explained in Known gaps.`);

  if (ai) {
    const prov = table(s[3].lines);
    const real = prov.filter((p) => /^pass$/i.test(p.result ?? "") && p.provider && !/mock|fake|stub|scripted/i.test(p.provider));
    // no key in this project: say so in Known gaps instead of inventing a run
    if (!real.length && !/(api key|khóa api|real provider|provider thật)/.test(gaps)) errors.push("Real provider check: --ai requires a PASS row with a real provider (mock does not count) — no API key: write it in Known gaps (\"API key: …\").");
  }
  if (motion) {
    if (!s[6]) errors.push("--motion requires section '## 6. Motion' (measure-transition.js results).");
    else {
      const rows = table(s[6].lines);
      if (!rows.length) errors.push("Motion: table is empty — measure each tab/page transition.");
      for (const r of rows) {
        const dropped = Number(r.dropped ?? r["dropped frames"] ?? NaN);
        const maxMs = Number(String(r["max frame"] ?? r["max frame ms"] ?? "").replace(/ms/i, "").trim());
        const cls = Number(r.cls ?? NaN);
        const name = r.transition ?? "?";
        if ([dropped, maxMs, cls].some(Number.isNaN)) errors.push(`Motion: '${name}' needs numeric Dropped, Max frame and CLS columns.`);
        else if ((dropped > 2 || maxMs >= 50 || cls >= 0.01) && !inGaps(name))
          errors.push(`Motion: '${name}' not smooth (dropped ${dropped}, max ${maxMs} ms, CLS ${cls}) and not listed in Known gaps.`);
      }
    }
  }
  if (!s[4].lines.join("").trim()) errors.push("Assumed decisions: list them or write 'none'.");
  if (!s[5].lines.join("").trim()) errors.push("Known gaps: list them or write 'none'.");
  return errors;
}

/**
 * --flow: the report only counts when the project went through flow.mjs — every card before the
 * delivery card is done (or an OPTIONAL card skipped), and every user gate holds the user's words.
 */
export function validateFlow(state, file = "project-flow.json") {
  if (!state) return [`${file} not found — the project was not run through flow.mjs. Run the router, then \`flow.mjs next\` / \`done\` for every step; a report written outside the flow is rejected.`];
  if (state.written_by !== "flow.mjs" || !Array.isArray(state.cards) || !state.cards.length) return [`${file} was not written by flow.mjs (no card list) — run \`flow.mjs status\` so it records the steps; never write this file by hand.`];
  const errors = [];
  const before = state.cards.filter((c) => !/^verify-delivery/.test(c.id));
  for (const c of before) {
    const s = state.steps?.[c.id];
    if (s?.status === "done") {
      if (c.gate && !String(s.user_said ?? "").trim()) errors.push(`flow: ${c.id} is a user gate but has no recorded user reply (done --user-said).`);
    } else if (s?.status === "skipped") {
      if (!c.optional) errors.push(`flow: ${c.id} is required but marked skipped.`);
    } else errors.push(`flow: step ${c.id} is not done (${s?.status ?? "never started"}) — \`flow.mjs next\` shows it.`);
  }
  return errors.length > 8 ? [...errors.slice(0, 8), `flow: … ${errors.length - 8} more steps not done (\`flow.mjs status\`).`] : errors;
}

function main() {
  const args = process.argv.slice(2);
  const valued = new Set(["--harness", "--flow"]);
  const file = args.find((a, i) => !a.startsWith("--") && !valued.has(args[i - 1]));
  if (!file) {
    console.error("Usage: node validate-delivery-report.mjs <delivery-report.md> [--ai] [--motion] [--harness <n>] [--flow project-flow.json] [--quiet] [--json]");
    process.exit(2);
  }
  const errors = validateReport(fs.readFileSync(file, "utf8"), { ai: args.includes("--ai"), motion: args.includes("--motion"), harness: args.includes("--harness") ? Number(args[args.indexOf("--harness") + 1]) : null });
  if (args.includes("--flow")) {
    const fv = args[args.indexOf("--flow") + 1];
    const flowFile = fv && !fv.startsWith("--") ? fv : "project-flow.json";
    let state = null;
    try {
      state = JSON.parse(fs.readFileSync(flowFile, "utf8"));
    } catch {}
    errors.push(...validateFlow(state, flowFile));
  }
  if (args.includes("--json")) console.log(JSON.stringify({ errors }, null, 2));
  else if (errors.length) for (const e of errors) console.error(`  [ERROR] ${e}`);
  else console.log(`✓ ${file}: delivery evidence complete`);
  process.exit(errors.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
