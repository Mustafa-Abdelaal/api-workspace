# ADR 031 — Source Sync Phase 2: One Contract per Environment, Differences Down to the Field

**Status:** Accepted (see *Confirmation*). Replaces `docs/source-sync.md` §10 (Phase 2), which assumed the Phase 1 snapshots that ADR 028 removed. Amends ADR 028 §2 (change detection and removals for a push with an `environment`) and ADR 027 §1 (`environment` is no longer a 422 on the push).
**Date:** 2026-10-04
**Phase:** 8 (Track F)
**Amended by ADR 033 (2026-10-08):** by default (`override`) a push resets every endpoint its document has, so the last environment to push wins; §4's "don't rewrite each other" holds for `override: false`.
**Amended by ADR 037 (2026-10-17):** the selected environment is per account, not `environments.is_active` (§7, *Active environment*). Local environments (`environments.owner_id`) are private to their owner, and their contracts never write shared rows: §4's rows, removal rules and "in **no** contract" now count only **shared** contracts (every non-local environment plus the Manual push). The project code may not push to a local environment, and a personal code pushes only to its owner's (§1). A shared row in no shared contract is **deleted**, not marked (§4, §6), with a 409 safety net; local-only rows follow ADR 037 §3. Tagged environments (§3) exclude other members' local contracts. The reply's `removed` keeps §4's meaning; real deletions are reported in `summary.deleted` and `deleted`.
**Amended by ADR 038 (2026-10-17):** in a project with an integration, §4's row writes reach only the source layer: no OpenAPI import (push or file) writes the team layer after create; only the Postman enrich import does (ADR 038 §6).

---

## Context

Phase 1 (ADRs 027–030) shipped: one integration per project, a push that imports a whole OpenAPI document, and endpoints matched by `source_key` with a per-endpoint `source_hash`. The push rejects `environment` with a 422.

PMS deploys three environments (development, staging, production) from three branches. The user wants each environment's deploy to push its own contract, and Postboy to show which endpoints and fields exist where. They want this in Phase 8, with differences shown down to the field (asked 2026-10-04).

`docs/source-sync.md` §10 designed this on top of per-environment snapshots of the raw spec and a field-level differ. ADR 028 removed both. This ADR builds Phase 2 on what Phase 1 has instead: the mapper's `ImportPlan` (DB-free, already resolved to Postboy's endpoints, fields and Resources) and its hashes.

Facts this relies on (verified 2026-10-04):

- `environments.is_active` is project-wide, one active at a time (ADR 001). New projects get `development` and `production` (`EnvironmentService::seedDefaults`), so most pushes find their environment already there.
- Environment names have no unique index, and the connection collation is case-insensitive (`backend/CLAUDE.md`).
- A project has one Base URL. Project- and Environment-scope `baseUrl` variables are reserved and hidden since 2026-09-12 (`isReservedBaseUrlKey`, `frontend/src/lib/interpolation.ts`).

## Decision

### 1. The push names an environment

`environment` on `PUT /api/integrations/{key}/sync` becomes a nullable string of 1–255 characters, with no leading or trailing whitespace (that is a 422). The sync route skips TrimStrings, and `"production "` from a CI template would otherwise create a second environment. It names an environment in the integration's project by **exact, case-sensitive** name. The comparison happens in PHP, because the collation would match `Production` to `production`. If several environments have exactly that name, the oldest one wins.

If none does, the push creates it, inactive. It gets every variable key its siblings have, with empty values, the same as an environment a person creates (`EnvironmentService::seedVariableKeysFromSiblings`). A dry run creates it inside the rolled-back transaction, so nothing is kept.

The file import (`POST …/openapi-import`) still rejects `environment` (ADR 028 §1). It adds and updates rows and never stores a contract (§3).

The response's `environment` echoes the name it was given (`null` for a push without one).

### 2. Each environment's contract is stored as the mapped plan

A new table holds the current contract per (integration, environment):

