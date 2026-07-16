# API Workspace ("Postboy")

A contract-first platform for defining, documenting, and executing REST API schemas. Every team — backend, frontend, mobile, QA — reads from a single shared source of truth instead of maintaining isolated mental models of the same endpoints.

The workspace ships as a web app **and** as a desktop app (Electron, branded **Postboy** in the UI) — a Postman-style request runner built directly on top of your project's contracts, so the client you test with and the schema you document are never out of sync.

---

## The Problem

Teams building against REST APIs suffer from **contract drift**: the backend ships a `UserResource`, the frontend assumes a `BuyerResource`, mobile expects a flat `Customer`, and QA documents fields by trial and error. The result is inconsistent naming, broken integration assumptions, and fragile test suites.

## The Solution

A unified API contract workspace where every endpoint explicitly declares its request DTO structure, response resource shape, authentication requirements, and validation behavior — human-readable, shareable, and executable. Requests run **directly from the client** against the real API, and every response can be checked for drift against the declared contract.

---

## Stack

| Layer         | Technology                                                                          |
|---------------|--------------------------------------------------------------------------------------|
| Backend       | Laravel 12, PHP, MySQL 8, Sanctum (token-only auth), Redis (cache + queue + session)|
| Frontend      | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, Zustand, TanStack Query        |
| Desktop       | Electron — wraps the built frontend into a native macOS/Windows/Linux app             |
| Identifiers   | ULID — project-wide, no auto-increment integers or UUIDs                             |
| Auth          | Bearer token only — no sessions, no cookies                                           |
| Testing       | PHPUnit (backend), Vitest + Testing Library + MSW (frontend unit), Playwright (E2E)   |

> API requests execute **directly from the client** (browser or Electron renderer) — never proxied through Laravel. Laravel is a persistence and schema-storage layer only; it never sits between the request builder and the API under test.

---

## Repository Layout

```
/
├── backend/                Laravel API
│   ├── app/
│   │   ├── Http/
│   │   │   ├── Controllers/   Thin controllers: authorize → validate → delegate → return Resource
│   │   │   ├── Requests/      Form Requests (validation)
│   │   │   ├── Resources/     API Resources (explicit response contracts)
│   │   │   └── Middleware/
│   │   ├── Models/            Eloquent models (ULID PKs)
│   │   ├── Services/          All DB access goes through BaseService::getQuery()
│   │   ├── DataTransferObjects/
│   │   ├── Enums/
│   │   └── Providers/
│   ├── database/              Migrations, factories, seeders
│   ├── routes/api.php         All API routes
│   └── tests/                 PHPUnit feature/unit tests (RefreshDatabase)
│
├── frontend/                React SPA ("Postboy" workspace UI)
│   └── src/
│       ├── pages/             Route-level pages (Login, Register, Workspace, Profile, AdminUsers)
│       ├── features/          Domain features, each with api.ts + queries/ + components/
│       │   ├── auth/ projects/ folders/ endpoints/ dtos/ fields/
│       │   ├── resources/ examples/ variables/ request/ admin/
│       ├── components/        Shared/cross-feature UI (workspace shell, journal, response viewer, ui/ = shadcn primitives)
│       ├── hooks/ stores/ lib/ types/  Cross-cutting utilities, Zustand stores, API client
│       └── test/              Vitest setup
│
├── electron/                Desktop app shell
│   ├── main.js                 Main process: window creation, cert-error handling, localhost CORS passthrough
│   ├── preload.js               Context-isolated preload bridge
│   ├── resources/               App icons (.icns/.ico/.png)
│   └── package.json              electron-builder config (mac/win/linux targets)
│
├── e2e/                      Playwright release-gate E2E specs (root-level, cross-cutting)
├── docker/                   Dockerfiles for local dev
├── docker-compose.yml        app + mysql + redis services
└── docs/
    ├── product-vision.md
    ├── rules/                 Canonical engineering rules (architecture, backend, frontend, testing, naming, UI)
    ├── decisions/              ADRs
    └── phase-*.md              Phase definitions of done
```

