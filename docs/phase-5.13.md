# Phase 5.13 — Contract Reuse, Auth Token Automation & Variable-Everywhere UX

## Milestone Goal

Six founder-reported items from live usage, spanning a visual polish request, a confirmed data-loss bug, two Contract-tab capability gaps, and two variable-system gaps. Investigated against the current codebase before scoping — several items turned out to have deeper root causes or partially-existing infrastructure than the original report implied; those are called out inline so implementation doesn't have to re-discover them.

**When Phase 5.13 closes:** the required-field indicator no longer shows the bare word "req" anywhere in the UI; creating an endpoint from a pasted cURL command never silently drops the body or headers; a new endpoint can reuse an existing project DTO as its request schema (with a live "used in N APIs" count and an edit-time warning when that DTO is shared), and any resource nested inside a Response Resource can be opened and edited directly from the Contract tab instead of only being previewable; a project's base URL can mix static text with `{{variable}}` segments (e.g. a per-environment subdomain) instead of being all-static or all-variable; the project Auth tab can designate a login endpoint whose response automatically refreshes the project's token, with its own independent username/password fields and a one-click "Refresh Token" action, all scoped per-environment; and `{{` variable autocomplete — which already exists and works well in Headers/Params/URL/Auth — is extended to the Body form editor and every other free-text field that currently uses a plain `Input`.

---

## 🔬 Investigation Notes (how these tracks were scoped)

Each track below was checked against the running source, not just the founder's description, per this repo's `docs/rules/*` conventions and the CLAUDE.md Engineering Agent Protocol ("Repository Is Source of Truth"). Two items turned out to be more than they first appeared:

- The cURL "empty body" report (Track 2) is **not** the smart-quotes bug fixed in Phase 5.12 Track 7.2 — that fix is confirmed still in place (`parseCurl.ts:193-195`). This is a distinct, newly-found race condition in the endpoint-creation path.
- The "select an existing DTO" ask (Track 3.1) turned out to have **half-built backend infrastructure already in place and already dead** — `endpoints.request_schema_id` (ADR `docs/decisions/009-request-schema-id-additive-fk.md`) was added in Phase 5.6 specifically for this, is settable from the New/Edit Endpoint modal, round-trips through the API — and is never read by anything that renders a request schema. Track 3.1 is about finishing that wiring, not building new plumbing from scratch.

---

## 1. Required-Field Indicator Redesign (P2)

**Founder's complaint:** the literal text "req" next to required fields is ugly.

- The **view-mode** row in `FieldRow.tsx` (lines 60-68) already solved this well for the `required` state: a small yellow dot (`w-1.5 h-1.5 rounded-full bg-yellow-400`) with `title="Required"` / `aria-label="Required field"` — no raw text. This is the established visual language to extend, not invent from scratch.
- Three places still show the bare word, all missed when that view-mode fix landed:
  - `frontend/src/features/fields/components/FieldRow.tsx:155` — edit-mode checkbox label literally renders `req`.
  - `frontend/src/features/fields/components/NewFieldRow.tsx:89` — same pattern, new-field form.
  - `frontend/src/features/resources/components/ResourceContractTree.tsx:108-109` — the read-only nested-resource tree (Contract tab → Response Resource) renders `field.required ? 'req' : '—'` as a plain text column, with a parallel `'null' : '—'` column right next to it (line 111-113) that has the same problem.
- **Fix:**
  - `ResourceContractTree.tsx`: replace the `req`/`—` text column with the same yellow-dot pattern `FieldRow.tsx`'s view mode already uses (dot when `required`, nothing when not) — this is a straight port, zero new design decisions needed. Do the same for the `null`/`—` column with a distinct color (e.g. a small outlined dot, or reuse the existing muted-foreground/foreground-70 text but consider whether "null" as a label is itself worth revisiting in the same pass — flag, don't silently redesign nullable's copy too, that wasn't asked for).
  - `FieldRow.tsx:150-156` and `NewFieldRow.tsx:84-90` (edit-mode checkbox labels): these are interactive `Checkbox` + `Label` pairs, not passive badges, so the dot pattern doesn't directly apply — a dot isn't clickable-labeled. Replace the abbreviation `req` with the full word `Required` (and `null` → `Nullable`) as the checkbox label text. This is the lowest-risk fix: no new component, no icon-library addition, just un-abbreviating two words that were only shortened for a row-width constraint that a wider label doesn't meaningfully violate (`FieldRow.tsx`'s edit-mode row already wraps via `flex-wrap`, line 115).

