# Phase 3 — Runtime Execution & Automation

## Milestone Goal

Transform the platform from a static contract catalog into an active, executable developer workspace. This phase introduces client-side HTTP runtime execution, scoped variable interpolation, sequential request chaining, and real-time schema drift detection.

The focus is strictly on **individual developer request execution utility**, NOT enterprise background workflow orchestration.

---

## 🛑 Critical Phase Gate Rule

Phase 3 development **cannot initiate** until the Phase 1 and Phase 2 Definition of Done (DOD) parameters are fully satisfied, verified, and committed to the main branch repository.

---

## 🏗️ Phase 3 Backend Prerequisites (Part 1: Folders & Examples)

These backend features must be implemented and verified before Phase 3 frontend and runtime work begins.

### Folder Organization (Endpoint Grouping)

**Goal:** Allow developers to organize a project's endpoints into a lightweight, two-level folder tree — mirroring Postman's collection folder UX. Endpoints without a folder remain at the project root.

#### Database Schema

| Table       | Columns                                                                                                                                                           |
|-------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `folders`   | `id` (ULID), `project_id` (FK → `projects.id`, cascade delete), `parent_id` (nullable FK → `folders.id`, cascade delete), `name`, `order` (integer), `timestamps` |
| `endpoints` | Add nullable `folder_id` (FK → `folders.id`, set null on delete)                                                                                                  |

**Depth constraint:** `parent_id` is only allowed when the referenced folder has `parent_id = NULL`. Maximum tree depth = 2 levels (Project → Folder → Sub-folder → Endpoint). This invariant is enforced in `FolderService::validateBeforeCreate` / `validateBeforeUpdate`, not at the DB level.

#### Domain Rules

- Folders are purely organizational — they carry no auth presets, no variable inheritance, and no shared headers.
- An endpoint's `folder_id` is nullable; `null` means the endpoint lives at the project root.
- Reordering folders uses the `order` integer column; no adjacency-list position tracking beyond that.
- Deleting a folder with child folders must cascade — handled by DB foreign key cascade on `parent_id`.
- Deleting a folder sets `endpoints.folder_id` to `NULL` (FK `ON DELETE SET NULL`) — endpoints are not deleted.

#### API Routes

```http
GET    /api/projects/{project}/folders
POST   /api/projects/{project}/folders
GET    /api/folders/{folder}
PUT    /api/folders/{folder}
DELETE /api/folders/{folder}
```

Endpoint routes already exist; the `folder_id` field is added as an optional assignable field on `StoreEndpointRequest` and `UpdateEndpointRequest`.

#### DOD Checklist

- `[x]` `folders` migration with ULID PK, `project_id` FK cascade, `parent_id` nullable FK cascade, `order` integer
- `[x]` `endpoints` migration adds nullable `folder_id` FK with `ON DELETE SET NULL`
- `[x]` `Folder` model with `HasUlids`, explicit `$fillable`, `belongsTo Project`, `belongsTo Folder (parent)`, `hasMany Folder (children)`, `hasMany Endpoint`
- `[x]` `FolderDTO` with `name`, `parent_id`, `order` fields
- `[x]` `FolderService` following `BaseService` pattern; `validateBeforeCreate` enforces max depth = 2
- `[x]` `FolderController` with index, store, show, update, destroy
- `[x]` `FolderResource` with explicit array keys
- `[x]` `StoreEndpointRequest` / `UpdateEndpointRequest` accept optional `folder_id`; `EndpointService` validates `folder_id` belongs to the same project
- `[x]` Feature tests: happy path, 401, 404 cross-tenant, 422, depth-limit enforcement, cascade behavior

---

### Request Examples (Saved Request/Response Snapshots)

**Goal:** Let developers attach multiple named request+response snapshots to an endpoint (e.g., "Happy Path", "Validation Error", "Unauthenticated"). Each example stores a complete request shape and the expected response — purely for documentation and quick request population.

#### Database Schema

