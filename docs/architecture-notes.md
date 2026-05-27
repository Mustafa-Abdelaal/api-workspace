# Architecture Notes

## Full Domain Model (Phase 3 Target State)

```
User
 └── Project (Owned by User — created_by)
      ├── Resource (Owned by Project — supports self-referential single inheritance)
      │    └── Field (polymorphic — fieldable_type = Resource)
      ├── Folder (Owned by Project — max 2 levels deep)
      │    └── Folder (Sub-folder — parent_id points to parent Folder)
      └── Endpoint (Owned by Project — optional folder_id)
           ├── RequestDTO (1:1 with Endpoint)
           │    └── Field (polymorphic — fieldable_type = RequestDTO)
           ├── ResponseResource Reference (soft-linked via resource_id → Project Resource)
           └── EndpointExample (multiple per Endpoint — named request/response snapshots)
```

**Phase 1 delivered:** User, Project, Resource, Endpoint, RequestDTO, Field.
**Phase 3 adds:** Folder, EndpointExample. Teams and ProjectMember are also Phase 3 (authorization layer).

---

## Runtime Execution Philosophy

API requests execute **directly from the client browser or desktop native socket layer**—they are never proxied or relayed through Laravel.

```
Client App → External API       ✅ Correct
Client App → Laravel → API      ❌ Wrong

```

### Why:

* **Accurate Runtime Behavior:** Ensures identical network constraints, CORS rules, and header behaviors as a real client consumer.
* **Zero Backend Overhead:** No server-side traffic relay, payload buffering, or memory choking.
* **Local Network Access:** The client can reach `localhost`, private development environments, staging servers, or corporate VPN endpoints seamlessly.
* **Deterministic Concurrency:** Simplifies heavy load and simultaneous stress testing without bottlenecking the central Laravel infrastructure.

---

## Response Shape & Resource Philosophy

Database tables represent physical storage; API Resources represent **semantic communication contracts**.

```
UserResource   → Maps to 'users' table
BuyerResource  → Also maps to 'users' table (Different semantic context)
AdminResource  → Also maps to 'users' table (Privileged semantic context)

```

### Rules:

* **Decouple From Storage:** Response resources must model public API semantics, not internal database layouts.
* **No Mechanical Mirroring:** Do not mechanically mirror table columns or leak internal schema details (e.g., exposing database-level foreign keys or raw pivot configurations).
* **Strict Inheritance Limits:** Resource schemas support single inheritance only. **The maximum inheritance depth is strictly capped at one level.**
```
BuyerResource extends UserResource         ✅ Allowed
SpecialBuyerResource extends BuyerResource  ❌ Forbidden

```


* **Composition Over Mixins:** No interfaces, traits, or mixins at the contract layer to ensure consumers can trace a parent chain without ambiguity.

---

## Domain Entity Strategy & Cardinality Rules

To prevent accidental structural complexity, domain entities are bound by strict relation limits:

### 0. Folder Organization (Phase 3)

* **Purely Organizational:** Folders are display-only grouping containers. They carry no auth presets, no variable inheritance, and no shared header behavior.
* **Two-Level Maximum:** A folder may have one level of child folders (sub-folders). Sub-folders cannot have children. This depth constraint is enforced in `FolderService` — not at the database level.
* **Optional Assignment:** An endpoint's `folder_id` is nullable. A `null` value means the endpoint lives at the project root, ungrouped.
* **Cascade Strategy:** Deleting a folder cascades to its child folders (DB FK cascade). Endpoints within the folder have their `folder_id` set to `NULL` (`ON DELETE SET NULL`) — they are never deleted by a folder deletion.

### 0b. Request Examples (Phase 3)

* **Multiple Per Endpoint:** An endpoint can have zero or more named examples.
* **Free-Form Snapshots:** Each example stores `request_headers`, `request_query_params`, `request_body`, `response_status_code`, and `response_body` as raw JSON. No schema validation is applied to the stored content.
* **Authorization Chain:** Example authorization is checked through the endpoint's project ownership chain. The `frontend` `ProjectRole` may create and update examples; full control requires `backend` or `owner`.
* **Display Order:** An `order` integer column controls the display sequence of examples within an endpoint.

### 1. Request DTO Cardinality

* **1:1 Endpoint Mapping:** Each endpoint supports **exactly one** Request DTO layout definition.
* **No Negotiation Variants:** Do **NOT** implement versioned DTO arrays, multiple request variants, or multi-content-type response negotiation paths.

### 2. Response Resource Ownership

* **Project-Level Scope:** Resources belong directly to **Projects**, not to individual Endpoints.
* **Reference Routing:** Endpoints merely reference an established Project Resource. This guarantees clean schema reuse, proper inheritance tracing, and blocks duplicate model structures.

### 3. Flat Field Ownership Topology

