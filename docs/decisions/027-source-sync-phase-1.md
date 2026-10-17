# ADR 027 — Source Sync, Phase 1 (Integration Push)

**Status:** Accepted (see *Confirmation*). **Partly superseded by ADR 028** (2026-09-30): §6 storage (except `fields.description`), §7, §8, §9, the runs route and `source` objects in §10, and the F4–F7 slice list no longer apply; §2 loses run history, §4 allows one integration per project, and §5's lock moves to the project row. See ADR 028 *What ADR 027 keeps and loses*. **Amended by ADR 037** (2026-10-17): §3's push acts as the integration only with the project code; a personal sync code acts as its user.
**Date:** 2026-09-28
**Phase:** 8 (Track F, item F1)

---

## Context

`docs/source-sync.md` is the agreed design for letting a Laravel backend (first PMS, later WMS) push its OpenAPI contract into a Postboy project. Its decisions D1–D13, the wire contract (§4), the mapping (§5.4), the ownership tiers (§6), the folder algorithm (§7), removals (§8) and the diff (§9) are settled and are not repeated here. This ADR covers **Phase 1 only** (§5: manual push, one contract per project, `environment` always `null`). It settles what that design leaves to "the ADR": permissions, the credential, how the token-authenticated write path relates to the member edit check (ADR 025), storage shape, code placement, and the few places where the repo differs from what the design assumed.

What exists today, and matters here:

- **Edit rights.** `ProjectMemberService::assertCanEdit` is the one backend check for "may edit this project" (ADR 025). Every write service calls it with the authenticated `User`. Owner-only actions (member management) use a private `enforceOwner` that 404s a non-owner (`projects.created_by`).
- **Fields have no description.** `fields` has `name, type, required, nullable, default_value, example, enum_values, resource_id` and no `description` or `order` column. §5.4 of the design assumed a description to append OpenAPI constraints to.
- **Request schemas.** An endpoint's owned DTO (`request_dtos.endpoint_id`) can be shadowed by a reused one through `endpoints.request_schema_id`, which wins on read (ADR 009 addendum).
- **Body limits.** `backend/docker/php.ini` and `nginx.conf.template` accept 50 MB, so a 10 MB cap has to be enforced by the app.
- **No Action classes exist.** `docs/rules/backend.md` allows one only for multi-model transactions or cross-domain orchestration, and cross-domain queries must go through injected services.

## Decision

### 1. Scope

Phase 8 **Track F** implements Phase 1 of `docs/source-sync.md` (§5 plus §6–§9). Phase 2 (per-environment snapshots, the overlay, environment find-or-create) stays out of scope. A push whose `environment` is not `null` gets a **422** (`Per-environment sync is not available yet.`). The wire contract already says Phase 1 senders always omit it, so this doesn't change the shared §4 text.

### 2. Who manages integrations — owner manages, every member sees

- **Create, rotate token, delete:** the project **owner** only (`projects.created_by`). Anyone else gets a **404**, the same as the owner-only member endpoints (`enforceOwner`).
- **List integrations and read run history:** every project member, including view-only ones. Non-members get a 404 (hide-existence, Rule 8).
- Rationale: a token writes contracts with no member check (§3), so creating one amounts to granting edit rights. That's the owner's call, the same as adding an editor. Seeing what the sync did is harmless and useful to everyone who reads the contract.

### 3. The push acts as the integration, not as a user

`PUT /api/integrations/{key}/sync` has no Sanctum user. The push authenticates as the **integration**, and the owner's act of creating it is the grant. Every sync write goes through **integration-path methods** on the owning services: they take a `ProjectIntegration` instead of a `User`, never call `assertCanEdit`, and only touch rows in `$integration->project_id`. This is the one sanctioned bypass of ADR 025's check. It is explicit and easy to grep for, because no user-path method gains an "optional user" parameter.

### 4. The credential

- Token format `pbi_` + 40 random alphanumerics (`Str::random`). Stored as `token_hash` (SHA-256 hex) plus `token_last_four`, never in plain text. The plain token appears **once**, in the create and rotate responses only. Rotating replaces the hash at once, so the old token stops working immediately.
- Verification compares with `hash_equals`. An unknown key and a wrong or missing token both return **401** `Unknown integration or invalid token.`, so keys can't be probed through the ingest route.
- `key` matches `^[a-z0-9][a-z0-9-]{1,62}$`, is **unique globally** (D5), and can't be changed after creation. Creating a key that's already taken returns a 422 (`This key is already in use.`), even when another project holds it. This reveals that the key exists, which is acceptable: the key identifies and the token authenticates (D6). One project may hold several integrations (for example `pms` and `pms-landlord`).

### 5. Transport

The route sits outside `auth:sanctum`. Middleware runs in this order:

