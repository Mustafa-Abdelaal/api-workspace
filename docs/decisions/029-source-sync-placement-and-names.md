# ADR 029 — Source Sync: Folders From the Path Scope, Names From Method and Path, Root Endpoints Re-homed

**Status:** Accepted. Amends ADR 028 §3 (folder is no longer "on create only" for an endpoint at the root) and §4 (*Name*, *Folder*).
**Date:** 2026-10-04
**Phase:** 8 (Track F)

---

## Context

The first real PMS pushes showed three problems with ADR 028's placement and naming:

1. **A deleted folder never comes back.** Deleting a folder re-homes its endpoints to the project root. Placement is create-only, so a later push found those endpoints `unchanged` and left them at the root.
2. **Tenant and landlord APIs share folders.** PMS serves two APIs from one controller set, the tenant API under `/{tenant}/api/v1/...` and the landlord API under `/api/v1/...`. `tags[0]` is the controller, so `/{tenant}/api/v1/not-production/update-barcode` and `/api/v1/not-production/update-statement` landed in one **Not Production** folder.
3. **Names depend on how the sender documents routes.** `summary` is Scramble's phpdoc first line, so the same kind of endpoint is "Display the specified resource", "POST /run-payout-activation" or a humanized `operationId` (`Not production update statement`, `V1 customers update 32`) depending on the controller's comments.

## Decision

The user asked for each of these on 2026-10-04.

### 1. Folder = path scope, then `tags[0]`

The folder path is the **scope** of the path followed by `tags[0]` (split on `/`, as before). The scope is the leading segments of the path that are:

- a **server variable** (`{tenant}` when `servers[0].variables` declares `tenant`), contributing its name;
- a **version** (`v1`, `v2`, matching `^v\d+$`), contributing it lower-cased;
- a literal **`api`**, contributing nothing.

The scope ends at the first other segment; a path parameter that is not a server variable ends it too. Every scope name and tag segment is humanized, so `/{tenant}/api/v1/media/{media_id}` tagged `Media` goes to **Tenant / V1 / Media**, and `/api/v1/not-production/update-statement` tagged `NotProduction` to **V1 / Not Production**. A path with a scope but no tag is filed in the scope's folder; neither means the project root.

### 2. Name = method and path only