| Column | Meaning |
| :--- | :--- |
| `id` | ULID |
| `project_integration_id` | FK, cascade. Deleting the integration drops every environment's contract. Imported rows stay, as ADR 028 §6 says. |
| `environment_id` | nullable FK, cascade. `null` is the **Manual push**: a push without `environment`, which is how every Phase 1 push arrived. Deleting an environment drops its contract (§6). |
| `contract` | JSON: the `ImportPlan` this environment last pushed, as data (below) |
| `source` | JSON: the last push's `source` metadata (sha, branch, author, message, app_url, generator) |
| `summary` | JSON: the last push's counts |
| `synced_at` | when this environment last pushed |

There is one row per (integration, environment). For `null`, the application enforces this (ADR 001's pattern), which is safe because every push already holds the project's row lock (ADR 028 §2). **Every push that isn't a dry run writes its row, whatever its status**, so a first push whose rows all match (`unchanged`) still stores its contract. Table and model names are the implementation's choice.

`contract` stores the following, using the mapper's `PlannedField` data minus `sample` for fields:

- **Per endpoint key:** the `source_hash`, a **comparison hash** (below), method, path, path-param keys, query-param keys with their `required` flag, request fields, the response Resource key, shape and under-`data` flag, and the endpoint's extra response fields.
- **Per Resource key:** its fields and a hash of them.

Name, folder, auth and body are left out, because they are set on create only and never compared. This is Postboy's own mapped form, not the raw spec, so no normalizer or raw-spec differ comes back.

The **comparison hash** covers exactly what the Contract view compares (§7):

- query-param keys and `required`;
- request fields, extra response fields and the response Resource's own fields, each by name, type, required and nullable;
- the response shape, the under-`data` flag and the response Resource key.

`source_hash` also changes for descriptions, examples, formats, enum values and nested Resources at any depth. A "differs" badge built on it would point at differences the Contract view never shows, so the badge uses the comparison hash instead (§7).

### 3. Presence is derived, never stored on rows

- An endpoint **exists in** environment E when its `source_key` is in E's contract.
- **Tagged environments** are the environments that have a contract. *(Since ADR 037 §3, another member's local environment is never a tagged environment for the viewer; only the viewer's own local contract can be.)* The Manual push is not an environment. Presence chips only ever name tagged environments; an environment that never pushed isn't "missing" anything.
- An endpoint in no environment's contract is **untagged**. That covers a file import, a project that hasn't pushed with an environment, a hand-made endpoint, and an endpoint only the Manual push has. Untagged endpoints are never greyed and show no chips.

No column or tag table on `endpoints`. Presence changes only when a contract changes, so it is read straight from the contracts table.

### 4. What a push changes

The push compares against **its own source's** previous contract (an environment, or the Manual push). On that source's first push, it compares against the rows instead (ADR 028 §2), so the first development push into a project built by Phase 1 doesn't report every endpoint `added`.

For each operation in the document:

- **added:** no row has the key (on a first push, or because a person deleted the endpoint), or the row isn't marked removed and the source's previous contract doesn't have the key (another source or a file import made the row).
- **changed:** the row is marked removed (this wins over `added`, so a key that returns reads as `changed`, as in Phase 1), or the key's `source_hash` differs from the source's previous contract (on a first push: from the row), or the row is misplaced (ADR 029 §3).
- **unchanged:** neither.

**Rows** (endpoints, request DTOs, endpoint fields) keep the union of all sources. An `added` or `changed` endpoint's contract parts are rewritten only when its row's `source_hash` differs from the pushed one. The row therefore holds the definition from the most recent push that **changed** it. This refines `docs/source-sync.md` §10.3 ("the most recently synced snapshot"): alternating pushes from two environments that disagree don't rewrite each other's rows on every deploy.

**Resources:** a Resource's fields are rewritten when its hash differs from the source's previous contract (always on a first push, and always for a Resource the push has to create). Phase 1 rewrote every reachable Resource on any push that changed anything. Now a hand-edited imported Resource is restored only when its source's contract for that Resource changes. The user docs say so.

**Removal marks** (`source_removed_at`):

- Every key in the document has its mark cleared, whether or not the row is rewritten.
- After the push replaces its source's contract, a row is **newly marked** when it is not in the document, not already marked, and its key is in **no** contract of the integration. *(Superseded by ADR 037 §5: such a row is deleted when its key is in no **shared** contract; local contracts don't count.)* That includes rows no push ever stored, such as rows from a later file import, which matches Phase 1.

