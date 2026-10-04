# ADR 030 — Endpoint Response Shape: One Resource, Described at the Endpoint

**Status:** Accepted (see *Confirmation*). Amends ADR 028 §4 *Response* and *Resources* (inline envelopes no longer generate a Resource per endpoint).
**Date:** 2026-10-04
**Phase:** 8 (Track F)

---

## Context

A Resource describes one backend `JsonResource`. A Laravel endpoint rarely returns it bare: a paginated list is `{ data: UserResource[], links, meta }`, a single resource is usually `{ data: UserResource }`, and some endpoints add a few keys of their own to the resource. Today the only way to model any of that is a Resource per endpoint ("Users search Response" with `data`, `links`, `meta` fields), and the OpenAPI importer generates exactly that for every envelope. `links` and `meta` are the same on every paginated endpoint, so those Resources are noise, and the Resource list stops looking like the backend's own resources.

On 2026-10-04 the user asked for the endpoint to say *how* the resource is returned, and for postboy resources to be the same as the backend's.

## Decision

### 1. The endpoint states the shape; the Resource stays the bare resource

`endpoints` gains two columns (additive, Rule 10):

| Column | Values | Meaning |
| :--- | :--- | :--- |
| `response_shape` | `single` (default) · `list` · `paginated` | One resource object, an array of them, or a Laravel length-aware paginator response |
| `response_wrapped` | boolean, default `true` | Whether the resource (or the list) sits under a `data` key |

`resource_id` stays the *bare* resource. The effective response body is derived:

| shape | wrapped | body |
| :--- | :--- | :--- |
| `single` | true | `{ data: Resource }` |
| `single` | false | `Resource` |
| `list` | true | `{ data: Resource[] }` |
| `list` | false | `Resource[]` |
| `paginated` | (ignored) | `{ data: Resource[], links, meta }` |

`paginated` always has `data`: Laravel keeps the key on paginator responses even after `JsonResource::withoutWrapping()`. `wrapped` defaults to `true` because that is Laravel's default; a backend can turn it off globally (`withoutWrapping`) or per class (`$wrap = null`), which is why it is a flag and not fixed. The paginator's `links` (`first`, `last`, `prev`, `next`) and `meta` (`current_page`, `from`, `last_page`, `links[]`, `path`, `per_page`, `to`, `total`) are built-in, fixed fields known to the client; they are not Resources and are not stored. Simple and cursor paginators, which differ, aren't modeled.

**Existing endpoints keep what they mean today.** Until now `resource_id` described the whole body, so the migration sets `response_wrapped = false` on every endpoint that already has a `resource_id` (their shape stays `single`; a hand-made envelope Resource keeps validating as it did). New endpoints get the default. Flows that infer a Resource *from an actual response body* (the Postman importer, Create Resource from Body) describe the whole body and send `response_wrapped: false`.

### 2. Extra fields belong to the endpoint

Keys an endpoint returns beside its resource are the endpoint's own fields ("UserResource plus `pharmacy_name`", `success` and `message` next to `data`): `fields` gains `Endpoint` as a third `fieldable` type, next to `Resource` and `RequestDTO`, exactly as a request DTO's fields belong to its endpoint. They sit **at the root of the response body** — beside `data` (and `links` and `meta`) when wrapped, which is Laravel's `->additional()`, and merged into the resource object when it isn't, since the root is then the resource itself. The first real PMS payload showed this is the common case: 10 of the 12 envelopes it needed a generated Resource for were `data` plus a few keys of their own. Keys *inside* the resource (`data.token`) are not modeled. Extras behave the same whether imported or made by hand (the user's call): the same field editor, the same validation as other fields, nested-resource links allowed. A list that isn't wrapped has no object to carry extras, so its extra fields are not shown or checked.

API: `GET`/`POST` `endpoints/{endpoint}/response-fields` and `POST …/batch` (4-tier covered, edit rights per ADR 025), then the existing `fields/{field}` routes. `FieldResource.fieldable_type` gains `endpoint`. A Resource used by an endpoint's extra field can't be deleted, as for any field.

### 3. The importer maps envelopes onto the shape

For the first 2xx response, after the existing schema resolution (ADR 028 §4):

- A root `$ref` / array of `$ref` → `single`/`list`, not wrapped (unchanged `resource_id` rule). A root `allOf: [$ref, {properties}]` is the same with the extra properties as the endpoint's fields.
- An object whose `data` is a linkable component or an array of one → `single`/`list`, wrapped. `data` plus `links` and `meta`, where `links.first` or `meta.current_page` is there and `data` is a list → `paginated`. Every other root key is an extra field.
- Anything else, including a `data` that is not a resource and keys inside `data` next to the resource, still generates a `"<name> Response"` Resource, as ADR 028 says.

Shape, wrapped flag and extra fields are contract: rewritten whenever the endpoint is `changed` (the hash already covers the response schema). Endpoints already imported keep their generated envelope Resources until their contract changes or the project is imported afresh; when a changed endpoint moves to the bare Resource, its old generated `response:` Resource stays in the project, unreferenced, for the user to delete (Resources are never deleted by an import, ADR 028 §4).

### 4. Everything that reads the response contract reads the derived body

The client builds one "effective response contract" per endpoint (root fields, built-in paginator fields, extras merged into the resource's fields) and gives it to the drift validator, the contract view, the contract health badge, the summary card, the token-path picker and the scenario step card, instead of each reading `resource_id` and assuming the root is the resource. The contract view shows the shape and a readable outline (Rule 13). The scenario `schema` assertion takes the same root when its Resource is the bound endpoint's own (any other Resource is checked at the body's root). An Example's `contract_snapshot` gains an optional `response` half (`shape`, `wrapped`, `extra` name/type pairs; additive request validation), compared for staleness only when both the snapshot and the endpoint have one, and the project Contract Health rows count the extra fields and name the shape.

## Slices

1. Backend: columns, model, DTO, resource, endpoint-owned fields and their routes, duplication, importer detection (this ADR §1–§3).
2. Frontend core: types, MSW, the effective-contract helper, the readers in §4.
3. Frontend editing: shape and wrapped controls, the extra-fields editor, body-inferring flows sending `response_wrapped: false`; handbook.

## Confirmation

The user chose the direction on 2026-10-04 (resources match the backend's; paginated as an option that expects `links` and `meta`; endpoint-level inline extra fields; a `list` shape; extras the same imported or by hand) and, asked whether `data` wrapping can vary, confirmed it should be a flag defaulting to Laravel's common case. The column names, the `paginated`-ignores-`wrapped` rule, the migration backfill and the merge-into-the-resource placement of extras are the agent's choices under CLAUDE.md §1a.