1. `throttle:integration-sync`: 30 per minute **per key and client IP** (429). The key is close to public (a hard-coded enum in the source repo, D5), so a limit keyed by the key alone would let anyone lock the real sender out by spamming junk tokens. Token guessing is infeasible anyway at 62^40.
2. A payload cap: a `Content-Length` header or an actual body over **10 MB** returns **413** (a chunked request has no `Content-Length`, so the body length is checked too).
3. Integration-token authentication (401), which puts the resolved integration on the request.
4. The FormRequest (422): `spec` required and an object; `spec.openapi` starts with `3.`; `spec.paths` is an object; `spec.x-postboy.schema_version`, if present, is `1`; `dry_run` is a boolean; `environment` is `null` (§1); `source` is an object of optional strings.

Pushes to one integration are **serialized** by `lockForUpdate()` on its row inside the transaction. A second push waits for the lock instead of getting a 409.

Rule 8's cross-tenant tier has no 404 form on this route, because an unknown key is a 401 by design. For the sync route, "cross-tenant" means a valid token for integration A sent with key B, and it gets the same 401.

### 6. Storage — additive, with the environment dimension already present (D13)

New tables (ULID PKs, Rule 4):

| Table | Columns |
| :--- | :--- |
| `project_integrations` | `id`, `project_id` (FK cascade), `key` (string 64, unique), `token_hash` (char 64), `token_last_four` (char 4), `created_by` (FK users), `last_synced_at` (nullable), timestamps |
| `integration_snapshots` | `id`, `integration_id` (FK cascade), `environment_id` (nullable FK → environments, cascade; always `null` in Phase 1), `spec` (json, normalized), `spec_hash` (char 64), `source` (json, nullable), `synced_at`. One row per (integration, environment), enforced in the service (the `null` case can't use a unique index, the same as ADR 001's `is_active`) |
| `integration_sync_runs` | `id`, `integration_id` (FK cascade), `environment_id` (nullable), `status` (`applied \| unchanged \| dry_run \| failed`), `summary`, `changes`, `warnings`, `source` (json), `error` (text, nullable), `created_at`. The latest **200** per integration are kept, and older ones are pruned when a run is recorded. No full spec is stored. |

Link data goes in **additive nullable columns** on the synced tables, not side tables. Every list query already loads these rows, and a side table would add a join to each of them.

| Table | Columns |
| :--- | :--- |
| `endpoints` | `source_integration_id` (FK nullOnDelete), `source_key`, `source_removed_at`, `source_folder_id`, `source_name`, `source_description`; unique (`source_integration_id`, `source_key`) |
| `resources` | `source_integration_id` (FK nullOnDelete), `source_key`, `source_removed_at`; unique (`source_integration_id`, `source_key`) |
| `folders` | `source_integration_id` (FK nullOnDelete), `source_key`, `source_name`, `source_parent_id`; unique (`source_integration_id`, `source_key`) |
| `fields` | `description` (text, nullable) — user-confirmed (see *Confirmation*) |

`source_folder_id` and `source_parent_id` are plain nullable ULID columns with no FK, because they record what the sync last wrote and may point at a folder a person has since deleted. Deleting an integration clears every `source_*` column of its rows in the same transaction (§6.4 of the design). The `nullOnDelete` FKs are only a backstop.

`fields.description` is a general field property. People can edit it on manual fields, and the sync writes the OpenAPI `description` plus the readable constraints into it (`format: date · max 255`, design §5.4). It's also additive in `FieldResource`, the field DTO and the field editors.

### 7. Code placement