---

## 2. cURL Import: "Create Endpoint" Silently Drops Body and Headers (P0 — confirmed bug, root-caused)

**Founder's repro** (paraphrased): importing a POST cURL with `--data-raw '{...}'` JSON body via "Create Endpoint" produces an endpoint whose Body tab is empty.

**This is not the Phase 5.12 Track 7.2 smart-quotes bug.** That fix (`normalizeSmartQuotes`, `parseCurl.ts:193-195`) is intact and handles this exact shape of input — straight quotes, multi-line `--data-raw`, four simple headers. Static tokenization is not the problem this time.

**Root cause — a synchronous state-ordering race in `CurlImportDialog.handleCreateEndpoint`:**

1. `CurlImportDialog.tsx:168-193` (`handleCreateEndpoint`) calls `createEndpoint.mutate(...)`; in its `onSuccess`, it calls `openTab({ type: 'endpoint', ... })` (line 179-184) and then, **in the same synchronous callback**, calls `loadExampleIntoDraft(endpoint.id, draftHeaders, parsed.body ?? '')` (line 193) to seed the new tab's body/headers.
2. `openTab` (`frontend/src/lib/store.ts:371-382`) only ever touches `openTabs` / `activeTabId` / `selectedProjectId`. It never creates a `requestDrafts[endpoint.id]` entry.
3. `loadExampleIntoDraft` (`store.ts:587-621`) starts with `const existing = requestDrafts[tabId]; if (!existing) return` (line 589-590) — it is a no-op unless a draft already exists for that tab.
4. The draft is actually created by `initDraft`, called from `RequestPanel.tsx:135-143`'s `useEffect(() => { ...; initDraft(tab.id, { method: endpoint.method, url }) }, [tab.id, endpoint, initDraft])` — which only fires **after React commits the new tab and mounts `RequestPanel` for it**, i.e. strictly after step 1's synchronous handler has already finished and `loadExampleIntoDraft` has already silently returned.
5. When that effect finally runs, `initDraft` sees no existing draft and creates a fresh empty one — `body: ''`, and `headers: defaults.headers ?? []` where `RequestPanel.tsx:142` passes no `headers` key at all. The parsed cURL's body **and** headers are gone by this point; there is nothing left holding them.

So the bug isn't in parsing — it's that `loadExampleIntoDraft` is called before the draft it depends on exists, for any endpoint newly created (not previously opened) via this dialog. `handleRunOnly`'s scratchpad path (lines 89-116) doesn't hit this because `replaceDraft('scratchpad', {...})` (line 106) unconditionally writes a full draft object regardless of whether one already existed, before `loadExampleIntoDraft` runs — that's why "Run Only" reportedly doesn't exhibit this and "Create Endpoint" does.

