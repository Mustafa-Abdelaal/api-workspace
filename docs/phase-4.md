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

- [ ] **Fix example playback** — Loading an example into the request draft must correctly populate: URL, method, headers, and body (both Form and Raw modes). Currently broken. Root cause: investigate whether `initDraft` overwrites the loaded example state or whether the `onExampleLoaded` callback fires before state settles.
- [ ] **Example response preview** — When viewing the Examples list, clicking an example shows its saved response body and status inline (without sending a request) — a read-only response preview panel inside ExampleManager.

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

- [ ] **Postman Collection v2.1 import** — File picker + preview modal + client-side orchestration (listed above)
- [ ] **Postman Environment import** — Optional second file; variables created in a new named Environment
- [ ] **Auto-select imported project** — Sidebar immediately shows and selects the new project after import completes

---

## 🚧 Scope Boundaries

**In Scope:**
- Frontend-only UI/UX changes
- Zustand store additions for theme and body form state
- TanStack Query hooks already in place (no new backend endpoints needed for this phase)
- Fixing broken example playback (frontend state management bug)
- Postman Collection import (client-side parsing; drives existing CRUD endpoints — no new backend endpoints)

**Out of Scope (Phase 5+):**
- Concurrency testing, scenario suites, batch dispatchers
- Any new Laravel backend endpoints or schema changes
- Desktop/Electron packaging
- Authentication preset management beyond bearer token (Phase 5+ feature)
- Postman collection sync / two-way export back to Postman format

---

## 🎯 Phase 4 Definition of Done

Do not close Phase 4 until all items are checked:

- `[x]` Contract Identity Layer — all items completed and visually verified via Playwright
- `[x]` Dark/light mode toggle persists across page reloads
- `[x]` Sidebar auto-expands to active endpoint on tab switch
- `[x]` Form body mode renders DTO fields and serializes correctly to JSON
- `[x]` PUT requests work correctly in Form mode (no method override)
- `[ ]` Example playback populates all draft fields correctly
- `[ ]` Example response preview visible inline in ExampleManager
- `[x]` Required field warning shown in Raw JSON body mode (non-blocking)
- `[x]` DTO field type hints visible in Form mode
- `[ ]` Postman Collection v2.1 import creates project, folders, endpoints, DTOs, examples, and variables correctly
- `[ ]` Postman Environment import creates a named Environment with all variables
- `[ ]` Import preview modal shows accurate counts before any API calls are made
- `[ ]` Import progress log updates step-by-step in the modal during orchestration
- `[ ]` Imported project is auto-selected in the sidebar after completion
- `[ ]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit` (both frontend and e2e)
- `[ ]` Backend test suite: 321+ tests passing (no regressions)