- `ProjectIntegrationService`: CRUD, token issuing and rotation, and `authenticate(key, token)`.
- `SourceSyncService`: the one orchestrator for a push (lock, normalize and hash, diff, dry run, apply, record the run and the snapshot). It writes endpoints, folders, resources, DTOs and fields **through the integration-path methods of their own services** (§3), which keeps backend.md's rule that cross-domain queries go through injected services.
- DB-free helpers in `App\Services\SourceSync\`: the spec normalizer, the OpenAPI → contract mapper, the folder planner (design §7) and the contract differ (design §9). They are plain classes with no model access, so they can be unit tested without a database.

No Action class and no new abstraction layer (Rule 9).

### 8. Contract parts are read-only while an endpoint or resource is linked — server-enforced

The design only requires read-only in the UI. Postboy also **rejects** the edit with a 422 (`Managed by the "<key>" sync.`) — only when a protected value **differs** from the stored one, since the frontend's Save sends `method` and `path` with every save, including header-, auth- and body-only edits, which stay the user's (design §6.1). The reason for enforcing it server-side is that an edit that the next push silently overwrites is worse than an error, and API users bypass the UI. Protected while `source_integration_id` is set:

- endpoint `method`, `path`, `resource_id`, `request_schema_id`;
- the owned request DTO (create, update, delete) and its fields;
- a synced resource's `name` and `parent_id`, and its fields.

Deleting a synced endpoint or resource is **allowed**: that's how a person clears a "Removed from source" row. Query-param and path-param rows share JSON columns with user-owned values, so their **key sets** are read-only in the UI only, and the sync re-applies them on every push anyway.

`request_schema_id` on a synced endpoint is set to `null` by every apply (adoption included) and is locked by the rule above. The synced DTO is always the one that's read (design §13).

### 9. Normalization, failures and mapping details

- **Normalize:** recursively sort the keys of JSON objects (lists keep their order) and drop `info.version`. `spec_hash` = SHA-256 of the normalized JSON (unescaped slashes and unicode). The snapshot stores the normalized spec, and the next diff runs against it.
- **Failure after validation:** roll back, record a `failed` run with the exception's class and message (truncated) outside the transaction, and return **500** `The sync could not be applied.`. Internal detail goes only into run history, which only members can see.
- **Adoption** (design §5.4) applies on **any** push, not just the first. An incoming key with no linked endpoint adopts the oldest **manual** endpoint with the same method and normalized path. Normalizing a path turns `:x`, `{x}`, `{x?}` and `{{x}}` segments into `{}`, strips a leading `{{…}}` base-URL variable, and ignores a trailing slash. A key can come back after a person deleted its endpoint, and adopting a manual copy then beats creating a duplicate. The same holds for **components:** a schema with no linked Resource adopts an unlinked manual Resource with the exact same name in the project. Without this, a hand-made `CustomerResource` would be duplicated.
- **Operations with no `x-postboy`** (any other OpenAPI producer, D3) go to the project root, ordered by their position in the document.
- Anything else the mapper has to decide at the edges (a root-array response, field identity on re-apply, field order, and whether a DTO-owned field may carry `resource_id` for nested request objects — `FieldService::assertValidResourceReference` only checks Resource-owned fields today, design §13) is settled in the F4/F5 slices against the drift validator and body generator. Each choice is recorded in that commit's `Decisions:`.

### 10. API surface (all new, all additive)

| Method | Route | Who |
| :--- | :--- | :--- |
| `GET` | `/api/projects/{project}/integrations` | members |
| `POST` | `/api/projects/{project}/integrations` | owner; the response includes `token` once |
| `POST` | `/api/integrations/{integration}/rotate-token` | owner; the response includes `token` once |
| `DELETE` | `/api/integrations/{integration}` | owner |
| `GET` | `/api/integrations/{integration}/runs` | members |
| `PUT` | `/api/integrations/{key}/sync` | integration token (wire contract, design §4) |

Synced rows expose an additive, nullable `source` object on `EndpointResource`, `ResourceResource` and `FolderResource`. It carries the integration key and `removed_at`, and for endpoints the sync-managed query keys. The UI builds its "synced" and "Removed from source" markers from it.

## Consequences

- Backend: three new tables, link columns on `endpoints`/`resources`/`folders`, `fields.description`. Two new services plus four DB-free helpers. Integration-path methods on `EndpointService`, `FolderService`, `ResourceService`, `RequestDTOService`, `FieldService` (and `ProjectVariableService`/`ProjectService` for the §5.4 server seeding). A new middleware, a rate limiter, and the read-only guards in §8.
- Frontend: Project Settings → **Integrations** (manage for the owner, read for members, run history rendered readably per Rule 13), synced/removed markers on endpoints and resources, read-only contract editors on synced rows, and a description on fields.
- Docs: README Feature Guide and a handbook page for integrations and sync. `docs/source-sync.md` stays the design of record. `docs/backlog.md` keeps only a pointer to Phase 2 (§10 of the design), which stays deferred. `docs/rules/architecture.md` § edit rights names the §3 exception.
- Slices: F1 this ADR and the phase entry → F2 integration management API → F3 Integrations tab → F4 the ingest route through dry run and diff → F5 apply → F6 run history UI → F7 synced markers and read-only contract.

## Confirmation

The design (`docs/source-sync.md`, D1–D13) was agreed with the user on 2026-09-28. The three points it left for the user were asked and answered the same day, before F2 started:

1. **Placement: Phase 8 Track F.** Not a separate Phase 9 and not deferred until Phase 8 closes.
2. **Permissions: the owner manages and every member sees** (§2), as proposed.
3. **Field descriptions: add `fields.description`** (§6) rather than keeping constraints only in the snapshot.

The rest (§3–§10) is implementation detail the agent owns under CLAUDE.md §1a. §8's server-side enforcement goes beyond the design's UI-only read-only and is the agent's call, not a user confirmation. It is recorded here so the F-slices and the reviewer have one reference.
