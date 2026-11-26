# ADR 028 — Source Sync Simplified: One OpenAPI Importer, Two Ways In

**Status:** Accepted (see *Confirmation*). Partly supersedes ADR 027 (see *What ADR 027 keeps and loses*) and supersedes the parts of `docs/source-sync.md` listed under *What ADR 027 keeps and loses*.
**Date:** 2026-09-30
**Phase:** 8 (Track F)
**Amended by ADR 029 (2026-10-04):** folder placement (path scope + tag), names (method and path) and re-homing of root endpoints. **Amended by ADR 030 (2026-10-04):** the *Response* and *Resources* rules (envelopes link the bare Resource and record the shape; extra keys become endpoint fields). **Amended by ADR 033 (2026-10-08):** an import resets every endpoint the document has by default (`override`, §2–§3); `override: false` keeps the rules below. **Amended by ADR 037 (2026-10-17):** sync deletes for real. An endpoint whose `source_key` is in no current shared contract is permanently deleted (with a 409 safety net), so the "marked, never deleted" rules in §1, §2, §4 and §6 no longer hold. **Amended by ADR 038 (2026-10-17):** in a project with an integration, §3's people-owned parts are a team layer (no OpenAPI import (push or file) writes the team layer after create; only the Postman enrich import does (ADR 038 §6)), and the contract parts are read-only in the UI.

---

## Context

ADR 027 settled Phase 1 of `docs/source-sync.md`, and F1–F3 shipped: `project_integrations`, the owner-managed credentials API and the Integrations tab. Nothing that reads a spec has been built yet (F4–F7 are open).

On 2026-09-30 the user compared the design with the first real payload that PMS produced (`php artisan postboy:sync --output`, 120 operations, 74 components). The user wants Source Sync to be something they **attach to a project once and leave alone**, with no complex logic that needs maintenance. They also want the normal Import to accept an **OpenAPI file**, so a file exported locally can be imported by hand.

The agreed design is heavy for that goal:

- snapshots per integration and environment;
- a normalizer plus a field-level differ that follows `$ref`s;
- warnings computed by Postboy;
- 200-run history with its own UI;
- source-tracked names, descriptions, folders and folder parents;
- a namespace-based folder algorithm with collapse rules and version suffixes, fed by a custom `x-postboy` extension;
- adoption of hand-made endpoints;
- server-enforced read-only guards in five services;
- the Phase 2 environment dimension in every table.

The payload also showed gaps in the agreed mapper:

- `anyOf: [{type: object}, <real shape>]` wrappers, where "first non-null branch" picks the empty one;
- FormRequest schemas under `components.schemas`, which the mapper would have turned into Resources;
- dotted component names such as `App.Http.Requests.Api.V2.UserAttendance.PunchInRequest`;
- mixed types such as `[object, string]`;
- multipart file fields.

The payload also has sender-side bugs that PMS fixes in its own repo:

- `PostboyServiceProvider` isn't registered, so there is no `x-postboy`, no `security: []`, and `tenant` is still declared as a path parameter on 94 operations.
- On 20 paths, Scramble renames the `{tenant}` segment after the controller's first argument (`/{id}/api/v1/customers/{customer}`, `/{status}/api/v1/sync/purchase/{status}/status/{status}`).
- 43 success responses are an untyped `{type: object}`, because the `jsonResponse()` wrapper isn't understood yet.
- `source` carries only `generator`.

## Decision

The user chose each point below on 2026-09-30.

### 1. One importer, two ways in

A single backend service, `OpenApiImportService`, maps an OpenAPI 3.x document onto a project. It updates existing endpoints by key instead of creating duplicates. It has two callers:

| Way in | Route | Acts as | Gate |
| :--- | :--- | :--- | :--- |
| **Push** (CI / the PMS command) | `PUT /api/integrations/{key}/sync` | the integration (ADR 027 §3) | integration token, no `assertCanEdit` |
| **File import** (Import dialog) | `POST /api/projects/{project}/openapi-import` | the signed-in user | `assertCanEdit` (ADR 025); 404 otherwise |

Both take the same body: the ADR 027 §5 wrapper (`dry_run`, `environment`, `source`, `spec`). The dialog also accepts a bare OpenAPI document, and the frontend wraps it as `{ spec }` before sending. So a file written by `postboy:sync --output` and a plain `openapi.json` both import.

Both ways in share one key space **per project**, so importing a file into a synced project updates the same endpoints the push created. The Postman importer stays client-side and unchanged.