| Table               | Columns                                                                                                                                                                                                                                                                                          |
|---------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `endpoint_examples` | `id` (ULID), `endpoint_id` (FK → `endpoints.id`, cascade delete), `name`, `request_headers` (JSON nullable), `request_query_params` (JSON nullable), `request_body` (JSON nullable), `response_status_code` (integer nullable), `response_body` (JSON nullable), `order` (integer), `timestamps` |

#### Domain Rules

- Examples are owned by an endpoint. Authorization is checked through the endpoint's project ownership chain.
- `request_headers`, `request_query_params`, `request_body`, `response_body` are JSON columns — stored as raw key/value maps.
- No schema validation is performed on the stored JSON — examples are free-form snapshots.
- Multiple examples per endpoint are allowed; `order` controls display sequence.
- The `frontend` `ProjectRole` (introduced alongside teams in Phase 3) can create and update examples. `backend` and `owner` roles have full control.

#### API Routes

```http
GET    /api/endpoints/{endpoint}/examples
POST   /api/endpoints/{endpoint}/examples
GET    /api/examples/{example}
PUT    /api/examples/{example}
DELETE /api/examples/{example}
```

#### DOD Checklist

- `[x]` `endpoint_examples` migration with ULID PK, `endpoint_id` FK cascade, JSON columns, `order` integer
- `[x]` `EndpointExample` model with `HasUlids`, explicit `$fillable`, `belongsTo Endpoint`, JSON casts on all four JSON columns
- `[x]` `EndpointExampleDTO` with all seven payload fields
- `[x]` `EndpointExampleService` following `BaseService` pattern; authorization validates through endpoint → project ownership
- `[x]` `EndpointExampleController` with index, store, show, update, destroy
- `[x]` `EndpointExampleResource` with explicit array keys
- `[x]` Feature tests: happy path, 401, 404 cross-tenant, 422

---

## 🏗️ Phase 3 Backend Prerequisites (Part 2: Teams & Membership)

### Teams & Project Membership (Authorization Foundation)

**Goal:** Enable real team collaboration on projects by introducing global teams, per-project membership, and role-based access control.

#### Database Schema

| Table             | Columns                                                        |
|-------------------|----------------------------------------------------------------|
| `teams`           | `id` (ULID), `name`, `timestamps`                              |
| `team_members`    | `team_id` (FK), `user_id` (FK)                                 |
| `project_members` | `project_id` (FK), `user_id` (FK), `role` (enum), `timestamps` |

- `projects` table already has `created_by` (FK → `users.id`) — the project creator/owner.
- `teams` are global and seeded (Backend, Frontend, QA). No nested teams.
- A user belongs to one global team by default (assigned on registration). Global team can be changed later.
- A user can hold a different role on each project (a Backend engineer can be QA on one project).

#### ProjectRole Enum

```
owner     → Full control: create/update/delete endpoints, resources, schemas, fields
backend   → Edit API structure and schema (endpoints, resources, DTOs, fields)
frontend  → Create and update examples only (deferred to Phase 3+ example system)
qa        → Change parameter values and run/test endpoints (deferred to Phase 3 runtime)
```

**Important:** `owner` is always the user in `projects.created_by`. Project owners assign other users to the project and set their role. The owner role cannot be transferred; it follows `created_by`.

#### Implementation Rules

- Custom RBAC — do NOT use Spatie Roles & Permissions. Per-project roles are dynamic and tied to `project_members`, which Spatie's global model cannot express cleanly.
- Introduce route model binding across all controllers once `project_members` exists (authorization moves from `where('created_by', $user->id)` to membership checks).
- Services never call `auth()->user()` directly — the authenticated user is always passed from the controller (queue-job safety rule).
- Authorization check pattern: `findForUser(User $user, string $id)` in services validates membership via `project_members` instead of `created_by`.
- Gate logic lives in services (`validateBeforeCreate` / `validateBeforeUpdate`) using `Rule::exists('project_members', ...)` scoped to the project.

#### Seeding

