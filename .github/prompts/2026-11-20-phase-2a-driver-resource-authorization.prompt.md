---
agent: agent
description: Secure DRIVER vehicle access and fuel, route, and alert resource authorization.
---

## Context
FleetWise exposes driver-facing fuel, route, and alert pages, but those pages call a manager-only vehicle endpoint. Record creation also accepts a client-supplied driver ID without consistently enforcing assigned-vehicle ownership or requiring privileged users to select an actual DRIVER account.

## Decision
Keep manager and administrator vehicle-management APIs unchanged and add a dedicated DRIVER endpoint for assigned vehicles. Enforce ownership and role rules in the service layer using the authenticated email from Spring Security, use 403 for authenticated ownership violations, retain 404 for resource-by-ID non-disclosure, and use 400 for invalid assignment contracts. No schema migration is required.

## Steps
1. Add a driver-only assigned-vehicles query endpoint.
2. Validate vehicle assignments reference DRIVER accounts.
3. Derive DRIVER record ownership from the authenticated principal and require assigned-vehicle access.
4. Require ADMIN and FLEET_MANAGER record creation to identify an existing DRIVER.
5. Normalize cross-driver filter denials to 403 and preserve resource-by-ID non-disclosure as 404.
6. Add focused integration and service-level authorization coverage.
7. Run targeted tests followed by the complete backend suite.

## Acceptance Criteria
- [x] DRIVER can list only vehicles assigned to their authenticated account.
- [x] DRIVER cannot create fuel or route records for unassigned vehicles.
- [x] Client-supplied DRIVER identity cannot override the authenticated principal.
- [x] ADMIN and FLEET_MANAGER creation requires an existing DRIVER account.
- [x] Cross-driver reads and alert changes are denied without leaking record details.
- [x] Invalid requests consistently return 400, ownership violations 403, and missing resources 404.
- [x] Existing manager and administrator management behavior remains valid.
- [x] Complete backend suite passes against the isolated test database.

## Status
- [ ] Not started
- [ ] In progress
- [x] Complete

Blockers (if any): None.
