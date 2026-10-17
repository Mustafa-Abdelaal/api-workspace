# Findings — UX Audit 2026-10-17 (deep, scope `sync`)

Every open finding, P1 → P3. Evidence comes from the dev copy of the PMS project ("PMS Sync Check", 120 synced endpoints, last pushed 2026-10-04), the two PMS payloads in the repo root (`postboy-payload*.json`, 120–127 operations), the live app at 1280×900 in both themes, and source. Screenshots are in [`screenshots/`](screenshots/).

**What a Postman user expects of an endpoint, and what a synced Postboy endpoint has (PMS, 120 endpoints):**

| Expectation | Synced Postboy endpoint today |
|---|---|
| Saved examples (request + response pairs) | **0** on all 120 endpoints. The spec has 0 response examples. |
| Body opens with realistic values | 191 request fields: **0** examples and **1** default. The body opens as `""`, `0`, or the first enum value. |
| Each body and query field says what it is | Body rows show only the type and "required". **0 of 27** query params have a description; query-param rows have no description column at all. |
| Allowed values, with meaning | 8 enum fields. The only one shown reads "one of 1 \| 2", only in Contract, with no labels. In the Run view it is a free-text box. |
| A request description or docs | **3 of 120** endpoints have one. |
| A response shape | **46 of 120** have no response Resource linked. |
| Edits survive the next update | **No.** Every deploy push overrides by default (ADR 033) and resets body, values, description and params. |

---

## ⚑ P1

### UX-sync-override-wipes-human-values — every deploy resets what people typed into a synced endpoint  ⚑
- **Severity / size:** P1 · L · Both · Lens: Feedback/state, Efficiency
- **Evidence:** `docs/decisions/033-source-sync-override.md` §2: an override resets "name, description, auth type, body, body mode", and path params "values reset to `""`". The default is `override: true` (`docs/source-sync.md:101`). The PMS command (`PostboySyncCommand.php`) never sends `override`, so every deploy overrides. Only examples, history, extraction rules, variables and the Base URL survive (ADR 033 "Not touched"). `docs/source-sync.md:315` still lists "body values" and "query-param values" as user-owned, which contradicts ADR 033 (see UX-sync-docs-ownership-contradiction).
- **Repro:** 1) Open any synced POST endpoint. 2) Type values into its body and save. 3) The pipeline pushes. 4) The values are gone.
- **Why it matters:** this is why synced bodies are "keys without values". Anything a person, or a future Postman import, adds to the body, params or description is erased by the next deploy. So nobody bothers. Every other fix in this report needs somewhere safe to put human-written metadata.
- **Direction:** split each synced endpoint into two layers.
  - **A (recommended):** a **source layer** the sync owns. It holds the contract, field descriptions, allowed values and constraints, and is shown read-only with a lock and a "From OpenAPI" hint. A **team layer** the sync never touches holds saved values, notes, examples and Postman-imported metadata. The Run view merges them: the team value wins, otherwise the source example, otherwise a generated sample. This is the user's own instinct ("things written from sync … shouldn't be editable"), and it makes override safe to keep on.
  - **B:** default `override` to `false`. Edits survive, but the contract drifts from the code until someone forces a reset, and the user chose the reset default on 2026-10-08.
- **Decision needed:** confirm A, the two-layer model. It needs an ADR, because it amends ADR 033: what is source-owned and read-only, and what is team-owned.

