# Architecture Notes

This workspace uses indexed rulebooks.

Agents must load only the smallest rule file necessary for the current task instead of loading the full architecture corpus.

---

## Rulebooks

| File                          | Purpose                                                                                      |
|-------------------------------|----------------------------------------------------------------------------------------------|
| `docs/rules/architecture.md`  | Core domain model, system philosophy, ownership rules, persistence rules, contract evolution |
| `docs/rules/backend.md`       | Laravel backend implementation patterns, DTOs, services, controllers, routing, validation    |
| `docs/rules/frontend.md`      | React frontend architecture, TanStack Query, Zustand, frontend runtime constraints           |
| `docs/rules/testing.md`       | Backend and frontend testing doctrine, regression guard requirements                         |
| `docs/rules/naming.md`        | Naming conventions, abbreviation casing, structural naming standards                         |
| `docs/rules/laravel-12.md`    | Laravel 12 framework-specific constraints, migration quirks, Sanctum behavior                |
| `docs/rules/anti-patterns.md` | Explicitly forbidden patterns, abstraction resistance, IDE false positives, tooling noise    |

---

## Loading Strategy

### Backend CRUD/API generation

Load:
- `backend.md`
- `naming.md`

Optionally:
- `architecture.md` if touching ownership/domain behavior
- `laravel-12.md` if touching framework internals

### Frontend component/state work

Load:
- `frontend.md`
- `testing.md`
- `naming.md`

### Test writing/auditing

Load:
- `testing.md`

Optionally:
- `backend.md`
- `frontend.md`

### Schema/domain modeling

Load:
- `architecture.md`
- `backend.md`
- `naming.md`

### Framework/platform debugging

Load:
- `laravel-12.md`
- `anti-patterns.md`

### Refactors/code-quality audits

Load:
- `anti-patterns.md`
- `backend.md`
- `frontend.md`

---

## Global Rule

Prefer the narrowest possible context window.

Do not load unrelated rulebooks "just in case".