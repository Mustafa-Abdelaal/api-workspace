# Contract-First API Workspace

## Workspace Structure

```
/
├─ CLAUDE.md                  ← you are here
├─ docs/
│  ├─ product-vision.md       ← full product vision and goals
│  ├─ phase-1.md              ← completed phase (all DOD items verified)
│  ├─ phase-2.md              ← current phase DOD + deliverables
│  └─ architecture-notes.md  ← conventions, decisions, anti-patterns
├─ backend/                   ← Laravel app
├─ frontend/                  ← React app (Phase 2)
└─ .claude/
   ├─ skills/                 ← skill documentation
   └─ commands/               ← slash commands (invoke with /command-name)
```

## Available Slash Commands

| Command              | When to Use                                                                          |
|----------------------|--------------------------------------------------------------------------------------|
| `/plan-feature`      | Plan a feature before coding                                                         |
| `/check-scope`       | Validate scope before any implementation                                             |
| `/generate-slice`    | Full vertical slice: migration→model→controller→test                                 |
| `/generate-schema`   | Migration + model only                                                               |
| `/design-contract`   | Design DTO / Resource schemas                                                        |
| `/verify-tests`      | Audit test coverage after implementation                                             |
| `/audit-code`        | Second-pass review before done                                                       |
| `/frontend-scaffold` | Plan + scaffold a frontend feature slice (types → hooks → store → components → page) |
| `/patch-bug`         | Structured bug investigation + minimal patch                                         |
| `/sync-docs`         | Keep docs in sync after code changes                                                 |

## Product Summary

Contract-first API workspace. The API contract is the source of truth.
See `docs/product-vision.md` for full vision.

## Architecture Rules

- Backend: Laravel + MySQL, REST only
- Frontend: React + TypeScript + Vite + Tailwind + shadcn/ui + Zustand + TanStack Query
- Client executes API requests directly — **never proxy through Laravel**
- Resources and DTOs are semantic contracts, NOT ORM models
- Single inheritance only for resources
- No GraphQL, gRPC, Kafka, AI features, plugin marketplace, realtime collaboration
- **Docker Execution Requirement:** Always execute PHP, Composer, and Artisan commands inside the container from the `/backend` directory. Do not run commands directly on the host machine.

### Laravel 12 Structural Notes

- Middleware registration lives in `bootstrap/app.php`
- Application service providers are registered in `bootstrap/providers.php`
- API middleware configuration must follow Laravel 12 conventions
- Do not recreate deprecated Laravel 10/11 Kernel patterns

## Coding Standards

**Backend:**
- Controllers thin: authorize → validate (FormRequest) → service → resource
- **Models are NEVER accessed directly — anywhere.** Controllers, Form Requests, and even service methods must never call `ModelClass::where()`, `ModelClass::create()`, or any other static model method. The only permitted access path is through `$this->getQuery()` (from `BaseService`) or through an injected service's methods. The only exceptions are test files (setup and assertions).
- **Form Requests are HTTP-shape-only.** They validate types, required fields, and enum values. Zero database queries allowed. All existence/uniqueness/business-rule DB checks live in the service's `validateBeforeCreate` / `validateBeforeUpdate` methods.
- **DB validation in services uses `Rule::exists()` / `Rule::unique()`** via `Validator::validate()` — never manual model queries + conditional exceptions. Example: `Rule::exists('resources', 'id')->where('project_id', $project->id)` instead of `Resource::where('id', $id)->where('project_id', $project->id)->exists()`.
- **DTOs carry data between controller and service.** Controllers call `XDTO::fromArray($request->validated())` and pass the DTO to the service. Services accept typed DTOs — never raw `array $data`. DTOs live in `app/DataTransferObjects/` and extend `BaseDTO`.
- One service class per domain: `ProjectService`, `EndpointService`, etc. — placed in `app/Services/`.
- Explicit `$fillable` on every model — no `$guarded = []`
- Use enums for finite value sets
- Feature tests hit real DB — no mocking of database layer
- Naming: `StoreXRequest`, `XResource`, `XController`, `XService`, `CreateXAction`, `BaseController` (project base class), `XDTO` in `app/DataTransferObjects/` (data transfer objects)
- **Abbreviation Casing:** Multi-letter abbreviations stay fully uppercase in class and method names. Write `RequestDTO`, `StoreRequestDTORequest`, `requestDTO()` — never `RequestDto`, `RequestDtoRequest`, `requestDto()`. Apply the same rule to any future abbreviations (e.g., `API`, `URL`, `ID`).
- **Constructor Injection:** All constructor-injected dependencies must be declared `private readonly`. The property name must match the class name in camelCase: `private readonly ProjectService $projectService`, `private readonly RequestDTOService $requestDTOService`. Never use short aliases (`$projects`, `$dtos`, `$auth`). Apply to both controllers and service classes.
- **PHP style / new-expression chaining:** Do not chain method calls off a `new` expression inline. Always assign to a variable first, then call the method on the next line. This avoids the PHP 8.3 vs 8.4 parentheses ambiguity and eliminates IDE noise entirely:
  ```php
  // ✅ Correct — works on PHP 8.3, no IDE warnings
  $resource = new ProjectResource($project);
  return $resource->response()->setStatusCode(201);

  // ❌ Wrong — triggers IDE "parentheses can be omitted" warning (PHP 8.4 only)
  return (new ProjectResource($project))->response()->setStatusCode(201);
  ```
  The container runs PHP 8.3. If the IDE suggests omitting the wrapping parens, the IDE language level is misconfigured — do not apply that suggestion.

