# Source Sync — Laravel Projects Push Their API Contracts Into Postboy

**Status:** Design agreed with the user on 2026-09-28. **Phase 1 promoted to Phase 8 Track F** the same day (`docs/phase-8.md`); the choices this doc left to "the ADR" are settled in `docs/decisions/027-source-sync-phase-1.md`, which wins where the two differ (e.g. constraints go into the new `fields.description`, adoption applies on any push). **Phase 2 promoted 2026-10-04** as Track F9–F14 with its own design, `docs/decisions/031-source-sync-per-environment.md`, which replaces §10 below (it stores each environment's mapped contract instead of a raw-spec snapshot, and drops §10.4's per-environment base URL).
**Simplified 2026-09-30:** `docs/decisions/028-source-sync-simplified.md` replaces the snapshot, differ, run-history, adoption, read-only-guard and folder-algorithm parts with one OpenAPI importer shared by the push and a manual file import. It is the source of truth for everything outside §4, and it narrows §1 and the §3 diagram (no snapshot, normalized hash, placement algorithm or sync-run record). Superseded here: §5.1–§5.4, §6.1, §6.2, §6.4, §7, the Resource rule in §8, §9, all of §10, §12's Phase 1 criteria about history and folder layout, D8 and D13; §6.3 still holds. §4 below is amended to match. The PMS copy of §4 still has to take the same amendment; until it does, the two copies differ.
**Override 2026-10-08:** `docs/decisions/033-source-sync-override.md` makes every import reset the endpoints its document has by default (`override`, see §4), so people keep their edits to imported endpoints only on an import that sends `"override": false`; D7's "people own everything else" holds only then, or for the team layer in a project with an integration (ADR 038).
**Companion doc:** `pharmacy-management-system/docs/feature/postboy-source-sync.md` covers the sending side (the PMS artisan command). The **Wire Contract** section is word-for-word the same in both docs. If you change it in one, change it in the other.
**Audience:** the agent that turns this into a phase doc, ADRs and slices. This doc records *what* was decided and *why*. The implementation plan (file lists, migrations, slice order) is that agent's job, and it follows this repo's usual workflow (`feature-development` skill, ADRs in `docs/decisions/`).

---

## 1. Goal

Postboy projects that mirror our Laravel backends — first **PMS** (pharmacy-management-system), later **WMS** (wms-backend) — should stay in step with the code without anyone typing endpoints in by hand.

Each backend generates an OpenAPI document from its own code (statically, with `dedoc/scramble`) and pushes it to Postboy. Postboy upserts the project's endpoints, request DTOs and response Resources from it, and lays out folders with a fixed algorithm. It records what changed on each push.

- **Phase 1** — a manual artisan command, one contract per project.
- **Phase 2** — the same command runs in CI/CD for each deployed environment (development / staging / production). Postboy then keeps one contract per environment and shows the one for the project's **active environment**, with badges for what differs on the others.

---

## 2. Decisions Already Made (do not re-litigate)

| # | Decision | Why |
|---|---|---|
| D1 | The source projects use **Scramble** (`dedoc/scramble`) to generate **OpenAPI 3.1**. No custom static analyzer. | Scramble already reads FormRequest rules, inline `validate()`, `$request->get/input/boolean/…` calls and `JsonResource::toArray`. WMS already uses it, and its constraints (`php ^8.1`, `illuminate ^10–13`) fit PMS's Laravel 10. |
| D2 | Endpoints that pass `$request->all()` straight to a service get refactored to FormRequests over time, on the source side. | Static analysis can't see through that pattern. This is the user's call and an ongoing cleanup. It does not block the first push (the command reports these as warnings). |
| D3 | Postboy ingests **standard OpenAPI** (plus one `x-postboy` extension), not a custom schema. | Any OpenAPI producer can feed it, and there's no custom format to version. The same mapper can later power an "Import OpenAPI" UI action. |
| D4 | Every push is a **full snapshot**. Postboy computes the diff. The source never sends "only what changed in this merge". | Git diffs don't map to endpoints: one FormRequest or Resource can affect many endpoints. Diffs also drift after failed or skipped runs, reverts and squashes, and removals can only be detected against a full set. Full snapshots are idempotent and repair themselves. |
| D5 | Each source project has a **hard-coded integration key** (e.g. `pms`), which is an enum in the source project. Postboy looks the key up. **An unknown key is an error, and the command exits non-zero.** | This is the user's model. The key identifies the project. |
| D6 | The key **identifies**; a secret **integration token authenticates**. Both must match. | Without a token, anyone who can reach Postboy and guess `pms` could overwrite a collection. User Sanctum tokens are the wrong credential for CI: they expire and belong to one person and one device. |
| D7 | One-way sync. The **source owns the contract**, and people own everything else (see §6) — except what an override import resets in a project without an integration (ADR 033); with an integration people's team layer is never written after create (ADR 038). | Two-way sync is deferred for the reasons in the *Postman Two-Way Sync* backlog entry. One-way avoids them. |
| D8 | Folders are laid out by an algorithm based on the **controller namespace** (§7). People can override it: something a person moved stays where they put it. | Namespaces are the grouping developers already chose. URLs are inconsistent (PMS: `stocks-report`, `pharmacy/dropdown`, `not-production/...`). A URL change shouldn't move an endpoint to another folder. |
| D9 | Phase 2 stores **one snapshot per environment** and derives "where does this exist" from them. It does **not** attach environment tags to individual endpoints or fields. | Tags can't express "same field, different type on dev". A shared Resource changing would need tags on every nested use. Per-environment removal needs full sets anyway. |
| D10 | Contract views follow the project's **active environment** (user choice, 2026-09-28). | The active environment is also where Send goes, so what you see matches what you hit. |
| D11 | Endpoints that don't exist in the active environment are **greyed out with a badge** ("only on development"), not hidden (user choice). | Hiding them reads as "deleted". |
| D12 | Environments are matched by **exact name**. A missing environment is **created**. No name-mapping table for now; add one later only if exact names prove inconvenient (user choice). | Simplest option. New projects already get `development` and `production` environments (`EnvironmentService::seedDefaults`). |
| D13 | Every Phase 1 table already carries the environment dimension (nullable), so Phase 2 needs no data migration. | Avoids rewriting Phase 1's storage. |

---

## 3. How It Fits Together

