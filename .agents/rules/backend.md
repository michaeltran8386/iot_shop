---
description: Non-negotiables for code under backend/** — boundaries, validation, secrets, tests, LLM output gate.
globs: backend/**
trigger: glob
alwaysApply: false
---

# backend conventions (`backend/**`)

- Validate every external payload (HTTP body, env, LLM output, files) with a typed schema at the boundary; never trust client- or model-supplied IDs, prices or identity.
- No secrets in code, logs, traces or responses; read them from environment variables.
- Every behaviour change ships with a test tagged with its requirement (`@spec REQ-xx`); never delete or relax a test to make code pass.
- LLM output is persisted or acted on only after the output gate (schema + business rules, ≤ 2 repairs); humans approve before it becomes business state.
- Payments, deletions, outbound messages and deploys require an explicit human approval step and an idempotency key.
- Handlers stay thin: parse → call domain/service → map errors to HTTP codes; no SQL or LLM calls inside route files.
- Schema changes go through new migrations; never edit an applied one.
- After editing, run: `npm run lint` · `npm run typecheck` · `npm test` · `npm run build`.