- **One integration per project.** Creating a second one returns 422 (`This project already has an integration.`), backed by a unique index on `project_integrations.project_id` so two creates at once can't both pass. The Integrations tab hides **Add integration** once one exists. This replaces ADR 027 §4's "one project may hold several integrations". A push is the whole document for its project, so a second integration would mark the first one's endpoints removed on every push. PMS sends one document for both of its APIs (its D10).
- **Only the push marks removals.** *(Superseded by ADR 037 §5: removals are deleted, not marked, after a push or a contract removal; a file import still never removes anything.)* A file import adds and updates, but never sets `source_removed_at`. A file may be one service among several in a project. The push is the full contract by definition (D4).

### 2. Endpoint identity and change detection without snapshots

- `source_key` is `UPPERCASE_METHOD + " " + path`, where every `{x}` / `{x?}` becomes `{}` (the wire contract's rule), and it is unique per project.
- `source_hash` is the SHA-256 of the **contract parts only**: `method`, `path`, the `in: path` / `in: query` parameters, `requestBody`, and the chosen 2xx response schema. `$ref`s are resolved, every `x-*` key is stripped at every level (amended 2026-10-21, UX-sync-enum-labels: except `x-enum-descriptions`, `x-enum-varnames` and `x-enumNames`, which the mapper reads into `fields.enum_labels`, so a push that only adds or drops value labels still rewrites the fields), and objects are recursively key-sorted. `summary`, `description`, `tags`, `operationId`, `security` and `x-postboy` (with its shifting `order`) are left out, because they only matter on create or not at all. A renamed summary or a route inserted earlier in the file must not report every endpoint `changed` and rewrite its contract.
- **Recursive schemas:** each `$ref` is resolved at most once per branch (a visited set). A repeated one hashes as the reference string, so `Category.children: array of $ref Category` terminates.
  *Amended in F4 (2026-09-30):* the hash doesn't inline `$ref`s. It covers the contract parts with their `$ref`s as strings plus the canonical form of every component they transitively reference, each computed once. Inlining per branch copies a shared component once per path, which ran out of memory on a 3 KB spec whose components reference each other. A changed component still changes every endpoint that reaches it; renaming a component (same content) now reports those endpoints `changed` once.
- **added:** no row has the key. **changed:** the row's hash differs, **or** the row had `source_removed_at` set, which is then cleared. **removed** (push only): a row whose `source_key` the document doesn't have **and** whose `source_removed_at` is still `null`. It gets `source_removed_at`, and is never deleted. An endpoint already marked removed isn't reported again. *(Superseded by ADR 037 §5: a shared endpoint no shared contract has is permanently deleted and reported in `summary.deleted` and `deleted`; `removed` keeps ADR 031 §4's meaning; `source_removed_at` is always `null` from then on.)*
- **`unchanged`:** nothing was added, changed or removed. No endpoint, DTO or Resource is written. Seeding (§4, *Servers and paths*) still runs, but it only writes what is missing.
- **Duplicate keys:** two operations that normalize to the same key keep the first in document order. The later one is skipped.
- A shared component that changes changes the hash of every endpoint that uses it, so each of those endpoints is reported as `changed`. That's the right answer, and it needs no differ.
- **Dry run** runs the real import in a transaction and **rolls it back**, returning the same result. No second code path.
- The project row is locked with `lockForUpdate()` for the whole import, so pushes and file imports into one project run one at a time.

### 3. What an import writes

| Part | Rule |
| :--- | :--- |
| method, path, path-param keys, owned request DTO and its fields, `resource_id` | **Contract.** Rewritten on every import of a `changed` or `added` endpoint. Path-param values the user typed are kept. `request_schema_id` is set to `null`. |
| query params | New keys are added (`value = example ?? default ?? ""`, `enabled = required`). Rows are never removed or edited; people delete stale ones. |
| name, description, folder, order, auth, body, body mode | **On create only.** They belong to people after that. |
| headers, examples, history, variables, everything else | Never touched. |

A person may edit contract parts. The next import that sees the endpoint as `changed` overwrites them. The UI shows an **"From OpenAPI"** badge so this isn't a surprise. There are **no server-side read-only guards** (replaces ADR 027 §8).

### 4. Mapping rules (standard OpenAPI only)

Postboy reads **no** `x-postboy` field. A root `x-postboy.schema_version`, if present, must still be `1`. Per-operation `x-postboy` is allowed and ignored.

