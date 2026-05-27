# /verify-tests

You are executing the `test-audit` skill. Your job is to perform a rigorous audit of a feature's existing test suite — detecting security leaks, contract blind spots, and test smells before a DOD item is marked complete.

## Step 1 — Load Context

Read these files before auditing anything:
- The feature test file (e.g., `tests/Feature/Http/Controllers/XControllerTest.php`)
- The corresponding controller (e.g., `app/Http/Controllers/XController.php`)
- The corresponding Form Requests (e.g., `app/Http/Requests/StoreXRequest.php`)
- The corresponding API Resource (e.g., `app/Http/Resources/XResource.php`)
- `docs/phase-1.md` — to confirm which DOD item this test suite covers

Feature or test class to audit: **$ARGUMENTS**

## Step 2 — Run the Target Tests

Execute the tests inside Docker to confirm their current pass/fail state:
```
docker compose exec app php artisan test --filter XControllerTest
```

Report pass count, failure count, and any error output.

## Step 3 — Audit Across All Six Dimensions

Evaluate each dimension and flag gaps:

**1. Happy Path & Database Integrity**
- Does the happy path test assert `assertDatabaseHas()` — not just `assertStatus(201)`?
- Does it verify the full response shape: field names, data types, nullable keys, enum serialization?
- For nested resources, does it inspect the nested array structure?

**2. Authentication & Access Gateways**
- `[ ]` `401 Unauthenticated` — unauthenticated request returns 401, not 200 or 500
- `[ ]` `403 Cross-User` — authenticated user cannot access, modify, or delete another user's resource
- `[ ]` `2xx Authorized` — the verified owner can perform all operations

**3. Validation Surface Area**
- `[ ]` Missing required fields → 422
- `[ ]` Wrong type for a field → 422
- `[ ]` Unrecognized Enum value → 422
- `[ ]` At least one test per required field, not just one combined 422 test

**4. Contract Completeness**
- Are all documented response fields asserted in the happy path test?
- Are nullable fields tested for both their null and non-null serialization?
- Are backed Enum fields asserted as their string value, not their PHP representation?

**5. Regression Blindspots**
- Are there untested `if/else` branches or optional query parameters in the controller?
- Are any tests dependent on record ordering or database insertion order?
- Are there hidden side effects (observers, events, listeners) with no test coverage?

**6. Test Smells**
- `[ ]` No database mocking — `RefreshDatabase` used, real DB only
- `[ ]` No hardcoded auto-increment IDs or index-position assertions
- `[ ]` Assertions target specific key values, not just array structure shapes

## Step 4 — Output the Audit Report

```
## Test Audit: [ControllerName]

### 🧪 Target Test Class
- `Tests\Feature\Http\Controllers\XControllerTest`

### 📋 Existing Test Inventory
- [list every test method found]

### 🔍 Critical Coverage Gaps
- **[CRITICAL]** ...
- **[CRITICAL]** ...

### ⚠️ Regression Risk Analysis
- ...

### 🦨 Detected Test Smells
- [ ] ...

### 🛠️ Remediation Plan
1. [ordered, specific fix instructions]
```

If the audit is clean, state explicitly: *Test suite satisfies the Phase 1 DOD coverage requirements for this controller.*
