# Skill: quality-gate

## When to Use
Run after implementation and before marking a DOD item complete or merging.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before running any checks. Rules in these files are authoritative.

* `docs/rules/testing.md`
* `docs/rules/backend.md`
* `docs/rules/architecture.md`
* `docs/phase-5.12.md` — active phase DOD (update path when phase advances)

## Scope Protection:
If lint, tests, or type checks fail in code unrelated to the current change:
- Report the failure.
- Do not fix it.
- Do not modify unrelated files.
- Only fix failures introduced by the requested implementation.

---

## Pass 1 — Test Quality

### Happy Path

* Request → response contract → DB persistence fully verified?
* Assertions cover field names, types, nullability, enums, nested resources?

### Access Control

* `[ ]` 401 unauthenticated
* `[ ]` cross-tenant isolation
* `[ ]` owner success path

### Validation

* `[ ]` required field → 422
* `[ ]` invalid type → 422
* `[ ]` invalid enum/state → 422

### Regression Risk

* Untested branches/null paths?
* Flaky ordering assumptions?
* Hidden listeners/events/side effects?

### Test Smells

* `[ ]` `RefreshDatabase` used
* `[ ]` no DB mocking
* `[ ]` assertions verify values, not status/shape only

---

## Pass 2 — Architecture & Contracts

### Security & Correctness

* Auth middleware enforced?
* Ownership checks enforced?
* All input validated?

### Contract Integrity

* Explicit resource keys only
* No undocumented field/type/nullability changes

### Architecture

* Controllers: authorize → validate → DTO → service → response only
* No business logic in controllers
* No speculative abstractions/repositories

### Frontend (when applicable)

* Server state in TanStack Query only (no Zustand/useState for server data)?
* UI state in Zustand (no server calls in Zustand)?
* Icons use `lucide-react` only (no UTF-8 character buttons)?
* Dark/light theme: `dark:` variants present on all new color classes?
* Body mode (form/raw): PUT requests send correct verb (no `_method` override)?

---

## Pass 3 — Lint & Static Checks

```bash
# Backend
docker compose exec app ./vendor/bin/pint --test

# Frontend — ESLint (covers react-hooks/exhaustive-deps, unused vars, etc.)
cd frontend && npm run lint

# TypeScript — frontend source AND test files (must be run from frontend/)
cd frontend && npx -p typescript tsc --noEmit --ignoreDeprecations 6.0

# TypeScript — e2e release-gate suite (must be run from project root)
npx -p typescript tsc --noEmit --ignoreDeprecations 6.0
```

* ESLint/Pint errors = `[IMPORTANT]`
* TypeScript errors = `[IMPORTANT]` (type safety is enforced for both source and tests — `.test.ts(x)` files are included)
* Warnings = `[SUGGESTION]` unless correctness-related

> Both tsc commands must exit with code 0. If either reports errors, the gate fails — do not approve until clean.

### Common Patterns That Must Not Pass the Gate

| Error | Source | Example |
|---|---|---|
| Property does not exist on type | tsc | Test asserts `f.description` but `CreateFieldPayload` has no `description` field |
| Required property missing in object literal | tsc | Test seeds store state without `lastExecutedRequest` but `TabExecution` requires it |
| `react-hooks/exhaustive-deps` | ESLint | `useEffect` closes over state value (`curlImportOpen`) not listed in its dep array — causes stale-closure bugs |

---

## Severity

* `[CRITICAL]` security issue, data leak, auth failure, contract break
* `[IMPORTANT]` architecture violation, missing coverage, failing lint
* `[SUGGESTION]` non-blocking structure/style improvement

---

## Output

### Quality Gate: [Feature]

| Check                   | Status            |
|-------------------------|-------------------|
| Auth coverage           | present / missing |
| Cross-tenant isolation  | present / missing |
| Validation coverage     | present / missing |
| Contract assertions     | yes / no          |
| DB persistence verified | yes / no          |
| Lint clean              | yes / no          |
| TypeScript (frontend)   | clean / errors    |
| TypeScript (e2e)        | clean / errors    |

### Findings

* Critical:
* Important:
* Suggestions:

### DOD Status

Satisfies / Partial / Fails — reason

### Verdict

APPROVED / CHANGES REQUESTED
