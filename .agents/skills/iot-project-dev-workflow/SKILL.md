---
name: iot-project-dev-workflow
description: Use when changing code or docs in the iot-project repository — the exact commands, validators and done-criteria to run before claiming a task is finished.
---

# iot-project — development workflow

## Before you start
- Read `AGENTS.md` and the relevant file in `docs/`; scoped rules in `.agents/rules/` load by path.
- Plan comes from `project-profile.json` (preset P4).

## Commands
- lint: `npm run lint`
- typecheck: `npm run typecheck`
- test: `npm test`
- build: `npm run build`

## Validators
- `node scripts/validators/ba-session.mjs check --session docs/ba-session.json --require-confirmed`
- `node scripts/validators/validate-decisions.mjs docs/decisions.md --require-closed`
- `node scripts/validators/validate-srs-doc.mjs docs/SRS.md --require-rtm --strict`
- `node scripts/validators/validate-user-stories.mjs docs/user-stories.md --strict --require-req --require-ready`
- `node scripts/validators/validate-drawio.mjs docs/diagrams/activity.drawio docs/diagrams/erd.drawio docs/diagrams/usecase.drawio --strict-warnings --audit-crossings`
- `node scripts/validators/validate-checklist.mjs docs/business-rules-checklist.md`
- `npm --prefix backend run eval`
- `node "C:/Users/xuan sinh/.gemini/config/skills/project-charter/scripts/charter.mjs" check docs/charter.md`
- `node "C:/Users/xuan sinh/.gemini/config/skills/ui-awesome-design/scripts/design-refs.mjs" check`
- `node "C:/Users/xuan sinh/.gemini/config/skills/ui-ux-blueprint/scripts/ux.mjs" check`
- `node "C:/Users/xuan sinh/.gemini/config/skills/ui-ux-blueprint/scripts/heuristics.mjs" check`
- `node "C:/Users/xuan sinh/.gemini/config/skills/ui-identity/scripts/identity.mjs" check design-tokens.json --record "IOT_project"`
- `node scripts/validators/lint-motion.mjs frontend/src`
- `node "C:/Users/xuan sinh/.gemini/config/skills/release-deploy/scripts/release.mjs" check`
- `node scripts/validators/validate-delivery-report.mjs docs/delivery-report.md --ai --motion --harness 4 --flow project-flow.json`

## Done means
1. All commands and validators exit 0.
2. `npx --yes harness-score --min-level 4 --quiet` passes.
3. UI changes were checked in a real browser (desktop + 375px); results recorded in `docs/delivery-report.md` when present.