```
 PMS / WMS repo                                   Postboy
 ─────────────                                    ───────
 php artisan postboy:sync [--environment=X]
   │ Scramble Generator → OpenAPI 3.1
   │ + x-postboy per operation (controller, group, route, order)
   └── PUT /api/integrations/{key}/sync ─────────▶ authenticate key + token
         Bearer <integration token>                 normalize spec → hash
                                                    same hash as current snapshot? → "unchanged"
                                                    diff vs current snapshot (per integration + env)
                                                    apply in one transaction:
                                                      Resources ← components.schemas
                                                      Endpoints ← paths (identity = source key)
                                                      RequestDTO + Fields ← requestBody
                                                      Folders ← placement algorithm
                                                      mark removed endpoints
                                                    store snapshot + sync run
          ◀──────────────────────────────── summary + change list + warnings
```

Phase 1: the command runs by hand. Phase 2: the deploy pipeline for each environment runs it with `--environment=<exact Postboy environment name>`.

---

## 4. Wire Contract (shared — keep identical in both docs)

### Request

```
PUT {POSTBOY_URL}/api/integrations/{key}/sync
Authorization: Bearer {sync code}
Content-Type: application/json
Accept: application/json
```

`{key}` matches `^[a-z0-9][a-z0-9-]{1,62}$` (e.g. `rx`, `wms`).

The sync code is one of two kinds (ADR 037 §2), told apart by its prefix:

- the **project code** (`pbi_…`, the integration's token): used by deployments. It acts as the integration and may name any environment except `local`.
- a **personal code** (`pbu_…`): one per member who may edit the project, generated on the Integrations tab. It acts as that member, who must still be allowed to edit the project when the push arrives, and pushes only to their `local` environment: `environment` is `"local"` or omitted (omitted means `local`). The push lands in that member's **private `local` environment** (created on their first push, one per member per project, visible only to them, ADR 037 §3; it expires 24 hours after their last push, when an hourly scheduled command deletes it with its local-only endpoints and Resources, ADR 037 §4). A local contract never writes shared rows: endpoints and Resources only it has are created local-only to the member (`local_owner_id`) and become shared when a shared contract includes them; shared rows it changes stay as they are (the member sees the difference through their local contract while `local` is selected); an `override` resets only the member's own local-only rows; the member's own local-only rows its document drops are deleted (ADR 037 §3), and it never deletes a shared row; its server variables go into the member's `local` environment and it never fills the Base URL; and nothing is recorded on the integration. `local` is reserved: a member's local environment is always named `local` and can't be renamed, no shared environment may be created or renamed to `local` (422), and the project code is refused (422) for `local`. A developer's local run sends its personal code and `"environment": "local"`.

```json
{
  "dry_run": false,
  "override": true,
  "environment": null,
  "source": {
    "sha": "4f1c2e9…",
    "branch": "develop",
    "author": "Jane Doe",
    "message": "Add customer wallet endpoint",
    "app_url": "https://pms-dev.example.com",
    "generator": "dedoc/scramble 0.13.x"
  },
  "spec": { "openapi": "3.1.0", "info": {}, "servers": [], "paths": {}, "components": {} }
}
```

| Field | Required | Meaning |
|---|---|---|
| `dry_run` | no (default `false`) | Run the import and roll it back: the reply is what an apply would report, and nothing is kept, not even the integration's last-push fields. |
| `override` | no (default `true`) | Rewrite the source layer of every endpoint the document has — path- and query-param keys, request DTO and response Resource fields, Resources — whether or not its contract changed; `false` rewrites only changed contract parts (ADR 031 §4). In a project with an integration (every push) name, description and folder placement are written whatever `override` says, and no import writes the team layer after create — auth, headers, body and body mode, path- and query-param values, rows people added, notes, examples (ADR 038 §3, §5); on create, body and query values are seeded only from a spec `example` or `default`. In a project without one (file imports only), an override also resets name, description, folder, auth, body, headers and param values (ADR 033). Saved extraction rules are never reset (ADR 034). The manual OpenAPI file import takes it too. |
| `environment` | no (default `null`) | The exact (case-sensitive) name of a Postboy Environment in the integration's project, 1–255 characters, no leading or trailing whitespace. If none exists, Postboy creates it (no name mapping). `null` or omitted is the **Manual push** source (ADR 031). `local` is reserved for personal codes (ADR 037 §2): the project code gets a 422 for it. Each environment's contract is kept separately. Postboy permanently deletes a shared endpoint only when no shared contract (every non-local environment's, plus the Manual push) has it (ADR 037 §5), and reports it in `summary.deleted` and `deleted`; the reply's `removed` lists keys no source has any more plus keys this environment's previous contract had that the document drops, including ones another contract still holds. The manual OpenAPI file import still rejects it. |
| `allow_mass_delete` | no (default `false`) | Confirms a push that would delete more than 25% of the project's synced endpoints **and** more than 10 (ADR 037 §5). Without it such a push is refused with **409** and nothing is applied. A dry run is never refused; its `would_be_refused` says whether the real push would be. Rows still marked removed from before ADR 037 count toward the deletions, so the first push after the upgrade may need it. Personal pushes never trip the safety net. |
| `source` | no | Metadata stored as the integration's last push (`last_source`) and with the environment's contract, and shown on the Integrations tab. Every key is optional. `app_url` is the environment's host: on a push that names an environment it fills that environment's `apiHost` variable while it is empty, and an empty project Base URL becomes `{{apiHost}}` (§10.4; a personal push fills only its `local` and never the Base URL). Send the host without the `/api` path. |
| `spec` | **yes** | The complete OpenAPI 3.x document for this API, never a partial one. Postboy computes the diff itself. |

### Operation fields Postboy reads (standard OpenAPI)

Postboy maps only standard OpenAPI (ADR 028 §4): the folder is the path's scope (server variables, then a version such as `v1`; a literal `api` is dropped) followed by `tags[0]` (`/` separates nested folders; ADR 029's 2026-11-12 amendment: a folder is made only when the imported document puts two or more endpoints in it or in a folder below it, otherwise the endpoint goes into the nearest ancestor folder that does, or the project root, and a folder that a login area targets is kept; a shared push (the project code) also counts the endpoints of every other shared environment's stored contract, so a shared endpoint stays put while another shared environment still has a sibling in it, while a personal push and the manual file import count only their own document (2026-11-26 amendment)), the endpoint name comes from the method and path alone (ADR 029; `summary` and `operationId` are not read), and it also reads `description`, `security` (`[]` means no auth), `parameters` (`in: path` and `in: query`), `requestBody` and the first 2xx response. Header parameters are ignored. Of the 4xx/5xx responses, only a documented 401, 403, 404 and 422 with JSON content are read, and only as read-only **From contract** examples, never as contract (ADR 038, 2026-11-25 and 2026-11-26 amendments); every other one is ignored.

### The `x-postboy` extensions (optional; Postboy ignores them)

A sender may keep sending these for its own tooling. Postboy doesn't read them, except that a root `schema_version`, if present, must be `1`.

On the document root:

```json
"x-postboy": { "schema_version": 1 }
```

On **every operation** (`paths.{path}.{method}`):

```json
"x-postboy": {
  "controller": "DockSessionController",
  "controller_fqcn": "App\\Http\\Controllers\\Api\\V1\\Receiving\\DockSessionController",
  "action": "show",
  "group_path": ["V1", "Receiving"],
  "group_override": null,
  "route_name": "api.v1.receiving.dock-sessions.show",
  "order": 17
}
```

| Key | Meaning |
|---|---|
| `controller` | Short class name. `null` for closure routes. |
| `controller_fqcn` | Fully-qualified class name. `null` for closure routes. |
| `action` | Method name, or `__invoke` for invokable controllers. `null` for closure routes. |
| `group_path` | The controller's namespace segments **after** the sender's configured API controller root (e.g. root `App\Http\Controllers\Api`), excluding the class itself. `[]` if the controller sits directly in the root, and for closure routes. |
| `group_override` | Set only when the controller (or method) carries Scramble's `#[Group('…')]` attribute: that string, where `/` separates nested folders. Otherwise `null`. |
| `route_name` | Laravel route name, or `null` if the route is unnamed (common in RX). |
| `order` | The route's position in Laravel's route registration order (0-based, across the whole document). |

### Servers, paths and server variables

Paths in `spec.paths` are **relative to `servers[0].url`**. Server variables are declared under `servers[0].variables`.

A sender whose API lives under more than one base path (RX: the tenant API under `/{tenant}/api`, the landlord API under `/api`) writes every path in full from the host root.

A relative `servers[0].url` (`/`) means the sender leaves the base URL to the Postboy user: Postboy seeds no base URL from it, and requests go to the project's own base URL.

A path segment `{name}` whose `name` is declared under `servers[0].variables` is a **server variable, not a path parameter**. The sender declares no `in: path` parameter for it. Postboy writes the segment as `{{name}}` (a variable in every environment, created from the server variable's `default` if it doesn't exist yet, never overwritten — ADR 032) instead of `:name`, and adds no `path_params` key for it.

```
servers[0] = { "url": "/", "variables": { "tenant": { "default": "" } } }
path       = /{tenant}/api/v1/customers/{customer}
Postboy    → path /{{tenant}}/api/v1/customers/:customer, path_params { "customer": "" }, variable "tenant" in every environment
```

### Responses

**200** — applied, unchanged, or dry run:

```json
{
  "data": {
    "status": "applied",
    "environment": null,
    "summary": { "added": 2, "changed": 1, "removed": 0, "unchanged": 140, "deleted": 0, "detached_steps": 0 },
    "changes": [
      { "key": "POST /v1/customers/{}/wallet", "change": "added", "name": "Create customer wallet" },
      { "key": "GET /v1/customers/{}", "change": "changed", "name": "Show customer" },
      { "key": "DELETE /v1/reasons/{}", "change": "removed", "name": "Delete reason" }
    ],
    "deleted": [],
    "detached_steps": [],
    "refused": null,
    "would_be_refused": false,
    "warnings": []
  }
}
```

`environment` echoes the request's (`null` for the Manual push). Counts and changes are relative to that environment's previous contract, or to the project's endpoints on its first push (ADR 031 §4). `status` is one of `applied` · `unchanged` (every endpoint's contract hash matches and nothing was removed, so no endpoint or Resource was written; with `override` on, only when the project has none of the document's endpoints to reset, ADR 033) · `dry_run` (the import ran and was rolled back) · `refused` (only on a 409, below). `changes[].change` is one of `added` · `changed` · `removed`. Since ADR 037 §5: `summary` also counts `deleted` (endpoints actually deleted) and `detached_steps` (Workflow steps unlinked from them); `deleted` lists the deleted endpoints as `{ key, name }`; `detached_steps` lists `{ step_id, label, workflow_id, workflow, endpoint }` (the step keeps sending its own request, `endpoint` is the deleted endpoint's `METHOD /path`); `refused` is `null` except on a refused push; `would_be_refused` (boolean) says whether this push, as sent (including its `allow_mass_delete`), would be refused, so a dry run can warn. A dry run lists what an apply would delete and detach. `removed` keeps its meaning: a removed key another shared contract still holds is not deleted. `unchanged` endpoints are only counted in `summary`, never listed. There are no field-level `details`, no `run_id` and no `adopted` change, and `warnings` is always `[]`: a sender prints its own diagnostics.

**Errors** — all of them `{ "message": "…", "errors"?: {…} }` (the 409 also carries `data`):

| Status | When |
|---|---|
| **401** | Unknown key **or** a wrong/missing code (project or personal; a personal code sent with another integration's key too). All get the same message (`Unknown integration or invalid token.`) so keys can't be probed. The sender prints it and exits non-zero. |
| **403** | A personal code whose member can no longer edit the project (`This personal code belongs to an account that can no longer edit the project.`). |
| **409** | The push would delete more than 25% of the project's synced endpoints and more than 10, and didn't send `allow_mass_delete: true` (ADR 037 §5). Nothing is applied or recorded. The body is the normal reply with `status: "refused"`, `refused: { deleted, synced }` and the `deleted` / `detached_steps` lists, plus a top-level `message`. |
| **413** | Payload over the size cap (10 MB). |
| **422** | The body fails validation: `spec` missing, not OpenAPI `3.x`, no `paths`, an `environment` that isn't a 1–255 character string without surrounding whitespace, the wrong `environment` for the kind of code (`local` with the project code; anything but `local` or none with a personal code), or an unsupported `x-postboy.schema_version`. |
| **429** | Throttled (30 pushes/minute per integration key and client IP). |

Pushes to the same integration are **serialized**: a second push waits on a row lock instead of failing with 409.

### Endpoint identity (the sync key)

`source key = UPPERCASE_METHOD + " " + path`, where every `{param}` / `{param?}` segment becomes `{}`, server variables included. The path is relative to the server URL.

```
GET  /v1/dock-sessions/{dock_receiving_session}/review   →   GET /v1/dock-sessions/{}/review
GET  /{tenant}/api/v1/customers/{customer}               →   GET /{}/api/v1/customers/{}
```

Renaming a parameter keeps the same endpoint. Changing the path or method is treated as one endpoint removed and a new one added. The key is scoped to the project, so a manual OpenAPI file import into the same project updates the same endpoints. An endpoint a file import creates is in no push's contract, so the integration's next project-code push (or a contract removal) deletes it unless a shared contract has its key (ADR 037 §5).

---

## 5. Phase 1 — Manual Push, One Contract Per Project

### 5.1 Scope

- Integrations: create, list, rotate token, delete (Project Settings).
- `PUT /api/integrations/{key}/sync`, as specified in §4, with `environment` always `null`.
- The OpenAPI → Postboy mapper (§5.4), identity and ownership (§6), folder placement (§7), removals (§8), sync-run history (§9).
- UI: an Integrations tab with run history, a "synced" marker on endpoints, and read-only contract parts on synced endpoints.
- User docs (`README.md` Feature Guide + `docs/handbook/`) per Rule 11.

### 5.2 Data (proposed; the implementing ADR finalizes names and shapes)

All primary keys are ULIDs (Rule 4). Every change is additive (Rule 10).

```
project_integrations
  id, project_id (FK cascade), key (string 64, UNIQUE globally — the key alone must identify the project, D5),
  token_hash (sha256 of the token), token_last_four, created_by (FK users), last_synced_at (nullable), timestamps

integration_snapshots                          ← the CURRENT contract per (integration, environment)
  id, integration_id (FK cascade), environment_id (nullable FK, cascade) — always null in Phase 1,
  spec (json, normalized), spec_hash (char 64), source (json), synced_at
  unique (integration_id, environment_id)      ← app-enforced for the null case, as ADR 001 does for is_active

integration_sync_runs                          ← history; no full spec stored (bounded size)
  id, integration_id (FK cascade), environment_id (nullable), status (applied|unchanged|dry_run|failed),
  summary (json), changes (json), warnings (json), source (json), created_at
  retention: keep the latest N (proposed 200) per integration
```

Link data on synced rows. This could be additive columns or a side table per entity; the ADR picks one.

```
endpoints:  source_integration_id (nullable FK, nullOnDelete), source_key (nullable),
            source_removed_at (nullable timestamp),
            source_folder_id (nullable) — the folder the sync last placed it in (§7.3),
            source_name / source_description (nullable) — the values the sync last wrote (§6.2)
            unique (source_integration_id, source_key)
resources:  source_integration_id, source_key ("schema:<ComponentName>" | "response:<endpoint key>" | "request:<endpoint key>:<json path>"),
            source_removed_at
folders:    source_integration_id, source_key (the folder's group key, §7.1), source_name, source_parent_id
```

Token format proposal: `pbi_` + 40 random characters. The token is shown **once**, on creation and on rotation. Only the hash is stored (the same as a password). Rotating immediately invalidates the old token.

**Who may manage integrations:** proposed **owner only**. An integration token writes contracts without any member check, so creating one amounts to handing out edit rights. This is a permission-semantics decision (CLAUDE.md §1a item 3), so the ADR states it and the user confirms it.

### 5.3 Ingest endpoint behavior

1. Resolve the integration by `key`. Verify `hash(token) === token_hash` with a constant-time comparison. Either failure returns 401 with the same message.
2. Validate the body (422 rules in §4). Enforce the size cap.
3. Lock the integration row (`lockForUpdate`) for the rest of the request.
4. **Normalize** the spec before hashing: sort object keys, drop `info.version` and anything else that changes on every build without changing the contract. `spec_hash = sha256(normalized)`. The same hash as the current snapshot → record an `unchanged` run and return.
5. Build the target model in memory (§5.4, §7). Diff it against the current snapshot (§9).
6. `dry_run` → record a `dry_run` run and return the diff without writing anything else. Otherwise apply everything in **one transaction**: Resources, then endpoints, then DTOs and fields, then folders, then removals. Then replace the snapshot, record an `applied` run and set `last_synced_at`.
7. If a failure happens after validation, roll back and record a `failed` run (outside the transaction) with the error message, so history shows it.

**No authenticated user on this path.** Services normally receive the user from the controller (Rule 3) and gate on `assertCanEdit`. The sync path acts as the **integration**: services called from it need a code path that takes the integration instead of a user and skips member gating. The ADR states this explicitly because it is an auth-semantics change.

### 5.4 Mapping OpenAPI → Postboy

**Components → shared Resources.** Each `components.schemas.<Name>` becomes a Resource with `source_key = "schema:<Name>"` and `name = <Name>`. Scramble names these after the JsonResource class (e.g. `CustomerResource`). `allOf` compositions are **flattened** into one field list. Don't map them to `Resource.parent_id`, which is a user-facing inheritance concept.

**Field mapping** (for Resource fields and RequestDTO fields alike):

| OpenAPI | Postboy `Field` |
|---|---|
| `type: string/integer/number/boolean` | same `FieldType` |
| `enum: […]` | `type = enum`, `enum_values` |
| `x-enum-descriptions` / `x-enum-varnames` / `x-enumNames` (same order as `enum`) | `enum_labels`: one label per value, the first non-empty of description, case name, NSwag name; `null` when none is labelled. A `oneOf`/`anyOf` whose every branch is `{const, title}` (a `type: null` or `const: null` branch only makes it nullable) maps to the same `enum_values` + `enum_labels` (`title`, else `description`); the UI reads a labelled value as `1 — Pending` and still sends `1`. Source layer: every push rewrites it, and the field API never sets it (a hand edit of `enum_values` keeps each label with its value) |
| `type: [X, "null"]` or `nullable: true` | `nullable = true`, type X |
| property listed in the parent's `required` | `required = true` |
| `default` / `example` / `examples[0]` | `default_value` / `example` |
| `$ref` to a component | `type = object`, `resource_id` → that component's Resource (ADR 014) |
| `type: array`, `items.$ref` | `type = array`, `resource_id` → item Resource (ADR 014) |
| `type: array` of scalars | `type = array`, no `resource_id` |
| inline nested `type: object` with properties | a generated Resource (`source_key = "request:<endpoint key>:<json path>"` or `"response:…:<json path>"`) + `resource_id` |
| `format`, `minLength/maxLength`, `minimum/maximum`, `pattern`, `description` | appended to the field description in readable form (e.g. `format: date · max 255`). `Field` has no columns for these; adding them is a separate, later decision. |
| `oneOf/anyOf`, or a `type` list with several types | the first non-null branch; the other branches are listed in the description, and for a response field also kept in `alternatives` (self-contained shapes, two levels of nested fields; deeper objects accept any content; a list keeps its items' fields or, when they have none, their types), which the contract check accepts. Source layer: a push rewrites it, the field API never sets it, and a hand edit of the field's type or linked Resource clears it. An empty `type: object` branch beside an object or list is treated as generator filler |

**Endpoint from an operation:**

| Postboy | Source | Update rule (see §6) |
|---|---|---|
| `method`, `path` | the operation. Path parameters `{name}`/`{name?}` → Postman-style `:name` (Postboy's path format) | contract: always overwritten |
| `path_params` | the path's parameter names → keys with `""` values | keys are contract; values belong to the user and are kept (with an integration: team layer, never written after create, ADR 038 §3; without: reset by an override, ADR 033). |
| `query_params` (`{key, value, enabled}` rows) | `in: query` parameters. New rows get `value = example ?? default ?? ""` and `enabled = required` | the set of keys is contract: add new keys, remove keys the sync added earlier (known from the previous snapshot) that are gone now. Rows the user added and all values/enabled flags are kept (with an integration: team layer, never written after create, ADR 038 §3; without: reset by an override, ADR 033). Types and descriptions aren't on the rows; they go in `query_param_docs` (next row). |
| `query_param_docs` (`{key, description, type, required, enum_values, enum_labels, example, default_value}` list) | each `in: query` parameter, read like a request field (type, `enum` + its labels, description with its constraint notes, example, default; the parameter's own `description`/`example` win over its schema's); an `array` keeps its items' `enum` | source layer (UX-run-query-params-no-metadata, 2026-10-21): every import that writes the endpoint rewrites it, and a push whose contract didn't change still fills in docs that differ; never set through the endpoint API, shown in the Params tab |
| request DTO | `requestBody` JSON or `multipart/form-data` schema → the endpoint's **owned** RequestDTO (`request_dtos.endpoint_id`) and its fields | contract: always overwritten |
| `resource_id` | the success response: the first of `200`, `201`, then any other `2xx`. `204` / no JSON content → none. A root `$ref` → that component's Resource. (Amended by ADR 030: a `{data}` / paginator envelope links the bare Resource and records the shape on the endpoint.) An inline root object → a generated Resource named `<endpoint name> Response` (`source_key = "response:<endpoint key>"`). Error responses (4xx/5xx) are **not** mapped in Phase 1 (since ADR 038's 2026-11-25 and 2026-11-26 amendments a 401, 403, 404 or 422 becomes a **From contract** example, still not a Resource). | contract: always overwritten |
| `name` | `summary` → the humanized last segment of `route_name` (`dock-sessions.review` → "Review dock session") → `METHOD path` | source layer with an integration (every import writes it, ADR 038 §2); without: set on create, reset by an override (ADR 033). §6.2 was never built (ADR 028) |
| `description` | operation `description` | source layer with an integration (every import writes it, ADR 038 §2); without: set on create, reset by an override (ADR 033). §6.2 was never built (ADR 028) |
| `body_mode` | `multipart/form-data` → `form`; JSON → `form` (nothing opens as JSON; Form rows are typed, so a number stays a number) | only on create (with an integration: team layer, never written after create, ADR 038 §3; without: reset by an override, ADR 033). |
| `body` | the Form rows' values built from the DTO fields (examples → defaults → generated samples → type placeholders, without an integration; with one, only examples/defaults — ADR 038 §3) — typed for a JSON body, text for multipart | **only on create.** User-owned after that (with an integration: team layer, never written after create, ADR 038 §3; without: reset by an override, ADR 033). |
| generated examples (`endpoint_examples.generated`) | **From contract**: the method, path, required query rows, the body's samples (or the request media type's `example` / first `examples` value) and the success response's status with the linked Resource in its envelope (or that response's own `example`); **From contract · validation error** (422) when the request DTO has required fields (UX-sync-no-examples) | source layer, only in a project with an integration: every import rewrites them on each endpoint whose row holds its contract, in place and only where they differ; read-only in the UI. Saved and imported examples are user-owned. |
| `auth_type` | on create only: `security: []` on the operation → `none`, otherwise `inherit` (project Default Auth) | user-owned after create (with an integration: team layer, never written after create, ADR 038 §3; without: reset by an override, ADR 033). |
| `headers` | not mapped. Header parameters are ignored in Phase 1. | user-owned (with an integration: team layer, never written after create, ADR 038 §3; without: reset by an override, ADR 033). |

**Servers.** If the project's `base_url` is empty, set it from `servers[0].url`, converting each server variable `{name}` to Postboy's `{{name}}`. For each server variable, create a **project variable** with its `default` value **if it doesn't exist yet**. Never overwrite either. (For PMS: `https://host/{tenant}/api` → `https://host/{{tenant}}/api` + project variable `tenant`.) Phase 2 changes this (§10.4). *(Superseded by ADR 032: every `{{name}}` the import writes becomes an environment variable in every environment.)*

**Adoption on the first sync.** If an existing **manual** endpoint in the project has the same method and normalized path as an incoming operation, link it instead of creating a duplicate. The contract gets overwritten, and everything user-owned plus its current folder is kept (it counts as a person's placement). The response lists these as `"change": "adopted"`, so a dry run previews them.

---

## 6. Ownership: What the Sync Overwrites vs. What It Never Touches

### 6.1 Three tiers

| Tier | Fields | Rule |
|---|---|---|
| **Contract (source-owned)** | method, path, path-param **keys**, query-param **key set** (sync-added keys only), the owned RequestDTO and its fields, the response Resource and generated/component Resources and their fields | Overwritten on every sync. **Read-only in the UI** on synced endpoints/resources, marked "Managed by `<key>` sync", so edits are never silently lost. |
| **Soft (source-seeded)** | endpoint `name`, `description`; folder placement, folder `name` and parent | Without an integration: set on create; an override import (the default) resets name and description and moves the endpoint back to the document's folder; with `override: false` they are kept, except that an endpoint at the root is filed into its folder (ADR 033 §2, ADR 028 §3; §6.2 was never built). With an integration, endpoint name, description and folder placement join the source layer and every import writes them (ADR 038 §2); folder rows themselves stay editable. |
| **User-owned** | auth, headers, body and body values, path-param values, query-param values/enabled flags and user-added rows, extraction rules (ADR 034; an override never resets them either), examples, request history, Workflows/scenario steps, variables, manual endpoints and manual folders/resources | With an integration it is the team layer, seeded on create and never written by any OpenAPI import after (ADR 038 §3); without an integration an override import (the default) resets auth, headers, body and body mode, path-param values and the query rows (ADR 033 §2), and only `override: false` leaves them. Examples, history, extraction rules (ADR 034), variables and manual rows are never reset in either case. |

### 6.2 How "a person changed it" is detected

Store what the sync last wrote (`source_name`, `source_description`, `source_folder_id`, folder `source_name`/`source_parent_id`). On the next sync, if the current value ≠ the stored value, a person changed it, so skip the field. This needs no lock flags and no extra UI.

> **Since ADR 033 and ADR 038:** in a project **with an integration**, §6.1 reads as two layers. The *Contract* tier is the **source layer**: rewritten by imports and read-only in the UI. The *Soft* tier's endpoint name, description and folder placement join the source layer (user, 2026-10-19, ADR 038 §2): read-only in the UI and written by every import whatever `override` says (since F24's backend slice; the UI lock follows); a source-managed endpoint can't be deleted by hand in the UI either, because the next push would recreate it. Folder rows (name, parent) stay editable, and the next push files its endpoints back under the document's folder. The *User-owned* tier is the **team layer**: seeded on create, with values only from a spec example or default (the Run view shows the rest as samples, with generated ones where the spec gave none: `SampleValue`, from the format, then the field name, then `minimum`/`maximum` and `minLength`/`maxLength`, stored as `fields.sample_value`, deterministic so a repeated push rewrites nothing); no OpenAPI import (push or file) writes the team layer after create; only the Postman enrich import does (ADR 038 §6). In a project without an integration, ADR 033 applies (an import resets by default). §6.2's detection was never built (ADR 028).

### 6.3 Manual content in a synced project

Allowed and untouched. A synced project can still hold hand-made endpoints, folders and Resources. Removal logic (§8) only looks at rows with a `source_key` (ADR 028 §2).

### 6.4 Deleting an integration

Its endpoints/folders/resources **stay** and become manual (their `source_*` columns are cleared). Snapshots and runs are deleted with it.

---

## 7. Folder Placement Algorithm

This runs in Postboy, from the facts in `x-postboy`, so the rules live in one place and can change without redeploying PMS/WMS.

### 7.1 Computing an operation's folder

1. **Explicit override wins:** if `group_override` is set, split it on `/`. That's the folder path. Stop.
2. Take `group_path` and **drop version segments** (matching `/^v\d+$/i`).
3. Take the controller base name: strip a trailing `Controller`. If it starts with the name of the last remaining namespace segment, strip that prefix too (`Pos\PosCartController` → `Cart`).
4. The folder path is the remaining namespace segments plus the controller base name. Every segment is **humanized** (StudlyCase → words, e.g. `DockSession` → "Dock Session"). **No pluralizing** — names stay as the developers wrote them (`Customers` and `Dock Session` both occur, and pluralizing mangles words like "Attendance").
5. **Collapse rules**, applied after all operations are computed, in this order:
   - **Single controller in a namespace:** if a namespace folder would contain exactly one controller folder and nothing else, that controller's endpoints go straight into the namespace folder (`Picking\PickingController` → `Picking`, not `Picking / Picking`).
   - **Single-endpoint controllers** (typically invokables: `HealthController`, `GetTenantStocksReportController`, `Auth\LoginController`) get no folder of their own. They go into the parent folder, or the project root if there's no namespace.
6. **Version collisions:** V1 and V2 endpoints of the same controller now share one folder. If two endpoints in a folder end up with the same name, append ` (v1)` / ` (v2)` from their dropped version segment.
7. **Closure routes** (`controller = null`) go to the project root.

The **group key** of a folder (`folders.source_key`) is its computed path joined with `/`, before humanizing (e.g. `Receiving/DockSession`). It's the folder's identity across syncs, so renaming the folder in Postboy doesn't break it.

### 7.2 Order

Endpoints are sorted by `x-postboy.order` (route registration order, the order developers wrote the routes in). A folder's order is the lowest `order` of anything inside it. The sync sets `order` only on items it placed itself.

### 7.3 Respecting human changes

- **Endpoint:** if `endpoint.folder_id === source_folder_id` (still where the sync put it), move it to the newly computed folder if that has changed. Otherwise a person moved it, so leave it. After placing, set `source_folder_id`.
- **Generated folder:** its name updates only while it equals `source_name`. It is re-parented only while its parent equals `source_parent_id`.
- **Cleanup:** after a sync, delete generated folders that are **completely empty** (no endpoints of any kind, no subfolders). Never delete manual folders.

### 7.4 Worked examples (verified against the repos on 2026-09-28)

WMS (`app/Http/Controllers/Api/V1/...`):

```
Auth                     ← AuthController (login, me, select-warehouse, logout)
Receiving/
  Purchase Invoice
  Dock Session
  Dock Session Line
Picking                  ← single controller in namespace
Feeding
Putaway
Purchasing               ← single controller (ManufacturerController)
Health · Config · …      ← single-endpoint controllers at the root
```

PMS (`app/Http/Controllers/Api/...`):

```
Customers, Pharmacy, Item, Users, …        ← flat V1 controllers at the root
Pos/
  Invoices
  Cart                   ← PosCartController (prefix "Pos" stripped)
  Cart Item              ← PosCartItemController
Auth                     ← Auth\LoginController + Auth\LogoutController, both single-endpoint → folder "Auth" holds both
User Attendance          ← V1 and V2 controllers merged; clashing names get "(v1)"/"(v2)"
Cash Register Activity   ← single controller in namespace (same for Invoice Return)
```

---

## 8. Removals

> **Superseded by ADR 037 §5 (2026-10-17): sync deletes for real.** A shared endpoint (no `local_owner_id`) with a `source_key` that is absent from **every current shared contract** (every non-local environment plus the Manual push) is permanently deleted, with its request DTO and fields, examples, request history and saved chain rules. Generated Resources no remaining endpoint references, and generated folders left empty, go with it. Hand-made endpoints, folders and Resources are never deleted (§6.3). Deletion is checked after each project-code push and after a contract is removed on the Integrations tab. A member's local-only rows are exempt from that rule: they are deleted only when their local environment expires, when the member is removed, or when their own local contract drops them, and a personal push never deletes a shared row or trips the safety net (ADR 037 §3). The reply's `removed` keeps its meaning; deletions are reported in `summary.deleted` and `deleted`. A Workflow step bound to a deleted endpoint keeps sending its own request, unlinked, and shows where it came from (`scenario_steps.detached_from`); a Login Token Automation whose login endpoint is deleted is switched off with a warning. A push that would delete more than 25% of the project's synced endpoints and more than 10 is refused with 409 unless it sends `allow_mass_delete: true`; a dry run lists what would be deleted and is never refused. Rows still marked "Removed from source" are deleted on the project's next project-code push or contract removal. The original rules below are kept as history.

- An endpoint whose key is missing from the new snapshot gets `source_removed_at = now()`. It is **not deleted**, because scenario steps, examples and history reference `endpoint_id`. UI: a muted "Removed from source" badge. A person deletes it when they're ready.
- If the key comes back later, `source_removed_at` is cleared and the row updates as usual.
- Generated Resources that no current snapshot references get `source_removed_at` too. Same rule: never auto-deleted.
- Phase 2: an endpoint counts as removed only when it's missing from **every** current snapshot of the integration (§10.3).

---

## 9. Diff and Sync-Run History

- The diff compares the **previous snapshot's spec** with the incoming one, per endpoint key. The result is `added` / `changed` (with field-level `details`) / `removed` / `unchanged`, plus `adopted` on the first sync.
- Field-level details walk the resolved schema, following `$ref`s. A change to a shared component therefore shows up under every endpoint that uses it, with a dotted path (`wallet.balance`).
- Warnings are computed by Postboy (the sender may add its own locally):
  - a `POST/PUT/PATCH` operation with no request body;
  - a `GET` list-style operation with no query parameters;
  - a 2xx response whose schema is empty or untyped.
- **History UI** (Project Settings → Integrations → a run): sha, branch, author, message, environment, status, counts, and the change list rendered as a readable list grouped by endpoint (Rule 13: JSON is never the only view).

---

## 10. Phase 2 — CI/CD Per Environment

> **Superseded by ADR 031 (2026-10-04).** This section stays as the original intent. ADR 031 stores each environment's *mapped* contract instead of a raw-spec snapshot (§10.3), drops the per-environment base URL (§10.4) and the run-history filter (§10.5, since there is no history since ADR 028), and defines the routes and UI.
>
> **Amended by ADR 037 (2026-10-17).** The active environment is each member's own selection (`environment_selections`), not the project-wide `environments.is_active` §10.3 relies on (the column is dropped). Besides the shared environments the deploy pipelines push with the project code, each member may push to a private `local` environment with a **personal sync code**; it is visible only to them and deleted 24 hours after its last push. Materialized rows (§10.3) take only **shared** contracts into account, so a local push never changes what anyone else sees; endpoints only a local contract has belong to their owner (`local_owner_id`) until a shared contract includes them. "Removed from source" (§10.3, last bullet) now means deleted from every shared contract, and the row is deleted (§8).

### 10.1 Scope

- `environment` in the push becomes meaningful. Each deploy pipeline (dev/staging/prod) runs the command with `--environment=<name>` after deploying.
- One current snapshot per (integration, environment). Contract views follow the **active environment** (D10). Endpoints and fields missing from it are greyed out with badges (D11).
- Environment find-or-create by exact name (D12). Base URL seeding per environment (§10.4).
- Optional: PR pipelines send `dry_run` for the target environment and post the returned diff as a PR comment. That's on the sender's side; Postboy only needs dry-run, which Phase 1 already has.

### 10.2 Environment resolution

`environment` → an `Environment` in the integration's project with **exactly** that name (case-sensitive). If there isn't one, create it (`is_active = false`, no variables except §10.4). The snapshot and run are stored with that `environment_id`.

The Phase 1 **`null`-environment snapshot** is kept and treated as one more source, labelled **"Manual push"** in the UI. Integration settings list the current snapshots (one per environment plus "Manual push") and allow **removing one**, e.g. once CI covers every environment, or when an environment is retired. Removing a snapshot recomputes presence (§10.3).

### 10.3 What gets stored and derived

- **Stored:** the current snapshot per (integration, environment) — the Phase 1 table, now with `environment_id` filled in.
- **Derived:**
  - an endpoint exists in E if its key is in E's current snapshot;
  - "only on development" means present in development and in no other current snapshot;
  - field-level differences come from comparing the same operation across two snapshots (same walker as §9);
  - an endpoint is removed from source (§8) only when it's absent from **all** current snapshots.

**Materialized rows** (Endpoint / RequestDTO / Resource / Field) hold the **union** across current snapshots, so everything that reads them today keeps working: body generation, drift validation, Postman export, Workflows. When two environments define the same field differently, the row takes the definition from the **most recently synced** snapshot.

**The per-environment view comes from an overlay, not from rewriting rows.** The active environment is stored project-wide (`environments.is_active`, ADR 001), and activating one is a cheap toggle. Re-materializing every synced contract on each switch would make it an expensive write. So the UI asks for a presence/definition overlay computed from snapshots. A proposed shape: `GET /projects/{project}/source-overlay?environment_id=` → for each synced endpoint, whether it's present in that environment and, for each field that differs, the environment's own definition and the environments where it exists. The ADR settles the exact shape and caching (the overlay only changes when a snapshot changes, so the snapshot hash works as a cache key).

### 10.4 Base URL per environment

The sender includes `source.app_url` (and `spec.servers[0].url` with server variables). When the sync **creates** an environment, it also creates that environment's base-URL variable from them, with server variables converted to `{{name}}`. Existing variables are never overwritten.

*(Settled 2026-10-21, UX-sync-no-base-url, user decision 2026-10-17: the project keeps its one Base URL. A push that names an environment and sends `source.app_url` sets an empty Base URL to `{{apiHost}}`, mirrors `apiHost` into every environment, and fills the pushed environment's `apiHost` from `app_url` while it is empty, never overwriting it. A personal push fills only the member's `local` and never the Base URL (ADR 037 §3). An absolute `servers[0].url` still seeds an empty Base URL first.)*

**To verify first:** how Postboy resolves the base URL per environment today (the project `base_url` column vs. a `base_url` environment variable, and the reserved-variable handling mentioned in Phase 8 B1). The Phase 2 ADR names the exact mechanism.

### 10.5 UI (active environment)

- **Sidebar:** endpoints not present in the active environment are greyed out, with chips for the environments where they exist ("development"). If no environment is active, nothing is greyed and each endpoint shows its presence chips.
- **Contract view:** shows the **active environment's** definition. A field missing from the active environment but present elsewhere appears greyed with "on: development". A field in the active environment that's missing from others gets "not on: production". A type difference shows as "production: string".
- **Run history:** filterable by environment.
- **Integration settings:** current snapshots with their environment, sha and synced-at; remove-snapshot action (§10.2).

### 10.6 Operational expectations of the sender

- **Timing:** run after migrations have completed in that environment's deploy, so Scramble reads the environment's real schema.
- **Failures:** non-fatal to the deploy. A Postboy outage must never block a release, and the next deploy's full snapshot repairs anything missed (D4).
- **Credentials:** one token per integration, shared by every environment's pipeline (stored as a secret pipeline variable).

---

## 11. Out of Scope (both phases)

- Postboy → code sync (two-way).
- Mapping error responses (4xx/5xx) as contract, header parameters, response headers. (A 401, 403, 404 or 422 is read as a **From contract** example only: ADR 038, 2026-11-25 and 2026-11-26 amendments.)
- Columns for validation constraints on `Field` (`format`, `min/max`, `pattern`). They go into the description until then.
- A promotion order between environments (dev → staging → prod), and environment name mapping (D12: add only if exact names prove inconvenient).
- WMS rollout. The design is the same; the sending command is extracted into a shared Composer package when WMS adopts it (see the PMS doc).

---

## 12. Done When

**Phase 1:** a project owner creates the `pms` integration and copies its token. Running `php artisan postboy:sync` in PMS fills the Postboy project with folders, endpoints, request DTOs and response Resources laid out per §7. Running it again with no code changes reports `unchanged`. Adding, changing or removing an endpoint in PMS and pushing again reports exactly that change. A manually moved or renamed endpoint stays where and how the person left it. An unknown key or a wrong token gets a 401 and the command exits non-zero. History shows every run in readable form. User docs are updated.

**Phase 2** (as amended by ADR 031: no base URL per environment, so the sentence about one below no longer holds): the PMS dev and prod deploy pipelines push with `--environment=development` / `production`. An endpoint merged to dev but not yet released shows as "only on development" when production is active. An endpoint with an extra parameter on dev shows that parameter as "on: development" under production and as a normal field under development. A new environment name creates the environment with a base URL. A Postboy outage doesn't fail a deploy.

---

## 13. Repo Facts This Design Relies On (verified 2026-09-28)

- **Folders** nest via `folders.parent_id` and have `order`. **Endpoints** have `folder_id`, `order`, `resource_id`, `request_schema_id`, `query_params` (`{key, value, enabled}[]`), `headers` (same shape), `path_params` (`Record<string,string>` for `:name` segments), `body`, `body_mode` (`form|urlencoded|raw`), `auth_type` (incl. `inherit`).
- **RequestDTO:** one owned per endpoint (`request_dtos.endpoint_id`), plus an optional reused one via `endpoints.request_schema_id` (ADR 009). The sync writes the **owned** DTO. Read-path precedence is `request_schema_id` first (ADR 009 addendum), so if a user sets `request_schema_id` on a synced endpoint it shadows the synced DTO. The ADR should decide whether synced endpoints lock `request_schema_id`.
- **Field** is polymorphic (`fieldable`: RequestDTO | Resource), with `type` (`string|integer|number|boolean|array|object|enum`), `required`, `nullable`, `default_value`, `example`, `enum_values`, `enum_labels` (import-only labels parallel to `enum_values`), `resource_id` (nested reference, ADR 014). `FieldService::assertValidResourceReference` only validates `resource_id` for Resource-owned fields; confirm DTO-owned fields may carry one. `docs/rules/architecture.md` → *Field Topology* ("flat fields only") predates ADR 014 and is stale.
- **Resource.parent_id** is whole-resource inheritance (ADR 014), not nesting. The sync doesn't use it.
- **Environments:** the active environment is each member's own selection (`environment_selections`, ADR 037 §1; `environments.is_active` was dropped); a null `environment_id` on that row is the account's saved "No Environment" choice (ADR 037 §1). New projects get `development` + `production` (`EnvironmentService::seedDefaults`).
- **Edit rights:** `ProjectMemberService::assertCanEdit` in every edit-gated service (ADR 025). The sync path has no user (§5.3).
- **Existing Postman import/export** is client-side TypeScript (`frontend/src/lib/importPostman.ts`, `exportPostman.ts`). The OpenAPI mapper here is **backend-side**, because CI calls the server directly.

---

## 14. Open Points From the Sending Side (added 2026-09-29, resolved 2026-09-30 by ADR 028)

Resolved: (1) the key is `rx`; (2) server-variable segments are in ADR 028 §4; (3) doesn't apply because there's no adoption, and the first push goes into a fresh project; (4) a relative server URL seeds nothing (ADR 028 §4); (5) folders now come from Scramble's tags instead of namespaces, so the tenant and landlord `NotProduction` controllers share a "Not Production" folder unless the landlord one carries `#[Group('Landlord/Not Production')]`; (6) no effect, because Postboy no longer reads `x-postboy`.

The PMS-side grilling (`pharmacy-management-system/docs/feature/postboy-source-sync.md`, D10–D17) changed a few things this doc and ADR 027 assumed. §4 is already updated in both docs; the rest is listed here for Postboy to settle.

1. **The key is `rx`, not `pms`.** PMS uses its existing `SyncSystem::RX` enum value. There is **one** integration for PMS: the tenant API and the landlord API go into one Postboy project as **one document**, so there is no `pms-landlord`. Examples elsewhere in this doc that say `pms` mean `rx`.
2. **Mapper (F4/F5): server-variable path segments.** §4 now says a `{name}` segment declared under `servers[0].variables` becomes `{{name}}` in the endpoint path and gets no `path_params` key. PMS sends `servers[0].url` = `/` and full paths from the host root, such as `/{tenant}/api/v1/customers` and `/api/v1/tenants/{code}`.
3. **Adoption normalization (ADR 027 §9) would strip `{{tenant}}`.** It strips a leading `{{…}}` base-URL variable, so `/{{tenant}}/api/v1/customers` would normalize to `/api/v1/customers` and could adopt the wrong hand-made endpoint (or miss the right one). Only a variable that stands for the whole base URL should be stripped, not a server variable that is part of the path. Check it against how the existing hand-made RX collection writes its URLs.
4. **§5.4 "Servers" example is superseded for PMS.** PMS sends `servers[0].url` = `/` (§4): no base URL at all. The project owner sets the project `base_url` (the host) by hand, and seeding must skip a relative server URL. The `tenant` project variable is created from point 2's rule instead of from the base URL. PMS also doesn't send `source.app_url` in Phase 1, so §10.4's per-environment seeding needs revisiting when Phase 2 starts. *(Settled 2026-10-21: `app_url` fills each environment's `apiHost`, §10.4.)*
5. **§7.4 PMS folders gain a few entries.** PMS pushes every API route, including `not-production` helpers, the closure `GET /user` and `GET database/export`: expect a tenant "Not Production" folder, "Landlord / Not Production" (with `GetTenantByCode` in "Landlord"), and the closure plus `BackupController` at the root. Landlord routes are registered before tenant routes, so they sort first by `order`.
6. **Closure routes** now send `action: null` and `group_path: []` (§4).
