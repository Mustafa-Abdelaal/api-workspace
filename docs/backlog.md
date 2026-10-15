# Feature Backlog

Items tracked here are explicitly deferred from active phases. They are **not** in scope until promoted to a phase doc — with one exception: S-size rows in the **UX Audit Queue** section (written by the `ux-audit` skill) count as promoted when the user runs `/ux-audit fix`. Each entry records the decision date, the reason for deferral, and enough design context to resume without re-litigating the decision.

---

## ⚑ Waiting on You — DECIDED 2026-10-15 (ready to implement)

- [x] `UX-env-prod-send-unguarded` → **B-variant:** confirm before any non-GET/HEAD/OPTIONS Send + any Workflow Run on prod-like env, once per login session (clears on logout/re-login).
- [x] `UX-request-response-split` → **A:** default split to 40/60 ratio.
- [x] `UX-shortcut-search-scope` → **B:** keep chords, fatten palette (recents, Switch environment, Run Workflow, Send).
- [x] `UX-sidebar-project-delete-blast-radius` → shared `AlertDialog` with cascade counts.
- [x] `UX-perf-no-route-splitting` → **DO measured bundle pass** (web is majority): vendor chunks + lazy heavy dialogs, measure before/after, keep if meaningful.
- [x] Postman Two-Way Sync + Script Engine → **WON'T DO** (see § Won't do — conflicts with PRODUCT.md pillars).

**Ready for the next batch run (no decision needed)**
- [ ] `UX-a11y-tab-close-focus-lost` (S)
- [ ] `UX-a11y-overflow-row-close-nested` (M)
- [ ] `UX-sidebar-resources-unfiltered` (M)

**Housekeeping**
- [ ] Delete test data left in the dev DB:
  - project "J1b Orders";
  - user dana.reyes@example.com with project "Coupon Service" and Sanctum token "qa".
- [ ] Retake the screenshots listed in `docs/stale-screenshots.md`.

---

## 🔥 High-priority queue (added 2026-10-15 per user — workflows / variables / envs / search)

> All from live workflow session on `rx-dev.isupply.tech` + follow-ups. Implement before UX polish queue below.

### WF-01 Step body params missing / dry-run sends empty body → 422
**Symptom:** step 1 (login) prefilled, step 2 (item search) showed no body params, manual rows still sent `{}` (network tab empty) → `422 pages.invalid_inputs`.
**Suspects:** `ScenarioSuiteEditView.tsx:274-350` only prefills from Example else DTO — no Example/DTO = 0 rows; `stepDraft.ts:589-633` + `handleDryRun:368-384` serialize only `bodyText`, `serializeBody.ts:219-224` returns `''` on 0/disabled/blank-key rows → `rawBody=null` → empty send; `useRunScenarioSuite.ts:43-69` builds from persisted suite not Edit draft (unsaved edits send stale). Array top-level bodies also return `[]` (`stepDraft.ts:231`). **Fix:** prefill fallback + serialize `bodyRows` directly + block Send on empty-required + warn unsaved.
**Size:** M.

### WF-02 Expanding error response kicks back to Run tab
**Symptom:** 422 `2 fields → message/errors/item 0/item 1`, clicking arrow expands then jumps to Run tab, can't inspect.
**Suspects:** `JsonTreeNode.tsx:182-193` hover `Layers` "View in contract" → `WorkspacePage.tsx:852-859 setViewMode('contract')` (mis-click on chevron hits it); workflow Run view itself has no tab-steal (`ScenarioTabView.tsx:62-77`), likely dry-run tree in Edit card + `ScenarioStepCard.tsx:317` collapse-remount or `ResponseViewer.tsx:81-89` viewTab reset. **Fix:** stopPropagation + isolate hover action, preserve expand state, don't remount on expand.
**Size:** S/M.

### WF-03 Array items labeled `item 0 / item 1` (Postman doesn't number)
**Current:** `JsonTreeNode.tsx:200-201` `displayKey: item ${i}`, `StepBodyRows.tsx:106`, `FormBodyEditor.tsx:127`, `jsonTreeSearch.ts:27` (vs `ReadableJson.tsx:50` 1-based `Item {i+1}`). **Fix:** direction call — Postman-style bare `[0]`/bullet rows vs current words; unify both views + search + editors to one vocabulary.
**Size:** S.

