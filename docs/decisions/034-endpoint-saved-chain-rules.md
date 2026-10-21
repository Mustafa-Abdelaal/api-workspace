# ADR 034 — Extraction Rules Are Saved With the Endpoint

**Status:** Accepted (confirmed by the user in the pull request review, 2026-10-12).
**Date:** 2026-10-11
**Phase:** 8

**Amended by WF-ANY-01 (2026-10-19):** §5's "the edit right needed to write an `env`/`project` variable" no longer applies to members without it: their rule's value goes to their own Variable Override instead (an `env` value to their override for the governing environment, created if missing; a `project` value to their all-environments override), so a Send's rules never fail for them and never change what the team sees. Members with the edit right are unchanged, and `baseUrl` still needs it. See `docs/backlog.md` WF-ANY-01 and ADR 036 §4.

**Amended by UX-import-token-script (2026-10-22):** the Postman importer turns a request's test-script line of the shape `pm.(environment|collectionVariables|variables|globals).set('<name>', <response JSON>.<path>)` (also `postman.setEnvironmentVariable`/`setGlobalVariable`, where `<response JSON>` is `pm.response.json()`, `JSON.parse(responseBody)` or a variable holding either) into a saved rule on the endpoint it creates: `globals` → `global`, the rest → `env`. It is saved with an update right after the create, since creation still takes no rules. No script runs; anything else in the script is listed as not imported. It never writes rules on an existing endpoint.

---

## Context

An endpoint's **Extractions** ("chain rules": JSON path → variable, scope `env`/`project`/`global`) lived only in `useUIStore.chainRules[tabId]`, in memory. Nothing wrote them to the server or to `localStorage`, so a page reload or closing the tab erased them, while the request header still read "Saved" because the Save state only covered method, path, params, headers, auth and body. A user setting up token capture on a login endpoint (the case the "Extract token from response" template exists for) lost the rule on the next reload, and List orders then failed with "Send blocked — 1 unresolved variable: token".

Postman saves a request's post-response script with the request in its collection, so it survives reloads and is shared with the team. The Phase 4 archive added the token template with "no new backend work", and no document states that rules are meant to be tab-only.

## Decision

1. **`endpoints.chain_rules`** — nullable JSON column, after `body_mode`. Additive: existing rows start with `null` ("never saved"). `down()` drops the column.
2. **Wire shape** — a list of `{ json_path, variable_key, scope }`, at most 50 rules; `json_path` ≤ 1024 chars, `variable_key` ≤ 255, `scope` ∈ `env|project|global`. No row id is stored; the client gives each row a fresh id when it seeds a tab.
3. **API** — `EndpointResource` gains `chain_rules` (additive, Rule 10). `PUT /api/endpoints/{id}` accepts it (`sometimes`); an update that omits it leaves it untouched, and `[]` clears it. Creation doesn't take it; a new endpoint has none until its first Save. Duplicating an endpoint copies its rules. Same edit right as every other endpoint field (ADR 025).
4. **Client** — the rules join the draft like the other endpoint-owned fields: seeded from the endpoint when a tab opens (`buildDraftSeedPatch`), part of `EndpointFormState`, so an edit shows the unsaved dot (tooltip label **Extractions**) and Save / Ctrl+S persists them. Save sends `chain_rules` only when the tab's rules differ from the saved ones, so saving other fields keeps an untouched endpoint's `null` and doesn't resend rules the tab didn't change. (A tab whose own rules differ from the latest saved ones still sends its list, last write wins.) The client compares rules by their fields, never by the key order the API returns them in. A rule still missing its path or variable never runs at Send, and the API requires both, so it is left out of the saved list and doesn't mark the tab unsaved.
5. **Unchanged** — how a rule runs at Send (`useExecuteRequest`), where it writes, and the edit right needed to write an `env`/`project` variable. The OpenAPI import, Source Sync and the Postman exporter don't read or write the column; the Postman importer writes it only on endpoints it creates (amendment below). An import with `override` on (ADR 033) resets the endpoint's contract and request parts but never its rules: extractions can only be made in Postboy, so they are user-owned (`docs/source-sync.md` §6.1). An endpoint marked removed from its source and brought back is the same row, rules included. Deleting an endpoint, by a person or after it was removed from its source, deletes its rules with it. These guarantees are pinned by `IntegrationSyncControllerTest` and `OpenApiImportControllerTest`.

## Consequences

- Rules survive reloads and are shared with every project member, like Postman.
- A member without edit rights can still add rules in a tab and run them; they just can't save them (Save already fails for them on every other field).
- Save replaces the whole list, so two members saving different edits to the same endpoint's rules is last-write-wins, as for every other endpoint field. Something people build up over time is more exposed to that than a one-off edit.
- `chain_rules` must be a JSON list; an object keyed by name is a 422, since every client reads the saved rules as an array.
- `variable_key` takes any text up to 255 characters, and the JSON path field has no length limit in the UI, so a path over 1024 characters only fails at Save with the generic validation message. Both are accepted for now.
