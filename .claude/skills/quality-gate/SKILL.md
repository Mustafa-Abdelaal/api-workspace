# Skill: quality-gate

## When to Use
After implementation is complete. Before marking a DOD item done or merging.
Replaces running test-audit and code-review as separate steps.

## Load
- `docs/rules/testing.md` — 4-tier backend coverage, 5-state frontend, cache reactivity
- `docs/rules/backend.md` — pipeline rules to check against
- `docs/rules/architecture.md` — contract stability rules
- `docs/phase-2.md` — active DOD items

## Minimum Rules (fallback if files unavailable)
- Tests must verify JSON structure, field types, and nullability — not status codes alone
- No DB mocking; `RefreshDatabase` only; `assertDatabaseHas()` for all state writes
- Every endpoint: 2xx, 401, 403 (cross-tenant), 422 coverage
- Controllers must not contain DB access or business logic
- No breaking changes to field names, types, nullability, or resource structure

## Pass 1: Test Quality

**Happy Path**
- Full loop verified: Request → Response shape → DB state (`assertDatabaseHas()`)?
- Contract fields asserted: names, types, nullability, enum serialization, nested resources?

**Auth & Access**
- `[ ]` 401: unauthenticated request rejected?
- `[ ]` 403: cross-tenant access rejected (authenticated user cannot reach another user's data)?
- `[ ]` 2xx: verified owner succeeds?

**Validation Surface**
- `[ ]` Missing required fields → 422?
- `[ ]` Type violation (int where string expected) → 422?
- `[ ]` Enum breach (unrecognized value) → 422?

**Regression Risk**
- Untested `if/else`, switch, or null-coalescing branches?
- Tests dependent on seed ordering (flaky CI risk)?
- Hidden side effects (listeners, cross-model events)?

**Test Smells**
- `[ ]` No DB mocking — `RefreshDatabase` confirmed?
- `[ ]` Assertions check values, not just structural shape?

## Pass 2: Architecture & Contract

**Correctness & Security**
- All routes behind auth middleware?
- `authorize()` checks ownership in Form Requests (no cross-user leakage)?
- All user input validated? No unsafe raw queries?

**Contract Integrity**
- Resources use explicit hardcoded array keys? No `$this->resource->toArray()`?
- Response fields, types, and nullability match the documented contract?
- No field renames, removals, or nullability changes on existing public endpoints?

**Architecture**
- Controllers: Authorize → Validate → DTO → Service → Response only?
- No premature abstractions, repositories, or speculative layers introduced?

## Severity
- `[CRITICAL]` — Security, data leak, contract break, missing auth, missing 403. **Fix before continuing.**
- `[IMPORTANT]` — Architecture violation, fat controller, shallow assertions, missing 422. **Fix before merge.**
- `[SUGGESTION]` — Minor structure or style. Non-blocking.

## Output Format

**Quality Gate: [Feature]**

**Test Coverage**
| Check | Status |
|:------|:-------|
| 401 coverage | present / missing |
| 403 cross-tenant | present / missing |
| 422 validation | present / missing |
| Contract fields asserted | yes / no |
| DB persistence verified | yes / no |

**Findings**
- Critical: [items or "None"]
- Important: [items or "None"]
- Suggestions: [items or omit]

**DOD Status:** Satisfies / Partially Satisfies / Fails — [reason]
**Verdict:** APPROVED / CHANGES REQUESTED

*If CHANGES REQUESTED: fix all CRITICAL and IMPORTANT items, then confirm inline or re-run.*
