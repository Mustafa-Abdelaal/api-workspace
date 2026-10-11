# Feature Backlog

Items tracked here are explicitly deferred from active phases. They are **not** in scope until promoted to a phase doc — with one exception: S-size rows in the **UX Audit Queue** section (written by the `ux-audit` skill) count as promoted when the user runs `/ux-audit fix`. Each entry records the decision date, the reason for deferral, and enough design context to resume without re-litigating the decision.

---

## Postman Two-Way Sync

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

## ⚑ Send results aren't announced to screen readers (UX-a11y-send-result-not-announced)

**Found:** 2026-10-11 by `/ux-audit` ([finding](audits/2026-10-11-ux-audit/findings.md#ux-a11y-send-result-not-announced--a-send-result-is-never-announced-to-screen-readers--))

**Problem:** the response status line, the error panel and the "Run blocked" banner have no live region, so status, failure, cancel and block are silent (WCAG 4.1.3). Workflows already announce through an sr-only live region (`ScenarioRunView.tsx:82`).

**Options:** **A (recommended)** copy that live region into `ResponseViewer` and give the blocked banner `role="alert"`. **B** announce only failures.

**Size:** S.

**Decision needed:** none beyond promotion. It is P1, so it is flagged; the next `/ux-audit fix` can ship A.

---

## ⚑ Contract Health table collapses beside the Variables panel (UX-settings-contract-health-collapse)

**Found:** 2026-10-11 by `/ux-audit` ([finding](audits/2026-10-11-ux-audit/findings.md#ux-settings-contract-health-collapse--contract-health-table-hides-the-endpoint-column-when-the-variables-panel-is-open--))

**Problem:** four fixed-width columns (576px) leave the flex Endpoint column about 30px wide with the Variables panel open. The method prints over the next column and the endpoint's name disappears.

**Options:** **A (recommended)** a grid with a `minmax(12rem,1fr)` floor for Endpoint and truncating fixed columns (titles on truncation, UI-07). **B** hide Examples and Last Modified below a container width.

**Size:** S.

**Decision needed:** none beyond promotion. It is P1, so it is flagged; the next `/ux-audit fix` can ship A.

---

## UX Audit Queue

Open UX findings from `/ux-audit` runs. S-size rows count as promoted when the user runs `/ux-audit fix`. Everything else waits for explicit promotion like any backlog item.

| ID | Sev | Size | Persona | Summary | Report |
|---|---|---|---|---|---|
| UX-workflow-run-intent-hidden | P2 | M | QA, Beginner | A Workflow's Run view shows neither its description nor the rules it checks; a multi-thread step with no Batch rule passes silently | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-workflow-run-intent-hidden--a-workflows-run-view-doesnt-say-what-the-run-proves) |
| UX-workflow-flaky-label-latest | P2 | S | QA | The flaky banner quotes the newest run ("Expected status to be 200 — got 200"), not the failure | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-workflow-flaky-label-latest--the-flaky-assertion-banner-quotes-the-latest-run-which-may-be-a-pass) |
| UX-readonly-save-offered | P2 | S | Both (read-only) | A member without edit rights sees "Unsaved · Save" (and Ctrl+S) that can only 403 | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-readonly-save-offered--a-read-only-member-is-offered-save-that-can-only-fail) |
| UX-send-no-base-url-error | P2 | S | Beginner | Sending a bare path with no Base URL fails as "Could not resolve host: health" | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-send-no-base-url-error--sending-a-path-with-no-base-url-fails-as-could-not-resolve-host) |
| UX-network-error-firefox-raw | P2 | S | Both (Firefox) | Firefox shows the raw "NetworkError when attempting to fetch resource."; only Chromium/Safari messages get the friendly hint | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-network-error-firefox-raw--firefox-shows-the-raw-networkerror-when-attempting-to-fetch-resource) |
| UX-shortcut-ctrl-shift-v-paste | P2 | S | Power | Ctrl/Cmd+Shift+V inside a text field toggles the Variables panel instead of pasting as plain text | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-shortcut-ctrl-shift-v-paste--ctrlcmdshiftv-in-a-text-field-toggles-the-variables-panel-instead-of-pasting) |
| UX-sidebar-filter-keyboard | P2 | S | Power | The endpoint filter handles only Escape; ArrowDown/Enter don't reach or open results | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-sidebar-filter-keyboard--the-endpoint-filter-has-no-keyboard-path-to-its-results) |
| UX-sidebar-row-path-hint | P2 | S | Power | Named sidebar rows never show the path, even in the tooltip; path-only filter hits look unrelated | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-sidebar-row-path-hint--sidebar-rows-never-show-the-path-once-an-endpoint-has-a-name) |
| UX-sidebar-project-delete-blast-radius | P2 | M | Both (owner) | Project delete is an inline one-liner with no cascade counts and no undo (UI-05) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-sidebar-project-delete-blast-radius--deleting-a-project-is-a-one-line-inline-confirm-with-no-blast-radius) |
| UX-a11y-response-tree-disclosure | P2 | S | Both (AT) | Response tree toggles are all "Expand" with no aria-expanded; leaf actions shrunk to 16px | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-a11y-response-tree-disclosure--the-response-trees-expand-buttons-are-unnamed-and-stateless) |
| UX-a11y-nested-form-path-names | P2 | S | Both (AT), Power | Nested Form rows are indented only visually ("Row key" everywhere); the key input shrinks to ~0 by depth 5 | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-a11y-nested-form-path-names--nested-form-rows-are-only-indented-visually) |
| UX-composer-host-chip-crowds-url | P2 | S | Power | The Base URL host chip is shrink-0, so the URL field drops to 128px at 1100px with Variables open | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-composer-host-chip-crowds-url--the-base-url-host-chip-never-shrinks-so-the-url-field-does) |
| UX-workspace-first-run-copy | P3 | S | Beginner | Zero-projects screen says "Select a project", leads with "Define DTOs" and omits Workflows | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-workspace-first-run-copy--the-zero-projects-screen-says-select-a-project-and-leaves-out-workflows) |
| UX-settings-base-url-link-focus | P3 | S | Beginner | "Set a Base URL in Project Settings" opens Overview without focusing the field | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-settings-base-url-link-focus--set-a-base-url-in-project-settings-doesnt-land-on-the-field) |
| UX-response-search-placeholder-contrast | P3 | S | Both | "Search response…" placeholder is 3.87:1 in Wanderer | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-response-search-placeholder-contrast--the-search-response-placeholder-is-3871-in-wanderer) |
| UX-a11y-faded-muted-text | P3 | S | Both | Five places fade muted text with /50–/80 opacity (A11Y-02), incl. the off-state host chip | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-a11y-faded-muted-text--five-places-fade-muted-text-with-an-opacity-modifier) |
| UX-request-stop-reads-as-failure | P3 | S | Both | Stopping your own request shows red "Request Failed" and drops the last response | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-request-stop-reads-as-failure--stopping-your-own-request-shows-request-failed-in-red) |
| UX-oauth-stop-noop-token-fetch | P3 | S | Power | Stop does nothing while an OAuth2 token is being fetched | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-oauth-stop-noop-token-fetch--stop-does-nothing-while-an-oauth2-token-is-being-fetched) |
| UX-a11y-weak-focus-remaining-inputs | P3 | S | Both (keyboard) | Nine standalone inputs (endpoint filter, palette, renames…) still have no focus ring | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-a11y-weak-focus-remaining-inputs--nine-standalone-inputs-still-have-no-focus-ring) |
| UX-tree-form-vocabulary | P3 | S | Both | Response tree says "3 keys"/item-0, Form says "3 fields"/item 0 (UI-09) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-tree-form-vocabulary--the-response-tree-and-form-say-different-things-for-the-same-data) |
| UX-tabs-names-no-title | P3 | S | Both | Truncated endpoint/project/Workflow tab names have no tooltip (UI-07) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-tabs-names-no-title--truncated-tab-names-have-no-tooltip) |
| UX-a11y-tab-close-nested | P3 | M | Both (AT) | The tab × is nested inside role="tab"; Enter on it also activates the tab | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-a11y-tab-close-nested--the-tab-close-button-is-nested-inside-roletab) |
| UX-send-title-hardcoded-cmd | P3 | S | Both | Send tooltip hard-codes "⌘/Ctrl+Enter" (UI-08) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-send-title-hardcoded-cmd--the-send-tooltip-hard-codes-ctrl) |
| UX-workflow-discard-unnamed | P3 | S | Both | The Workflow discard prompt says "This workflow…", not its name (UI-05) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-workflow-discard-unnamed--the-workflow-discard-prompt-doesnt-name-the-workflow) |
| UX-workflow-step-meta-hover-only | P3 | S | QA | A step's own thread count/delay are marked only by weight and a hover title (A11Y-07) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-workflow-step-meta-hover-only--a-steps-own-thread-count-and-delay-are-marked-only-by-weight-and-a-hover-title) |
| UX-perf-response-search-reparse | P3 | S | Power | Response search re-parses the whole body on every keystroke | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-perf-response-search-reparse--searching-a-response-re-parses-the-whole-body-on-every-keystroke) |
| UX-copy-feedback-ignores-denial | P3 | S | Both | "Copied" shows even when the clipboard refused | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-copy-feedback-ignores-denial--copied-shows-even-when-the-clipboard-refused) |
| UX-contract-shared-resource-blast-radius | P3 | M | Backend | "shared Resource" doesn't say how many endpoints a field edit changes | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-contract-shared-resource-blast-radius--shared-resource-doesnt-say-how-many-endpoints-an-edit-changes) |
| UX-contract-wrapped-jargon | P3 | S | Beginner | "Wrapped in data / withoutWrapping()" is Laravel-only language | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-contract-wrapped-jargon--wrapped-in-data--withoutwrapping-is-laravel-only-language) |
| UX-request-response-split | P3 | M | Both | Request pane keeps 400px even when its sub-tab is empty; response gets ~300px at 900px tall (direction call) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-request-response-split--the-request-pane-keeps-400px-even-when-its-sub-tab-is-empty) |
| UX-sidebar-resources-unfiltered | P3 | M | Power | Resources ignore the endpoint filter and list ~40–90 items flat on imported projects | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-sidebar-resources-unfiltered--the-resources-section-ignores-the-filter-and-doesnt-scale) |
| UX-shortcut-search-scope | P3 | M | Power | Ctrl+K filters one project, Ctrl+Shift+K searches all (inverse of Postman/VS Code); palette has no recent/env/run commands (direction call) | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-shortcut-search-scope--ctrlcmdk-filters-this-project-searching-everything-is-ctrlcmdshiftk) |
| UX-shortcut-alt-w-single-tab | P3 | S | Power | Alt+W silently does nothing when only one tab is open | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-shortcut-alt-w-single-tab--altw-silently-does-nothing-when-one-tab-is-open) |
| UX-settings-no-environments-entry | P3 | S | Beginner | Project Settings has no pointer to where environments are managed | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-settings-no-environments-entry--project-settings-has-no-environments-entry) |
| UX-login-token-error-copy | P3 | S | Power | Pasting an API bearer (`id\|…`) into the Token tab gives a bare "token is invalid" | [2026-10-11](audits/2026-10-11-ux-audit/findings.md#ux-login-token-error-copy--the-token-tabs-error-doesnt-say-which-token-it-wants) |
| UX-perf-no-route-splitting | P3 | M | Both | One 1.39 MB entry chunk (re-measured 2026-10-11: 1,385 kB, 383 kB gzip); lazy-loading Admin/Profile was measured at 2% and reverted — a real fix is a measured bundle pass (vendor chunks, lazy heavy dialogs), or leave it | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-perf-no-route-splitting--the-entry-bundle-is-one-137-mb-chunk-and-route-splitting-barely-dents-it) |