* **No Recursive Trees:** Fields are flat metadata blocks. Fields must **NOT** be nested recursively within themselves.
* **Object Mapping via References:** Flat fields model primitive values. If a field type represents an object or an array of objects, it must map to a flat `nested_dto_id` relational foreign key referencing an isolated DTO or Resource block. **This column does not exist yet — this pattern is deferred to Phase 3+. Phase 2 schema editors must not implement nested-reference assignment.**

---

## Project Ownership & Membership Model

### Current State (Phase 1–2)

Projects store `created_by` (FK → `users.id`). This is the project owner. Authorization is enforced by filtering on `created_by` in service `findForUser` methods. There are no teams or per-project roles yet — any authenticated user can perform any operation on their own projects.

### Target State (Phase 3 prerequisite)

| Table | Purpose |
|---|---|
| `teams` | Global team catalog — seeded: `Backend`, `Frontend`, `QA` |
| `team_members` | User ↔ global team assignment (one default team per user) |
| `project_members` | Per-project user membership with a `ProjectRole` enum |

`projects.created_by` remains the authoritative owner column. `project_members` captures additional collaborators and their project-specific roles.

#### ProjectRole Enum

| Role | Access |
|---|---|
| `owner` | Full control — always mirrors `projects.created_by` |
| `backend` | Edit endpoints, resources, schemas, fields |
| `frontend` | Create/update examples (Phase 3+ feature) |
| `qa` | Change parameter values, run/test endpoints (Phase 3 runtime) |

### Design Constraints

- **No Spatie.** Per-project dynamic roles cannot be expressed with Spatie's global model cleanly.
- **Services never call `auth()->user()`** — the authenticated user is always passed from the controller (queue-job safety).
- **No nested teams.** No project-specific teams. No permission inheritance. No complex RBAC.
- **Owner is non-transferable.** The `owner` role always follows `projects.created_by`.
- **Route model binding** is introduced alongside `project_members` in Phase 3 — authorization moves from `where('created_by', $user->id)` to membership queries on `project_members`.

---

## Contract Stability & Evolution Rules

The core differentiator of this platform is preventing schema drift. The contract is a product surface, not an implementation detail.

* **Additive Over Breaking:** Always prefer additive modifications (new optional keys) over breaking changes (renaming or dropping fields).
* **Immutable Meanings:** Avoid changing the underlying data type or semantic meaning of an active field after public release.
* **Nullability Shifts:** Modifying a field from required to nullable (or vice versa) is a breaking change and must be versioned explicitly.
* **Stable Mutations:** Computed fields and Enum options must remain stable to safeguard active integrated consumers.

---

## Persistence Philosophy

* **Readability First:** Database structures must optimize for clarity, explicit relational integrity, and effortless contract queryability.
* **Identifier Strategy:** Every primary key and relational foreign key must configure and resolve exclusively as a **ULID**. Auto-incrementing integers or UUID structures are banned.
* **BaseULIDModel:** All domain models that extend `Illuminate\Database\Eloquent\Model` must extend `App\Models\BaseULIDModel` instead. `BaseULIDModel` bundles `HasUlids` once so every new model gets ULID primary keys automatically. **Exceptions** — models that already extend a different framework base class keep `HasUlids` as a direct trait:
  - `User` extends `Authenticatable` → trait applied directly
  - `PersonalAccessToken` extends `SanctumPersonalAccessToken` → trait applied directly
* **Avoid Fragmentation:** Reject premature database normalization that complicates queries or degrades data ownership readability.
* **Polymorphic Strictness:** Polymorphic structures are complex; they require explicit architectural justification before implementation.

---

## Technical Guardrails & Constraints

### 1. Abstraction Resistance (Zero Astronautics)

Prefer direct, explicit, and readable implementations. **Absolutely do not introduce:**

* Repositories or Query Interfaces without verified performance needs.
* Interfaces mapped to a single concrete implementation class.
* Generic schema-parsing engines or speculative plugin architectures.
* Event Sourcing, CQRS setups, or premature extensibility systems.

### 2. Phase Discipline & Enforcement

Features from future phases must not be implemented early. Keep deferred systems fully deferred to protect against "future preparation syndrome."

* **Phase 1 Guardrails:** Do not write code paths or establish database schemas for:
* Runtime request execution engines or third-party server ping handlers.
* Variable interpolation/environment mapping logic.
* Real-time WebSocket sync channels or multi-user collaboration layers.
* Concurrency orchestration or race-condition stress tools.


* **Rule:** The simplest, most explicit implementation that satisfies the current phase DOD is preferred.

### 3. Existing Pattern Consistency

* Before building, check for an established codebase pattern.
* Prefer structural uniformity and consistency over minor theoretical or stylistic improvements. Avoid mixing disparate architectural styles.

---

## Authentication & Backend Thinness