Seed three global teams on `db:seed`: `Backend`, `Frontend`, `QA`. Assign `team_id` to users on `AuthService::register()` — default to `Backend` team if no team specified (can be overridden by admin later).

#### DOD Checklist

- `[x]` `teams` and `team_members` migrations created with ULID primary keys
- `[x]` `project_members` migration created with `ProjectRole` backed enum column
- `[x]` `Team`, `TeamMember`, `ProjectMember` models with explicit `$fillable` and `HasUlids`
- `[x]` `TeamService` and `ProjectMemberService` created following `BaseService` pattern
- `[x]` `DatabaseSeeder` seeds the three global teams
- `[x]` `AuthService::register()` assigns user to default team on creation
- `[x]` All controllers migrated to route model binding
- `[x]` All `findForUser` service methods check `project_members` membership instead of `created_by`
- `[x]` `ProjectRole::owner` gate enforces project owner privileges (assign/remove members, delete project)
- `[x]` Feature tests cover: happy path, 401, 404 cross-tenant, 422, and membership role checks

---

## 🎯 Phase 3 Deliverables

### Folder & Example UI

* [x] **Folder Tree Panel:** Sidebar tree component within the Project Navigation Panel rendering a two-level folder hierarchy. Supports inline create, rename, and delete for folders and sub-folders. Endpoints appear under their assigned folder or in an ungrouped root section.
* [x] **Folder Assignment Controls:** Endpoint editor includes a folder selector (dropdown of available folders in the project) to assign or reassign an endpoint's folder at any time.
* [x] **Example Manager:** Per-endpoint panel listing saved examples. Supports creating, renaming, editing, reordering, and deleting examples. Selecting an example populates the Request Panel with the saved headers, params, and body — without executing the request.
* [x] **Save as Example:** Quick-action button in the Response Viewer to snapshot the current request state and received response into a new named example.

### Variable Systems & Interpolation

* [ ] **Multi-Scoped Environments:** Workspace configuration layer to create, toggle, and store environment variable buckets (e.g., Local, Staging, Production).
* [ ] **Hierarchical Value Storage:** State structures to capture and resolve Global, Project, and Environment-level variable keys.
* [x] **Client-Side Interpolation Engine:** A fast text-parsing utility that scans request paths, headers, and JSON body blocks to replace variable place-markers at runtime.

### Client Runtime & Authorization

* [ ] **Direct Request Dispatcher:** Outbound browser-level fetch/axios execution blocks mapping methods, dynamic headers, and validation payloads.
* [ ] **Automated Auth Injection:** Middleware-style hooks to format and attach Bearer Tokens, Basic Auth combinations, and custom API Keys based on the endpoint contract's auth preset.
* [ ] **Persistent Request Journal:** Local chronological logging of sent requests, tracking timestamps, latency metrics, payloads, and execution success.

### Chaining & Script Automation

* [ ] **Sequential Chaining Handlers:** UI data pipelines to extract values from a completed execution payload and map them directly into a project or environment variable storage key.
* [ ] **Lightweight Post-Request Hooks:** Explicit, constrained visual fields or minimal javascript entry boxes to isolate specific property paths from responses.

### Drift Detection & Schema Validation

* [ ] **Contract Drift Validation Engine:** Real-time client-side structural matching that evaluates actual server response JSON bodies against the saved Project Resource schema rules.
* [ ] **Visual Drift Analyzer:** In-context UI indicators alerting developers to structural anomalies, missing keys, type mismatches, enum breaches, or unexpected nullable properties.

---

## 🚧 Scope Boundaries & Guardrails

**Strictly IN Scope:**

* Client-side text substitution, direct-to-browser network execution, and local variable mapping.
* UI component integrations within the existing open tab structures to switch environments seamlessly.
* Zustand orchestration for volatile runtime states (e.g., temporary request history loops, active response timing states).

**Strictly OUT of Scope:**

* Distributed cron background task execution agents or automation queues.
* Multi-user real-time variable synchronization, team variable encryption layers, or secret storage vault integrations (e.g., HashiCorp Vault).
* Continuous Integration (CI/CD) command-line orchestration binaries.

