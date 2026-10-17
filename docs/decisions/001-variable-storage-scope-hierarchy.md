# ADR 001 — Variable Storage Schema & Scope Hierarchy

**Status:** Accepted  
**Date:** 2026-05-29  
**Amended by ADR 037 (2026-10-17):** the active environment is per account (`environment_selections`), not project-wide; `environments.is_active` is dropped, so *Single-active environment invariant* below no longer holds. "Active Environment" in the resolution order is the viewer's selection.

## Context

Phase 3 introduces a three-tier variable system (`{{base_url}}` style) that resolves keys at runtime. Three scopes need persistent storage: environment-level, project-level, and a global layer (deferred to frontend). The schema must enforce key uniqueness within a scope while allowing the same key name to exist across scopes (enabling override semantics).

## Decision

### Three separate tables encode the three scopes

| Table                   | Scope             | Unique constraint         |
|-------------------------|-------------------|---------------------------|
| `environment_variables` | Environment       | `(environment_id, key)`   |
| `project_variables`     | Project           | `(project_id, key)`       |
| Global variables        | Global (deferred) | `(user_id, key)` — future |

Each table has its own ULID PK and FK cascade to its parent. Scopes are not unified into a single polymorphic table to keep ownership chains simple and query paths explicit.

### Uniqueness enforced at both DB and application layers

A composite unique index is declared in the migration as the safety net. `validateBeforeCreate` / `validateBeforeUpdate` in each service enforce the same constraint via `Rule::unique(...)->where(scope_id)` before any write, returning a 422 with a `key` validation error — consistent with how other domain uniqueness violations surface across the project.

### Single-active environment invariant is application-layer only

> **Superseded by ADR 037 §1 (2026-10-17).** Each member selects their own environment; `EnvironmentService::activate` writes the caller's `environment_selections` row.

Only one environment per project may be `is_active = true` at a time. This is **not** enforced by a DB partial unique index — it is enforced transactionally in `EnvironmentService::activate` using two raw `DB::table()` updates inside a single transaction:

1. `UPDATE environments SET is_active = false WHERE project_id = ?`
2. `UPDATE environments SET is_active = true WHERE id = ?`

Raw `DB::table()` is used for both steps (not Eloquent `$model->update()`) because Eloquent skips the second write when the in-memory model value hasn't changed — a silent no-op that would leave the DB in an incorrect state when re-activating an already-active environment.

### Scope resolution order

At runtime the client resolves `{{key}}` bottom-up:

```
Active Environment → Parent Project → Global Profile
```

The table structure makes this hierarchy explicit: an environment variable is scoped to a specific environment, a project variable to a project. The first match halts resolution; no inheritance chains or fallback trees are computed server-side.

## Consequences

- Adding a global variable table in a future phase follows the same pattern: one table, one unique index, one service `validateBefore*` guard.
- The application-layer-only single-active invariant means a crashed process mid-transaction could leave multiple environments active simultaneously. Acceptable for Phase 3 scope; a DB partial unique index can be added if this becomes a concern.
- Clients must always pass the authenticated user's active environment ID when resolving variables — the server does not auto-resolve scope at read time.