**What the reply reports as `removed`:** the newly marked rows, plus keys the source's previous contract had that the document doesn't. The second group covers an endpoint dropped from development while production still has it: development's CI sees it removed, but the row stays unmarked because production still has it. Nothing is ever marked without being reported. On a first push the second group is empty, so staging's first push doesn't list endpoints only development has. *(ADR 037 §5 keeps this meaning of `removed`. The first group is now rows deleted rather than marked; they are also listed in the additive `summary.deleted` and `deleted`.)*

**Status** is `unchanged` when nothing is added, changed or reported removed.

A project that never sends `environment` keeps Phase 1's behavior for endpoints, removals and the reply, with the Resource difference above and two more. A file-imported endpoint that a later push first contains is `added` to the push's source, where Phase 1 compared it with the row. A pushed endpoint that a later file import changed is not restored by the next push of the same contract: the baseline is the source's stored contract, so it reads `unchanged` until that operation changes in the push. A returning key whose row already has the pushed contract only loses its mark; Phase 1 rewrote it.

**Transient on rollout:** in the first deploy round after a project starts sending `environment`, an endpoint that only a not-yet-pushed environment has can be marked removed by the first environment to push. It clears when the other environment pushes. Phase 1 behaves the same way.

### 5. No base URL per environment

`docs/source-sync.md` §10.4 planned to seed a base URL per environment from `source.app_url`. That plan is dropped. Since 2026-09-12, a project has exactly one Base URL. A Project- or Environment-scope `baseUrl` variable is reserved and hidden, and a different host per environment is deliberately not supported (`isReservedBaseUrlKey`, the `BaseUrlSource` comment in `frontend/src/lib/interpolation.ts`, `docs/handbook/user-guide/project-management.md`). Seeding a per-environment base URL would reverse a product decision, so it needs the user first.

A push with an environment seeds what Phase 1 seeds (ADR 028 §4: an empty project Base URL from an absolute `servers[0].url`, and project variables from server variables), and nothing per environment. *(Amended by ADR 032: every `{{name}}` the import writes, server variables included, becomes an environment variable in every environment.)* `source.app_url` is stored with the contract's `source` and shown on the Integrations tab. *(Amended 2026-10-21, UX-sync-no-base-url, user decision 2026-10-17: the one Base URL stays, and the host per environment is a normal variable. A push that names an environment and sends `source.app_url` sets an empty Base URL to `{{apiHost}}`, mirrors `apiHost` into every environment and fills the pushed environment's `apiHost` from `app_url` while it is empty, never overwriting it; a personal push fills only its member's `local` and never the Base URL, ADR 037 §3. An absolute `servers[0].url` still seeds the Base URL first.)*

### 6. Reading it, and removing a source

- **Presence, project-wide:** `GET /api/projects/{project}/source-environments` (members, 404 otherwise). It returns the integration's contracts (`id`, `environment` as `{id, name}` or `null`, `source`, `summary`, `synced_at`). For each endpoint key it also returns the contracts the key appears in, with its comparison hash in each. The sidebar and the endpoint view derive greying, chips and "differs" from this. TanStack Query caches it per project and invalidates it when the project's endpoints are refetched.
- **One endpoint across environments:** `GET /api/endpoints/{endpoint}/source-environments` (members, 404 cross-tenant). It returns that endpoint's stored contract in each contract that has its key, plus the own fields of its response Resource from that contract's Resource map. The Contract view compares these per field name.
- **Removing one source:** `DELETE /api/integrations/{integration}/contracts/{contract}` (owner only, like the rest of integration management, ADR 027 §2). A contract that isn't under `{integration}` is a 404. It drops the contract, then newly marks the rows whose keys were **in the dropped contract** and are in no remaining one. *(Superseded by ADR 037 §5: those rows are deleted when no remaining shared contract has them, behind the same safety net and a confirm dialog with the counts.)* Dropping the **last** contract marks nothing: no remaining source has spoken, so nothing is known to be gone. Use it when CI covers every environment and the Manual push is stale, or when an environment is retired.
- **Deleting an environment** drops its contract through the FK and marks nothing. Its endpoints become untagged where no other contract has them. The next push marks them if its document lacks them (§4).