---

## ⚙️ Technical & Architecture Guardrails

### 1. Absolute Client Isolation (No Backend Relays)

* **Direct Flight Rule:** All runtime requests must travel natively from the client browser interface directly to the external target API domain.
* **Banned Architecture:** Under no circumstances will requests be proxied, relayed, mirrored, or sent through the Laravel backend, nor will they depend on WebSocket forwarding infrastructures. Laravel remains strictly a read/write data store for schema layouts and project state.

### 2. Variable Scope Resolution Order

Variables utilize Postman-style double-curly-brace syntax: `{{base_url}}`. When evaluating an interpolation string, the engine must resolve keys bottom-up following this strict hierarchy:


$$\text{Active Environment} \longrightarrow \text{Parent Project} \longrightarrow \text{Global Profile}$$


The first matching token found halts resolution. Speculative inheritance trees or multi-level prototype chains are forbidden.

### 3. Script Execution Philosophy (Anti-Overengineering Guard)

Script hooks exist solely to map basic properties into local memory.

* **Allowed Actions:** Selecting specific json path strings, setting variable values, and writing simple true/false boolean evaluation expressions.
* **Absolutely Forbidden:** Do **NOT** install custom sandboxed system engines, Node.js sub-runtimes, or isolated V8 infrastructure containers. Do not allow NPM library imports or external package execution pathways. Keep it simple, explicit, and lightweight.

### 4. Response Validation Core Purpose

Validation utilities are configured to surface structural divergence, not enforce deep validation rules. The tool verifies:

* **Missing Elements:** Keys declared as `required: true` that are absent in the server response.
* **Type Breakage:** Expected strings rendering as integers or objects rendering as arrays.
* **Nullable Contradictions:** `nullable: false` parameters returning null payloads.
* **Enum Integrity:** Server strings falling completely outside the defined Backed Enum list.

---

## 🎯 Phase 3 Definition of Done (DOD)

Do not check off Phase 3 or declare the automation systems complete until the following criteria are validated:

* `[x]` **Folder Tree Renders:** The sidebar correctly displays a project's two-level folder tree, with endpoints grouped under their folder and ungrouped endpoints visible at the root level.
* `[x]` **Depth Guard Enforced:** Attempting to create a sub-folder inside a sub-folder returns a `422` from the API and the UI disables that action.
* `[x]` **Folder Cascade Safe:** Deleting a folder with child folders and assigned endpoints removes the folder tree but leaves the endpoints intact (folder_id set to null).
* `[x]` **Examples Persist:** Creating, editing, and deleting examples round-trips correctly through the API; the example list reloads via TanStack Query without a full page refresh.
* `[x]` **Example Populates Panel:** Selecting a saved example fills the Request Panel headers, query params, and body — without triggering a request execution.
* `[x]` **Save as Example Flow:** Clicking "Save as Example" after a live response execution creates a new example pre-filled with the actual request and response data.
* `[ ]` **Hierarchical Overrides Pass:** Changing an environment value correctly masks identical keys configured at the project or global layer without corrupting the underlying records.
* `[ ]` **Zero-Leak Execution:** Browser developer tools confirm that trigger requests hit target destination domains cleanly without routing telemetry data or raw API keys through the local Laravel server.
* `[x]` **Interpolation Reliability:** Payloads containing spaces, numbers, and special characters inside `{{variable}}` string markers resolve correctly prior to network dispatch.
* `[ ]` **Chaining Lifecycle Test:** A login endpoint execution cleanly captures an authentication token, saves it directly into an active environment state, and automatically passes it into subsequent endpoint headers.
* `[ ]` **Drift Detection Accuracy:** Altering a dummy API response payload to omit a mandatory column or return an unexpected type instantly registers a clear visual warning in the frontend Response Viewer tree panel.
* `[ ]` **State Layer Sanity:** Volatile execution states reside entirely inside Zustand; persistence and collection layouts sync via TanStack Query without mutating background configurations or blocking interface responsiveness.