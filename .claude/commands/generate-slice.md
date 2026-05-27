# /generate-slice

You are executing the `backend-scaffold` skill. Your job is to scaffold a complete vertical feature slice — migration through tests — following the project's strict bottom-up sequence. You will plan first, wait for approval, then implement every file.

## Step 1 — Load Context

Before planning anything, read:
- `CLAUDE.md` — active phase, coding standards, Docker execution requirement
- `docs/phase-1.md` — DOD checklist and domain model blueprint
- `docs/architecture-notes.md` — naming conventions, controller rules, test strategy
- Any existing related model or migration files to match established patterns

## Step 2 — Pre-Flight Checklist

Evaluate every item before drafting the plan. State PASS or FAIL for each:
- `[ ]` Task is in the current phase DOD
- `[ ]` Sequence starts at migration layer and works upward
- `[ ]` Primary keys use `$table->ulid('id')->primary()`, foreign keys use `$table->foreignUlid()`
- `[ ]` No `$table->enum()` — string columns + backed PHP Enums only
- `[ ]` Models have `HasUlids` trait and an explicit `$fillable` array — no `$guarded = []`
- `[ ]` API Resources use hardcoded explicit arrays — no `$this->resource->toArray()`
- `[ ]` Controllers are thin: authorize → validate → delegate → return resource
- `[ ]` Tests cover 201/200 happy path, 401, 403 cross-user, and 422 validation
- `[ ]` No repositories, interfaces, abstract factories, or speculative abstractions

Domain / feature to scaffold: **$ARGUMENTS**

## Step 3 — Output the Scaffold Plan

Present the plan and wait for approval. Do not write files yet.

```
## Scaffold Plan: [Domain Name]

### 1. Migration & Enums
- Create: `database/migrations/YYYY_MM_DD_HHMMSS_create_X_table.php`
- Create (if needed): `app/Enums/XStatus.php`
- ULID strategy: primary + all foreign keys confirmed
- Safety: additive only, no destructive changes

### 2. Eloquent Model
- Create: `app/Models/X.php`
- Traits: HasUlids
- Casts: [list enum and boolean casts]
- Relationships: [typed return types]

### 3. Form Requests
- Create: `app/Http/Requests/StoreXRequest.php`
- Create: `app/Http/Requests/UpdateXRequest.php`
- authorize(): checks authenticated user owns the parent resource

### 4. API Resource
- Create: `app/Http/Resources/XResource.php`
- Explicitness: every array key hardcoded line-by-line

### 5. Controller & Routes
- Create: `app/Http/Controllers/XController.php`
- Service Extraction: [Skipped — logic under 15 lines / Extracted to app/Actions/CreateXAction.php — reason]
- Routing: appended to auth:sanctum group in routes/api.php

### 6. Feature Test
- Create: `tests/Feature/Http/Controllers/XControllerTest.php`
- Coverage: happy path with assertDatabaseHas + JSON structure, 401, 403 cross-user, 422 per required field
```

End with: *Reply "Approved" to begin file generation.*

## Step 4 — Implement (After Approval)

Write every file from the approved plan. Follow this order exactly: migration → enum → model → requests → resource → controller → routes → test.

After writing all files, run the test suite inside Docker:
```
docker compose exec app php artisan test
```

Report the result. If any test fails, diagnose and fix before declaring the slice complete.

## Step 5 — Completion Report

State:
- Files created/modified (with paths)
- Test result (pass count, any failures)
- Which DOD items from `docs/phase-1.md` this satisfies
- Whether `/sync-docs` should be run next
