# Contract-First API Workspace

## Kernel

This file is the **hot path** for the workspace. Keep it short, stable, and strict.
Detailed conventions live in the reference docs listed below.

## Current Phase

**Phase 2 — Web Application Foundation**

Phase 1 is complete: 146 tests / 558 assertions, all DOD items verified. ✅

**Important schema note:** `projects.user_id` was renamed to `projects.created_by`. Use `created_by` in new code, factories, and tests.

## Where to Look Next

* `docs/product-vision.md` — product goals and contract-first philosophy
* `docs/phase-2.md` — current phase DOD and deliverables
* `docs/architecture-notes.md` — conventions, decisions, and anti-patterns
* `docs/rules/backend.md` — backend-specific implementation rules
* `docs/rules/frontend.md` — frontend-specific implementation rules

## Workspace Map

```text
/
├─ CLAUDE.md
├─ docs/
│  ├─ product-vision.md
│  ├─ phase-1.md
│  ├─ phase-2.md
│  ├─ architecture-notes.md
│  ├─ rules/
│  │  ├─ backend.md
│  │  └─ frontend.md
│  └─ phases/
│     └─ current.md
├─ backend/        ← Laravel app
├─ frontend/       ← React app
└─ .claude/
   ├─ skills/
   └─ commands/
```

## Core Rules

* Contract-first API workspace: the API contract is the source of truth.
* Backend: Laravel + MySQL, REST only.
* Frontend: React + TypeScript + Vite + Tailwind + shadcn/ui + Zustand + TanStack Query.
* The client calls the API directly — never proxy requests through Laravel.
* Resources and DTOs are semantic contracts, not ORM models.
* No GraphQL, gRPC, Kafka, AI features, plugin marketplace, or realtime collaboration.
* Use Docker for all PHP / Composer / Artisan work.

## Commands

Use slash commands before coding and before major changes.

| Command              | Purpose                                                    |
| -------------------- | ---------------------------------------------------------- |
| `/plan-feature`      | Plan a feature before coding                               |
| `/check-scope`       | Validate scope before implementation                       |
| `/generate-slice`    | Full vertical slice: migration → model → controller → test |
| `/generate-schema`   | Migration + model only                                     |
| `/design-contract`   | Design DTO / Resource schemas                              |
| `/verify-tests`      | Audit test coverage after implementation                   |
| `/audit-code`        | Second-pass review before done                             |
| `/frontend-scaffold` | Plan + scaffold a frontend slice                           |
| `/patch-bug`         | Structured bug investigation + minimal patch               |
| `/sync-docs`         | Keep docs in sync after code changes                       |

## Backend Rules

* Controllers stay thin: authorize → validate → service → resource.
* Use DTOs between controller and service. Controllers should call `XDTO::fromArray($request->validated())`.
* Services accept typed DTOs, not raw arrays.
* Form Requests validate HTTP shape only. No database queries there.
* All DB validation lives in service-level `validateBeforeCreate` / `validateBeforeUpdate`.
* Use `Rule::exists()` / `Rule::unique()` through validation, not manual model-query checks.
* Do not access models directly in application code. Use `$this->getQuery()` from `BaseService` or another service method.
* Every model must define `$fillable`; never use `$guarded = []`.
* Prefer enums for finite value sets.
* One service class per domain in `app/Services/`.
* Multi-letter abbreviations stay uppercase in class and method names: `RequestDTO`, `requestDTO()`, not `RequestDto`.
* Constructor injection must use `private readonly` with the property name matching the class name in camelCase.
* Do not chain methods directly off `new`; assign first, then call methods on the next line.
* Laravel 12 conventions apply:

    * middleware registration lives in `bootstrap/app.php`
    * providers live in `bootstrap/providers.php`
    * do not recreate old Kernel patterns

## Frontend Rules

* Use shadcn/ui for interactive and form elements.
* Use TanStack Query for server state.
* Use Zustand for UI state.
* Do not read query snapshots in render; use `useQuery`.
* Do not import the global query client outside `main.tsx`; use `useQueryClient()` in components and hooks.
* Guard protected queries with `enabled: !!token`.
* Shared constants belong in `src/lib/constants.ts`.
* Use `globalThis`, not `global`.
* Types must mirror backend Resources exactly, including nullability and field names.
* One test file per component with logic or interaction.
* Prefer controlled promises over `delay()` in pending-state tests.
* Every local-state transition needs explicit coverage.
* Validate live reactivity for both TanStack Query and Zustand.

## Testing Standards

### Backend

* Use PHPUnit only; no Pest.
* Prefer Feature tests over Unit tests.
* Every endpoint test should cover:

    * happy path (2xx)
    * unauthenticated (401)
    * unauthorized (403)
    * validation failure (422)

### Frontend

* Keep component tests adjacent to their `.tsx` files.
* Verify cache reactivity with `setQueryData()` followed by `waitFor(...)`.
* Verify Zustand subscriptions by mutating store state after render and asserting the UI updates.
* Cover guard branches, set membership behavior, and whitespace-only edge cases where relevant.

## Working Protocol

Before coding:

1. Restate the current phase.
2. Confirm the task fits the current DOD.
3. Identify files likely to change.
4. Note any risks or dependencies.

Before changing Laravel framework behavior:

1. Check Laravel 12 documentation first.
2. Prefer framework-native solutions.
3. Avoid unnecessary package installs.
4. Avoid custom framework rewrites.

Before finishing:

1. Verify the implementation.
2. Run the smallest relevant test subset first.
3. Run formatting.
4. Update docs if routes, models, or conventions changed.
5. State whether DOD is satisfied.

## Execution Rules

* Always run PHP, Composer, and Artisan commands inside the `backend/` container.
* Use this prefix for all such commands:

```bash
docker compose exec app <command>
```

Examples:

```bash
docker compose exec app php artisan test
docker compose exec app composer install
docker compose exec app vendor/bin/pint --dirty --format agent
```

## Reference Notes

### Docker / Test Isolation

The container injects `APP_ENV=local` and `DB_DATABASE=api_workspace` as real OS-level env vars. Laravel reads those before `.env.testing`, so `tests/bootstrap.php` resets all relevant env sources and the env repository before tests run. Do not remove or simplify `tests/bootstrap.php`; otherwise tests may silently hit the primary database.

### Framework-Aware Tooling

When available, prefer Laravel Boost tools for:

* documentation lookup
* database schema inspection
* browser logs
* application-aware debugging

## Permanent Preferences

* Prefer explicit code over clever abstractions.
* Prefer simple, maintainable implementations.
* Ask before major architecture changes.
* No premature abstractions.
* Keep docs aligned with code changes.
* Preserve the contract-first boundary at all times.
