# Phase 5.5 — Pre-Launch Hardening

## Milestone Goal

Make Postboy ready for real use by a small team. Every item here must be done before the app goes live. This is not a feature phase — it is a correctness, UX completeness, and deployment phase. When Phase 5.5 closes, the web app is deployable to Vercel + Laravel Cloud, the desktop app builds automatically from `main` and is downloadable from GitHub Releases, and the team can be onboarded without touching the server.

---

## 🛑 Critical Phase Gate Rule

Phase 5 must be fully completed (including the two manual Electron checks) before Phase 5.5 ships to production.

---

## 🎯 Phase 5.5 Deliverables

---

### 1. Persistent Login (Verify & Harden)

The token is already persisted to `localStorage` via Zustand `persist` and has a 365-day TTL. The `ProtectedRoute` reads the token synchronously before render. This means persistent login works today — but it needs to be verified end-to-end and the one known rough edge hardened.

**Known rough edge — rehydration flash:**
On first paint there is a brief window where `useProjectList` and other queries fire before Zustand has rehydrated from `localStorage`, producing spurious 401s in the console. This is cosmetic but noisy. Fix: hold the query `enabled` flag on any query that uses the token until `useAuthStore.persist.hasHydrated()` returns `true`.

- `[ ]` **Verify persistent login** — close the tab, reopen, confirm you land on `/workspace` without a login prompt. Do the same with the desktop Electron app.
- `[ ]` **Silence spurious 401s on startup** — gate all queries that require auth on `useAuthStore.persist.hasHydrated()`. Add a `useHasHydrated()` hook. Queries remain disabled until the store is ready. No splash screen or loading state needed — the first render will simply show the workspace once hydration resolves (it is < 1ms for localStorage).

---

### 2. Token-Based Login

A developer convenience flow — team members can authenticate by pasting their Sanctum token directly, bypassing the email/password form. Useful when sharing tokens via 1Password or when scripting access. No new backend endpoint needed.

**Login page change:**
The login page gets a second tab below the form: `Email / Password` (default) and `Token`. Switching to the Token tab shows a single `<Textarea>` labelled "Access Token" and a "Sign in" button. On submit:
1. Frontend calls `GET /api/auth/me` with the pasted token as `Authorization: Bearer <token>`.
2. If 200: store `{ token, user }` in `useAuthStore` and redirect to `/workspace`.
3. If 401: show inline error "Token is invalid or expired."

No backend changes required. The existing `/api/auth/me` endpoint already validates any Bearer token.

- `[ ]` **Token login tab** — Two-tab switcher on the login page (`Email / Password` | `Token`). Token tab: single `<Textarea>` for the token + Sign in button. Follows the same shadcn card layout as the existing form.
- `[ ]` **Token validation flow** — `POST`-free: calls `GET /api/auth/me` with the candidate token, stores on success, shows error on 401.
- `[ ]` **Token tab on register page** — The register page is only reachable via the URL now (invite-only: see §4). Hide the "Register" link from the login page entirely; it will only appear in the admin user-creation flow (§4).

---

### 3. Profile Page

Every logged-in user can access their profile at `/profile`. It opens as a top-level route (not a workspace tab). Accessible from the TopBar — replace the plain email `<span>` with a button that links to `/profile`, or add a small `UserCircle` icon button next to it.

**Profile page sections:**

| Section | Content |
|:--------|:--------|
| **Account** | Name (editable input + Save), Email (read-only), Member since date |
| **Change Password** | Current password, New password, Confirm — standard form with 422 handling |
| **My Projects** | List of all projects the user is a member of: project name, their role badge (`Owner` / `Backend` / `Frontend` / `QA`), description of what that role can do (one line). Clicking a project name navigates to `/workspace` and opens that project. |
| **Access Token** | Shows the user's current token (masked as `sk-···xxxx` showing last 4 chars). A `Copy` icon copies the full token. A `Regenerate` button (with `AlertDialog` confirmation) invalidates the old token and issues a new one — stores the new token in `useAuthStore` and refreshes the page state. |

**Backend changes required:**

- `[x]` **`PUT /api/auth/profile`** — Updates `name`. Request: `{ name: string }`. Returns updated `UserResource`. Validation: name required, max 255.
- `[x]` **`PUT /api/auth/password`** — Updates password. Request: `{ current_password, password, password_confirmation }`. Validates `current_password` against the stored hash (use `Hash::check`). Returns 204 on success, 422 if current password is wrong.
- `[x]` **`POST /api/auth/token/regenerate`** — Deletes the current token, creates a new one with the same device name and expiry. Returns `{ token: string }`. Frontend stores the new token via `useAuthStore.setAuth()`.

