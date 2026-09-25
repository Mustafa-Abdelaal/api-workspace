# ADR 018 — `concurrency_fixtures`: Intentional Race-Condition Demo Entity

**Status:** Accepted
**Date:** 2026-08-04
**Phase:** 6

---

## Context

Phase 6's DOD line "Race Condition Detection" requires proving the Scenario Suite Runner + Multi-Thread Assertion Engine actually catch a real backend race, not a mocked one (existing coverage was unit/integration-level against mocked responses only). Guardrail 1 (`docs/archive/phase-6.md` §"Correctness Validation vs. Benchmarking") gives the canonical example verbatim: "50 users redeem the exact same coupon code at the same millisecond... exactly 1 thread yields `201`, 49 yield `422/409`."

No endpoint in the existing domain model (Project/Endpoint/Resource/...) has this shape, and none should be distorted to acquire it. The question was whether to bend an existing entity into a race-prone shape, or add a purpose-built fixture.

## Decision

### A new, minimal `concurrency_fixtures` table — a QA fixture, not a product feature

```
concurrency_fixtures
  id                ulid, PK
  created_by        ulid, FK → users, cascade delete
  slots_remaining   unsigned int
  created_at / updated_at
```

Owned directly by `created_by` (like `Project`), not nested under `Project` — it isn't part of the API-contract domain and has no reason to be. `POST /concurrency-fixtures` creates one with a starting `slots_remaining`; `GET /concurrency-fixtures/{id}` inspects current state; `POST /concurrency-fixtures/{id}/claim` is the raced action.

### The race is real and unforced, not simulated with an artificial delay

`ConcurrencyFixtureService::claim()` re-reads the row, checks `slots_remaining > 0`, then issues a **separate** `decrement()` query — no `lockForUpdate()`. This is a genuine TOCTOU gap: under concurrent PHP-FPM workers, two requests can both read the same pre-decrement value and both succeed, over-allocating past zero. No `usleep`/timing-smoothing was added to widen the window — that would cross into the "hidden retry logic, variable timing smoothing... prohibited" guardrail (§"Client-Side Deterministic Execution"). The fixture relies on the docker-compose `app` service's default multi-worker php-fpm pool for real interleaving, not artificial pacing.

### `claim()` returns `409`, not `422`, when exhausted

`422` is reserved elsewhere in this codebase for the standard Form-Request validation tier (4-tier coverage: 2xx/401/404/422). "No slots left" is a business-state conflict, not a malformed request, so it uses `409` — one of the two codes the phase doc's own guardrail names ("422/409 Error").

## Consequences

- This is the first domain entity in the backend whose explicit purpose is to contain a bug. `ConcurrencyFixtureService::claim()` carries a code comment warning against "fixing" the missing lock, since that would defeat the fixture's reason for existing.
- Proving the race manifests under true concurrency still requires a live run: build a Scenario Suite step pointed at `POST /concurrency-fixtures/{id}/claim` with a real thread count and a `statusDistribution` batch assertion (`1×201`, `N-1×409`). No PHPUnit test can prove this — Laravel's `RefreshDatabase` tests run single-process/single-connection and are inherently serialized, so the feature test suite only proves the accounting logic (sequential drain-to-zero), not the race itself. This is a deliberate, documented gap, not an oversight.
- No cross-tenant business meaning attaches to `concurrency_fixtures` beyond ownership isolation (404 hide-existence) — it will never be surfaced as a "real" resource in the workspace's Project/Endpoint UI; it's driven purely by manually configuring an Endpoint + Scenario Suite against it.
