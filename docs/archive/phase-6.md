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
- [x] **Endpoint-Backed Scenario Steps** — Let a step reference an existing Project Endpoint as the primary authoring path (select-and-chain), instead of requiring every step's method/URL/headers/body to be hand-typed from scratch. Freeform custom steps remain a secondary escape hatch for URLs with no saved Endpoint. Implemented 2026-08-05 — see UI/UX Audit remediation steps 1-4 and Implementation Notes below.
- [x] **Scenario Step Authoring UX Overhaul** — Replace raw JSON textareas (headers/body/assertions/extract) with the same row-editor/picker components the single-request builder already has, add resizable/expandable run dialogs, collapsible+reorderable step cards, and inline per-field validation. Fully implemented — the endpoint-picker authoring path (Finding 1), single-step dry run (Finding 7), Headers/Body row editors (Finding 2), live Assertions/Extract validation (Finding 3), drag-reorder + collapse (Finding 4), the resizable/maximizable dialog primitive (Finding 5), and the Extract Variables jsonPath suggestion chips (Finding 6) have all shipped — see UI/UX Audit below.
- [x] **🔴 Scenario Variable Extraction Persistence (CRITICAL BUG)** — Step-level `extract` rules never wrote to the real environment variable store; they only populated an ephemeral run-display object that was discarded when the run/tab closed. Any later suite (or any later run of the same suite, in a fresh tab) reading `{{authToken}}`/`{{fixtureId}}` would silently get a stale value from an unrelated prior test instead — with zero error surfaced. Fixed 2026-08-05 — see "Implementation Notes — Scenario Suite Critical Fixes (Findings 8 & 9)" below; root cause/repro recorded in the Live Playwright Audit below.
- [x] **🔴 Per-Step Concurrency Override (CRITICAL GAP)** — `thread_count`/`delay_ms` applied to every step in a suite uniformly; there was no way to run setup steps (register/login/create-fixture) once and race only the final step within one suite. The phase's own canonical example — chain an auth flow, then hammer redemption at 50 threads — could not be built as a single suite. Fixed 2026-08-05 — see "Implementation Notes — Scenario Suite Critical Fixes (Findings 8 & 9)" below; see Live Playwright Audit below for full root cause and repro.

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

## 📐 Implementation Notes — Race Condition Detection Live Verification (Verified 2026-08-04)

**Why:** the fixture and every tool needed to exercise it shipped 2026-08-04 (above), but the DOD row explicitly required a live run against the real backend, not PHPUnit's serialized `RefreshDatabase` connection. This slice is that live run — no code changed.

**Environment gotcha found first:** the first two attempts (against the normal `php artisan serve` dev server, no flags) produced clean `1×201 / 49×409` passes with response durations increasing near-linearly per thread (434ms → 1671ms) — a tell that requests were being processed **one at a time**, not concurrently. Laravel's `ServeCommand` (`vendor/laravel/framework/src/Illuminate/Foundation/Console/ServeCommand.php:100-114`) silently forces `PHP_CLI_SERVER_WORKERS` down to a single worker unless `--no-reload` is passed (or `LARAVEL_SAIL` is set) — so the dev server as normally started can never race, regardless of the fixture's code. Recorded as a new `CLAUDE.md` §9 tooling quirk.

**Verification setup:** a disposable sibling container (`docker compose run -d --rm -p 8001:8001 -e PHP_CLI_SERVER_WORKERS=8 app php artisan serve --port=8001 --no-reload`, sharing the same codebase/DB via the existing bind mount and network) gave 8 real concurrent `php -S` worker processes. A `ConcurrencyFixture` seeded with `slots_remaining: 1`, a Project/Endpoint (`POST http://localhost:8001/api/concurrency-fixtures/{id}/claim`), and a Scenario Suite (`thread_count: 50`, `delay_ms: 0`, batch assertion `1×201 eq` + `49×409 eq`) were built via the live frontend UI (Playwright-driven) exactly per the deferred plan above.

**Result — race caught:** thread response durations were non-monotonic (e.g. `745ms, 213ms, 481ms, 301ms, 701ms...`), proving genuine overlapping execution. The run produced `1×201`, `48×409`, and one `500` — the batch assertion **failed** (`409 × eq 49 (got 48)`), exactly the "tool successfully uncovers a race" outcome the DOD row asks for. `storage/logs/laravel.log` on the verification server showed the root cause directly: `PDOException: SQLSTATE[22003]: Numeric value out of range: 1690 BIGINT UNSIGNED value is out of range in '(concurrency_fixtures.slots_remaining - 1)'` — two threads both read `slots_remaining > 0` before either write landed (the unforced TOCTOU gap in `ConcurrencyFixtureService::claim()`, ADR 018), one decrement succeeded to `0`, and a second concurrent decrement attempted to go negative on the unsigned column, throwing instead of silently corrupting state. `GET /concurrency-fixtures/{id}` afterward confirmed `slots_remaining: 0` (not negative — the unsigned column rejected the corrupting write rather than allowing it, but the uncaught exception surfacing as an unhandled `500` is itself the race artifact the Concurrency Fixture was built to expose).

**Files:** none changed — verification only. Temporary infra (the `race-verify-worker` sibling container, extra fixtures/Project/Scenario Suites created for this run) was torn down/discarded after capturing the evidence above.

---

## 📐 UI/UX Audit — Scenario Suite Step Authoring & Run Results (Audited 2026-08-05, all findings implemented)

**Why this audit exists:** every DOD row above is checked, but the audit was requested against the *feature as a user experiences it*, not against the DOD wording. The Scenario Suite Runner is fully wired end-to-end (create → run → assert → persist), but its authoring surface (`ScenarioSuiteFormModal`) never integrated with the rest of the workspace's request-building tooling (`features/request/` — `URLBar`, `MethodSelector`, `HeadersEditor`, `BodyEditor`, `ParamsEditor`, `VariableInput`) or with the Endpoint catalog (`features/endpoints/`) already built in earlier phases. The result is a second, disconnected, lower-fidelity request-authoring surface living inside one modal. Findings below are ordered by user-facing severity, each with file:line evidence.

**📋 Full audit report:** [claude.ai/code/artifact/4fc8d1b6-9711-42cb-9c3b-894350d515c9](https://claude.ai/code/artifact/4fc8d1b6-9711-42cb-9c3b-894350d515c9) — Findings 8 and 9 below (and Findings P1-P5 in the Platform section further down) are the terse TODO-list version of this report. The full report has, per finding: severity badge, Nielsen/cognitive-walkthrough framework citations, an annotated evidence screenshot, root cause, recommended fix, expected improvement, and effort estimate — plus a "Things Done Well" section, an industry-tool comparison, overall UX/production-readiness scores, and a friction-per-effort-ranked roadmap covering the whole audit (not just Findings 8-9). **When implementing any fix below, check the matching finding in the full report first** — the screenshots there are the fastest way to confirm you're reproducing the same bug before and after the fix, and the report's root-cause section is written in more depth than fits here.

### Finding 1 — No way to select an existing Endpoint; every step is retyped from scratch

`ScenarioSuiteFormModal.tsx:406-412` is a bare `<Input>` for `step.url` — a raw string with no relationship to the Project's actual Endpoint catalog (`Endpoint` type — `frontend/src/types/endpoint.ts:13-29`, listed per-project by the existing `useEndpointList` hook). Since the platform's whole reason for existing is "define endpoints once, reuse everywhere," this is the single biggest gap: **the main real-world workflow — chain 3-4 already-defined endpoints (Register → Login → Create Order → Redeem Coupon) into a race scenario — cannot be done by picking anything.** The user must know and hand-type the full URL, then hand-type headers and body as JSON again, even though that exact request may already exist as an Endpoint + Example (`request_headers`/`request_body`/`response_body` on `Example`, confirmed in `frontend/src/types/example.ts:7-11`) elsewhere in the same project. Renaming or moving an Endpoint later silently orphans any Scenario Step that referenced its old URL by hand — there is no reference, only a string copy.

### Finding 2 — Every field that isn't a plain string is a raw multi-line JSON textarea

Headers (`ScenarioSuiteFormModal.tsx:424-433`), Body (`:434-443`), Assertions (`:445-456`), and Extract Variables (`:457-466`) are all bare `<Textarea>` elements the user hand-types JSON into — no key/value row editor, no add/remove-row affordances, no syntax highlighting, no autocomplete. This is a materially lower-fidelity experience than the request builder that already exists for single requests: `features/request/components/HeadersEditor.tsx`, `BodyEditor.tsx`/`JsonBodyEditor.tsx`/`FormBodyEditor.tsx`, and `ParamsEditor.tsx` all give row-based key/value editing today — none of that is reused here. A user comfortable with the rest of the app (never asked to hand-write JSON anywhere else) hits four separate raw-JSON textareas the moment they open a Scenario Suite.

### Finding 3 — Validation is all-or-nothing and only fires on submit

`parseHeadersField`/`parseJsonField`/`parseAssertionsField`/`parseExtractField` (`ScenarioSuiteFormModal.tsx:38-226`) only run inside `handleSubmit` (`:228-285`). A malformed field anywhere produces exactly one banner (`stepParseError`, rendered at `:471-475`) naming the *first* bad step — there's no per-field inline error, no live "this JSON is invalid" indicator while typing, and no way to see all problems across a multi-step suite at once. Fixing a 5-step suite with two bad fields means submit → read error → fix → submit → read next error, repeated.

### Finding 4 — No reordering, no collapse; every step is fully expanded forever

`ScenarioStep.sort_order` (`frontend/src/types/scenario.ts:55`) and the payload's `sort_order: index` (`ScenarioSuiteFormModal.tsx:268`) exist purely as an artifact of array position — `addStep`/`removeStep` (`:199-205`) only append or filter, there is no move-up/move-down/drag-and-drop despite the field existing server-side and despite the app already having drag-and-drop UX elsewhere (folders/endpoint reordering, `docs/rules/frontend.md` DnD conventions). Every step card also renders fully expanded at all times (the `.map` at `:380-467` has no collapsed state) — a realistic 5-8 step chain becomes a long vertical stack of textareas with no way to collapse a step you're not currently editing down to a one-line summary.

### Finding 5 — Dialogs are fixed-size; no resize, no maximize

Both `ScenarioSuiteFormModal.tsx:289` (`sm:max-w-2xl max-h-[90vh] overflow-y-auto`) and `ScenarioRunResultsPanel.tsx:25` (`sm:max-w-xl max-h-[90vh]`) are fixed-dimension `DialogContent` — the shared `Dialog` primitive (`frontend/src/components/ui/dialog.tsx:41-66`) is a `fixed`/centered/`translate`-positioned popup with a static `max-w-*` class and no resize handle or maximize toggle anywhere in the component. This is a platform-wide primitive gap, not scenario-specific, but it bites hardest here: a multi-step suite authoring form and a concurrency timeline view (`ConcurrencyTimeline.tsx`, which scales bar widths against available horizontal space) are exactly the two surfaces in the app that most want more room than a fixed `max-w-xl`/`max-w-2xl` gives.

### Finding 6 — Variable chaining is blind — no autocomplete, no visibility into what's available

`VariableExtractionRule.jsonPath` (`scenario.ts:47-50`) is authored as a hand-typed string in the Extract textarea with zero connection to an actual prior response shape — the user must already know (or guess) the exact field path before ever running the suite once. Contrast with `features/request/components/VariableInput.tsx`, which already solves "what variables exist and where do they come from" for the single-request builder — that component is never reused in the Scenario Suite form. The live run view (`ScenarioRunResultsPanel.tsx:61-78`) does show the resulting `threadVariables` pool, but only *after* a run, and only in the results panel — never while authoring the step that's supposed to consume them.

### Finding 7 — No single-step dry run

The only way to check whether a step's URL/headers/body are even well-formed against the target server is to run the *entire* suite (`ScenarioRunResultsPanel.tsx:43-51`, `execute()` fires every step in order). There's no "send this one step now" affordance, so authoring is fully blind until the whole chain executes — expensive when step 4 of 5 has a typo and steps 1-3 hit real (non-idempotent) endpoints each time.

### Finding 8 — 🔴 CRITICAL: `extract` never persists — it's a display artifact, not a variable store write

**Found via a live end-to-end walkthrough (Playwright), not by reading the code first** — this is exactly the bug the "chain a login token into the next request" workflow is supposed to prevent, and it reproduces on the very first realistic attempt to use it.

**Repro:** built a 3-step suite (Register → Login → Create Coupon Fixture) with `extract` rules on steps 2/3 (`{"jsonPath": "token", "variableKey": "authToken"}`, scope `env`). The run's own `ScenarioRunResultsPanel` "Shared Thread Variables" line showed fresh, correct values immediately after the run. A second suite referencing `{{authToken}}`/`{{fixtureId}}` at 50 threads then returned `50×409`/`0×201`. Querying `environment_variables` directly showed the persisted `fixtureId` was a stale value from an unrelated manual test made ~20 minutes earlier — the Setup suite's extraction had never touched the row.

**Root cause, confirmed by inspection:** `useRunScenarioSuite.ts:182-189` calls `mergeThreadVariables` for each step's `extract` rules, which resolves to `scenarioRunStore.ts:111-121` — a **plain Zustand `set()`** scoped to `runs[suiteId].threadVariables`, i.e. that tab's in-memory run state. **No API call exists anywhere in this path.** Compounding it: `VariableExtractionRule` (`frontend/src/types/scenario.ts:47-50`) has no `scope` field at all — the `"scope":"env"` a user types into the Extract Variables textarea is parsed and silently dropped, since the type (and therefore the parser) never modeled a scope in the first place. The only thing "Shared Thread Variables" actually shares is *within that one run's own display* — later steps in the *same* run correctly read it (which is why the Setup suite's own steps 2→3 chaining looked fine), but nothing outside that run ever can.

