# ADR 017 — `scenario_runs`: Persisted Run Snapshot Schema

**Status:** Accepted
**Date:** 2026-08-04
**Phase:** 6

---

## Context

ADR 015 kept Scenario Suite Runner telemetry entirely in the ephemeral `scenarioRunStore` (Zustand), explicitly deferring the Phase 6 "Historical Audit Log" deliverable and noting that when it landed, it would be "additive: a new backend-persisted history alongside this store, not a replacement." This ADR covers that slice: persisting a run once `useRunScenarioSuite` finishes, and listing/inspecting past runs per suite.

The question was how to shape the persisted record: normalize into `scenario_runs` / `scenario_run_steps` / `scenario_run_threads` tables mirroring the live store's nested shape, or store one row per run with the full step/thread/assertion tree as JSON.

## Decision

### One `scenario_runs` row per completed run; steps/threads stored as JSON, not normalized

```
scenario_runs
  id                 ulid, PK
  scenario_suite_id  ulid, FK → scenario_suites, cascade delete
  created_by         ulid, FK → users, cascade delete
  passed             boolean, nullable
  started_at         timestamp
  finished_at        timestamp
  steps              json   -- ScenarioStepRun[] snapshot: stepId, label, threads[], assertionResults
  thread_variables   json, nullable
  created_at / updated_at
```

No `scenario_run_steps`/`scenario_run_threads` child tables. A run's `steps` payload is a direct JSON snapshot of the frontend's own `ScenarioStepRun[]` shape (already assembled in `scenarioRunStore` by the time the run finishes) — normalizing it would require reconstructing per-thread rows server-side for no query benefit, since the only read pattern is "fetch one run's full detail" or "list a suite's runs," never "query across threads." This mirrors `scenario_steps.assertions`/`extract` already storing structured JSON rather than relational rule tables (ADR 002).

### `passed` is a client-computed, denormalized summary column

Per the "100% client-side assertion evaluation" guardrail (ADR 002 / `docs/archive/phase-6.md` Guardrail 3), the backend never evaluates assertions. `useRunScenarioSuite` computes `passed` (`true`/`false`/`null` — `null` meaning no step in the run had assertions configured) from the same `assertionResults` already in the `steps` payload, and sends it as a sibling field. Storing it redundantly (rather than deriving it from `steps` on every list read) keeps the history list a cheap query with a scannable pass/fail badge, without introducing any backend assertion logic.

### Append-only: no update or destroy endpoints

`ScenarioRunController` exposes only `index`, `store`, `show`. A run record is a fact about what happened — it is never edited. Deletion/retention pruning was explicitly deferred (not required by the DOD wording); `ScenarioSuite::runs()` bounds unbounded growth with `->latest()->limit(50)` instead of building pagination.

### Persistence is fire-and-forget from the runner hook

`useRunScenarioSuite` calls the create-run mutation after `finishRun()` without awaiting it or blocking the UI — matching the existing "assertion failure doesn't halt the suite; it's a reporter, not a gate" precedent. A failed persist (e.g. offline) does not affect the live run view; it simply won't appear in history.

## Consequences

- `scenario_runs.steps` duplicates data that also exists (until cleared) in `scenarioRunStore` for the live run — this is intentional per ADR 015: the live store answers "what's happening right now," this table answers "what happened before." They are not kept in sync after the fact.
- Because `steps` is unstructured JSON, there is no way to query "all runs where thread 3 failed" at the database level. Given the phase's scope (client-side correctness validation, not a query/reporting engine), this is acceptable; a normalized shape can be introduced later if cross-run analytics become a real requirement.
- Adding a new per-thread or per-step field (e.g. a future timing metric) requires no migration — it flows through automatically as part of the JSON snapshot, same tradeoff already accepted for `scenario_steps.assertions`/`extract`.
