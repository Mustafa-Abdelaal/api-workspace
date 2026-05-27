# /plan-feature

You are executing the `project-planning` skill. Your job is to produce a bottom-up implementation blueprint before a single line of code is written. Do NOT generate any application code during this command.

## Step 1 — Load Context

Read these files in full before doing anything else:
- `CLAUDE.md` — active phase, ledger entries, coding standards
- `docs/phase-1.md` — current DOD checklist and scope boundaries
- `docs/architecture-notes.md` — naming conventions, guardrails, anti-patterns

## Step 2 — Phase Gate Check

Verify the requested work belongs to the **current** phase. If it primarily belongs to a future phase, stop immediately and tell the developer which phase owns it.

The feature to plan: **$ARGUMENTS**

## Step 3 — Produce the Bottom-Up Blueprint

Plan tasks in this exact sequence — never reorder:

1. **Database Schema & Migrations** — ULID primary keys, foreign keys with `cascadeOnDelete()`, no `$table->id()`, no `$table->enum()`
2. **Enums & Value Objects** — string-backed PHP Enums for every finite value set
3. **Eloquent Models & Relationships** — `HasUlids` trait, explicit `$fillable`, typed `$casts`, typed relationship return types
4. **Form Requests** — one Store + one Update per resource; `authorize()` must check ownership, not just return `true`
5. **API Resources** — hardcoded explicit key-by-key arrays; `$this->resource->toArray()` is banned
6. **Controllers & Actions** — thin orchestration only; extract to an Action class only when logic exceeds ~15 lines or requires `DB::transaction`
7. **Route Registration** — inside `routes/api.php`, within the `auth:sanctum` middleware group
8. **Feature Tests** — one test class per controller; must cover 201/200 happy path, 401 unauthenticated, 403 cross-user, 422 validation failure
9. **Docs Sync** — identify which DOD checkboxes this satisfies

For each task, state:
- **Create/Modify:** exact file path(s)
- **Details:** relevant constraints, relationships, ULID notes, or service extraction decision

## Step 4 — Identify Risks & Deferrals

State any architectural risks, irreversible decisions, or unclear domain assumptions that need confirmation before coding begins.

List everything explicitly deferred: features pushed to a later phase, edge cases excluded, abstractions intentionally not built.

## Output Format

```
## Plan: [Feature Name]

**Goal Summary:** [One sentence — what is being built and why it matters]
**Current Phase:** Phase 1 — Backend Foundation ✅ In Scope

### 🛠️ Bottom-Up Task Sequence
1. **Database Schema**
   - Create: `database/migrations/YYYY_MM_DD_HHMMSS_create_X_table.php`
   - Details: ...
[continue for all applicable layers]

### 🛑 Risks & Architectural Context
- ...

### ⏳ Deferred Scope
- ...

### 🎯 DOD Items Addressed
- [ ] "..."

**Estimated sub-tasks:** N
```

End with exactly: *Awaiting developer approval. Reply "Approved" or request modifications before any code is written.*