### WF-04 History checkboxes do nothing
**Current:** `ScenarioRunHistorySection.tsx:278` no checkbox if 1 run; `:224-230` silently ignores 3rd pick; Compare + dialog only at exactly 2 (`:243,291`); checkbox inside `<label>` next to expand button (`:92-107`) so clicks expand instead. Looks dead with 0/1 selected. **Fix:** hint text ("Select 2 to compare"), disable reason, fix label nesting.
**Size:** S.

### WF-05 Assertions vs Batch status distribution indistinguishable
**Current:** per-thread rules (`StepAssertionsEditor.tsx:77-225`) vs batch distribution (`:228-286`, `Status count eq/lte/gte`), wired via `stepDraft.ts:133-174`, evaluated `scenarioAssertions.ts` + `useRunScenarioSuite.ts:348-365`, rendered `ScenarioStepRunView.tsx:121-155`; Raw `assertionsMode` (`ScenarioStepCard.tsx:570-646`) hides batch form. **Fix:** UI redesign — rename to "Each thread must…" vs "Whole batch must…", one-line summary in Run view (pairs with `UX-workflow-run-intent-hidden`), example ("5 threads: each 200, batch exactly-one 200").
**Size:** M (design + copy).

### WF-06 Workflow-scoped variables (replace env/project/global dropdown)
**Current:** `StepExtractRows.tsx:54-69` `EXTRACT_SCOPES=['env','project','global']` default env, persisted `useRunScenarioSuite.ts:150-152` into real stores. User: values extracted mid-workflow have no business outside it. **Fix:** remove scope dropdown; variable name becomes select-or-type: pick existing (any scope) or type new → stored workflow-local, hidden from Variables tab. Needs scope/type decision + migration of old extractions. Open: allow explicit "promote to env" escape hatch?
**Size:** M/L (backend `VariableExtractionScope` + `HasScenarioStepRules` + services).

### WF-07 Workflow auth bearer picker not chip-styled
**Current:** `StepAuthFields.tsx:112-124` + `AuthPanel.tsx:86-96` use `VariableInput` without `chips` → plain text + `{{` autocomplete; green/red only where `chips` passed (`variableChips.tsx:108-115`, `GlobalVariablesPanel.tsx:425,560`). **Fix:** pass `chips` + same resolved/unresolved colors + hover value everywhere a variable can be typed in workflows.
**Size:** S.

### VAR-01 Overrides everywhere, same component, per-env per-user; hover input = shortcut
**Current:** resolution session→override→env→project→global (`interpolation.ts:11-24,162-174`); session overrides ephemeral (`store.ts`); persisted overrides `VariableOverride.php:9-19` (`project_id,user_id,key,value`), routes `api.ts:88-115`, UI only in Global tab (`GlobalVariablesPanel.tsx:273-351`). No per-env override; workflows have none. **Fix:** (a) one shared override-capable VariableInput used in endpoints + workflows + variables panels; (b) override key = (project, environment, user, key) — e.g. different creds per env per user; (c) hover text-input becomes shortcut creating same override record, not separate mechanism.
**Size:** L (model + migration + UI rollout).

### ENV-01 Local envs per-user + 24h TTL + sync prunes deleted
**Current:** envs free-form per project (seed dev+prod), `EnvironmentService.php:96` find-or-create, manual=`null` (`sourceEnvironments.ts:8`); push `PUT /integrations/{key}/sync` (`project-management.md:134-138`); no TTL, no per-user local, no prune. User: dev/stg/prod shared+synced (delete-in-git → delete-on-deploy via pipeline sync), but local testing collides across devs and stale locals linger; QC should never see local/manual. **Fix:** (a) `local` scope keyed (project,user) invisible to others/QC; (b) 24h expiry auto-purge; (c) sync with `prune:true` deletes endpoints removed from spec for dev/stg/prod.
**Size:** L.

