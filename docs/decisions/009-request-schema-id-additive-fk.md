# ADR 009 — Additive FK: `endpoints.request_schema_id`

**Status:** Accepted  
**Date:** 2026-06-22  
**Phase:** 5.6

---

## Context

The New Endpoint modal exposed a **Response Resource** selector (`resource_id`) but had no equivalent field for the **Request Schema (DTO)**. Users had to create an endpoint, navigate to its Contract tab, and create the DTO there — an asymmetric workflow.

The existing DTO architecture uses `request_dtos.endpoint_id` (1:1, endpoint-owned via `HasOne`). There was no mechanism to link a pre-existing DTO to an endpoint at creation time, nor to list all DTOs across a project.

## Decision

Add a nullable `request_schema_id` ULID FK to the `endpoints` table pointing to `request_dtos.id`, with `nullOnDelete` cascade. This creates a **second, additive relationship path**:

- `Endpoint::requestDTO()` — `HasOne RequestDTO` via `request_dtos.endpoint_id` (existing, unchanged)
- `Endpoint::requestSchema()` — `BelongsTo RequestDTO` via `endpoints.request_schema_id` (new)

The `requestSchema` relationship is what the modal populates. The existing `requestDTO` relationship (used by the Contract tab DTO manager) was unaffected as of this ADR — see Phase 5.13 addendum below for the read-path change that followed.

A new `GET /projects/{project}/dtos` route was added to `RequestDTOController::indexForProject`, returning all DTOs for a project with their endpoint context (name, method, path) for display in the combobox. Membership is enforced via `abort_unless` before querying — non-members receive 404 (hide-existence pattern).

## Consequences

- The `endpoints` table now has two nullable FK paths to `request_dtos`. This is intentional and additive — no breaking change to the existing `endpoint_id` cardinality.
- `EndpointResource` now includes `request_schema_id` in all responses.
- Cross-tenant validation added to both `validateBeforeCreate` and `validateBeforeUpdate` in `EndpointService` — the provided DTO must belong to an endpoint within the same project.
- `+ Create new…` inline DTO creation from the modal is deferred; the combobox only lists existing project DTOs in Phase 5.6.

## Addendum (Phase 5.13)

`request_schema_id` was settable and persisted since this ADR but never read: `RequestDTOService::findForEndpoint` only ever resolved the owned `requestDTO` relation, so a selected `requestSchema` never surfaced in the Contract tab or Run tab's DTO card. Phase 5.13 closed the gap — `findForEndpoint` now resolves `requestSchema` first, falling back to the owned `requestDTO` when `request_schema_id` is null. No schema or relationship change; read-path only.