- **Fix (pick one, both are minimal):**
  - **(a)** Change `loadExampleIntoDraft` to behave like `replaceDraft` when no draft exists yet — construct one from `{ method, url, headers, body }` instead of early-returning — since its only caller-side guarantee today ("existing" must be present) isn't actually true for this call site.
  - **(b)** In `handleCreateEndpoint`'s `onSuccess`, call `initDraft(endpoint.id, { method, url: path, headers: draftHeaders })` first (synchronously creating the draft this handler needs), then `loadExampleIntoDraft` immediately after — mirroring the scratchpad path's `replaceDraft`-then-`loadExampleIntoDraft` ordering. `RequestPanel`'s later `initDraft` call stays a no-op per its existing idempotency guard (`store.ts:470`), so no double-seed risk.
  - Either fix must also be verified against `handleRunOnly`'s **endpoint-tab** branch (line 100, `isEndpointTab` true case) — that path calls neither `replaceDraft` nor `loadExampleIntoDraft`, it dispatches `request` built directly from `parsed` (lines 92-97) and never writes into the tab's draft at all. That's out of scope for "empty body" (the request still executes correctly with the right body) but worth a one-line note in the fix's commit: draft-seeding and request-dispatch are two independent paths in this dialog, don't conflate them while fixing one.
- **Add a regression test** (`CurlImportDialog.test.tsx` or `store.test.ts`) that exercises the exact sequence — `openTab` on a fresh id, then `loadExampleIntoDraft` on that same id with no prior `initDraft` — asserting body and headers are present afterward. Static analysis alone (as in the Phase 5.12 investigation) won't catch this class of bug; it's a call-order issue, not a parsing issue.

---

## 3. Contract Tab: DTO Reuse + Nested Resource Editing (P1)

### 3.1 Select an existing DTO as a Request Schema, with usage count + shared-edit warning

**Current state — the picker already exists, the wiring stops halfway:**

