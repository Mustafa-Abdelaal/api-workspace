# ADR 022 — `request_history_entries`: Server-Persisted, Per-Endpoint Request History

**Status:** Accepted
**Date:** 2026-08-12
**Phase:** 6.2 (P1-9)

---

## Context

Request/response history was entirely client-side (`frontend/src/stores/journalStore.ts`, a Zustand store persisted to `localStorage`), hard-capped at 50 entries **globally across every project and endpoint combined**. This made history invisible to a teammate on a shared project, and let a session touching several endpoints silently evict a *different* endpoint's history once the global cap was hit ([Core Feature Audit §10](../audits/2026-08-11-core-feature-audit/report.md#10-examples--history)). The question was how to shape the persisted record and where to scope its retention cap.

## Decision

### One `request_history_entries` row per executed request, scoped to `endpoint_id`

```
request_history_entries
  id                     ulid, PK
  endpoint_id            ulid, FK → endpoints, cascade delete
  method                 string(10)
  url                    string(2048)
  request_headers        json, nullable
  request_body           longText, nullable
  response_status_code   integer  -- unsigned false: allows the `0` network-error sentinel (CLAUDE.md §9)
  response_headers       json, nullable
  response_body          longText, nullable
  duration_ms            integer
  created_at / updated_at
```

Scoped to `endpoint_id` directly (not `project_id` + `endpoint_id`) — mirroring `EndpointExample`'s existing shape — since every read/write path already has the endpoint in hand (`findForUser` resolves ownership transitively through `endpoint.project.members`), and a project-level column would be a redundant denormalization with no query this phase needs.

### Bodies are `longText`, not `json`

`EndpointExample.request_body`/`response_body` are JSON-cast columns because examples are always structured JSON snapshots. A live request/response body is not guaranteed to be JSON (any content type can flow through the client-side dispatcher), so both body columns are stored as raw `longText` strings — matching `ExecutionResponse.body: string` on the frontend — rather than forcing a JSON cast that would silently drop non-JSON bodies.

### Cap is per-endpoint (50), enforced server-side on write

`RequestHistoryEntryService::create()` prunes rows beyond the cap for that `endpoint_id` immediately after insert — the actual behavior change this ADR exists to make: a burst of activity on one endpoint can no longer evict a different endpoint's history, which was the audit's second confirmed defect. Pruning selects stale IDs via `orderByDesc('created_at')->pluck('id')->slice(50)` in PHP rather than a `LIMIT`/`OFFSET` SQL delete, since MySQL rejects a bare `OFFSET` without `LIMIT` and the row counts here (capped at 50 by definition) make an ID-list round trip cheap.

### No update endpoint; `index`/`store`/`clear` only

A history entry is a fact about what happened — like `scenario_runs` (ADR 017), it is never edited after creation. `clear` (bulk delete, scoped to one endpoint) replaces the old client-only "Clear" button's per-entry-ID filtering, since the server route is already scoped to the endpoint and has nothing else to filter by.

### Persistence is fire-and-forget from `useExecuteRequest`

`useCreateRequestHistoryEntry(endpointId).mutate(...)` is called without awaiting or blocking the response UI — the same "reporter, not a gate" precedent `useRunScenarioSuite`'s run-persistence already established (ADR 017). A failed persist does not affect the live response view; it simply won't appear in history.

### Scratchpad (no-endpoint) runs keep the client-only journal, unchanged

`journalStore` has no project/endpoint to scope persistence to when a tab has no `endpointId` (scratchpad requests, cURL "Run Only"). Inventing project-level or global server persistence for this case was out of scope — no new abstraction for a use case the DOD didn't name. `journalStore`'s surface area shrank to exactly this one case; its `clearEntries(ids)` action (previously used for endpoint-scoped partial clearing) was deleted as dead code once endpoint-scoped views moved to the server.

## Consequences

- History is now visible to any project member with access to the endpoint, not just the browser session that made the request — the second confirmed audit defect (invisibility to teammates) is closed by construction, since it's a normal authenticated `GET`.
- `request_history_entries` duplicates the shape of `journalStore`'s `JournalEntry` (frontend) and `EndpointExample` (backend) — this is intentional; a fourth "unify all snapshot-shaped tables" abstraction was not built, since none currently need to interoperate at the database level.
- The frontend's `RequestJournal` component branches on the presence of `endpointId`: with one, it reads via `useRequestHistoryList`/`useClearRequestHistory` (server); without one, it reads `useJournalStore` (client-only). This is a permanent, intentional branch, not a migration path to remove later.