**Contrast — this exact problem is already solved elsewhere in the codebase:** the single-request builder's Extractions tab (`ScriptsEditor.tsx`, part of `features/request/`) genuinely persists. `useExecuteRequest.ts:196-229` — for `rule.scope === 'env'` — calls `upsertEnvVariable.mutate({ key, value: extracted })` (line 222), a real mutation (`useEnvironments.ts:142-162`, `useUpsertEnvironmentVariable`) that POSTs/PATCHes the backend and invalidates the same query cache the Variables panel and `envScope` seeding both read from (`useEnvironments.ts:90-97`). The fix for this finding is not new plumbing — it's routing the Scenario Suite path through the mutation that already works one file tree over.

### Finding 9 — 🔴 CRITICAL: concurrency is suite-wide, so the phase's own canonical example can't be built in one suite

Setting `thread_count: 50` on a suite applies it to **every** step (`ScenarioSuiteFormModal.tsx:329-338` renders exactly one Thread count field for the whole suite; `useRunScenarioSuite.ts:100` fans out every step at `suite.thread_count` with no per-step override in the data model at all). Building the literal instruction — "chain Register → Login → Create Fixture → Redeem Coupon, then race the last step at 50 threads" — as one suite sends 50 concurrent registrations at the same email (49 correctly `422`, but 50 wasted requests for one useful account) and creates 50 orphaned `ConcurrencyFixture` rows before the race step ever runs. The workaround that actually works — split into a 1-thread "Setup" suite and a 50-thread "Concurrency" suite that only contains the raced step, wiring the hand-off through the Variables panel — is not something the UI suggests anywhere; it had to be reverse-engineered from the runner's fan-out behavior.

**Secondary, related finding surfaced by the same repro:** the naive single-suite run's *overall* status collapsed to `failed` in Run History even though the race step's own batch assertion (`1×201 eq`/`49×409 eq`) passed outright — the one interesting result of the run is invisible without expanding every step. `ScenarioRunHistorySection`'s list rendering appears to AND every step's pass/fail into one boolean with no per-step breakdown surfaced at the list level. Recommend a per-step chip row (or a `3/4 steps passed` fraction) in place of the single collapsed word.

### Proposed remediation (bottom-up slice — steps 1-7 and 10-16 implemented 2026-08-05, steps 8-9 implemented 2026-08-06, see Implementation Notes below)

