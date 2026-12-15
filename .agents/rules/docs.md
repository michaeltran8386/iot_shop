---
description: Requirements and design docs are the source of truth — change them only with approval and keep IDs stable.
globs: docs/**
trigger: glob
alwaysApply: false
---

# Docs rules (`docs/**`)

- Requirement IDs (FR/REQ/BR/US/TC) are never renumbered or reused.
- Changing a requirement clause, business rule or acceptance criterion needs the owner's approval (consent policy: business decision).
- Keep docs passing their validators (see `/verify`).