**Frontend changes:**

- `[ ]` **`/profile` route** — New top-level route. `ProfilePage` component with the four sections above.
- `[ ]` **TopBar link** — Email span becomes a `<Link to="/profile">` or add a `UserCircle` icon button.
- `[ ]` **`useUpdateProfile`, `useChangePassword`, `useRegenerateToken` mutations** — Standard TanStack Query mutations. `useRegenerateToken` calls `setAuth()` on success with the new token.

---

### 4. Invite-Only Registration & User Management

Registration is closed to the public. The owner (you) creates user accounts server-side. A minimal admin panel is available at `/admin/users` — accessible only to users with `is_admin = true` on their `users` record.

**Backend changes required:**

- `[x]` **`users.is_admin` migration** — Add `is_admin boolean NOT NULL DEFAULT false` to `users` table. Seed the first user (you) as `is_admin = true` in the production seeder or via a one-time artisan command.
- `[x]` **Disable public registration** — Add `REGISTRATION_ENABLED` env flag (default `false`). `AuthController::register` returns `403 { message: "Registration is closed." }` when the flag is false. The frontend login page hides the "Register" link when env is not set (read from `VITE_REGISTRATION_ENABLED`).
- `[x]` **`GET /api/admin/users`** — List all users. Admin only (middleware: `EnsureAdmin`). Returns `{ data: [{ id, name, email, is_admin, created_at }] }`.
- `[x]` **`POST /api/admin/users`** — Create a new user. Admin only. Request: `{ name, email, password, password_confirmation }`. Returns `UserResource` + 201. This is effectively the same as `register` but protected by the admin gate.
- `[x]` **`DELETE /api/admin/users/{user}`** — Soft-delete or hard-delete a user. Admin only. Cannot delete self. Returns 204.

**Frontend changes:**

- `[ ]` **`/admin/users` route** — `AdminUsersPage`: visible only to admin users (checked from `user.is_admin` in `useAuthStore`). Non-admin access redirects to `/workspace`.
- `[ ]` **User creation form** — `name`, `email`, `password`, `password_confirmation` fields. On success: user appears in the list.
- `[ ]` **User list** — Table rows: name, email, created date, delete button (`AlertDialog` confirmation).
- `[ ]` **TopBar admin link** — For admin users only: add a `Settings` or `ShieldCheck` icon button in the TopBar Zone 2 that links to `/admin/users`. Non-admins never see it.
- `[x]` **`UserResource` expansion** — Add `is_admin: boolean` to `UserResource` so the frontend can gate admin UI without a separate API call.

---

### 5. Error Boundary

A React error boundary wraps the workspace so that a crash in one panel (e.g. a malformed response body, a null-deref in a component) doesn't blank the entire app.

- `[ ]` **`WorkspaceErrorBoundary`** — Class component wrapping the main workspace content area (inside `ProtectedRoute`, outside the TopBar and sidebar so those remain functional). `componentDidCatch` logs the error. The fallback renders: an icon, "Something went wrong in this panel.", and a "Reload workspace" button that calls `window.location.reload()`.
- `[ ]` **Per-tab error boundary** — A second, lighter error boundary wraps each open tab's content (`EndpointView` / `ProjectSettingsView`) so a crash in one tab doesn't kill the others. Fallback: "This tab encountered an error. Close it and reopen the endpoint."

---

### 6. UI Polish — Daily Driver Improvements

Six targeted improvements. Each is independently verifiable. No new components — all changes are surgical.

- `[ ]` **Cmd/Ctrl+Enter to send** — Global `keydown` listener on the active tab's request panel: `(e.metaKey || e.ctrlKey) && e.key === 'Enter'` triggers Send if a request is not already in-flight. Add a `⌘↵` / `Ctrl↵` hint badge (12px, muted) inside the Send button as a subtitle or `title` attribute tooltip.
- `[ ]` **Copy response body button** — A `Copy` icon button (`lucide-react: Copy`) in the response panel header row, right-aligned. Calls `navigator.clipboard.writeText(body)`. Shows a `Check` icon for 1.5s after copy (transient success state via `useState`). Disabled when no response yet.
- `[ ]` **Response size in meta bar** — Next to the `{durationMs} ms` span, add `· {sizeKB} KB` (computed from `body.length` bytes, formatted to 1 decimal place, shown as bytes if < 1 KB). No backend change — body is already in the result object.
- `[ ]` **Active tab method color accent** — Active tab gets a `2px` solid bottom border using the method color (GET → `border-blue-500`, POST → `border-green-500`, PUT → `border-amber-500`, PATCH → `border-orange-400`, DELETE → `border-red-500`). Inactive tabs have no bottom border. Project tabs use a neutral `border-muted-foreground/40`.
- `[ ]` **Keyboard shortcut hint near Send** — `title="Send request (⌘↵ / Ctrl+↵)"` on the Send button. Also add a `Keyboard` icon ghost button in the workspace TopBar (Zone 2, rightmost) that opens a small `Dialog` listing all shortcuts: Send, Copy Response, New Endpoint, etc. Keep the list short — only shortcuts that actually exist.
- `[ ]` **Project color avatar in sidebar** — Each project row gets a 16×16 square with a deterministic background color (hash of project name → one of 8 preset Tailwind colors: blue, green, purple, amber, red, teal, pink, indigo). White/light text initial (first letter of project name) inside. Replaces or sits beside the current folder icon on the project row.

