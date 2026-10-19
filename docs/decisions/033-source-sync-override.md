# ADR 033 — Import Override: Reset Imported Endpoints to the Document by Default

**Status:** Accepted (requested by the user, 2026-10-08). Amends ADR 028 §2–§3 and ADR 031 §4.
**Amended by ADR 038 (2026-10-17, revised 2026-10-19):** in a project **with an integration**, §2's table resets the source layer: contract parts and Resources, and (user, 2026-10-19) the endpoint's name, description and folder placement (from F24 written by every import whatever `override` says), all read-only in the UI there, and a source-managed endpoint can't be deleted by hand in the UI; body values and mode, path- and query-param values and rows people added, headers, auth, notes and examples are a team layer (no OpenAPI import (push or file) writes the team layer after create; only the Postman enrich import does (ADR 038 §6)). The Import dialog hides **Override my edits** for such a project, since nothing it resets is editable there (ADR 038 §5). A project without an integration keeps this ADR unchanged.
**Amended by ADR 037 (2026-10-17):** an override from a personal (local) push never resets shared rows; "endpoints marked removed" in §2 are deleted by sync instead (ADR 037 §5).
**Date:** 2026-10-08
**Phase:** 8 (Track F)

---

## Context

Under ADR 028 §3 an import rewrites only an endpoint's contract parts, and only when its contract hash changed. Its name, description, folder, auth and body are set once, on create, and after that they belong to people. Headers, values people typed and their own query rows are never touched. When the document didn't change, nothing is written.

On 2026-10-08 the user asked for the opposite default: *"if I imported → changed something → imported again it'd erase my changes and reset the whole thing"*. They want an option on both the push and the file import, with the reset as the default.

## Decision

### 1. One flag on both ways in

The import body (push `PUT /api/integrations/{key}/sync` and file import `POST /api/projects/{project}/openapi-import`, `POST /api/openapi-import`) takes an optional boolean **`override`**, default **`true`**. Sending `false` gives the ADR 028/031 behaviour, unchanged. The setting goes with each request. It isn't stored on the integration, so a sender that never sends the field gets the default.

### 2. What an override resets

> In a project with an integration, read this table through ADR 038 §2–§3: the team-layer rows (auth, body, path/query values and added rows, headers) no longer reset.

With `override: true`, every endpoint the document has and the project already has is written, whether or not its contract changed. It ends up the way a fresh import would create it:

| Part | Override |
| :--- | :--- |
| method, path, request DTO and its fields, response Resource link, response shape, endpoint response fields | Rewritten (as before, but also when unchanged). |
| name, description, auth type (`none`/`inherit`), body, body mode | Reset to the document. `auth_config` is cleared. |
| path params | Keys from the document, values reset to `""`. |
| query params | Replaced by the document's rows. Rows people added are dropped. |
| headers | Cleared (an import never creates any). |
| folder | Moved back into the document's folder wherever it was moved. It goes last among its siblings there. Its place is kept while it stays in that folder. |
| reachable Resources | Fields rewritten. Name reset (with the same short/full-name rule as on create). Description and parent cleared. |

**Not touched:** examples, request history, saved extraction rules (ADR 034), hand-made endpoints and Resources, endpoints marked removed that the document doesn't have, and variables and the Base URL. ADR 032's seeding still never overwrites. Values people set per environment aren't part of an endpoint, so resetting them would destroy secrets and hosts rather than undo edits. An endpoint a person deleted comes back, as before (`added`).

### 3. Reply and status

`summary` and `changes` still describe the document against the source's previous contract (ADR 031 §4), so a sender's diff output keeps its meaning. Because an override writes every existing endpoint, its `status` is `applied` whenever the document has an endpoint the project already has. `unchanged` now only happens with `override: false`, or when there is nothing to reset. The Import dialog shows the endpoints counted `unchanged` as **Reset** when Override is on, with a warning in the preview.

### 4. Environments

Under ADR 031 §4, two environments that disagree don't rewrite each other's rows on every push. An override push resets the rows to its own document, so with the default the last environment to push wins every time. A sender that pushes several disagreeing environments and wants the union kept stable sends `override: false`.

## Consequences

- Edits made in Postboy to an imported endpoint no longer survive the next push or file import by default. The UI says so in the Import dialog (checkbox **Override my edits**, on by default, shown for an existing project), in the **From OpenAPI** badge popover and on the Integrations tab.
- The push's wire contract gains an optional field (additive, Rule 10). Existing senders that don't send it get the new default. The PMS copy of `docs/source-sync.md` §4 should take the same amendment.
- No migration, no new table and no stored setting.