---

## Architecture Principles

**Explicitness over magic.** API Resources map every output key explicitly — no `toArray()` pass-throughs or ORM column leakage.

**Contracts decouple from storage.** A `BuyerResource` and a `UserResource` can both map to the `users` table. The schema models communication semantics, not database layout.

**Single inheritance, capped at one level.** A child resource may extend one parent. No deeper chains, no mixins, no interfaces at the contract layer.

**Thin controllers.** Controllers authorize, validate via Form Requests, delegate to a Service (and an Action when needed), and return a Resource. No inline queries or business logic. Services never call `auth()` — the authenticated user is always passed in from the controller.

**Feature tests hit a real database.** No mocking the persistence layer. Every endpoint is covered for happy path (2xx), unauthenticated (401), cross-tenant (404 — hide-existence pattern, not 403), and invalid input (422).

**Additive contracts only.** No field renames, removals, or nullability changes on existing public API resources.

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
|--------------|---------------------------|------------------------|
| Controller   | `[Domain]Controller`      | `ProjectController`   |
| Form Request | `[Action][Domain]Request` | `StoreProjectRequest` |
| API Resource | `[Domain]Resource`        | `EndpointResource`    |
| Action class | `[Action][Domain]Action`  | `CreateProjectAction` |
| Model        | Singular PascalCase       | `RequestDto`          |
| Enum         | PascalCase, string-backed | `HttpMethod`          |

---

## Local Development

### Backend (Laravel, via Docker)

**Prerequisites:** Docker, Docker Compose.

```bash
# Start all services (app + mysql + redis)
docker compose up -d

# Install PHP deps (first run only, if vendor/ isn't already present)
docker compose exec app composer install

# Generate app key (first run only)
docker compose exec app php artisan key:generate

# Run migrations
docker compose exec app php artisan migrate

# Run the backend test suite (always inside the container)
docker compose exec app php artisan test

# Run a subset of tests
docker compose exec app php artisan test --filter=ProjectControllerTest
```

The API is available at `http://localhost:8010/api`.

**Ports (configurable via `backend/.env`):**

| Service | Host Port |
|---------|-----------|
| App     | 8010      |
| MySQL   | 3310      |
| Redis   | 6390      |

**Registration is invite-only by default.** Set `REGISTRATION_ENABLED=true` in `backend/.env` to allow public self-registration; otherwise new users are created via `/admin/users` by an existing admin.

### Frontend (React + Vite)

**Prerequisites:** Node.js, npm. The backend must be running (see above) for API calls to succeed.

```bash
cd frontend
npm install

# Start the Vite dev server (proxies /api → http://localhost:8010)
npm run dev
```

The dev server runs at `http://localhost:5173` and hot-reloads on file changes.

Other useful frontend scripts (run from `frontend/`):

```bash
npm run build           # Type-check (tsc -b) + production build → frontend/dist
npm run preview         # Preview a production build locally
npm run lint            # ESLint
npm run test            # Vitest, watch mode
npm run test:run        # Vitest, single run (CI mode)
npm run test:coverage   # Vitest with coverage report
npm run test:e2e        # Playwright E2E tests (frontend-scoped)
npm run test:e2e:ui     # Playwright UI mode
```

Frontend env vars (`frontend/.env`):

| Variable                    | Purpose                                                              |
|------------------------------|-----------------------------------------------------------------------|
| `VITE_API_BASE_URL`         | Base URL the client calls. `/api` (relative, proxied by Vite) in dev. |
| `VITE_REGISTRATION_ENABLED` | Shows/hides the self-registration UI on the login screen.             |

### Root-level release-gate E2E

The repo root has its own `package.json` for a Playwright suite that exercises the full stack end-to-end (both backend and frontend must be running):

```bash
npm install
npm run test:release-gate         # chromium
npm run test:release-gate:brave   # brave
npm run test:release-gate:firefox # firefox
npm run test:release-gate:report  # open the last HTML report
```

---

