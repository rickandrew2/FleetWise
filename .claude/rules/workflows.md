---
title: "Development Workflow Guidelines"
description: "Apply to pre-commit checks, quality gates, and project health"
alwaysApply: false
version: "4.0.0"
tags: ["workflow", "quality", "validation", "commit"]
globs:
  - "**/*"
---

# Development Workflow Guidelines

Use this guidance when the user asks about workflow, pre-commit checks, or project
health. Apply checks in proportion to the change; do not turn routine work into
unnecessary process artifacts.

## Pre-commit quality gates

Before committing, consider running in this order:

1. The stack's configured linter.
2. Type checking where applicable.
3. Targeted tests, followed by the broader relevant suite.
4. `git diff --check` and an inspection of the complete diff.

Use the verified FleetWise commands in `AGENTS.md`. Do not claim a check passed if
it was not run.

For high-risk or distributed-client releases, add:

5. Threat-model and hardening review using `.claude/rules/hardening.md`.
6. Functional regression and performance checks on hardened artifacts.
7. Restricted handling of symbol, mapping, and debug artifacts plus a rollback
   path.

Do not commit with failing lint or tests unless the user explicitly requests a
clearly identified work-in-progress commit. Never bypass security or verification
controls merely to make a build pass.

## Commit messages

- Prefer clear conventional prefixes such as `feat:`, `fix:`, `test:`, or `docs:`.
- Reference an issue when relevant.
- Explain what changed and why; keep implementation narration concise.

## Summary

- Run lint, type checks, tests, and diff hygiene appropriate to the change.
- For hardening-required releases, include threat-model rationale, verification
  evidence, artifact controls, and rollback readiness.
- Keep commits focused and reviewable.
