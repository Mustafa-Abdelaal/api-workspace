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

## ⚑ Show the host a request will hit (UX-endpoint-base-url-hidden)

**Found:** 2026-10-05 by `/ux-audit` ([report](audits/2026-10-05-ux-audit/findings.md#ux-endpoint-base-url-hidden--the-host-a-request-will-hit-is-never-visible-at-send))

**Problem:** The Base URL chip in the URL bar always reads "Base URL" and shows the resolved host only on hover or focus (a deliberate choice recorded in `URLBar.tsx:23-31`); its primary click turns the base URL off for that request. Staging and Production look identical in the environment picker (same green dot). Nothing on screen says which server Send will hit. Project Settings → Overview also tells users the base URL is "Displayed as a muted prefix in the URL bar", which isn't true.

**Options:**
- **A (recommended):** render the resolved host inside the chip (muted, truncated with `title`), move the on/off toggle into the chip's existing popover, and mark production-like environments in the picker.
- **B:** keep the label-only chip; show the host in the environment trigger instead (`Staging · api.staging…`).
Either way, correct the Overview help text.

**Size:** M (URLBar chip, TopBar trigger, tests; reverses a recorded design decision).

**Decision needed:** A or B — whether the destination host is always visible in the request composer.

---

## ⚑ Replace browser-reserved shortcuts on the web build (UX-global-browser-reserved-shortcuts)

**Found:** 2026-10-05 by `/ux-audit` ([report](audits/2026-10-05-ux-audit/findings.md#ux-global-browser-reserved-shortcuts--advertised-shortcuts-the-browser-keeps-for-itself))

**Problem:** The Keyboard Shortcuts dialog lists Close tab `Ctrl+W`, Toggle theme `Ctrl+Shift+T` and New project `Ctrl+Shift+N`. Chromium and Firefox never deliver these chords to a web page, so in the web build they close the browser tab, reopen a closed tab or open an incognito window (`WorkspacePage.tsx:627-640` claims `preventDefault` blocks the browser close; it doesn't). They work in the Electron app.

**Options:**
- **A (recommended):** keep the chords for Electron, add web-safe alternates (e.g. `Alt+W`, `Alt+Shift+T`, `Alt+Shift+N`), and have `ShortcutsDialog` show the binding for the platform it runs on; group the dialog's 18 rows while there.
- **B:** keep the bindings, mark the three rows "Desktop app only" on the web build.

**Size:** M.

**Decision needed:** A or B, and which alternate chords if A.

---

## ⚑ Make the concurrency pillar findable (UX-scenario-pillar-buried)

**Found:** 2026-10-05 by `/ux-audit` ([report](audits/2026-10-05-ux-audit/findings.md#ux-scenario-pillar-buried--the-concurrency-pillar-is-buried-and-mislabelled))

**Problem:** Scenario Suites — one of the two reasons Postboy exists (PRODUCT.md) — appear as a "Workflows" list below the whole endpoint tree, so with a large project they're off-screen; rows read `1× · 0 steps`; the UI says "Workflow" while PRODUCT.md and the handbook say "Scenario Suite"; the workspace empty state's three cards never mention concurrency (its Examples card calls examples "replayable scenarios").

**Options:**
- **A (recommended):** one term everywhere (UI and PRODUCT.md agree), `1 thread · 0 steps` copy, Resources/Workflows pinned as collapsible sections above the scrolling tree, and a Scenario Suite card on the empty state.
- **B:** keep the layout; rename and fix the row copy only.

**Size:** L (sidebar IA + vocabulary across UI and docs).

**Decision needed:** which term ("Scenario Suite" or "Workflow"), and whether the sidebar sections move.

---

## ⚑ Use or drop the server's active environment (UX-variables-server-active-env-ignored)

**Found:** 2026-10-05 by `/ux-audit` ([report](audits/2026-10-05-ux-audit/findings.md#ux-variables-server-active-env-ignored--the-servers-active-environment-is-written-but-never-read))

**Problem:** Picking an environment writes the project-wide `environments.is_active` flag "so a teammate … sees the same active environment" (`TopBar.tsx:183-191`), but the frontend never reads it back: a new browser, a cleared one or a teammate starts on "No Environment". Picking "No Environment" doesn't clear the flag either.

**Options:**
- **A (recommended):** when this browser has no stored pick for the project, adopt the server's active environment; "No Environment" clears the flag; keep a per-project "chose none" marker so it isn't re-adopted.
- **B:** treat the flag as dead — drop the teammate promise from the comment and docs.

**Size:** M.

**Decision needed:** A (shared default environment) or B (per-browser only).

---

## ⚑ The response panel still shows a JSON-style tree (UX-response-default-json-tree)

**Found:** 2026-10-06 by `/ux-audit` ([report](audits/2026-10-06-ux-audit/README.md#decisions-for-you))

**Problem:** Rule 14 covers bodies you author. The response panel's default **Pretty** view is a contract-aware tree that still reads like JSON (`status:` / `"ok"` with quotes), with **Raw** as the opt-in text. History and Examples open the same response in a **Readable** view (labelled rows, `Yes`/`No`) with a Readable | JSON toggle, so the same data reads two ways.

**Options:**
- **A:** the response panel opens in Readable (as History does) with **Tree** (today's Pretty) and **JSON** as the alternatives; the tree keeps drift highlighting and "use as variable".
- **B (recommended):** keep the tree as the default and drop the JSON quotes/braces from it, so it reads as labelled rows; Raw stays opt-in.

**Size:** M (A) / S (B).

**Decision needed:** A, B, or leave as is.

---

## ⚑ Paginate the Admin lists? (UX-admin-lists-unpaginated)

**Found:** 2026-10-07 by `/ux-audit` ([report](audits/2026-10-07-ux-audit/README.md#open-findings))

**Problem:** Admin → Users and Admin → Projects return every row from the API and filter in the browser. With 1,313 users and 1,075 projects (this dev DB, from earlier test runs) each page is one enormous table, and the Add user form sits under all of it.

**Options:**
- **A:** server-side pagination and search on both admin indexes, with page controls in the UI.
- **B (recommended unless installs grow):** leave it: the console is for a handful of site admins on small installs; fix the Add user placement (queued as `UX-admin-create-user-below-list`) only.

**Size:** L (API contract change on two endpoints, so additive fields only, plus UI).

**Decision needed:** A or B.

---

## ⚑ One session per account: signing in anywhere signs out every other browser (UX-auth-one-session-per-account)

**Found:** 2026-10-08 by `/ux-audit` ([report](audits/2026-10-08-ux-audit-run2/README.md#ux-auth-one-session-per-account--signing-in-anywhere-signs-out-every-other-browser--))

**Problem:** Every web and desktop login sends `device_name: 'Web Browser'`, and `AuthService::login` deletes the account's tokens with that name before it issues a new one. So signing in on a second browser, or in the desktop app, ends the first one's session, which then shows "Your session expired". Copying Profile → Access Token to sign in elsewhere signs out the browser it came from. Until 2026-10-08 the handbook said other browsers stay signed in.

**Options:**
- **A (recommended):** a per-client device name (e.g. `Web Browser · <random id>` kept in local storage), so sessions coexist and a login replaces only its own client's earlier token.
- **B:** keep one session per account (the current Sanctum device-isolation design) and say so on the Login screen.

**Size:** M (A: auth/session semantics, login test) / S (B).

**Decision needed:** A or B.

---

## ⚑ A saved `{}` Example or Workflow step body comes back as `[]` (UX-saved-empty-object-becomes-list)

**Found:** 2026-10-08 by `/ux-audit` ([report](audits/2026-10-08-ux-audit-run2/README.md#ux-saved-empty-object-becomes-list--a-saved--example-or-step-body-comes-back-as---))

**Problem:** `EndpointExample.request_body` / `response_body` and `ScenarioStep.body` use Laravel's `array` cast. PHP decodes a JSON `{}` to `[]`, so a saved `{}` comes back as `[]` and a Workflow run then sends `[]`. The frontend keeps `{}` intact until it is saved (`314056f`).

**Options:**
- **A (recommended):** keep JSON objects as objects in those three columns (a cast that decodes without `JSON_OBJECT_AS_ARRAY`, or store the body text as sent). The Resource output for this one case changes from `[]` to `{}`, a type change on a public field (Rule 10).
- **B:** leave it; `{}` bodies are rare.

**Size:** L (backend cast + public Resource output).

**Decision needed:** A or B.

---

## UX Audit Queue

Open UX findings from `/ux-audit` runs. S-size rows count as promoted when the user runs `/ux-audit fix`. Everything else waits for explicit promotion like any backlog item.

| ID | Sev | Size | Persona | Summary | Report |
|---|---|---|---|---|---|
| UX-settings-base-url-copy | P2 | S | Beginner | Overview help and handbook `endpoints.md:43` describe a URL-bar prefix that doesn't exist; rewrite after the ⚑ Base URL decision | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-settings-base-url-copy--overview-help-text-describes-a-url-bar-prefix-that-doesnt-exist) |
| UX-workflow-shortcut-pending-trigger | P2 | M | Power | Ctrl/Cmd+Shift+R with no active workflow stays pending and auto-runs the next workflow you open | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-workflow-shortcut-pending-trigger--an-unhandled-ctrlcmdshiftr-fires-a-workflow-later-unasked) |
| UX-curl-run-only-replaces-tab | P2 | S | Both | Import cURL → Run Only rewrites the open endpoint tab (and its unsaved edits) instead of a scratch request; A: always Scratchpad (recommended), B: "Run in this tab" + confirm when dirty | [2026-10-08](audits/2026-10-08-ux-audit-run2/README.md#ux-curl-run-only-replaces-tab--run-only-overwrites-the-open-endpoint-tab-without-a-word) |
| UX-tabs-unsaved-vs-4xx-dot | P2 | S | Both | Unsaved (amber) and 4xx (yellow) tab dots look the same; needs a shape-vs-style choice | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-tabs-unsaved-vs-4xx-dot--unsaved-and-4xx-tab-dots-are-the-same-colour) |
| UX-accent-tint-contrast | P2 | S | Both | `bg-primary/10 text-primary` (active view tab) is 4.35:1 in Wanderer; needs a DESIGN.md recipe change | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-accent-tint-contrast--accent-text-on-the-accent-tint-is-4351-in-wanderer) |
| UX-sidebar-delete-confirm-escape | P3 | M | Power | Inline project/workflow delete confirms ignore Escape and say Yes/No; move to the shared AlertDialog | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-sidebar-delete-confirm-escape--inline-delete-confirmations-ignore-escape-and-say-yesno) |
| UX-response-duplicate-extract-cta | P3 | S | Beginner | "Extract as Resource" button and "Save as Resource" banner are the same action under two names | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-response-duplicate-extract-cta--one-action-three-names-two-buttons) |
| UX-response-extract-nonjson | P3 | S | Beginner | "Extract as Resource" and the "Save as Resource" banner are offered for an HTML 2xx response; gate on a JSON body, together with the duplicate-CTA call | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-response-extract-nonjson--save-as-resource-is-offered-for-an-html-response) |
| UX-workspace-empty-state-cards | P3 | S | Beginner | Generic three-card empty state with off-palette icons; follows the ⚑ Scenario Suite decision | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-workspace-empty-state-cards--the-project-empty-state-is-generic-and-off-palette) |
| UX-request-default-subtab | P3 | S | Power | Request sub-tab opens on Headers even for a POST with a body | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-request-default-subtab--the-request-sub-tab-opens-on-headers-even-for-a-post-with-a-body) |
| UX-sidebar-lattice-texture | P3 | S | Both | Decorative lattice texture behind the response JSON | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-sidebar-lattice-texture--decorative-lattice-texture-behind-sidebar-and-json) |
| UX-perf-no-route-splitting | P3 | M | Both | One 1.37 MB entry chunk; lazy-loading Admin/Profile was measured at 2% and reverted — a real fix is a measured bundle pass (vendor chunks, lazy heavy dialogs), or leave it | [2026-10-05](audits/2026-10-05-ux-audit/findings.md#ux-perf-no-route-splitting--the-entry-bundle-is-one-137-mb-chunk-and-route-splitting-barely-dents-it) |
| UX-form-nested-values | P3 | M | Both | A List or Object Form row (an imported nested field) is edited by typing its value as text in one box; needs a small nested editor or add/remove-item rows | [2026-10-06](audits/2026-10-06-ux-audit/README.md#new-open-findings) |
| UX-workflow-draft-unguarded | P2 | M | Power, QA | A Workflow draft has no unsaved dot and a reload loses it with no prompt (endpoint tabs have both) | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-dispatch-no-cancel-timeout | P2 | M | Power, QA | A hung request can't be cancelled and never times out; Send/Run have no Stop | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-step-concurrency-hidden | P2 | M | QA, Beginner | A step's thread count is invisible while collapsed and the override is behind a 10px link | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-a11y-tab-roles-on-toggles | P2 | M | Both | 33 `role="tab"` toggles with no tab keyboard pattern; use `aria-pressed` groups or a shared tab primitive | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-drift-detail-two-clicks | P3 | S | Beginner | "Drift detected: N fields" is text; make it a button that opens the Validation tab (renaming the tab waits on the ⚑ vocabulary decision) | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-toast-success-contrast | P3 | S | Both | sonner success toast is 4.26:1 in Wanderer; override the library colour via `toastOptions.classNames` | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-admin-create-user-below-list | P3 | S | Admin | Add user form sits under the whole users table; button + dialog (A) or move above (B) | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-a11y-weak-input-focus | P3 | S | Both | About 26 inputs replace the focus ring with a border colour change; restore the shared ring (check both themes) | [2026-10-07](audits/2026-10-07-ux-audit/README.md#open-findings) |
| UX-step-dry-run-json-preview | P3 | S | Beginner, QA | A Workflow step's Send result line shows the raw JSON text; follows the ⚑ response-view decision | [2026-10-08](audits/2026-10-08-ux-audit-run2/README.md#ux-step-dry-run-json-preview--a-steps-send-result-shows-the-response-as-a-line-of-json) |
| UX-login-token-enter | P3 | S | Power | Enter in the Login Token field adds a newline instead of signing in; make it a one-line input | [2026-10-08](audits/2026-10-08-ux-audit-run2/README.md#ux-login-token-enter--enter-in-the-token-field-adds-a-newline-instead-of-signing-in) |
