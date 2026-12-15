import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Cross-platform PostToolUse feedback script template (Node.js ESM).
 * 1. Scans edited text files across any language for leftover merge conflict markers.
 * 2. Runs a fast single-file linter when a local JS/TS linter (oxlint/biome/eslint) is found.
 */
function readPayload() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim();
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function findNearestPackageRoot(startDir) {
  let dir = startDir;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const payload = readPayload();
const input = payload.tool_input ?? payload.input ?? {};
const rawPath = String(input.file_path ?? input.path ?? '');
if (!rawPath || !fs.existsSync(rawPath)) {
  process.exit(0);
}

const normPath = path.resolve(rawPath).replace(/\\/g, '/');
if (/\/(node_modules|bin|obj|target|dist|build|\.git|\.venv|venv)\//.test(normPath)) {
  process.exit(0);
}

const textExts = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs',
  '.cs', '.csproj', '.sln', '.py', '.go', '.java', '.rs',
  '.sql', '.json', '.md', '.css', '.html', '.yml', '.yaml', '.xml'
]);
const ext = path.extname(normPath).toLowerCase();
if (!textExts.has(ext)) {
  process.exit(0);
}

const content = fs.readFileSync(rawPath, 'utf8');
if (/^(<{7}\s|={7}\r?$|>{7}\s)/m.test(content)) {
  process.stderr.write(`[post-edit-check] Merge conflict markers detected in ${rawPath}\n`);
  process.exit(2);
}

if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(ext)) {
  const pkgRoot = findNearestPackageRoot(path.dirname(path.resolve(rawPath)));
  if (pkgRoot) {
    const binExt = process.platform === 'win32' ? '.cmd' : '';
    const candidates = [
      { bin: `oxlint${binExt}`, args: [rawPath] },
      { bin: `biome${binExt}`, args: ['check', rawPath] },
      { bin: `eslint${binExt}`, args: [rawPath] }
    ];
    for (const { bin, args } of candidates) {
      const fullBin = path.join(pkgRoot, 'node_modules', '.bin', bin);
      if (!fs.existsSync(fullBin)) continue;
      try {
        execFileSync(fullBin, args, { cwd: pkgRoot, stdio: 'pipe', encoding: 'utf8' });
      } catch (err) {
        const out = `${err.stdout ?? ''}\n${err.stderr ?? ''}`;
        if (/\b[1-9]\d*\s+error/i.test(out) || /×\s/.test(out)) {
          process.stderr.write(`[post-edit-check] Lint errors in ${rawPath}:\n${out}\n`);
          process.exit(2);
        }
      }
      break;
    }
  }
}

process.exit(0);
