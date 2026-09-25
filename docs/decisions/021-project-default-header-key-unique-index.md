# ADR 021 — Unique Index: `project_default_headers.(project_id, key)`

**Status:** Accepted
**Date:** 2026-08-11
**Phase:** 6.2

---

## Context

The Product Feel & UX Audit (`docs/archive/phase-6.2.md` P0-2) found the dev database's `project_default_headers` table held two rows for the same project differing only by key case (`Content-Type` / `content-type`) — both rendered as separately-checked rows in `HeadersEditor.tsx` and `ScenarioStepCard.tsx`, and both survived into the actual dispatched request's headers (a duplicate on the wire, not just on screen), since nothing had ever guarded against a project accumulating two default headers for the same effective key.

## Decision

Add a plain composite unique index on `(project_id, key)`. `project_default_headers.key` inherits the connection's default collation, `utf8mb4_unicode_ci` — a **case-insensitive** collation — so this index alone rejects `Content-Type` vs. `content-type` on the same project without a generated/normalized column. `ProjectDefaultHeaderService::validateBeforeCreate`/`validateBeforeUpdate` add a matching `Rule::unique('project_default_headers', 'key')->where('project_id', ...)` check (mirroring `EnvironmentVariableService`'s existing pattern for the identical per-parent-scoped-key shape), so a collision surfaces as a clean 422 instead of a DB-constraint exception. The migration deletes any pre-existing duplicate rows (keeping the earliest-created per project+key) before adding the index, so it applies cleanly to a dev database that already accumulated dupes.

The render-layer half of the same fix — `frontend/src/lib/headerDedupe.ts`'s `getVisibleProjectDefaultHeaders`/`dedupeProjectDefaultHeaders`, now the single shared implementation behind `HeadersEditor.tsx`, `ScenarioStepCard.tsx`, `useExecuteRequest.ts`, and `useRunScenarioSuite.ts` — defends every consumer regardless of source, since a unique index only prevents *new* bad data, not bad data already read into a stale query-cache entry or produced by some future write path this ADR didn't anticipate.

## Consequences

- `project_default_headers` can no longer hold two rows for the same project whose keys are equal up to case — enforced at both the validation layer (clean 422) and the DB layer (defense in depth).
- Any future per-parent-scoped-key uniqueness need on a `utf8mb4_unicode_ci` table gets case-insensitive matching for free from a plain `Rule::unique`/composite unique index — no generated column or manual `LOWER()` normalization required, so long as the column keeps the connection's default collation.
- No API contract change — `ProjectDefaultHeaderResource`'s shape is unaffected; a duplicate `key` on create/update now returns `422` instead of `201`/`200`.