### UX-sync-no-examples — synced endpoints never have an example  ⚑
- **Severity / size:** P1 · L · Both (Postman user most) · Lens: Discoverability, Efficiency
- **Evidence:** [`03-examples-empty.png`](screenshots/03-examples-empty.png). All 120 PMS endpoints have 0 examples. The spec has 0 `example`/`examples` on responses, and the importer never creates `EndpointExample` rows (`OpenApiImportService.php`, `SourceSync/*`: no `createExample`). Examples only appear after someone sends a request and clicks Save as Example (`RequestPanel.tsx:684`), and that needs a working base URL and auth first.
- **Repro:** 1) Open any synced endpoint. 2) Examples tab: "No examples yet."
- **Why it matters:** in Postman, examples are how you learn an endpoint before calling it: what to send, what comes back, and the error shapes. A synced endpoint has nothing to read until you've made a successful call yourself.
- **Direction:**
  - **A (recommended):** generate one read-only **"From contract" example** per synced endpoint. The request comes from the request DTO with sample values (see UX-sync-sample-values). The response comes from the linked Resource, in the `response_shape`/`response_wrapped` envelope, plus the validation-error (422) shape when the endpoint has a request DTO. It is regenerated on each push, labelled as generated, and can't be edited (source layer). Add imported Postman examples on top (UX-sync-postman-enrich-import) and saved real responses, both in the team layer.
  - **B:** examples only come from Postman import and Save as Example. Endpoints nobody has called or imported stay empty.
- **Decision needed:** A or B. Under A: is the 422 example worth adding (recommended yes, it's derivable from the DTO), and should each environment get its own example when contracts differ (recommended: the active environment's contract)?

### UX-sync-postman-enrich-import — importing a Postman collection into a synced project duplicates everything  ⚑
- **Severity / size:** P1 · XL · Power (Postman user) · Lens: Efficiency, Consistency
- **Evidence:**
  - The Postman importer runs client-side (`frontend/src/lib/importPostman.ts`).
  - "Add to existing project" (`ImportPreviewDialog.tsx:312`) only skips duplicates by **folder path + name** (`importPostman.ts:1289` `endpointKey`).
  - Synced endpoints use the server's folders and names ("Item search" under `Item`), while a Postman collection uses its own.
  - Result: every request is created again as a manual endpoint beside its synced twin. The examples, values and descriptions in the collection land on the copies, not on the synced endpoints.
- **Repro:** 1) Import → Postman collection. 2) Add to existing project → a synced project. 3) Every request becomes a new manual endpoint.
- **Why it matters:** the team's Postman collection already holds what sync can't provide: examples, real values and descriptions. Today the only way to get them in duplicates the whole project.
- **Direction:** when the destination project has an integration, the import becomes **"Enrich synced endpoints"**:
  - It matches each Postman request to a synced endpoint and imports **only** what the sync never provides into the team layer: examples (request and response pairs), body/query/header values, and descriptions of the request, query params, headers and form fields.
  - It never creates endpoints, folders or Resources, and never touches the contract, so nothing clashes with the next push.
  - Unmatched requests are listed and skipped; the user can import them as manual endpoints in a second step if they want.
  - **Matching algorithm**, which works on PMS's real keys: the sync key is `METHOD /{}/api/v1/pos/cart/{}/items`, with every path parameter as `{}`.
    1. **Method** must be equal.
    2. **Normalize the Postman URL.** Use `url.path` if present (else parse `url.raw`). Drop the protocol and host, and drop any leading segment that is a variable resolving to a URL (`{{baseUrl}}`, `{{url}}`, or one whose collection/environment value contains `://`). Drop the query string.
    3. **Classify each segment:**
       - a **slot** (`{}`): `:name`, `{{var}}`, `{name}`, an all-digits value, a UUID or ULID, or a value that matches nothing literal in that position;
       - otherwise a **literal**, compared case-insensitively, with `-`/`_` treated alike.
    4. **Align from the right.** Compare the Postman segments to each candidate key's segments from the end, slot against slot or slot against literal. A literal mismatch disqualifies the candidate. Prefix segments the Postman URL doesn't have (`/{}` for the tenant, `/api`, `/v1`) are allowed as an unmatched *prefix* only.
    5. **Score** = matched literals, minus a small penalty per slot-vs-literal. The unique top score wins. A tie or a near-tie goes to **"Pick a match"** in the preview, listing the candidates with their sidebar names. Zero candidates means unmatched.
    6. **Remember the pairing:** store the Postman item id on the team layer (`postman_item_id`), so a re-import of the same collection updates instead of re-guessing.

    Worked example: Postman `GET {{url}}/api/v1/items/search?keyword=x` → segments `api · v1 · items · search` → aligns from the right with `GET /{}/api/v1/items/search`, with the tenant `{}` as an allowed prefix. Unique match.
  - **Preview:** matched (N), ambiguous (pick one), unmatched (skipped), plus counts of what will be added per endpoint. The existing import preview dialog already has the shape for this.