- **Name:** `summary` → `operationId` humanized (split on `.`, `-`, `_` and camelCase boundaries, lower-cased, first letter capitalized: `cashRegisterActivity.startShift` → "Cash register activity start shift") → `METHOD path`.
- **Folder:** `tags[0]`, split on `/`. Each segment is humanized (`PosCart` → "Pos Cart", `NotProduction` → "Not Production"). Folders are found or created by name under their parent. No tag puts the endpoint at the project root. A new endpoint goes last among its siblings, so a first import follows document order. Senders nest folders with tags (Scramble: `#[Group('Pos/Cart')]`).
- **Auth on create:** `security: []` → `none`; otherwise `inherit`.
- **Body on create:** `multipart/form-data` → `form`; JSON → `raw` with a skeleton built from the DTO fields (examples → defaults → type placeholders).
- **Servers and paths:**
  - An **absolute** `servers[0].url` seeds the project's `base_url` if it is empty, and is never overwritten.
  - A **relative** one (`/`) seeds nothing.
  - A path segment `{name}` declared under `servers[0].variables` becomes `{{name}}`, with no `path_params` key. A project variable `name` is created from its `default` if it doesn't exist yet. *(Amended by ADR 032: it, and every other `{{name}}` the import writes, becomes an environment variable in every environment.)*
  - Any other `{x}` / `{x?}` becomes `:x` and a `path_params` key.
- **Request DTO:** from `requestBody` (JSON or multipart). A root `$ref` is resolved inline into the DTO's fields. It doesn't become a Resource.
- **Schema resolution, at every level** (response root, fields and request bodies alike):
  - `anyOf` / `oneOf`: a `null` branch sets `nullable`. The schema is the first remaining branch that isn't an **empty object** (`type: object` with no `properties`, and no `$ref` / `items` / `allOf`). The other non-empty branches are listed in the description.
  - `allOf` of exactly one `$ref` plus objects with no `properties` (only `required`, `description` and so on) is **that `$ref`**. This is Scramble's `data` wrapper: `allOf: [$ref CartResource, {required: [...]}]` stays linked to `CartResource`. Any other `allOf` is flattened into one field list.
  - An empty object counts as **untyped**: no Resource and no fields.
- **Response:** the first of `200`, `201`, any other `2xx`, resolved as above.
  - A root `$ref` → `resource_id` is that component's Resource.
  - A root array whose `items` is a `$ref` → `resource_id` is the item's Resource. Endpoints have no "list of" flag, so the list shape isn't recorded (a later additive column would be its own decision).
  - A root array of scalars, an untyped root, or no JSON → no `resource_id`.
  - An inline root object with `properties` → a generated Resource `"<endpoint name> Response"` (`source_key = "response:<endpoint key>"`).
- **Resources:** only components reachable from a 2xx response schema (directly or through other components) become Resources, with `source_key = "schema:<ComponentName>"`. The Resource name is the last `.` segment of the component name; the full name is used if the short one is already taken in the project. The name is set on create only. The fields of every reachable component are rewritten on each import that isn't `unchanged`. A same-named hand-made Resource is **not** adopted. Resources are never marked removed or deleted. Unused ones stay, which does no harm, and people can delete them. *(Superseded by ADR 037 §5: generated Resources no remaining endpoint references are deleted with the endpoints sync deletes.)*
- **Fields (Resource and DTO):**
  - `type` → `FieldType`. With `[X, "null"]` or `nullable` → `nullable`. Several non-null types → the first; the others go into the description.
  - `enum` → `enum`.
  - `$ref` → `object` + `resource_id`, and `items.$ref` → `array` + `resource_id`, when the target is a Resource per the rule above. Otherwise `object` / `array` without a link. A field that would link to the Resource that contains it (`FieldService::assertValidResourceReference` rejects that) gets no link, and "self-reference" goes into its description.
  - Inline nested objects → `object`, no generated Resource.
  - `format: binary` / `contentMediaType` → `string` with "file" in the description.
  - `format`, `minLength` / `maxLength`, `minimum` / `maximum`, `pattern`, `const` and `description` → `fields.description` in readable form (`format: date · max 255`).
  - `default` / `example` / `examples[0]` → `default_value` / `example`.
