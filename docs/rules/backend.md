# Backend Rules

## Architecture & Lifecycles Heuristics

* **The Immutable Data Flow:** All HTTP requests must follow a strict, typed pipeline: `Controller → DTO → Service → Model`.
* *Collapses:* Controllers must *only* orchestrate (auth, validation, DTO creation, calling services). No inline queries, model access, state branching, or passing raw arrays. All controllers must extend `BaseController`.


* **The Eloquent Monopoly:** Services are the **only** layer allowed to touch database models.
* *Collapses:* No static model access (e.g., `User::where()`). Internal queries must use `$this->getQuery()`. Cross-domain queries must go through injected services. All services must extend `BaseService` and implement `getModel()`. Services never call `auth()` — the authenticated user is always passed in from the controller.


* **The Lean Backend:** Limit the backend to storing contracts, metadata, auth, and orchestration. It must never proxy runtime API requests or handle speculative, future-phase features (like websockets, runtime engines, or collaboration syncing).
* *Exception (Phase 5.8):* `ProxyController`/`ProxyService` opaquely relay one outbound request for the browser build only, as a CORS escape hatch — see `docs/rules/architecture.md` § Runtime Execution Philosophy for the full rationale and boundary. This is a single, SSRF-guarded, non-domain endpoint, not a general license to proxy runtime traffic.


* **No Speculative Abstractions:** Implement only what the active phase requires. Strictly forbidden: repositories, query interfaces, abstract factories, CQRS, event sourcing, plugin systems, and future-phase extensibility hooks.

---

## DTO & Validation Heuristics

* **Unified Domain Mapping:** Every domain has exactly one DTO using standard naming conventions (`[Domain]DTO`, or `EndpointSchemaDTO` for request models).
* *Collapses:* Use the same DTO for create/update. Track provided keys while preserving explicit nulls and excluding missing keys. Must implement `fromArray()`, `toArray()`, `toFilteredArray()`, `toArrayExcept()`, and `validate()`.


* **Service-Layer Guarding:** Business and database validation lives inside services via `validateBeforeCreate()` and `validateBeforeUpdate()`. Use native `Validator` and `Rule` objects (`exists`, `unique`) instead of writing manual selection queries.

---

## Dependency & Routing Heuristics

* **Explicit Dependency Injection:** Inject all dependencies via `private readonly` using their full, descriptive class names. No short aliasing (e.g., use `$projectService`, never `$projects`).
* **Shallow API Routing:** Default to `Route::apiResource()` with `.shallow()` nesting for multi-entity structures. Explicit routes are reserved exclusively for singleton resources.

---

## Refactoring Thresholds

* **Action Extraction:** Keep business code inside domain services by default. Extract logic out into standalone Action classes (`CreateXAction`) **only** when managing multi-model database transactions, complex cross-domain orchestration, or large business workflows.