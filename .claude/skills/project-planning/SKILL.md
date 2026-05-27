# Skill: project-planning

## Purpose
Determine the next logical feature slice from project docs and generate a strict, bottom-up technical blueprint. Designed for rapid, low-intervention chains (`plan` -> `execute` -> `review`).

## When to Use
* When explicitly requested by the developer.
* **[Autonomous Trigger]:** When the developer provides empty/minimal input (e.g., "next", "plan", "go"), or simply asks what to do next.

---

## 🧭 Autonomy Protocol (If No Task Specified)
If the developer provides no specific task, immediately execute these mental checks without writing them down:
1. Open `CLAUDE.md` and look for the active phase file reference (e.g., `docs/phase-1.md`).
2. Scan the Definition of Done (DOD) or task checklist in that phase file.
3. Identify the **first uncompleted item** that has no broken dependencies.
4. Extract the **smallest viable slice** of that item that can be built and tested atomically.
5. Adopt this slice as the target task and proceed to the filters below.

---

## 🛑 Pre-Flight Decision Filters
Before generating the blueprint, evaluate the target task against these boundaries. **If a filter fails, STOP immediately and ask the developer for input.**

1. **Phase Alignment:** Does this task strictly belong to the current active phase? (Prevent future-phase leakage).
2. **Architecture Guardrails:** Does this introduce forbidden elements? (No premature abstractions, unrequested runtime infrastructure, or speculative tools).
3. **Scope Minimization:** Is this the absolute leanest version of this feature that satisfies the immediate DOD item? (Defer all non-essential edge cases).

---

## 🛠️ Execution Protocol (Strict Bottom-Up)
If filters pass, immediately output a concise implementation plan following this exact database-upward sequence. Skip all conversational intro text.

1. **Schema & Migrations:** Tables, foreign keys, ULIDs, indexes, constraints.
2. **Enums & Value Objects:** Backed enums, domain definitions.
3. **Models & Relationships:** Eloquent settings, fillable, casts, typed relations.
4. **Validation Layers:** Form Requests, authorization/ownership overrides.
5. **API Resources:** Hardcoded explicit array keys (Contract-First mapping).
6. **Controllers & Actions:** Thin controllers, isolated core business logic.
7. **Routing:** RESTful declarations in `routes/api.php`.
8. **Automated Tests:** Feature tests (Happy path, 422 validation, 403 leaks).
9. **Doc Sync:** Targeted updates to DOD checklists or ADR logs.

---

## Output Format
Provide *only* the following Markdown block. Do not restate, classify, or summarize your reasoning steps.

```markdown
## Blueprint: [Feature Name]
**Source:** Derived autonomously from `docs/phase-*.md` *(Omit line if user provided the task)*
**Current Phase:** [Active Phase] | **Status:** Validated & In Scope

### 📋 Bottom-Up Task Sequence
1. **Database Schema:** `database/migrations/xxxx_xx_xx_xxxxxx_...` -> [Tight summary of tables/keys]
2. **Domain Enums:** `app/Enums/...` -> [List enums]
3. **Eloquent Models:** `app/Models/...` -> [Traits, casts, relationships]
4. **Validation Requests:** `app/Http/Requests/...` -> [Ownership checks to prevent cross-tenant leaks]
5. **API Resources:** `app/Http/Resources/...` -> [Explicit contract mapping]
6. **Controllers:** `app/Http/Controllers/...` -> [Action orchestration]
7. **Routing:** `routes/api.php` -> [RESTful endpoints]
8. **Automated Testing:** `tests/Feature/...` -> [List coverage: happy, 422, 403]
9. **Doc Sync:** Update Phase checklist.

### 🛑 Boundary Tracking (Deferred Scope)
* **Out of Scope Now:** [List 1-2 items intentionally postponed to protect the phase boundary]

*Awaiting verification. Reply with "Approved" or modifications to begin.*
```