- **Ignored:** header parameters, 4xx/5xx responses (except a 401, 403, 404 or 422, read as a **From contract** example since ADR 038's 2026-11-25 and 2026-11-26 amendments), response headers, `environment` (still a 422 when not `null`, ADR 027 §1).

Write paths: the push goes through the integration-path methods of the owning services (ADR 027 §3). The file import goes through the same services' user-path methods. *Amended in F5 (2026-09-30):* both go through one set of import-path methods (`*ForImport`) that take the locked project; the authorization happens once, at the lock — the integration token for the push, `assertCanEdit` for the file import (`ProjectService::lockForUser`). The user-path CRUD methods can't set `source_*` columns, and re-checking edit rights per row would add nothing. Importing into a **new** project uses a second route, `POST /api/openapi-import` (the body plus `name`), which creates the project in the import's transaction, so the dialog can dry-run a new-project import and a failed one leaves no empty project; the file import's reply adds `project_id`. `OpenApiImportService` builds the target model with DB-free helpers in `App\Services\SourceSync\` (the spec resolver and hasher, and the OpenAPI → contract mapper). It then hands each row to the owning service. No Action class, no new abstraction (Rule 9).

### 5. Result, last run and failures

The response is the wire contract's shape (`docs/source-sync.md` §4):

- `status` is `applied` · `unchanged` · `dry_run`;
- `summary` holds the counts;
- `changes` lists `added` / `changed` / `removed` endpoints (key and name only, no `details`);
- `warnings` is always `[]`;
- `run_id` and `adopted` are gone.

There is **no run history table**. `project_integrations` gains `last_status`, `last_summary` (json), `last_source` (json) and `last_error` (text), all nullable. They are set on every push that isn't a dry run, next to the existing `last_synced_at`. A dry run keeps nothing. A file import stores nothing; its result is shown in the dialog.

A failure after validation rolls back and returns 500 `The import could not be applied.`. The push also records `last_status = failed` and the exception class and message (truncated) outside the transaction. Only members see those, on the Integrations tab.

Transport stays as ADR 027 §5: throttle 30/min per key and client IP, the 10 MB cap, token auth, then the FormRequest. The file import route reuses the 10 MB cap and the FormRequest.

### 6. Storage (all additive)

| Table | Columns |
| :--- | :--- |
| `project_integrations` | `last_status`, `last_summary`, `last_source`, `last_error` (nullable) |
| `endpoints` | `source_key`, `source_hash` (char 64), `source_removed_at` (always `null` since ADR 037); unique (`project_id`, `source_key`) |
| `resources` | `source_key`; unique (`project_id`, `source_key`) |
| `fields` | `description` (text, nullable). Kept from ADR 027 §6; editable on manual fields too. |

No `integration_snapshots`, no `integration_sync_runs`, no `source_integration_id`, no folder columns, no `source_name` / `source_description` / `source_folder_id`. Deleting an integration touches nothing else: imported rows keep their keys, so a later file import still updates them.

`EndpointResource` and `ResourceResource` gain an additive, nullable `source` object: `{ key, removed_at }` on endpoints, `{ key }` on Resources. It is `null` on rows no import touched.

## What ADR 027 keeps and loses

- **Kept:** §1's scope and its 422 on a non-null `environment`; §2 owner-managed integrations, minus "read run history"; §3 the integration-path write; §4 the credential, minus "several integrations per project" (now one, §1 above); §5 transport, except that the lock is on the project row (§2 above); the `fields.description` column from §6; the §10 integration routes, except `GET …/runs`.
- **Superseded:** the rest of §6 (storage), §7 (code placement), §8 (read-only guards), §9 (normalization, adoption, the `x-postboy`-less fallback), the runs route and the `source` objects in §10 (replaced by §6 above: no `FolderResource.source`, no sync-managed query keys), and the F4–F7 slice list in *Consequences*.
- **`docs/source-sync.md`:** §4 (wire contract) is amended to match. §1 and §3 are narrowed to this design. §5.1–§5.4, §6.1, §6.2, §6.4, §7 (folder algorithm), §8 (Resource removal), §9 (diff and history), §10 (Phase 2) and §12's Phase 1 criteria about history and folder layout are superseded. §6.3 (manual content is left alone) still holds. D8 (namespace folders) and D13 (the environment dimension in Phase 1 tables) are reversed.

## Consequences

- The PMS sender's request and reply handling needs no change for this ADR. Postboy ignores `x-postboy`, and PMS already treats `run_id`, `details` and `warnings` as optional. It gets folders from its Scramble tags (one folder per controller, humanized) unless controllers carry `#[Group('A/B')]`. The shared wire contract text in `pharmacy-management-system/docs/feature/postboy-source-sync.md` §4 has to be updated to match `docs/source-sync.md` §4. That is a change in the PMS repo, which the user makes there, together with the sender-side bugs listed in *Context*.
- PMS's hand-made RX collection is not adopted. The first push goes into a fresh project (user's choice).
- Phase 2 (per-environment contracts) would now need a new design. The backlog entry says so.
- Slices: F4 importer + push route → F5 file import in the Import dialog → F6 synced rows in the workspace and the Integrations tab's last push.

## Confirmation

The user chose each point on 2026-09-30, after the first-payload review:

1. **Simplify:** one OpenAPI importer that updates by key; no snapshots, differ, run history, Phase 2 or server-side locks.
2. **Folders from OpenAPI tags**, not the `x-postboy` namespace algorithm.
3. **The manual OpenAPI import uses the same backend importer**, and importing again updates the same endpoints.
4. **No adoption:** the first push goes into a fresh project.

The mapping details in §3–§6 are the agent's implementation choices under CLAUDE.md §1a.
