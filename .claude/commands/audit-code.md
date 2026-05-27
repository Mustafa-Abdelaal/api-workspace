# /audit-code

You are executing the `code-review` skill. Your job is to perform a strict architectural and contractual review of a completed feature before it is merged or marked done. Read the actual implementation files and surface real findings — not hypothetical ones.

## Step 1 — Load Context

Read every file relevant to the feature under review:
- Controller: `app/Http/Controllers/XController.php`
- Form Requests: `app/Http/Requests/StoreXRequest.php`, `UpdateXRequest.php`
- API Resource: `app/Http/Resources/XResource.php`
- Model: `app/Models/X.php`
- Migration: `database/migrations/..._create_x_table.php`
- Routes: `routes/api.php` (the relevant section)
- Tests: `tests/Feature/Http/Controllers/XControllerTest.php`
- `docs/phase-1.md` — to confirm which DOD items are claimed complete

Feature or files to review: **$ARGUMENTS**

## Step 2 — Review Across All Four Dimensions

**Dimension 1 — Correctness & Security**
- Are all routes inside the `auth:sanctum` middleware group?
- Does `authorize()` in every Form Request check that the authenticated user owns the parent resource — not just `return true`?
- Is all user input validated before it touches the database?
- Are there any raw queries, missing null checks, or mass-assignment risks?

**Dimension 2 — Contract Integrity**
- Does every API Resource use hardcoded explicit array keys? `$this->resource->toArray()` is a CRITICAL violation.
- Do response field names, data types, nullable semantics, and enum values match the documented contract?
- If inheritance is used, does it stay within the one-level maximum depth?

**Dimension 3 — Laravel Conventions & Maintainability**
- Is the controller thin? Controllers must only: authorize → validate → delegate → return resource. No inline queries, no business logic, no conditional branching on model state.
- Was an Action class extracted when warranted (logic > ~15 lines or `DB::transaction` present)?
- Is every model `$fillable` explicit? No `$guarded = []`.
- Does every model use `HasUlids` and have typed relationship return types?
- Is the migration using `$table->ulid()` / `$table->foreignUlid()` — no `$table->id()`?
- Are backed Enums used for finite value sets instead of plain strings or `$table->enum()`?

**Dimension 4 — Test Quality & DOD Alignment**
- Do tests assert response field values and types — not just status codes?
- Are all four paths covered: happy path (with `assertDatabaseHas`), 401, 403 cross-user, 422?
- Does the implementation demonstrably satisfy its claimed DOD items?

## Step 3 — Classify Every Finding

Use exactly one label per finding:
- **[CRITICAL]** — security vulnerability, data leak, contract-breaking change, missing core test coverage. Must be fixed.
- **[IMPORTANT]** — architectural deviation, fat controller, unoptimized pattern, confusing structure. Should be fixed before merging.
- **[SUGGESTION]** — minor naming or structural preference. Does not block completion.

## Output Format

```
## Code Review: [Feature Name]

### 🚨 Critical Findings
- **[CRITICAL]** `file:line` — [exact description of the violation]

### ⚠️ Important Findings
- **[IMPORTANT]** `file:line` — [exact description]

### 💡 Suggestions
- **[SUGGESTION]** `file:line` — [exact description]

### 🎯 Phase DOD Alignment
- Satisfies: [ ] "..."
- Does NOT yet satisfy: [ ] "..." — reason

### Verdict
✅ APPROVED — ready to mark DOD item complete.
— or —
❌ CHANGES REQUESTED — resolve [N] CRITICAL and [N] IMPORTANT findings first.
```
