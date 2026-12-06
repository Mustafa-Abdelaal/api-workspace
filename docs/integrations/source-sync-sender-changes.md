# Source Sync: Changes for Sender Projects (PMS and Others)

**For:** the developer of a project that pushes its OpenAPI contract to Postboy (PMS is the first; every sender pushes the same way).
**Written:** 2026-10-19, covering Postboy changes since commit `6be7441` (2026-10-17).
**Postboy sources of truth** (paths in the Postboy repo): the wire contract `docs/source-sync.md` §4, `docs/decisions/037-personal-environments-and-sync-deletion.md` (personal codes, local environments, real deletion), `docs/decisions/038-source-sync-two-layers.md` (what sync owns and what the team owns), and the audit behind part 2, `docs/audits/2026-10-17-ux-audit-sync/findings.md`.

Nothing here is required for a deployment to keep working: an unchanged sender still pushes successfully. Part 1 is what can now happen to a push (new codes, deletion, a 409), part 2 is what to send so Postboy shows more, part 3 is a checklist.

---

## 1. What changed in the push API

The route, headers and body shape are the same:

```
PUT {POSTBOY_URL}/api/integrations/{key}/sync
Authorization: Bearer {sync code}
Content-Type: application/json
Accept: application/json
```

### 1.1 Two kinds of sync code

| Code | Prefix | Who has it | Acts as | `environment` it accepts |
|---|---|---|---|---|
| **Project code** | `pbi_` | the integration (Owner generates it on Project Settings → Integrations) | the integration | any name except `local`; omitted or `null` is the **Manual push** |
| **Personal code** | `pbu_` | one per member who may edit the project (Owner and Backend by default), each generates their own on the same tab | that member | `"local"` or omitted (omitted means `local`) |

