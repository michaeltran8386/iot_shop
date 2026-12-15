---
description: Run every check for iot-project and report results (tests, lint, typecheck, doc validators, harness-score).
---

# /verify

Run in order, stop at the first failure and report it verbatim:

1. `npm run lint`
2. `npm run typecheck`
3. `npm test`
4. `npm run build`
5. `node scripts/validators/ba-session.mjs check --session docs/ba-session.json --require-confirmed`
6. `node scripts/validators/validate-decisions.mjs docs/decisions.md --require-closed`
7. `node scripts/validators/validate-srs-doc.mjs docs/SRS.md --require-rtm --strict`
8. `node scripts/validators/validate-user-stories.mjs docs/user-stories.md --strict --require-req --require-ready`
9. `node scripts/validators/validate-drawio.mjs docs/diagrams/activity.drawio docs/diagrams/erd.drawio docs/diagrams/usecase.drawio --strict-warnings --audit-crossings`
10. `node scripts/validators/validate-checklist.mjs docs/business-rules-checklist.md`
11. `npm --prefix backend run eval`
12. `node "C:/Users/xuan sinh/.gemini/config/skills/project-charter/scripts/charter.mjs" check docs/charter.md`
13. `node "C:/Users/xuan sinh/.gemini/config/skills/ui-awesome-design/scripts/design-refs.mjs" check`
14. `node "C:/Users/xuan sinh/.gemini/config/skills/ui-ux-blueprint/scripts/ux.mjs" check`
15. `node "C:/Users/xuan sinh/.gemini/config/skills/ui-ux-blueprint/scripts/heuristics.mjs" check`
16. `node "C:/Users/xuan sinh/.gemini/config/skills/ui-identity/scripts/identity.mjs" check design-tokens.json --record "IOT_project"`
17. `node scripts/validators/lint-motion.mjs frontend/src`
18. `node "C:/Users/xuan sinh/.gemini/config/skills/release-deploy/scripts/release.mjs" check`
19. `node scripts/validators/validate-delivery-report.mjs docs/delivery-report.md --ai --motion --harness 4 --flow project-flow.json`
20. `npx --yes harness-score --min-level 4`

Summarise: command → exit code → one-line result. Never report a failing step as passing.