- **Decision needed:**
  - Confirm "enrich only" for synced projects. Recommended: yes, and a project *without* an integration keeps today's import.
  - Should team-layer body values overwrite each other on re-import? Recommended: the latest import wins, per field, and never touches source-layer data.
  - Depends on UX-sync-override-wipes-human-values (A).

### UX-run-body-no-field-hints — the Run view hides everything the contract knows about each body field  ⚑
- **Severity / size:** P1 · M · Both · Lens: Clarity, Efficiency
- **Evidence:**
  - [`01-synced-body-empty-values.png`](screenshots/01-synced-body-empty-values.png).
  - `FormBodyEditor.tsx:123` reads DTO metadata only at depth 0, and `:176–181` renders only `meta.type` and the required flag. Field `description`, `enum_values`, `example` and `default_value` exist on every field (`fields` table) but are only shown in Contract (`features/fields/components/FieldRow.tsx`).
  - `transaction_type` (enum `1|2`) is a free-text box with "1" typed in. Empty values show the generic placeholder "value".
- **Repro:** 1) Open `POST …/cash-register-transaction`. 2) Run → Body → Form.
- **Why it matters:** the place you fill a request is where you need to know what a field accepts. In Postman, each row has a description column. Here you switch to Contract, read, then switch back.
- **Direction (frontend only):**
  - Each row shows the field's source description and constraints as muted helper text, or as an info icon with a tooltip when space is short.
  - An enum field becomes a select or combobox listing the allowed values (with labels once UX-sync-enum-labels lands); free text stays available for variables.
  - The empty-value placeholder becomes the field's example or default, or a type hint ("e.g. 2026-10-17" for `format: date`).
  - Nested rows get the same metadata from their nested Resource or DTO.
  - Copy the Contract table's existing presentation.
- **Not fix-now:** M (several components plus nested resolution), and P1, so it is ⚑ per the skill. It is the cheapest visible win in this report and has no backend dependency.

---

## P2

### UX-sync-enum-labels — allowed values are bare numbers ("one of 1 | 2")  ⚑
- **Severity / size:** P2 · L · Both · Lens: Clarity
- **Evidence:**
  - [`02-contract-enum-1-2.png`](screenshots/02-contract-enum-1-2.png). PMS sends 21 `enum` arrays and no labels (`x-enum-varnames`/`x-enumNames`/`x-enum-descriptions`: 0 in both payloads).
  - `OpenApiMapper.php:293–301` keeps only the values in `fields.enum_values`. Integer-backed PHP enums (`transaction_type`: 1, 2) reach Postboy as meaningless numbers.
