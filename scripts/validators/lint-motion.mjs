#!/usr/bin/env node
/**
 * lint-motion.mjs — zero-dependency static checks for janky / inaccessible UI motion.
 *   node lint-motion.mjs <src-dir-or-file...> [--strict] [--json]
 * Errors:
 *   M1 `transition: all` / `transition-property: all`
 *   M2 transition/animation/keyframes/framer `animate` on layout properties (width, height, top, left, right, bottom, margin, padding)
 *   M3 motion present but no reduced-motion handling anywhere (prefers-reduced-motion / useReducedMotion / reducedMotion=)
 * Warnings (errors with --strict):
 *   M4 hard-coded duration in a transition/animation instead of var(--motion-*) or a token
 *   M5 duration > 500 ms
 *   M6 role="tab" without aria-selected
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EXT = /\.(css|scss|sass|less|tsx|jsx|ts|js|vue|svelte|html)$/i;
const SKIP = /(node_modules|dist|build|\.next|coverage|\.git)([\\/]|$)/;
const LAYOUT = "(?:width|height|top|left|right|bottom|margin(?:-\\w+)?|padding(?:-\\w+)?|max-height|min-height)";

function files(target) {
  const st = fs.statSync(target);
  if (st.isFile()) return EXT.test(target) ? [target] : [];
  return fs.readdirSync(target, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(target, e.name);
    if (SKIP.test(p)) return [];
    return e.isDirectory() ? files(p) : EXT.test(e.name) ? [p] : [];
  });
}

export function lint(fileContents) {
  const issues = [];
  let hasMotion = false;
  let hasReduced = false;
  const push = (code, level, file, line, msg) => issues.push({ code, level, file, line, msg });

  for (const [file, text] of fileContents) {
    if (/prefers-reduced-motion|useReducedMotion|reducedMotion\s*=|reducedMotion:/.test(text)) hasReduced = true;
    if (/\btransition\s*:|\banimation\s*:|@keyframes|<motion\.|startViewTransition|::view-transition/.test(text)) hasMotion = true;
    const lines = text.split(/\r?\n/);

    // keyframes blocks animating layout props
    for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?)\}\s*\}/g)) {
      const bad = new RegExp(`(^|[\\s;{])${LAYOUT}\\s*:`, "m").exec(m[2]);
      if (bad) push("M2", "error", file, text.slice(0, m.index).split("\n").length, `@keyframes ${m[1]} animates layout property '${bad[0].replace(/[\s;{:]/g, "")}' — use transform/opacity`);
    }

    lines.forEach((l, i) => {
      const ln = i + 1;
      const code = l.replace(/\/\/.*$|\/\*.*?\*\//g, "");
      if (/transition(-property)?\s*:\s*all\b/i.test(code) || /transition:\s*["'`]all\b/i.test(code))
        push("M1", "error", file, ln, "`transition: all` — list the properties (transform, opacity)");
      const tr = /\btransition(?:-property)?\s*:\s*([^;}{]+)/i.exec(code) ?? /\btransition:\s*["'`]([^"'`]+)/i.exec(code);
      if (tr && new RegExp(`(^|[\\s,])${LAYOUT}(\\s|,|$)`).test(tr[1]))
        push("M2", "error", file, ln, `transition on layout property (${tr[1].trim()}) — use transform/opacity`);
      const fm = /\b(?:animate|initial|exit|whileHover|whileTap)\s*=\s*\{\{([^}]*)\}\}/.exec(code);
      if (fm && new RegExp(`\\b${LAYOUT}\\s*:`).test(fm[1])) push("M2", "error", file, ln, "Framer Motion animates a layout property — use x/y/scale/opacity or `layout`");
      const anim = /\b(?:transition|animation)\s*:\s*([^;}{]+)/i.exec(code);
      if (anim) {
        for (const d of anim[1].matchAll(/(?<![\w-])(\d*\.?\d+)(ms|s)\b/g)) {
          const v = Number(d[1]) * (d[2] === "s" ? 1000 : 1);
          if (v > 500) push("M5", "warn", file, ln, `duration ${d[0]} > 500 ms`);
          if (!/var\(--motion|var\(--duration/.test(anim[1]) && v > 0) {
            push("M4", "warn", file, ln, `hard-coded duration ${d[0]} — use var(--motion-duration-*)`);
            break;
          }
        }
      }
      if (/role=["']tab["']/.test(code) && !/aria-selected/.test(lines.slice(Math.max(0, i - 3), i + 4).join(" ")))
        push("M6", "warn", file, ln, 'role="tab" without aria-selected nearby');
    });
  }
  if (hasMotion && !hasReduced) push("M3", "error", "(project)", 0, "motion found but no prefers-reduced-motion / useReducedMotion handling anywhere");
  return issues;
}

function main() {
  const args = process.argv.slice(2);
  const targets = args.filter((a) => !a.startsWith("--"));
  if (!targets.length) {
    console.error("Usage: node lint-motion.mjs <src-dir-or-file...> [--strict] [--json]");
    process.exit(2);
  }
  const strict = args.includes("--strict");
  const list = targets.flatMap(files);
  const issues = lint(list.map((f) => [path.relative(process.cwd(), f), fs.readFileSync(f, "utf8")]));
  const errors = issues.filter((x) => x.level === "error" || strict);
  if (args.includes("--json")) console.log(JSON.stringify(issues, null, 2));
  else {
    for (const x of issues) console[x.level === "error" ? "error" : "warn"](`  [${x.level === "error" || strict ? "ERROR" : "WARN"}] ${x.code} ${x.file}${x.line ? `:${x.line}` : ""} ${x.msg}`);
    if (!errors.length) console.log(`✓ motion lint: ${list.length} files, ${issues.length} warning(s)`);
  }
  process.exit(errors.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
