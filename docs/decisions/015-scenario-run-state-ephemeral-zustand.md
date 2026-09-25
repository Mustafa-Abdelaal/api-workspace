---
name: 015-scenario-run-state-ephemeral-zustand
description: Scenario Suite Runner's per-thread run telemetry lives in a new ephemeral Zustand store (scenarioRunStore), never persisted or queried from the backend — Historical Audit Log is a separate, deferred deliverable.
metadata:
  type: project
---

# 015 — Scenario Run State: Ephemeral Zustand, Not Persisted

**Date:** 2026-08-03
**Status:** Accepted

## Context

Phase 6's Scenario Suite Runner fires a suite's steps in `sort_order`, fanning
each step out to `thread_count` simultaneous requests via the existing
client-side `dispatch()` (see `docs/rules/architecture.md` § Runtime Execution
Philosophy — no backend relay). The UI needs live per-thread status (pending →
running → success/error, response status, duration) while a run is in flight
and after it completes, until the user closes or re-runs.

Phase 6 lists "Historical Audit Log" (persistent, inspectable run history) as
a separate, deferred deliverable. The question was whether to build a minimal
version of that persistence now, alongside the Runner, or keep run telemetry
purely client-side.

## Decision

Run telemetry lives in a new Zustand store, `scenarioRunStore`
(`frontend/src/stores/scenarioRunStore.ts`), keyed by `suiteId`:

```ts
runs: Record<suiteId, { status: 'idle' | 'running' | 'done', steps: ScenarioStepRun[] }>
```

- No backend table, endpoint, or TanStack Query involvement — this is pure UI
  runtime state, not server state, matching `docs/rules/frontend.md`'s state
  tiering and `docs/archive/phase-6.md`'s explicit scope note: "Zustand management for
  real-time runner states (e.g., volatile millisecond logs, active thread
  status loops)" is in-scope; a persisted audit trail is not.
- `startRun` re-seeds the entry from the suite's *current* step list every
  time — it does not merge with a prior run. This sidesteps ADR 002's step-ID
  instability (steps are delete-all-recreated on every suite update, so a
  stale run's `stepId` values may no longer exist): a new run always starts
  from a fresh snapshot of `suite.steps`, never patches an old one.
  `clearRun(suiteId)` removes the entry entirely; there is no store
  hydration from `localStorage` (mirrors `sessionOverrides`' "session-only,
  never persisted" precedent).
- `useRunScenarioSuite` (`frontend/src/hooks/useRunScenarioSuite.ts`) is the
  only writer: it drives `startRun` → `setThreadStatus`/`recordThreadResult`
  per thread as `dispatch()` calls settle → `finishRun`. No component writes
  to the store directly.

## Consequences

1. Closing the run-results dialog and reopening it (or navigating away and
   back) keeps the last run's results, since the store is keyed by `suiteId`
   independent of any dialog's mount lifecycle — but a full page reload loses
   all run history, same as `executionStore`/`journalStore`'s in-memory-only
   pattern.
2. When the Historical Audit Log deliverable lands, it is additive: a new
   backend-persisted history alongside this store, not a replacement — this
   store's job stays "what's happening right now," matching how
   `executionStore` (live tab status) and `journalStore` (session request
   log) already coexist for the single-request runner.
3. Multi-Thread Assertion Engine (deferred) will read the same per-thread
   `responseStatus`/`durationMs` shape to evaluate pass/fail rules — no
   `assertions` evaluation happens in this store or hook today; the column is
   stored (ADR 002) but inert until that ticket.
