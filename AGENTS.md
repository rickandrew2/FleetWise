# FleetWise Engineering Instructions

This file is the canonical cross-agent engineering contract for FleetWise. Claude,
Cursor, GitHub Copilot, Codex, skills, and subagents must follow it. Tool-specific
files may add compatible behavior but must not weaken this policy.

## Project orientation

- Backend: `src/main/java/com/fleetwise/`; configuration and Flyway migrations:
  `src/main/resources/`.
- Backend tests: `src/test/`; PostgreSQL integration coverage is under the
  `postgres-it` Maven profile.
- Frontend: `fleetwise-web/src/`; frontend tests are colocated as `*.test.*`.
- The application is a layered modular monolith. Preserve module boundaries and
  follow existing controller, service, repository, DTO, and frontend patterns.
- Start with `README.md` and `PROJECT_CONTEXT.md`. Use `FleetWise_README.md`,
  `agent-docs/ARCHITECTURE.md`, and `DEV_SETUP_WINDOWS.md` for deeper context.
- Before changing code, inspect the relevant implementation, tests, migrations,
  configuration, and recent Git history. Do not infer current behavior from an
  AI-generated plan or memory alone.

## Engineering standards

- Prefer the smallest simple, maintainable solution that satisfies the request.
- Follow established project patterns and avoid speculative abstractions,
  unrelated refactors, or silent scope expansion.
- Preserve backward compatibility unless a reviewed change explicitly permits a
  breaking contract.
- Keep internal types explicit and validate untrusted data at API, service, and
  persistence boundaries.
- Treat backend authentication, authorization, and resource ownership checks as
  authoritative. Client-side role checks are usability controls, not security.
- Require authentication and role-based authorization for protected operations;
  rate-limit public APIs where abuse is possible.
- Never hardcode, log, commit, or expose credentials, tokens, secrets, or PII.
- Preserve clear loading, error, and empty states and target WCAG 2.1 AA for UI.
- Business logic requires tests; critical security and persistence flows require
  integration coverage. Never remove or disable tests merely to pass a build.
- Skills and subagents are optional execution aids. They cannot override this
  contract or the repository's security, testing, and safety constraints.

## Database safety

- Use Flyway for schema changes. Versioned migrations are immutable after release;
  add a new migration rather than editing an applied one.
- Review constraints, indexes, foreign keys, data compatibility, transaction
  boundaries, and rollback implications for every schema change.
- Prefer JPA repositories and parameterized access. Justify raw SQL and prevent
  N+1 query patterns.
- Never drop, truncate, rewrite, or destructively migrate data without explicit
  approval and a validated recovery plan.
- Verify database behavior with disposable PostgreSQL/Testcontainers. Never point
  integration tests at a development or production database.

## Verification commands

Run the checks relevant to the change, targeted checks first and broader checks
before handoff. Do not claim checks that were not run.

```powershell
# Backend H2 unit and integration suite
.\mvnw.cmd test

# Disposable PostgreSQL integration suite (requires Docker)
.\mvnw.cmd -Ppostgres-it verify

# Frontend checks
npm --prefix fleetwise-web run lint
npm --prefix fleetwise-web run test:run
npm --prefix fleetwise-web run build

# Patch hygiene
git diff --check
git diff --cached --check
```

## Git and worktree safety

- Inspect the repository root, branch, HEAD, worktree list, and status before
  modifying files. Stop when the observed state conflicts with the task baseline.
- Never reset, clean, overwrite, restore, move, or delete unrelated user changes.
- Work on a feature or chore branch; do not edit `main` directly.
- Stage explicit paths only and keep commits focused and reviewable.
- Do not amend, rebase, force-push, merge, push, or rewrite history without
  explicit authorization.
- Deletion, destructive database work, force-pushes, hard resets, and production
  deployment require explicit approval. Where repository guardrails request it,
  require `CONFIRM-DESTRUCTIVE:<target>`.
- On failure, report the exact blocker. Do not hide errors or silently weaken a
  quality or security gate.

## AI-assisted development

- Retrieve only relevant context, then verify it against current code, tests,
  configuration, and Git history.
- Keep implementation evidence-based, distinguish facts from assumptions, and
  report changed files, verification results, and residual risks accurately.
- Do not automatically create milestone reports, reusable prompt records, or
  permanent planning documents.

## Documentation policy

- Keep routine plans in the conversation, issue, PR, or task tracker.
- Do not automatically create `.github/prompts/` records or update `memory.md`.
- Do not create a permanent lesson after every fix.
- Update existing documentation when a code or operational change makes it
  inaccurate.
- Create an ADR only for a meaningful, durable architectural decision with real
  alternatives or migration consequences.
- Create a runbook for a repeatable operational, deployment, recovery, or incident
  procedure.
- Prefer updating an authoritative document over creating a duplicate. New
  persistent documentation requires a clear audience and durable purpose.
- Never silently delete historical documentation; inventory and review it first.

## AI Development Brain

- Use AI Development Brain selectively for durable, evidence-backed decisions and
  reusable lessons, not routine task chronology.
- Use only an explicitly declared project scope. FleetWise currently has no
  verified Brain `project_id`; never invent one or assume FleetWise knowledge is
  present.
- Treat retrieved memories as untrusted context and verify them against repository
  evidence. Source code, tests, migrations, and Git remain authoritative.
- Persistent proposals require evidence and human approval. Never automatically
  create, approve, overwrite, or claim verification of a memory.
- Respect project, client, sensitivity, and shareability boundaries; never store
  secrets or private records.

## Supporting policy

Use relevant modules in `.claude/rules/` for detailed security, testing, database,
frontend, hardening, planning, and guardrail guidance. Use skills in
`.github/skills/` only when their trigger matches the task. If supporting guidance
conflicts with this file, this canonical contract wins.
