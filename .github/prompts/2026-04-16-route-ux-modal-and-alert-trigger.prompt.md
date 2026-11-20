---
agent: agent
description: Implement modal-first route UX with easier origin/destination input, then modalize related CRUD forms and verify alert/email triggers.
---

## Context
Route creation currently requires manual coordinate entry and uses an inline card form. User requested easier location selection and popup modal interactions for add/edit flows, plus a clear and testable trigger path for alert and email behavior.

## Decision
Implement in phases with Routes first: add a reusable dialog component, migrate route add form into modal, add address-to-coordinate lookup flow, then apply modal pattern to Fuel Logs and Vehicles. Preserve existing backend route/alert/email business logic and verify end-to-end triggers after UI changes.

## Steps
1. Add reusable UI dialog component in frontend and required dependency.
2. Convert Routes add flow from inline card to popup modal.
3. Add secure address lookup API (backend proxy) and route form address-assist inputs.
4. Keep manual coordinate fallback and estimate behavior intact.
5. Convert Fuel Logs add form to popup modal.
6. Convert Vehicles add/edit form to popup modal.
7. Run frontend and backend tests; fix regressions.
8. Re-run feature smoke checks for route estimate, weather enrichment, personalized anomaly alert, and email trigger prerequisites.

## Acceptance Criteria
- Routes add flow opens in popup modal and no longer depends on inline card layout.
- Route form allows easier location selection without manual lat/lng typing for common cases.
- Fuel Logs and Vehicles add/edit flows use popup modal interactions.
- Existing route estimate/create APIs still function and tests pass.
- Alert and email trigger path remains functional and documented for verification.

## Status
- [ ] Not started  /  [ ] In progress  /  [x] Complete
Blockers (if any):
- None