| Step | Layer | Change | Notes |
|:-----|:------|:-------|:------|
| 1 | `[x]` Backend | Additive nullable `scenario_steps.endpoint_id` (FK `endpoints`, `nullOnDelete`) | Sibling to the existing `assertions`/`extract` columns — same additive pattern. Endpoint deletion nulls the reference rather than cascading; the step's already-copied `method`/`url`/`headers`/`body` keep working standalone (a step is a snapshot at authoring time, not a live join). |
| 2 | `[x]` Backend validation/DTO/Resource | `HasScenarioStepRules`, `ScenarioSuiteService`, `ScenarioStepResource` | Superseded from the original proposal — `endpoint_id` is a plain optional string at the `HasScenarioStepRules` layer (sibling to `resource_id`/`folder_id` on `StoreEndpointRequest`); the scoped-project check landed as `ScenarioSuiteService::validateStepEndpoints` (`Rule::exists('endpoints','id')->where('project_id', ...)`, called from both `create`/`update` before `syncSteps`), mirroring `EndpointService::validateBeforeCreate`/`validateBeforeUpdate`'s existing pattern for `resource_id`/`folder_id`/`request_schema_id`. A cross-tenant or nonexistent `endpoint_id` is a 422, not a 404 — matching that precedent (see ADR 019). |
| 3 | `[x]` Frontend — picker | New `EndpointPicker` combobox in `ScenarioSuiteFormModal`, backed by the existing `useEndpointList(projectId)` | Selecting an Endpoint auto-fills `method`/`url` (`combineBaseAndPath(project.base_url, endpoint.path)`, the same resolution `URLBar` uses) and best-effort pre-fills headers/body from that Endpoint's lowest-`order` `Example` (`request_headers`/`request_body`) — all pre-filled fields stay editable, not locked, since a scenario step legitimately needs different data per thread/step than the saved example. |
| 4 | `[x]` Frontend — mode toggle | `StepDraft.mode: 'endpoint' \| 'custom'` | `'endpoint'` (default, primary path) shows the picker; `'custom'` (secondary, explicit opt-in) keeps today's freeform URL input for cases with no saved Endpoint (e.g. the Concurrency Fixture demo's disposable verification port). Freeform capability is preserved, just demoted from "the only option" to "escape hatch." |
| 5 | `[x]` Frontend — row editors | Reuse `HeadersEditor`/`BodyEditor` patterns from `features/request/components/` in place of the raw Headers/Body `Textarea`s | UI-layer only — the wire shape (`Record<string, string>` headers, JSON body) is unchanged, so no backend/DTO change needed here. Superseded from the original proposal for Headers specifically — see Implementation Notes below for why literal `HeadersEditor` reuse wasn't possible. |
| 6 | `[x]` Frontend — validation | Move `parseHeadersField`/`parseAssertionsField`/`parseExtractField` checks to per-field `onBlur`/live validation, rendered inline under each field | Keep the final submit-time check as a safety net; stop making it the *only* check. |
| 7 | `[x]` Frontend — reorder/collapse | Drag-and-drop step reordering writing real `sort_order`; per-step collapse to a one-line summary (`METHOD` badge + label + URL truncated) with click-to-expand | Matches the existing DnD conventions already used for folders/endpoints (`docs/rules/frontend.md`) — see Implementation Notes below. |
| 8 | `[x]` Frontend — dialogs | Add a resize handle or maximize toggle to the shared `Dialog`/`DialogContent` primitive (`components/ui/dialog.tsx`) | Platform-wide primitive change — benefits every dialog, not just scenarios, so it should land as its own slice with its own tests rather than a scenario-only hack. |
| 9 | `[x]` Frontend — variable autocomplete | Reuse `VariableInput.tsx`'s variable-source logic for the Extract `jsonPath` field | Superseded from the original proposal — `VariableInput.tsx` resolves `{{var}}` *names*, not response-body *paths*, so it doesn't fit this field's actual gap. Shipped instead as "insert from last run" suggestion chips sourced from the step's own dry run (Finding 7) response body, per this row's own original reasoning: a jsonPath needs a real response shape, genuinely only available after at least one run. |
| 10 | `[x]` Frontend — dry run | A "Send" button per step (reuses the `dispatch()`/`interpolate()` primitives directly, not the `thread_count` fan-out) | Read-only preview — never persists a `ScenarioRun`, purely an authoring aid. |
| 11 | `[x]` 🔴 Frontend — extraction persistence (Finding 8) | `frontend/src/types/scenario.ts` | Add `scope: 'env' \| 'project' \| 'global'` to `VariableExtractionRule` (currently missing entirely). |
| 12 | `[x]` 🔴 Frontend — extraction persistence (Finding 8) | `frontend/src/hooks/useRunScenarioSuite.ts` | After each step's `extract` merge into `scenarioRunStore`, also call `upsertEnvVariable.mutate({ key: variableKey, value })` per rule (reuse the exact mutation `useExecuteRequest.ts:222` already calls) — one write per extracted variable, scoped per the new `scope` field. Keep the in-memory `threadVariables` merge as-is for the run's own live display; add the real persistence alongside it, not instead of it. |
| 13 | `[x]` 🔴 Frontend — extraction persistence (Finding 8) | `ScenarioRunResultsPanel.tsx` | Superseded — Step 12 landed in the same slice, so the "Shared Thread Variables" pool is now genuinely persisted; no run-local/not-saved label was needed. |
| 14 | `[x]` 🔴 Backend + Frontend — per-step concurrency (Finding 9) | `scenario_steps` migration + `HasScenarioStepRules` + `ScenarioStepResource` + `types/scenario.ts` | Additive nullable `scenario_steps.thread_count`/`delay_ms` (sibling pattern to `assertions`/`extract`), falling back to the suite-level value when null. |
| 15 | `[x]` 🔴 Frontend — per-step concurrency (Finding 9) | `useRunScenarioSuite.ts:100`, `ScenarioSuiteFormModal.tsx:329-338` | Fan-out reads `step.thread_count ?? suite.thread_count` per step instead of always the suite value; form gains an optional per-step override field (collapsed by default, so simple suites don't get more complex). |
| 16 | `[x]` Frontend — History status granularity (Finding 9, secondary) | `ScenarioRunHistorySection.tsx` | Replace the single collapsed pass/fail word with a per-step chip row or an `N/M steps passed` fraction, so a passing race-step assertion is visible without expanding a run whose setup steps failed for unrelated reasons. |

**Scope note:** none of the above changes the assertion/extract/dispatch *engine* — `scenarioAssertions.ts`, `scenarioVariables.ts`, `useRunScenarioSuite.ts`'s fan-out logic, and the persisted `scenario_steps.assertions`/`extract` JSON shapes are all unaffected. This is exclusively an authoring-surface and run-dialog UX change, plus one additive `endpoint_id` column, one additive `scope` type field, and one additive `thread_count`/`delay_ms` per-step override pair — it does not touch the Flat Assertion Constraints guardrail, does not add a scripting/expression engine, and does not move any orchestration to the backend (Guardrail 2/3 both still hold).

**Status:** steps 11-16 (Findings 8 & 9, both 🔴 critical, plus the History status-granularity secondary finding) shipped 2026-08-05 — see "Implementation Notes — Scenario Suite Critical Fixes (Findings 8 & 9)" below. Steps 1-4 (Finding 1, the endpoint-picker/mode-toggle authoring path) also shipped 2026-08-05 — see "Implementation Notes — Endpoint-Backed Scenario Steps (Finding 1)" below. Step 10 (Finding 7, single-step dry run) shipped 2026-08-05 — see "Implementation Notes — Scenario Step Dry Run (Finding 7)" below. Step 5 (Finding 2, Headers/Body row editors) shipped 2026-08-05 — see "Implementation Notes — Scenario Step Row Editors (Finding 2)" below. Step 6 (Finding 3, live Assertions/Extract validation) shipped 2026-08-05 — see "Implementation Notes — Scenario Step Live Field Validation (Finding 3)" below. Step 7 (Finding 4, drag-reorder + collapse) shipped 2026-08-05 — see "Implementation Notes — Scenario Step Reorder & Collapse (Finding 4)" below. Step 8 (Finding 5, resizable/maximizable dialog primitive) shipped 2026-08-06 — see "Implementation Notes — Resizable Dialog Primitive (Finding 5)" below. Step 9 (Finding 6, `jsonPath` variable autocomplete) shipped 2026-08-06 — see "Implementation Notes — Scenario Step Extract-Variable Autocomplete (Finding 6)" below. Every remediation step in this table is now shipped; per-thread variable namespacing remains out of scope per the existing Shared Thread Variables notes above.

---

## 📐 Implementation Notes — Scenario Suite Critical Fixes (Findings 8 & 9) (Implemented 2026-08-05)

**Why:** both Findings 8 and 9 above were marked 🔴 critical — extraction silently never persisted past the ephemeral run display, and concurrency being suite-wide made the phase's own canonical example (chain setup steps once, then race only the last step) impossible to build in one suite. Remediation steps 11-16 close both, plus the History status-granularity secondary finding surfaced by the same repro. Steps 1-10 (Findings 1-7, the endpoint-picker/row-editor authoring overhaul) are unrelated to these two bugs and remain deferred.

**Finding 8 — extraction persistence:** `VariableExtractionRule` (`frontend/src/types/scenario.ts`) gained an optional `scope: 'env' | 'project' | 'global'` field, mirroring `ChainRule.scope` (`types/chain.ts`) — missing/undefined defaults to `'env'`, matching the scope the shipped JSON shape always implicitly assumed. `useRunScenarioSuite.ts`'s extract handling still merges into `scenarioRunStore` for the run's own live/ephemeral display (unchanged), but now also calls the real upsert mutation per rule — `useUpsertEnvironmentVariable`/`useUpsertProjectVariable` (env/project) or `useUIStore`'s `upsertGlobalVariable` (global) — the exact same mutations `useExecuteRequest.ts:212-226`'s chain-rule extraction already calls, reused verbatim rather than reimplemented. The project-scope call always targets `suite.project_id` (the suite's own fixed project), not `useUIStore.selectedProjectId` (the currently-open project tab) — more correct than the `useExecuteRequest.ts` precedent, since a scenario suite doesn't move between projects the way an open tab can. Backend: `scenario_steps.extract.*.scope` is now validated (`HasScenarioStepRules::scenarioStepExtractRules()`, `Rule::in(['env','project','global'])`) — validation-only, same boundary as the rest of `extract`/`assertions` (no backend evaluation).

**Finding 9 — per-step concurrency override:** additive nullable `scenario_steps.thread_count`/`delay_ms` columns (migration `2026_08_05_000001_add_thread_count_delay_ms_to_scenario_steps.php`, sibling pattern to `assertions`/`extract`) — `null` inherits the suite-level value. `useRunScenarioSuite.ts`'s fan-out now computes `step.thread_count ?? suite.thread_count` (both for seeding `scenarioRunStore`'s initial thread array and for the actual `Promise.all` fan-out) and `step.delay_ms ?? suite.delay_ms` for the pre-step sleep, instead of always reading the suite-level value — this is what makes "1-thread Register/Login setup steps, then a 50-thread race on the last step" buildable as a single suite. `ScenarioSuiteFormModal.tsx` gained two small optional per-step number inputs (placeholder shows the suite default so an unset field's inherited value is visible), kept visually secondary per the audit's "collapsed by default" guidance rather than a togglable disclosure (avoided extra UI-state complexity for two number fields).

**Finding 9 secondary — History status granularity:** `ScenarioRunHistorySection.tsx` now computes a per-step pass/fail (mirroring `useRunScenarioSuite.ts`'s existing `overallPassed()` logic, scoped to one step) and renders an `N/M steps passed` fraction (counting only steps that configured assertions) next to the existing overall `PassedBadge`, so a passing race-step assertion stays visible even when the run's aggregate `passed` collapsed to `false` because an unrelated setup step's assertion failed.

**Files:** `backend/database/migrations/2026_08_05_000001_add_thread_count_delay_ms_to_scenario_steps.php`, `ScenarioStep` model (fillable/casts), `HasScenarioStepRules` (`thread_count`/`delay_ms`/`extract.*.scope` rules), `ScenarioStepResource`, `ScenarioSuiteService::syncSteps`, `tests/Feature/ScenarioSuiteControllerTest.php` (+8 cases: valid/invalid `extract.*.scope`, valid/invalid step `thread_count`/`delay_ms`); `frontend/src/types/scenario.ts`, `frontend/src/hooks/useRunScenarioSuite.ts`, `frontend/src/hooks/useRunScenarioSuite.test.ts` (+5 cases), `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` + `.test.tsx` (+4 cases), `frontend/src/features/scenarios/components/ScenarioRunHistorySection.tsx` + `.test.tsx` (+1 case), `frontend/src/test/handlers.ts` (fixture/mock-handler field sync).

**Deferred (not part of this slice):** Findings 1-7 (endpoint picker, row editors, reorder/collapse, resizable dialogs, dry run — remediation steps 1-10); per-thread variable namespacing (out of scope per the existing Shared Thread Variables notes); a togglable/collapsed disclosure for the per-step concurrency override fields (shipped as always-visible-but-compact instead).

---

## 📐 Implementation Notes — Endpoint-Backed Scenario Steps (Finding 1) (Implemented 2026-08-05)

**Why:** Finding 1 above was the single biggest gap in the same audit — every scenario step was retyped from scratch with no relationship to the Project's Endpoint catalog, so the platform's core "define once, reuse everywhere" workflow (chain Register → Login → Create Order → Redeem Coupon) couldn't be built by picking anything. Remediation steps 1-4 close this. Steps 5-10 (Findings 2-7 — row editors, live validation, reorder/collapse, resizable dialogs, variable autocomplete, dry run) are unrelated to this gap and remain deferred.

**Schema + validation:** additive nullable `scenario_steps.endpoint_id` (migration `2026_08_05_000002_add_endpoint_id_to_scenario_steps.php`, `foreignUlid(...)->nullOnDelete()`, sibling pattern to `assertions`/`extract`/`thread_count`/`delay_ms`) — a step is a snapshot at authoring time, not a live join, so Endpoint deletion nulls the reference and the step's own already-copied `method`/`url`/`headers`/`body` keep working standalone. `HasScenarioStepRules` accepts `endpoint_id` as a plain optional string (no `exists` check at the FormRequest layer), matching the existing `resource_id`/`folder_id` pattern on `StoreEndpointRequest`/`UpdateEndpointRequest`. The actual cross-tenant guard is `ScenarioSuiteService::validateStepEndpoints` — `Validator::validate($stepsData, ['*.endpoint_id' => Rule::exists('endpoints','id')->where('project_id', $project->id)])`, called from both `create` and `update` before `syncSteps` persists — reusing the exact scoped-`Rule::exists` pattern `EndpointService::validateBeforeCreate`/`validateBeforeUpdate` already uses for `resource_id`/`folder_id`/`request_schema_id`, rather than inventing a new validation shape (see ADR 019). A cross-tenant or nonexistent `endpoint_id` is a 422, consistent with that precedent.

**Frontend — picker + mode toggle:** new `EndpointPicker` (`frontend/src/features/scenarios/components/EndpointPicker.tsx`), a search-and-select combobox backed by the existing `useEndpointList(projectId)` — no new query, reuses the same cache the Endpoint list panel already populates. Follows the codebase's established combobox convention (`MembersTab.tsx`'s `InviteRow` — absolute-positioned `div` of buttons under an `Input`, not a `cmdk`/`Command` primitive, since none exists here yet). `ScenarioSuiteFormModal`'s `StepDraft` gained `mode: 'endpoint' | 'custom'` (new steps default to `'endpoint'`) and `endpointId`. Selecting an Endpoint auto-fills `method` and `url` — `combineBaseAndPath(project.base_url, endpoint.path)`, the same helper `URLBar` uses to compute its resolved-base-URL preview, with `project` read from the already-cached `useProjectList()` result rather than a new per-suite project fetch — and best-effort pre-fills `headers`/`body` from that Endpoint's lowest-`order` Example (`queryClient.fetchQuery` against the existing `exampleListQueryKey`, so a previously-opened `ExampleManager` for that endpoint is served from cache). All pre-filled fields stay directly editable afterward; a "Use custom URL instead" toggle switches to the original freeform method/URL inputs and clears `endpointId`.

**Files:** `backend/database/migrations/2026_08_05_000002_add_endpoint_id_to_scenario_steps.php`, `ScenarioStep` model (fillable + `endpoint()` relation), `HasScenarioStepRules` (`steps.*.endpoint_id` rule), `ScenarioStepResource`, `ScenarioSuiteService` (`validateStepEndpoints`, `syncSteps`), `tests/Feature/ScenarioSuiteControllerTest.php` (+3 cases: valid same-project reference, cross-tenant 422, update-path sync); `frontend/src/types/scenario.ts`, `frontend/src/features/scenarios/components/EndpointPicker.tsx` + `.test.tsx` (new, 6 cases), `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` + `.test.tsx` (+4 cases, plus a toggle-to-custom-mode fix-up on 10 pre-existing step-authoring tests since new steps now default to `'endpoint'` mode), `frontend/src/hooks/useRunScenarioSuite.test.ts` (fixture field sync), `frontend/src/test/handlers.ts` (fixture/mock-handler field sync).

**Deferred (not part of this slice):** Findings 2-7 (row editors, live validation, reorder/collapse, resizable dialogs, variable autocomplete, dry run — remediation steps 5-10).

---

## 📐 Implementation Notes — Scenario Step Dry Run (Finding 7) (Implemented 2026-08-05)

**Why:** Finding 7 above was the only remaining authoring gap with no workaround at all — every other step field could at least be hand-edited and verified by running the whole suite, but a typo in step 4 of a 5-step chain was only ever discoverable by re-running steps 1-3's real (often non-idempotent) side effects every time. Remediation step 10 closes this. Steps 5-9 (Findings 2-6 — row editors, live validation, reorder/collapse, resizable dialogs, variable autocomplete) are unrelated to this gap and remain deferred.

**Behavior:** each step row in `ScenarioSuiteFormModal` gained a "Send" icon button (next to the existing Remove button) that fires that one step exactly once — thread_count fixed at 1, entirely bypassing `useRunScenarioSuite`'s fan-out — via the same `dispatch()` (`lib/requestDispatcher.ts`) and `interpolate()`/`buildVariableMap()` (`lib/interpolation.ts`) primitives the real run already uses. Variable scope is env → project → global (the same three scopes `useRunScenarioSuite.ts` builds per-step), deliberately excluding the Shared Thread Variables pool since a dry run happens before the suite has ever executed and there is nothing in that pool yet. The step's `headersText`/`bodyText` are validated with the same `parseHeadersField`/`parseJsonField` helpers the submit path already uses — a malformed field shows its inline error and never reaches `dispatch()`. Body inclusion is gated by `BODY_METHODS.has(step.method)`, matching `useRunScenarioSuite.ts`/`useExecuteRequest.ts` exactly — caught by quality-gate review: without this gate, a GET step with a leftover body value would throw inside `fetch()` (GET/HEAD requests cannot carry a body) instead of previewing what the real run would actually send. The response (status, duration, a body preview truncated to 200 chars) renders inline under the step's fields; a failed/errored dispatch (network failure, CORS, proxy rejection) renders its error message in the same slot instead of a status code. Nothing here is persisted — no `ScenarioRun` is created, matching the audit's own "read-only preview" framing — and the result clears when the modal is reopened for a different suite.

**Files:** `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (`handleDryRun`, `dryRunResults` state, Send button, inline result row) + `.test.tsx` (+5 cases: success response rendering, GET-with-body fidelity regression, invalid-JSON-blocks-dispatch, failed-fetch error rendering, Send button disabled mid-flight).

**Deferred (not part of this slice):** Findings 2-6 (row editors, live validation, reorder/collapse, resizable dialogs, variable autocomplete — remediation steps 5-9).

---

## 📐 Implementation Notes — Scenario Step Row Editors (Finding 2) (Implemented 2026-08-05)

**Why:** Finding 2 above was the next-highest-severity authoring gap after Finding 1 (endpoint picker) — every non-string step field was a raw multi-line JSON textarea, a materially lower-fidelity experience than the rest of the workspace. Remediation step 5 closes the Headers and Body half of that gap. Steps 6-9 (live per-field validation for the fields that remain raw JSON — Assertions/Extract —, reorder/collapse, resizable dialogs, variable autocomplete) are unrelated to this slice and remain deferred.

**Scope decision — why `HeadersEditor`/`BodyEditor` weren't reused literally for Headers:** `HeadersEditor.tsx` is hard-wired to `useUIStore.requestDrafts[tabId]` (the single-request builder's per-tab Zustand draft) — a Scenario Step's headers live in `ScenarioSuiteFormModal`'s own local `StepDraft[]` state, not a workspace tab. Shoehorning scenario steps into the tab-keyed global store to reuse the component literally would couple two unrelated features and violate the "UI state owned by the right feature" boundary (`docs/rules/frontend.md`). Instead, a new local, props-driven row editor (`StepHeaderRows.tsx`) mirrors `HeadersEditor`'s row UX — key/value pair, remove button, add-row affordance, `VariableInput` for `{{var}}` autocomplete — without the tab coupling. **Body** *is* a literal reuse: `JsonBodyEditor.tsx` is already pure `value`/`onChange`/`isInvalid`/`placeholder` props with no store dependency, so it drops in unchanged in place of the raw `Textarea`.

**Behavior:** `StepDraft.headersText: string` (raw JSON) became `StepDraft.headers: {id,key,value}[]` (structured rows) — the submitted wire shape is unchanged (`Record<string,string>`, built from non-blank-key rows via `headerRowsToRecord`). This structurally closes part of Finding 3's validation gap for Headers as a side effect: a header field can no longer contain malformed JSON at all, since there is no longer a JSON textarea for it — the remaining Finding 3 surface (Assertions/Extract) is still raw-JSON-textarea and still deferred to step 6. Header row autocomplete suggestions are built locally from the modal's own already-fetched `envVarRows`/`projectVarRows`/`globalVariables` (not `useAllVariableSuggestions()`, which reads `useUIStore.selectedProjectId` — the open tab's project, not necessarily this suite's own `projectId` — the same mismatch the Finding 8 persistence fix deliberately avoided). Body kept its existing `bodyText: string` raw-JSON state; only the input widget changed (`Textarea` → `JsonBodyEditor`, same placeholder, same `parseJsonField` validation path), so `BodyEditor.tsx`'s Form-mode/DTO-prefill toggle is out of scope for this slice (no DTO concept per scenario step).

**Files:** `frontend/src/features/scenarios/components/StepHeaderRows.tsx` (new) + `.test.tsx` (new, 6 cases); `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (`StepDraft.headers`, `recordToHeaderRows`/`headerRowsToRecord`, `headerSuggestions` memo, Body field → `JsonBodyEditor`) + `.test.tsx` (rewrote the endpoint-picker headers-prefill assertion to read row inputs instead of parsing a textarea; +3 cases: add/remove header row round-trips into the submit payload, blank-key rows dropped).

**Deferred (not part of this slice):** Steps 6-9 (Findings 3-6 — live inline validation for Assertions/Extract, drag-reorder + collapse, resizable/maximizable `Dialog` primitive, `jsonPath` variable autocomplete); Body Form-mode/DTO-field prefill.

---

## 📐 Implementation Notes — Scenario Step Live Field Validation (Finding 3) (Implemented 2026-08-05)

**Why:** Finding 3 above was the next-highest-severity authoring gap after Findings 1 and 2 (endpoint picker, Headers/Body row editors) — `parseAssertionsField`/`parseExtractField` only ran inside `handleSubmit`, so a malformed field anywhere surfaced as exactly one submit-time banner naming the first bad step, with no per-field indicator while typing. Remediation step 6 closes the remaining raw-JSON surface (Assertions/Extract — Headers/Body were already resolved by the Finding 2 row-editor slice). Steps 7-9 (reorder/collapse, resizable dialogs, variable autocomplete) are unrelated to this gap and remain deferred.

**Behavior:** each step's Assertions and Extract `Textarea` gained an `onBlur` handler that marks that field "touched" (new local `fieldTouched` state in `ScenarioSuiteFormModal`, reset when the modal opens — component-local `useState`, sibling to the existing `dryRunResults`/`stepParseError` state, not global UI state). Once touched, the field re-validates live on every keystroke via the same pure `parseAssertionsField`/`parseExtractField` helpers `handleSubmit` already calls — an invalid, non-blank value renders an amber-400 border (matching `JsonBodyEditor`'s existing invalid-state treatment) and a field-specific inline error message beneath the textarea. Gating on "touched" (rather than validating from the first keystroke) avoids flagging a JSON object as invalid while the user is still mid-way through typing it. The submit-time `stepParseError` banner is unchanged and remains the safety net for untouched or freshly-added steps.

**Files:** `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (`StepFieldTouched`, `fieldTouched` state, `touchField`, inline error rendering for Assertions/Extract) + `.test.tsx` (+6 cases: invalid/valid blur for each field, error clears when corrected after touch).

**Deferred (not part of this slice):** Steps 7-9 (Findings 4-6 — drag-reorder + collapse, resizable/maximizable `Dialog` primitive, `jsonPath` variable autocomplete).

---

## 📐 Implementation Notes — Scenario Step Reorder & Collapse (Finding 4) (Implemented 2026-08-05)

**Why:** Finding 4 above was the next-highest-severity authoring gap after Findings 1-3 (endpoint picker, Headers/Body row editors, live Assertions/Extract validation) — `ScenarioStep.sort_order` existed only as an artifact of array position with no move-up/move-down/drag-and-drop, and every step card rendered fully expanded forever, turning a realistic 5-8 step chain into a long vertical stack of textareas. Remediation step 7 closes both halves of this gap. Steps 8-9 (resizable/maximizable `Dialog` primitive, `jsonPath` variable autocomplete) are unrelated to this gap and remain deferred.

**Extraction required, not incidental refactoring:** `@dnd-kit`'s `useSortable()` is a hook and cannot be called from inside `form.steps.map(...)` — the same constraint that already made `EndpointRow`/`FolderRow` their own components for the existing folder/endpoint DnD. The per-step JSX (previously inline in `ScenarioSuiteFormModal`'s step `.map()`) was extracted into a new `ScenarioStepCard` component for this reason. The pure step-draft types and helpers it shares with the modal (`StepDraft`, `FormState`, `DryRunResult`, `StepFieldTouched`, `parseAssertionsField`, `parseExtractField`, `parseJsonField`, `statusColorClass`, `recordToHeaderRows`, `headerRowsToRecord`, `newStepDraft`, `defaultForm`) moved out to `frontend/src/lib/stepDraft.ts` — sibling to the existing `scenarioAssertions.ts`/`scenarioVariables.ts` pure-logic modules — rather than one component importing them from the other, which would have created a circular import between `ScenarioSuiteFormModal.tsx` and `ScenarioStepCard.tsx`.

**Behavior:** the step list is wrapped in a `DndContext`/`SortableContext` (`PointerSensor`, `activationConstraint: { distance: 5 }`, matching `FolderTreePanel.tsx`'s existing sensor config exactly). Each `ScenarioStepCard` renders a `GripVertical` drag handle (`useSortable({ id: step.key })`, `opacity-50` while dragging — same visual language as `EndpointRow`). `onDragEnd` calls the new pure `reorderSteps(steps, activeKey, overKey)` helper (`frontend/src/lib/stepDraft.ts`, wraps `@dnd-kit/sortable`'s own `arrayMove`), reordering the modal's local `StepDraft[]` state directly — no per-drag API call, since steps are only persisted as `sort_order: index` on submit (unchanged). A new chevron toggle per card flips a `collapsedKeys: Set<string>` (local `useState` in the modal, sibling to `fieldTouched`/`dryRunResults`, reset alongside them on modal open) — collapsed renders a one-line summary (`MethodBadge` + label + truncated URL) in place of the full field set; Send and Remove stay available in both states. New steps and pre-existing steps in edit mode default to expanded (`collapsedKeys` starts empty), preserving prior behavior exactly until a user explicitly collapses a card.

**Files:** `frontend/src/lib/stepDraft.ts` (new — extracted `StepDraft`/`FormState`/`DryRunResult`/`StepFieldTouched` types, `parseAssertionsField`/`parseExtractField`/`parseJsonField`/`statusColorClass`, `recordToHeaderRows`/`headerRowsToRecord`/`newStepDraft`/`defaultForm`, plus new `reorderSteps`) + `.test.ts` (new, 5 cases: move earlier/later, no-op on same/missing key); `frontend/src/features/scenarios/components/ScenarioStepCard.tsx` (new — extracted per-step card, drag handle, collapse toggle) + `.test.tsx` (new, 9 cases: expanded field set, drag handle label, collapse/expand toggle calls, disabled Send on blank URL, Remove, collapsed summary rendering, untitled-step fallback, buttons still present when collapsed); `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (`DndContext`/`SortableContext`, `handleDragEnd`, `collapsedKeys` state, replaced the inline step `.map()` with `<ScenarioStepCard>`) + `.test.tsx` (+3 cases: drag handles present per step, collapsed step still submits its full data, expand restores fields; 2 pre-existing dry-run status-query tests updated to disambiguate from `@dnd-kit`'s own hidden `role="status"` live region).

**Deferred (not part of this slice):** Steps 8-9 (Findings 5-6 — resizable/maximizable `Dialog` primitive, `jsonPath` variable autocomplete).

---

## 📐 Implementation Notes — Resizable Dialog Primitive (Finding 5) (Implemented 2026-08-06)

**Why:** Finding 5 above was the last remaining authoring-surface gap after Findings 1-4 (endpoint picker, Headers/Body row editors, live Assertions/Extract validation, drag-reorder + collapse) — both `ScenarioSuiteFormModal` and `ScenarioRunResultsPanel` are fixed-dimension `DialogContent`s (`sm:max-w-2xl`/`sm:max-w-xl`, both capped `max-h-[90vh]`) with no resize handle or maximize toggle anywhere in the shared `Dialog` primitive. Remediation step 8 closes this. Step 9 (Finding 6, `jsonPath` variable autocomplete) is unrelated to this gap and remains deferred.

**Behavior:** `DialogContent` (`frontend/src/components/ui/dialog.tsx`) gained an opt-in `maximizable?: boolean` prop (default `false` — the other 21 `DialogContent` consumers in the codebase are byte-for-byte unaffected). When `true`, a `Maximize2`/`Minimize2` (lucide-react) ghost icon-sm toggle button renders grouped with the existing close button in one `absolute top-2 right-2 flex` wrapper (previously the close button alone held that position). Clicking it flips local `isMaximized` state and applies `inset-4 h-auto w-auto max-w-none max-h-none translate-x-0 translate-y-0` via `cn()` — `tailwind-merge` resolves the conflict with the base/consumer size classes, since maximized classes are passed last. `ScenarioSuiteFormModal.tsx:320` and `ScenarioRunResultsPanel.tsx:25` both pass `maximizable` — the two dialogs the audit named as needing more room most (a multi-step suite authoring form and a `ConcurrencyTimeline` that scales bar widths against available horizontal space). This is a platform-wide primitive change (any other `DialogContent` consumer can opt in with the same one-word prop), matching the audit's "should land as its own slice with its own tests rather than a scenario-only hack" recommendation, and needed no migration, DTO, or backend change — pure frontend UI.

**Files:** `frontend/src/components/ui/dialog.tsx` (`maximizable` prop, `isMaximized` state, toggle button) + `.test.tsx` (new, 5 cases: toggle absent by default, present when `maximizable`, expands on click, restores on second click, close button still works alongside it); `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` + `.test.tsx` (+1 case); `frontend/src/features/scenarios/components/ScenarioRunResultsPanel.tsx` + `.test.tsx` (+1 case).

**Deferred (not part of this slice):** Step 9 (Finding 6 — `jsonPath` variable autocomplete); applying `maximizable` to any of the other 21 existing `DialogContent` consumers (not required by the audit, which named only the two scenario dialogs).

---

## 📐 Implementation Notes — Scenario Step Extract-Variable Autocomplete (Finding 6) (Implemented 2026-08-06)

**Why:** Finding 6 above was the last remaining item in the entire Scenario Suite Step Authoring audit — `VariableExtractionRule.jsonPath` was authored as a hand-typed string with zero connection to an actual prior response shape, so the user had to already know (or guess) the exact field path before ever running the suite once. Remediation step 9 closes this — it was the only unshipped row in that table and the only unchecked box in this doc's entire Deliverables list.

**Scope decision — why literal `VariableInput.tsx` reuse wasn't possible:** the original remediation proposal (line 240) named reusing `VariableInput.tsx`'s "variable-source logic," but that component resolves `{{varName}}` *names* against the environment/project/global scopes (Variable Autocomplete, `docs/rules/frontend.md`) — a different problem from suggesting *response-body paths* for a `jsonPath` field. There is no existing source of response-shape-derived path suggestions anywhere in the codebase to reuse; this slice adds one instead, scoped to exactly what the row's own reasoning already called for: "insert from last run" suggestions, sourced from the step's own single-step dry run (Finding 7), which was the first point in the authoring flow where a real response body exists at all.

**Behavior:** a new pure `flattenJsonPaths(value, maxPaths = 50)` (`frontend/src/lib/jsonPath.ts`, sibling to the existing `resolveJsonPath`) recursively walks a parsed JSON value into dot-notation leaf paths, using the same array-index-by-number addressing `resolveJsonPath` already resolves — capped so a large response body can't produce an unbounded suggestion list. `DryRunResult` (`frontend/src/lib/stepDraft.ts`) gained `responseBody?: string`, the full untruncated response text, sibling to the existing display-truncated `bodyPreview` — `ScenarioSuiteFormModal`'s `handleDryRun` now stores both. A new `extractSuggestions(dryRun)` returns `[]` until a dry run has actually completed with a parseable JSON body (no static/pre-run suggestions — there's nothing to flatten yet), otherwise returning its flattened paths. `ScenarioStepCard` renders these as small clickable "Insert from last run" chips (`text-[10px] font-mono`, matching `ScenarioRunResultsPanel`'s existing chip visual language) directly under the Extract Variables textarea; clicking one calls a new pure `insertExtractRule(extractText, path)`, which parses the field's current JSON (or starts a fresh array on empty/malformed text), appends `{ jsonPath: path, variableKey: <last path segment>, scope: 'env' }`, dedupes by `jsonPath`, and re-serializes pretty-printed — matching the existing `JSON.stringify(..., null, 2)` convention the rest of the form already uses. The Extract Variables field itself stays a raw JSON textarea (converting it to a full row editor is Finding-2-shaped work, not asked for by Finding 6); this slice only adds a faster way to seed correct entries into it.

**Files:** `frontend/src/lib/jsonPath.ts` (`flattenJsonPaths`) + `.test.ts` (+8 cases: nested objects, array indexing, arrays-of-objects, null/undefined leaf skipping, empty object, primitive root, `maxPaths` cap); `frontend/src/lib/stepDraft.ts` (`DryRunResult.responseBody`, `extractSuggestions`, `insertExtractRule`) + `.test.ts` (+13 cases: successful/empty/sending/error/non-JSON dry run states, seed-new-array, append-to-existing, dedup by `jsonPath`, malformed-existing-text recovery, blank/whitespace-only path no-op); `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (`handleDryRun` sets `responseBody` alongside `bodyPreview`); `frontend/src/features/scenarios/components/ScenarioStepCard.tsx` (suggestion chip row) + `.test.tsx` (+5 cases: no chips pre-dry-run, no chips on error, no chips on non-JSON body, chips render per flattened path, click appends the correct rule via `onUpdate`).

**Deferred (not part of this slice):** converting the Extract Variables field from a raw-JSON textarea to a row editor (a separate, larger Finding-2-style change — shipped 2026-08-06, see "Implementation Notes — Scenario Step Extract Variables Row Editor" below); per-thread variable namespacing (out of scope per the existing Shared Thread Variables notes above); suggestions from a completed suite run's `ScenarioRunResultsPanel` history (this slice only covers the authoring-time dry run, the sole response-shape source available while a step's own fields are being edited).

---

## 📐 Implementation Notes — Scenario Step Extract Variables Row Editor (Implemented 2026-08-06)

**Why:** the last raw-JSON step field — Extract Variables (`VariableExtractionRule[]`: `jsonPath`/`variableKey`/`scope`) — was explicitly deferred by both the Finding 2 (Headers/Body row editors) and Finding 6 (`jsonPath` autocomplete) slices above as "a separate, larger Finding-2-style change." With Findings 1-9 and P1-P5 all shipped, this was the single remaining item flagged "deferred, not required by DOD wording" anywhere in this doc. Closing it brings Extract Variables to the same row-editor fidelity as Headers, and structurally eliminates the field's invalid-JSON failure mode entirely — the same side effect the Finding 2 Headers conversion had on that field's own validation surface.

**Behavior:** `StepDraft.extractText: string` became `StepDraft.extract: ExtractRowDraft[]` (`{id, jsonPath, variableKey, scope}`, `frontend/src/lib/stepDraft.ts`) — a new `StepExtractRows.tsx` component (sibling to `StepHeaderRows.tsx`, same local-state/no-store-coupling rationale) renders one row per rule: plain `Input`s for `jsonPath`/`variableKey` (not `VariableInput` — these name a response-body path/output key, not a `{{var}}` reference) and a shadcn `Select` for `scope` (env/project/global, default env). `extractRulesToRows`/`extractRowsToRules` convert to/from the unchanged wire shape at load/submit time; rows with a blank `jsonPath` or `variableKey` are silently dropped on submit (mirrors `headerRowsToRecord`'s blank-key drop), and an empty row list submits `extract: null` — the same null-when-empty convention `assertions`/`body` already use. The Finding 6 "Insert from last run" suggestion chips (`insertExtractRuleRow`, replacing the old text-splicing `insertExtractRule`) now append a row directly instead of re-serializing JSON text. Because a row editor cannot produce malformed JSON, the Finding 3 touch-validation state (`StepFieldTouched`) drops its `extract` key — only `assertions` remains a validated raw-JSON field.

**Files:** `frontend/src/lib/stepDraft.ts` (`ExtractRowDraft`, `extractRulesToRows`, `extractRowsToRules`, `insertExtractRuleRow`; removed `parseExtractField`/`EXTRACT_ERROR_MESSAGE`/`insertExtractRule`; `StepFieldTouched` narrowed to `{assertions}`) + `.test.ts` (extract-row-based cases replacing the old text-based `insertExtractRule` suite); `frontend/src/features/scenarios/components/StepExtractRows.tsx` (new) + `.test.tsx` (new, 8 cases: empty state, row rendering, add/edit/remove row, scope select change, disabled state); `ScenarioStepCard.tsx` (Extract Variables block → `StepExtractRows`, suggestion chips wired to `insertExtractRuleRow`) + `.test.tsx`; `ScenarioSuiteFormModal.tsx` (`handleSubmit` uses `extractRowsToRules`, dropped the now-unreachable extract-parse-error branch) + `.test.tsx` (extract tests rewritten against the row UI; the two now-impossible "invalid Extract JSON" touch-validation tests removed).

**Deferred (not part of this slice):** converting the Assertions field to rows (a materially more complex `perThread`/`batch` shape with per-type operator sets — out of scope for this slice, same reasoning Finding 2 used to scope Body/Headers separately from Assertions/Extract originally); per-thread variable namespacing (unchanged, out of scope per the existing Shared Thread Variables notes).

---

## 📐 UI/UX Audit — Platform & Endpoint Builder Findings (Live Playwright Audit, 2026-08-05)

**Why this section is separate from the Scenario Suite audit above:** these were surfaced building the audit's supporting endpoints (Register/Login/Redeem Coupon) and by resizing/stress-testing the workspace shell — none are scenario-suite-specific, so they're tracked against the platform/endpoint-builder surfaces they actually live in, per this doc's own "own the file you changed" scoping convention.

**📋 Full audit report:** [claude.ai/code/artifact/4fc8d1b6-9711-42cb-9c3b-894350d515c9](https://claude.ai/code/artifact/4fc8d1b6-9711-42cb-9c3b-894350d515c9) — Findings P1-P5 below are the terse version; the report has an evidence screenshot, framework citations, and effort estimate for each, plus the same for Findings 8-9 above and the "Done Well" / scoring / roadmap sections. Cross-check the screenshots there when verifying a fix reproduces and then resolves the same behavior.

### Finding P1 — The endpoint-level "Templates" extraction shortcut is dead on click

The Extractions tab (single-request builder, `ScriptsEditor.tsx` — the component genuinely powering Finding 8's *working* comparison case) surfaces a "Templates" dropdown that reads the endpoint's last real response and proposes a correctly-pathed rule, e.g. `Extract token from response · $.token → token (env)`. Clicking it does nothing — no row is added, no error, no toast. `+ Add Rule` immediately to its right works.

**Root cause, confirmed by inspection:** `ScriptsEditor.tsx:58` wires the menu item with `onSelect={() => addChainRuleFromTemplate(...)}`. The underlying `DropdownMenuItem` (`components/ui/dropdown-menu.tsx`) wraps a Base UI `MenuItem` (post Radix→Base UI migration) whose type only defines `onClick` — there is no `onSelect` in that API, so the prop is silently forwarded onto a `<div>` and never fires. `addChainRuleFromTemplate` itself (`frontend/src/lib/store.ts:827-835`) is correct and logically identical to the working `addChainRule` (`store.ts:812-825`) called by the `+ Add Rule` button's plain `onClick`. **Fix is a one-line attribute rename** (`onSelect` → `onClick`) at `ScriptsEditor.tsx:58`. `ScriptsEditor.test.tsx` has 13 passing tests (empty state, Add Rule, edit, remove, scope changes) and none of them exercise the Templates button — confirmed gap, not a caught regression.

### Finding P2 — New Endpoint path placeholder promises a feature that doesn't exist

`frontend/src/features/endpoints/components/EndpointFormModal.tsx:235` sets the Path field placeholder to `/users/{id}`, implying single-brace named path parameters are a real, bindable concept. They are not — the Params tab is query-string parameters only, and the only thing that resolves inside a URL anywhere in the app is double-brace `{{variable}}` interpolation. A user who follows the placeholder literally gets a path segment that is never substituted, with no indication why. Short-term fix: change the placeholder to `/users/{{userId}}` to match what actually works. Real `{id}`-style path-parameter binding (auto-detected segments surfaced as named fields) would be a legitimate standalone feature request, not a copy fix.

### Finding P3 — Relative URLs fail only at send-time, backend-side, with a generic message

Creating an endpoint with a relative path (the exact shape Finding P2's placeholder invites) is accepted silently at creation. It only fails on Send, with `Network Error — The url field must be a valid URL` and no hint that the fix is to create an Environment and use `{{baseUrl}}`. Root cause: `backend/app/Http/Requests/Proxy/ProxyRequestRequest.php:18` validates the resolved URL with Laravel's `'url:http,https'` rule, which rejects relative paths outright — correct backend behavior, but nothing on the frontend warns at endpoint-creation time that an active Environment with a `baseUrl` variable is a prerequisite for any relative path to ever resolve. Recommend detecting a relative-looking path at creation time and offering to create/select an Environment inline.

### Finding P4 — A brand-new account restores a stale tab/project reference and gets stuck

Registering a fresh account and landing in the workspace for the first time shows a tab stuck on "Loading endpoint…" indefinitely, with the sidebar reporting "Failed to load resources" / "Failed to load scenario suites" — despite the account genuinely having zero projects. Manually closing the phantom tab reveals a correct, working empty state underneath. Root cause: `frontend/src/lib/store.ts:30-37` (`_readPersistedTabs`) reads `openTabs`/`activeTabId` straight out of `localStorage` (keys `TABS_KEY`/`ACTIVE_TAB_KEY`) unconditionally on load, and line 311 derives `selectedProjectId` from that persisted tab data (`_projectIdForTab(_restoredTabs.openTabs, _restoredTabs.activeTabId)`) with no check that the referenced project/endpoint still resolves for the *current* authenticated user. `localStorage` is keyed per browser profile, not per account, so this reproduces for any second account created in the same browser. Recommend validating a persisted tab's `projectId`/endpoint reference against the freshly-loaded project list before restoring it, dropping silently to the empty state otherwise.

### Finding P5 — Endpoint tab strip has no visible overflow affordance

At narrower viewport widths (confirmed at 700px), the open-endpoint tab strip clips tabs off the right edge with no scrollbar, no fade, no arrow buttons — and the currently active tab can be the one that's hidden. DOM inspection confirms it is technically scrollable: `frontend/src/components/workspace/TabBar.tsx:229` sets `overflow-x-auto` on the tab container, and at the tested width `scrollWidth` (681px) genuinely exceeds `clientWidth` (444px) — the interaction works, it's just invisible. Recommend a thin always-on scrollbar, edge-fade gradients, or chevron buttons that appear once overflow is detected.

**Deferred (not part of this audit):** a full design pass on `TabBar.tsx` beyond the overflow affordance itself. P1-P5 implemented 2026-08-06 — see "Implementation Notes — Platform & Endpoint Builder Audit Fixes (P1-P5)" below.

---

## 📐 Implementation Notes — Platform & Endpoint Builder Audit Fixes (Findings P1-P5) (Implemented 2026-08-06)

**Why:** all five Platform findings were audited 2026-08-05 but explicitly left unimplemented ("audit + citations only, no code changed"). Re-verified against current code before this slice — line numbers had drifted slightly since the audit, but every root cause still held. Each finding was independent and already root-caused by the audit, so all five closed in one session.

**P1 — Templates dropdown dead click:** `ScriptsEditor.tsx:58` — `onSelect` → `onClick` on the Templates `DropdownMenuItem`. Base UI's `MenuItem` only types `onClick`; the native DOM `onSelect` (a text-selection event) is what silently absorbed the prop instead, so `addChainRuleFromTemplate` never fired on click.

**P2 — Misleading path placeholder:** `EndpointFormModal.tsx:235` — placeholder `/users/{id}` → `/users/{{userId}}`, matching the double-brace interpolation that's actually the only thing that resolves inside a URL (single-brace path params are not a real feature).

**P3 — No early warning for an unresolvable relative path:** `EndpointFormModal` now reads `useProjectList()` (for `project.base_url`) and `useEnvironmentVariableList(activeEnvironmentId)` (for an env `baseUrl` variable) and renders an inline amber hint under the Path field when the path looks relative and neither source is configured — surfacing the problem at creation time instead of only as a generic `Network Error` at send-time.

**P4 — Stale persisted tab restores to a broken state:** new `useUIStore.reconcileTabsWithProjects(validProjectIds)` action (sibling to `clearProjectTabs`) drops any open tab whose `projectId` isn't in the current user's real project list (the project-less Scratchpad tab is always kept), reassigns `activeTabId`/`selectedProjectId` to a surviving tab, and clears the pruned tab's per-tab state (`requestDrafts`/`chainRules`/`bodyModes`/`formRows`/`disabledProjectHeaders`, plus `useExecutionStore.clearTab`) exactly like `closeTab` already does. Wired from `WorkspacePage.tsx` in a `useEffect` keyed on the `useProjectList()` result, so a browser profile reused across accounts no longer gets stuck on a phantom "Loading endpoint…" tab.

**P5 — No overflow affordance on the tab strip:** `TabBar.tsx`'s scrollable tab container now tracks its own `scrollLeft`/`clientWidth`/`scrollWidth` (recomputed on scroll, window resize, and open-tab-count/sidebar-width change — no `ResizeObserver`, since none is polyfilled anywhere in this test suite) into local `showLeftFade`/`showRightFade` booleans, rendering theme-aware edge-fade gradients (`dark:from-background/90`) only on the side(s) that actually overflow.

**Files:** `frontend/src/features/request/components/ScriptsEditor.tsx` + `.test.tsx`; `frontend/src/features/endpoints/components/EndpointFormModal.tsx` + `.test.tsx`; `frontend/src/lib/store.ts` (`reconcileTabsWithProjects`) + `.test.ts`; `frontend/src/pages/WorkspacePage.tsx`; `frontend/src/components/workspace/TabBar.tsx` + `.test.tsx`.

**Deferred (not part of this slice):** a full design pass on `TabBar.tsx` beyond the overflow affordance itself; P3's "offer to create/select an Environment inline" (a standalone feature, not a copy/warning fix).

---

## 📐 UI/UX Audit — Scenario Suite Concurrency Regression Audit (Live Playwright Audit, 2026-08-06, all findings implemented)

**Why this section exists:** a full end-to-end re-walkthrough (register → login → create fixture → redeem coupon, chained into a real 50-thread race) was run against the feature as shipped through the "Scenario Step Extract Variables Row Editor" slice above, to confirm Findings 1-9/P1-P5 hold up under real first-time use rather than re-reading the code. The real Run path's variable persistence (Finding 8) and per-step concurrency (Finding 9) fixes both held — a live DB query confirmed fresh `authToken`/`fixtureId` values written at the exact run timestamp, and the canonical "setup once, race once" suite ran correctly end-to-end (1×201/49×409, both assertions passed). But the newer **Dry Run** feature (Finding 7, shipped after Finding 8's persistence fix) turned out to silently reintroduce Finding 8's exact bug class in a code path that fix never touched — the most serious finding in this round. Findings below continue this doc's existing Scenario Suite numbering (10-16) rather than starting a new prefix, since every one of them lives in the same `ScenarioSuiteFormModal`/`ScenarioStepCard` surface Findings 1-9 already cover.

**📋 Full audit report:** [`docs/audits/2026-08-06-scenario-suite-concurrency-audit/report.md`](./audits/2026-08-06-scenario-suite-concurrency-audit/report.md) — persisted in-repo with all 30 screenshots (`docs/audits/2026-08-06-scenario-suite-concurrency-audit/screenshots/`) so it's available from any clone, not just this session. Also published as an interactive artifact with a clickable screenshot lightbox: [claude.ai/code/artifact/24c84248-5164-496f-9fc4-ea318e722b2d](https://claude.ai/code/artifact/24c84248-5164-496f-9fc4-ea318e722b2d) (may not be reachable from another account — the repo copy is the durable source). Findings 10-16 below are the terse TODO-list version; the full report has, per finding: severity, Nielsen/cognitive-walkthrough framework citations, an evidence screenshot, root cause, recommended fix, expected improvement, and effort estimate — plus the full narrative walkthrough log (including two self-corrected dead-ends), a "Things Done Well" section, an industry-tool comparison, UX/production-readiness scores, and a friction-per-effort roadmap. **When implementing any fix below, check the matching finding in the full report first** — the screenshots there are the fastest way to confirm you're reproducing the same bug before and after the fix.

### Finding 10 — 🔴 CRITICAL: Dry Run's Extract Variables silently never persist — a regression of Finding 8 in a different code path

`handleDryRun` in `ScenarioSuiteFormModal.tsx` never calls `upsertEnvVariable`/`upsertProjectVariable`/`upsertGlobalVariable` after a successful extraction — only the real Run path (`useRunScenarioSuite.ts:~201-222`) does. A user can dry-run every step in a chain, see green 2xx responses and "extracted" chips at every stage, and still be racing against week-old data with zero indication anything is wrong. **Repro:** four dry-run sends across a 4-step chain extracted `authToken`/`fixtureId`; `artisan tinker` confirmed both rows in `environment_variables` were untouched, last written a full day earlier by an unrelated test — the chain only *appeared* to work because a leftover token from that prior session happened to still be valid. Step 4's dry run then returned 409 against the stale fixture. This is worse than not having a dry run at all: a feature whose entire job is "verify safely before running for real" is itself unverified.

### Finding 11 — No Auth tab or inheritance in the Scenario Step editor

An authenticated endpoint's own Bearer-auth config (visible and correct on the endpoint's own single-request view) is silently unavailable the moment that endpoint becomes a step — there is no Auth section in any step-editor tab (Headers/Body/Assertions/Extract). **Repro:** "Create Coupon Fixture" as step 3 dry-ran to 401 with no indication why; the only workaround was manually retyping `Authorization: Bearer {{authToken}}` as a raw header. Highest-impact remaining gap in the authoring surface — it silently breaks any authenticated-endpoint chain the first time.

### Finding 12 — "Live validation" (Finding 3) only actually covers the Assertions field

Body still validates on submit only, producing one generic all-or-nothing banner rather than a per-field inline error. (Extract itself was since converted to a row editor, which structurally eliminated its own invalid-JSON failure mode — this finding now applies to Body alone.) **Repro:** typing `{invalid json` into a step's Body field and blurring produces no inline error; submitting produces exactly one banner naming the step, not the field.

### Finding 13 — Suite row Edit/Delete controls are hover-only via `display:none`, inconsistent with the Endpoint row's `opacity` pattern

`ScenarioSuiteRow` uses `hidden group-hover:flex`; `EndpointRow.tsx` uses `opacity-0 group-hover:opacity-100` for the identical reveal-on-hover interaction — one keeps the control in the accessibility tree, the other removes it entirely (unreachable by keyboard or screen reader). A first hover+snapshot attempt during the audit read as "suites cannot be edited at all" before a second, careful hover revealed the controls do exist.

### Finding 14 — Scenario Suites have zero keyboard-shortcut coverage

14 shortcuts exist for endpoints, tabs, and the environment picker; none for opening the suite panel, running the active suite, or navigating steps — despite this being the app's most complex authoring surface.

### Finding 15 — No UI affordance explaining why a step's Body/Headers stayed empty after picking an endpoint with no saved Example

Selecting an endpoint with no saved Example correctly leaves Body/Headers empty, but gives zero indication why — reads as a broken prefill feature until independently checking that endpoint's Examples tab.

### Finding 16 — (Informational, no action) Single-worker dev-server serialization is invisible in-product

Response durations climbed near-linearly across a 50-thread run (752ms → 2112ms) — the `php artisan serve` single-worker default already documented in `CLAUDE.md` §9, not a new defect. Logged here only because it means a "concurrency test" run without the documented sibling-worker workaround can silently not be concurrent, with no in-product signal that it wasn't. Not actionable as a product fix within this phase's scope guardrails; a subtle local-dev disclosure note near the thread-count control would be the only reasonable UI response, and is not required.

### Proposed remediation

| Step | Layer | Change | Notes |
|:-----|:------|:-------|:------|
| 1 | `[x]` Frontend — dry-run persistence (Finding 10) | `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (`handleDryRun`) | Call the same `upsertEnvVariable`/`upsertProjectVariable`/`upsertGlobalVariable` mutations `useRunScenarioSuite.ts` already uses, immediately after a successful extraction — reuse the exact pattern the Finding 8 fix proved, don't reimplement it. |
| 2 | `[x]` Frontend — step auth (Finding 11) | New Auth section in `ScenarioStepCard.tsx` (`StepAuthFields.tsx`) | Superseded from the original proposal — snapshots the endpoint's own auth into the step at selection time (same pattern as method/url/headers/body) rather than a live "inherit from endpoint" join; manual override available for both endpoint- and custom-mode steps. See Implementation Notes below. |
| 3 | `[x]` Frontend — Body live validation (Finding 12) | `ScenarioSuiteFormModal.tsx` / `ScenarioStepCard.tsx` | Extend the existing `onTouchField`/`StepFieldTouched` pattern (currently `{assertions}` only, per the Extract Variables Row Editor slice) to cover `body` as well. |
| 4 | `[x]` Frontend — suite row hover a11y (Finding 13) | `ScenarioSuitePanel`'s `ScenarioSuiteRow` | Swap `hidden group-hover:flex` for `opacity-0 group-hover:opacity-100`, matching `EndpointRow.tsx` exactly — one-line change. |
| 5 | `[x]` Frontend — keyboard shortcuts (Finding 14) | Existing shortcuts registry | Add 2-3 entries: open Scenario Suite panel, run active suite. |
| 6 | `[x]` Frontend — empty-prefill hint (Finding 15) | `ScenarioStepCard.tsx` (Headers/Body section) | One line of hint text when the selected endpoint has no saved Example to prefill from. |

**Scope note:** none of the above changes the assertion/extract/dispatch engine, adds a scripting/expression layer, or moves orchestration to the backend — same guardrail boundary as every prior Scenario Suite remediation in this doc. Finding 16 is informational only and has no remediation row.

**Status:** steps 1, 3, 4, 6 (Findings 10, 12, 13, 15 — the audit's own "Quick Wins") shipped 2026-08-06 — see "Implementation Notes — Scenario Suite Concurrency Regression Audit Quick Wins" below. Step 2 (Finding 11, step auth) shipped 2026-08-06 — see "Implementation Notes — Scenario Step Auth" below. Step 5 (Finding 14, keyboard shortcuts) shipped 2026-08-06 — see "Implementation Notes — Scenario Suite Keyboard Shortcuts (Finding 14)" below. Every remediation row across both Scenario Suite audits in this doc is now shipped.

---

## 📐 Implementation Notes — Scenario Suite Concurrency Regression Audit Quick Wins (Findings 10, 12, 13, 15) (Implemented 2026-08-06)

**Why:** these were the four items the audit's own report explicitly grouped as "Quick Wins (<1 day)," each an isolated, low-risk fix reusing an already-proven pattern elsewhere in the codebase — bundled into one session per the report's own "Biggest Win Per Engineering Hour" framing for Finding 10. Findings 11 (Auth tab — the report's "Major Redesign Opportunity") and 14 (keyboard shortcuts — listed under "Medium Improvements," not Quick Wins, because it requires designing an "active suite" concept this app doesn't have yet) were intentionally excluded from this slice.

**Finding 10 — Dry Run extraction persistence:** `handleDryRun` (`ScenarioSuiteFormModal.tsx`) now runs the step's `extract` rules against the dry-run response body via the existing pure `extractVariables()` (`lib/scenarioVariables.ts`) and, for each resolved variable, calls the same `upsertEnvVariable`/`upsertProjectVariable`/`upsertGlobalVariable` mutations `useRunScenarioSuite.ts:212-224` already calls for the real Run path — reused verbatim, not reimplemented. The modal gained `useUpsertEnvironmentVariable(activeEnvironmentId)`/`useUpsertProjectVariable(projectId)` (it previously read variables but never wrote them) alongside the existing `useUIStore.upsertGlobalVariable`.

**Finding 12 — Body live validation:** `StepFieldTouched` gained a `body: boolean` field (sibling to `assertions`), and `JsonBodyEditor` (shared with the single-request builder's `BodyEditor.tsx`) gained an additive optional `onBlur` prop, wired in `ScenarioStepCard` to `onTouchField('body')`. The Body field's `isInvalid` styling is now gated on `touched.body` (previously always-on from the first keystroke, inconsistent with the Assertions field's touch-gated convention) and a new `BODY_ERROR_MESSAGE` inline error renders beneath it once touched — mirroring the existing `ASSERTIONS_ERROR_MESSAGE` treatment exactly.

**Finding 13 — Suite row hover a11y:** `ScenarioSuiteRow`'s Edit/Delete wrapper (`ScenarioSuitePanel.tsx`) changed from `hidden group-hover:flex` to `opacity-0 group-hover:opacity-100 transition-opacity`, matching `EndpointRow.tsx`'s identical reveal-on-hover pattern — the controls stay in the accessibility tree and keyboard-reachable instead of being removed via `display:none`.

**Finding 15 — Empty-prefill hint:** `handleEndpointSelect` (`ScenarioSuiteFormModal.tsx`) now tracks a local `noExampleHint: Record<string, boolean>`, set when a selected endpoint resolves with no `Example` to prefill Headers/Body from. `ScenarioStepCard` renders "No saved example to prefill from." in muted text when set, so an intentionally-empty prefill no longer reads as a broken feature.

**Files:** `frontend/src/lib/stepDraft.ts` (`StepFieldTouched.body`, `BODY_ERROR_MESSAGE`); `frontend/src/features/request/components/JsonBodyEditor.tsx` (`onBlur` prop) + `.test.tsx` (+2 cases); `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (extraction-persisting `handleDryRun`, `noExampleHint` state, `touchField` default) + `.test.tsx` (+1 case); `frontend/src/features/scenarios/components/ScenarioStepCard.tsx` (Body `onBlur`/inline error, no-example hint, `noExampleHint` prop) + `.test.tsx` (+6 cases); `frontend/src/features/scenarios/components/ScenarioSuitePanel.tsx` (hover class swap) + `.test.tsx` (+1 case).

**Deferred (not part of this slice):** Finding 11 (step Auth tab/inheritance — own larger slice); Finding 14 (keyboard shortcuts — blocked on an "active suite" concept not yet designed); Finding 16 (informational only, no remediation row).

---

## 📐 Implementation Notes — Scenario Step Auth (Finding 11) (Implemented 2026-08-06)

**Why:** Finding 11 was the last unshipped item from the Concurrency Regression Audit's remediation table (row 2) — an authenticated endpoint's own Bearer/Basic/API Key auth was silently unavailable the moment that endpoint became a scenario step, since no step field carried auth at all. The audit's repro: "Create Coupon Fixture" as step 3 dry-ran to 401 with no indication why, and the only workaround was manually retyping `Authorization: Bearer {{authToken}}` as a raw header.

**Scope decision — why a live "inherit from endpoint" join wasn't built:** the original remediation proposal suggested defaulting to "inherit from endpoint" when `step.mode === 'endpoint'`. Instead, the endpoint's own `auth_type`/`auth_config` is snapshotted into the step at selection time — the same snapshot-not-join convention already established for `method`/`url`/`headers`/`body` (a step is a snapshot at authoring time, not a live join, per the Endpoint-Backed Scenario Steps notes above). This reuses the existing `EndpointAuthType`/`AuthConfig` model verbatim, including `'inherit'`, which keeps meaning "use the project's default auth" exactly as it does on an `Endpoint` — no second inheritance concept was invented.

**Shape (additive, sibling to `assertions`/`extract`/`thread_count`/`delay_ms`):** new nullable `scenario_steps.auth_type` (`string(20)`) and `auth_config` (`json`) columns (migration `2026_08_06_000001_add_auth_to_scenario_steps.php`). `HasScenarioStepRules` validates `steps.*.auth_type` against `Rule::enum(AuthType::class)` and `steps.*.auth_config` as a nullable array, mirroring `UpdateEndpointRequest` exactly. `ScenarioStep` casts `auth_type` to the `AuthType` enum (nullable, same as the column) and `auth_config` to `array`. `ScenarioSuiteService::syncSteps` and `ScenarioStepResource` pass both fields through, same as every other additive step field.

**Frontend — snapshot, editing, and injection:** `handleEndpointSelect` (`ScenarioSuiteFormModal.tsx`) now copies `endpoint.auth_type`/`endpoint.auth_config` into the step draft alongside `method`/`url`/headers/body, overwriting on every re-select. A new `StepAuthFields.tsx` (props-driven, local state — mirrors `AuthPanel`'s type-selector/field UX without its `useUpdateEndpoint` persistence coupling, the same rationale that produced `StepHeaderRows.tsx` instead of reusing `HeadersEditor.tsx`) renders in a new "Auth" section in `ScenarioStepCard.tsx`, letting either step mode override the type/config directly. `authInjector.ts` gained a new pure `resolveRequestAuthHeaders(authType, authConfig, projectDefaultAuthType, projectDefaultAuthConfig, hasExplicitAuthHeader, variables)`, extracting the `hasAuthHeader`/`effectiveType`/`effectiveConfig`/`buildAuthHeaders` sequence `useExecuteRequest.ts` already inlines for the single-request builder — reused (not reimplemented) by both `useRunScenarioSuite.ts` (the real run, which now also fetches the suite's project via `useProjectList()` for `'inherit'` resolution) and `ScenarioSuiteFormModal.handleDryRun` (so a dry run finally reflects the same auth headers the real run would send, closing the exact gap the audit's repro hit). An explicit `Authorization` header on the step always wins over the resolved auth, matching `useExecuteRequest.ts`'s existing precedent.

**Files:** `backend/database/migrations/2026_08_06_000001_add_auth_to_scenario_steps.php`, `ScenarioStep` model (fillable/casts), `HasScenarioStepRules` (`auth_type`/`auth_config` rules), `ScenarioStepResource`, `ScenarioSuiteService::syncSteps`, `tests/Feature/ScenarioSuiteControllerTest.php` (+4 cases: valid auth round-trip on store/update, invalid `auth_type` enum 422); `frontend/src/types/scenario.ts` (`ScenarioStep.auth_type`/`auth_config`, `ScenarioStepPayload`), `frontend/src/lib/authInjector.ts` (`resolveRequestAuthHeaders`) + `.test.ts` (+8 cases), `frontend/src/lib/stepDraft.ts` (`StepDraft.authType`/`authConfig`), `frontend/src/features/scenarios/components/StepAuthFields.tsx` (new) + `.test.tsx` (new, 10 cases), `ScenarioStepCard.tsx` (Auth section) + `.test.tsx` (+3 cases), `ScenarioSuiteFormModal.tsx` (`handleEndpointSelect` snapshot, `handleSubmit` payload, `handleDryRun` injection) + `.test.tsx` (+3 cases), `frontend/src/hooks/useRunScenarioSuite.ts` (project lookup + injection) + `.test.ts` (+3 cases), `frontend/src/test/handlers.ts` (fixture/mock-handler field sync).

**Deferred (not part of this slice):** Finding 14 (keyboard shortcuts — blocked on an "active suite" concept not yet designed); a "reset to endpoint's current auth" re-sync action for steps whose endpoint's auth changed after the step was authored (steps are snapshots, same as method/url/headers/body — re-selecting the endpoint is the existing, consistent way to refresh).

---

## 📐 Implementation Notes — Scenario Suite Keyboard Shortcuts (Finding 14) (Implemented 2026-08-06)

**Why:** Finding 14 was the last unshipped remediation row across both Scenario Suite audits — 14 shortcuts existed for endpoints, tabs, and the environment picker, none for the app's most complex authoring surface. It stayed open specifically because no "active suite" concept existed to hang a "run active suite" shortcut off of, unlike the tab-based "active endpoint" every other shortcut in the registry can reference.

**Design — "active suite" concept:** a new `activeScenarioSuiteId: string | null` field on `useUIStore` (`frontend/src/lib/store.ts`), set whenever a suite row is clicked to open its run dialog — mirrors `activeTabId`'s single trigger point for endpoints exactly, no new interaction was added just to populate it. Two shortcuts consume it via the codebase's existing `xxxTrigger: number` + watcher-`useEffect` pattern (the same mechanism `sidebarSearchTrigger`/`urlBarFocusTrigger` already use for Ctrl+K/Ctrl+L):

- **Ctrl/Cmd+Shift+S** bumps `scenarioPanelTrigger`; `ScenarioSuitePanel` watches it and calls `scrollIntoView` on its own root element, bringing the (potentially scrolled-out-of-view) Scenario Suites sidebar section into frame — there's no hidden/toggle state to "open" here, since the panel already renders inline in the sidebar whenever a project is selected, same as `ResourcePanel`.
- **Ctrl/Cmd+Shift+R** bumps `runActiveScenarioSuiteTrigger`; `ScenarioSuitePanel` looks up `activeScenarioSuiteId` in its already-loaded `suites` list — a no-op if unset or if the id belongs to a different project's suite (naturally scoped, since each `ScenarioSuitePanel` instance only ever sees its own project's list) — then opens `ScenarioRunResultsPanel` with a fresh one-shot `autoRunSignal` number.

**Auto-run wiring:** `ScenarioRunResultsPanel` gained an optional `autoRunSignal?: number` prop; an effect keyed on it (`execute` deliberately excluded from the dependency array) fires `execute()` once per distinct value via a ref comparison, so a repeated Ctrl+Shift+R re-runs the suite instead of no-op'ing on an unchanged prop. Manual row clicks (`handleOpenRun` in `ScenarioSuitePanel`) explicitly pass `autoRunSignal={undefined}` and reset it on dialog close, so opening a suite by hand never auto-fires a run — only the shortcut path does.

**Files:** `frontend/src/lib/store.ts` (`activeScenarioSuiteId`/`setActiveScenarioSuiteId`, `scenarioPanelTrigger`/`triggerScenarioPanel`, `runActiveScenarioSuiteTrigger`/`triggerRunActiveScenarioSuite`, reset-block entries) + `.test.ts`; `frontend/src/pages/WorkspacePage.tsx` (keydown branches for Ctrl/Cmd+Shift+S/R) + `.test.tsx` (+2 cases); `frontend/src/features/scenarios/components/ScenarioSuitePanel.tsx` (root ref + scroll effect, run-trigger effect, `handleOpenRun`) + `.test.tsx` (+6 cases); `frontend/src/features/scenarios/components/ScenarioRunResultsPanel.tsx` (`autoRunSignal` prop + effect) + `.test.tsx` (+3 cases); `frontend/src/components/ShortcutsDialog.tsx` (2 new rows) + `.test.tsx` (+1 case).

**Deferred (not part of this slice):** keyboard navigation between steps within an open suite (not asked for by Finding 14's own "open panel, run active suite" wording); setting `activeScenarioSuiteId` on suite creation (kept minimal — only set on the existing open/run action, same single-trigger-point rationale as `activeTabId`).

---

## 📐 Implementation Notes — Per-Step Concurrency Override Summary Line (Implemented 2026-08-06)

**Why:** the 2026-08-06 audit report's own "Medium Improvements" list (`docs/audits/2026-08-06-scenario-suite-concurrency-audit/report.md` line 180) — "Surface per-step thread/delay overrides in the Run dialog's summary line, not just the suite-level default" — was never promoted to a numbered Finding/remediation row above and shipped unaddressed. `ScenarioRunResultsPanel`'s summary line showed only `suite.thread_count`/`suite.delay_ms`, giving no visibility into which steps used their own per-step override (Finding 9) before or during a run.

**Behavior:** `ScenarioRunResultsPanel` now renders one compact line per step whose `thread_count`/`delay_ms` is non-null, showing that step's own effective values (`step.thread_count ?? suite.thread_count`, `step.delay_ms ?? suite.delay_ms`) rather than the suite default — pure derivation from `suite.steps`, already available as a prop, no new store/type/hook.

**Files:** `frontend/src/features/scenarios/components/ScenarioRunResultsPanel.tsx` + `.test.tsx` (+2 cases: no override line when no step overrides, override line shows the step's own values not the suite default).

---

## 📐 UI/UX Audit — Scenario Suite Live Re-Verification & Duplication Gap (Live Playwright Audit, 2026-08-06, Finding 17 implemented)

**Why this section exists:** with every finding from both prior Scenario Suite audits (1-16, P1-P5) shipped and code-verified by inspection, this pass re-walked the shipped fixes live against the running app (not by re-reading the code) to confirm none had regressed, then did a fresh-eyes sweep for anything the prior two audits hadn't covered.

**Re-verification results — all held up, nothing regressed:**
- **Finding 10 (dry-run extraction persistence):** dry-ran the "Auth Chain Race" suite's Login step; `environment_variables.authToken` was DB-confirmed rewritten (`artisan tinker`) at the exact dry-run timestamp with a fresh token value, not the prior run's leftover value.
- **Finding 11 (step Auth):** re-selecting the "Create Coupon Fixture" endpoint (configured with Bearer auth, token `{{authToken}}`) in a step's picker correctly snapshotted "Bearer Token" as the step's active Auth type with the token pre-filled — confirmed via the button's active (`bg-muted`) class, not just visual inspection.
- **Finding 12 (Body live validation):** typing `{invalid json` into a step's Body field and blurring rendered "Invalid JSON — body must be a JSON object." inline, under the field, live — no submit required.
- **Finding 14 (keyboard shortcuts):** Ctrl+Shift+R with "Auth Chain Race" as the active suite opened its Run dialog and auto-fired a real 50-thread race with no manual click — result: 1×201/49×409, both assertions passed, matching the documented mechanism exactly.
- **Finding 15 (empty-prefill hint):** re-selecting an endpoint with no saved Example rendered "No saved example to prefill from." under Headers/Body, exactly as documented.
- **Per-Step Concurrency Override Summary Line:** the Run dialog correctly showed "4. Redeem Coupon: 50 threads · 0ms delay" distinct from the suite's own 1-thread default.

One new gap surfaced during the fresh-eyes sweep, continuing this doc's existing numbering as **Finding 17**.

### Finding 17 — Scenario Suites have no "Duplicate" action, unlike every other list-type entity in the app

`ScenarioSuitePanel.tsx:188-195` renders only Edit and Delete actions per suite row (`aria-label="Edit scenario suite ..."` / `"Delete scenario suite ..."` — no third action). `EndpointRow.tsx` renders Edit/Duplicate/Delete in the identical row-actions slot, backed by a real `useDuplicateEndpoint` mutation (`features/endpoints/queries/useEndpointMutations.ts`) hitting `POST endpoints/{endpoint}/duplicate` (`routes/api.php:74`, `EndpointController::duplicate`, `EndpointService::duplicate`). No equivalent exists anywhere for Scenario Suites — confirmed absent at every layer: no route, no controller action, no service method, no frontend mutation, no button.

**User impact:** a multi-step scenario suite (steps each carrying their own headers/body/assertions/extract/auth/per-step concurrency override) is materially more expensive to hand-rebuild than a single endpoint, yet it's the one list-type entity in the app that can't be cloned. Building a variant of an existing suite — same chain against different fixture data or assertion thresholds, or a second race against a sibling endpoint — means retyping every step from scratch; duplicating an Endpoint is one click. Confirmed live in this project's own data: the leftover `Coupon Race — Setup` (3 steps: Register/Login/Create Coupon Fixture) / `Coupon Race — Concurrency` (1 step: Redeem Coupon) pair is a hand-split suite predating the per-step concurrency override (Finding 9) — exactly the kind of "start from an existing suite and adjust" workflow Duplicate would speed up for any new variant today.

**Root cause:** `ScenarioSuitePanel.tsx`'s row actions were never extended past Edit/Delete when the Endpoint row's Duplicate pattern was established elsewhere in the codebase; no backend duplicate action was ever added for `ScenarioSuite`.

**Recommended fix:** mirror the Endpoint duplication stack exactly — `POST scenario-suites/{suite}/duplicate` (controller action + `ScenarioSuiteService::duplicate`, deep-copying the suite's steps including `assertions`/`extract`/`auth_type`/`auth_config`/per-step `thread_count`/`delay_ms`), a `useDuplicateScenarioSuite` mutation, and a Duplicate button on `ScenarioSuiteRow` matching `EndpointRow.tsx`'s icon/placement/hover convention.

**Engineering effort:** Small — same shape as the already-shipped Endpoint duplication; no new architectural concept.

### Proposed remediation

| Step | Layer | Change | Notes |
|:-----|:------|:-------|:------|
| 1 | `[x]` Backend | `ScenarioSuiteService::duplicate(ScenarioSuite $source, User $user)` | Deep-copies the suite (new ULID, name suffixed to match `EndpointService::duplicate`'s existing convention) plus every step row verbatim, including `assertions`/`extract`/`auth_type`/`auth_config`/`thread_count`/`delay_ms`/`endpoint_id`. No run history is copied — runs stay tied to the original suite. Matches the existing `ScenarioSuiteService` convention of no `ProjectMemberService::assertRole` gating (create/update/delete don't gate either — `ScenarioSuiteService` is not one of the nine role-gated services per `docs/rules/architecture.md` § Ownership & Membership). |
| 2 | `[x]` Backend | `ScenarioSuiteController::duplicate` + `routes/api.php` (`POST scenario-suites/{suite}/duplicate`) | Mirrors `EndpointController::duplicate` exactly — ownership enforced via the existing `findForUser`/`findOrFail` hide-existence pattern (404, not 403, for cross-tenant). |
| 3 | `[x]` Backend tests | `tests/Feature/ScenarioSuiteControllerTest.php` | +4 cases: name-suffix/field round-trip 2xx, step deep-copy verbatim (all additive fields, new step ULIDs), 404 cross-tenant, 401. |
| 4 | `[x]` Frontend | `features/scenarios/queries/useScenarioSuiteMutations.ts` (`useDuplicateScenarioSuite`) | Mirrors this file's own `useCreateScenarioSuite` toast/error convention (not `useDuplicateEndpoint`'s tab-opening side effect, which has no equivalent for suites) — invalidates the suite list query, success toast, `toastApiError` on failure. |
| 5 | `[x]` Frontend | `ScenarioSuitePanel.tsx` (`ScenarioSuiteRow`) | Added a `Copy`-icon Duplicate button between Edit and Delete, instantiating `useDuplicateScenarioSuite(suite.project_id)` inside the row component — same per-row-mutation-instance pattern `EndpointRow.tsx` uses for its own Duplicate button. |
| 6 | `[x]` Frontend tests | `ScenarioSuitePanel.test.tsx` | +3 cases: Duplicate button present in the a11y tree, clicking it fires the mutation and the new suite appears in the list, hidden when `canEdit` is false (extended the existing analogous test). |

**Deferred (not part of this slice):** duplicating a suite across projects (same-project only, matching `EndpointService::duplicate`'s existing scope); copying run history (runs stay tied to the original suite, matching the "duplicate is a fresh start" convention).

**Status:** implemented 2026-08-06. `docker compose exec app php artisan test --filter=ScenarioSuiteControllerTest` — 47 passed (176 assertions). `npx vitest run src/features/scenarios/components/ScenarioSuitePanel.test.tsx` — 20 passed. Full backend (`php artisan test`) — 546 passed, 1 pre-existing unrelated failure (`UserControllerTest::search_is_case_insensitive`, passes in isolation — full-suite parallel-run flakiness, not touched by this change). Full frontend (`npx vitest run`) — 1749 passed, 1 pre-existing unrelated failure (`TopBar.test.tsx`, passes in isolation, same cause). `npx tsc -b --force` — clean.

**Files:** `backend/app/Services/ScenarioSuiteService.php` (`duplicate`), `backend/app/Http/Controllers/ScenarioSuiteController.php` (`duplicate`), `backend/routes/api.php` (`POST scenario-suites/{suite}/duplicate`), `backend/tests/Feature/ScenarioSuiteControllerTest.php`; `frontend/src/features/scenarios/api.ts` (`duplicateScenarioSuite`), `frontend/src/features/scenarios/queries/useScenarioSuiteMutations.ts` (`useDuplicateScenarioSuite`), `frontend/src/features/scenarios/components/ScenarioSuitePanel.tsx` (`ScenarioSuiteRow` Duplicate button) + `.test.tsx`, `frontend/src/test/handlers.ts` (`mockDuplicatedScenarioSuiteId`, duplicate MSW handler).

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
- `[x]` **Race Condition Detection** — The tool successfully uncovers backend transactional race conditions on intentional local test endpoints. Backend fixture built 2026-08-04 (`ConcurrencyFixture` / `POST /concurrency-fixtures/{id}/claim` — see Implementation Notes below, ADR 018). Live-verified 2026-08-04 — see Implementation Notes below.
- `[x]` **Audit Timeline Clarity** — The Concurrency Log Analyzer accurately traces overlapping thread lifecycles with high-resolution timestamp reporting. Verified in `frontend/src/features/scenarios/components/ConcurrencyTimeline.test.tsx` (relative-offset positioning, status color, mixed fired/unfired boundary, 2026-08-04).
- `[x]` **Zero Astronautics Check** — Orchestration uses simple, explicit execution loops. No background queuing systems or distributed engine abstractions. Confirmed 2026-08-04 by inspection: `grep -rln "ShouldQueue\|Queue::\|dispatch(" backend/app` across all Phase 6 code returns only `ProxyController::dispatch()` — an unrelated controller method name, not a queue job dispatch. No jobs, no queued listeners, no distributed workers anywhere in the scenario/concurrency feature set.

---

## 🏁 Phase Closeout (2026-09-25)

**Verdict: PHASE CLOSED.** Audited with the `phase-complete` skill; Phase 6.1 (`phase-6.1.md`), Phase 6.2 (`phase-6.2.md`) and the leftover Phase 5.13 (`phase-5.13.md`) were archived alongside. Next phase: `docs/phase-7.md`.

| DOD item | Status | Evidence at closeout |
|:--|:--|:--|
| True Simultaneous Firing | COMPLETE | `useRunScenarioSuite.test.ts` `firedAtMs` spread assertions, passing |
| Assertion Accuracy | COMPLETE | `scenarioAssertions.test.ts` statusDistribution pass/fail/lte/gte cases, passing |
| Race Condition Detection | COMPLETE | `ConcurrencyFixture` + `POST /concurrency-fixtures/{id}/claim` routes present (ADR 018); live-verified 2026-08-04 |
| Audit Timeline Clarity | COMPLETE | `ConcurrencyTimeline.test.tsx`, passing |
| Zero Astronautics Check | COMPLETE | Re-checked: no `ShouldQueue`/`Queue::` anywhere in `backend/app` |

**Suites:**
- `scripts/verify.sh --full`: Pint, Larastan, PHPUnit **709/709** (2339 assertions), ESLint, `tsc -b`, vitest **3060/3060** (190 files) and e2e `tsc` all green.
- Release gate: Brave **82 passed, 0 failed, 0 retries**. Firefox **81 passed, 0 failed, 1 flaky**. The flaky test is `folders.spec.ts` "indicator follows the pointer within a hovered row" (`a66e9b7`, first run on Firefox here): the synthetic drag didn't activate on the first attempt and passed on retry. Stabilizing it is Phase 7 A4. The one skipped test is the documented `test.fixme` for nullable-violation drift (httpbin can't return nulls; covered by `driftValidator.test.ts`), unchanged since 2026-05-30.

**Release-gate repair.** The gate had last been run in full well before closeout; only `folders.spec.ts` had been kept current (`01b9f73`). The first closeout run failed 17 Brave tests, all on selectors or flows that shipped UI had moved on from. No app bugs were found. The shared `openEndpoint` helper still targeted sidebar `button`s (rows became `treeitem`s). `switchVariableTab('Environments')` pointed at a tab Phase 6.1 merged into Project, and the two flat project-variable tests checked a list 6.1 removed. Examples "Load" had become "Open" in its own tab (`57d4d7f`). The relay-leak check flagged the Phase 6.2 P1-9 History write. The Base URL chip's label has been fixed text since `6695cf6`. One card test seeded data after page load without reloading, so the 5-minute query `staleTime` hid it. The logout test used a fixture whose `addInitScript` re-seeds the token on every navigation. Firefox had never been installed for the current Playwright build (`firefox-1522`) and was installed at closeout. The fixes and the reasoning behind each changed assertion are in `eff4617`. That commit also fixes `TopBar.test.tsx`, which failed 2 of 4 full vitest runs at closeout: it asserted a Select option before the asynchronously opened popup had rendered.

**Contract drift:** none against the backend. All 24 Resources were diffed against `frontend/src/types`; Phase 6's Resource changes were additive only. One frontend-only orphan was removed: `Project.created_by?: string`, which `ProjectResource` never returns and no production code read.

**Open findings carried forward** (none block Phase 6's DOD):
- The 2026-09-16 audit's deferred P0 (QA members can never edit) and the duplicated backend editor-role list → Phase 7 Track B.
- Phase 6.2 V-4 (keyboard-only primary workflow) → Phase 7 A2. Example path parameters deferred in `57d4d7f` → A1. Readable-JSON remaining surfaces (backlog) → A3.

**Stale Future Scope boxes.** Phase 6.2's F-1–F-3 were left unticked "pending approval", but all three had since shipped: DTO/Resource pickers in the New Endpoint dialog (`7cebb06`), two-run Workflow comparison (`56a3795`, `RunComparisonView.tsx`) and Workflows as workspace tabs (`0513640`). They are recorded as done here rather than carried into Phase 7.

**Docs:** every DOD checkbox is ticked; `docs/stale-screenshots.md` is empty; the `docs/sync-state.md` bookmark was advanced to `58cc5e8`, since every commit in `b82df58..58cc5e8` carries its own `Docs:` line.

**Workflow check:** review skips: 1 (`ffa9a4e`, screenshot/caption refresh), misses: 0. The unanchored skip grep also matched `7f9606e`, whose `Decisions:` text mentions the phrase. `phase-complete` step 8 now anchors the grep to the `Verification:` line.