- **Why it matters:** "1 or 2" is unusable without opening the backend code, which is exactly the frustration described.
- **Direction:**
  - **PMS command (sender):** in its operation transformer, for each `enum` schema that came from a PHP backed enum (`Rule::enum`, `new Enum(...)`, or a typed `in:` list), add `x-enum-varnames` (case names) and optionally `x-enum-descriptions` (from a `#[Description]` attribute or a `label()` method on the enum). These are the de-facto OpenAPI extensions most generators read.
  - **Postboy mapper:** read either extension into a new additive `fields.enum_labels` (JSON, nullable, parallel to `enum_values`; Rule 10 forbids changing `enum_values`'s shape).
  - **UI:** show "1 — Deposit · 2 — Withdrawal" in Contract, in the Run-view enum select, and in generated examples as a comment.
  - These labels are source-layer and read-only, matching the user's proposal. Structured values beat a free-text "comment", because they also drive the select and validation hints.
- **Decision needed:** structured labels (recommended) or a generated description comment only.

### UX-run-query-params-no-metadata — query params arrive as bare keys  ⚑
- **Severity / size:** P2 · L · Both · Lens: Clarity
- **Evidence:**
  - [`04-query-params-bare.png`](screenshots/04-query-params-bare.png).
  - `endpoints.query_params` rows are `{key, value, enabled}` only. The mapper keeps the key and a sample value (`OpenApiMapper.php:177`) and drops the parameter's `description`, `schema.type`, `enum` and `required`.
  - In PMS, 27 query params: 2 have values, 0 have descriptions. `only_pharmacy_items`, `with_details`, `item_types[]` and `filters` give no hint of type or allowed values.
- **Why it matters:** GET filters are where you most need "what does this accept". Postman shows a description column on every param.
- **Direction:**
  - Additive source-layer metadata on synced query-param rows: `description`, `type`, `required` and `enum` (+ labels).
  - A Description column in the Params table, plus type badges. A boolean param gets a true/false toggle.
  - Team-layer values and notes as in UX-sync-override-wipes-human-values.
- **Decision needed:** confirm the additive fields on the query-param rows (they reach `EndpointResource`).

### UX-sync-sample-values — the body opens with `""` and `0` instead of plausible values
- **Severity / size:** P2 · M · Both · Lens: Efficiency
- **Evidence:** `OpenApiMapper.php:807–815` `placeholder()` gives `''` for strings, `0` for numbers and the first enum value for enums. The PMS body opens as `{"cash_register_id": "", "amount": 0, "transaction_type": "1", …}`.
- **Direction:** generate plausible samples into the source layer only when the spec has no `example`/`default`. Rules:
  - by `format`: email, date, date-time, uuid, url;
  - by name: `*_id` → `{{…}}` hint or `1`, `email`, `phone`, `name`, `notes`, `amount`/`price` → `10.5`, `per_page` → `15`;
  - by constraints: min/max respected;
  - by enum: the first value with its label.

  Mark them as samples (muted) so nobody mistakes them for real data. They feed the "From contract" example (UX-sync-no-examples).
- **Size:** M (mapper + tests). Queue row.

### UX-sync-endpoint-descriptions — 3 of 120 endpoints have a description
- **Severity / size:** P2 · M · Both · Lens: Clarity
- **Evidence:** `endpoints.description`: 3 of 120 non-null. The mapper keeps a non-empty `description` (`OpenApiMapper.php:243`). Scramble fills it from the controller method's PHPDoc, and PMS controllers mostly have none.
- **Direction:**
  - Mostly on the sender: PHPDoc summaries on PMS controller methods, which Scramble already reads.
  - Postboy side: show the description where you work, in a collapsible docs strip above the request tabs (like Postman's documentation pane), instead of only in Contract. Team notes (team layer) sit under the source description.
- **Size:** M. Queue row.

### UX-sync-no-base-url — every synced environment starts with "No base URL"  ⚑
- **Severity / size:** P2 · M · Both · Lens: Feedback/state
- **Evidence:**
  - [`01-synced-body-empty-values.png`](screenshots/01-synced-body-empty-values.png) (amber "No base URL").
  - The PMS command sends `servers: [{url: '/'}]` on purpose ("Postboy's user sets the host"). It also sends `source.app_url` (`PostboySyncCommand.php:66`), which Postboy ignores; it is only shown on the Integrations tab.
  - The mapper's base URL comes from `servers[0]` (`OpenApiMapper.php:107`), so the first Send after a sync can't resolve a host.
- **Direction:** **A (recommended):** on a push into an environment whose `baseUrl` is empty, seed it from `source.app_url`. This is ADR 032's seed-once rule, never overwriting. **B:** the PMS command puts `config('app.url')` in `servers`, so the base URL becomes project-level, the same for every environment, which is wrong for dev/stg/prod.
- **Decision needed:** A touches "no per-environment base URL" in CLAUDE.md §1 / ADR 031. It *seeds a variable* instead of storing a contract field, but confirm it's in scope.

### UX-sync-missing-response-contracts — 46 of 120 endpoints have no response shape
- **Severity / size:** P2 · M · Both · Lens: Clarity
- **Evidence:** `endpoints.resource_id` is null on 46 of 120. Scramble couldn't infer a response (likely controllers returning arrays or `JsonResponse` without a Resource class). Those endpoints' Contract shows "Link a Resource…" and drift validation has nothing to check.
- **Direction:** sender side, use Resource classes or Scramble's response annotations in PMS. Postboy side, on a synced endpoint with no response contract, after a successful Send, nudge "Save this response as an example" (team layer). Postboy already has Save as Example. A "Create Resource from response" path exists (`ExtractResourceDialog`), but it would be overwritten as source-layer data, so prefer the example.
- **Size:** M. Queue row.

### UX-sync-folder-fragmentation — about half the folders hold a single endpoint
- **Severity / size:** P2 · M · Power · Lens: Efficiency
- **Evidence:** PMS has 39 folders, and 18 of them contain exactly one endpoint ("Cash Register Tra…" → one POST). Names truncate at the sidebar width. The layout is the D8 controller-namespace algorithm (`docs/source-sync.md` §7).
- **Direction:** **A (recommended):** a folder that would hold a single endpoint isn't created. The endpoint sits in the parent folder, or at the root. **B:** keep the folders, but render single-endpoint folders inline in the sidebar.
- **Size:** M (mapper placement + tests). Queue row. It's a direction call, so it isn't fix-now.

---

## P3

### UX-sync-dev-copy-stale — re-check paths and names after the next PMS push
- **Severity / size:** P3 · S (verify) · Both
- **Evidence:** in the dev copy (last pushed 2026-10-04), 26 of 120 paths carry the tenant as a path parameter (`/:id/api/v1/customers/:customer`, `/:cartItem/api/v1/pos/cart/…`) instead of `/{{tenant}}/…`. Names like "Cash register transaction store" don't match the current naming rules (`OpenApiMapper.php:830`). The PMS command now rewrites the path from the route (`prepareOperation`), and the mapper names from the path, so both look like a stale push.
- **Direction:** re-push PMS to the dev copy with `--dry-run` and confirm 0 `/:x/api` paths and path-derived names. Only if either persists, file it as a mapper bug.

### UX-sync-docs-ownership-contradiction — the source-sync doc says body values are user-owned
- **Severity / size:** P3 · S · Lens: Consistency
- **Evidence:** `docs/source-sync.md:315` lists "body and body values … query-param values" as user-owned, "never written by the sync", while ADR 033 (default override) resets them on every push.
- **Direction:** correct the table to say "user-owned only on `override: false` pushes", or fold this into the two-layer ADR.

### UX-urlbar-no-base-url-contrast — "No base URL" chip is 4.37:1 in light theme
- **Severity / size:** P3 · S · Lens: Accessibility (A11Y-01)
- **Evidence:** contrast scan, Wanderer: `#bb4d00` on `#fbece0` = 4.37:1 at 11px (needs 4.5). `URLBar.tsx:123` uses `text-amber-700` on `bg-amber-600/10`.
- **Direction:** `text-amber-800` in light; dark stays `amber-400` (passes).

### UX-summary-resource-zero-fields-flash — the summary card says "· 0 fields" while loading
- **Severity / size:** P3 · S · Lens: Feedback/state
- **Evidence:** `EndpointSummaryCard.tsx:117` renders `fields?.length ?? 0`, so "ItemResource · 0 fields" shows until the field query settles (observed on first load; it settles to 11).
- **Direction:** render the count only once `fields` is defined.

---

## Not a finding (checked)

- **The mapper already keeps more than the screen shows.** `description`, `format`/min/max/pattern (as readable text), `enum`, `example` and `default` are all mapped onto fields (`OpenApiMapper.php:293–330`). The gaps are in the sender's spec and in the Run view, not in parsing.
- **Contrast** on the Run view: dark 124 elements checked, 0 real failures; light 124 checked, 1 real failure (above). The URL field's 1:1 hit in both themes is the highlighted-overlay input (transparent text drawn by a layer), a known false positive.