`summary`, `operationId` and `description` no longer feed the name (`description` still fills the endpoint's description). The name is derived from the path after the scope (which the folder already says):

| Shape | Name |
| :--- | :--- |
| ends in a parameter (not POST) | `GET` Show · `PUT`/`PATCH` Update · `DELETE` Delete, plus the singular last literal: `GET /customers/{id}` → "Show customer" |
| last segment is plural | `GET` → "List customers"; other methods → verb plus the singular: `POST /customers` → "Create customer" |
| last segment starts with an action verb (a fixed list: run, update, assign, search, start, …) | as written: `run-payout-activation` → "Run payout activation"; a single verb, or `…-all`, is led by its parent: `/trips/{trip}/start` → "Trip start", `/notifications/read-all` → "Notification read all" |
| any other last segment | a single word is led by its parent; otherwise `GET` as written ("Payout activation status"), other methods verb plus the phrase ("Create pharmacy") |
| nothing literal left | `METHOD path` |

A `PATCH` whose path also has a `PUT` in the document gets " (partial)" so the pair stays apart. `media`, `data`, `info`, `news` and `metadata` are never singularized, and words of three letters or fewer (`pos`) are left alone. Names remain set on create only (ADR 028 §3).

### 3. An endpoint at the root is re-homed

An import treats an endpoint as **`changed`** when it sits at the project root (`folder_id` null) although the document files it in a folder. It is put into that folder, last among its siblings. Nothing else about it is rewritten when its contract hash is current: name, description, body and headers stay the user's. An endpoint the user moved into **another folder** is left there, and one the document gives no folder stays at the root.

The cost: an endpoint the user deliberately keeps at the root of a synced project is filed back by the next push or file import. Without a stored source folder there is no way to tell that from a deleted folder, and ADR 028 dropped that column. If this proves annoying, the answer is a `source_folder_id` column that records where an import put the endpoint (an additive change and its own decision), not a flag.

Existing endpoints are not moved when the scope changes how new ones are placed; only a root endpoint is.

## Consequences

- ADR 028 §4's *Name* and *Folder* bullets are replaced by §1 and §2 above; its "folder … on create only" row in §3 holds except for §3 here.
- The first push into a project built under ADR 028 files only *new* endpoints by the new rules; an existing project is best re-imported into a fresh one, as ADR 028 already advises for the first push.
- The wire contract (`docs/source-sync.md` §4) stays the same: the sender sends standard OpenAPI, and the operation fields Postboy reads shrink (`summary` and `operationId` are no longer read).

---

## Amended 2026-11-12 (UX-sync-folder-fragmentation; landed 2026-11-15, `638d7c4a`)

A folder is now created only when the imported document places **two or more endpoints** in that folder (or in any subfolder below it) — for a shared push the count also includes the other shared environments' stored contracts, as the 2026-11-26 amendment below supersedes the document-only count. A tag with only one endpoint no longer gets its own folder; the endpoint is filed in the nearest ancestor folder that has ≥2 endpoints (or the project root). When a later push adds a second endpoint under the same tag, the folder is created and both endpoints are placed in it. Generated folders left empty by this collapse are removed, then their emptied generated parents (hand-made folders are never deleted). Folder placement remains source-layer (ADR 038 §2) and is written as ADR 038 §2 says: on every push in a project with an integration; on a file import with override on, or for an endpoint at the root that the document files in a folder, otherwise. The folder structure is not part of the contract hash. The endpoint is moved, not re-created, so its team layer, history, examples and Workflow steps stay.

Four more rules:

- **A folder a login area targets is kept** (ADR 039): no endpoint is collapsed out of it, and it is never removed while targeted, by this importer or by real deletion (`SyncDeletionService::deleteEmptyFolders` is shared), so a sync never switches the login an endpoint sends or deletes the target. A folder that still holds a member's local-only rows stays the same way, and the synced endpoint moves to the parent.
- **Counting is per imported document for a personal push and the file import**, and across every shared environment's stored contract for a shared push (2026-11-26 amendment below): two environments that document different sibling sets no longer take turns placing a shared endpoint, though a key both documents carry still files by the pushing document's own tag (so a same-key/different-tag disagreement keeps flipping).
- **A hand-made folder with the same name as a tag that collapsed is not reused** for that endpoint.
- **In a project with an integration a folder move alone is not a `changed` entry** in the push summary (ADR 038 §2: name, description and folder are source layer); without an integration it still counts, as the only way the endpoint is put back. A dry run and a push refused by the mass-delete net (409) keep everything, folders included. A personal (local) push behaves the same on its own document and only for the member's own rows; shared rows stay where they are.

---

## Amended 2026-11-26 (UX-sync-folder-counts-across-environments)

A **shared push** (the project code, `localOwner === null`) now counts the endpoints of every *other* shared environment's stored contract when it decides folders, not only its own document. A shared endpoint therefore stays in its folder while any shared environment still has a sibling in it, and no longer flips between a folder and its parent from one deploy's push to the next. Each stored contract endpoint records its folder path **before** collapse under a new `folder` key (outside `compare_hash`, so it never makes an endpoint read as changed); a contract written before this change has no `folder` and is not counted until that environment pushes again (no backfill). The pushing source's own stored contract is never counted (its old copy would keep a folder the new document dropped), found by environment name. A key the pushed document has uses the pushed document's path; a key in several other contracts uses the path from the contract with the smallest id. Other contracts' paths only count — no row is created, moved or deleted for a key the pushed document lacks. A **personal push** (personal sync code) and the **manual file import** (no integration) still count only their own document (ADR 037 keeps a member's local push on its own document). Other environments' paths only count — their rows are never moved — so agreement can lag one push behind: an endpoint a sibling environment still documents keeps its folder only from that environment's next push on.
