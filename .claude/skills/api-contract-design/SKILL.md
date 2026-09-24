---
name: api-contract-design
description: Design or audit a request DTO / response Resource contract in this repo — field tables, nullability, single-level Resource inheritance, additive-only stability. Use before adding or changing any public API field or endpoint shape.
---

# Skill: api-contract-design

## When to Use
Defining or auditing request DTO / response Resource schemas. Establishing single-inheritance between Resources. Modifying a public API interface.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. Rules in these files are authoritative and override any inline guidance in this skill.

- `docs/rules/architecture.md` — ULID strategy, response shape, contract stability, domain model
- `docs/rules/naming.md` — DTO and Resource naming conventions

## Minimum Rules (fallback if files unavailable)
- Contracts are semantic specifications, not ORM reflections
- Resource inheritance: single-level only; max depth = 1
- No breaking renames, removals, or nullability changes on existing fields
- All PKs/FKs are ULIDs; examples must use ULID format, not plain strings
- Identical data concepts use identical naming across the entire system

## Execution Steps
1. State the target endpoint and whether it inherits from a parent contract.
2. Draft/evaluate fields using the schema tables below.
3. Verify stability (additive only) and frontend consumption (nesting ≤ 2, readable enums, consistent naming).
4. Issue a verdict with bullet justifications.

## Gotchas
- `parent_id` and FK examples must be ULID-formatted, not plain strings
- Array payload fields require an explicit child object sub-schema layout
- Computed fields require a `Computation Note` stating the derivation expression
- No loose `data` wrappers around response payloads

## Output Format

### API Contract: [Endpoint Action]

**Context:** `[METHOD] /api/[path]` · DTO: `[Name]` · Resource: `[Name]` · Inherits: `[Parent or none]`

**Request DTO**
| Field | Type | Required | Nullable | Example |
|:------|:-----|:---------|:---------|:--------|

**Response Resource**
| Field | Type | Nullable | Computed | Inherited From | Example |
|:------|:-----|:---------|:---------|:---------------|:--------|

- **Stability:** [Pass/Fail — additive only, no ambiguous wrappers]
- **Frontend:** [Pass/Fail — nesting ≤ 2 levels, readable enum strings, consistent naming]

**Verdict:** APPROVED / APPROVED WITH CONCERNS / REQUIRES REVISION
- [Bullet justifications]
