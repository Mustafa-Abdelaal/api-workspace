# Phase 4 — UX/UI Hardening & Developer Experience

## Milestone Goal

Transform the functional workspace into an identity-clear, ergonomically polished tool that immediately communicates **"Contract-First API Workspace"** — not a generic API client. Every screen should surface the contract layer (DTOs, Resources, Inheritance, Drift) as first-class citizens, not afterthoughts buried in secondary tabs.

---

## 🛑 Critical Phase Gate Rule

Phase 3 must be fully completed before Phase 4 development begins.

---

## Design Principles (established this phase)

- **Run = Discovery.** The Run view permanently shows the endpoint's full contract (DTO, Resource, Auth, Health) via the EndpointSummaryCard. No navigation required to understand what an endpoint expects and returns.
- **Contract = Editing.** The Contract tab is for modifying schemas — not for discovering them.
- **Explicitness over hiding.** Drift violations, required fields, auth status — all visible at a glance without drilling into sub-panels.
- **Icons, not symbols.** All action buttons use `lucide-react` icons. No UTF-8 character hacks (`✎`, `✕`, `▾`).

---

## 🎯 Phase 4 Deliverables

### ✅ Contract Identity Layer (Completed)

- [x] **Icon system** — All UTF-8 symbols replaced with `lucide-react` icons throughout sidebar, fields, folders, resources, variables, and response panels
- [x] **TopBar tagline** — "Contract-First" subtitle visible alongside "API WORKSPACE" branding
- [x] **View mode tabs with icons** — `Run (▶) | Contract (</>) | Examples (📖) | History (🕐)` — "Schema" renamed to "Contract"
- [x] **EndpointSummaryCard** — Persistent strip in Run view showing all three contract pillars:
  - Request Schema (DTO name + field count, or "None defined" → link to Contract tab)
  - Response Resource (resource name + inheritance chain + field count, or "None linked")
  - Authentication (Bearer Token / None / Public)
  - Contract Health status (✓ Valid / ⚠ N Drift Violations / — Not yet run)
- [x] **Response Validation sub-tab** — Body | Headers (N) | Validation — DriftReport moved from inline-in-Body to dedicated Validation tab; Validation tab only appears when a resource is linked
- [x] **Tab bar execution status dot** — 6px colored dot per open tab (green 2xx / yellow 4xx / red 5xx / pulsing loading)
- [x] **Empty state feature cards** — "Contract-First API Workspace" with three feature cards (Request Schemas / Drift Detection / Examples) when no project selected
- [x] **History tab** — Standalone request journal extracted from Run view into its own tab
- [x] **Contract inheritance tree** — `ResourceContractTree` in Contract view shows full ancestor chain with own fields per resource level, making inheritance visually explicit

### UI Polish & Theme

- [x] **Dark/light mode toggle** — User-accessible theme switcher in TopBar. Must use Tailwind's `dark:` variant system with a class applied to `<html>`. Persist preference to localStorage. Both themes must meet the density and contrast requirements from `docs/rules/postman-ui.md`.

- [x] **Sidebar focus follows tab** — When an endpoint tab is activated (by clicking a tab or opening an endpoint), its parent folder(s) in the sidebar auto-expand to reveal it. If the endpoint is inside a subfolder, both the root folder and subfolder expand. The active endpoint row scrolls into view. Collapsing remains user-controlled.

### Body Input Modes

- [x] **Form-based body input** — Toggle between **Form** mode (key-value rows) and **Raw** (JSON editor) in the Body tab of the request panel.
  - Form mode renders one row per DTO field (if a DTO exists) with type-appropriate inputs
  - Additional rows can be added manually beyond the DTO definition
  - On toggle to Raw, form state serializes to JSON; on toggle to Form, JSON deserializes to rows
  - Works correctly with `PUT` requests — does **not** use `_method` override or body spoofing; sends the body as-is with the correct HTTP verb
  - If no DTO is defined, Form mode shows an empty add-row interface identical to Postman's params table

### Examples

