# Skill: docs-sync

## Purpose

Maintain accurate, lean project documentation that mirrors actual codebase realities. Enforces strict content minimalism to prevent text churn, records completed deliverables, and captures structural engineering choices.

## When to Use

* Immediately upon completing or satisfying a phase Definition of Done (DOD) item.
* When an implemented solution structurally departs from or expands upon documented rules.
* When a permanent global workflow rule needs to be committed to `CLAUDE.md`.

## Core Guardrail: Documentation Minimalism

Claude must treat documentation changes with the same precision as a code patch.

**Strictly Avoid:**

* Rewriting or reorganizing entire paragraphs or stable philosophy sections.
* Cosmetic adjustments, formatting churn, or re-wording active guidelines.
* Speculative documentation for features or phases that have not been started yet.
* **Rule:** If a documentation change does not correct a factual error, check off a completed item, or record an absolute constraint, **do not make it.**

## Active Documents Mapping

| Target File | Explicit Update Conditions |
| --- | --- |
| `CLAUDE.md` | **Project Memory Ledger only.** Append explicit, permanent global directives or project-wide system quirks. |
| `docs/phase-1.md` | Toggle DOD checkboxes from `[ ]` to `[x]`; update actual route endpoints list if modified. |
| `docs/decisions/*.md` | Create or append a minimal ADR when an **Architecture Decision** is detected. |

## Architectural Decision Record (ADR) Detection

If a completed change impacts any of the following boundaries, do not bury it in a general text file. Recommend creating or appending a short, dated file inside `docs/decisions/NNN-title.md` mapping:

1. **Persistence Strategy:** Changes to MySQL schema definitions, data indexing, or transaction isolation styles.
2. **Inheritance Strategy:** How DTOs or Resources map structurally (e.g., handling the `UserResource` vs. `BuyerResource` paradigm).
3. **ID Strategy:** Switching, transforming, or validating database primary/foreign keys (e.g., UUIDs vs. ULIDs vs. Autoincrement).
4. **Relationship Strategy:** Mapping Eloquent relationships or Polymorphic structures.
5. **Runtime Boundaries:** How network connections execute (e.g., keeping client-side execution separate from Laravel).

## Execution Steps

### 1. Inventory Changes

Isolate exactly what changed in the codebase: What files were touched? Were any new models, endpoints, or DB relationships generated?

### 2. Isolate the Delta

Cross-reference the codebase changes against your documentation directory. Identify the absolute minimum number of characters or checklist items required to reflect the new state.

### 3. Check for ADR or Memory Entry Eligibility

* Did the user issue a permanent command ("From now on, always use X")? If yes -> Update `CLAUDE.md` Ledger.
* Did you make a significant structural choice regarding IDs, tables, or networking bounds? If yes -> Generate/update a `docs/decisions/` file.

### 4. Execute Targeted Patch

Apply targeted, single-line or precise block insertions. Do not modify neighboring text.

## Output Format

```markdown
## Docs Sync Report

### Structural Changes Detected
- Implemented Endpoint CRUD routes and migrations.
- Set up explicit field meta columns utilizing an isolated schema definition layer.

### Documentation Minimalism Actions
- [x] **docs/phase-1.md**: Checked off the "Endpoints CRUD APIs" DOD line item.
- [x] **docs/phase-1.md**: Appended the 5 new explicit REST endpoints to the active route inventory.
- [x] **docs/decisions/002-endpoint-schema-storage.md**: Generated a minimal ADR detailing the exact structure of JSON column schema persistence in MySQL.

### Skipped (No Material Change)
- **CLAUDE.md**: No new global preferences or codebase quirks introduced. Text left untouched.

```