### SEARCH-01 Search-everywhere (double-shift)
**Current:** Ctrl+K = project filter, Ctrl+Shift+K = global overlay (`WorkspacePage.tsx:692-704`, `CommandPalette.tsx:30-200`, `GlobalSearchResults.tsx:1-60` endpoints/resources/workflows/envs/projects). User: PhpStorm double-shift → one box searching endpoints, resources, workflows, variables (+folders?) with per-type routing on Enter. **Fix:** single shortcut (double-shift or Ctrl+K rebind — pairs with `UX-shortcut-search-scope` decision), unified fuzzy rank, preview + jump-to.
**Size:** M/L.

---

## Won't do (decided 2026-10-15 — conflicts with PRODUCT.md pillars)

### Postman Two-Way Sync — WON'T DO
One-way export stays. No bidirectional merge: contract source of truth is OpenAPI/Source Sync, not Postman; merge story + schema churn serve Postman-parity, not contract-first or race-detection pillars.

### Full Pre-/Post-Request Script Engine — WON'T DO
Conflicts with "No programmable assertion DSL — structured rules, never free-text" (`PRODUCT.md:54`). Chain rules + `WF-05/WF-06` cover the real need. Full detail kept in git history for reference.

---

## Postman Two-Way Sync (archived — see Won't do above)

**Narrowed:** one-way export (a project downloaded as a Postman v2.1 collection) shipped in Phase 8 B1. What stays deferred is keeping a project and a Postman collection in sync both ways — re-importing onto existing endpoints instead of creating new ones, or pushing changes to Postman.

**Deferred from:** Original Phase 4 scope

**Why deferred:** Import and one-way export cover moving work in and out. Two-way sync needs a stable identity for every item on both sides and a merge story for conflicting edits, and it has to keep up with Postman's schema evolution.

---

## Full Pre-/Post-Request Script Engine

**Demoted:** from Phase 8 Track D back to the backlog on 2026-10-05, at the user's request. It was promoted on 2026-09-26, but the user doesn't need it for now. It's built only if and when the user asks for it. No D1 ADR was confirmed and no script code exists.

**Deferred from:** Phase 4 (user scripts beyond chain rules)

