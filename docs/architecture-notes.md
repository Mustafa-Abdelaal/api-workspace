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

| Concept | Convention | Example |
| --- | --- | --- |
| **Controller** | `[Domain]Controller` | `ProjectController` |
| **Form Request** | `[Action][Domain]Request` | `StoreProjectRequest` |
| **API Resource** | `[Domain]Resource` | `EndpointResource` |
| **Action Service** | `[Action][Domain]Action` | `CreateProjectAction` |
| **Model** | `PascalCase` (Singular) | `RequestDTO` |
| **Migration** | `snake_case` (Plural Table) | `create_projects_table` (Primary keys use **ULIDs**) |
| **Enum** | `PascalCase` | `HttpMethod`, `AuthType` |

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

## Testing Strategy

* **Feature Dominance:** Prioritize end-to-end Feature tests over abstract Unit tests. All tests must hit a real database instance.
* **Isolation Reset:** Incorporate Laravel's native `RefreshDatabase` trait to wipe state between runs.
* **Zero Service Mocking:** Do not mock core application service classes or internal business layers.
* **Coverage Triad:** Every custom endpoint requires test coverage asserting: the Happy Path, Authentication Failure (401), Access Violation (403), and Input Validation Exceptions (422).