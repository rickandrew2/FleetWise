---
name: error-patterns
description: >
  Activate this skill whenever something is broken, failing, erroring, or crashing, especially
  for build errors, type errors, database/migration failures, API/auth issues, and UI bugs.
  Also activate when the user says "fix this", "it's broken", "I'm getting an error", or
  "this keeps happening".
---

# Error Patterns

Use evidence to diagnose recurring errors efficiently. Permanent retention is
selective, not an automatic step after every fix.

## Step 1 - Check Relevant Evidence

Before writing a fix, inspect the current failure, relevant tests, recent changes,
and any applicable verified knowledge.

- Search for matching symptoms in repository evidence and, when explicitly scoped,
  AI Development Brain.
- If a verified match is found, confirm it still applies before using the fix.
- If no match is found, continue to Step 2.

## Step 2 - Diagnose by Category

### [BUILD] Build / Type Errors
- Read the full error trace, not just the first line.
- Check for version mismatches, missing imports, circular dependencies, and config issues.
- Verify lock file and dependency sync.

### [DB] Database / Migration Errors
- Check whether the migration already ran.
- Verify DB URL and environment target.
- Check for schema drift between model and database.
- Avoid destructive migrations without a backup.

### [API/AUTH] API / Auth Errors
- Check token expiry, missing headers, and wrong scopes.
- Verify environment variables for keys/secrets.
- Check CORS and middleware order.
- Log request/response safely (no secrets).

### [UI] Frontend / UI Bugs
- Check hydration mismatches.
- Verify null/undefined guards and prop contracts.
- Check list keys and class conflicts.
- Confirm loading and error states are handled.

## Step 3 - Apply the Fix

- Make the minimum safe change needed.
- Do not expand scope beyond the reported error.

## Step 4 - Verify and Report

- Add or update a regression test when it provides durable protection.
- Run the narrowest relevant checks, then broader checks when warranted.
- Report the root cause, changed behavior, verification evidence, and residual risk.
- Do not automatically write `memory.md`, rule files, prompt records, or Brain
  memories.
- When a lesson is genuinely durable, propose the appropriate destination using
  `.claude/rules/lessons-learned.md`; persistent Brain proposals require human
  approval.