* **Token Isolation:** Powered exclusively by Laravel Sanctum for token-based authentication. Tokens are stored client-side and transmitted strictly via `Authorization: Bearer <token>`. No session-based state or cookies allowed.
* **Per-Device Token Strategy:** The `POST /api/auth/login` endpoint requires a `device_name` field (string, required). Each login revokes the existing token for that device name before issuing a new one, keeping `personal_access_tokens` bounded to one row per user-device pair. Other devices are unaffected. Example values: `"iPhone 16"`, `"Chrome on Mac"`.
* **Explicit Token Expiry:** Tokens are issued with an explicit `expires_at` timestamp — `now()->addMinutes((int) config('sanctum.expiration'))`. The default is 365 days (`SANCTUM_TOKEN_EXPIRATION=525600`). The `expires_at` column is always populated; never null. Expired tokens are pruned daily via `sanctum:prune-expired --hours=24` scheduled in `routes/console.php`.
* **Auth DTOs:** `LoginDTO` and `RegisterDTO` follow the same DTO pattern as all other domains. Controllers call `LoginDTO::fromArray($request->validated())` and pass the DTO to `AuthService`. Raw arrays and primitive parameter lists are not used.
* **Thin Controllers:** Controllers orchestrate; they do not calculate.
* *Allowed:* Authorization checks, input validation interception via Form Requests, triggering a Service, and returning an explicit Resource.
* *Banned:* Inline database queries, direct model access, raw business logic execution, or conditional branching on internal model states.
* **Base Class:** All controllers extend `BaseController` (`app/Http/Controllers/BaseController.php`). Laravel 12 does not ship a base controller — `BaseController` is this project's own, kept intentionally empty until shared API behavior is needed (e.g., response helpers). Never extend the framework's own `Controller` class.
* **new-expression chaining:** Never chain method calls directly off a `new` expression. Assign to a variable first:
  ```php
  $resource = new ProjectResource($project);
  return $resource->response()->setStatusCode(201);
  ```
  Inline `(new X())->method()` triggers a PHP 8.4-only IDE suggestion; the container is PHP 8.3.

---

## Data Transfer Objects (DTOs)

DTOs are the typed data contract between the HTTP layer (controllers) and the domain layer (services). They live in `app/DataTransferObjects/` and all extend `BaseDTO`.

### Key Rules

* **Controllers create DTOs, services receive DTOs.** Never pass raw `array $data` to a service method.
* **Form Requests validate HTTP shape only** — types, required fields, enum values. Zero model/DB calls.
* **All DB validation lives in the service** via `validateBeforeCreate(DTO $dto)` / `validateBeforeUpdate(Model $model, DTO $dto)`.
* **One DTO per domain** (not per operation). Both create and update use the same DTO class. The DTO tracks which keys were explicitly provided, so `toArray()` only returns those keys — explicit `null` is preserved (field clearing), absent keys are excluded (partial update safety).

### Naming

`XDTO` where X is the domain concept. When the domain model name would produce an ambiguous double-DTO name, rename to the semantic concept:

| Domain | DTO Class |
|---|---|
| Project | `ProjectDTO` |
| Endpoint | `EndpointDTO` |
| Resource | `ResourceDTO` |
| RequestDTO model | `EndpointSchemaDTO` (avoids `RequestDTODTO`) |
| Field | `FieldDTO` |

### Structure

```php
// Controller
public function store(StoreProjectRequest $request): JsonResponse
{
    $project = $this->projectService->create(
        $request->user(),
        ProjectDTO::fromArray($request->validated())
    );
}

// Service
public function create(User $user, ProjectDTO $dto): Project
{
    $this->validateBeforeCreate($dto);
    return $user->projects()->create($dto->toArray());
}

protected function validateBeforeCreate(ProjectDTO $dto): void
{
    // DB existence checks, uniqueness, business rules
    Validator::validate($dto->toArray(), ['name' => 'required|string|max:255']);
}
```

### BaseDTO Utilities

| Method | Purpose |
|---|---|
| `fromArray(array $data): static` | Factory — only keys present in `$data` are tracked as "provided" |
| `toArray(): array` | Returns only provided keys (preserves explicit nulls) |
| `toFilteredArray()` | Like `toArray()` but removes null values too |
| `toArrayExcept(array $keys)` | `toArray()` minus specified keys |
| `validate()` | Runs DTO's own `rules()` — use for non-HTTP programmatic validation |

---

## Routing Conventions

* **`apiResource` for standard CRUD:** Use `Route::apiResource` instead of declaring individual verbs whenever a controller follows the standard index/store/show/update/destroy shape.
* **Shallow nesting for parent-scoped resources:** When index and store are scoped to a parent but show/update/destroy are not, use `->shallow()`:
  ```php
  Route::apiResource('projects.endpoints', EndpointController::class)->shallow();
  // Generates:
  //   GET  /projects/{project}/endpoints   → index
  //   POST /projects/{project}/endpoints   → store
  //   GET  /endpoints/{endpoint}           → show
  //   PUT  /endpoints/{endpoint}           → update
  //   DELETE /endpoints/{endpoint}         → destroy
  ```
