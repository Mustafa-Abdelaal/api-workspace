---
name: project-planning
description: Autonomous next-work picker and blueprint — when no task is given ("next", "plan", "go"), finds the first unblocked DOD item in the active phase file, validates scope, and produces a bottom-up blueprint, then proceeds into feature-development.
---

# Skill: project-planning

## When to Use
Explicitly requested, or when developer input is empty/minimal ("next", "plan", "go").
Performs phase validation inline — replaces running phase-gate before every feature.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. These files are the authoritative source for phase scope and DOD.

- `CLAUDE.md` — active phase, scope boundaries
- `docs/phase-8.md` — current DOD and deliverables

## Autonomy Protocol (no task specified)
1. Read CLAUDE.md → identify active phase file.
2. Open phase file → scan DOD checklist.
3. Find first uncompleted item with no broken dependencies.
4. Extract smallest atomic slice. Proceed to phase validation.
5. No open DOD item → take the highest-ranked item in `docs/product/priorities.md` whose *Status* is `promoted`. Nothing promoted → run the `product-owner` skill's `suggest` mode and stop for the user.

## Phase Validation (run even when a task IS specified)
Check against these gates. Output REJECTED if any fail — do not produce a blueprint.

1. **Phase Boundary** — Is this strictly in Phase 8 (Auth, Interop & Source Sync, see `docs/phase-8.md`)? Hard stops: Phase 9+ entities, backlog items not yet promoted (`docs/backlog.md`), pre-/post-request scripts (moved back to the backlog on 2026-10-05), permission grain finer than "may edit this project" (ADR 025), distributed cloud worker fleets/remote cluster coordination, enterprise performance benchmarking or DDoS-style volume generation, real-time multi-user collaborative execution sync loops, backend-side request orchestration (OAuth2 token fetches included), assertion DSLs or scripting environments, plugin engines, realtime/websocket, offline-first sync, speculative abstractions (CQRS, repositories, event sourcing).
2. **Scope Minimization** — Is this the leanest slice satisfying the immediate DOD item? Defer non-essential edge cases.
3. **Dependency Check** — Are all prerequisite DOD items already complete?

**If REJECTED output:**
```
REJECTED: [task]
Gate Failed: [Phase Boundary / Scope / Dependency]
Reason: [specific explanation]
Defer to: [Phase 8 / Phase 9 / future feature / explicit confirmation needed]
Alternative: [smallest valid in-scope slice, or "none at this time"]
```

## Execution Order (bottom-up)
1. Schema & Migrations — tables, FKs, ULIDs, constraints
2. Enums & Value Objects
3. Models & Relationships — fillable, casts, typed relations
4. Validation Layers — Form Requests, `authorize()` ownership checks
5. API Resources — explicit hardcoded array keys
6. Controllers — thin orchestration only
7. Routing — `routes/api.php`
8. Tests — 2xx, 401, 404 cross-tenant, 422 + contract field assertions
9. Frontend — types → hooks → UI → tests (see `frontend-scaffold`)
10. Verify → review → docs-sync → commit (see `feature-development`)

## Output Format

### Blueprint: [Feature]
**Phase:** [active phase from CLAUDE.md §1] | **Scope:** APPROVED / APPROVED WITH RESTRICTIONS
**DOD Items Advanced:** [which items this satisfies]
**Deferred:** [items intentionally excluded + reason]

| Step | Layer       | File                       | Summary                    |
|:-----|:------------|:---------------------------|:---------------------------|
| 1    | Migration   | `database/migrations/...`  | [tables/keys]              |
| 2    | Enums       | `app/Enums/...`            | [list or "none"]           |
| 3    | Models      | `app/Models/...`           | [traits, casts, relations] |
| 4    | Requests    | `app/Http/Requests/...`    | [ownership checks]         |
| 5    | Resources   | `app/Http/Resources/...`   | [contract mapping]         |
| 6    | Controllers | `app/Http/Controllers/...` | [orchestration]            |
| 7    | Routes      | `routes/api.php`           | [endpoints]                |
| 8    | Tests       | `tests/Feature/...`        | [2xx, 401, 404, 422]       |
| 9    | Docs        | [phase file]               | [DOD item + ADR if needed] |

Proceed straight into the `feature-development` loop with this blueprint — no approval wait, unless a step is on CLAUDE.md's *Escalate Only When* list.
