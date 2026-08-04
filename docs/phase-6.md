# Phase 6 — QA & Concurrency Tooling

## Milestone Goal

Introduce deterministic concurrency testing, execution grouping, and multi-request assertion tooling into the developer workspace. This phase transforms the platform into an advanced QA validation engine built specifically to expose race conditions, database transaction leakage, lock contentions, and endpoint duplicate-prevention flaws.

The focus is strictly on **system correctness validation**, NOT massive-scale distributed infrastructure performance benchmarking.

---

## 🛑 Critical Phase Gate Rule

Phases 1–5 must be fully completed before Phase 6 development begins.

---

## 🎯 Phase 6 Deliverables

### Scenario Orchestration & Configuration

- [x] **Scenario Suite CRUD** — Backend models, API endpoints, and frontend list/create/edit/delete for scenario suites (frontend half landed with the Scenario Suite Runner below — the backend was built first and this box was checked prematurely). A scenario suite groups an ordered sequence of endpoint requests for batch execution.
- [x] **Scenario Suite Runner** — A control layer to define, bundle, and trigger ordered batches of API requests under specific execution conditions. `ScenarioSuitePanel`/`ScenarioSuiteFormModal`/`ScenarioRunResultsPanel` (`frontend/src/features/scenarios/`) plus `useRunScenarioSuite` fire each step's `thread_count` threads via `Promise.all` against the existing client-side `dispatch()`, staggered by `delay_ms` between steps. Run results are ephemeral (`scenarioRunStore`, cleared on close) — no persistence, but assertion evaluation now runs per step (see Multi-Thread Assertion Engine / Structural & Value Assertions below).
- [x] **Concurrency Control Panels** — `thread_count`/`delay_ms` form fields on `ScenarioSuiteFormModal`, backed by the existing validated suite columns.
- [x] **Shared Thread Variables** — A runtime state coordinator that synchronizes environment variables across simultaneously executing request threads. Implemented 2026-08-04 — see Implementation Notes below.

### Execution Engine & Interface

- [x] **Simultaneous Batch Dispatcher** — A high-speed client-side execution loop optimized to fire multi-thread HTTP payloads instantly. Implemented 2026-08-04 — see Implementation Notes below.
- [x] **Concurrency Log Analyzer** — A dense, millisecond-accurate timeline viewer visualizing thread execution order, response timing overlapping, and precise status codes. Implemented 2026-08-04 — see Implementation Notes below.
- [x] **Historical Audit Log** — Persistent, inspectable scenario execution histories detailing previous run metrics, failed assertion steps, and raw payload footprints. Implemented 2026-08-04 — see Implementation Notes below.

### Assertion & Validation Systems

- [x] **Multi-Thread Assertion Engine** — A declarative validation matrix evaluating outcomes across an entire batch run (e.g., asserting that exactly one request succeeds out of fifty attempts). Implemented 2026-08-04 — see Implementation Notes below.
- [x] **Structural & Value Assertions** — UI configuration rules to verify status codes, field values, array count limits, and contract schema compliance simultaneously. Implemented 2026-08-04 — see Implementation Notes below.

---

## 📐 Implementation Notes — Multi-Thread Assertion Engine + Structural & Value Assertions (Planned 2026-08-04, Implemented 2026-08-04)

*(Originally planned ahead of the Phase 6 gate opening — Phase 5.12 still had one DOD item open (Electron scrollbar theming) at the time. User explicitly overrode the phase gate for this slice; implemented, quality-gated, and passing the same day. Left in place, unedited below, as the accurate record of what was built.)*

**Why these two together:** an assertion config with nothing to evaluate it, or an evaluator with no rules to run, are both dead weight — they ship as one slice. Together they directly satisfy the "Assertion Accuracy" and "Race Condition Detection" Phase 6 DOD bullets and are the phase's single stated target ("checking transactional integrity — not infrastructure limits").