---

### 7. Deployment Preparation

---

#### 7a. Backend — Laravel Cloud

Laravel Cloud expects a standard Laravel app. Minimal changes needed.

- `[ ]` **`.env.example` hardened** — Every env var the production app needs must appear in `.env.example` with a placeholder and a comment. At minimum: `APP_ENV`, `APP_KEY`, `APP_URL`, `DB_*`, `CORS_ALLOWED_ORIGINS`, `SANCTUM_TOKEN_EXPIRATION`, `REGISTRATION_ENABLED`.
- `[x]` **Health check endpoint** — `GET /api/health` returns `{ status: "ok", timestamp: <ISO> }` with 200. No auth required. Used by Laravel Cloud's load balancer probe. Route registered outside the `auth:sanctum` middleware group.
- `[ ]` **Production CORS lockdown** — `CORS_ALLOWED_ORIGINS` in production `.env` (set in Laravel Cloud dashboard) must list only the Vercel production URL (e.g. `https://postboy.vercel.app`). The current default `localhost:5174` must not appear in production. The config already reads from this env var — no code change needed; it's a deployment checklist item.
- `[ ]` **`APP_ENV=production` guards** — Ensure `APP_DEBUG=false` in production (Laravel Cloud sets this automatically, but add a note to `.env.example`). `config/cors.php` already env-driven. Nothing else to lock down.

---

#### 7b. Frontend — Vercel

Vercel serves the Vite SPA. Two things are needed: SPA routing and env var wiring.

- `[ ]` **`vercel.json`** — Add at repo root (or `frontend/`):
  ```json
  {
    "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
  }
  ```
  This ensures that direct navigation to `/workspace`, `/login`, `/profile` etc. returns the SPA shell rather than a 404.
- `[ ]` **`VITE_API_BASE_URL` env var** — The frontend's `api.ts` currently hardcodes `/api` (proxied by Vite dev server). For production, Vercel cannot proxy to the Laravel backend. Change `api.ts` to use `import.meta.env.VITE_API_BASE_URL ?? '/api'` as the base URL. In the Vercel dashboard, set `VITE_API_BASE_URL=https://your-backend.laravel.cloud/api`.
- `[ ]` **`VITE_REGISTRATION_ENABLED` env var** — Controls whether the Register link appears on the login page. Set to `false` in Vercel dashboard for production.
- `[ ]` **Vite build output check** — Confirm `npm run build` in `frontend/` produces a clean `dist/` with no TypeScript or lint errors. This is already verified (Phase 5 checks pass), but add it to the deployment checklist.

---

#### 7c. Desktop — GitHub Actions → GitHub Releases

A GitHub Actions workflow fires on every push to `main`. It builds the Electron app for macOS and Windows in parallel and uploads the artifacts as a GitHub Release (draft, tagged with the commit SHA or a version from `package.json`).

- `[ ]` **`.github/workflows/desktop-release.yml`** — Workflow triggered on `push` to `main`. Two jobs running in parallel:
  - `build-mac` — runs on `macos-latest`. Steps: checkout, `node setup`, `npm ci` in `frontend/`, `npm run build`, `npm ci` in `electron/`, `npm run dist:mac`. Uploads `electron/dist/*.dmg` and `electron/dist/*.zip` as release artifacts.
  - `build-win` — runs on `windows-latest`. Same steps but `npm run dist:win`. Uploads `electron/dist/*.exe` (NSIS) and `electron/dist/*-portable.exe`.
