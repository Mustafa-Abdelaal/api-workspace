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
| Backend       | Laravel 12, PHP, MySQL 8, Sanctum (token-only auth)                                 |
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
│       ├── pages/             Route-level pages (Login, Register, Workspace, Profile, AdminUsers, AdminProjects)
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
├── docker-compose.yml        app + mysql services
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
# Start all services (app + mysql)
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

**Registration is invite-only by default.** Set `REGISTRATION_ENABLED=true` in `backend/.env` to allow public self-registration; otherwise new users are created via `/admin/users` by an existing admin. This single flag is the source of truth for both the `/api/auth/register` endpoint and the self-registration link on the login screen (fetched at runtime via `GET /api/config`) — no frontend env var or rebuild needed to toggle it.

**Invite emails.** When a project owner adds someone by an email that has no account yet, the new member is emailed their temporary password and a **Sign in** link built from `FRONTEND_URL` (the web app's root, default `http://localhost:5174`). Mail goes through Laravel's configured mailer: `MAIL_MAILER=log` in `.env.example` writes the whole email, temporary password included, to `storage/logs/laravel.log` instead of sending it. Set the `MAIL_*` variables to a real transport to deliver it, or `MAIL_MAILER=array` to discard it (see `DEPLOYMENT.md`).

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

| Variable             | Purpose                                                              |
|-----------------------|-----------------------------------------------------------------------|
| `VITE_API_BASE_URL`  | Base URL the client calls. `/api` (relative, proxied by Vite) in dev. |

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
  - Swallows `Cmd+W` / `Ctrl+W` so it can't close the whole window by accident (close a tab with `Alt+W`, the same key as on the web).
  - Installs a **localhost CORS passthrough** (`installLocalhostCorsHeaders`): in production the renderer loads from `file://`, so its `fetch` requests carry `Origin: null`, which Laravel's CORS allow-list rejects. Electron's `session.webRequest` intercepts responses from `localhost`/`127.0.0.1` and injects the missing `Access-Control-Allow-Origin` header — entirely inside the desktop process, with no change to the backend's CORS policy. See `docs/decisions/008-electron-cors-localhost-passthrough.md`.
- `electron/preload.js` is the context-isolated preload script (`contextIsolation: true`, `nodeIntegration: false` — the renderer never gets raw Node/OS access). Besides platform info and the certificate relay, it exposes one call, `oauth2Authorize`, which opens an OAuth 2.0 sign-in window (its own `persist:oauth2` session, no preload, sandboxed) and returns the loopback redirect's `code`/`state` (ADR 026 §5).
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

Each of these runs `vite build --mode electron` in `frontend/` (base path `./`, per `vite.config.ts`) and then `electron-builder` in `electron/`. Build artifacts land in `electron/dist/` (installers, `.deb`, `.dmg`, `.exe`, etc., per `electron/package.json`'s `build.mac`/`build.win`/`build.linux` targets). Linux builds via `cd electron && npm run dist:linux`, producing a `.deb` package — `dpkg -i` (or double-clicking it in a GUI installer) installs it under `/opt/Postboy`, registers the app icon/menu entry, and adds a `postboy` command to the terminal. On Ubuntu 24.04 and newer, which stop unprivileged apps from creating the user namespaces Electron's sandbox needs, it also installs an AppArmor profile at `/etc/apparmor.d/postboy` that allows this for Postboy alone; where that profile can't be loaded, it makes `chrome-sandbox` setuid root instead (the package's own `electron/linux/after-install.sh`; removing the package deletes the profile). Installing a newer `.deb` with the same package name upgrades the existing install in place rather than creating a second one.

Local builds are **unsigned** unless a Developer ID Application certificate is in your keychain (electron-builder discovers it automatically, and notarizes if the `APPLE_*` variables below are set): an unsigned `.dmg` is refused by Gatekeeper on another Mac ("app is damaged"). The release pipeline (`azure-pipelines-release.yml`, `build_mac` job) signs with a Developer ID Application certificate and notarizes automatically — its header comment lists the one-time setup (the `.p12` secure file plus `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` secrets).

App icons live in `electron/resources/` (`icon.icns`/`.ico`/`.png`); `electron/generate_icons.py` regenerates them from the Bolt Dart glyph (ADR-023 §2.2) if you need to update branding. `icon.png` is force-added to git (see `.gitignore`'s blanket `*.png` rule) since CI needs it checked in to build the Linux package.

---

## Feature Guide (User's Manual)

The desktop/web workspace (branded **Postboy**) is organized as: **Projects → Folders → Endpoints**, with a request-runner center pane and a right-side variables panel. Workflow authoring and running are their own tabs, not dialogs (see "Workflows & Concurrency Testing" below) — an in-progress edit survives switching to another tab and back. The shared dialog primitive still supports drag-to-resize from any edge/corner and a maximize/restore toggle for anything else with a lot of content, like the run-comparison diff view's side-by-side layout.

### Auth & Accounts
- **Register** — from the login screen, click "Register" (only shown if self-registration is enabled). Otherwise, an admin creates your account under **Admin → Users**.
- **Log in / out** — login screen posts to `/api/auth/login`; **Log out** is in the top-right of the workspace header, and also in the header of the standalone **Profile** and **Admin Users** pages, so logging out never requires navigating back to the workspace first.
- **Edit your profile / change password / regenerate your API token** — go to your email in the top-right header → **Profile**.
- **Manage users (admin only)** — click the shield icon in the top-right header → **Admin Users** page (visible only to admins). Create or delete users here since registration is invite-only by default. Deleting a user also deletes every project they own (the confirmation dialog names them) and every Workflow and Workflow run they created anywhere.
- **Manage projects (admin only)** — from the Admin Users page header, click **Projects** → **Admin Projects** page. Lists every project on the install with its creator, endpoint/folder/DTO/environment/member counts, and a **Verified** toggle next to the name for flagging the canonical project when duplicate-named copies exist (see `docs/handbook/user-guide/admin.md`). The verified badge also shows to regular users in the workspace sidebar and a project's Overview tab.

### Projects, Folders & Endpoints
- **Create a project** — left sidebar → **+ New project** (inline create, or `Alt+Shift+N` / `⌥⇧N`).
- **Delete a project** (owner only) — hover the project row → trash icon. A dialog lists what goes with it: how many endpoints (with their examples and history), folders, Resources, Workflows (with their runs) and environments (with their variables) the project has, whether it has a Source Sync connection (whose token stops accepting pushes), and how many other members lose access. **Delete project** is enabled once those counts have loaded. There is no undo.
- **Organize endpoints into folders** — left sidebar, drag endpoints to reorder or re-file them and drag a folder onto another folder's row to re-nest it as a child, or onto the top/bottom edge of a row to place it *beside* that folder as a sibling instead (dnd-kit powered, folders nest up to 20 levels deep), or use a folder row's hover actions or right-click context menu for rename / new sub-folder / move / delete. Moving a folder or re-filing an endpoint into a different folder shows a toast with an **Undo** button in case it lands somewhere you didn't intend.
- **Create an endpoint** — inside a project, click **+** next to a folder (or the project root) to open the endpoint form modal (method, path, auth flag, description).
- **Duplicate an endpoint** — from the endpoint row's context menu.
- **Delete an endpoint** — from the row's hover actions or context menu, after confirming in a dialog. Deleting shows a toast with an **Undo** button that re-creates the endpoint.
- **Favorite (pin) an endpoint** — click the star in the row's hover actions or its context menu (available regardless of your role — favoriting is a personal shortcut, not an edit). A favorited endpoint shows a filled star next to its name at all times, not just on hover.
- **Copy a link to an endpoint** — from the endpoint row's context menu, **Copy Link** copies a URL that opens directly to that endpoint's tab in a fresh workspace session (or a new browser tab). It is write-only: opening the link always fetches the endpoint's current, live state rather than restoring a snapshot of whatever was on screen when the link was copied. "Link copied" (like every copy button's check) appears only once the browser has accepted the copy; a blocked clipboard shows "Couldn't copy" instead. The address bar also mirrors whichever endpoint or Project Settings tab is currently active as you switch between tabs — including a Project Settings tab's own active section (Overview/Auth/Headers/Members/Integrations/Contract Health) — so it's always a valid, copyable link on its own, no need to reach for the context menu action. This is a passive mirror only: it doesn't add browser-history entries for tab switches, so back/forward doesn't step through your open tabs, and Scratchpad/Workflow/Example tabs still don't appear in it.
- **Search endpoints within a project** — `Cmd/Ctrl+K` or the search icon in the sidebar, filters that project's own tree by name/path. Matching is fuzzy (letters just need to appear in order, not consecutively), so a partial or slightly misremembered query — e.g. `tks` — still finds `/tasks`. Folders holding a match open automatically and can still be collapsed/re-opened while the search is active. `ArrowDown` in the filter box moves to the first result (`ArrowUp` on it returns to the filter box) and `Enter` opens the first result shown; hovering a named endpoint shows its method, path and name, and a path-only match shows the path beside the name. The same filter narrows the **Resources** section to Resources whose name matches (its header shows e.g. `3 of 43`). With more than 20 Resources that section starts collapsed; click its header to open or close it, and a filter opens it to the matches.
- **Search everywhere (one box for every project)** — press `Shift` twice (outside a text field) or `Cmd/Ctrl+Shift+K` to open a centered overlay that searches Endpoints, Resources, Workflows, environment variables and your own Global variables, Environments, Projects and commands in **one list ranked by how well each matches** — an exact name first, then a name that starts with what you typed, then one that contains it, then scattered letters — whatever its type. Each row names its type and its project; an endpoint also shows its path and a variable its environment (variable values are never shown here). Environment variables are searched once you've typed at least two characters. `Enter` does what fits the type: an Endpoint opens in its project; a Resource opens its field manager; a Workflow opens its tab in Run view; a variable opens the Variables panel on the environment (or the Global tab) it lives in, scrolled to that row with its name field focused; an Environment activates it; a Project opens its Settings tab. Commands: **Send request** (the open request tab, previewing its method and URL), **Run workflow** (the open or last-opened Workflow), **Switch environment** (lists the selected project's environments — type to filter, `Enter` to activate, `Backspace` in the empty field to go back), plus New project, Toggle theme and Keyboard shortcuts; the first three appear only when they'd act on something. Send and Run ask the same once-per-login production confirmation as their buttons. With the box empty it lists your 5 most recently opened endpoints, up to 8 **Recent searches** and the commands. Keyboard: `ArrowDown` from the box focuses the first row, `ArrowUp`/`ArrowDown` move, `ArrowUp` on the first row returns to the box, `Enter` selects, `Escape` closes. `Cmd/Ctrl+K` still filters only the selected project's sidebar.
- **Import a collection** — top bar → **Import** dropdown → **Import Postman / OpenAPI** with a Postman-format collection file, which previews the plan (endpoints/folders/DTOs/Resources to be created, plus any auth-fallback warnings for auth types the app can't represent — OAuth 1.0, an OAuth 2.0 Password or Implicit grant, Digest, an API Key with a literal value instead of a `{{variable}}`, and so on) and lets you confirm before creating anything. The preview shows the collection's full folder/endpoint tree with a checkbox per item — check or uncheck individual endpoints, or a whole folder at once (a folder's own checkbox reflects checked/unchecked/indeterminate based on which of its descendants are selected), to import only part of a collection instead of everything; everything is selected by default. Every selected endpoint and its saved examples import in full, including each example's captured request headers/body (not just its response — a Form/x-www-form-urlencoded example body keeps every row's real value, leaving out rows Postman had disabled), and each request's own headers also land on the endpoint's own Headers tab, not just its examples — keeping whatever enabled/disabled state Postman had them in rather than dropping a disabled header. A Form/x-www-form-urlencoded body carries over the same way: every row's real value comes across, and a row Postman marked disabled still imports (enabled) rather than being dropped, since there's no per-row disabled toggle to restore it into; a duplicate key across rows keeps the last one's value. Every imported endpoint's Auth defaults to **Inherit from Project** — matching how every endpoint created any other way already defaults — so setting one Project Default Auth after import covers all of them at once; a request only gets its own auth override when Postman carried something genuinely worth preserving: a Bearer token, Basic username/password, an API Key read from a `{{variable}}` (header or query), or an OAuth 2.0 Client Credentials or Authorization Code config (auth URL, token URL, client ID, secret as written, scope, client authentication, header prefix, and `tokenName` as the token variable when it's a valid variable name; Authorization Code always gets PKCE) — the real values are carried into the endpoint's auth config, not just the auth type — or an explicit per-request "No Auth". Auth set once at the collection root becomes the new project's **Project Default Auth**, and the requests that inherited it stay on Inherit from Project; auth set on a Postman folder is copied onto each request under it (the app has no folder-level auth), and so is collection-root auth when importing into an existing project, whose own Default Auth is left alone. A request's Params-tab query rows land on the endpoint's Query Params (disabled ones stay disabled) instead of staying in its path, and its description comes across too. A Request DTO is still always inferred from each saved example body. A Response Resource, however, is only inferred from each saved example response when you check **"Create resources from example responses"** in the preview (unchecked by default) — the same way manual "Create DTO/Resource from Body" does when it's on. When importing into an existing project, an **Ignore duplicate endpoints** checkbox (off by default) skips every selected endpoint the project already has with the same name in the same folder path (folder names from the root), and puts the rest into the project's matching folders rather than duplicating them; nothing already in the project is changed, and the done screen reports how many duplicates were skipped. When a collection variable supplies the Base URL (`baseUrl`, `base_url`, `host`, `apiUrl` and similar names holding a URL, or a `baseUrl` holding a `{{variable}}` template), a path that starts with that variable imports relative to it, unchanged otherwise: `{{base_url}}/api/users` → `/api/users`. A `baseUrl` variable becomes the project's Base URL rather than a project variable (`baseUrl` is reserved for the Base URL). The collection's own variables (Postman's collection **Variables**) go to **every environment** with their values, so they show up on the Variables panel's **Project** tab too: a variable an environment already has keeps its value (with or without **Ignore duplicate endpoints**), a name the project already has as a project variable is left alone, one with no value that is one of your own Global variables is left out (an empty value would blank it out), an environment file imported alongside starts with the collection's values for the variables this import adds (its own values winning; into a project with no environment, the file's environment is created first and takes the collection's variables), and a project with no environment gets them as project variables; the done screen names any it couldn't save in every environment. An environment file named `local` is created as **local (imported)**, since `local` is reserved for each member's private local environment, and the done screen says so. Every other `{{name}}` the imported requests use — in a path, a query-param, header or path-param value, a body, an auth field, or a new project's Base URL and Default Auth — is declared the way an OpenAPI import declares its placeholders (ADR 032): added with **no value to every environment** that lacks it, so it shows up on the Variables panel's **Project** tab ready to fill in (a project with no environment gets it as a project variable instead). It's left out when every environment already has it, when the project already has it as a project variable (an empty environment value would shadow it), or when it's one of your own Global variables (an empty value would blank it out). An existing variable is never changed, re-importing adds nothing already there, header and query-param names and examples aren't scanned (they're never resolved), and the done screen shows the count under **Variables to fill in** — and names any it couldn't add (a key the server refused), or the ones to check by hand if it couldn't read the project's existing variables; the rest of the import is kept either way. When no Base URL could be detected — in practice, when the collection's base-URL variable has no usable value — a path's leading `{{base_url}}/api/...`-style prefix is normalized away automatically: a leading `api` segment is stripped together with the one `{{variable}}` before it — whether it's introduced by a `/` (`{{base_url}}/api/users`) or directly abuts the variable's own closing `}}` with no slash (`{{base_url}}api/users`, a shape Postman exports as-is when the URL bar is typed without a separator) — leaving just the resource path (e.g. either form → `/users`) — matching a Project Base URL set to `https://your-domain.com/api`. Only a leading `api` segment goes (`/docs/api` stays), an absolute URL always keeps its own host and path (`https://legacy.example.com/v1/reports/api/summary` is imported as written), prefixes behind two different variables (`{{base_url}}/api/…`, `{{auth_url}}/api/…`) are both kept, and with a detected Base URL nothing beyond it is stripped (`https://host/api/users` under `https://host` stays `/api/users`). When the import finishes into a new project, the done screen warns if no Base URL could be detected in the collection, and offers an **Open first endpoint** button so you land somewhere instead of on an empty selected project.
- **Export a project as a Postman collection** — Project Settings → Overview → **Export** (every member, not just editors) → **Export Postman collection** downloads `<project name>.postman_collection.json` (Postman Collection v2.1): the folder tree, every endpoint's method, path, Path Params, Query Params, headers, body, auth and description, its examples as Postman saved responses, the Project Default Auth as collection auth, and the project's variables as collection variables — project variables, then the name of every environment variable no project variable already covers. Paths are written as `{{baseUrl}}/path`, with the project's Base URL as the `baseUrl` collection variable. Variables carry no secret flag, so their values are left empty unless you tick **Include variable values** (off by default), and environment variables are always exported empty (values differ per environment); the Base URL is always included, and credentials typed literally into an endpoint's or the project's auth config (a Basic password, an OAuth 2.0 client secret) are exported as they are, as the export notice says. OAuth 2.0 exports as Postman's Client Credentials or Authorization Code (PKCE, SHA-256) auth, with the token variable as `tokenName`; importing maps both back, and a Postman Authorization Code grant without PKCE imports with PKCE turned on. Environments are not part of the file. A Form body is exported as raw JSON (what Send actually sends), and re-imports in Form with each row's type kept; a GET or DELETE body isn't exported, since Send doesn't send one either. Importing the file back (above) recreates the same tree.
- **Import an OpenAPI file** — the same **Import Postman / OpenAPI** entry accepts an OpenAPI 3.x JSON document, bare or as the `{ dry_run, source, spec }` wrapper that `php artisan postboy:sync --output` writes. It runs the same importer as the Source Sync push (below), as you: pick **Create new project** (named after the document's title by default) or **Import into existing project** (only projects you may edit are listed; the server returns 404 otherwise), and the dialog previews the import with a dry run — counts of new, updated and unchanged endpoints and a list of the new and updated ones with their method, name and path — before anything is written. Endpoints are keyed by method and path, so importing the file again, or pushing the same contract, updates the endpoints instead of duplicating them, with the same rules as the push; for an existing project an **Override my edits** checkbox (on by default) resets every endpoint the file has to it, discarding your edits — the preview counts those as **Reset** and warns before anything is written — and unchecking it keeps your edits and rewrites only changed contract parts; a project with an integration has no such checkbox (ADR 038 §5): its imported endpoints are managed by sync, so the import writes their contract, name, description and folder from the file and keeps the values, headers, auth and examples your team added; a file import itself never deletes endpoints, since a file may be one of several services in a project. Endpoints a file import creates are not in any push's contract, so in a project with an integration the next push with the integration's token, or the next contract removal, permanently deletes them unless a shared contract (an environment's push or the Manual push) has them. A new project is created in the same transaction as the import, so a failed import leaves nothing behind. Files are limited to 10 MB.
- **Import a single request from cURL** — top bar → **Import** dropdown → **Import cURL** (or `Cmd/Ctrl+Shift+U`) opens **Import from cURL**, which previews the parsed request (a JSON body in the Readable view, its exact JSON one toggle away); a Request DTO is inferred from the parsed body here too.
- **Integrations (Source Sync)** — Project Settings → **Integrations**. An integration lets a backend push its OpenAPI contract into the project: it has a **key** (e.g. `pms`, lowercase letters, digits and hyphens, unique across every project) that says which project the push is for, and a secret **token** (`pbi_…`) that authorizes it. A project holds at most one integration, since a push carries the backend's whole contract: once it has one, **Add integration** is hidden and a second one is rejected. Only the project owner can add an integration, rotate its token or delete it; every member sees the list, each integration's token ending, its push URL (`PUT <Postboy>/api/integrations/<key>/sync`) and its last push — when it arrived, whether it was applied, changed nothing or failed, the added/changed/removed/unchanged counts, the `source` the backend sent (e.g. `sha`, `generator`) as plain text, and a failed push's error. Dry runs aren't recorded. The token is shown **once**, right after you add the integration or rotate its token — copy it into the backend's secrets then; Postboy stores only a hash. Rotating makes the old token stop working immediately. **Personal codes** (ADR 037 §2): under the integration, every member who can edit the project can generate their own code (`pbu_…`, shown once with a copy button, then rotated or revoked from **Your personal code**), so Postboy knows who pushed from a developer's machine; the card shows the push request with `"environment": "local"`. A personal code pushes only to its member's `local` environment (any other `environment` is a 422, and the project token can't name `local`), stops working the moment its member loses the edit right (403) or leaves the project (revoked, and their local environment and local-only endpoints and Resources are deleted). A personal push lands in its member's **private `local` environment** (ADR 037 §3), created on the first push, always named `local` (it can't be renamed, and no shared environment may take the name) and shown with a lock in their environment dropdown: nobody else sees it, its contract, or the endpoints and Resources only it has — not in environment lists, presence chips, Contract-view differences, **Pushes by environment**, the Postman export, search or Workflows. A local push never changes what the team sees: shared endpoints it changes stay as they are (you see the difference while `local` is selected), its new endpoints are yours alone until a deployment's push includes them, and it never fills the Base URL. It **expires 24 hours after its member's last push** (ADR 037 §4): each push restarts the 24 hours and the Variables panel shows when it expires; then Postboy deletes it with its variables, auth settings, overrides scoped to it, contract and local-only endpoints and Resources (bound Workflow steps detach), and the next push starts a new one; deleting `local` yourself does the same at once. A self-hosted server must run `php artisan schedule:run` every minute for this (see `DEPLOYMENT.md`). The owner sees every member's code (name, ending, last used, never the code) and can revoke any. **The push** sends an OpenAPI 3.x document (the wrapper `{ dry_run, environment, source, spec }`) and Postboy updates the project from it: each operation becomes an endpoint keyed by its method and path (so pushing again updates instead of duplicating), its folder is the path's scope — a server variable such as `{tenant}`, then a version such as `v1` (a plain `api` segment is left out) — followed by `tags[0]` (`/` nests), so a tenant API and a landlord API of one controller get different folders, its name comes from its method and path (`GET /customers` → "List customers", `POST /trips/{trip}/start` → "Trip start") and never from `summary` or `operationId`, the request body its request DTO, and the components a 2xx response reaches become Resources (constraints such as `format: date · max 255` go into the field's description, shown and editable in the field editors). A response that is a Resource, a list of it, `{ data: … }` or a Laravel paginator response (`data` with `links` and `meta`) links the bare Resource and records how it is returned on the endpoint (single, list or paginated, and whether it sits under `data`), and any other keys beside `data` become the endpoint's own response fields, so no Resource is generated per envelope. Method, path, path-parameter keys, the request DTO and the response Resource are the contract and are rewritten whenever the endpoint's contract changes; new query-parameter keys are added, a query row whose key the source's previous push had and this one dropped is removed once no other environment's push (nor the Manual push) still has it, and rows you added stay; an imported Resource's fields follow the contract whenever that Resource changes in the pushed contract, so extra fields belong on a hand-made Resource. **Two layers** (ADR 038): the endpoint's name, description and folder come from the document on every push and file import, override or not, so an imported endpoint you renamed or moved to another folder is put back (rename the route, its `description` or its tag in the backend's code instead); auth, body and body mode, headers, path- and query-parameter values and enabled flags, rows you added, notes, examples, history and saved extraction rules are the team's: set once when the endpoint is created and never written by a later push or file import. Creating it fills body and query values only from the spec's `example` or `default`, never a type placeholder. In the Run view's **Form**, every request field has a row: your team's saved value, otherwise the field's example, default or a type placeholder (`0`, `false`, the first allowed value), shown muted and marked **sample**, switched on only for a required field (like query rows). A sample is sent as shown while it's on, and becomes your team's value, saved with the endpoint, once you edit it, change its type or switch an optional one on (switching a field off lasts only for the open tab, since a saved body holds only the rows that are on); removing a saved row brings its sample back, and a saved key the request schema no longer has reads **not in the contract** until you remove it. The team's **Notes** on such an endpoint are set in **Edit** (the description stays read-only) and show as **Team notes** in the Run view, under the request schema, response Resource and authentication; notes on body fields, query parameters and headers (`field_notes`, keyed `body:<path>`, `query:<key>`, `header:<name>`, set through the API) show under the matching row. In the Run view the method, the URL bar's path and the query parameters' keys of such an endpoint stay editable for a try, marked **Not saved: managed by sync**: Send uses them, Save never writes them (query values and on/off still save), a tab whose only changes are to them isn't unsaved, and reopening it shows sync's again. An operation that disappears from every shared contract is **permanently deleted** (ADR 037 §5), with its request DTO, examples, request history and saved extraction rules, and generated Resources and folders left unused go too; hand-made endpoints, folders and Resources are never deleted. A Workflow step bound to a deleted endpoint keeps sending its own request, unlinked, with a note naming the endpoint (dismissing it records who did; the step stays marked **detached** in the Run plan and History until it is bound again), and a Login Token Automation whose login endpoint is deleted is switched off with a warning on the Auth tab. **Safety net:** a push that would delete more than 25% of the project's synced endpoints and more than 10 is refused with 409 unless it sends `"allow_mass_delete": true`; a dry run lists what it would delete and detach and is never refused. A personal push deletes only its member's own local-only endpoints its document dropped, never a shared one. **Per environment** (ADR 031): a push may name an `environment`, the exact (case-sensitive) name of one of the project's environments, created if missing (with its siblings' variable keys); each environment's deploy pushes its own contract, and a push without one is the **Manual push**. Postboy keeps each one's contract, counts a push's changes against that environment's previous push (or against the project's endpoints on its first), rewrites an endpoint only when the pushing environment changed it (so two environments that disagree don't overwrite each other on every deploy) — except its name, description and folder, which every push writes, so environments whose specs word them differently take turns — and deletes an endpoint only when no shared environment's contract (nor the Manual push) has it; the reply's `removed` lists what this environment dropped, even when another environment still has it, and `deleted` what was actually deleted. Under the integration, **Pushes by environment** lists each stored contract, most recently pushed first: the environment (or **Manual push**), when it last pushed, its added/changed/removed/unchanged counts, and the `sha`, `branch` and `app URL` it sent. The owner can remove one (for a retired environment, or a stale Manual push once CI pushes every environment): Postboy forgets it and permanently deletes the synced endpoints no remaining push has — the confirmation counts them and the Workflow steps they detach, and past the safety net asks you to tick **Delete N endpoints permanently** first (nothing is deleted when it was the only one) — and keeps the environment and its variables; that environment's next push stores a new one. There is no Base URL per environment — a project has one Base URL. A file import never names an environment. In the workspace, an imported endpoint shows a **From OpenAPI** badge next to its Run/Contract/Examples/History tabs (open it for the operation key and what an import rewrites); one an earlier push marked removed (before sync deleted) still shows **Removed from source**, with the date, and a broken-link icon before its name in the sidebar, until the project's next project-code push or contract removal deletes it. Once pushes name environments, an imported endpoint also shows an **environments** badge (where its last pushes included it) and, when those environments describe it differently, **Contract differs on …** (query parameters, request and response fields, response shape; relative to the active environment, or the most recently pushed one); in the sidebar, an endpoint the active environment's push lacks is greyed (still openable) with a chip such as **only on development**, and with no active environment that has pushed, an endpoint some environments lack shows that chip without greying. When two or more environments have an endpoint, its Contract view notes each request field, additional response field and response-Resource field that differs (greyed with **on: development** when the active environment lacks it, **not on: production**, **production: integer**), lists fields only other environments have (**Also on development: `wallet` (string)**), and shows the query parameters and response shape they disagree on; nested Resources aren't compared. Environments that never pushed, and the Manual push, don't count. **Read-only source layer** (ADR 038 §2): in a project with an integration, an imported endpoint's Contract view, its imported Resources (opened from the sidebar or the Contract view) and its name, method, path, description, request schema, response Resource and folder in **Edit** are read-only, each with a lock and a **From OpenAPI, managed by sync** note (its auth in **Edit** stays the team's); it can be dragged to reorder it within its folder but not into another one (the drag turns red and says why), and its **Delete** — in the row's hover actions, menu and context menu, marked **managed by sync** — explains that the next push would recreate it instead of deleting (remove the operation from the code). An imported Resource has no Delete either. Hand-made endpoints and Resources, folders, and projects without an integration stay fully editable. The lock is in the UI only: the API still accepts these writes, and the next push puts them back. The Run view's method, URL and query parameters stay editable for now. **Override** (ADR 033, ADR 038 §5): by default a push or file import (`override: true`) rewrites the contract of every imported endpoint the document has — path- and query-parameter keys, request DTO and response fields, and its Resources' names and fields — even when it didn't change, so such an import reports `applied`; in a project with an integration it never reaches the team's values, auth, headers, body or examples. Send `"override": false` to rewrite only what changed (and, per environment, to keep disagreeing environments from overwriting each other). In a project without an integration (OpenAPI file imports only), an override also resets the name, description, folder, auth, body, headers and parameter values, discarding edits made in Postboy. An absolute `servers[0].url` fills an empty Base URL, and a server variable such as `{tenant}` in a path becomes `{{tenant}}`. Every `{{name}}` the import writes — server variables in paths and the Base URL, and placeholders in query-parameter values and bodies (e.g. an example of `{{token}}`) — is added as a variable to **every environment** that doesn't have it yet: a server variable with its default, anything else empty; existing values are never overwritten, a name the project already has as a project variable is left alone, `baseUrl` is reserved, and a project with no environments gets project variables instead (ADR 032). An empty imported variable counts as set — Send uses the empty value rather than flagging it unresolved, and it hides a Global variable of the same name — so fill it in or delete it. The reply lists what was `added`, `changed` or `removed`, plus `deleted` and `detached_steps` (with counts in `summary`), `refused` (set with the 409) and `would_be_refused` (so a dry run says the real push would be refused). Rows still marked **Removed from source** from before deletion count toward the safety net, so a project with many of them can get a 409 on its first push after the upgrade: dry-run it, check the list, then push with `allow_mass_delete`; nothing changed (with `override: false`) reports `unchanged`, and `dry_run: true` reports without keeping anything. Pushes are limited to 10 MB and 30 a minute. A wrong key or token gets a 401. Design: `docs/source-sync.md`, ADR 027, ADR 028, ADR 029, ADR 031.

- **Remove a string from every endpoint** — Project Settings → Overview (members with edit rights only — Owner and Backend by default; the owner can grant or revoke it per member), under a project's own fields. Type any literal text — e.g. a leftover `{{tenant.url}}`-style variable an import didn't recognize — and it's stripped (exact substring match, not a pattern) from every endpoint's path, query param keys/values, header keys/values, and auth config in the project, after a confirmation dialog naming exactly how many endpoints will change. In a project with an integration it skips the endpoints managed by sync (sync owns their path and query keys) and says how many it skipped. Useful for cleaning up junk variable syntax a Postman import didn't normalize away (see the base-URL prefix normalization above, which only recognizes the `base_url`/`baseUrl` convention).

### Building & Running a Request
Open an endpoint tab, then use the sub-tabs in the request panel. A tab opens on **Body** for a POST, PUT or PATCH and on **Params** for any other method; after that it keeps whichever sub-tab you pick for the rest of the session, even if you change the method (the Scratchpad follows the same rule):
- **Params** — path params (one value per `:name` URL segment, e.g. `/cart/:cart`) and query parameters.
- **Headers** — request headers, including any project default headers (de-duplicated automatically if two rows resolve to the same header name).
- **Body** — Form (the default: key-value rows, each with a **Sent as** type — Text, Number, True/false, Empty, List or Object; a row that is a request-schema field shows its type, **required** tag and description, with its example or default as the placeholder, nested fields included; an **enum** field picks from a menu of its allowed values, with **Variable or custom value…** for a `{{variable}}` or any other text, which gets an amber "Not one of the allowed values" note but is still sent; a List or Object opens under its arrow into its own indented rows — fields with keys, list items in order with no number, as in Postman — each with its own type, so nested values are edited as rows, not typed as JSON; a nested row's controls are named by their path, such as "address › street", and the indent stops growing after four levels), Urlencoded, or Raw JSON text when you choose it — imports, syncs, History, Examples and saved endpoints all open in Form — a body saved from Raw reopens in Form too, and switching to Raw is always your choice for that tab (only a body the rows can't hold, such as a top-level list, text or an empty `{}`, opens in Raw) (Raw has a **Readable | JSON** toggle that previews the body — nested objects and lists included — as labelled rows); auto-seeds from the endpoint's linked Request DTO the first time you open the tab if there's no saved Example to seed from instead. Can also generate a Request DTO directly from an example body ("Create DTO from Body").
- **Auth** — per-endpoint auth configuration (e.g. bearer token, inherited or overridden). **OAuth 2.0** has two grants. **Client Credentials** takes a Token URL, Client ID, Client Secret (a literal — readable by the whole project — or a `{{variable}}`), client authentication (Basic header or request body), Scope, Token Variable (default `oauth2_access_token`) and Header Prefix. Send fetches a token first when none is stored, and on a 401 fetches a new one and retries once. **Authorization Code (PKCE)** adds an Auth URL and shows the Callback URL to register with your provider (`<app address>/oauth2/callback` in the browser, `http://127.0.0.1/oauth2/callback` in the desktop app); the Client Secret is optional for a public client. When no token is stored, Send opens the provider's sign-in (a popup in the browser, a sign-in window on desktop) and sends once you've signed in; a 401 is shown as-is with **Get new token** next to it. The token goes into your own override for the token variable in this project, for the active environment only (so a Staging token is never sent to Production), never to a shared variable. **Get new token** / **Clear token** fetch or delete it by hand. The token request is sent from your browser like any other request, and the same editor is available under Project Settings → Auth as the Default Auth.
- The URL bar's Base URL chip shows the host the request will hit (the resolved Base URL without its scheme, e.g. `api.staging.example.com`; in a narrow window a long host is shortened with an ellipsis, hover for the full value); clicking it opens the full value, Copy, Edit and a per-tab **Turn off for this request** control — turn it off to paste and send a full URL against a different host without the project's Base URL prefixed. Production-like environments (`prod`, `production` or `live` in the name) carry a red dot and a **PROD** tag in the top-bar environment picker. Against one of them, a Send of any method but GET, HEAD or OPTIONS (button or `Cmd/Ctrl+Enter`, the Scratchpad and a Workflow step's own **Send** included) and every Workflow Run (the Run button, the Run shortcut and **Re-run failed step(s)**) first asks you to confirm. You're asked once per login: after you confirm, Send and Run go straight through until you log out, log in again or reload the page. Reads never ask. While off, the chip switches to a dashed/struck-through "off" state and no auth is sent either (the endpoint's own and the project's default/inherited auth are both suppressed, since a different host makes them meaningless) — the Auth tab shows an "off" badge and a banner, but your saved Auth config is untouched. It's a per-tab, in-session override only, not a saved setting.
- **Extractions** — variable-extraction rules that pull a value out of the response and persist it into an environment/project/global variable. The JSON path field suggests paths to pick from — the last response's (with values) once you've sent, or the linked Response Resource's (with types) before that.
- **Edit as cURL** (`Cmd/Ctrl+E`) — toggle the whole request into a raw cURL command for quick edits; **Copy as cURL** (`Cmd/Ctrl+Shift+C`) copies the equivalent command, and **Show preview** in the same menu displays it — with a JSON body also shown readably underneath.
- A URL containing a bare `{param}` (as opposed to `{{variable}}`) is flagged inline as an unresolved path parameter, with a hint that the workspace's variable syntax is double-braced.
- Click **Send** (or `Cmd/Ctrl+Enter`) to execute the request directly against the live API and view the response in the **Response** panel (headers, pretty/raw body). A body that isn't JSON (an HTML error page, plain text, XML) is shown as-is under a muted label naming its Content-Type, such as "HTML response · text/html"; the yellow "Could not parse response as JSON" warning appears only when the server said it was sending JSON. If the URL, body, or an enabled header still contains an unresolved `{{variable}}`, Send is blocked before anything is dispatched — a banner names every unresolved variable, each one clickable to open the Variables panel, and confirms nothing was sent (the same pre-flight check a Workflow run already does); a URL that is only a path (`/health`) with no Base URL applied is stopped the same way, with a message that the request has no host and where to set one; a screen reader announces that banner, and every response status, failure or cancel, as it happens. A failed dispatch (network error, CORS, unreachable host, the Postboy server itself unreachable, unresolved URL) surfaces a specific reason instead of a generic error where one can be determined. A response body over ~300KB is not rendered by default (pretty tree and syntax-highlighted raw view are both expensive on very large bodies) — a size notice offers **Show full response anyway** to render it in full. Hovering a node in the pretty tree reveals **Copy value**, **Copy JSON path** (e.g. `data.items[0].id`), and **Use as variable** (pick a scope — Environment/Project/Global — and a key, defaulting to the field's own name) actions. Picking Project or Environment scope with the key `baseUrl` is a shortcut for updating the project's own Base URL field (Overview tab) directly, not a separate or per-environment variable — `baseUrl` is reserved at both scopes for exactly this reason. A leaf whose key matches a field on the endpoint's linked Response Resource also gets a **View in contract** action, which opens the Contract tab and scrolls to/highlights that field. A search box above the pretty tree (Raw mode is unaffected) filters it down to branches whose key or value matches, force-expands any matching branch so the hit is actually visible, and highlights the matched text; an empty result shows a "No matches" message instead of a blank tree.
- Params, Headers, Auth, and method/path don't save automatically — a single indicator next to the endpoint description shows **Unsaved** / **Saving…** / **Saved** for the tab (mirrored on the tab itself as a filled dot in place of its close **×** — the × comes back while you hover or keyboard-focus the tab — and hovering or focusing that close button shows a tooltip listing exactly which fields changed and their before/after values, diffed against what Save would actually submit — worded "not saved — view only" for a member who can't edit), and hitting the **Save** button or `Cmd/Ctrl+S` persists everything at once (a member who can't edit the project sees **View only — changes aren't saved** instead, with no Save button and no `Cmd/Ctrl+S`). Trying to close a tab with unsaved edits — its own **×**, `Alt+W`, "Close others"/"Close all", or logging out — asks first (save, discard, or cancel — only discard or cancel for a member who can't edit) instead of silently discarding them. A Workflow tab works the same way: edits in its Edit view show the same dot in the tab's close-button spot, closing it asks to discard (Save is in the editor), and reloading the page warns first.

### Contracts (DTOs & Resources)
- **Define the request contract** — endpoint tab → **Contract** view tab → manage the Request DTO's fields (type, required, nullable, default, example, enum values, description — a short note shown after the field, which an OpenAPI import fills with the schema's description and constraints such as `format: date · max 255`). **Add field** appends a new row that stays open instead of collapsing the form after each one, so you can queue up several fields and submit them all at once via **Save N fields** (or **Cancel all** to discard the batch) instead of one round trip per field — the same fast add flow a Resource's field table below shares. **Enter** saves a field editor and **Escape** cancels it (**Cmd/Ctrl+Enter** in the description box); in a pending row Enter saves the whole batch. A GET, HEAD or DELETE endpoint says it has no request body instead of offering **Generate from body** (**Add one anyway** still starts a schema). Deleting a field (on a DTO or a Resource) shows a toast with an **Undo** button that re-creates it with the same values.
- **Define/reuse response contracts** — **Resources** panel: create a resource (named in plain human-readable form, e.g. "User" — no class-style suffix required), extend at most one parent resource, and manage its fields. Use **Save as Resource** to pull a resource straight out of an endpoint's response body (offered after a 2xx JSON response — first in a "Save this response shape as your contract?" banner, then in the response header once you dismiss the banner or the endpoint already has a Resource; on the Contract tab it reads **Save last response as Resource**; an HTML or text response doesn't offer it): each nested object/array can be extracted as its own linked resource (with an **Undo** to delete it again and reopen that decision), pointed at any resource that already exists in the project ("Use existing resource" — for a response that repeats the same shape more than once), or left as a plain field on the current resource ("Leave opaque") if you don't need to model its inner shape yet — every option keeps it as a field on the resource, nothing is dropped. The dialog can be resized or maximized for a deeply nested response. Before you confirm, a summary line ("Will create "X" — N fields: …") previews exactly what fields the top-level resource will be created with, updating live as you check/uncheck fields or rename it. Creating the top-level resource this way confirms with a toast naming the endpoint it was linked to, with its own **Undo** action to delete it and reopen the dialog. Opening a resource that links to another one shows a **Nested Shapes** section where those links expand in place to reveal the linked resource's own fields, and the **Inheritance Matrix** shows which resources extend which. The Contract tab's own tree view shows a resource's own fields plus each inherited level, labeled by which ancestor they came from. A field name defined both on a resource and its parent is flagged on both sides with an icon naming which value wins (the resource's own field always overrides the inherited one). Trying to delete a resource that's still in use (linked to an endpoint, extended by a child resource, or referenced by another field) shows what's using it and keeps Delete disabled until you've dealt with those.
- **Link a resource to an endpoint's response** — via the **Link a Resource…** picker in the Contract view's Response header; a linked Resource shows as a chip with **Edit** and **Unlink** buttons. In Contract mode the endpoint's view row shows a **"Used in N workflows"** count and an **"Add to workflow"** button, which opens a new Workflow tab pre-seeded with a step bound to this endpoint.
- **Say how an endpoint returns its resource** — the Contract view's Response section sets **Object**, **List** or **Paginated** (Laravel's `data` + `links` + `meta`, known to Postboy), whether the **Response is inside a `data` key** (on by default, as Laravel does; off for `withoutWrapping()`), and the endpoint's own keys beside the resource (**Add a key beside data**), edited like any other field. One Resource then serves every endpoint that returns it, and the header says how many endpoints a field edit reaches (**Used by N endpoints**: those returning it or a Resource that extends it, plus one level of fields that nest it in a Resource, response key or request body; a list that opens each one). The response tree draws the envelope itself — a `data` row holding the resource, plus `links` and `meta` when paginated — and drift checks, the validation checklist, extraction path suggestions and the login-token picker all follow the shape; a resource created from an actual response body is saved as not under `data`.
- **Check for drift** — after sending a request, **Contract Health** on the endpoint summary card and the **Validation** tab in the response viewer compare the live response against the linked resource contract and flag mismatches: green (matches), yellow (drift detected, with a per-field checklist), gray/muted (linked but never sent yet), or a distinct "request failed — contract not evaluated" state for a non-2xx or network-failed response, so an auth error or 500 is never confused with a real contract mismatch, and a gray "not checked" state when the body isn't JSON (an HTML page, plain text, an empty body), which never counts as a match.
- **See contract coverage across a whole project** — Project Settings → **Contract Health** tab lists every endpoint in the project with whether it has a request schema (and how many fields), whether it has a linked response resource (name + field count, plus the endpoint's additional response fields, with the response shape on hover), how many saved examples exist and how many of them are stale (contract has changed since capture), and a **Last Modified** column (the most recent update across the endpoint itself, its linked request schema/response resource, and their fields) as a quick answer to "what changed recently" without a full change history. A row's Last Modified value carries a small blue dot when it changed after the last time you personally opened this project's Contract Health tab (remembered per project, per user — a fresh project you've never opened shows no dots on the first visit). Click a row to open that endpoint. Sortable by any column. This does not include live drift status — that's only ever computed against an actual sent response and isn't persisted anywhere.