- [x] **Fix example playback** — Loading an example into the request draft must correctly populate: URL, method, headers, and body (both Form and Raw modes). Currently broken. Root cause: investigate whether `initDraft` overwrites the loaded example state or whether the `onExampleLoaded` callback fires before state settles.
- [x] **Example response preview** — When viewing the Examples list, clicking an example shows its saved response body and status inline (without sending a request) — a read-only response preview panel inside ExampleManager.

### DTO Validation on Body

- [x] **Required field indicators in Form mode** — When a DTO exists for the endpoint, form rows that map to required DTO fields display a `req` badge. Non-required fields display nothing. This is informational only.
- [x] **Missing required field warning in Raw mode** — When the body JSON editor contains a payload that is missing one or more DTO-required fields, show a soft warning banner above the body: "⚠ N required fields missing: `field_a`, `field_b`". Non-blocking — QA testers frequently test what happens when required fields are absent. The warning must never prevent sending.
- [x] **DTO field type hints** — In Form mode, the type of each field (string / integer / boolean / enum) is shown as a label next to the input to guide value entry.

---

### Postman Collection Import

Teams migrating from Postman must be able to bring their existing collections in without manual re-entry. The import surface accepts a **Postman Collection v2.1** `.json` file (standard Postman export) and optionally a **Postman Environment** `.json` file. Both are parsed entirely client-side; the importer drives existing CRUD API endpoints to create resources — no new backend endpoints required.

#### What Gets Imported

| Postman entity                        | Mapped to                                                                                                       |
|:--------------------------------------|:----------------------------------------------------------------------------------------------------------------|
| Collection                            | New Project (name taken from collection info)                                                                   |
| Folder (top-level)                    | Endpoint folder                                                                                                 |
| Folder (nested)                       | Sub-folder (nested under parent folder)                                                                         |
| Request                               | Endpoint (method, name, URL path)                                                                               |
| Request headers                       | Endpoint-level default headers (stored in draft)                                                                |
| Request body — raw JSON               | DTO with fields inferred from root-level keys; all fields typed `string` by default (user refines after import) |
| Request body — form-data / urlencoded | DTO with one field per key; type `string`                                                                       |
| Request auth — Bearer                 | Endpoint auth set to `bearer`                                                                                   |
| Saved response (Postman example)      | Example linked to the endpoint — stores status code, response body, response headers                            |
| Collection variables                  | Environment variables (created in a new Environment named after the collection)                                 |
| Postman Environment file              | Environment variables merged into a new named Environment                                                       |

#### What Is Not Imported

