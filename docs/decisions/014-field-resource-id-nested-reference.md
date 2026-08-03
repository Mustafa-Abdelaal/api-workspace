# ADR 014 — `fields.resource_id`: Nested Resource References

**Status:** Accepted
**Date:** 2026-08-02
**Phase:** 5.12 (Track 7.5.1 / 7.5.2)

---

## Context

`ExtractResourceDialog` could only extract a single flat Resource from the top level of a JSON response — nested objects and arrays-of-objects were detected (`inferJsonTypes`'s `skipped` list) but permanently greyed out with no way to model them at all, because there was no data-model concept of "this field's shape is defined by another Resource." `Resource.parent_id` is a single-parent *inheritance* link between whole resources (`BuyerResource extends UserResource`), not a per-field nesting relationship, and cannot represent shapes like `LoginResource.user → UserResource`, `UserResource.role → RoleResource`, `LoginResource.permissions[] → PermissionResource`.

## Decision

Add a nullable `resource_id` ULID FK on `fields` (migration `2026_08_02_000001_add_resource_id_to_fields_table.php`, `nullOnDelete`), with a new `Field::resource(): BelongsTo`.

Semantics:
- `type === 'object'` + `resource_id` set → the field's value shape is defined by that Resource's own field list.
- `type === 'array'` + `resource_id` set → the field's value is an array whose items each match that Resource's field list.
- `type` is `'array'`/`'object'` but `resource_id` is **null** → unchanged, opaque/untyped, exactly as before. Backward compatible — these enum values already existed, just hidden from the manual type-picker.

Validation is enforced at the service layer (`FieldService::assertValidResourceReference`), mirroring the existing project-scoped pattern already used for `Resource.parent_id` in `ResourceService::validateBeforeCreate`:
1. A field cannot reference the resource that directly contains it (self-reference guard — this is the *minimal* cycle guard called for; a full cycle-detection graph validator across arbitrary depth is explicitly out of scope).
2. The referenced resource must belong to the same project as the field's own container resource (`exists:resources,id` in the Form Requests only checks global existence, not tenant scope — the service adds the project-scoped check).

The frontend's `ExtractResourceDialog` was rewritten from a flat single-resource checklist into a recursive tree walker (`inferJsonTree`, extending — not replacing — `inferJsonTypes`) supporting a single guided session: browse the full response tree, extract any object/array-of-object branch into a named Resource at arbitrary depth, with creation enforced bottom-up (a branch's own nested branches must be resolved — extracted or explicitly left opaque — before that branch itself can be extracted, since a parent's field payload needs the child's already-created `resource_id`). A new `useCreateResourceWithOwnFields` hook creates a resource + its fields without wiring it into the endpoint's `resource_id` (that wiring is reserved for the root resource, via the existing `useCreateResourceWithFields`). No new backend endpoint was introduced — the client sequences existing single-resource create calls.

## Consequences

- `FieldResource`, `FieldDTO`, `CreateFieldPayload`/`UpdateFieldPayload`, and `Field` (frontend) all gained an additive `resource_id` key — no existing keys changed.
- A branch the user never drills into (or explicitly leaves opaque) is simply excluded from its parent's created field list — identical to today's pre-extraction "skipped" behavior. This feature is additive, not a forced full-tree walk.
- Contract-view rendering of nested resource links (`role → RoleResource` instead of a bare `object` badge) and `driftValidator`/`useDriftValidation` recursive shape-checking against nested resources are **not** part of this change — sequenced as their own follow-up (Track 7.5.3) so a partial state (extraction works, drift-checking doesn't yet understand nesting) is a labeled intermediate state, not a surprise gap.
- Re-syncing an already-extracted nested resource's shape against a later/changed response, and orphaned child resources from an abandoned mid-session extraction, are both accepted, unaddressed edge cases (matching `docs/phase-5.12.md`'s stated scope boundaries for this track).
