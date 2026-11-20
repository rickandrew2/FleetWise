---
agent: agent
description: Integrate the React frontend with role-aware vehicle and record authorization contracts.
---

## Context
Phase 2A introduced a DRIVER-only assigned-vehicles endpoint and service-layer ownership enforcement. The React application still calls manager-only vehicle and dashboard APIs from DRIVER-accessible pages and must shape fuel and route creation payloads by role while preserving existing route location/dialog work.

## Decision
Add one role-aware vehicle API function and use the authenticated role as part of each relevant TanStack Query key. Keep historical record rendering independent from the current assigned-vehicle collection, route DRIVER users to an existing authorized operational page, and validate privileged driver selection before submission. No backend or schema changes are planned.

## Steps
1. Audit API schemas, access rules, redirect behavior, and relevant page queries/forms.
2. Add and test role-aware vehicle endpoint selection.
3. Replace vehicle queries on DRIVER-accessible pages without changing vehicle management.
4. Route DRIVER login/default navigation away from manager-only dashboard APIs.
5. Shape fuel and route creation payloads by role and handle empty assigned-vehicle states.
6. Preserve historical record labels when vehicles are no longer assigned.
7. Add role-specific API and page tests.
8. Run ESLint, Vitest, production build, and the backend suite.

## Acceptance Criteria
- [x] DRIVER vehicle queries call `/api/vehicles/assigned`; privileged roles call `/api/vehicles`.
- [x] DRIVER landing does not invoke manager-only dashboard endpoints.
- [x] DRIVER create payloads omit `driverId`; privileged create payloads require it.
- [x] Zero assigned vehicles disables creation with a useful empty state.
- [x] Historical authorized records remain readable after vehicle reassignment.
- [x] Existing route location-search/dialog changes remain intact.
- [x] Frontend lint, tests, and production build pass.
- [x] Complete backend suite remains green.

## Status
- [ ] Not started
- [ ] In progress
- [x] Complete

Blockers (if any): None.
