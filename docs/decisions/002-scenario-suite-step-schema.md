# ADR 002 — Scenario Suite & Step Schema Design

**Status:** Accepted  
**Date:** 2026-05-30

## Context

Phase 4 requires persistent storage for scenario blueprints: named collections of ordered API requests that the client dispatches concurrently. The data model must support top-level suite configuration (thread count, delay) and ordered step sequences (method, URL, headers, body, flat assertion rules). The question was whether to model steps as a separately-managed resource with their own CRUD endpoints, or to manage them inline through the suite.

## Decision

### Two tables encode the suite/step hierarchy

| Table             | Owns                                                                      | PK/FK                                             |
|:------------------|:--------------------------------------------------------------------------|:--------------------------------------------------|
| `scenario_suites` | Suite metadata, concurrency config (`thread_count`, `delay_ms`)           | ULID PK; FK `project_id`, FK `created_by` → users |
| `scenario_steps`  | Ordered request definitions (method, url, headers, body, assertions JSON) | ULID PK; FK `scenario_suite_id` CASCADE DELETE    |

Steps are always ordered via `sort_order` ascending. There is no position enforcement at the DB level — ordering is advisory and application-managed.

### Steps are managed inline through the suite, not via independent CRUD

Steps have no meaningful independent identity outside their parent suite. Exposing a separate `/scenario-steps` resource would require callers to manage step IDs explicitly and would create a multi-request workflow to build a suite. Instead:

- `POST /api/projects/{project}/scenario-suites` accepts a `steps[]` array; the service syncs them atomically with the suite.
- `PUT /api/scenario-suites/{suite}` re-syncs steps when `steps` is present; omitting `steps` preserves the existing set.
- Sync is implemented as **delete-all + recreate**: all existing steps are deleted and new rows are inserted on each update that includes a `steps` payload.

This means step ULIDs are not stable across updates. Callers should treat steps as an ordered value-list embedded in the suite, not as independently addressable entities. If stable step IDs become necessary (e.g., for audit log references to individual steps), a true upsert keyed on a client-supplied stable ID should replace the current delete+recreate strategy at that point.

### Assertion rules are stored as flat JSON, not a relational structure

Step assertions (`assertions` column, `json` nullable) store a flat object of validation rules:

```json
{ "status_code": 201, "field_equals": ["..."], "count_equals": 1 }
```

No relational assertion table is introduced. This enforces the Phase 4 guardrail: assertion rules must remain form-driven and flat. A DSL, assertion plugin table, or scriptable engine is explicitly out of scope.

### `created_by` is a first-class column, not derivable from the project

`scenario_suites.created_by` records the user who created the suite explicitly, mirroring the `projects.created_by` pattern. It is not derived from the project owner — a project member (non-owner) may create suites. Authorization is scoped through project membership (`whereHas('project.members')`), not suite ownership.

## Consequences

- Step ULIDs change on every update that includes a `steps` payload. Downstream consumers (future execution log, audit trail) must not store step IDs as stable foreign keys unless the sync strategy is changed to a proper upsert at that time.
- Adding suite-level assertion rules (as opposed to per-step) would require a new column on `scenario_suites` — not a schema change to `scenario_steps`.
- The inline step approach means no pagination is possible on steps. For Phase 4 scope (≤50 threads, bounded step counts), this is acceptable.
