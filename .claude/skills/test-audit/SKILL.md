# Skill: test-audit

## Purpose

Perform a rigorous security, regression, and contractual analysis of an implemented feature's test suite. Detects data leaks, over-mocking, structural blind spots, and contract drift before code is committed.

## When to Use

* Before marking a Phase Definition of Done (DOD) item complete.
* When an implemented feature works, but the accompanying automated tests feel sparse or surface-level.
* Prior to running a full `code-review` sweep.

## Audit Dimensions & Guardrails

### 1. Happy Path & Database Integrity

* **Full Loop Verification:** Do happy path tests assert the complete execution loop: Request Payload $\rightarrow$ HTTP Response Shape $\rightarrow$ Accurate Database State?
* **State Writes:** Does the test verify that changes actually persisted to MySQL using explicit `assertDatabaseHas()` lookups?

### 2. Contract Validation Coverage (Strict App Rule)

Because this platform is contract-first, passing a raw status code (e.g., `assertStatus(200)`) is insufficient. Test audits must ensure happy path tests strictly verify:

* **Field Presence:** Asserting that every documented response field exists.
* **Data Types:** Validating that strings, booleans, and arrays match the contract definition.
* **Nullable Behavior:** Asserting that absent data keys properly serialize as `null` or are excluded based on schema rules.
* **Nested Resources:** Deeply inspecting nested array structures (e.g., checking that an inherited resource payload resolves accurately).
* **Enum Serialization:** Ensuring backed enums render as their raw string/integer values in the final JSON array.

### 3. Authentication & Access Gateways

* `[ ]` **Unauthenticated (401):** Requesting endpoints without tokens triggers a 401 error.
* `[ ]` **Unauthorized (403):** Authenticated users trying to view, update, or delete another user's/tenant's data structures trigger a 403 error.
* `[ ]` **Authorized (2xx/3xx):** The verified owner can successfully interact with the resource.

### 4. Validation Surface Area

* `[ ]` **Missing Fields:** Omitted required keys trigger a `422 Unprocessable Entity` response.
* `[ ]` **Type Violation:** Sending integers where strings are expected triggers a 422 error.
* `[ ]` **Enum Breach:** Unrecognized values sent to an Enum column trigger a 422 error.

### 5. Regression Risk Review

* **Branching Blindspots:** Identify any untested `if/else`, switch statements, or optional null-coalescing operations in the source controller/action.
* **Implicit Coupling:** Isolate hidden code side-effects (e.g., global events, cross-model listeners).
* **Brittle Prerequisites:** Flag any tests dependent on seed data or specific database record ordering that could fail flakily in CI/CD pipelines.

### 6. Code Anti-Patterns & Test Smells

* `[ ]` **Zero Mocking Banned:** Absolutely no mocking of the database. Use real test databases powered by Laravel's `RefreshDatabase` trait.
* `[ ]` **Shape Strictness:** Asserting specific variable values inside the JSON block, not just a generic structural array blueprint.

---

## Output Format

```markdown
## Test Audit: EndpointController

### 🧪 Target Test Class
- `Tests\Feature\Http\Controllers\EndpointControllerTest`

### 📋 Test Case Inventory
- `test_guest_cannot_view_endpoints_list`
- `test_owner_can_store_valid_endpoint`
- `test_store_validation_fails_on_missing_name`

### 🔍 Critical Coverage Gaps
- **[CRITICAL] Auth Gate:** Missing a cross-tenant 403 exploit test. An authenticated user can currently query the `show` method for an endpoint belonging to a completely different project.
- **[CRITICAL] Contract Integrity:** `test_owner_can_store_valid_endpoint` only tests `assertStatus(201)`. It fails to validate response field data types, nullable behavior, or enum values.

### ⚠️ Regression Risk Analysis
- **Untested Logic Branch:** `EndpointController@index` has an optional query-string filter (`?method=`). No test currently passes a method parameter to verify sorting behavior.
- **State Coupling:** Tests rely on sequential auto-generation of records instead of explicitly specifying associated parent model IDs.

### 🦨 Detected Test Smells
- `[x] Zero-Mocking Enforced:** Using real database layers via migrations. No architectural mocks detected.
- `[⚠️] Brittle Assertions:** Response assertions are checking exact array indexing order rather than using robust, key-independent JSON structures.

### 🛠️ Remediation Plan
1. **Fix 1:** Implement `test_user_cannot_view_another_users_endpoint` asserting a `403` error.
2. **Fix 2:** Upgrade the storage happy path test using `assertJsonFragment` to explicitly evaluate names, types, and serializations against the contract.
3. **Fix 3:** Add a test covering the `?method=` filter string logic path.

```