* **Explicit routes only when the shape doesn't fit a resource:** DTOs (1:1 singleton sub-resource) and Fields (two different parent types) cannot be expressed as a standard nested resource — keep them as explicit `Route::get/post/put/delete` declarations.

---

## Service Layer

Every domain has exactly one service class in `app/Services/`. Services are the **only layer permitted to interact with Eloquent models**. Controllers and Form Requests never touch models directly.

### BaseService

All domain services extend `BaseService` (`app/Services/BaseService.php`), which provides:

| Method | Visibility | Purpose |
|---|---|---|
| `getModel(): Model` | abstract public | Returns the domain's blank model instance for query building |
| `getQuery(array $filters = []): Builder` | public | Returns a fresh query builder; accepts `pipeline_filters` for future filter pipeline wiring |
| `find(string\|int $id, array $withRelations, bool $lockForUpdate): Model` | protected | Generic single-record fetch with optional eager loading and pessimistic locking |

Each service injects its model via `private readonly`:

```php
class ProjectService extends BaseService
{
    public function __construct(private readonly Project $project) {}

    public function getModel(): Model
    {
        return $this->project;
    }
}
```

The injected model is the blank "template" instance used for `newQuery()`. It is only referenced in `getModel()`. Domain methods work with real record instances passed as method parameters.

### Validation in Services

### Rule

```
Controller  →  DTO  →  Service  →  Model     ✅ Correct
Controller  →  Service  →  Model             ❌ Wrong (raw array, not DTO)
Controller  →  Model                         ❌ Banned
FormRequest →  Model                         ❌ Banned
```

### Structure

```php
class ProjectService extends BaseService
{
    public function __construct(private readonly Project $project) {}
    public function getModel(): Model { return $this->project; }

    public function list(User $user): Collection { ... }
    public function create(User $user, ProjectDTO $dto): Project { ... }
    public function findForUser(User $user, string $id): Project { ... }
    public function update(Project $project, ProjectDTO $dto): Project { ... }
    public function delete(Project $project): void { ... }

    protected function validateBeforeCreate(ProjectDTO $dto): void { ... }
    protected function validateBeforeUpdate(Project $project, ProjectDTO $dto): void { ... }
}
```

### Extraction Threshold

| Scenario | Decision |
|---|---|
| Simple CRUD (under ~15 lines per method) | Keep in service, no further extraction |
| Multi-model transaction, complex business rules | Extract a dedicated `CreateXAction` class |
| Cross-domain orchestration | Compose services — do not merge them |

### No Direct Static Model Access — Anywhere

Even within a service, never call `ModelClass::where()`, `ModelClass::create()`, `ModelClass::find()`, or any other static method on an Eloquent model. Always go through `$this->getQuery()` or an injected service's `getQuery()`:

```php
// ✅ Correct — always through getQuery()
$user = $this->getQuery()->where('email', $email)->first();
$user = $this->getQuery()->create($data);

// ❌ Wrong — direct static model call
$user = User::where('email', $email)->first();
$user = User::create($data);
```

When another domain's query is needed (e.g., checking ownership in `FieldService`), inject that domain's service and use its `getQuery()`:

```php
// ✅ Correct
$this->resourceService->getQuery()->whereHas('project', ...)->where('id', $id)->exists();

// ❌ Wrong
Resource::whereHas('project', ...)->where('id', $id)->exists();
```

### DB Validation Uses `Rule::exists()` / `Rule::unique()`

`validateBeforeCreate` / `validateBeforeUpdate` must use Laravel's `Rule` facades via `Validator::validate()` for existence and uniqueness checks — never manual model queries followed by conditional exceptions:

```php
// ✅ Correct — pass the full DTO array, nullable handles absent/null keys cleanly
Validator::validate($dto->toArray(), [
    'resource_id' => ['nullable', Rule::exists('resources', 'id')->where('project_id', $project->id)],
]);

// ❌ Wrong — manual query + manual exception
if (! Resource::where('id', $dto->resourceId)->where('project_id', $project->id)->exists()) {
    throw ValidationException::withMessages([...]);
}
```

For checks that cannot be expressed with `Rule` (e.g., depth validation requiring a loaded model), a single `$this->getQuery()->find($id)` is acceptable, followed by a `ValidationException` if the constraint fails.

### Exceptions

* **Test files** may use models and factories directly for test setup and database assertions.
* **Migrations and seeders** interact with the database layer directly by design.

### Constructor Injection

All constructor-injected dependencies in controllers and services must be declared `private readonly`. The property name must match the class name in camelCase — never use shortened aliases:

```php
// ✅ Correct
public function __construct(
    private readonly ProjectService $projectService,
    private readonly EndpointService $endpointService,
    private readonly RequestDTOService $requestDTOService,
) {}

// ❌ Wrong — aliases hide the type and break consistency
public function __construct(
    private readonly ProjectService $projects,
    private readonly EndpointService $endpoints,
    private readonly RequestDTOService $dtos,
) {}
```

