---
agent: agent
description: Replace paid location lookup dependency with free geocoding and add in-form map validation for route coordinates.
---

## Context

Google billing setup is blocked for the project owner, so location search must work without paid API onboarding. The routes form also needs a visual map check so selected coordinates can be validated before saving.

## Decision

Use OpenStreetMap Nominatim as the default backend geocoding provider (no API key required) with configurable provider settings in environment variables. Add embedded OpenStreetMap previews in the Routes modal for origin and destination points to validate selected coordinates visually.

## Steps

1. Add provider-agnostic location lookup configuration in backend application settings.
2. Refactor location lookup service to support Nominatim (default) and keep optional Google fallback path for future use.
3. Update environment example and local env location-search keys to no-billing defaults.
4. Add map preview section to Routes create modal using embedded OpenStreetMap URLs derived from selected coordinates.
5. Run frontend build/tests and backend compile/tests; fix any regressions.

## Acceptance Criteria

1. Route location search works without Google API key when provider is Nominatim.
2. Backend location endpoint returns same response contract (`label`, `latitude`, `longitude`).
3. Routes modal shows origin and destination map previews when valid coordinates are present.
4. Existing route estimate and save flow continue to work unchanged.
5. Project compiles and relevant tests pass.

## Status

- [ ] Not started / [ ] In progress / [x] Complete
Blockers (if any):
- None
