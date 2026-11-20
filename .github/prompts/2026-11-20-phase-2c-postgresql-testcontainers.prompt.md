---
agent: agent
description: Add disposable PostgreSQL integration testing with Testcontainers while preserving the H2 suite.
---

## Context
FleetWise has 32 passing backend tests against H2 in PostgreSQL compatibility mode. Phase 2C adds a separate real-PostgreSQL verification lane for Flyway V1-V11, Hibernate validation, relational constraints, timestamp persistence, and Phase 2A DRIVER authorization without touching development data.

## Decision
Keep existing Surefire/H2 tests unchanged. Add Testcontainers dependencies managed by Spring Boot, a `postgres-it` Spring profile, Failsafe-based `*PostgresIT` tests behind a Maven `postgres-it` profile, and an independent CI job. The container owns its disposable database and supplies connection details through Spring Boot service connections.

## Steps
1. Separate existing dirty-tree work and inspect Maven, migrations, entities, repositories, and tests.
2. Verify Docker availability.
3. Add managed Testcontainers dependencies and a dedicated Failsafe profile.
4. Add isolated PostgreSQL test configuration and shared container test base.
5. Test migrations, Hibernate validation, constraints, timestamp persistence, assignment, and DRIVER authorization.
6. Add an independent CI PostgreSQL integration-test job.
7. Document local and CI commands.
8. Run the H2 suite and, when Docker is available, the PostgreSQL suite.

## Acceptance Criteria
- [x] Existing H2 tests remain green and do not require Docker.
- [x] PostgreSQL tests use only a disposable container database.
- [x] Flyway V1-V11 and Hibernate validation complete on PostgreSQL.
- [x] Assignment, logs, FKs, unique constraints, timestamps, and DRIVER isolation are covered.
- [x] PostgreSQL tests are independent and order-agnostic.
- [x] CI runs H2 and PostgreSQL verification separately.
- [x] No existing migration or frontend file is modified.

## Status
- [ ] Not started
- [ ] In progress
- [x] Complete

Verification: PostgreSQL 15.8 container, Flyway V1-V11, Hibernate schema validation, and 8/8 PostgreSQL integration tests passed locally on 2026-11-20.

Blockers: None.