This applies to every controller and every service class. Never omit `readonly` for injected collaborators.

### Naming

| Class | Convention | Example |
|---|---|---|
| Service | `[Domain]Service` | `ProjectService`, `EndpointService` |
| Action (complex ops) | `[Action][Domain]Action` | `CreateEndpointAction` |



---

## Naming Conventions

| Concept            | Convention                  | Example                                              |
|--------------------|-----------------------------|------------------------------------------------------|
| **Controller**     | `[Domain]Controller`        | `ProjectController`                                  |
| **Form Request**   | `[Action][Domain]Request`   | `StoreProjectRequest`                                |
| **API Resource**   | `[Domain]Resource`          | `EndpointResource`                                   |
| **Action Service** | `[Action][Domain]Action`    | `CreateProjectAction`                                |
| **Model**          | `PascalCase` (Singular)     | `RequestDTO`                                         |
| **Migration**      | `snake_case` (Plural Table) | `create_projects_table` (Primary keys use **ULIDs**) |
| **Enum**           | `PascalCase`                | `HttpMethod`, `AuthType`                             |

### Abbreviation Casing Rule

Multi-letter abbreviations are **always fully uppercase** in class names, method names, and variable names:

```
RequestDTO       ✅ Correct
RequestDto       ❌ Wrong

StoreRequestDTORequest   ✅ Correct
StoreRequestDtoRequest   ❌ Wrong

$endpoint->requestDTO()  ✅ Correct
$endpoint->requestDto()  ❌ Wrong
```

Applies to all abbreviations: `DTO`, `API`, `URL`, `ID`, `HTTP`, etc.

---

## Testing Strategy — Backend (Laravel / PHPUnit)

* **Feature Dominance:** Prioritize end-to-end Feature tests over abstract Unit tests. All tests must hit a real database instance.
* **Isolation Reset:** Incorporate Laravel's native `RefreshDatabase` trait to wipe state between runs.
* **Zero Service Mocking:** Do not mock core application service classes or internal business layers.
* **Coverage Triad:** Every custom endpoint requires test coverage asserting: the Happy Path, Authentication Failure (401), Access Violation (403), and Input Validation Exceptions (422).

---

## Testing Strategy — Frontend (Vitest / MSW / Testing Library)

### 1. One Test File Per Component — No Exceptions

Every component file (`.tsx`) that contains logic, state, or user interaction **must have a matching `.test.tsx` file**. This includes small components like `EndpointDetailView` that are composed inside larger ones. A component tested only indirectly through a parent is not considered covered.

**Rule:** If you create a new component file, create its test file in the same PR before marking the work done.

### 2. Controlled-Promise Pattern for In-Flight State Tests

**Never use `delay()` from MSW** in pending/in-flight state tests. `delay()` resolves on its own timer, which may fire after the test ends — writing to the auth store, triggering navigation, or mutating Zustand state while the next test is already running. Use a controlled promise instead:

```tsx
// ✅ Correct — test controls exactly when the request resolves
let resolveRequest!: () => void
server.use(
  http.post(`${API}/auth/login`, () =>
    new Promise<Response>((resolve) => {
      resolveRequest = () => resolve(HttpResponse.json({ user, token }) as Response)
    }),
  ),
)

// ... assert in-flight state ...

// Drain the request before the test ends
resolveRequest()
await waitFor(() => expect(useAuthStore.getState().token).not.toBeNull())
```

**Pattern:** Fire the click with `void user.click(...)` (non-awaited) → assert the pending state → call `resolveRequest()` → `await waitFor(...)` to confirm resolution.

### 3. Test All Local-State Behaviors

When a component introduces local `useState` with meaningful transitions (accordion expansion, delete confirmation, edit mode, collapse/expand), every state transition must have a dedicated test:

* Initial state on mount (`isSelected=true` → starts expanded)
* Triggered transition (clicking chevron → collapses)
* Recovery path (collapse then re-expand; deselect then re-select auto-expands)

Do not rely on smoke tests through parent components to exercise local state logic.

### 4. Multi-State Regression Guards

When two entities can be independently activated (two projects expanded, two tabs open, two rows in delete-confirm mode), write an explicit test verifying that activating the second does **not** affect the first. Name these tests clearly:

```tsx
it('keeps project 1 expanded when project 2 is selected — multi-expand regression guard', () => {})
```

These guard against the common mistake of gating rendering on `isSelected && isExpanded` instead of `isExpanded` alone.

### 5. Cache Reactivity Tests (TanStack Query)

Components that display server data must use `useQuery` (a live subscription), never `queryClient.getQueryData()` (a snapshot). Verify reactivity with an explicit test:

```tsx
// Seed the cache after initial render — component must react
rendered.queryClient.setQueryData(queryKey, updatedData)
await waitFor(() => expect(screen.getByText(updatedValue)).toBeInTheDocument())
```