**General:**
- Prefer explicit code over clever abstractions
- Prefer simple, maintainable implementations
- Ask before major architecture changes
- No premature abstractions

## Testing Standards
- Use PHPUnit exclusively (no Pest)
- Prefer Feature tests over Unit tests
- Run the minimal relevant test subset before broader suite execution
- Every endpoint test must verify:
    - Happy Path (2xx)
    - Unauthenticated (401)
    - Unauthorized (403)
    - Validation Failure (422)

## Working Style

Before coding:
1. Run `/phase-gate` or manually restate: current phase, scope, files likely to change, risks
2. Confirm task is in current phase DOD

Before changing Laravel framework behavior:
1. Search Laravel 12 documentation first
2. Prefer framework-native solutions
3. Avoid unnecessary package installation
4. Avoid custom framework rewrites

Before finishing:
1. Verify implementation
2. Run tests inside the container: `docker compose exec app php artisan test`
3. State whether DOD is satisfied
4. Run `/docs-sync` if routes, models, or conventions changed
5. Run formatting:
      `docker compose exec app vendor/bin/pint --dirty --format agent`

## Laravel Boost Integration

When available, prefer Laravel Boost tools for:
- Laravel documentation lookup
- Database schema inspection
- Browser logs
- Application-aware debugging

Always prefer framework-aware tooling over raw shell exploration.

## Current Phase

**Phase 2 — Web Application Foundation**

Phase 1 is complete: 146 tests / 558 assertions, all DOD items verified. ✅
**`projects.user_id` was renamed to `projects.created_by`** — update any new code, factories, and tests accordingly.

See `docs/phase-2.md` for full DOD checklist and deliverables.

---

## Project Memory Ledger

*Global instructions, critical architectural decisions, and permanent developer preferences.*

- **Docker Environment Prefix:** Always prefix any `php`, `composer`, or `artisan` commands with `docker compose exec app` inside the `backend/` directory.
    * *Example (Dependencies):* `docker compose exec app composer install`
    * *Example (Migrations):* `docker compose exec app php artisan migrate`
    * *Example (Testing):* `docker compose exec app php artisan test`
- **Test Database Isolation (Docker quirk):** The Docker container injects `APP_ENV=local` and `DB_DATABASE=api_workspace` as real OS-level env vars. Laravel's Dotenv `ServerConstAdapter` reads `$_SERVER` first, so these override `.env.testing` unless explicitly countered. `tests/bootstrap.php` sets all three adapter sources (`putenv`, `$_ENV`, `$_SERVER`) and resets `Env::$repository` before tests run. **Do not remove or simplify `tests/bootstrap.php`** — without it, tests silently hit and wipe the primary database.