### 7. What the UI shows

**Active environment.** *(Since ADR 037 §1 the governing environment is the viewer's own selection, and another member's local environment is never shown.)* "Active" is the environment the client governs with, `useGoverningEnvironment(projectId)` (FE-03), as D10/D11 decided. An active environment **without** a contract (a personal `Local`, or `production` before its first push) counts as none active. Otherwise, activating one would grey the whole sidebar.

**Sidebar.** Under an active tagged environment, an endpoint tagged elsewhere but not in it is greyed (still clickable), with a chip naming where it does exist ("only on development", or the list). With no active tagged environment, nothing is greyed, and a tagged endpoint missing from some tagged environment shows the environments it is in as chips.

**Endpoint view.** The badge strip gains an **environments** badge (where the endpoint exists). It also gains a **"Contract differs on production"** badge when the endpoint's comparison hash differs between tagged environments. Each badge has a popover explaining it, like the F6 badges.

**Contract view, field-level.** Request fields, query params, extra response fields and the response Resource's own fields are compared by name across the tagged environments that have the endpoint. Fields are compared on type, required and nullable; required and nullable read as words. The comparison is relative to the active tagged environment, or to the most recently synced one when none is active:

- a field the active environment lacks but others have is greyed, with "on: development";
- a field only some environments have gets "not on: production";
- a type, required or nullable difference shows as "production: string";
- a field another environment has that the row doesn't (because a different environment pushed last) is listed under the table as "Also on development: `wallet` (string)".

**Fields of nested Resources** (a field's linked Resource, at any depth) are not compared.

*Refinement (F13, 2026-10-04):* presence (greyed, "on:", "not on:") is judged against that reference environment, but a type, required or nullable difference is judged against the row as the table shows it. The row holds whichever environment's push last changed it (§4), so this names every environment whose contract disagrees with what the user reads, including the reference itself. Query parameters have no row table in the Contract view, so their `required` differences are judged against the reference. The Resource's own fields are compared only across environments whose response names the linked Resource.

**Integrations tab.** A list of the stored contracts, each with its environment (or "Manual push"), outcome counts, sha, branch, app URL and synced time, readable per Rule 13. The owner can remove one (confirm dialog that says what it marks).

## Consequences

- **Additive only.** One new table, one new `environment` behavior on the push (accepting what was a 422), additive fields on the push reply (`environment` is now set) and on `ProjectIntegrationResource` if the tab needs them, plus three routes. No change to existing columns, so no destructive migration.
- **Existing projects keep working.** Until a project pushes with an `environment`, nothing is tagged or greyed, and endpoints, removals and the reply follow Phase 1 (§4 notes the Resource difference). The first push of any kind stores its source's contract.
- **Not compared:** fields of nested Resources (at any depth), descriptions, examples, formats, enum values, headers, and anything ADR 028 §4 ignores. Comparing nested Resources would mean walking `resourceKey` links across the stored Resource maps. That can be added later without breaking anything, if wanted.
- **No per-environment base URL** (§5): `docs/source-sync.md` §12's "creates the environment with a base URL" no longer holds. Reversing that needs the 2026-09-12 decision revisited first.
- **The sender (PMS)** has to send `environment` (trimmed) and `source` (including `app_url`), and run the command from each environment's deploy after migrations, without failing the deploy. That work is in the PMS repo. `docs/source-sync.md` §4 is amended here, and its PMS copy has to take the same amendment.
- **Slices:** F9 this ADR → F10 the push with an environment (storage, change detection, removals) → F11 the read routes and removing a contract → F12 presence in the sidebar and endpoint view → F13 field-level differences in the Contract view → F14 the Integrations tab's environments. Each slice updates README and the handbook for what it changes (Rule 11). F14 also does the final pass and removes the backlog entry.

## Confirmation

On 2026-10-04 the user asked to implement `docs/source-sync.md` Phase 2 ("tags based on environment"). Given a choice between endpoint-level tags with a "contract differs" badge and field-level differences, they chose **field-level differences**, and they chose to **build it now in Phase 8 Track F**. The storage shape (the mapped plan instead of the raw spec), per-environment change detection, the removal rule, the Manual push source and the routes are the agent's choices under CLAUDE.md §1a.