- **Project code + `"environment": "local"`** → **422**, `errors.environment`: *The project code can't push to a local environment. Push with your personal code instead.*
- **Personal code + any other environment** → **422**, `errors.environment`: *A personal code pushes only to your local environment: send "environment": "local" or leave it out.*
- **Personal code of a member who lost edit rights** (for example demoted to QA) → **403**: *This personal code belongs to an account that can no longer edit the project.* The right is re-checked on every push.
- **Unknown key, or a wrong, missing or revoked code** (either kind, or a personal code sent with another integration's key) → **401** *Unknown integration or invalid token.* (unchanged).

A personal push lands in that member's **private `local` environment**: created on their first push, one per member per project, visible only to them. It never writes shared rows: endpoints only it has are private to the member until a shared contract includes them; shared endpoints it changes stay as they are for everyone (the member sees the difference while `local` is selected). It never fills the Base URL, records nothing on the integration and never trips the safety net (1.3). **It expires 24 hours after its last push**: an hourly job deletes the environment with its variables, its contract and the member's local-only endpoints (ADR 037 §3, §4). Every push restarts the clock; a dry run doesn't.

### 1.2 Sync deletes for real

Before, an endpoint missing from the spec was only marked "Removed from source". Now (ADR 037 §5):

- After every **project-code** push (and when an Owner removes a stored contract on the Integrations tab), a shared synced endpoint whose key is in **no current shared contract** (every non-local environment's contract plus the Manual push's) is **permanently deleted**, with its request DTO and fields, examples, request history and saved chain rules. Generated Resources nothing references any more, and generated folders left empty, go too.
- Hand-made endpoints, folders and Resources are never deleted.
- Workflow steps bound to a deleted endpoint keep working as custom requests (unlinked, marked **detached**). A Login Token Automation that logged in through it is switched off with a warning.
- Endpoints a manual OpenAPI **file import** created in a project with an integration are in no push's contract, so the next project-code push deletes them unless a shared contract has their key (confirmed by the user on 2026-10-19).
- A **personal** push deletes only that member's own local-only endpoints its document dropped, never a shared one.

So: **pushing a partial spec deletes everything it leaves out** (unless another environment's contract still has it). Always push the complete document.

### 1.2a `override`: leave it unset

`override` (default `true`) is unchanged on the wire. **Since F24** (ADR 038 §2), name, description and folder placement follow the spec on every push whatever `override` says, and no push writes the values, headers, auth and examples people add in Postboy after it created the endpoint; `override` decides only whether the rest of the contract is rewritten when it didn't change. Recommendation: leave `override` unset, unless the sender pushes several environments whose specs disagree (then `false` keeps them from rewriting each other's contract on every push).

### 1.3 The mass-delete safety net (409)

A project-code push that would delete **more than 25%** of the project's shared synced endpoints **and more than 10** of them is **refused with 409**, unless the body sends `"allow_mass_delete": true`. Nothing is applied or recorded. (The floor was 5 until 2026-10-19.) Rows still marked "Removed from source" from before the upgrade count toward the deletions, so the first push after the upgrade may be refused.

New optional request field:

| Field | Default | Meaning |
|---|---|---|
| `allow_mass_delete` | `false` | Apply a push that trips the safety net. Must be a boolean (otherwise 422). |

A **dry run** (`"dry_run": true`) is never refused: it lists exactly what the real push would delete and detach, and says whether the real push would be refused.

### 1.4 The reply's new fields

All additive; `removed` keeps its old meaning.

```json
{
  "data": {
    "status": "applied",
    "environment": "staging",
    "summary": { "added": 2, "changed": 1, "removed": 1, "unchanged": 140, "deleted": 1, "detached_steps": 1 },
    "changes": [
      { "key": "DELETE /v1/reasons/{}", "change": "removed", "name": "Delete reason" }
    ],
    "deleted": [ { "key": "DELETE /v1/reasons/{}", "name": "Delete reason" } ],
    "detached_steps": [
      { "step_id": "01J…", "label": "Delete the reason", "workflow_id": "01J…", "workflow": "Reasons CRUD", "endpoint": "DELETE /v1/reasons/{id}" }
    ],
    "refused": null,
    "would_be_refused": false,
    "warnings": []
  }
}
```

| Field | Meaning |
|---|---|
| `summary.deleted` | Endpoints actually deleted (in a dry run: that would be deleted). |
| `summary.detached_steps` | Workflow steps unlinked from them. |
| `deleted` | `[{ key, name }]` of those endpoints. |
| `detached_steps` | `[{ step_id, label, workflow_id, workflow, endpoint }]`; `endpoint` is the deleted endpoint's `METHOD /path`. |
| `refused` | `null`, except on a 409: `{ "deleted": <count>, "synced": <shared synced endpoints> }`. |
| `would_be_refused` | Whether this push, as sent (including its `allow_mass_delete`), would be refused. Meant for dry runs. |
| `status` | Gains `"refused"` (only on the 409). Still `applied`, `unchanged` or `dry_run` otherwise. |
| `removed` / `changes[].change: "removed"` | **Unchanged:** keys this source's previous contract had that the document drops, including keys another shared contract still holds (those rows stay, so `removed` can be larger than `deleted`). |

The **409** body is the same reply (`status: "refused"`, `refused`, the `deleted` and `detached_steps` lists) plus a top-level `message`, for example:

```
Refused: this push would delete 40 of the project's 120 synced endpoints (more than 25% and more than 10). Check the deleted list, then push again with "allow_mass_delete": true to apply it.
```

### 1.5 Suggested CI flow (deploy push with the project code)

1. **Dry run first** with the deploy's environment: `{"dry_run": true, "environment": "staging", "source": {…}, "spec": {…}}`.
2. Print `summary`, and every `deleted[].key` and `detached_steps[].workflow / label` so they land in the job log.
3. If `would_be_refused` is `false`: push for real with the same body minus `dry_run`.
4. If `would_be_refused` is `true`: **fail the job (or stop for a manual approval)** with the deleted list. A human checks that the spec is complete (a broken generator or a partial document is the usual cause). Only then re-run with `"allow_mass_delete": true`, for example behind a pipeline variable such as `POSTBOY_ALLOW_MASS_DELETE=true` that defaults to off. Never hard-code `allow_mass_delete: true`.
5. Treat a **409** on the real push the same way (the spec changed between the two calls, or the dry run was skipped). Treat 401/403/422 as configuration errors: print `message` and `errors`, exit non-zero. 429: retry after a pause. Pushes to one integration are serialized by Postboy, so concurrent deploys don't need their own lock.

```bash
# Sketch only: adapt to the sender's own command (PMS: php artisan postboy:sync).
reply=$(curl -sS -X PUT "$POSTBOY_URL/api/integrations/$KEY/sync" \
  -H "Authorization: Bearer $POSTBOY_PROJECT_CODE" -H 'Content-Type: application/json' -H 'Accept: application/json' \
  --data @<(jq '. + {dry_run: true}' payload.json))
echo "$reply" | jq '.data.summary, [.data.deleted[].key], [.data.detached_steps[] | "\(.workflow): \(.label)"]'
if [ "$(echo "$reply" | jq '.data.would_be_refused')" = "true" ] && [ "$POSTBOY_ALLOW_MASS_DELETE" != "true" ]; then
  echo "Postboy would refuse this push (mass delete). Check the list above, then re-run with POSTBOY_ALLOW_MASS_DELETE=true." >&2
  exit 1
fi
jq --argjson allow "${POSTBOY_ALLOW_MASS_DELETE:-false}" '. + {allow_mass_delete: $allow}' payload.json \
  | curl -sS --fail-with-body -X PUT "$POSTBOY_URL/api/integrations/$KEY/sync" \
      -H "Authorization: Bearer $POSTBOY_PROJECT_CODE" -H 'Content-Type: application/json' -H 'Accept: application/json' --data @-
```

### 1.6 Suggested developer-machine flow (personal code)

1. In Postboy: Project Settings → **Integrations** → **Your personal code** → generate (shown once), copy.
2. Put it in the developer's **local, untracked** env file (never the shared project code, never committed), for example `POSTBOY_PERSONAL_CODE=pbu_…`.
3. When the sender runs locally, push with the personal code and `"environment": "local"` (or no `environment`). Never send `local` with the project code (422), and never send a shared environment name with a personal code (422).
4. The developer selects `local` in Postboy to see their branch's contract; teammates and QA see nothing of it.
5. It is gone 24 hours after the last push; pushing again recreates it. Nothing to clean up.

A sender can pick the code kind automatically: deploy/CI context → project code + the deploy's environment; local context (for example `APP_ENV=local`) → personal code + `local`. The prefix (`pbi_` / `pbu_`) tells them apart if the sender wants to validate its configuration before pushing.

---

## 2. What to send so Postboy shows more

Postboy works without any of this; each item only fills in what the UI can show. "Shipped" means Postboy reads it today; "planned" means a decided Postboy slice that hasn't shipped yet (the sender can start sending it now; it shows up once that slice lands).

| # | Send | Postboy uses it for | Status |
|---|---|---|---|
| 2.1 | **Operation `description`** (Scramble: the controller method's PHPDoc text after the summary line) | The endpoint's description. Only 3 of 120 PMS endpoints have one today (`UX-sync-endpoint-descriptions`). Note that Postboy does **not** read `summary` or `operationId`: the endpoint's name is built from the method and path (ADR 029). Put the explanation in the description, not only in a one-line summary. | Shipped |
| 2.2 | **Request-body property `description`, `example`, `default`, `format`, `minimum`/`maximum`, `pattern`, `enum`** | Field descriptions and constraints in the Contract view; `example` (else `default`) becomes the field's example and the body's starting value instead of `""`/`0`. Spec examples always win over anything Postboy generates. | Shipped |
| 2.3 | **Enum labels as `x-enum-varnames`** (the backed enum's case names, same order as `enum`), optionally **`x-enum-descriptions`** (from a `#[Description]` attribute or a `label()` method) | Shows `one of 1 — Deposit \| 2 — Withdrawal` instead of `one of 1 \| 2` in the Contract view, and `1 — Deposit` in the Body Fields and Params dropdowns (the value sent stays `1`) and the contract samples. **If the Laravel API emits no labels, the dropdown shows the bare values, so the sender must add `x-enum-varnames` (or `x-enum-descriptions`) next to every `enum`.** A non-empty `x-enum-descriptions` entry wins over the case name; NSwag's `x-enumNames` is read too. The same labels are read from a `oneOf` (or `anyOf`) of `{ "const": 1, "title": "Deposit" }` branches (the `title`, else the `description`, is the label; a `{ "type": "null" }` branch makes the field nullable), which is the shape to emit if a generator can't write the `x-` keys. Path parameters have no dropdown, so their labels are not used. The user decided on **structured labels only**: do not write allowed values into descriptions as prose. PMS sends 21 `enum` arrays and no labels today. | Shipped (`UX-sync-enum-labels`, 2026-10-21); shows once PMS sends them |
| 2.4 | **Query parameter `description`, `schema.type`, `schema.enum`, `required`, `example`** (path parameters too) | Today a query param's `example` (else `schema.example`, else `schema.default`) becomes its value and `required` decides whether the row is on; descriptions, types and enums are dropped. Planned for query params: a Description column, type badges, a true/false toggle for booleans. PMS: 27 query params, 0 described. Path parameters: only the key is read today and no slice reads their metadata yet; send it anyway, it is standard OpenAPI. | Query value/required: shipped; query metadata: **shipped 2026-10-21** (description, type, required tag, allowed values with labels, example/default placeholder in the Params tab; `UX-run-query-params-no-metadata`); path metadata: not planned |
| 2.5 | **A response schema for every endpoint** (a Laravel API Resource, or Scramble's response annotations, on the first 2xx: `200`, then `201`, then any 2xx) | The endpoint's response Resource, its fields in the Contract view and drift checks after a Send. 46 of 120 PMS endpoints have none today (`UX-sync-missing-response-contracts`). | Shipped |
| 2.6 | **Request and response `example`s** (the JSON media type's `example`, or the first of its `examples`) | Postboy generates a read-only "From contract" example per synced endpoint on every push (plus a 422 one when the request has required fields), from each field's `example`/`default` and the response Resource. A request-body or success-response `example` in the document is used as that example's body instead of the generated sample. Nothing is needed from the sender; examples only make it more realistic. | **Done** on the Postboy side (`UX-sync-no-examples`, 2026-10-21) |
| 2.7 | **`source.app_url`** (already sent by PMS) | Shown on the Integrations tab. On a push that names an environment, if the project Base URL is empty it becomes `{{apiHost}}`, and the pushed environment's `apiHost` is filled from `source.app_url` while it is empty (never overwritten); a personal push fills the member's `local` the same way but never sets the Base URL. So each environment's `app_url` should be that environment's real host, without the `/api` path (for a developer: their local URL). Keep `servers: [{url: '/'}]`: an absolute server URL would fill the Base URL first. | Shipped |

What a sender should **not** rely on: Postboy ignores the `x-postboy` operation extensions (a root `x-postboy` object, if present, must have `schema_version` 1 (or none)), header parameters and 4xx/5xx responses (`docs/source-sync.md` §4), except that a documented 401, 403, 404 or 422 with a JSON body becomes a read-only **From contract** example (give it an `example` to control what it shows; ADR 038, 2026-11-25 and 2026-11-26 amendments). In a project with an integration, names, descriptions, folders and the contract are read-only in the Postboy UI (ADR 038 §2), so the only way to improve them is in the sender's code; values, notes and examples people add in Postboy are kept across pushes. Give request fields an `example` or `default`: a new endpoint's body is seeded only from those, and the Run view shows a type placeholder for the rest.

---

## 3. Checklist for the sender's developer

**Push behaviour**
- [ ] Every push sends the **complete** OpenAPI document (a partial one now deletes what it leaves out).
- [ ] CI runs a **dry run first** and prints `summary`, `deleted` and `detached_steps`.
- [ ] CI stops (fails or waits for approval) when `would_be_refused` is `true`, and only sends `"allow_mass_delete": true` behind an explicit, default-off switch.
- [ ] A real-push **409** is handled like `would_be_refused` (print `message` and the `deleted` list, exit non-zero).
- [ ] 401, 403 and 422 print `message` and `errors` and exit non-zero; 429 retries after a pause.
- [ ] The deploy never sends `"environment": "local"` with the project code.
- [ ] `override` is left unset (default `true`), unless the sender pushes several environments whose specs disagree (`docs/source-sync.md` §4; part 1.2a).

**Developer machines**
- [ ] The sender supports a personal code (`pbu_…`) from the developer's untracked local config.
- [ ] Locally it pushes with the personal code and `"environment": "local"` (or none), never with the project code.
- [ ] The README of the sender explains: generate your own code on Integrations → Your personal code; your `local` is private and expires 24 h after your last push.

**Richer contract (optional, part 2)**
- [ ] Controller methods carry PHPDoc with a description paragraph, not only a summary line.
- [ ] Backed enums emit `x-enum-varnames` (and `x-enum-descriptions` where a label exists), in `enum` order.
- [ ] Query and path parameters have `description`, a typed `schema` (with `enum` where it applies), `required` and an `example`.
- [ ] Every endpoint returns an API Resource or carries a response annotation, so it has a 2xx response schema.
- [ ] Request properties and responses carry `example`s where a realistic value exists.
- [ ] `source.app_url` is the environment's real host.

### 3.1 The sender's copy of `docs/source-sync.md` §4

§4 is marked "shared — keep identical in both docs". The simplest correct edit is to **replace the sender's §4 with Postboy's current §4 verbatim**. If the sender's copy is still the one from `6be7441`, these are exactly the differences:

1. Request block: `Authorization: Bearer {integration token}` → `Authorization: Bearer {sync code}`.
2. After the `{key}` line, add the paragraph "The sync code is one of two kinds (ADR 037 §2), told apart by its prefix:" with its two bullets (the **project code** `pbi_…` and the **personal code** `pbu_…`, including the private `local` environment, the 24-hour expiry, "a local contract never writes shared rows" and "`local` is reserved"), copied from Postboy's §4.
3. Request table, `environment` row: add "`local` is reserved for personal codes (ADR 037 §2): the project code gets a 422 for it." and the sentences on permanent deletion (`summary.deleted`, `deleted`) and what `removed` lists.
4. Request table: add the **`allow_mass_delete`** row (more than 25% **and more than 10**, 409, dry runs never refused, `would_be_refused`, legacy marked rows count, personal pushes never refused).
5. The 200 reply example: `summary` gains `"deleted": 0, "detached_steps": 0`; the body gains `"deleted": [], "detached_steps": [], "refused": null, "would_be_refused": false`.
6. The paragraph under it: `status` gains `refused` (only on a 409), and add the "Since ADR 037 §5" sentences describing `summary.deleted`, `summary.detached_steps`, `deleted`, `detached_steps`, `refused` and `would_be_refused`.
7. Errors heading: add "(the 409 also carries `data`)". The **401** row covers personal codes too; add the **403** row (personal code of a member who can no longer edit) and the **409** row; the **422** row adds "the wrong `environment` for the kind of code".
8. Endpoint identity: add the last sentence on endpoints a file import creates being deleted by the next project-code push unless a shared contract has their key.
