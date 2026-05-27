# Backend Rules

# Controller Philosophy

Controllers orchestrate only.

Allowed:
- authorization
- validation interception
- DTO creation
- service invocation
- resource return

Forbidden:
- inline queries
- model access
- business logic
- state branching

All controllers extend:

```text
BaseController
````

---

# DTO Rules

DTOs are the typed boundary between HTTP and services.

Path:

```text
Controller → DTO → Service → Model
```

Forbidden:

```text
Controller → Model
FormRequest → Model
Controller → Service(raw array)
```

---

# DTO Naming

| Domain           | DTO               |
|------------------|-------------------|
| Project          | ProjectDTO        |
| Endpoint         | EndpointDTO       |
| Resource         | ResourceDTO       |
| RequestDTO model | EndpointSchemaDTO |
| Field            | FieldDTO          |

---

# DTO Behavior

* One DTO per domain
* Same DTO for create/update
* DTO tracks provided keys
* Explicit null preserved
* Missing keys excluded

Core methods:

* `fromArray()`
* `toArray()`
* `toFilteredArray()`
* `toArrayExcept()`
* `validate()`

---

# Service Layer

Services are the only layer allowed to touch Eloquent.

Every domain has exactly one service.

All services extend:

```text
BaseService
```

---

# BaseService Contract

Required:

```php
public function getModel(): Model
```

Shared helpers:

* `getQuery()`
* `find()`

---

# Service Rules

Validation lives in services.

Methods:

* `validateBeforeCreate()`
* `validateBeforeUpdate()`

Use:

* `Validator`
* `Rule::exists`
* `Rule::unique`

Avoid manual existence queries unless impossible with Rule objects.

---

# No Static Model Access

Forbidden:

```php
User::where(...)
Project::create(...)
```

Required:

```php
$this->getQuery()->where(...)
$this->getQuery()->create(...)
```

Cross-domain queries must go through injected services.

---

# Constructor Injection

All injected dependencies:

* `private readonly`
* full descriptive names
* no aliases

Correct:

```php
private readonly ProjectService $projectService
```

Wrong:

```php
private readonly ProjectService $projects
```

---

# Routing Rules

Use `Route::apiResource()` whenever possible.

Use shallow nesting:

```php
Route::apiResource('projects.endpoints', EndpointController::class)
    ->shallow();
```

Singleton resources remain explicit routes.

---

# Authentication

* Sanctum only
* Bearer token only
* No cookies/sessions

Login requires:

* `device_name`

Behavior:

* revoke token for same device
* preserve other devices

Tokens:

* explicit `expires_at`
* never null

---

# Thin Backend Philosophy

Backend stores:

* contracts
* metadata
* auth
* orchestration

Backend does NOT proxy runtime API requests.

---

# Action Extraction Threshold

Keep logic in services unless:

* multi-model transactions
* complex orchestration
* large business workflows

Then extract:

```text
CreateXAction
```

---

# Phase Discipline

Do not implement future-phase systems early.

Forbidden early:

* runtime execution engine
* websocket sync
* collaboration
* concurrency orchestration
* environment interpolation

````