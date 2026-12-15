---
description: Non-negotiables for code under frontend/** — boundaries, validation, secrets, tests, LLM output gate.
globs: frontend/**
trigger: glob
alwaysApply: false
---

# frontend conventions (`frontend/**`)

- Validate every external payload (HTTP body, env, LLM output, files) with a typed schema at the boundary; never trust client- or model-supplied IDs, prices or identity.
- No secrets in code, logs, traces or responses; read them from environment variables.
- Every behaviour change ships with a test tagged with its requirement (`@spec REQ-xx`); never delete or relax a test to make code pass.
- LLM output is persisted or acted on only after the output gate (schema + business rules, ≤ 2 repairs); humans approve before it becomes business state.
- Payments, deletions, outbound messages and deploys require an explicit human approval step and an idempotency key.
- UI uses design tokens (`tokens.css` / `design-tokens.json`), never hard-coded colours; every screen has empty / loading / error states.
- Check desktop and 375px widths; no horizontal scroll; keyboard focus visible.
- After editing, run: `npm run lint` · `npm run typecheck` · `npm test` · `npm run build`.