If `getQueryData` is used instead of `useQuery`, this test fails — which is the intended regression signal.

**Rule:** `queryClient.getQueryData()` is banned inside component render functions. It is permitted only inside event handlers and mutations (point-in-time reads outside the render cycle).

### 6. Cache Seeding Race Condition

When using `queryClient.setQueryData(key, data)` inside a test, the MSW-backed network fetch may still be in flight and can overwrite the seeded data when it resolves. To avoid this race:

* **Option A (preferred):** Override the MSW handler with `server.use(...)` to return the exact data you need — the network fetch carries the right data and there is no race.
* **Option B:** Block the fetch with `http.get(..., async () => { await delay('infinite') })` before calling `setQueryData`.

Do not call `setQueryData` and then assume the data stays stable while an active network fetch is in flight.

### 7. `useQueryClient()` Hook — Never Import the Singleton in Components or Hooks

When a component or custom hook needs to interact with the TanStack Query cache (clear, invalidate, setQueryData), it must call **`useQueryClient()`** from `@tanstack/react-query` — not import the global `queryClient` singleton from `@/lib/queryClient`.

**Why this matters in tests:** `renderWithProviders` creates a fresh `QueryClient` per test and injects it via `<QueryClientProvider>`. The singleton is a completely separate object. Importing and calling `queryClient.clear()` inside a mutation hook operates on the singleton (which has no test data) and leaves the test's actual cache untouched — meaning logout cache teardown is silently not exercised by any test.

```ts
// ✅ Correct — gets the contextual client from the provider (test or production)
import { useQueryClient } from '@tanstack/react-query'

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    onSettled: () => { qc.clear() }
  })
}

// ❌ Wrong — uses the singleton; bypasses the provider in tests
import { queryClient } from '@/lib/queryClient'
queryClient.clear()
```

**Rule:** The global `queryClient` singleton exported from `@/lib/queryClient` is only for the root `<QueryClientProvider value={queryClient}>` mount in `main.tsx`. Every other call site must use `useQueryClient()`.

### 8. Zustand Live-Subscription Verification

Components that display Zustand store state must subscribe via a selector — never read the store once with `getState()` inside the render function and cache the result. Verify live reactivity with an explicit test:

```tsx
// Component under test reads from Zustand — prove it updates when the store changes
renderDisplay()
expect(screen.getByText('Send a request to see the response.')).toBeInTheDocument()

// Update the store externally — component must re-render without a remount
useUIStore.setState({ responseResults: { [TAB_ID]: { status: 201, ... } } })

await waitFor(() =>
  expect(screen.getByLabelText('Response status')).toHaveTextContent('201 Created'),
)
```

If the component uses a snapshot read (`const result = useUIStore.getState().responseResults[tabId]` evaluated once on mount), this test fails — which is the intended regression signal.

**Rule:** Never read Zustand state via `getState()` in a render function. Always use a selector: `useUIStore((s) => s.responseResults[tabId])`.

**Note:** This is the Zustand counterpart to rule #5 (TanStack Query cache reactivity). Both target the same anti-pattern — stale snapshot reads inside render — but in different state systems.

### 9. Guard Condition Coverage — Test Both Branches

When a hook or function contains an early-return guard (e.g., `if (!draft || isLoading) return`), both branches need dedicated test cases:

* **The no-op branch:** Verify the guard actually fires — no network call, no state mutation, call count stays zero.
* **The passing branch:** Verify normal execution proceeds when the guard conditions are met.

```ts
// ✅ Guards both branches of `if (!draft || isLoading) return`

// Branch 1 — no draft: no-op guard fires
it('does not execute when no draft exists for the tabId', async () => {
  // No draft seeded
  await result.current.execute()
  expect(called).toBe(false)
})

// Branch 2 — isLoading guard fires while first request is in flight
it('ignores a second execute() call while the first is still in flight', async () => {
  act(() => { void result.current.execute() })
  await waitFor(() => expect(result.current.isLoading).toBe(true))
  await act(async () => { await result.current.execute() })
  expect(callCount).toBe(1) // second call was swallowed
})
```

