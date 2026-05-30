# Skill: backend-scaffold

## When to Use
Introducing a new domain (model, controller, service, migration) from scratch.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. Rules in these files are authoritative and override any inline guidance in this skill.

- `docs/rules/backend.md` — pipeline, service ownership, DTO contract, routing, action thresholds
- `docs/rules/architecture.md` — ULID strategy, domain model, contract stability
- `docs/rules/laravel-12.md` — BaseController, BaseULIDModel, migration patterns
- `docs/rules/naming.md` — class naming conventions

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

*Await approval before coding.*

## Pre-Flight Checklist
- `[ ]` Active phase DOD verified
- `[ ]` ULIDs on all PKs and FKs
- `[ ]` No repositories, CQRS, or speculative layers
- `[ ]` Deep contract assertions (types, nullability, enums — not status codes alone)
- `[ ]` Controllers: Authorize → Validate → DTO → Service → Response only