- `endpoints.request_schema_id` (nullable FK → `request_dtos.id`, `nullOnDelete`) was added in Phase 5.6 specifically to let one endpoint's request schema point at a DTO owned by a *different* endpoint — see ADR `docs/decisions/009-request-schema-id-additive-fk.md`. `EndpointFormModal.tsx` already renders a "Request Schema (DTO)" combobox (lines 338+) backed by `useDTOList(projectId)`, which hits `GET /projects/{project}/dtos` (`RequestDTOController::indexForProject`). Selecting an existing DTO there already round-trips: it's validated cross-tenant in `EndpointService` (`request_schema_id` rules, lines 96 & 106) and persisted (`EndpointResource.php:18`).
- **The gap:** nothing downstream ever reads `request_schema_id`. The Run tab's `DTOSummary` card (`EndpointSummaryCard.tsx:25-68`) and the Contract tab both call `useDTOQuery(endpointId)` → `getDTOForEndpoint` → `RequestDTOController::show` → `RequestDTOService::findForEndpoint`, which only resolves the **1:1 owned** relation (`request_dtos.endpoint_id`, `Endpoint::requestDTO()`). If a user picks an existing DTO via `request_schema_id` today, the endpoint silently keeps showing "None defined" everywhere except the raw API response — the selection is real but invisible and functionally inert.
- **Fix — make `request_schema_id` the effective source of truth when set:**
  - Backend: `RequestDTOService::findForEndpoint` (or the controller) should resolve `request_schema_id` first, falling back to the owned `endpoint_id` relation when null — a small, additive change (Rule #10-safe: no field removed or renamed).
  - Frontend: no change needed at `useDTOQuery`'s call sites once the backend resolves correctly — `DTOSummary` and the Contract tab's DTO section already just render whatever `useDTOQuery` returns.
  - Move the DTO picker (or a link to it) into the Run tab's `DTOSummary` card itself, not just the New/Edit Endpoint modal — clicking "Request Schema" today always routes to Contract (`onNavigateToContract({ type: 'dto' })`, `EndpointSummaryCard.tsx:47`); add a way to switch to "use an existing DTO instead" from the same surface, per the founder's ask, rather than only being creation-time or modal-buried.
- **Usage count:** add a `used_by_count` (or similar) to whatever resource represents a DTO in list/detail responses — computable as `Endpoint::where('request_schema_id', $dto->id)->count()`. **Needs a decision before implementing:** does a DTO's own *owning* endpoint (the one whose `request_dtos.endpoint_id` created it) count toward "used in N APIs," or only endpoints referencing it via `request_schema_id`? The founder's framing ("so the user doesn't change a DTO that's used elsewhere") suggests counting every consumer including the original owner once `request_schema_id` becomes the effective read path above — confirm before implementing the count query, since it changes the SQL and the UI copy ("used in 2 APIs" vs "used in 1 other API").
- **Shared-edit warning:** when saving a DTO/field edit and `used_by_count > 1` (using whichever definition is settled above), show a confirmation listing the affected endpoints (name, method, path — the same shape `RequestDTOController::indexForProject` already returns for the combobox) before committing the mutation. This is a frontend confirm-dialog addition on top of the existing field-update mutation path (`useFieldListForDTO` mutations) — no new backend endpoint required, the list-with-context data already exists.

### 3.2 Editing resources nested inside a Response Resource

**Current state:** `ResourceContractTree.tsx` (`FieldRow`, lines 78-126) already renders a nested resource's link (`field.resource_id` → linked `Resource`) as a clickable button — but the click only toggles an inline expand/collapse preview (`setExpanded`, line 97) showing the nested resource's own field list read-only. There is no path from this tree into `ResourceFieldManager` (the actual editor, already used elsewhere — see Phase 5.12 Track 7.4's `ResourceRow` → `onOpen={() => setFieldManagerResource(resource)}` pattern) for anything but the top-level linked resource.

- **Fix:** add a second, explicit affordance on each nested-resource row (e.g. a small edit/pencil `lucide-react` icon next to the existing expand chevron, matching `FieldRow.tsx`'s `Trash2`-icon-on-hover convention) that opens `ResourceFieldManager` pre-loaded for that nested `Resource`, reusing the exact mechanism Phase 5.12 Track 7.4 already built for the top-level card. `ResourceContractTree` needs a callback prop threaded down (`onEditResource: (resourceId: string) => void`) from wherever it's mounted (`ContractView.tsx:113`) up to whatever already owns `fieldManagerResource` state for the top-level case — trace that owner before implementing (not confirmed this session).
- Keep the existing expand/collapse preview behavior for a quick read-only peek; the edit affordance is additive, not a replacement of that interaction.

---

## 4. Base URL: Mixed Static Text + Variable Segments (P1)

**Founder's ask:** compose a base URL like `https://{{env}}.isupply.tech/isupply-development/api/v1` where only the environment-specific subdomain is a variable and the rest stays fixed, rather than the base URL being either fully static or fully overridden.

**Current state — this doesn't work today, confirmed in the request pipeline, not just the input UI:**

- `project.base_url` is a plain string column (`Project.php:19`) and a plain `Input` (not `VariableInput`) in `OverviewTab.tsx:86-94`.
- The one variable mechanism that exists is a full-value override, not composition: `useExecuteRequest.ts:147-149` — `const envBaseUrl = flatVariableMap['baseUrl'] ?? ''; const effectiveBase = envBaseUrl || projectBaseUrl`. If an environment variable literally named `baseUrl` is set, it replaces `project.base_url` **entirely**; if not, `project.base_url` is used **verbatim, never passed through `interpolate()`**. A base URL like `https://{{env}}.isupply.tech/...` would today send the literal string `{{env}}` as part of the hostname — it does not get resolved.
- **Fix:**
  - `useExecuteRequest.ts:149`: change `effectiveBase` to `interpolate(envBaseUrl || projectBaseUrl, scopes)` so any `{{var}}` segments inside `project.base_url` resolve the same way header/param/body values already do.
  - `OverviewTab.tsx`: swap the Base URL `Input` for `VariableInput` (same component already used in `AuthTab.tsx`, `HeadersEditor.tsx`, etc.) with `useAllVariableSuggestions()` wired in, so `{{` autocomplete works while typing the base URL — this both satisfies this track and is the same underlying gap as Track 6.
  - Verify `combineBaseAndPath` (`urlUtils.ts:69-85`) and its existing "unresolved variable" guard (line 71: "Unresolved variable (e.g. `{{baseUrl}}`) — can't compute full URL") still behave correctly once `effectiveBase` is pre-interpolated before reaching it — that guard exists for the *display-time* URL bar preview (which doesn't have live variable resolution context the way `useExecuteRequest` does), not for the send-time path being fixed here; don't remove it, just confirm the two code paths (preview vs. dispatch) aren't confused with each other.

---

## 5. Project Auth Tab: Login-Endpoint Token Automation, Per-Environment (P0/P1 — largest item)

**Founder's ask, broken into its component parts:**
1. Pick an existing project endpoint as "the login API."
2. Pick which key in that endpoint's response resource holds the token (e.g. `data.user.token.access_token`), or type a path manually if no resource is linked.
3. Calling that endpoint should overwrite the project's current auth token with the extracted value.
4. A "Refresh Token" shortcut that fires that request and applies the result immediately.
5. Independent username/password fields on this settings page, decoupled from whatever the login endpoint's own request body/params look like on its own tab.
6. All of the above (selected login endpoint, its independently-set username/password, and the resulting token) must be **per-environment** — switching environments swaps in that environment's own saved values, and switching back restores what was there before.

**Current state:** `AuthTab.tsx` today only edits `Project.default_auth_type` / `default_auth_config` (`Project.php:20-21`) — a single flat config, no per-environment scoping, no concept of a linked endpoint, no separate username/password pair, no refresh action. `EnvironmentVariable` (`environment_id`, `key`, `value` — `EnvironmentVariable.php`) already gives per-environment key/value storage and is the natural home for the *resulting* refreshed token (write it into a variable like `access_token` on refresh, which every existing `{{access_token}}`-style reference already picks up automatically) — but there's no existing per-environment table for the *configuration* (which endpoint, which response path, the independent username/password pair).

- **Data model (new, additive):** a new `environment_auth_configs`-style table (or equivalent), one row per `(environment_id)`, holding: `login_endpoint_id` (nullable FK → `endpoints`), `token_path` (string — the dotted response path like `data.user.token.access_token`), `username`/`password` (independent of the login endpoint's own body/form state), and which `EnvironmentVariable` key the extracted token gets written to (default something like `access_token`, editable). Keep this additive per Rule #10 and CLAUDE.md's ULID convention (Rule #4) — do not overload `Project.default_auth_config` for this, it's a fundamentally different, per-environment shape.
- **Login endpoint + key picker:**
  - Endpoint picker: a combobox over the project's endpoints (same data source as `useEndpointList.ts` already used elsewhere).
  - Key picker: "from this API's resource if applicable" — if the selected login endpoint has a linked `resource_id`, walk its field tree (including nested resources via `Field.resource_id`, per Phase 5.12 Track 7.5) to offer a dotted-path picker (`data.user.token.access_token`); otherwise fall back to a free-text path input. This is a new, self-contained UI piece — a tree-to-dotted-path picker doesn't exist elsewhere in the codebase yet; a plain-text fallback input must always remain available regardless, since not every login endpoint will have a resource defined.
- **Refresh mechanism:** "Refresh Token" dispatches the configured login endpoint's request (using the auth tab's own independent username/password, not the endpoint's normal draft state — this is the point of decoupling them) through the same `dispatch()` used elsewhere (`requestDispatcher.ts`), extracts `token_path` from the JSON response via a small dotted-path getter (`lodash.get`-style; check whether one already exists in the codebase before adding a dependency — none was found in this session's search, a ~10-line utility is enough and matches Rule #9's "no speculative abstractions"), and writes the result into the environment variable named above via the existing `EnvironmentVariableService`.
- **Per-environment retention ("switch away and back restores it"):** since this config now lives on `environment_id` rather than `project_id`, this falls out naturally from the data model above — no separate "snapshot on switch" logic needed, each environment's row is simply its own independent state, exactly like `EnvironmentVariable` already behaves today for ordinary variables. `AuthTab.tsx` needs to read/write against the **active** environment (there's an existing active-environment concept — `Environment.is_active`, `Environment.php:16` — confirm the frontend's current environment-selection source of truth before wiring this, not traced this session).
- **Scope check against this project's own guardrails:** `CLAUDE.md`'s Phase 6 Scope Boundary row explicitly forbids "backend-side request orchestration (client stays the only dispatcher)" — the refresh mechanism above must dispatch through the existing client-side `dispatch()` path, exactly like every other request in the app, not add a backend endpoint that itself calls out to the login API. This constraint should hold regardless of which phase is officially active when this is implemented.
- **Sequencing note (this is the largest, riskiest item in this phase):** land the data model + basic endpoint/key/username/password config UI first, the manual "Refresh Token" button second, and only then decide whether automatic silent refresh (e.g. on 401) is in scope — the founder's request as written only asks for `[a shortcut that] automatically sends a request... and gets the token`, i.e. a manual one-click action, not automatic interception of failed requests. Do not build 401-triggered auto-refresh under this ticket without an explicit ask — that's a materially different (and materially riskier) feature.

---

## 6. Universal `{{` Variable Autocomplete (P1/P2)

**Founder's ask:** any text field should support typing `{{` to get variable autocomplete, the way Postman does, "as intuitive as postman is."

**Current state — the hard part is already built and working well; this is a coverage gap, not a missing feature.** `VariableInput.tsx` already implements exactly this: typing `{{` anywhere in the string (start, middle, or end — `findAutocompleteQuery`, lines 23-30, operates on cursor position, not string-start) opens a scoped, grouped (`Session`/`Environment`/`Project`/`Global`) dropdown (lines 172-227), with arrow-key navigation, `Enter` to insert, click-outside to dismiss. It's already wired into `HeadersEditor.tsx`, `ParamsEditor.tsx`, `URLBar.tsx`, `AuthPanel.tsx`, and (once Track 5 lands) `AuthTab.tsx`.

- **Confirmed missing:** `FormBodyEditor.tsx` (`BodyEditor.tsx`'s form-mode body key/value rows) uses a plain `Input` from `@/components/ui/input`, not `VariableInput` — this is very likely the concrete case the founder hit, since body fields are the most commonly-typed values in the app and Phase 5.12 just made Form mode the default (Track 7.3). This is the highest-priority single swap in this track.
- **Also missing (plain `Input`, same gap, lower traffic):** `frontend/src/features/projects/components/tabs/HeadersTab.tsx` (project default headers — structurally the same key/value editor shape as `HeadersEditor.tsx`, which already got `VariableInput`, just never ported here), and `frontend/src/features/resources/components/ExtractResourceDialog.tsx` / field default-value inputs in `FieldRow.tsx` / `NewFieldRow.tsx` (default/example values on a DTO or Resource field are plausible places to want a variable reference, though lower priority — confirm intent before converting every one of these, some like `LoginPage.tsx`/`RegisterPage.tsx`/`ProfilePage.tsx` are auth-flow forms that should explicitly **not** get variable autocomplete, it wouldn't make sense there).
- **Fix:** swap `Input` → `VariableInput` + `suggestions={useAllVariableSuggestions()}` at minimum in `FormBodyEditor.tsx` and `HeadersTab.tsx` (P1, both are direct precedent-matches to already-converted sibling components); treat the DTO/Resource field default/example inputs as P2 and confirm scope before converting (not every text field in the app should suggest variables — request-flow value fields should, static metadata/naming fields generally shouldn't).

---

## 🚧 Scope Boundaries

**In Scope:** all six tracks above as scoped — the required-field indicator cleanup (view-mode dot pattern ported to `ResourceContractTree`, edit-mode labels un-abbreviated), the cURL "Create Endpoint" draft-race fix with a regression test, DTO-reuse wiring (`request_schema_id` becomes the effective read path) plus usage count plus shared-edit warning, nested-resource click-to-edit in the Contract tree, base-URL variable interpolation at send time plus `VariableInput` on the Overview tab, the full per-environment login-endpoint/token-refresh Auth tab rebuild (config data model, endpoint+key picker, independent username/password, manual refresh action), and `VariableInput` coverage on `FormBodyEditor` + `HeadersTab` at minimum.

**Out of Scope (explicitly deferred — flag for a future phase, don't build now):**
- **Automatic/silent token refresh on 401 or expiry** — Track 5 is a manual "Refresh Token" button only, per the founder's own wording. Auto-refresh-on-failure is a materially different, riskier feature (retry loops, request queuing during refresh) and wasn't asked for.
- **A general "usage count + shared-edit warning" treatment for Resources** — Resources already support many-endpoints-to-one-resource reuse today (`Resource::endpoints()`, `Resource.php:52`) with no equivalent warning, which is the same class of gap Track 3.1 fixes for DTOs. Not requested this session; worth a future-phase parity pass, but adding it here would be scope creep beyond what was asked.
- **A general dotted-path extraction utility as a reusable library** — Track 5's `token_path` getter is a small, local, single-purpose utility; do not build a generic JSONPath/lodash-style abstraction (Rule #9).
- **Converting every remaining plain `Input` in the app to `VariableInput`** — Track 6 lists the two confirmed-missing, high-traffic, precedent-matching spots (`FormBodyEditor`, `HeadersTab`) as P1, and explicitly leaves lower-traffic candidates (field default/example values) as "confirm before converting," not a blanket sweep. Auth-flow forms (login/register/profile/admin) are explicitly excluded.
- **Redesigning the "nullable" (`null`) indicator's copy/semantics** — Track 1's fix ports the existing required-field dot pattern and un-abbreviates checkbox labels; it does not revisit whether "Nullable" is the right concept name, only its display text.

---

## 🎯 Phase 5.13 Definition of Done

- [x] No UI surface renders the bare text `req` for a required-field indicator — `ResourceContractTree.tsx`'s read-only column uses the same dot pattern as `FieldRow.tsx`'s view mode; `FieldRow.tsx`/`NewFieldRow.tsx` edit-mode checkboxes use full words (`Required`/`Nullable`) instead of `req`/`null`
- [x] Importing a cURL command and clicking "Create Endpoint" reliably populates both the request body and headers on the newly created endpoint's tab — root cause (the `openTab` → `loadExampleIntoDraft` ordering race) is fixed, not worked around, and covered by a regression test
- [x] An endpoint's Request Schema can be set to an existing project DTO (not just created fresh), and that selection is actually reflected in the Contract tab and Run tab's DTO card (`request_schema_id` is a live read path, not a dead field)
- [ ] The DTO picker (wherever surfaced) shows how many endpoints currently use each DTO, and saving an edit to a DTO used by more than one endpoint shows a confirmation listing the affected endpoints before committing
- [ ] A resource nested inside a Response Resource (via `Field.resource_id`) can be opened directly into its own field editor from the Contract tab's resource tree, not just previewed inline
- [x] A project's Base URL can contain `{{variable}}` segments alongside static text, and those segments resolve correctly at request-send time; the Base URL input supports `{{` autocomplete
- [ ] Project Settings → Auth supports selecting a login endpoint, a response token path (picked from that endpoint's linked resource when available, or typed manually), and independent username/password fields; a "Refresh Token" action dispatches that login request and updates the project's active token
- [ ] All Auth-tab login-endpoint configuration, its username/password fields, and the resulting token are stored per-environment — switching environments and back preserves each environment's own independently-saved values
- [x] `VariableInput` (with `{{` autocomplete) is used in the Body form editor and the Project Headers tab, matching the existing Headers/Params/URL/Auth editors
- [ ] Code Quality: `npm run lint`, `npx tsc -b --force`, `vitest run` all pass; `docker compose exec app php artisan test` passes; no violations of `docs/rules/postman-ui.md` icon/color conventions or `docs/rules/frontend.md` state-ownership tiers; no speculative abstractions introduced beyond what each track needs
