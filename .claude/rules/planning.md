---
title: "Planning Discipline"
description: "Apply when a nontrivial change benefits from explicit scope, sequencing, acceptance criteria, or risk analysis"
version: "4.0.0"
tags: ["planning", "workflow", "decisions"]
alwaysApply: false
---

## Purpose

Use enough planning to make nontrivial work safe and reviewable without turning
routine AI interactions into permanent repository documentation.

## Planning policy

- Write a concise plan for nontrivial, risky, cross-module, or architectural work.
- Keep routine implementation plans ephemeral in the active conversation.
- Use an issue, PR, or task tracker when work needs team visibility, ownership, or
  coordination across sessions.
- Define objective, scope boundaries, acceptance criteria, dependencies, relevant
  risks, verification, and rollback considerations in proportion to the change.
- Create persistent design documentation only when the decision has durable value.
  Use an ADR for a significant architectural decision with meaningful alternatives.
- Prefer updating an existing authoritative document over creating a new one.
- Do not create `.github/prompts/`, plan files, or other repository artifacts merely
  to preserve an AI-generated prompt or routine implementation sequence.
- Never include secrets, credentials, PII, or unverified claims in plans.

Planning does not authorize implementation, scope expansion, deployment, or Git
history changes beyond the user's request.