### Examples
- Endpoint tab → **Examples** view tab → **Save as Example** after a successful send to store a documented request/response pair; browse saved examples from the same tab, and **Open** one to replay it in a new tab of its own (like Postman) — a request seeded with the example's method, query params, headers and body — and the path-param values it was captured with — against the endpoint's path, Base URL and auth, whose edits never count as unsaved changes to the endpoint (they survive closing and reopening the tab within a session; example tabs aren't restored after a reload, editing the example refreshes its open tab, and deleting the example or its endpoint closes its tab; bodies with numbers, booleans, lists or nesting open in Raw so they replay exactly). An example's request and response bodies open in a **Readable** view (labelled fields, not JSON syntax) with a **Readable | JSON** toggle for the exact JSON; the New/Edit Example form's body fields have the same toggle as a preview, and its Request Headers and Query Params are name/value rows (**Add header** / **Add param**) instead of JSON. Deleting an example shows a toast with an **Undo** button that re-creates it.
- An Example saved this way also captures a lightweight snapshot of the endpoint's DTO/Resource field names+types, its response shape and its additional response fields at the moment it was saved. If the contract later changes (a field added, removed, or retyped, or the response shape changed), the Example is flagged as stale in the list with a visible "Contract changed" label naming what changed (and the same detail repeated in a banner when the example is expanded) — a heads-up that the saved example may no longer represent the current contract, not a blocker.

### History
- Endpoint tab → **History** view tab (the Request Journal) — every sent request against that endpoint is logged server-side (so it's visible to every teammate on the project, not just your browser — which is why credentials are saved masked as `[redacted]`: any `Authorization` header and the API key your auth adds, as a header or query param; Save as Example masks them the same way). An OAuth 2.0 token request is recorded as its own **Token request** row just before the request that needed it, with the client secret, the returned tokens and the Basic client header masked; it has no Load into Run or Save as Example. History is capped at the most recent 50 entries **per endpoint**. Click a row to expand the recorded request and response — bodies open in a **Readable** view with a **Readable | JSON** toggle — and **Load into Run** to reload that request into the runner — rebased onto the endpoint's own path (recorded path-param and query values filled in, Base URL never baked in), keeping any `{{variable}}` that still resolves to what was sent, leaving out headers Postboy injects itself (project defaults, auth, default Content-Type) and masked `[redacted]` credentials, and keeping the body's Form/Urlencoded/Raw mode when it fits. A scratchpad tab with no saved endpoint still logs locally only, since there's no endpoint to scope it to server-side. **Clear** asks for confirmation before wiping the log — it cannot be undone.

### Environments & Variables
- **Switch active environment** — dropdown in the top bar (also offers **New environment…**, which opens the Variables panel's Project tab). The project's environments are shared with everyone on it, but which one is active is your own choice: switching never changes a teammate's active environment, and a browser or the desktop app you haven't picked in yet starts on the one you last picked in that project. Choosing **No Environment** here keeps it off for you on this browser. To differ from the shared values (your own login, say), create a personal override — hover any `{{variable}}` and type your value, or use the Variables panel's Global tab (below); it applies only to you, in the active environment or in all of them, and wins over the environment's value.
- **Manage environments and their variables** — top bar → braces icon (or `Cmd/Ctrl+Shift+V` outside a text field) opens the **Variables panel**, with a **Global** tab (your own variables, stored on your account and synced across the web and desktop apps, never visible to teammates) and a **Project** tab (the project's shared, per-environment variables). Typing `{{` in a new Global variable's name lists the current project's shared variables; picking one creates a **personal override**: your own value for that key, used only by you in every environment of that project — or, picked from the dropdown on its row, in just one environment, so you can keep different credentials per environment (that environment's own override wins over your all-environments one; deleting the environment deletes its overrides). Hovering any `{{variable}}` chip — in a request, a Workflow step or this panel — is a shortcut to the same override: type your value and press Enter, and it's saved for the active environment, or for **All environments** if you pick that first; clearing it or **remove** deletes it. Resolution order everywhere is Session → your overrides → Environment → Project → Global (Session is only set from a chip when no project is selected, as in a Scratchpad), and a value written back into a key you've overridden (extraction rules, **Use as variable**, Login Token Automation with your own credentials) goes to your override, never the shared row. For a member who can't edit the project, every such write-back goes to their override: an Environment-scope value to their override for that environment (created if missing), a Project-scope value to their all-environments override (`baseUrl` still needs edit rights). `Cmd/Ctrl+Shift+E` cycles the active environment without opening the panel. A variable whose name looks secret-like (`token`/`secret`/`password`/`key`/`auth`/`credential`) is masked by default with a click-to-reveal toggle, matching the Headers tab's `Authorization` treatment. The braces icon itself badges with a count whenever the active request tab's URL, body, or headers still contain an unresolved `{{variable}}`.
- **Variable keys stay in sync across environments** — every environment in a project always holds the exact same set of variable keys. Adding, renaming, or deleting a variable key in any one environment does the same to every other environment in the project, and a newly created environment starts out with every key already used elsewhere in the project. Only the *value* is ever environment-specific.
- **Compare environments** — with 2+ environments, the Project tab's **Compare** button opens a read-only table with one column per environment and one row per variable key, flagging keys whose value actually differs across environments.
- **Use a variable in a URL/header/body** — reference it with `{{variableName}}` in any field; unresolved vs. resolved values are shown inline as you type (chips render red when unresolved, green when resolved).

---

## Workflows & Concurrency Testing

**Workflows** are the platform's tool for two related jobs: chaining several requests together into a repeatable sequence (e.g. register → log in → create a resource), and **firing the same request from many simultaneous threads to hunt for race conditions** — duplicate-prevention bugs, lock contention, and transaction leakage that a single request can never expose.

### The mental model

A Workflow is an **ordered list of steps**. Each step is one HTTP request, either bound to one of your project's saved Endpoints (the default and recommended path — reuses that endpoint's method/URL/auth automatically) or hand-typed as a custom URL (an escape hatch for a target with no saved Endpoint). Every step runs with its own **thread count**: `1` makes it a normal, single-shot step; anything higher fires that many *identical, concurrent* copies of the request via `Promise.all`, all in the same JavaScript tick, so they genuinely race each other against your backend rather than running one after another.

### Creating and authoring a Workflow

1. Left sidebar → **Workflows** section → **+** (or the keyboard shortcut `Cmd/Ctrl+Shift+S` to open the panel), then pick **Blank workflow** or one of two starter templates — **Race a single endpoint** or **Login → setup → race** — which pre-seed step count/labels/thread-count presets only, never a real Endpoint binding. You can also start a blank workflow pre-seeded with a specific endpoint by opening that endpoint's **Contract** tab and clicking **Add to Workflow**. Any of these opens the Workflow as its own tab (with a small **Run / Edit** toggle at the top, matching an endpoint tab's Run-first order) rather than a dialog — an in-progress edit survives switching to another tab and back. Deleting a Workflow (from the sidebar row's hover actions, after confirming) shows a toast with an **Undo** button that re-creates it, steps included.
2. Give it a name/description, and set the suite-level defaults: **Thread count** and **Delay (ms)** (the pause before that step's threads fire — lets you space steps out, or stagger a burst).
3. **Add a step** for each request in the sequence:
   - Leave it in **endpoint mode** and use the picker to select one of the project's saved Endpoints — this auto-fills the method, the endpoint's path (never a host: the project's Base URL is resolved when the step is sent or run, from the environment selected then, so one Workflow runs on dev, staging and prod; the step card and the Run plan show the URL resolved for your environment, including a Session value), its enabled query params (as **Query Params** rows under the URL, where a GET search endpoint's inputs such as `keyword` are filled in) and (best-effort) headers/body from that endpoint's default saved Example; with no Example, from the endpoint's own saved headers and JSON body, and failing that the body from its linked Request DTO. Everything pre-filled stays editable.
   - Switch to **custom mode** only if you need a URL with no corresponding saved Endpoint.
   - Query Params, Headers and Body use the same row-editor components as the single-request builder — no hand-written JSON required. In Form, the Body rows are exactly what's sent; a body the rows can't hold (a top-level list, `{}`) stays in Raw and is sent as written. A GET or DELETE step sends no body, and says so if you type body rows into it. Every field that takes a `{{variable}}` — URL, path and query params, headers, body, and the Auth fields (Bearer, Basic, API key, OAuth 2.0) — shows it as a chip, green when it resolves and red when it doesn't, with its value and a field for your own override (this environment or all) on hover.
   - **Concurrency override (opt.)** — a per-step Thread count / Delay (ms) that overrides the suite-level default just for this one step (the field's placeholder shows what it currently inherits). This is the key to the pattern below: most steps stay at thread count 1, and only the step you actually want to race gets a high thread count.
   - **Continue on failure** — marks a step as non-blocking: if it fails (dispatch error, or a failed assertion), the rest of the Workflow still runs, and this step alone won't drag the overall run's outcome down. Useful for a setup step you expect to sometimes fail idempotently (e.g. a "register" call that 422s if the fixture already exists).
   - **Send** (per-step) — a dry run of just this one step, with the edits on screen, without executing the rest of the suite. Use it while authoring to sanity-check a step's URL/headers/body before committing to a full run. When the step's endpoint has a Request DTO, Send stays off until every required body field has a value, and the step names the ones still empty. **Run** sends the saved workflow: while the Edit view holds unsaved edits, the Run tab says so, with an **Open Edit** button. On a production-like (**PROD**) environment, Run and re-running failed steps ask you to confirm once per login, and so does a step's **Send** of anything but GET, HEAD or OPTIONS.
   - Drag the step's handle to reorder it, or Tab to the handle and use Space, the arrow keys and Space again (Escape cancels); a screen reader hears each move by step number and label. Click its header to collapse it to a one-line summary once it's finished being edited. In a narrow pane, Body moves under Headers instead of beside them.
   - If a step was bound to an endpoint whose method/URL/auth-type has since changed, the step shows a small warning icon naming which field(s) diverged from the endpoint's current definition — informational only, nothing auto-syncs. A step picked before steps stored the endpoint's path still carries the host of the environment that was active then, and sends there whichever environment is selected; it shows that warning (URL) with "Sends to `<host>` whichever environment is selected" and a **Use the environment's Base URL** button, which takes the host off and keeps the path. Nothing is converted until you click it, one step at a time, and Save.

4. **Assertions** (per step, optional) — how you tell a Workflow what "correct" looks like:
   - The editor names the two kinds by what they check — **Each thread must…** and **Whole batch must…** — with a worked example under them; a step with more than one thread and no Whole-batch rule warns "Nothing checks how many of the N threads may succeed". Raw mode reads the JSON back as the same two lines.
   - **Per-thread rules** ("Each thread must…") check each individual thread's own response: status code, a field's value (by JSON path, e.g. `data.id`), an array's length, or that the response matches a linked Resource's schema.
   - **Batch rules** ("Whole batch must…") check the *aggregate* outcome across every thread in that step — this is the actual race-condition-detection mechanism. The canonical example: racing a "redeem coupon" endpoint at 50 threads with a batch rule of `status 201, count == 1` plus `status 409, count == 49` asserts that **exactly one** thread should win and every other thread should be correctly rejected. If two threads both get `201`, the assertion fails — you've caught the race.
   - Assertion failure never stops the run early; it's a reporter, not a gate, so every step still executes and you get a complete picture of the batch.

5. **Extract Variables** (per step, optional) — pull a value out of each thread's response body by JSON path into a named variable, so a later step can reference it as `{{variableKey}}`. This is what lets you chain "login → grab the token → use it in the next step's Authorization header." The name is select-or-type: a **typed** name stays inside the Workflow (later steps and their Edit-view Sends see it, it wins over same-named variables there, and it never reaches the Variables panel or any environment), while **picking** an existing Environment, Project or Global variable also saves the value to it, with that scope shown beside the name — a later Workflow run, or a different tab entirely, can read it. Rules saved before this keep their scope. A member who can't edit the project still runs every Workflow end to end: their Environment and Project values save to **their own override** (for the Workflow's environment, or for all environments) instead of the shared variable, the rule's scope reads `env · personal`/`project · personal`, and the run's Shared Thread Variables mark them **personal** (WF-ANY-01).

### The setup-then-race pattern

Because thread count is per-step, the standard way to build a real concurrency test is one Workflow with mixed concurrency:

```
Step 1  Register            thread count 1
Step 2  Log in              thread count 1   → extract {{authToken}}
Step 3  Create fixture       thread count 1   → extract {{fixtureId}}
Step 4  Redeem coupon        thread count 50  → batch assertion: 1×201, 49×409
```

Steps 1–3 run once each, in order, setting up clean state and capturing the variables the race needs. Step 4 is the only one that actually fires concurrently — 50 simultaneous `POST` requests against the same fixture, all racing to claim the same limited resource.

### Reading the results

- **Concurrency timeline** — a millisecond-accurate bar chart, one row per thread, positioned by when it actually fired and sized by how long it took to respond; bar color follows the same status-code family colors used elsewhere (2xx green / 3xx blue / 4xx yellow / 5xx red). Hover a bar for the literal wall-clock fired/responded timestamps, so you can visually confirm two requests genuinely overlapped rather than trusting relative offsets alone.
- **Serialization warning** — if a step's thread durations correlate suspiciously with thread order (a tell that requests were actually processed one at a time rather than truly in parallel), an amber notice appears under the timeline. This most often means the backend you're pointed at is running Laravel's plain `php artisan serve` (single-worker by default) rather than something that can actually handle concurrent requests — see the "Testing concurrency locally" note below.
- **Failed assertions** — under the timeline, each per-thread assertion that failed is listed once with its reason (for example "Expected status to be 201 — got 200 · 5 of 5 threads"), so you don't have to hover a thread's red ✗ to learn why it failed. When every thread fails with its own message (a different id each time), the first five are listed and the rest are summarised as "+N more distinct failures".
- **Run outcome badge** — one of four states per run: **Passed** (every blocking step's assertions passed), **Assertions failed**, **Run error** (the run was blocked pre-flight by an unresolved variable, or a blocking step failed to dispatch at all), or **No assertions** (nothing was configured to check). History also shows a per-step `N/M steps passed` fraction, so a passing race-step doesn't get lost inside an overall "failed" run caused by an unrelated setup step.
- **Pre-flight check** — before any thread fires, the Workflow simulates every step's variable interpolation; if anything would resolve to an unfilled `{{variable}}`, the run is blocked up front (zero requests sent) and the unresolved variable names are shown, instead of quietly sending the literal `{{token}}` string as your Authorization header. The Run tab also always names which environment is governing the run. A saved Workflow with no steps shows "No steps yet" instead, with an **Edit steps** button. Every member, edit rights or not, can create, edit, duplicate and delete Workflows (ADR 025), so New workflow, the row actions and Add to workflow show for QA too. Before you click Run, it lists every step with its method, label, and effective thread count/delay (a step's own override marked "(own)" and in bold), totals the requests the run will fire, and warns when a `{{variable}}` or path param is already unresolved; a path param named in the blocked banner opens the Edit tab where its value is set. The Workflow's description sits under its name, and each step says what it checks — "Each thread must: … · Whole batch must: …" — in the plan and above its live results, with a "Nothing checks how many of the N threads may succeed" warning on a multi-thread step that has no Whole-batch rule. A step using OAuth 2.0 Client Credentials with no stored token gets one fetched once in this pre-flight, before threads fan out (a failed fetch blocks the run with the provider's error); runs don't refetch on a 401.
- **Run History** — every completed run is saved per Workflow (latest 50), reopenable to the exact same thread-chip/timeline/assertion view as a live run. Selecting any two past runs enables the **Compare selected** button (always shown, with a hint beside it saying how many runs to pick and why it's disabled), opening a read-only diff view — step-by-step and assertion-by-assertion — that highlights only what changed between the two, gracefully handling runs from a suite that was edited in between (mismatched step counts). Expanding a run with any failed step reveals a **Re-run failed step(s)** button that replays just those steps as a new, separate run — enabled only for Workflows with no variable extraction anywhere in their steps (a disabled button explains why otherwise), since a partial replay can't safely reproduce a value a skipped step would have supplied.
- **Flaky assertions** — once two or more runs are recorded, an amber banner above the history list names any assertion rule whose pass/fail outcome hasn't stayed consistent across recent runs, quoting its most recent failing result (even when the latest run passed), with a per-run pass/fail dot sequence showing the actual flip pattern. A rule that's always passed or always failed isn't flagged.

### Trying it out without writing your own race

The backend ships a small built-in demo endpoint specifically for practicing this feature: `POST /concurrency-fixtures` creates a fixture with a starting `slots_remaining` count, and `POST /concurrency-fixtures/{id}/claim` is a **genuinely unguarded** claim — no locking — so under real concurrent load, multiple threads can all read the same pre-decrement value and over-claim past zero. Point a Project at your local backend, add an Endpoint for the claim route, seed a fixture with `slots_remaining: 1`, and race it at 50 threads with a `1×201 / 49×409` batch assertion to see the whole detection pipeline work end to end.

### Testing concurrency locally

`docker compose up`'s dev server (`php artisan serve`) silently forces single-worker request handling unless started with `--no-reload`, so requests against it are always processed one at a time regardless of how many threads a Workflow fires — this is exactly what the in-app serialization warning above is watching for. To see real overlapping execution locally, run a second, disposable server with multiple workers and point your Endpoint at it instead:

```bash
docker compose run -d --rm -p 8001:8001 \
  -e PHP_CLI_SERVER_WORKERS=8 \
  app php artisan serve --port=8001 --no-reload
```

---

### Workspace Chrome
- **Toggle light/dark theme** — sun/moon icon in the top bar, or `Alt+Shift+D` / `⌥⇧D`.
- **Keyboard shortcuts reference** — `?` or the keyboard icon in the top bar.
- **Backend/DB health indicator** — colored dot in the top bar (green = healthy, amber = DB warming up, red = backend offline); click to see details or retry.
- **Responsive collapse** — below about 900–1024px (with the Variables panel open) the sidebar automatically collapses into a slide-out drawer (reopen via the slim edge tab, or `Escape`/backdrop-click to dismiss) so the request bar and Send button always stay reachable.
- **Close the active tab** — `Alt+W` / `⌥W`, the last open tab included (the same as its **×**). Browsers keep `Ctrl+W`, `Ctrl+Shift+T` and `Ctrl+Shift+N` for themselves and never pass them to a page, so closing a tab, toggling the theme and creating a project use Alt chords instead. Every shortcut is the same on the web and in the desktop app.
- **Tab overflow menu** — once open tabs no longer fit the tab strip, a chevron button showing the open-tab count appears at its right edge. It opens a filterable list of every open tab (method, name, project) that you can click to jump to, plus **Close others** and **Close all**.
- **Recently opened endpoints** — when you have projects but haven't selected one this session, the center pane lists up to 8 recently-opened endpoints (method badge, name, owning project) instead of a blank hero; click one to jump straight to it.
- **Favorite endpoints** — the same center pane also lists every endpoint you've starred (any project), above the Recent list, since a favorite is a deliberate choice rather than a byproduct of navigation. Unlike Recents, there's no cap on how many you can pin.

### Keyboard Shortcuts

The full reference is always available in-app via `?` or the keyboard icon in the top bar. In any row of tabs or view toggles (Run/Contract/Examples/History, Form/Raw, Pretty/Raw and so on), focus a tab and use `←` `→` to move to the neighbouring one (`Home`/`End` for the first and last), then `Enter` or `Space` to open it.

| Action | Mac | Windows/Linux |
|---|---|---|
| Send request | `⌘↵` | `Ctrl+↵` |
| Save endpoint | `⌘S` | `Ctrl+S` |
| Close active tab | `⌥W` | `Alt+W` |
| Search endpoints | `⌘K` | `Ctrl+K` |
| Search everywhere | `⇧ ⇧` (Shift twice) or `⌘⇧K` | `Shift Shift` or `Ctrl+Shift+K` |
| Focus URL bar | `⌘L` | `Ctrl+L` |
| Toggle theme | `⌥⇧D` | `Alt+Shift+D` |
| Toggle Variables panel (not inside a text field, where it pastes as plain text) | `⌘⇧V` | `Ctrl+Shift+V` |
| Import from cURL | `⌘⇧U` | `Ctrl+Shift+U` |
| Copy as cURL | `⌘⇧C` | `Ctrl+Shift+C` |
| Edit as cURL | `⌘E` | `Ctrl+E` |
| Format request body | `⌘⇧F` | `Ctrl+Shift+F` |
| Cycle active environment | `⌘⇧E` | `Ctrl+Shift+E` |
| Switch to tab 1–9 | `⌘1`–`⌘9` | `Ctrl+1`–`Ctrl+9` |
| New project | `⌥⇧N` | `Alt+Shift+N` |
| Open Workflow panel | `⌘⇧S` | `Ctrl+Shift+S` |
| Run active workflow (the open Workflow tab, else the last one picked in the sidebar or Search everywhere) | `⌘⇧R` | `Ctrl+Shift+R` |
| Keyboard shortcuts | `?` | `?` |

---

## Testing Conventions

- **Backend:** PHPUnit only (no Pest), `RefreshDatabase`, never mock services. Every endpoint needs 4-tier coverage: 2xx happy path, 401 unauthenticated, 404 cross-tenant (hide-existence, not 403), 422 invalid input.
- **Frontend:** Vitest + Testing Library for unit tests, MSW for network mocking (never hit the real API in unit tests), Playwright for E2E. See `docs/rules/testing.md` for the full 5-state frontend coverage model.

### Verification & Git Hooks

`scripts/verify.sh` is the single verification entry point — the same script backs the git hooks, the AI agent's Stop hook, and the `quality-gate` skill; CI runs the same checks:

```bash
scripts/verify.sh            # only what you changed (vs HEAD + untracked): lint, types, related tests
scripts/verify.sh --staged   # what's staged (this is what pre-commit runs)
scripts/verify.sh --full     # everything: Pint, Larastan, PHPUnit, ESLint, tsc -b, full vitest, e2e tsc
```

- Backend checks need the containers up (`docker compose up -d`); Larastan runs at level 5 against `backend/phpstan-baseline.neon` — fix new errors at source rather than regenerating the baseline.
- Frontend checks run `nice`d, and vitest's worker count follows the host: up to cores − 1 when it's idle, fewer when cores are busy, and capped by free memory (about 600 MB per worker, 1.5 GB kept free), so a run shares a machine that's also running other projects. `VERIFY_TEST_WORKERS=<n>` sets the count yourself. Only one run happens at a time; another waits for it.
- `npm install` at the repo root enables the hooks (`git config core.hooksPath .githooks`). `pre-commit` runs `verify.sh --staged` — or reuses the last green `verify.sh` (`--changed`) run when the staged files are exactly the tree it checked (nothing unstaged, no untracked files under `frontend/`, `backend/` or `e2e/`, nothing edited since), and says so; `commit-msg` requires a `Verification:` / `Decisions:` / `Docs:` report on commits co-authored by Claude (human commits are not checked).
- AI agents work under the autonomous operating mode in `CLAUDE.md` §1a — see `.claude/hooks/` for the Stop-hook verification and the guard that blocks hook bypasses and destructive commands.

---

## Further Reading

- [`docs/handbook/`](docs/handbook/README.md) — the full user's manual: a plain-language walkthrough plus a technical deep-dive for each module (Project Settings, Endpoints, Workflows so far).
- [`docs/product-vision.md`](docs/product-vision.md) — product rationale and long-term direction.
- [`docs/rules/`](docs/rules) — canonical engineering rules (architecture, backend, frontend, testing, naming, UI).
- [`docs/decisions/`](docs/decisions) — architecture decision records (ADRs).
- [`docs/phase-8.md`](docs/phase-8.md) — current phase's definition of done.