## Electron (Desktop App)

### How it works

- `electron/main.js` is the **main process**. It creates the `BrowserWindow`, and:
  - **In dev**, loads the app from the running Vite dev server (`http://localhost:5173`, falling back to `5174`).
  - **In prod (packaged)**, loads the built static bundle from `frontend/dist/index.html`, which electron-builder copies into the app under `frontend/dist`.
  - Handles self-signed TLS certificate prompts (useful when pointing the desktop app at an internal/VPN backend).
  - Intercepts `Cmd+W` / `Ctrl+W` to close the active *tab* instead of the whole window.
  - Installs a **localhost CORS passthrough** (`installLocalhostCorsHeaders`): in production the renderer loads from `file://`, so its `fetch` requests carry `Origin: null`, which Laravel's CORS allow-list rejects. Electron's `session.webRequest` intercepts responses from `localhost`/`127.0.0.1` and injects the missing `Access-Control-Allow-Origin` header — entirely inside the desktop process, with no change to the backend's CORS policy. See `docs/decisions/008-electron-cors-localhost-passthrough.md`.
- `electron/preload.js` is the context-isolated preload script (`contextIsolation: true`, `nodeIntegration: false` — the renderer never gets raw Node/OS access).
- The frontend and Electron shell are **separate builds**: the frontend compiles to static assets, and electron-builder packages those assets plus `main.js`/`preload.js` into a native installer.

### Running Electron in development

Two processes, in two terminals:

```bash
# Terminal 1 — frontend dev server
cd frontend && npm run dev

# Terminal 2 — Electron shell (loads http://localhost:5173)
npm run electron:dev   # from repo root — runs `cd electron && npm start`
```

The backend (`docker compose up -d`) must also be running for API calls to succeed.

### Building/exporting the desktop app

Before packaging, point the frontend at an **absolute** backend URL — the packaged app loads from `file://`, so the default relative `VITE_API_BASE_URL=/api` will not resolve. Set it in `frontend/.env` (or a `frontend/.env.electron` you create) to something like `http://localhost:8010/api`, then build:

```bash
# From the repo root:
npm run electron:build        # current platform → electron/dist
npm run electron:build:mac    # macOS: dmg + zip (x64 + arm64)
npm run electron:build:win    # Windows: nsis installer + portable exe
```

