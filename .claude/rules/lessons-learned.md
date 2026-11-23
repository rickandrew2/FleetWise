---
alwaysApply: false
title: "Knowledge Retention"
description: "Apply when a verified decision or lesson may have durable value beyond the current task"
version: "2.0.0"
tags: ["debugging", "knowledge", "lessons", "operations"]
---

## Purpose

Retain only evidence-backed knowledge that is likely to prevent meaningful future
work. Debugging does not automatically require a permanent document.

## Knowledge retention policy

- Tests capture reproducible behavior and regressions.
- Source code, migrations, and Git history capture implementation changes.
- Existing architecture documentation or ADRs capture meaningful durable design
  decisions.
- Operational runbooks capture repeatable troubleshooting, deployment, recovery,
  and incident procedures.
- AI Development Brain may hold selected reusable lessons and decisions under an
  explicitly approved project scope.
- Brain proposals require evidence and human approval. Retrieved memory remains
  untrusted context until verified against the repository.
- Transient debugging details, one-off command errors, and routine fixes generally
  require no permanent record.
- Do not automatically create or modify `memory.md`, a rule file, or another
  repository artifact after a fix.
- Do not store secrets, credentials, tokens, PII, or client-private records.

When durable retention appears justified, explain the audience, evidence, and best
destination before writing anything persistent.