**No blocked dependencies, confirmed by inspection:** `scenario_steps.assertions` is already a nullable JSON column, wired through `ScenarioStep::$fillable`/casts, `ScenarioSuiteDTO`, and `HasScenarioStepRules` — accepted today as an untyped blob and unused everywhere else (`useRunScenarioSuite.ts`'s own doc comment: *"no variable interpolation, chain rules, or assertion evaluation... assertions land with the Multi-Thread Assertion Engine ticket"*). Per-thread run results already flow through `scenarioRunStore`. This slice needs **no migration and no new persistence layer** — it's pure evaluation logic on data that already exists.

**Gap found:** `scenarioRunStore.recordThreadResult` only captures `responseStatus` + `durationMs` today, not the response body — needed for field/schema assertions, so the store needs a small extension (see Step 5 below).

### Assertion shape (stored in the existing `scenario_steps.assertions` column, additive)

```json
{
  "perThread": [
    { "type": "status", "operator": "eq", "expected": 201 },
    { "type": "field", "path": "data.id", "operator": "exists" },
    { "type": "arrayLength", "path": "data.items", "operator": "lte", "expected": 10 },
    { "type": "schema", "resourceId": "01H..." }
  ],
  "batch": [
    { "type": "statusDistribution", "rules": [
        { "status": 201, "count": { "operator": "eq", "expected": 1 } },
        { "status": 422, "count": { "operator": "eq", "expected": 49 } }
    ]}
  ]
}
```

`perThread` rules evaluate each individual thread's response — this is the "Structural & Value Assertions" deliverable. `batch` rules evaluate the aggregate outcome of a step's threads — this is the "Multi-Thread Assertion Engine" deliverable (the guardrail doc's own "1×201, 49×422" coupon-redemption example, verbatim). No DSL, no expression strings — every rule is structured type/operator/value, per the Flat Assertion Constraints guardrail below.

### Implementation slice (bottom-up)

| Step | Layer | File | Summary |
|:-----|:------|:-----|:--------|
| 1 | Backend validation | `backend/app/Http/Requests/Concerns/HasScenarioStepRules.php` | Replace `steps.*.assertions => sometimes\|nullable\|array` (currently a no-op) with real nested rules: `type` in enum per block, `operator` in the allowed set per type, `path`/`expected`/`resourceId` required per type. Malformed assertion payloads should 422. No model/migration change. |
| 2 | Backend tests | Wherever `StoreScenarioSuiteRequest`/`UpdateScenarioSuiteRequest` are already covered | Add 422 cases for malformed assertion shapes; confirm valid assertion payloads round-trip through create/update. |
| 3 | Frontend types | `frontend/src/types/scenario.ts` | Replace `assertions: Record<string, unknown> \| null` with real discriminated-union types (`PerThreadAssertion`, `BatchAssertion`, `StepAssertionConfig`). Extend `ScenarioThreadResult` with `responseBody: string \| null`. Add `AssertionResult` and extend `ScenarioStepRun` with `assertionResults: { perThread: AssertionResult[][]; batch: AssertionResult[] }`. |
| 4 | Assertion engine (new, pure) | `frontend/src/lib/scenarioAssertions.ts` | `evaluatePerThreadAssertions(rules, { status, body })` and `evaluateBatchAssertions(rules, threadResults)` — pure, synchronous, no network I/O (deterministic-reproducibility guardrail: no hidden retry/timing smoothing). Reuse `driftValidator.ts`'s existing field/shape-checking helpers for `field`/`schema` types instead of reimplementing JSON path traversal. |
| 5 | Run store | `frontend/src/stores/scenarioRunStore.ts` | `recordThreadResult` takes `responseBody`; add `recordAssertionResults(suiteId, stepId, perThread, batch)` action (plain setter — evaluation itself happens in the hook, see Step 6) run once all threads for a step resolve, writing `assertionResults` onto that step. |
| 6 | Runner hook | `frontend/src/hooks/useRunScenarioSuite.ts` | Pass `result.response.body` into `recordThreadResult`; after each step's `Promise.all` resolves, pre-fetch any `schema`-assertion resource field lists via `queryClient.fetchQuery` (shares the TanStack cache with `useFieldListForResource`), call `evaluatePerThreadAssertions`/`evaluateBatchAssertions`, then `recordAssertionResults`. Assertion failure does not halt the suite — it's a reporter, not a gate. |
| 7 | UI — authoring | `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` | Extend `StepDraft` with `assertions`. Add a collapsible per-step "Assertions" section: per-thread rule rows (type/operator/value + add/remove, matching the existing `FieldRow`/`NewFieldRow` list-editing pattern) and a batch "status distribution" row list. No free-text expression field. |
| 8 | UI — results | `frontend/src/features/scenarios/components/ScenarioRunResultsPanel.tsx` | Add a pass/fail badge to each thread chip when per-thread assertions exist; add a batch-assertion summary line per step. Reuse the existing small-mono-chip visual language. |
| 9 | Frontend tests | `scenarioAssertions.test.ts` (new), `useRunScenarioSuite.test.ts`, `ScenarioSuiteFormModal.test.tsx`, `ScenarioRunResultsPanel.test.tsx` | Exhaustive per-type/operator coverage in the engine tests; store/hook wiring; form round-trip; badge rendering. Watch the MSW fan-out gotcha already logged in `CLAUDE.md` §9 (one `let resolve` gets overwritten across concurrent handler invocations) since this hook fires `thread_count` concurrent requests per step. |

**Deferred (not part of this slice):** persisting assertion results (Historical Audit Log — stays ephemeral in `scenarioRunStore`); millisecond-timeline visualization (Concurrency Log Analyzer); Shared Thread Variables; Simultaneous Batch Dispatcher; instrumented proof of same-millisecond firing (separate "True Simultaneous Firing" DOD bullet); any backend-side assertion evaluation or enforcement (stays 100% client-side per the "Laravel must not act as a load-testing relay" guardrail — backend's only role is validating stored-rule shape).

---

## 📐 Implementation Notes — Shared Thread Variables (Implemented 2026-08-04)

**Gap found:** `useRunScenarioSuite.ts` fired `step.url`/`step.headers`/`step.body` raw — no `{{variable}}` interpolation at all, unlike the single-request runner (`useExecuteRequest.ts`). This slice closed that gap and added the coordinator on top of it, since the coordinator needs interpolation to have anywhere to write into.

**Shape (stored in a new nullable `scenario_steps.extract` column, additive, sibling to `assertions`):**

```json
[{ "jsonPath": "data.token", "variableKey": "couponToken" }]
```

**Behavior:** after each step's threads resolve, `extract` rules pull a value out of each thread's response body (`lib/scenarioVariables.ts::extractVariables`) and merge them into the run's shared pool (`mergeThreadVariables`) — deterministically, in ascending `threadIndex` order, never by network-arrival order (arrival order is non-reproducible across runs). Later steps' `url`/`headers`/`body` are interpolated against `[threadVariables, envScope, projectScope, globalScope]` before dispatch. The pool lives in `scenarioRunStore` (ephemeral, cleared with the run) — no new persistence, matching the deferred Historical Audit Log.

**Files:** `database/migrations/2026_08_04_000001_add_extract_to_scenario_steps.php`, `ScenarioStep` model, `HasScenarioStepRules::scenarioStepExtractRules()`, `ScenarioSuiteService::syncSteps`, `ScenarioStepResource`, `frontend/src/types/scenario.ts` (`VariableExtractionRule`, `ScenarioRunResult.threadVariables`), `frontend/src/lib/scenarioVariables.ts` (new), `frontend/src/stores/scenarioRunStore.ts` (`mergeThreadVariables`), `frontend/src/hooks/useRunScenarioSuite.ts`, `ScenarioSuiteFormModal.tsx` (JSON-textarea authoring, matching the shipped `assertions` convention rather than a row-editor), `ScenarioRunResultsPanel.tsx` (variable pool chip line).

**Deferred (not part of this slice):** per-thread-indexed variable namespacing (single flat shared pool only, matching the coupon-code guardrail example verbatim); persisting the variable pool across runs; any backend evaluation of `extract` (validation-only, same boundary as `assertions`).

---

## 📐 Implementation Notes — Simultaneous Batch Dispatcher Telemetry (Implemented 2026-08-04)

**Why:** the `Promise.all` thread fan-out in `useRunScenarioSuite` already existed, but nothing proved the threads actually fired simultaneously rather than sequentially — this slice adds that proof, closing the `Simultaneous Batch Dispatcher` deliverable and `True Simultaneous Firing` DOD row without changing the dispatch loop's shape.

**Mechanism:** each thread's async callback in the `threadIndexes.map(...)` fan-out captures `performance.now()` as its first synchronous statement, before `await dispatch(request)`. Because `Array.prototype.map` invokes its callbacks synchronously and an async function body runs synchronously up to its first `await`, every thread's timestamp is captured in the same JS tick — the actual proof of simultaneity, not an approximation. No new timing/scheduling logic was added (Zero Astronautics-safe).

**Shape:** `ScenarioThreadResult.firedAtMs: number | null` (new field, sibling to `durationMs`/`responseBody`), written via a new `scenarioRunStore.recordThreadFired` action — same ephemeral, no-persistence pattern as the rest of `scenarioRunStore`.

**Files:** `frontend/src/types/scenario.ts` (`ScenarioThreadResult.firedAtMs`), `frontend/src/stores/scenarioRunStore.ts` (`recordThreadFired`), `frontend/src/hooks/useRunScenarioSuite.ts` (timestamp capture before dispatch), `frontend/src/features/scenarios/components/ScenarioRunResultsPanel.tsx` (per-step fire-spread badge, `Zap` icon).

**Deferred (not part of this slice):** the millisecond timeline visualization itself (Concurrency Log Analyzer — needs this telemetry as its data source, separate slice); persisting fire timestamps (Historical Audit Log stays ephemeral).

---

## 📐 Implementation Notes — Concurrency Log Analyzer (Implemented 2026-08-04)

**Why:** `ScenarioThreadResult` already carried `firedAtMs`/`durationMs`/`responseStatus` per thread (Simultaneous Batch Dispatcher Telemetry slice, above) — visualized only as a single fire-spread badge. This slice is pure presentation on data that already exists; no store, hook, or backend change.

**Mechanism:** `ConcurrencyTimeline` (new, pure, prop-driven) renders one row per thread in a step, positioned relative to the step's earliest `firedAtMs` (`relativeStartMs = firedAtMs − min(firedAtMs)`), bar width proportional to `durationMs`, scaled against the step's total span. Bar color follows the existing status-code color semantics (2xx green / 3xx blue / 4xx yellow / 5xx red / unfired muted — `docs/rules/postman-ui.md` Color Semantics). Renders `null` until at least one thread in the step has fired. Mounted under each step's existing thread-chip row in `ScenarioRunResultsPanel`.

**Files:** `frontend/src/features/scenarios/components/ConcurrencyTimeline.tsx` (new), `frontend/src/features/scenarios/components/ScenarioRunResultsPanel.tsx` (mounts it per step).

**Deferred (not part of this slice):** persisting timeline data (stays in Historical Audit Log scope, ephemeral only); zoom/pan interaction (not required by the DOD wording).

---

## 📐 Implementation Notes — Historical Audit Log (Implemented 2026-08-04)

**Why:** `scenarioRunStore` (ADR 015) always was, and remains, ephemeral — it answers "what's happening right now." This slice adds the deferred other half: a backend-persisted history per suite, additive alongside the live store per ADR 015 Consequence 2, closing the last open "Execution Engine & Interface" deliverable.

**Shape (new `scenario_runs` table, additive — see ADR 017 for full rationale):** one row per completed run — `scenario_suite_id`, `created_by`, `passed` (boolean, nullable — `null` means no step in the run had assertions configured), `started_at`/`finished_at`, `steps` (JSON snapshot of the run's `ScenarioStepRun[]`, verbatim from `scenarioRunStore`), `thread_variables` (JSON, the run's Shared Thread Variables pool). No child tables — normalizing per-thread rows would serve no query pattern this phase needs (ADR 017).

**Behavior:** `useRunScenarioSuite` computes `passed` client-side from the same `assertionResults` already evaluated per step (100% client-side, per the "Laravel must not act as a load-testing relay" guardrail — the backend only stores what it's given), then fires a fire-and-forget `POST /scenario-suites/{suite}/runs` after `finishRun()` — a persistence failure never blocks or alters the live run view, matching the existing "assertion failure is a reporter, not a gate" precedent. `ScenarioRunHistorySection` (mounted under the live results in `ScenarioRunResultsPanel`) lists a suite's past runs (`GET /scenario-suites/{suite}/runs`, bounded to the latest 50 via `ScenarioSuite::runs()`) with a pass/fail badge per row, expandable to the same thread-chip/timeline/assertion rendering the live view uses — extracted into `ScenarioStepRunView` so both share one implementation.

**Files:** `backend/database/migrations/2026_08_04_000002_create_scenario_runs_table.php`, `ScenarioRun` model + factory, `ScenarioRunDTO`, `StoreScenarioRunRequest`, `ScenarioRunService`, `ScenarioRunResource`, `ScenarioRunController`, `routes/api.php` (`scenario-suites/{suite}/runs` index/store, `scenario-runs/{run}` show), `ScenarioSuite::runs()`; `frontend/src/types/scenario.ts` (`ScenarioRun`, `CreateScenarioRunPayload`), `features/scenarios/api.ts`, `features/scenarios/queries/useScenarioRunList.ts` + `useScenarioRunMutations.ts`, `hooks/useRunScenarioSuite.ts` (persist-on-finish), `features/scenarios/components/ScenarioStepRunView.tsx` (new, extracted), `ScenarioRunHistorySection.tsx` (new), `ScenarioRunResultsPanel.tsx` (mounts history section).

**Deferred (not part of this slice):** run deletion/retention pruning (not required by the DOD wording — bounded via `limit(50)` instead); pagination beyond that bound; a dedicated frontend consumer of `GET /scenario-runs/{run}` (list responses already carry full `steps`, so nothing calls the single-run endpoint yet, though it exists for REST completeness).

---

## 📐 Implementation Notes — Concurrency Fixture (Race Condition Demo) (Implemented 2026-08-04)

**Why:** the "Race Condition Detection" DOD row was the last unbuilt item — every tool needed to detect a race (Scenario Suite Runner, Concurrency Control Panels, Multi-Thread Assertion Engine, Concurrency Log Analyzer) already existed, but nothing in the domain model had a real, unmocked race to point them at. See ADR 018 for full rationale.

**Shape (new `concurrency_fixtures` table, additive — see ADR 018):** `id`, `created_by` (FK `users`), `slots_remaining`, timestamps. Owned directly by `created_by`, not nested under `Project`.

**Behavior:** `POST /concurrency-fixtures` creates a fixture with a starting `slots_remaining`. `POST /concurrency-fixtures/{id}/claim` is the raced action — `ConcurrencyFixtureService::claim()` re-reads the row, checks `slots_remaining > 0`, then issues a separate `decrement()` query with no `lockForUpdate()`. This is a genuine, unforced TOCTOU gap (no artificial delay/timing-smoothing) — under real concurrent PHP-FPM workers, multiple requests can read the same pre-decrement value and all succeed, over-allocating past zero. Returns `201` on success, `409` (not `422` — that tier is reserved for Form Request validation) when exhausted. `GET /concurrency-fixtures/{id}` inspects current state.

**Files:** `database/migrations/2026_08_04_000003_create_concurrency_fixtures_table.php`, `ConcurrencyFixture` model + factory, `ConcurrencyFixtureDTO`, `StoreConcurrencyFixtureRequest`, `ConcurrencyFixtureService`, `ConcurrencyFixtureResource`, `ConcurrencyFixtureController`, `routes/api.php` (`concurrency-fixtures` store/show/claim), `User::concurrencyFixtures()`; `tests/Feature/ConcurrencyFixtureControllerTest.php` (13 cases: 2xx/401/404/422, plus a sequential-drain-to-zero-then-409 regression).

**Deferred (not part of this slice):** the live verification run itself — build a Project/Endpoint pointed at this backend, an Endpoint for `POST /concurrency-fixtures/{id}/claim`, and a Scenario Suite step (`thread_count: 50`, `delay_ms: 0`, batch assertion `{status:201,count:{eq,1}}` + `{status:409,count:{eq,49}}` against a fixture seeded with `slots_remaining: 1`) using the existing frontend UI — no new frontend code is needed for this, since every piece it exercises already shipped. A failing assertion (more than one `201`) and/or a negative `slots_remaining` on the fixture afterward is the proof this DOD row is waiting on.

---

## 🚧 Scope Boundaries & Guardrails

**Strictly IN Scope:**
- Client-side batch orchestration, simultaneous multi-request firing, and localized concurrency reporting
- Cross-thread assertion tracking (e.g., validating transaction behavior across grouped endpoints)
- Zustand management for real-time runner states (e.g., volatile millisecond logs, active thread status loops)

**Strictly OUT of Scope:**
- Distributed cloud worker fleets, remote cluster coordination, or Kubernetes container provisioning
- Enterprise performance benchmarking, high-volume server stress testing, or DDoS-style volume generation
- Real-time multi-user collaborative execution sync loops

---

## ⚙️ Concurrency & Architecture Guardrails

### 1. Correctness Validation vs. Benchmarking

The single target of this feature layer is checking transactional integrity — not infrastructure limits.

- **Core Target Scenarios:** Inventory count double-allocations, coupon multi-redemptions, or account registration duplicates under load.
- **Example Case:** 50 users redeem the exact same coupon code at the same millisecond.
- **Expected Assertions:** Exactly 1 thread yields `201 Created`; 49 threads yield `422/409 Error`; database inventory states match contract constraints.

### 2. Client-Side Deterministic Execution (No Backend Nodes)

- Batch requests run natively from the client browser window or desktop socket manager directly to the target servers.
- The Laravel backend must **NOT** route requests, orchestrate distributed execution nodes, manage external socket workers, or act as a load-testing relay proxy.
- Laravel stores scenario blueprints; the client handles the network flight.
- The orchestration pipeline must prioritize deterministic reproducibility. Hidden retry logic, variable timing smoothing, or opaque worker scheduling layers are completely prohibited.

### 3. Flat Assertion Constraints (Anti-Overengineering Guard)

- **Allowed Assertions:** Status code matches, explicit key-value equalities, payload length boundaries, and strict Project Resource schema drift validation.
- **Absolutely Forbidden:** Programmable assertion DSLs, customized scripting execution environments, or third-party assertion evaluation plugin engines.

---

## 🎯 Phase 6 Definition of Done

- `[x]` **True Simultaneous Firing** — Client-side network telemetry confirms batch threads are dispatched synchronously inside the same millisecond window. Verified in `frontend/src/hooks/useRunScenarioSuite.test.ts` (per-thread `firedAtMs` spread assertion, 2026-08-04) — see Implementation Notes below.
- `[x]` **Assertion Accuracy** — The assertion processor accurately evaluates collective run conditions (e.g., verifying a rule expecting 49 × `422` and 1 × `200` passes or fails correctly). Verified in `frontend/src/lib/scenarioAssertions.test.ts` (statusDistribution pass/fail/partial cases, 2026-08-04).
- `[ ]` **Race Condition Detection** — The tool successfully uncovers backend transactional race conditions on intentional local test endpoints. Backend fixture built 2026-08-04 (`ConcurrencyFixture` / `POST /concurrency-fixtures/{id}/claim` — see Implementation Notes below, ADR 018). Still not yet verified live — PHPUnit's `RefreshDatabase` feature tests run single-process/single-connection and are inherently serialized, so they only prove the accounting logic, not the race; closing this row requires an actual Scenario Suite run (real thread count, `statusDistribution` batch assertion) against the live endpoint.
- `[x]` **Audit Timeline Clarity** — The Concurrency Log Analyzer accurately traces overlapping thread lifecycles with high-resolution timestamp reporting. Verified in `frontend/src/features/scenarios/components/ConcurrencyTimeline.test.tsx` (relative-offset positioning, status color, mixed fired/unfired boundary, 2026-08-04).
- `[ ]` **Zero Astronautics Check** — Orchestration uses simple, explicit execution loops. No background queuing systems or distributed engine abstractions.
