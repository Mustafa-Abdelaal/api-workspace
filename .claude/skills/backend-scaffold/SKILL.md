# Skill: backend-scaffold

## When to Use
Introducing a new domain (model, controller, service, migration) from scratch.

## Required reads:
- docs/rules/backend.md

## Conditional reads:
- docs/rules/architecture.md
- docs/rules/laravel-12.md
- docs/rules/naming.md

## Minimum Rules (fallback if files unavailable)
- Pipeline: `Controller → DTO → Service → Model`. No shortcuts, no exceptions.
- Services own all DB access. No model access or business logic in controllers.
- All PKs/FKs use ULIDs (`$table->ulid('id')->primary()` + `HasUlids` trait).
- Explicit `$fillable` on all models. `$guarded = []` is forbidden.
- No repositories, abstract factories, CQRS, or speculative abstractions.

## Contract Testing Rules
Tests must verify beyond HTTP status codes:
- Database persistence accuracy and FK cascading
- Nullable vs. omitted field serialization semantics
- Backed Enum serialization and explicit array key integrity
- Resource inheritance structural correctness

## Execution Order (bottom-up)
1. Migration + Enum
2. Eloquent Model (extends `BaseULIDModel`)
3. DTO (`fromArray` / `toArray` / `validate`)
4. Form Requests (Store + Update, ownership in `authorize()`)
5. API Resource (explicit hardcoded array keys — no `toArray()`)
6. Service (all DB access here)
7. Controller + Route registration (Sanctum middleware group)
8. Feature tests (2xx, 401, 403, 422)

## Validation:
1. Run PHP static validation.
2. Run only tests directly covering modified files.
3. Report warnings from test runs.
4. Never run the entire test suite unless the user explicitly requests it.
5. Never run lint unless the user explicitly requests it.
6. After validation passes, stop and summarize.

## Output Format

### Scaffold Plan: [Domain]

| Layer      | File                                        | Notes                                               |
|:-----------|:--------------------------------------------|:----------------------------------------------------|
| Migration  | `database/migrations/...`                   | ULID PK + FKs, no destructive drops                 |
| Model      | `app/Models/[Name].php`                     | Extends BaseULIDModel, HasUlids, explicit $fillable |
| DTO        | `app/DTOs/[Name]DTO.php`                    | fromArray / toArray / validate                      |
| Requests   | `app/Http/Requests/Store[Name]Request.php`  | Ownership in authorize()                            |
| Resource   | `app/Http/Resources/[Name]Resource.php`     | Explicit array keys only                            |
| Service    | `app/Services/[Name]Service.php`            | All DB access here                                  |
| Controller | `app/Http/Controllers/[Name]Controller.php` | Authorize → Validate → DTO → Service → Response     |
| Routes     | `routes/api.php`                            | Sanctum middleware group                            |
| Tests      | `tests/Feature/[Name]ControllerTest.php`    | 4-tier: 2xx, 401, 403, 422                          |

**Deferred:** [Phase 3+ items intentionally excluded]

*Await approval before coding unless user explicitly requests implementation, then skip approval and implement directly.*

## Pre-Flight Checklist
- `[ ]` Active phase DOD verified
- `[ ]` ULIDs on all PKs and FKs
- `[ ]` No repositories, CQRS, or speculative layers
- `[ ]` Deep contract assertions (types, nullability, enums — not status codes alone)
- `[ ]` Controllers: Authorize → Validate → DTO → Service → Response only
