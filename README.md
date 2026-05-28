# API Workspace

A contract-first platform for defining, documenting, and executing REST API schemas. Every team — backend, frontend, mobile, QA — reads from a single shared source of truth instead of maintaining isolated mental models of the same endpoints.

---

## The Problem

Teams building against REST APIs suffer from **contract drift**: the backend ships a `UserResource`, the frontend assumes a `BuyerResource`, mobile expects a flat `Customer`, and QA documents fields by trial and error. The result is inconsistent naming, broken integration assumptions, and fragile test suites.

## The Solution

A unified API contract workspace where every endpoint explicitly declares its request DTO structure, response resource shape, authentication requirements, and validation behavior — human-readable, shareable, and eventually machine-executable.

---

## Stack

| Layer         | Technology                                                                |
|---------------|---------------------------------------------------------------------------|
| Backend       | Laravel 12, MySQL 8, Sanctum (token-only)                                 |
| Frontend      | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Zustand, TanStack Query |
| Cache & Queue | Redis                                                                     |
| Identifiers   | ULID — project-wide, no auto-increment integers or UUIDs                  |
| Auth          | Bearer token only — no sessions, no cookies                               |

> API requests execute **directly from the client** — never proxied through Laravel. Laravel is a persistence and schema storage layer only.

---

## Architecture Principles

**Explicitness over magic.** API Resources map every output key explicitly — no `toArray()` pass-throughs or ORM column leakage.

**Contracts decouple from storage.** A `BuyerResource` and a `UserResource` can both map to the `users` table. The schema models communication semantics, not database layout.

**Single inheritance, capped at one level.** A child resource may extend one parent. No deeper chains, no mixins, no interfaces at the contract layer.

**Thin controllers.** Controllers authorize, validate via Form Requests, delegate to an Action when needed, and return a Resource. No inline queries or business logic.

**Feature tests hit a real database.** No mocking the persistence layer. Every endpoint is covered for happy path (200/201), unauthenticated (401), forbidden (403), and invalid input (422).

---

## Repository Layout

```
/
├── backend/          Laravel API (Phase 1 active)
├── frontend/         React SPA (Phase 2)
└── docs/
    ├── product-vision.md
    ├── architecture-notes.md
    ├── phase-1.md    ← current
    └── phase-2.md+
```

---

## Local Development

**Prerequisites:** Docker, Docker Compose.

```bash
# Start all services
docker compose up -d

# Run migrations
docker compose exec app php artisan migrate

# Run tests (always inside the container)
docker compose exec app php artisan test
```

The API is available at `http://localhost:8010/api`.

**Ports (configurable in `.env`):**

| Service | Host Port |
|---------|-----------|
| App     | 8010      |
| MySQL   | 3310      |
| Redis   | 6390      |

---

## Identifier Strategy

Every model uses `HasUlids`. Every primary key and foreign key is a `char(26)` ULID. Auto-increment integers and UUIDs are banned.

```php
// Every model
use Illuminate\Database\Eloquent\Concerns\HasUlids;

class Project extends Model
{
    use HasUlids;
}
```

```php
// Every migration
$table->ulid('id')->primary();
$table->foreignUlid('project_id')->constrained()->cascadeOnDelete();
```

---

## Naming Conventions

| Concept      | Pattern                   | Example               |
|--------------|---------------------------|-----------------------|
| Controller   | `[Domain]Controller`      | `ProjectController`   |
| Form Request | `[Action][Domain]Request` | `StoreProjectRequest` |
| API Resource | `[Domain]Resource`        | `EndpointResource`    |
| Action class | `[Action][Domain]Action`  | `CreateProjectAction` |
| Model        | Singular PascalCase       | `RequestDto`          |
| Enum         | PascalCase, string-backed | `HttpMethod`          |

---

## Phase 1 Scope (active)

- Token auth: register, login, logout, `/me`
- Projects (ownership boundary for all contracts)
- Endpoints (HTTP method, path, auth flag, description)
- Request DTOs (1:1 per endpoint, with typed fields)
- Resources (project-scoped, reusable, single-inheritance)
- Fields (flat metadata: type, required, nullable, default, example, enum values)

See [`docs/phase-1.md`](docs/archive/phase-1.md) for the full definition of done.