Each of these runs `vite build --mode electron` in `frontend/` (base path `./`, per `vite.config.ts`) and then `electron-builder` in `electron/`. Build artifacts land in `electron/dist/` (installers, `.AppImage`, `.dmg`, `.exe`, etc., per `electron/package.json`'s `build.mac`/`build.win`/`build.linux` targets). Linux builds via `cd electron && npm run dist:linux`.

App icons live in `electron/resources/` (`icon.icns`/`.ico`/`.png`); `electron/generate_icons.py` regenerates them from a source image if you need to update branding.

---

## Feature Guide

The desktop/web workspace (branded **Postboy**) is organized as: **Projects → Folders → Endpoints**, with a request-runner center pane and a right-side variables panel.

### Auth & Accounts
- **Register** — from the login screen, click "Register" (only shown if self-registration is enabled). Otherwise, an admin creates your account under **Admin → Users**.
- **Log in / out** — login screen posts to `/api/auth/login`; **Log out** is in the top-right of the workspace header.
- **Edit your profile / change password / regenerate your API token** — go to your email in the top-right header → **Profile**.
- **Manage users (admin only)** — click the shield icon in the top-right header → **Admin Users** page (visible only to admins). Create or delete users here since registration is invite-only by default.

### Projects, Folders & Endpoints
- **Create a project** — left sidebar → **+ New project** (inline create).
- **Organize endpoints into folders** — left sidebar, drag-and-drop endpoints/folders to reorder or nest them (dnd-kit powered), or right-click a folder for rename/delete.
- **Create an endpoint** — inside a project, click **+** next to a folder (or the project root) to open the endpoint form modal (method, path, auth flag, description).
- **Duplicate an endpoint** — from the endpoint row's context menu.
- **Search endpoints** — `Cmd/Ctrl+K` or the search icon in the sidebar.
- **Import a collection** — top bar → the upload icon opens **Import Collection**, which previews and lets you confirm before creating endpoints/folders.
- **Import a single request from cURL** — top bar → terminal icon (or `Cmd/Ctrl+Shift+U`) opens **Import from cURL**.

### Building & Running a Request
Open an endpoint tab, then use the sub-tabs in the request panel:
- **Params** — query parameters.
- **Headers** — request headers, including any project default headers.
- **Body** — JSON, form, or raw body editor; can also generate a Request DTO directly from an example body ("Create DTO from Body").
- **Auth** — per-endpoint auth configuration (e.g. bearer token, inherited or overridden).
- **Scripts** — pre-request/test scripts for the request.
- **Edit as cURL** (`Cmd/Ctrl+E`) — toggle the whole request into a raw cURL command for quick edits; **Copy as cURL** (`Cmd/Ctrl+Shift+C`) copies the equivalent command.
- Click **Send** (or `Cmd/Ctrl+Enter`) to execute the request directly against the live API and view the response in the **Response** panel (headers, pretty/raw body).
- **Save endpoint** with `Cmd/Ctrl+S`.

### Contracts (DTOs & Resources)
- **Define the request contract** — endpoint tab → **Contract** view tab → manage the Request DTO's fields (type, required, nullable, default, example, enum values).
- **Define/reuse response contracts** — **Resources** panel: create a `[Domain]Resource`, extend at most one parent resource, and manage its fields. Use **Extract Resource** to pull a resource straight out of an endpoint's response body, and the **Inheritance Matrix** to see which resources extend which.
- **Link a resource to an endpoint's response** — via the Resource Linker in the endpoint's Contract view.
- **Check for drift** — after sending a request, the **Drift Report** in the response viewer compares the live response against the linked resource contract and flags mismatches.

### Examples
- Endpoint tab → **Examples** view tab → **Save as Example** after a successful send to store a documented request/response pair; browse and replay saved examples from the same tab.

### History
- Endpoint tab → **History** view tab (the Request Journal) — every sent request is logged; click a row to reload that exact request into the runner.

### Environments & Variables
- **Switch active environment** — dropdown in the top bar (also shows **+ New environment…**).
- **Manage environments and their variables** — top bar → braces icon (or `Cmd/Ctrl+Shift+V`) opens the **Variables panel**, with tabs for project-level variables and per-environment variables.
- **Use a variable in a URL/header/body** — reference it with the workspace's variable syntax in any field; unresolved vs. resolved values are shown inline as you type.

### Workspace Chrome
- **Toggle light/dark theme** — sun/moon icon in the top bar, or `Cmd/Ctrl+Shift+T`.
- **Keyboard shortcuts reference** — `?` or the keyboard icon in the top bar.
- **Backend/DB health indicator** — colored dot in the top bar (green = healthy, amber = DB warming up, red = backend offline); click to see details or retry.
- **Close the active tab** — `Cmd/Ctrl+W`.

---

## Testing Conventions

- **Backend:** PHPUnit only (no Pest), `RefreshDatabase`, never mock services. Every endpoint needs 4-tier coverage: 2xx happy path, 401 unauthenticated, 404 cross-tenant (hide-existence, not 403), 422 invalid input.
- **Frontend:** Vitest + Testing Library for unit tests, MSW for network mocking (never hit the real API in unit tests), Playwright for E2E. See `docs/rules/testing.md` for the full 5-state frontend coverage model.

---

## Further Reading

- [`docs/product-vision.md`](docs/product-vision.md) — product rationale and long-term direction.
- [`docs/rules/`](docs/rules) — canonical engineering rules (architecture, backend, frontend, testing, naming, UI).
- [`docs/decisions/`](docs/decisions) — architecture decision records (ADRs).
- [`docs/phase-5.7.md`](docs/archive/phase-5.7.md) — current phase's definition of done.
