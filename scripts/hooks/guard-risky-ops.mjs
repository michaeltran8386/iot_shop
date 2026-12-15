import fs from 'node:fs';
import path from 'node:path';

/**
 * Cross-platform PreToolUse guardrail template (Node.js ESM).
 * Blocks editing secret .env files, destructive git/DB commands, and root deletion.
 * Adapt project-specific immutable paths (e.g., released DB migrations) as needed.
 */
function readPayload() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function block(reason) {
  process.stderr.write(`[guard-risky-ops] Blocked: ${reason}\n`);
  process.exit(2);
}

const payload = readPayload();
const input = payload.tool_input ?? payload.input ?? {};
const targetPath = String(input.file_path ?? input.path ?? '').replace(/\\/g, '/');
const command = String(input.command ?? input.cmd ?? '');

if (targetPath) {
  const base = path.basename(targetPath);
  if (/^\.env(\..+)?$/i.test(base) && !/\.(example|sample|template)$/i.test(base)) {
    block(`Refusing to modify secret env file (${base}); edit the .example template instead.`);
  }
}

if (command) {
  const riskyPatterns = [
    { re: /\bgit\s+push\b[^\n]*(?:--force|-f\b)(?!-with-lease)/i, msg: 'Force-push is disallowed; use safe branches or --force-with-lease with approval.' },
    { re: /\bdrop\s+(?:database|schema)\b/i, msg: 'Destructive DROP DATABASE/SCHEMA command blocked.' },
    { re: /\brm\s+-rf\s+\/(?:\s|$)/i, msg: 'Destructive root filesystem deletion blocked.' },
    { re: /(?:^|[;&|]\s*).*>\s*\.env\b(?!\.(?:example|sample|template))/i, msg: 'Overwriting .env via shell redirection is blocked.' },
    { re: /\b(?:terraform\s+apply|kubectl\s+delete|vercel\s+--prod|npm\s+publish|firebase\s+deploy)\b/i, msg: 'Production deploy/publish needs explicit human approval (high-risk project).' },
    { re: /\bprisma\s+migrate\s+reset\b|\bdb:reset\b/i, msg: 'Database reset blocked (high-risk project).' }
  ];
  for (const { re, msg } of riskyPatterns) {
    if (re.test(command)) {
      block(msg);
    }
  }
}

process.exit(0);
