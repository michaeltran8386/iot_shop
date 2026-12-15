# AGENTS.md — iot-project

Guide for AI coding agents and contributors. Keep it short and true: update it in the same change that alters a command, a folder or a rule.

> Project in progress: continue with the skill bundle's `project-router/scripts/flow.mjs next` (one checked step at a time; `status` shows progress).

## Project overview
- **Goal:** Nền tảng Web AI Tư vấn & Tự động Sinh Hồ sơ Giải pháp Đồ án IOT102 (FPT University) — Sinh viên học bộ môn IOT102 tại Đại học FPT làm đồ án tổng kết theo nhóm với các chủ đề thực tế như: Nhà thông minh, Sào phơi đồ thông minh, Bãi đỗ xe thô
- **Type:** preset P4 · runtime LLM feature · risk high · solo project
- **Stack:** node — root: lib, backend: api, frontend: web
- **Specs (source of truth):** `docs/ARCHITECTURE.md`, `docs/ba-brief.md`, `docs/decisions.md`, `docs/SRS.md`, `docs/user-stories.md`

## Repository map
- `./` — package (`iot-project`)
- `backend/` — HTTP API / server (`backend`); deps: express; tests in `backend/tests/`
- `frontend/` — web UI (`frontend`); deps: react, react-dom, react-router-dom
- `docs/` — requirements, design, decisions, delivery report
- `scripts/hooks/` — agent guard (PreToolUse) and feedback (PostToolUse) hooks
- `scripts/validators/` — vendored doc validators (zero-dependency Node scripts)
- `.agents/` — scoped rules, project skill, `/verify` workflow; `.claude/` — hooks config, reviewer subagent

## Build, test & verify
```bash
npm install
npm ci --prefix backend
npm ci --prefix frontend
npm run lint
npm run typecheck
npm test
npm run build
npm run verify            # everything above in order
git config core.hooksPath .githooks   # once per clone: pre-commit checks
```
Doc validators and the full gate: run `/verify` (`.agents/workflows/verify.md`).

## Architecture & boundaries
- Dependency direction: `contracts ← domain (pure) ← data ← ai/services ← api ← ui`; the UI never talks to the database or the LLM directly.
- Business rules (permissions, money, IDs, state transitions) are deterministic code with tests — never delegated to an LLM.
- Every LLM call goes through one client module: schema-validated output (output gate, ≤ 2 repairs), trace record, offline mock for tests; a human approves before output becomes business state.
- Type checking: `backend/tsconfig.json`, `frontend/tsconfig.json` — existing JS starts with `strict: false`; flip to `true` once JSDoc types are in place (do not loosen further).

## Conventions (non-negotiable)
1. Validate every external payload (HTTP body, env, LLM output, files) with a typed schema at the boundary; never trust client- or model-supplied IDs, prices or identity.
2. No secrets in code, logs, traces or responses; read them from environment variables.
3. Every behaviour change ships with a test tagged with its requirement (`@spec REQ-xx`); never delete or relax a test to make code pass.
4. LLM output is persisted or acted on only after the output gate (schema + business rules, ≤ 2 repairs); humans approve before it becomes business state.
5. Payments, deletions, outbound messages and deploys require an explicit human approval step and an idempotency key.
6. Requirement IDs (FR/REQ/BR/US/TC) are stable; changing a business rule needs the owner's approval.
7. Never commit, push, deploy or delete data without explicit approval; never edit `.env` or applied migrations.

## Definition of done
1. `/verify` passes: lint, typecheck, test, build, doc validators, `npx --yes harness-score --min-level 4`.
2. UI changes checked in a real browser at desktop and 375px; at least one real-provider LLM call succeeded.
3. `docs/delivery-report.md` updated with commands, exit codes and remaining `[ASSUMED]` decisions.