**Why deferred:** Chain rules cover the primary use-case (token extraction). A full JS scripting sandbox (like Postman's `pm.` API) needs a sandboxed execution environment, a script editor with syntax highlighting, and a defined `pm`-equivalent API surface.

**QOL that is in Phase 4 scope:** The "Extract token from response" template button in ScriptsEditor inserts a pre-built chain rule — this is not a full script engine, just a convenience wrapper over the existing ChainRule system.

**If it's promoted again:** it starts with a design ADR that the user confirms before any code, covering the sandbox, the `pm` API surface, `pm.test`, storage, chain rules, Workflows, Postman `event` mapping, console secret masking, the editor dependency, and which "no scripting" statements to amend (`PRODUCT.md`, `docs/rules/postman-ui.md`, ADR 002, `docs/handbook/technical/scenario-suite.md`). A draft from 2026-10-05, never confirmed, proposed:

- **Sandbox:** QuickJS compiled to WebAssembly (`quickjs-emscripten`) in one Web Worker, with a fresh context per run, a 2 s time limit and 32 MB memory. The draft argued against a plain worker with deleted globals, because dynamic `import('https://…')` still reaches the network without a per-host CSP. It argued against a sandboxed iframe, because it can navigate itself to leak data and shares the page's thread, so a time limit can't be enforced.
- **API:** `pm.variables` (per-Send overlay), `pm.environment`, `pm.collectionVariables` and `pm.globals` (writes applied after a successful run, through the chain-rule upsert path, with edit rights per ADR 025). Pre-request scripts get `pm.request` (url, headers, raw body, all still templated; injected auth isn't visible). Post-response scripts get a read-only `pm.response`. `pm.sendRequest`, `require` and the legacy globals throw a named error.
- **Open questions it left to the user:** QuickJS or a plain worker; `pm.test` with a small Chai-style `pm.expect` subset and a Tests view, or no tests; CodeMirror 6 (lazy-loaded) or a plain textarea; Workflow steps skipping scripts (proposed) or running them.
- **Other proposals:** nullable `mediumText` columns `endpoints.pre_request_script`/`post_response_script` (max 100,000 characters, endpoints only, untouched by Source Sync). Order around Send: pre-request script → token pre-flights → build → dispatch → History → chain rules → post-response script. Console and Tests shown in the response pane, tab-only. Masking covers auth-injected values and variables whose names contain token/secret/password/apikey/auth (values of 6+ characters). Postman item-level `prerequest`/`test` events map to the two scripts, and folder- or collection-level events are skipped with a warning.

---

## ⚑ Production environments aren't guarded at Send or Run (UX-env-prod-send-unguarded)

**Found:** 2026-10-11 by `/ux-audit` ([report](audits/2026-10-11-ux-audit/README.md#-needs-your-decision), [finding](audits/2026-10-11-ux-audit/findings.md#ux-env-prod-send-unguarded--send-and-workflow-runs-fire-at-a-prod-tagged-environment-with-no-check--))

**Problem:** the PROD tag (f472565) only marks the environment picker. Ctrl/Cmd+Enter and a multi-thread Workflow run fire at a production-like environment immediately, and Ctrl/Cmd+Shift+E can switch to it silently. A mistaken race against production creates real duplicate records.

**Options:** **A (recommended)** confirm before a Workflow run and before a non-GET/HEAD/OPTIONS Send when the active environment is production-like, with "Don't ask again for this tab"; reads stay one keystroke. **B** confirm the first Send of any method per session. **C** no confirmation; repeat the environment in the response line and tint the composer.

**Size:** M (frontend only).

**Decision needed:** A, B or C. Once chosen it is one slice; it pairs with `UX-workflow-run-intent-hidden` (same Run-view space).

---

## UX Audit Queue

Open UX findings from `/ux-audit` runs. S-size rows count as promoted when the user runs `/ux-audit fix`. Everything else waits for explicit promotion like any backlog item.

| ID | Sev | Size | Persona | Summary | Report |
|---|---|---|---|---|---|
| UX-workflow-run-intent-hidden | P2 | M | QA, Beginner | A Workflow's Run view shows neither its description nor the rules it checks; a multi-thread step with no Batch rule passes silently | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-workflow-run-intent-hidden--a-workflows-run-view-doesnt-say-what-the-run-proves) |
| UX-sidebar-project-delete-blast-radius | P2 | M | Both (owner) | Project delete is an inline one-liner with no cascade counts and no undo (UI-05) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-sidebar-project-delete-blast-radius--deleting-a-project-is-a-one-line-inline-confirm-with-no-blast-radius) |
| UX-a11y-overflow-row-close-nested | P3 | M | Both (AT) | The tab overflow menu's rows are role="option" with a nested ×; the Enter bug is fixed, the structure is not (A11Y-06) | review 2026-10-13 |
| UX-a11y-tab-close-focus-lost | P3 | S | Both (keyboard) | After closing a tab with Enter on its ×, focus drops to `<body>` instead of moving to the newly active tab | review 2026-10-13 |
| UX-request-response-split | P3 | M | Both | Request pane keeps 400px even when its sub-tab is empty; response gets ~300px at 900px tall (direction call) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-request-response-split--the-request-pane-keeps-400px-even-when-its-sub-tab-is-empty) |
| UX-sidebar-resources-unfiltered | P3 | M | Power | Resources ignore the endpoint filter and list ~40–90 items flat on imported projects | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-sidebar-resources-unfiltered--the-resources-section-ignores-the-filter-and-doesnt-scale) |
| UX-shortcut-search-scope | P3 | M | Power | Ctrl+K filters one project, Ctrl+Shift+K searches all (inverse of Postman/VS Code); palette has no recent/env/run commands (direction call) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-shortcut-search-scope--ctrlcmdk-filters-this-project-searching-everything-is-ctrlcmdshiftk) |
| UX-perf-no-route-splitting | P3 | M | Both | One 1.39 MB entry chunk (re-measured 2026-10-11: 1,385 kB, 383 kB gzip); lazy-loading Admin/Profile was measured at 2% and reverted — a real fix is a measured bundle pass (vendor chunks, lazy heavy dialogs), or leave it | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-perf-no-route-splitting--the-entry-bundle-is-one-137-mb-chunk-and-route-splitting-barely-dents-it) |
