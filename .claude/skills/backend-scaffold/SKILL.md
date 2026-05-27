# Skill: backend-scaffold

## Purpose

Scaffold a complete, vertical Laravel backend feature slice using a strict bottom-up sequence. Enforces thin controllers, explicit contract-to-persistence mapping, the **ULID identifier strategy**, and prevents premature over-engineering.

## When to Use

* When introducing a new core structural domain concept to the backend (e.g., adding a Project, an Endpoint, a DTO, or a Resource).
* When spinning up a fresh, isolated set of CRUD routes, models, and migrations from scratch.

---

## Architectural Guardrails & Rules

### 1. ID Strategy (Strictly ULIDs)

* All generated tables must use `$table->ulid('id')->primary()`.
* All foreign key columns must use `$table->foreignUlid('parent_id')`.
* All models must incorporate the `Illuminate\Database\Eloquent\Concerns\HasUlids` trait.

### 2. Contract-First Persistence Rules

* **Schema for Clarity:** Design the database structure exclusively to support API contract visibility and retrieval across frontend, mobile, and QA teams.
* **Domain Priority:** Treat DTO layouts and Resource definitions as first-class domain concepts, keeping field metadata queryable, stable, and highly extensible.
* **No Premature Normalization:** Avoid complex polymorphic or highly fragmented table splits that degrade query readability or make the backend hard to reason about.

### 3. Controller Scope Rules

* **Controllers MUST NOT:** Execute external HTTP requests, proxy third-party APIs, orchestrate runtime calculations, or handle concurrency/stress-testing logic.
* **Controllers MUST:** Purely validate input payloads, delegate persistence to simple models or isolated action classes, and return explicit API Resources.

### 4. Service Extraction Thresholds

To prevent file bloat or oversized controllers, evaluate logic strictly:

* **Do NOT extract a Service/Action if:** The logic is simple CRUD, takes under 15–20 lines of total execution code, and requires no multi-row database transactions. Keep it inside the controller.
* **EXTRACT a Service/Action when:** Real business rules appear, multiple models interact across complex boundaries, DB transactions (`DB::transaction`) become necessary, or a reusable workflow emerges.

### 5. Contract Testing Philosophy

Do not write shallow tests that assert status codes alone. Automated feature tests must verify:

* Database persistence accuracy and foreign key cascading.
* Resource inheritance structural correctness (e.g., child contracts successfully inheriting base elements).
* Nullable vs. omitted field serialization semantics.
* Backed Enum serialization consistency and explicit array key integrity.

### 6. Anti-Overengineering Rules (Zero Astronautics)

Claude is absolutely forbidden from introducing speculative architecture layers. **Do NOT implement or create directories for:**

* Repositories or Query Interfaces
* Abstract Factories or Strategy patterns
* Event Sourcing or CQRS
* Plugin/Extension architectures
* Generic schema parsing engines or premature abstraction systems

---

## Output Format & Structural Sequencing

Present the scaffolding execution plan following this exact bottom-up pattern, pausing for verification before code generation:

```markdown
## Scaffold Plan: [Feature/Domain Name]

### 1. Database Migration & Enum
- **Path:** `database/migrations/xxxx_xx_xx_xxxxxx_create_endpoints_table.php`
- **Path:** `app/Enums/HttpMethod.php`
- **Safety Check:** Confirmed no destructive drops or renames. Relies solely on additive modifications.
- **ULIDs:** Configured for primary and relational foreign keys.

### 2. Eloquent Model
- **Path:** `app/Models/Endpoint.php`
- **Casting:** Maps string columns explicitly to the `HttpMethod` Backed Enum. Includes `HasUlids` trait.

### 3. Validation Layer (Form Requests)
- **Path:** `app/Http/Requests/StoreEndpointRequest.php`
- **Path:** `app/Http/Requests/UpdateEndpointRequest.php`

### 4. API Presentation Layer (Resource)
- **Path:** `app/Http/Resources/EndpointResource.php`
- **Explicitness:** Array keys are completely hardcoded and mapped line-by-line; no `toArray()` leaks.

### 5. Controller Layer & Routing
- **Path:** `app/Http/Controllers/EndpointController.php`
- **Service Extraction:** 🛑 No. Logic is direct database persistence under 15 lines. Service layer skipped.
- **Route Registration:** Appended explicitly to `routes/api.php` within the Sanctum middleware group.

### 6. Contract Verification Test
- **Path:** `tests/Feature/Http/Controllers/EndpointControllerTest.php`
- **Assertive Boundary:** Targets 201 happy-path contract arrays, 401 unauthenticated drops, 403 authorization cross-tenant exploits, and 422 validation type mismatches.

```

---

## Pre-Flight Scaffolding Checklist

Claude must evaluate and check every item before declaring a backend scaffold plan ready for user review:

* `[ ]` **Phase Gate Verified:** The target models match the active deliverables specified in the current phase of the roadmap.
* `[ ]` **Bottom-Up Order Enforced:** The sequence initiates at the schema migration layer and works up to the presentation/route layer.
* `[ ]` **ULID Dominated:** Primary keys and structural foreign relationships utilize strict ULID syntax.
* `[ ]` **String Enums:** No database-level Enums are declared; text columns map to application-level Backed Enums.
* `[ ]` **Explicit Fillable:** Models completely discard blanket `$guarded = []` in favor of an explicit whitelist array.
* `[ ]` **Clean Controllers:** Controllers are thin, handling inputs and formatting outputs while leaving the core heavy lifting to specific Models or Service Actions.
* `[ ]` **Deep Contract Assertions:** Feature tests look past the raw `200/201` HTTP status codes to dissect data types and null keys inside the JSON response.
* `[ ]` **Zero Astronautics:** No repositories, abstract decorators, mock engines, or speculative hooks are introduced. Code is direct, maintainable, and readable.