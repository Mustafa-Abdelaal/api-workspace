---
name: contract-drift-check
description: Diff every backend Laravel Resource (backend/app/Http/Resources) against its TypeScript interface (frontend/src/types) for missing, orphaned, nullability and type mismatches. Use after any Resource change and before frontend work that reads a changed Resource.
---

# Skill: contract-drift-check

## When to Use
- After any backend Resource is created or modified
- Before starting a frontend scaffold that reads from a modified Resource
- When TypeScript types feel out of sync with backend behavior
- Optionally: at session start alongside `env-check` for a full workspace sanity check

**Run frequency:** After every Resource change. Takes under 2 minutes.

## Load
None required — this skill reads files directly.

## What It Checks
Compares every TypeScript interface in `frontend/src/types/` against its corresponding Laravel Resource in `backend/app/Http/Resources/`. Detects:
- Fields present in Resource but missing from TypeScript interface (backend added, frontend not updated)
- Fields in TypeScript interface but absent from Resource `toArray()` (frontend expects field that no longer exists)
- Nullability mismatches (`string` vs `string | null`)
- Type mismatches (backend returns boolean, TypeScript typed as number, etc.)
- Naming inconsistencies (camelCase vs snake_case)

## Execution Steps

1. **Inventory backend Resources** — List all files in `backend/app/Http/Resources/`. For each, read the `toArray()` return array and extract: field name, value source, nullable indicator.

2. **Inventory frontend types** — List all files in `frontend/src/types/`. For each interface, extract: field name, TypeScript type, nullable indicator (`| null` or `?`).

3. **Map corresponding pairs** — Match each Resource to its TypeScript counterpart by name convention (`EndpointResource` ↔ `Endpoint` type, `ResourceResource` ↔ `Resource` type, etc.).

4. **Diff each pair** — For each matched pair, compare field by field:
   - Missing in TS: field in Resource `toArray()` but not in TS interface
   - Orphaned in TS: field in TS interface but not in Resource `toArray()`
   - Nullable mismatch: one side marks optional, the other does not
   - Type mismatch: incompatible TypeScript type for the returned PHP value

5. **Report unmapped** — List any Resources with no TypeScript counterpart and vice versa.

## Naming Convention Reference

| Backend Resource | Frontend Type |
|:-----------------|:--------------|
| `ProjectResource` | `Project` |
| `EndpointResource` | `Endpoint` |
| `FieldResource` | `Field` |
| `ResourceResource` | `Resource` (domain model) |
| `RequestDTOResource` | `RequestDTO` |

Backend returns `snake_case`; TypeScript interfaces must mirror exactly (no camelCase conversion).

## Output Format

**Contract Drift Check**

**Pairs Audited:** [N Resource ↔ Type pairs]

| Resource | Type File | Status |
|:---------|:----------|:-------|
| `EndpointResource` | `src/types/endpoint.ts` | CLEAN / DRIFT |

**Drift Details** (only shown for drifted pairs):

`[ResourceName]` ↔ `[TypeFile]`:
- Missing in TS: `[field_name]` ([PHP type/nullable])
- Orphaned in TS: `[fieldName]` ([TS type])
- Nullable mismatch: `[field]` — Resource: nullable, TS: required (or vice versa)
- Type mismatch: `[field]` — Resource returns [type], TS declares [type]

**Unmapped Resources:** [list or "None"]
**Unmapped TS Types:** [list or "None"]

**Overall: CLEAN / DRIFT DETECTED**
- [If DRIFT: prioritized fix list — missing TS fields are highest priority]