- `[ ]` **`package.json` version field** — `electron/package.json` version is used by electron-builder as the installer version. Ensure it matches or auto-derives from the root version. Workflow tags the release with `v{version}`.
- `[ ]` **GitHub Release creation** — Workflow uses `softprops/action-gh-release` (or `gh release create`) to create a draft release named `Postboy vX.Y.Z` with both platform artifacts attached. Draft releases let you review before publishing.
- `[ ]` **Code signing consideration (documented, not implemented)** — Add a `SIGNING.md` or a comment in the workflow noting that macOS DMGs require an Apple Developer certificate for Gatekeeper and Windows EXEs require an Authenticode cert for SmartScreen. For internal team use these warnings are acceptable; document them explicitly so future-you knows what to do when upgrading.
- `[ ]` **`electron-builder` `publish` config** — Add `"publish": { "provider": "github" }` to `electron/package.json` build config so `electron-builder` knows where to upload if using its built-in publish. Alternatively the workflow handles upload manually — document the chosen approach.

---

## 🚧 Scope Boundaries

**In Scope:**
- Auth persistence verification and startup 401 silencing
- Token login tab on the login page
- Profile page (`/profile`) with account, password, projects, token sections
- Invite-only registration with admin user management (`/admin/users`)
- React error boundaries (workspace-level + per-tab)
- Six targeted UI improvements (keyboard shortcut, copy, size, tab accent, hints, project avatar)
- Deployment scaffolding: `vercel.json`, `VITE_API_BASE_URL`, `.env.example`, health check, GitHub Actions workflow

**Out of Scope (Phase 6+):**
- QA & Concurrency Tooling (scenario suites, assertion engine)
- OAuth2 / SSO login
- Two-factor authentication
- Audit logs / admin activity feed
- Email notifications
- Full RBAC beyond the existing four roles

---

## 🎯 Phase 5.5 Definition of Done

**Auth & Access**
- `[ ]` Closing and reopening the browser lands on `/workspace` without a login prompt (token rehydrates from localStorage)
- `[ ]` Closing and reopening the Electron app does the same
- `[ ]` Startup 401s no longer appear in the browser console
- `[ ]` Token login tab works: paste token → lands on workspace; bad token → inline error
- `[x]` Public register endpoint returns 403 when `REGISTRATION_ENABLED=false`
- `[ ]` Register link hidden from login page in production

**Profile & User Management**
- `[ ]` `/profile` route renders: account section (edit name), change password, project list with roles, token section
- `[ ]` Name update saves and reflects in TopBar
- `[ ]` Password change: correct current password → 204; wrong current password → 422 inline error
- `[ ]` Token regenerate: new token stored, old token invalidated
- `[ ]` Project list on profile shows all enrolled projects with correct role badges
- `[ ]` `/admin/users` accessible to admin users, redirects non-admins
- `[ ]` Admin can create a new user — user can log in with the created credentials
- `[ ]` Admin can delete a user (with confirmation)
- `[ ]` Register link replaced by admin flow; login page shows no register link

**Stability**
- `[ ]` Workspace error boundary: crashing a panel shows fallback with "Reload workspace" button, TopBar/sidebar remain
- `[ ]` Per-tab error boundary: crashing one tab shows inline fallback, other tabs unaffected

**UI Polish**
- `[ ]` Cmd/Ctrl+Enter sends the active request (verified by pressing the shortcut while URL bar is focused)
- `[ ]` Copy button appears in response header; clicking it copies the body; Check icon confirms for 1.5s
- `[ ]` Response size appears next to `ms` in the response meta bar
- `[ ]` Active tab has a method-colored bottom border; inactive tabs do not
- `[ ]` Send button has a shortcut hint (tooltip or inline badge)
- `[ ]` Project avatar (colored initial square) visible on all project rows in sidebar

**Deployment**
- `[ ]` `vercel.json` present; direct navigation to `/profile`, `/workspace` returns the SPA (200, not 404)
- `[ ]` `VITE_API_BASE_URL` wires the frontend to the production backend
- `[x]` `GET /api/health` returns 200 `{ status: "ok" }` (unauthenticated)
- `[ ]` `.env.example` documents every production env var with a comment
- `[ ]` GitHub Actions workflow present at `.github/workflows/desktop-release.yml`; a push to `main` triggers it
- `[ ]` Workflow produces macOS DMG + Windows NSIS installer artifacts on the GitHub Releases page
- `[ ]` `CORS_ALLOWED_ORIGINS` in production is set to the Vercel production URL only
- `[ ]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit`
- `[ ]` Backend test suite: no regressions; new endpoints (`/api/health`, `/api/auth/profile`, `/api/auth/password`, `/api/auth/token/regenerate`, `/api/admin/users`) covered at 4-tier coverage