Re-entrant guards (`isLoading`) require a controlled promise (see rule #2) to hold the first request in flight while the second execute() is fired.

### 10. Shared-Set Variant Coverage — Test Every Member Explicitly

When a set or list of values drives shared behavior (e.g., `BODY_METHODS = new Set(['POST', 'PUT', 'PATCH'])`), every value in the set needs at least one explicit test. This catches accidental set shrinkage (e.g., removing `PATCH` from `BODY_METHODS`) that a generic happy-path test would miss.

```ts
// ✅ All three BODY_METHODS verified — removing PATCH from the set breaks the third test
it('sends Content-Type: application/json when method is POST and body is non-empty', () => {})
it('sends Content-Type: application/json when method is PUT and body is non-empty', () => {})
it('sends Content-Type: application/json when method is PATCH and body is non-empty', () => {})
```

**Rule:** When you define `const SET = new Set([...])` or an array of allowed values, the PR that introduces the set must also introduce one test per member. Use the set's constant name in the test description so reviewers know where the value comes from.

### 11. Whitespace-Only Input Edge Cases

When a component guards on `input.trim() === ''` to treat blank content as absent (e.g., `body.trim() === ''` before calling `JSON.parse`), add an explicit test for whitespace-only input alongside the empty-string test:

```ts
it('does NOT show the JSON warning when the body is empty', () => {
  seedDraft('')
  renderEditor()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('does NOT show the JSON warning when the body is whitespace-only', () => {
  // Removing the trim() guard causes JSON.parse('   ') to throw → spurious warning
  seedDraft('   ')
  renderEditor()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
```

The whitespace test acts as a regression guard: if the `trim()` call is removed, `JSON.parse('   ')` throws a SyntaxError and the warning appears incorrectly on an effectively blank body.

**Rule:** Whenever you write `if (value.trim() === '')`, the test suite must include a test that passes `'   '` (spaces-only). This must be a sibling test next to the empty-string case, not a combined test.

### 12. TypeScript Types Must Mirror Backend Resources Exactly — Including Field Renames

`src/types/[domain].ts` interfaces are **contracts**, not implementation details. They must stay in sync with the corresponding Laravel Resource response. When a backend field is renamed:

1. Update the Resource's `toArray()` key.
2. Update the TypeScript interface in `src/types/`.
3. Update any MSW mock handlers that return that field.
4. Search for all uses of the old field name in components and queries.

**Specific history:** `projects.user_id` was renamed to `projects.created_by` in Phase 1. The `Project` interface in `src/types/project.ts` was missing `created_by` entirely for a period — a component that needed the project author had no type-safe access path. This is a silent contract drift: TypeScript would not error, but the field would be `undefined` at runtime.

**Rule:** When the `CLAUDE.md` memory ledger notes a renamed or added field, the TypeScript interface update is not optional — it is part of the same atomic change.

### 13. Multi-Consumer Constants Belong in `src/lib/constants.ts`

When the same constant value (string, Set, array) is used in two or more source files, it must live in `src/lib/constants.ts` as a named export — never duplicated inline.

**Why this matters:** Inline copies can silently diverge. A concrete example: `BODY_METHODS = new Set(['POST', 'PUT', 'PATCH'])` was initially defined separately in `RequestPanel.tsx` (controls the Body tab), `BodyEditor.tsx` (controls whether the textarea renders), and `useRequestExecution.ts` (controls whether the body is attached to the fetch and `Content-Type` is set). A future change adding `HEAD` to one file but missing the others would desync the UI from the actual request behaviour — the tab might be enabled but the body silently dropped, or vice versa.

```ts
// ✅ Correct — one source of truth in constants.ts
export const BODY_METHODS = new Set<HttpMethod>(['POST', 'PUT', 'PATCH'])

// In consumers:
import { BODY_METHODS } from '@/lib/constants'
```

```ts
// ❌ Wrong — same set copied to three files
// RequestPanel.tsx:   const BODY_METHODS = new Set<HttpMethod>(['POST', 'PUT', 'PATCH'])
// BodyEditor.tsx:     const BODY_METHODS = new Set<HttpMethod>(['POST', 'PUT', 'PATCH'])
// useRequestExecution.ts: const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH'])
```

**Rule:** `src/lib/constants.ts` is the only place a shared constant may be defined. Apply this to sets, string literals, and arrays. The code review checklist must include a `grep` for identical inline literals appearing in more than one file.

### 14. Use `globalThis` Instead of `global` in Tests and Source

`global` is a Node.js-specific identifier. The frontend `tsconfig.app.json` compiles with `"lib": ["ES2023", "DOM"]` — no `@types/node` is included — so TypeScript does not know about `global` and will report a `TS2304: Cannot find name 'global'` error.

The standard replacement is `globalThis`, which is defined by the ES2020 specification and available in every environment the app targets (browser, JSDOM, Node.js test runner):

```ts
// ✅ Correct — works in browser, JSDOM (Vitest), and Node.js; satisfies tsc
const originalFetchGlobalThis = globalThis.fetch
globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'))

try {
  // ... test body ...
} finally {
  globalThis.fetch = originalFetchGlobalThis
}
```

```ts
// ❌ Wrong — tsc errors TS2304 "Cannot find name 'global'"
const originalFetchGlobal = global.fetch
global.fetch = vi.fn().mockRejectedValue(new Error('Network error'))
```

**Rule:** Never write `global.` in any file under `src/`. Use `globalThis.` instead. If an IDE or linter suggests `global`, the suggestion is wrong — `globalThis` is the correct, spec-compliant form.

---

## IDE False Positives — Known Noise to Ignore

The following warnings appear in the IDE (PhpStorm / WebStorm / VS Code without specific plugins) and are **not real errors**. They are documented here so they don't waste future investigation time.

### CSS: Unknown at-rules (`@tailwind`, `@layer`, `@apply`, `@source`)

Tailwind v4 uses CSS-native directives. JetBrains IDEs and VS Code without the **Tailwind CSS IntelliSense** extension flag these as unknown.  
**Fix:** Install the Tailwind CSS IntelliSense plugin / extension. Do not remove or modify `index.css`.

### PHP: `'Mysql' is available starting with 8.4` (database.php)

JetBrains IDE has the project PHP version set to a level that doesn't include the PHP 8.4 `Mysql` enum. The Docker container runs PHP 8.3 with the standard `mysql` PDO driver — no code change needed.  
**Fix:** Set IDE PHP language level to 8.3 in *Preferences → PHP → Language level*.

### PHP: `createToken` / `tokens()` undefined on `\Illuminate\Database\Eloquent\Model`

`AuthService` resolves users through `BaseService::getQuery()` whose return type is `Model`. The IDE doesn't follow Sanctum's `HasApiTokens` trait through the generic type chain. The code is correct.  
**Fix:** A `/** @var \App\Models\User $user */` docblock is already in place directly above the call site — this is the canonical way to narrow the type for static analysis without altering runtime behaviour.

### HTML: "Cannot resolve directory 'src'" in `index.html`

Vite handles module resolution from the project root; the IDE doesn't apply the same resolution rules. Not a runtime issue.

### README.md: Obsolete HTML attributes

The IDE HTML inspector runs on Markdown files and flags HTML embedded in them. Ignore.

### JSON: Unresolved `$schema` in `composer.json`

The IDE cannot fetch the remote Packagist schema URL. The file is valid JSON and `composer validate` passes cleanly.

### markdown files: "Expression expected" annotations

The annotator is running a language-level check (PHP or JS) on a `.md` file due to a misconfigured file-type mapping. Ignore.

### Frontend: "Unused" shadcn/ui component symbols

The IDE's unused-symbol checker doesn't always follow named imports across files. `Button`, `Checkbox`, `Dialog`, `Label`, `Select` etc. are all actively imported in `EndpointFormModal.tsx` and other components. Run the TypeScript build (`npx tsc -b`) to confirm — it reports zero unused-export errors.

---

## Migration Column Ordering: `after()` Must Precede `constrained()`

`ColumnDefinition::after()` is a column modifier and only exists on `ColumnDefinition`, **not** on `ForeignKeyDefinition`. Calling `constrained()` turns the chain from `ColumnDefinition` into `ForeignKeyDefinition`; any `after()` call after that point is only handled at runtime via `Fluent::__call()` (magic attribute storage) and the IDE will flag it as undefined.

```php
// ✅ Correct — after() called while still on ColumnDefinition
$table->foreignUlid('resource_id')
    ->nullable()
    ->after('previous_column')     // ColumnDefinition method
    ->constrained('resources')     // → ForeignKeyDefinition from here
    ->restrictOnDelete();

// ❌ Wrong — after() called on ForeignKeyDefinition (IDE error, runtime lucky)
$table->foreignUlid('resource_id')
    ->nullable()
    ->constrained('resources')
    ->restrictOnDelete()
    ->after('previous_column');    // undefined on ForeignKeyDefinition
```

**Rule:** Always put `->after()` (and other `ColumnDefinition`-only modifiers: `->first()`, `->comment()`, `->default()`, etc.) **before** `->constrained()`.

---

## shadcn/ui CLI Output Path

The `shadcn` CLI can accidentally write generated component files to `frontend/@/components/ui/` (relative to the project root) instead of `frontend/src/components/ui/` if the components alias in `components.json` is misconfigured. If you see a `frontend/@/` directory appear in the repository, delete it — it is a stale duplicate of the files already in `src/components/ui/`.

**Check:** `diff frontend/@/components/ui/<file>.tsx frontend/src/components/ui/<file>.tsx` — if they are identical, delete `frontend/@/` entirely.

---

## React: `setStateInEffect` and `immutability` ESLint Rules (react-hooks v7)

`eslint-plugin-react-hooks` v7 adds two new rules:

| Rule | What it catches |
|---|---|
| `react-hooks/set-state-in-effect` | Calling a state setter synchronously inside a `useEffect` body |
| `react-hooks/immutability` | Accessing a `const` variable inside a `useEffect` before its lexical declaration |

**`immutability`** is a real bug to fix: move all hook declarations (`useXxx()`) **above** the `useEffect` that references them.

**`set-state-in-effect`** is often a false positive for the modal-reset pattern:

```tsx
// This is intentional and safe — setForm doesn't affect 'open' or 'endpoint',
// so there is no infinite loop. Add an eslint-disable comment with a reason.
useEffect(() => {
  if (open) {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(defaultForm(endpoint))   // reset controlled form on open
  }
}, [open, endpoint])
```

Only suppress this rule when you can confirm no circular dependency exists between the setState call and the effect's dependency array.