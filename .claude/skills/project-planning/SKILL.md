# Skill: project-planning

## Purpose

Plan the technical implementation of a feature or a batch of work before touching a single line of code. Produces an ordered, scoped, bottom-up blueprint with risks identified and explicit tracking of deferred items.

## When to Use

* At the start of a milestone, feature branch, or coding session.
* When a task touches multiple architectural layers (e.g., migrations, models, and controllers).
* When sequencing dependencies across complex, intersecting feature logic.

## Steps & Architecture Rules

### 1. Phase Gate Check

Verify that the requested work perfectly aligns with the current milestone defined in `CLAUDE.md`. If it belongs to a future phase, halt and notify the developer.

### 2. Strict Bottom-Up Sequencing

To prevent broken dependencies and premature abstractions, tasks must always be planned and executed from the database upward. Plans must strictly adhere to this exact sequence:

1. **Schema & Migrations** (Tables, indexes, constraints, ULID setup)
2. **Enums & Value Objects** (Backed Enums, domain definitions)
3. **Models & Relationships** (Eloquent settings, traits, casts, typed relationships)
4. **Validation Layers** (Form Requests, rules, authorization overrides)
5. **API Resources** (Explicit array serialization layouts, no contract drift)
6. **Controllers & Core Actions** (Thin layer orchestration, business logic isolation)
7. **Routing** (RESTful declarations inside `routes/api.php`)
8. **Automated Tests** (Feature tests, response mapping, unauthorized 403 paths)
9. **Documentation Sync** (DOD checklist tracking, targeted updates, ADR logging via `docs-sync`)

### 3. Delimiting Scope & Tracking Deferrals

Isolate what is **not** being built right now. Explicitly separate edge cases or advanced features that could derail the immediate focus of the current development phase.

### 4. Present for Approval

Output the structured execution layout and pause. Wait for explicit developer verification before generating code artifacts.

---

## Output Format

```markdown
## Plan: [Feature Name Implementation Blueprint]

**Goal Summary:** [One-sentence explanation of what is being built and why it matters to the core API workspace.]
**Current Phase:** [e.g., Phase 1 — Backend Foundation] ✅ In Scope

### 🛠️ Strict Bottom-Up Task Sequence

1. **Database Schema**
   - **Create:** `database/migrations/xxxx_xx_xx_xxxxxx_create_endpoints_table.php`
   - **Details:** Uses ULIDs as primary keys. Explicit foreign keys back to projects.

2. **Domain Enums**
   - **Create:** `app/Enums/HttpMethod.php` (Backed Enum for GET, POST, PUT, DELETE, PATCH).

3. **Eloquent Models**
   - **Create:** `app/Models/Endpoint.php`
   - **Details:** Implements `HasUlids` trait, configures explicit `$fillable` array, sets up `$casts` for `HttpMethod`, and types the `: BelongsTo` relationship to Project.

4. **Validation Requests**
   - **Create:** `app/Http/Requests/StoreEndpointRequest.php`
   - **Create:** `app/Http/Requests/UpdateEndpointRequest.php`
   - **Details:** Overrides `authorize()` to validate project-level ownership (prevents 403 cross-tenant leaks).

5. **API Presentation Resources**
   - **Create:** `app/Http/Resources/EndpointResource.php`
   - **Details:** Implements hardcoded explicit array keys mapping perfectly to the API contract.

6. **Controllers & Actions**
   - **Create:** `app/Http/Controllers/EndpointController.php`

7. **Routing**
   - **Modify:** `routes/api.php` (Registers targeted RESTful routes bound to Project scopes).

8. **Automated Testing**
   - **Create:** `tests/Feature/EndpointControllerTest.php`
   - **Coverage:** Happy paths, validation exception structures (422), and cross-user theft attempts (403).

### 🛑 Risks & Architectural Context
- **Risk:** URL parameters require normalization. We must verify if paths are parsed with or without leading slashes.
- **Dependency:** Must run migrations locally before executing controller logic tests.

### ⏳ Deferred Scope & Boundary Tracking
- **Intentionally Postponed:** Bulk configuration JSON imports are deferred until Phase 2.
- **Edge Cases Excluded:** Automatic URL variable extraction using regex patterns is out of scope for this task.

### 🎯 Milestone DOD Items Addressed
- [ ] "Endpoints persist correctly in MySQL"
- [ ] "APIs are stable for frontend integration"

**Estimated Atomic Sub-tasks:** 8  
*Awaiting developer verification. Reply with "Approved" or make modifications to begin.*

```