- Pre-request scripts and test scripts (Postman-specific JS — no equivalent)
- Dynamic variables (`{{$randomEmail}}` etc.) — preserved as literal strings in the URL/body so the user can replace them
- Collection-level auth when overridden per-request (request-level auth takes precedence, matching Postman's own behavior)
- Folders with zero requests (empty folders are silently skipped)

#### Import UI

- **Entry point:** `Upload` icon button in the TopBar, right of the environment selector. Tooltip: "Import Collection". Always visible — not scoped to an open project.
- **File picker dialog:** `<input type="file" accept=".json" multiple />` — user may select one or two files (collection + optional environment in any order). The importer detects which is which by the presence of `info.schema` (collection) vs. `values` array (environment).
- **Preview modal (ImportPreviewDialog):**
  - Title: "Import Postman Collection"
  - Shows: collection name, folder count, endpoint count, example count, variable count (parsed before any API calls are made)
  - Destination selector: "Create new project" (default, pre-filled with collection name) or "Add to existing project" (dropdown of user's current projects)
  - Conflict policy note: "Import always creates new resources. Existing endpoints are never overwritten."
  - CTA buttons: "Import" (primary) / "Cancel"
- **Progress state:** After clicking Import, the modal body becomes a progress log — one line per major step ("Creating project…", "Importing 12 endpoints…", "Importing 5 examples…", "Importing 8 variables…"). The Import button is replaced with a spinner. No cancellation mid-flight.
- **Completion:** Modal closes and a success toast appears: "Imported: 1 project · 12 endpoints · 5 examples · 8 variables". The new project is auto-selected in the sidebar.
- **Error handling:** If any step fails (network error, validation rejection), the modal shows a red error banner with the failing step and a "Retry" button. Resources already created are left in place (not rolled back) — the user can delete or fix them manually.

#### Import Orchestration (client-side)

The importer is a pure TypeScript module (`src/lib/importPostman.ts`) with no React dependencies. It:

1. Parses and validates the JSON structure (checks `info.schema` contains `v2.1`)
2. Extracts the entity tree into an intermediate representation (`ImportPlan`) before any API calls
3. Drives API calls sequentially in dependency order:
   - `POST /api/projects` → get `projectId`
   - `POST /api/projects/{id}/folders` for each folder (parent folders before children)
   - `POST /api/projects/{id}/endpoints` for each request (resolves `folder_id` from step above)
   - `POST /api/endpoints/{id}/dtos` + field creation for each endpoint with a body
   - `POST /api/endpoints/{id}/examples` for each saved response
   - `POST /api/environments` + variable creation for collection/environment variables
4. Emits progress events via a callback (`onStep(label: string, done: number, total: number)`) — the React component subscribes to update the modal log
5. Returns an `ImportResult` summary (counts of each entity created, any skipped items with reasons)

URL template variables (`{{baseUrl}}`, `{{version}}`) are preserved literally in the endpoint URL — they remain as `{{variable}}` syntax, which the workspace already renders as environment variable references.

- [x] **Postman Collection v2.1 import** — File picker + preview modal + client-side orchestration (listed above)
- [x] **Postman Environment import** — Optional second file; variables created in a new named Environment
- [x] **Auto-select imported project** — Sidebar immediately shows and selects the new project after import completes

---

## 🆕 Phase 4 Expansion — Usability & Power Features

These deliverables extend Phase 4 scope based on UX review. They require backend schema changes (noted per item) and are tracked separately from the original deliverables above.

---

### Variable Intelligence

- [x] **Variable autocomplete in URL/header/value fields** — When the user types `{{` anywhere in the URL bar or a header key/value field, a floating `Command`-style dropdown appears listing all variables from all scopes (Global → Project → Environment), each labelled with its scope. Selecting a variable inserts the full `{{varName}}` token and closes the dropdown. Keyboard-navigable (arrow keys, Enter to select, Escape to dismiss).

- [x] **Variable chip rendering in URL bar** — When the URL bar is not focused, any `{{varName}}` tokens are rendered as yellow-tinted inline chips instead of raw text. Focusing the bar switches back to plain editable text. Hovering a chip shows a tooltip with the resolved current value (empty state: "not set"). Clicking inside the chip (while tooltip is visible) opens a small inline input for a **session override** — editing sets the session value without persisting it.

- [x] **Session variable overrides (ephemeral)** — A new Zustand layer `sessionOverrides: Record<string, string>` holds values set via chip hover-edit. This layer has highest resolution priority in the variable resolver (session > env > project > global). Cleared on page reload — never persisted. The variable tooltip shows "session: X" when an override is active, with a "× clear" link to reset to the persisted value.

- [x] **Add variable button inline positioning** — Move the `+ Add Variable` / `+ Add Environment` buttons out of the fixed bottom anchor and into the scrollable variable list, directly after the last row. The button should never be separated from its list by empty space.

- [x] **Auto-grow textarea for variable values** — Replace the single-line `Input` for variable values with a `Textarea` (same width, `rows={1}`, `resize: none`, auto-expands on content via `scrollHeight` measurement). Prevents truncation of long tokens/values.

- [x] **Variables panel resize** — The right-side variables panel gets a drag handle on its left border. Drag left/right to resize; min width 200px, max 50vw. Double-click the drag handle to reset to the default 256px. Panel width is stored in `localStorage` key `variablesPanelWidth`.

---

### Environment UX

- [x] **Environment accordion** — Each environment row becomes a full-width accordion item. Entire row is clickable to toggle its variable list open/closed. A `ChevronRight` / `ChevronDown` icon on the right edge indicates expand state. The activation dot (colored circle) on the left is a separate click target — clicking it activates/deactivates the environment without toggling the accordion. The inline name field is directly editable (click the name text to begin editing, blur or Enter to save, Escape to cancel) and does not stop accordion-click propagation.

- [x] **Environment delete confirmation** — Deleting an environment requires an `AlertDialog` confirmation: "Delete environment '{name}'? This will also delete all its variables. This action cannot be undone." The X button on the environment row triggers the dialog, not the delete immediately.

---

### Auth System Refactoring

**Backend changes required:**

- [x] **Migration: endpoint auth** — Drop `auth_required: boolean` from `endpoints` table. Add `auth_type varchar(20) NOT NULL DEFAULT 'inherit'` and `auth_config json NULL`. Valid `auth_type` values: `inherit` · `none` · `bearer` · `basic` · `api_key`. Migration populates existing rows: `auth_required = true` → `auth_type = 'inherit'`; `auth_required = false` → `auth_type = 'none'`.

- [x] **Migration: project default auth** — Add `default_auth_type varchar(20) NOT NULL DEFAULT 'none'` and `default_auth_config json NULL` to `projects` table. Existing projects default to `none` (no auth).

**Frontend changes:**

- [x] **Endpoint auth form** — Replace the `Auth required` checkbox in `EndpointFormModal` with a dropdown: `Inherit from project` / `No Auth` / `Bearer Token` / `Basic Auth` / `API Key`. When Bearer/Basic/API Key is selected, a secondary field appears for the variable name that holds the credential (e.g., "Variable holding token", default: `token`). When `Inherit from project` is selected, a dimmed note shows the project's current default auth type.

- [x] **EndpointSummaryCard auth display** — Replace "None / Public" with the resolved auth type label: "Bearer Token" / "Basic Auth" / "API Key" / "No Auth". When `inherit`, resolve and show the project default. Icon: `Lock` (lucide-react) for any auth type, `LockOpen` for `none`.

- [x] **Project auth settings** — The project settings tab (see Project Settings Tab below) includes a "Default Auth" section with the same type dropdown + credential variable name field. Newly created endpoints default to `inherit` and will use whatever the project default is.

- [x] **Auth injector wiring** — `authInjector.ts` already defines `AuthType` and `buildAuthHeaders()`. Wire `requestDispatcher.ts` to read `endpoint.auth_type` and `endpoint.auth_config` (resolved through project default when `inherit`) instead of the old `auth_required` flag. Variable resolution for credentials uses the existing variable resolver (session > env > project > global).

---

### Project Settings Tab

Projects get a first-class workspace tab — the same tab bar that holds endpoint tabs. The project tab is the single place for all project-level configuration. The current inline "Rename" workflow in the sidebar is replaced by a `Settings` icon that opens this tab; double-clicking the project name still invokes the inline rename input for quick edits.

**Backend changes required:**

- [x] **Migration: project base URL** — Add `base_url varchar(500) NULL` to `projects` table.

- [x] **Migration: project default auth** — `default_auth_type` and `default_auth_config` columns (see Auth System section above; listed here for co-location with other project migrations).

- [x] **New entity: project default headers** — New `project_default_headers` table: `id (ULID PK)`, `project_id (FK → projects.id, cascade delete)`, `key varchar(500)`, `value varchar(2000)`, `order int`. Full CRUD: `GET/POST /api/projects/{id}/default-headers`, `PUT/DELETE /api/projects/{id}/default-headers/{headerId}`. New projects are seeded with two rows on creation: `Content-Type: application/json` and `Accept: application/json`.

- [x] **ProjectResource: add `my_role`** — `ProjectResource` gains a `my_role` field that returns the authenticated user's role in this project (`owner` | `backend` | `frontend` | `qa`). The resource eager-loads `members` (scoped to the current user's ID). The `ProjectService::list()` and `ProjectService::findForUser()` methods pass the authenticated user into the resource via `additional(['user' => $user])` or equivalent so the resource can resolve the role without a separate query.

**Frontend changes:**

- [x] **Tab system extension** — `WorkspaceTab` gains a `type: 'endpoint' | 'project'` discriminator. The `id` field holds the endpoint ID or project ID respectively. `WorkspacePage` renders `EndpointView` when `type === 'endpoint'` and `ProjectSettingsView` when `type === 'project'`. The `status` dot is not shown on project tabs. All existing tab actions (open, close, activate, close-others) remain unchanged.

- [x] **Sidebar settings icon** — Replace the `Pencil` (rename) hover icon on the project row with a `Settings` icon (`lucide-react: Settings`). Clicking `Settings` calls `openTab({ type: 'project', id: project.id, label: project.name })`. Double-clicking the project name text still invokes inline rename via `ProjectNavItemRenameInput`. The `Trash2` (delete) icon is unchanged.

- [x] **`ProjectSettingsView` component** — Full-height content area rendered when a project tab is active. Contains a secondary sub-tab strip mirroring the endpoint tab model:

  | Sub-tab      | Content                                                                                                                                                    | Editable by                         |
  |:-------------|:-----------------------------------------------------------------------------------------------------------------------------------------------------------|:------------------------------------|
  | **Overview** | Name (text input), Description (textarea), Base URL (text input, placeholder `https://api.example.com`)                                                    | `owner` only                        |
  | **Auth**     | Default Auth Type dropdown (`none` / `bearer` / `basic` / `api_key`) + credential variable name field                                                      | `owner`, `backend`                  |
  | **Headers**  | Default headers key-value table loaded from `/api/projects/{id}/default-headers`; `+ Add Header` row at bottom; same UX pattern as the request Headers tab | `owner`, `backend`                  |
  | **Members**  | Team roster + invite controls (see Project Membership Management below)                                                                                    | view: all roles; edit: `owner` only |

  Role gating: the `my_role` field from `ProjectResource` determines what is rendered as an editable input vs. a read-only text label. No field is hidden — non-editable fields show the current value in muted text. Save buttons are hidden for read-only sub-tabs.

- [x] **Base URL in URL bar** — When a project `base_url` is set, the URL bar displays it as a muted non-editable prefix before the endpoint path input: `[https://api.example.com] [/v1/balance →]`. The prefix is resolved at display time: environment variable `baseUrl` overrides `project.base_url` (same resolution priority as all other variables). The full concatenated URL is what gets sent on request. If the path already starts with `http://` or `https://`, no prefix is applied.

- [x] **New endpoint draft seeding** — When a new endpoint is created, its request draft is pre-populated with the project's default headers. Existing endpoints are not affected.

---

### Project Membership Management

The backend infrastructure for membership already exists (`project_members` table, `ProjectMemberController`, `ProjectMemberService`, `ProjectRole` enum, routes via `Route::apiResource('projects.members', ...)`). This deliverable wires the frontend and adds the missing user-search endpoint.

**Backend changes required:**

- [x] **User search endpoint** — `GET /api/users?q=<query>` returns matching registered users (search by name or email, case-insensitive, `LIKE %q%`). Requires authentication. Returns up to 20 results. Response: `{ data: [{ id, name, email }] }`. No new controller needed if added as a method on a `UserController`; route: `Route::get('users', [UserController::class, 'search'])`. This endpoint does not filter by project — the frontend passes the current members list to exclude already-added users from the UI, not the API.

- [x] **`ProjectResource` membership fields** — In addition to `my_role` above, the `index` response includes `member_count` (integer) for display in the sidebar tooltip or project overview. The `show` / `index` resource does **not** embed the full members array — that is fetched separately via `GET /api/projects/{id}/members` to keep the list response lean.

**Frontend changes:**

- [x] **Members sub-tab in `ProjectSettingsView`** — Renders the full team roster and invite UI within the Members sub-tab:

  - **Roster**: one row per member. Each row shows: avatar placeholder (first letter of name, colored by role), name, email, role badge (`Owner` / `Backend` / `Frontend` / `QA`, color-coded). For `owner` viewing the tab: each non-owner row has a role `Select` dropdown and a `Trash2` remove button. The owner row has no controls (owner role cannot be transferred or removed). For non-owner viewers: all rows are read-only with role badges only.
  - **Invite row** (owner-only): Below the roster, a row with a searchable member combobox and a role `Select` (default: `backend`) + `Add` button. The combobox queries `GET /api/users?q=<query>` (debounced 300ms), filters out already-listed members client-side, and displays results as `Name (email)` options. Selecting a user + clicking `Add` fires `POST /api/projects/{id}/members` with `{ user_id, role }`. On success: TanStack Query invalidates `['project-members', projectId]`; the new member appears in the roster.
  - **Role change**: Selecting a different role from the role `Select` in a member row fires `PUT /api/members/{memberId}` with `{ role }`. Optimistic update not required — invalidate and refetch.
  - **Remove member**: Clicking `Trash2` on a member row shows an inline `AlertDialog`: "Remove {name} from {project}? They will lose access immediately." Confirming fires `DELETE /api/members/{memberId}`. On success: invalidate members query.

- [x] **`useProjectMembers` hook** — `useQuery({ queryKey: ['project-members', projectId], queryFn: () => listProjectMembers(projectId) })`. Enabled only when `projectId` is truthy.

- [x] **`useAddProjectMember`, `useUpdateProjectMemberRole`, `useRemoveProjectMember` mutations** — Each invalidates `['project-members', projectId]` on success. `useAddProjectMember` also invalidates `['projects']` to refresh `member_count`.

- [x] **Project list bug fix** — The `ProjectService::list()` already correctly returns all projects the user is a member of (via `whereHas('members', ...)`). Verify the frontend `useProjectList` hook uses the full list from the API response without any client-side filter that would hide projects where `created_by !== currentUserId`.

---

### Folder & Sidebar UX

- [x] **Folder picker — fix ULID display** — In `EndpointFormModal`, the `SelectValue` for the Folder field currently shows the raw ULID when the modal opens in edit mode with a pre-selected folder. Fix by explicitly computing the display label from the loaded `folders` array: `<SelectValue>{form.folder_id ? (folders?.find(f => f.id === form.folder_id)?.name ?? '…') : 'None (root)'}</SelectValue>`.

- [x] **Folder picker — hierarchical Popover tree** — Replace the flat `Select` for Folder in `EndpointFormModal` with a `Popover`-based tree picker. The popover shows top-level folders as rows; folders with subfolders have an expand `ChevronRight` / `ChevronDown` affordance. Clicking a top-level folder with no children selects it. Clicking a folder with children expands it in-place to show its subfolders — selecting a subfolder or the parent itself are both valid. The selected path is shown as "Charges / EU" (parent / child) in the trigger. "None (root)" is the first option.

- [x] **Folder inline rename** — Double-clicking any folder or subfolder name in the sidebar transforms the label into a plain `<input>` pre-filled with the current name. Blur or Enter saves (PATCH name). Escape cancels and restores the original label. No modal involved.

- [x] **Folder right-click context menu** — Right-clicking a folder row in the sidebar opens a `DropdownMenu` (not a native browser menu) with: **Rename** (focuses the inline input, same as double-click), **New Subfolder** (creates a subfolder under this folder), **Delete** (shows `AlertDialog` confirmation: "Delete folder '{name}'? Endpoints inside will be moved to the root level."). No hover icons are added to folder rows — the sidebar stays clean.

- [x] **Drag-and-drop endpoint organization** — Using `@dnd-kit/core` + `@dnd-kit/sortable`. Each endpoint row in the sidebar gets a `GripVertical` drag handle (6px wide, visible on hover, leftmost element). Dragging an endpoint over a folder header highlights it as a drop target. Dropping fires a PATCH to update `folder_id` (cross-folder move) or `order` (within-folder reorder). Folder rows themselves are not draggable in this phase. Visual feedback: dragged item shows a ghost at 50% opacity; drop target folder shows a 2px blue border.

- [x] **Sidebar resize** — The left sidebar gets a 4px wide drag handle on its right border (cursor: `col-resize`). Drag to resize; min 180px, max 50vw. Double-click the handle to reset to default width (256px). Width stored in `localStorage` key `sidebarWidth`.

---

### Script QOL

- [x] **Token capture template in ScriptsEditor** — A "Templates" button (or `ChevronDown` dropdown) appears in the Scripts tab toolbar. Selecting "Extract token from response" inserts a pre-built chain rule: JSON path `$.token`, scope `env`, variable name `token`. A code comment above the rule explains: "Change `$.token` to match your response shape (e.g., `$.access_token`, `$.data.token`)". This uses the existing ChainRule system — no new backend work.

---

## 🚧 Scope Boundaries (Updated)

**In Scope:**
- Frontend UI/UX changes
- Zustand store additions for session overrides, panel resize, variable autocomplete
- TanStack Query hooks for new backend endpoints (project default headers, base URL, auth config, project members)
- Backend schema migrations: `endpoints.auth_type/auth_config`, `projects.default_auth_type/default_auth_config/base_url`, new `project_default_headers` table
- Drag-and-drop sidebar organization via `@dnd-kit`
- Project Settings Tab (full tab replacing the edit modal) with Overview, Auth, Headers, Members sub-tabs
- Project Membership Management UI (roster, invite via searchable combobox, role change, remove)
- User search endpoint (`GET /api/users?q=`)
- `my_role` and `member_count` fields in `ProjectResource`

**Out of Scope (Phase 5+):**
- Concurrency testing, scenario suites, batch dispatchers
- Desktop/Electron packaging
- OAuth2 auth type full implementation (see `docs/backlog.md`)
- Postman collection sync / two-way export back to Postman format
- User scripting engine (pre-request / post-response JS execution beyond chain rules)

---

## 🎯 Phase 4 Definition of Done

Do not close Phase 4 until all items are checked:

- `[x]` Contract Identity Layer — all items completed and visually verified via Playwright
- `[x]` Dark/light mode toggle persists across page reloads
- `[x]` Sidebar auto-expands to active endpoint on tab switch
- `[x]` Form body mode renders DTO fields and serializes correctly to JSON
- `[x]` PUT requests work correctly in Form mode (no method override)
- `[x]` Example playback populates all draft fields correctly
- `[x]` Example response preview visible inline in ExampleManager
- `[x]` Required field warning shown in Raw JSON body mode (non-blocking)
- `[x]` DTO field type hints visible in Form mode
- `[x]` Postman Collection v2.1 import creates project, folders, endpoints, DTOs, examples, and variables correctly
- `[x]` Postman Environment import creates a named Environment with all variables
- `[x]` Import preview modal shows accurate counts before any API calls are made
- `[x]` Import progress log updates step-by-step in the modal during orchestration
- `[x]` Imported project is auto-selected in the sidebar after completion
- `[x]` Variable autocomplete active in URL bar and header fields; chip rendering and session overrides working
- `[x]` Environment accordion UX: full-row expand, confirmation on delete
- `[x]` Auth type dropdown in endpoint form and project settings; `auth_required` field fully removed
- `[x]` Project base URL prefixes URL bar and request; environment `baseUrl` variable overrides it
- `[x]` Project default headers seeded on creation and pre-populated in new endpoint drafts
- `[x]` Folder picker shows names (no ULIDs), hierarchical Popover tree
- `[x]` Folder inline rename on double-click; right-click context menu with delete confirmation
- `[x]` Drag-and-drop endpoint reorder and cross-folder move working in sidebar
- `[x]` Sidebar and variables panel both resizable with double-click reset
- `[x]` Token capture template button in ScriptsEditor
- `[x]` Project Settings Tab opens from sidebar Settings icon; sub-tabs (Overview / Auth / Headers / Members) all render correctly
- `[x]` Overview sub-tab: name and description save correctly (owner only); base URL saves and prefixes URL bar
- `[x]` Auth sub-tab: default auth type and credential variable save correctly; accessible to owner + backend roles
- `[x]` Headers sub-tab: default headers load, add, edit, and delete correctly; accessible to owner + backend roles
- `[x]` Members sub-tab: roster renders all members with correct role badges; owner sees role dropdowns and remove buttons
- `[x]` Member invite: searchable combobox queries `GET /api/users?q=` and adds member via `POST /api/projects/{id}/members`; new member appears in roster without page reload
- `[x]` Role change: selecting a new role in member row PATCHes correctly and reflects immediately
- `[x]` Member remove: `AlertDialog` confirmation fires `DELETE`; member disappears from roster
- `[x]` `ProjectResource` includes `my_role` and `member_count`; role-gating renders read-only fields for non-editable roles
- `[x]` `WorkspaceTab` type discriminator works: endpoint tabs and project tabs coexist; workspace renders correct view per type
- `[x]` Project list shows all projects the authenticated user is a member of (not only projects they created)
- `[ ]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit`
- `[ ]` Backend test suite: no regressions; new endpoints covered at 4-tier coverage
