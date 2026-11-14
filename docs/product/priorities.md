# Priorities

The product owner's ranking of open work. `batch-run` and `project-planning` take work in this order when the user asks for "high priority first". Ranking an item does not promote it: backlog items still wait for the owner (CLAUDE.md §1, `docs/backlog.md`). Full item text lives in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-10-26, after the owner settled AUTH-PROFILES (ADR 039) and every open call on the *Waiting on the owner* list, and handed the queue to an overnight `/batch-run`: *"make sure you have everything listed in correct priority order in the backlog as I'll let the overnight run go through it one by one"*. Shipped rows were dropped (they live in `features.md` and the backlog). IDs are the backlog's own. **Status:** `promoted` = decided (⚑) or promoted by the user (2026-10-17 "our entire backlog", 2026-10-22 "sure do 1-2", 2026-10-26 § ⚑ DECIDED 2026-10-26 in `docs/backlog.md`); `proposed` = waits for the owner.

**Added 2026-11-12 (rows F1–F46, section *Fable audit queue* below the main table):** the Fable full-product UX audit, 54 findings as backlog entries, all `proposed`. Ranked within their own section; the owner decides which to promote.

**Added 2026-11-09 (rows U1–U5):** real-user feedback the owner brought, ranked above everything else. Designs settled the same day (`docs/backlog.md`, *Real-user feedback 2026-11-09*); they were built and shipped 2026-11-09/10 (the table rows below show each one's status).

**For the batch run:** take rows top to bottom, starting with U1–U5. Rows 3–8 are one feature in dependency order; each is its own batch. Rows that share a module say so in *Why*.

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| U1 | UX-response-fills-space | P1 | S | SHIPPED 2026-11-09 | A big response (a 500-item list) is read through a 288px window with empty space under it, however tall the area is. A bug with a small fix, and full screen (U5) needs it. |
| U2 | UX-history-load-into-run-noop | P1 | S–M | SHIPPED 2026-11-09 | **Load into Run** looks like it does nothing (probably because only the masked token differed). Builds the "what changed" list that U4 reuses. |
| U3 | UX-response-tree-readability | P1 | M | SHIPPED 2026-11-09 | Nesting is hard to read (the indent adds up level over level) and "4 items" labels confuse. Same screen as U1; replaces row 22. |
| U4 | UX-history-open-in-tab | P1 | L | SHIPPED 2026-11-10 (U4a, U4b and U4c) | Postman's habit: read an old request and response beside the current tab and replay it, exactly or with today's settings, with every change listed. Reuses U2's list. |
| U5 | UX-response-fullscreen | P1 | L | SHIPPED 2026-11-10 (U5a editors extracted, U5b endpoint, Example and History tabs, U5c Scratchpad) | Trying inputs against a big response without toggling in and out of a large view. After U1, best after U3. |
| 1 | HIST-MASK B | P0 | S–M | SHIPPED 2026-10-26 | History rows, Examples and Workflow runs saved before 2026-10-22/24 still show tokens and passwords to every member, and the Postman export carries example bodies out. A one-off migration, approved by the owner. |
| 2 | UX-send-redacted-placeholder | P2 | S | SHIPPED 2026-10-26 | Ranked with row 1 because the backfill puts more `[redacted]` values into old rows people load and send. |
| 3 | AUTH-AREAS-1 (AUTH-PROFILES, ADR 039) backend and migration | P1 | L | SHIPPED 2026-10-27 | The owner's daily pain on two real systems (tenant/landlord, seller/buyer/admin), the top pain theme in `users.md`. Everything else in the feature builds on these tables. Run the dry-run command before `migrate`. |
| 4 | AUTH-AREAS-2 Project Settings → Auth | P1 | M–L | SHIPPED 2026-10-27 | Areas and logins have to be set up before anyone can switch. |
| 5 | AUTH-AREAS-3 sending through the active login | P1 | M | SHIPPED 2026-10-28 | `inherit` resolves through area and login; per-login tokens in the person's override. |
| 6 | AUTH-AREAS-4 top-bar switcher | P1 | M | SHIPPED 2026-10-28 | The one-action switch the owner asked for (*"immediately and freely switch"*). Also gives members without edit rights **Log in again** (replaces UX-token-refresh-readonly). |
| 7 | AUTH-AREAS-5 History login and Workflow **Run as** | P1 | M | SHIPPED 2026-10-28 | One run plays seller, buyer and admin: the QA follow-up the owner chose to build now. |
| 8 | UX-history-no-sender (A) | P2 | M | SHIPPED 2026-10-29 | Same History screens as row 7: who sent each request, beside which login, with a Mine / Everyone filter. |
| 9 | UX-sync-sample-values | P1 | M | SHIPPED 2026-10-29 | Synced bodies open as `""` / `0`; plausible samples make a synced endpoint usable at first send. |
| 10 | UX-sync-endpoint-descriptions, UX-sync-missing-response-contracts | P1 | M | SHIPPED 2026-10-29 (Postboy side; sender PHPDoc and Resource annotations remain the backend team's) | 3 of 120 synced endpoints have a description and 46 have no Resource: the contract-first promise is thin on the owner's main project. |
| 11 | UX-sync-postman-enrich-import | P1 | XL | SHIPPED 2026-10-29 (path-param values, Extractions rules, request auth, environment files and a second step for unmatched requests not done) | Brings Postman's examples and values onto synced endpoints; closes the main Postman-to-sync gap. Under the M items only for size. |
| 12 | UX-row-actions-hover-only (A) | P2 | S | SHIPPED 2026-11-01 | Testers couldn't find Rename or Delete; endpoints had no Rename (owner preference 17, kept clean per preference 5). Shipped: **…** always visible on the open row, **Rename** in the **…** and right-click menus, double-click to rename; synced endpoints stay locked. |
| 13 | UX-env-unselected-first-run, UX-extract-template-path, UX-auth-strip-shows-saved, UX-phantom-unsaved | P2 | S | SHIPPED (2026-11-02) | First-hour traps from the task test (owner preference 18): a new member's first Send fails on No Environment, the token template stores nothing, the summary contradicts the Auth tab (after row 5, which changes that strip), a clean body reads Unsaved. |
| 14 | UX-project-variable-copies (A, with the owner's additions) | P2 | M | SHIPPED 2026-11-02 | Project variables become one real value, every environment lists the project defaults it doesn't set, and Compare shows default vs custom per environment (owner's words in the backlog). |
| 15 | VAR-SECRET-FLAG | P2 | M | SHIPPED 2026-11-02 | A real Secret switch instead of guessing from the name: a lock on every variable row (environment, project, global, override), read by every masking path; unswitched variables keep the name guess. |
| 16 | UX-restricted-notice-what-you-can-do | P2 | S | promoted (2026-10-26) | The view-only notice says only what members can't do (owner preference 9). |
| 17 | UX-workflow-shared-literal-token, UX-viewonly-contract-nudge | P2–P3 | S | promoted (2026-10-26) | QA without edit rights: a race without login fails 5×401 and invites a pasted shared token (the hint should point at **Run as** and the switcher), and an edit nudge they can't act on. |
| 18 | UX-sync-folder-fragmentation (A) | P2 | M | promoted (2026-10-26) | 18 of 39 synced folders hold one endpoint; one-endpoint tags go into the parent folder. |
| 19 | UX-workflow-run-view-scan, UX-workflow-expected-status-red | P2 | M | promoted | QA can't see a run's verdict at a glance; expected 409s show red. Core to the concurrency pillar. |
| 20 | UX-workflow-dryrun-chain, UX-workflow-step-required-markers | P2 | M | promoted | Building a chain needs guesswork today. |
| 21 | UX-workflow-rerun-failed-chains, UX-workflow-compare-shallow | P2 | M | promoted | Extracting workflows can't re-run a failed step. |
| 22 | UX-response-tree-wrapped-list | P2 | S | promoted (2026-10-26); superseded by U3, shipped 2026-11-09 | Laravel's `{data:[…]}` lists, the owner's normal response shape, open collapsed. (Its M sibling UX-contract-save-wrapped-list still waits, see below.) |
| 23 | UX-postman-history-global (B) | P2 | M | promoted (⚑ B) | Postman's "what did I send" habit. After row 8, so "My recent sends" can use the recorded sender. |
| 24 | UX-import-preview-names, UX-import-folder-order, UX-import-existing-project-defaults, UX-import-feedback-gaps, UX-import-descriptions, UX-openapi-import-preview-paths, UX-curl-import-form-file, UX-import-dto-field-writes | P2 | S–M | promoted | The import flow is the first thing a Postman switcher meets. |
| 25 | UX-postman-first-run-import, UX-export-findability, UX-postman-terminology-map | P2 | S | promoted | First-week Postman switchers. (UX-export-findability shipped 2026-11-12.) |
| 26 | UX-palette-focus, UX-url-enter-no-send, UX-env-switch-stale-response | P2–P3 | S | promoted (2026-10-26) | Power-user habits from the task test (palette focus, Enter to send, stale response after a switch; the **From <name>** marker shipped 2026-11-14, the called URL is proposed as `UX-env-switch-stale-response-b`). |
| 27 | UX-workflow-delay-copy-wrong, UX-workflow-custom-url-baseurl, UX-workflow-helper-prose-repeated, UX-workflow-editor-scale, UX-workflow-step-duplicate (SHIPPED 2026-11-13), UX-workflow-picker-search (SHIPPED 2026-11-14), UX-workflow-synced-generic-labels, UX-workflow-divergence-no-action (SHIPPED 2026-11-14), UX-workflow-add-to-existing, UX-workflow-no-deep-link, UX-workflow-blank-copy (SHIPPED 2026-11-14) | P2–P3 | S–M | promoted | Workflow authoring friction: copy, scale, picker, reuse, links. |
| 28 | UX-sidebar-filter-enter-collapses, UX-tabs-active-offscreen, UX-tabs-postman-gestures, UX-response-tools-gap | P2 | S–M | promoted | Power-user parity with Postman. |
| 29 | UX-workflow-a11y-focus-names, UX-workflow-flaky-banner, UX-workflow-run-render-cost, UX-workflow-history-step-count, UX-workflow-delete-history-undo, UX-workflow-sidebar-meta, UX-workflow-sidebar-reach, UX-workflow-polish-nits | P2–P3 | S–M | promoted | Accessibility, performance and polish debts in Workflows. |
| 30 | UX-token-pointer-when-configured, UX-sidebar-same-name-projects (SHIPPED 2026-11-13), UX-export-help-wall, UX-scratchpad-no-base-url-chip, UX-project-create-side-effects | P3 | S | promoted (2026-10-26) | Small fixes from the 2026-10-22 runs. UX-token-pointer-when-configured should name the area's login after ADR 039, not Login Token Automation. |
| 31 | UX-sync-docs-ownership-contradiction, UX-urlbar-no-base-url-contrast (SHIPPED 2026-11-13), UX-summary-resource-zero-fields-flash, UX-search-word-order, UX-postman-shortcut-map, UX-postman-code-snippets, UX-postman-polish-nits | P3 | S–M | promoted | Small fixes and nits. |
| 32 | UX-workflow-redacted-placeholder | P3 | S | proposed | Found by the UX-send-redacted-placeholder product review: a Workflow step filled from an Example or History row can still hold `[redacted]`, and Run sends it silently; flag it on the step before Run, like the Send note. |
| 33 | UX-request-header-masking-gap | P2 | S | shipped 2026-10-29 | Found by the HIST-MASK B code review: new History rows and Examples store `Cookie` and credential-named request headers in clear, which the backfill masked in old rows; mask them with the same rule. |
| 34 | UX-area-picker-owner-labels | P3 | S | SHIPPED 2026-10-29 | Found by the AUTH-AREAS-2 product review: the area folder picker doesn't say which area already covers an unticked endpoint, so ticking it can quietly move it out of another area. |
| 35 | UX-auth-tab-switch-inline | P3 | S | SHIPPED 2026-10-29 | Found by the AUTH-AREAS-4 product review: switch an endpoint's login from its Auth tab's *Inherits Tenant API · Seller* line. |
| 36 | UX-workflow-run-as-for-one-run | P2 | S–M | proposed | Found by the AUTH-AREAS-5 product review: a **Run this Workflow as…** choice in the Run tab for one run, applied to steps without a pick, with the saved Workflow unchanged. |
| 37 | UX-login-delete-step-count | P3 | S | proposed | Found by the AUTH-AREAS-5 product review: count the Workflow steps that run as a login in its delete dialog (needs a backend count). |
| 38 | UX-history-mine-server-side | P3 | S | proposed | Found by the UX-history-no-sender review: Mine filters only the shared 50 rows; a server-side Mine would keep your own last 50 on busy endpoints. Only if users report it. |
| 39 | UX-import-example-masking | P2 | S | proposed (done for the enrich import 2026-10-29) | Found by the review of UX-request-header-masking-gap: examples imported from a Postman file keep their request headers, bodies and responses exactly as in the file, so a literal `Authorization`, `Cookie` or password becomes readable by every member and Export writes it out again; mask them with the rules Save as Example uses. |
| 40 | UX-masked-header-echo-in-body | P3 | S | proposed | Found by the review of UX-request-header-masking-gap: the value of a newly masked request header (a `Cookie`, `X-Session-Key`) that a response echoes in its body is not searched for, so it stays in clear in History and Examples. |
| 41 | UX-sample-id-from-variable | P2 | S–M | proposed | Found by the UX-sync-sample-values review: an `*_id` sample of `1` can make a first Send of an update or delete land on someone else's record; offer a `{{variable}}` or an earlier response's value instead. |
| 42 | UX-sync-query-param-samples | P2 | S | proposed | Found by the UX-sync-sample-values review: required query params still open empty; run the same sample generator over them (backlog row UX-sync-sample-values lists it as not done). |
| 45 | UX-sync-enrich-unmatched-step | P2 | M | proposed | Found by the product review of UX-sync-postman-enrich-import: bring the requests enrich left out in as hand-made endpoints in one step, instead of re-running the import with Enrich unticked. |
| 46 | UX-sync-enrich-script-rules | P2 | S | proposed | Found by the product review of UX-sync-postman-enrich-import: carry each request's token-script Extractions rules onto the matched endpoint when it has none for that variable. |
| 43 | UX-contract-empty-state-synced | P3 | S | proposed | Found by the UX-sync-missing-response-contracts review: the Contract view of a synced endpoint with no response Resource says a passive "No Resource linked"; say the code defines no response shape yet and link to the saved examples. |
| 47 | OPENAPI-FORM-BODY-RAW | P1 | S | proposed | Found during the review of the row-actions, first-run, token template, project variables and Secret switch work: stored `form` bodies from the OpenAPI importer should open in Raw when the rows would round them (Rule 14; `openingBodyMode` only re-checks `raw` bodies). |
| 48 | ENV-NONE-SERVER-SELECTION | P3 | S | proposed | Found during the review of the row-actions, first-run, token template, project variables and Secret switch work: save "No Environment" as the account's selection on the server so it survives logout. |
| 49 | EXTRACT-ENV-VARIABLES-COMPONENT | P2 | S | proposed | Found during the review of the row-actions, first-run, token template, project variables and Secret switch work: extract `EnvVariables` out of `GlobalVariablesPanel.tsx` (1700+ lines). |
| 50 | UX-endpoint-rename-icon-f2 | P3 | S | proposed | Found during the review of the row-actions, first-run, token template, project variables and Secret switch work: a visible Rename icon and F2 to rename an endpoint. |
| 51 | UX-urlbar-ctrl-l-steals-focus | P3 | S | proposed | Found by the U2 re-review: URLBar's Ctrl+L focus effect also runs when the URL bar mounts (once the counter is above 0), so it takes focus from whatever just mounted (e.g. the Load-into-Run note). Skip it on mount. |
| 52 | UX-history-tab-compare-recorded | P2 | S–M | proposed | Found by the end-of-run product review of the History tab: after a Send the recorded response is replaced; a Now / Recorded switch lets the user compare yesterday's answer with today's (users.md pain theme 6). |
| 53 | UX-readable-json-matches-tree | P3 | S–M | proposed (only if the owner says yes) | Owner question: History rows and Examples read JSON through `JsonBlock`/ReadableJson; should they get the same raw-JSON look as the new response tree? |
| 54 | UX-scratchpad-no-project-404s | P3 | S | proposed | Found in the live walk (it predates the full-screen work): the Scratchpad with no project selected requests `/api/projects//environments`, `/variables` and `/variable-overrides` and logs 404s; treat an empty project id like `null` in those hooks. |
| 55 | UX-response-tree-roving-focus | P3 | M | proposed | Found by the accessibility review of the response tree follow-ups: every row is its own tab stop and labelled group, noisy on a 3,000-row response; make the tree one tab stop moved with the arrow keys. |
| 56 | UX-history-tab-raw-body-inline-diff | P3 | M | proposed | Found by the product review of the in-place change marks: a changed Raw body in a History tab (and after Load into Run) only gets a dot and a revert; show a read-only inline text diff behind a toolbar toggle. |
| 57 | UX-history-tab-login-mismatch | P2 | S | proposed | Found by the product review of the History tab's Auth tab: the tab sends the current login, but the row may have been recorded with another one; an amber dot *Recorded with Seller* and a one-click switch (users.md pain theme 6). |
| 58 | UX-export-literal-bearer-token | P1 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: A literal Bearer token typed into an endpoint's auth is written in clear text into the Postman export even with both Settings checkboxes off (found by the live walk with `LITERALTOKEN777`). Mask it like other credentials; relates to HIST-MASK. |
| 59 | UX-workflow-rule-empty-value-dropped | P2 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: An unfilled expected value in a Workflow rule is dropped on Save; the greyed example looks filled and the step then reads "no rules set". |
| 60 | UX-run-colour-vocabulary | P3 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: One colour meaning for run results (green held, red failed, amber check this); step bars without rules use yellow for 4xx while their dots are red. |
| 61 | UX-move-empty-new-folder | P3 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: A New folder button inside the empty Move to… dialog, so it is never a dead end. |
| 62 | UX-palette-import-export-commands | P3 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: Search everywhere finds nothing for "import" or "export"; add both commands. |
| 63 | UX-export-menu-names-project | P3 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: The Import / Export menu entry names the project it exports, since the selected project may not be the visible tab. |
| 64 | UX-import-preview-maximize-and-counts | P3 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: Import preview: Maximize does not make the tree taller; a folder keeps its full count while a search shows one row. |
| 65 | UX-enter-sends-with-empty-variable-hint | P3 | S | proposed | Found by the 2026-11-12 end-of-run live walk and product review: With no variables defined the `{{` popup is only a hint and Enter then sends; Enter should close the hint first. |
| 66 | UX-sidebar-same-name-owner-hint | P3 | S | proposed | Found by the Opus review of `UX-sidebar-same-name-projects` (2026-11-13): same-named projects show a description or creation time; the owner's name reads better but needs a new API field (additive). |

## Fable audit queue (proposed 2026-11-12, rows F1 to F46)

**Source.** A full-product walk by the Fable 5.2 audit agent, 2026-11-11/12: [report](../audits/2026-11-12-fable-ux-audit/report.md), 54 findings, each now a `UX-…` entry in `docs/backlog.md` (section *Proposed 2026-11-12 (not promoted)*). **Nothing here is promoted; the owner promotes.** Ranked by value: P1 daily pain and wordiness first. The F numbers are stable labels (so they do not collide with the older row numbers above); the order is the wave tables below, read top to bottom, wave 1 first.

**Digest (the audit in 12 lines).**
- **Verdict:** the core loop (open an endpoint, Send, read the response, full screen, History tab) works and looks clean. The owner's biggest complaint, too many words, is fixed only on the newest screens: Workflow editor 1,354 words, Settings Auth 379, Settings Overview 277, Settings Integrations 231. The product is about two thirds of the way to "clean, minimal text, never confusing, nothing lost from Postman".
- **Biggest confusions:** several projects open at once with tabs from different projects side by side; a request editor squeezed to 3 rows while "No response yet" takes 60% of the screen; some controls that do nothing or mislead.
- **Top 10 to promote first:**
  1. Enter in the address field sends (a Postman reflex; F3).
  2. A History tab stops showing a red "production" while development is selected (F1).
  3. An Example opened in its own tab shows its saved response (F2).
  4. No dead cards on the empty screen for view-only members (F4).
  5. Sidebar endpoint and folder names use the full row (F5).
  6. The request editor gets the room; the response is a thin row until the first Send (F6).
  7. One row of controls above the response instead of five (F7).
  8. A "+" after the last tab starts a new request (F11).
  9. Project Settings, Auth stops being a wall of text (F9).
  10. The Workflow editor: closed steps, small tabs, no repeated prose (F10).
- **Then:** tabs and the last project come back after a reload (F12), a History row fills its area (F8). **Need the owner first:** one project at a time (F13), pasted-token warning (F14), top-bar labels (F37), denser lines (F20).

**Build order and conflicts.** Findings that touch the same files cannot be built in parallel; findings in different groups can.
- **Run view shell** (`RequestPanel.tsx`, `ResponseViewer.tsx`, `EndpointSummaryCard.tsx`, `URLBar.tsx`): F1, F2, F6, F7, F26, F27, F29, F42, in that order, one at a time. Within it the address bar (`URLBar.tsx`) goes F3, F27, F29.
- **Response body** (`ResponseBodyView.tsx`): F19, F20, F21 after F7; also overlaps the existing `UX-response-tools-gap`.
- **Sidebar and tabs** (`ProjectPanel`, `EndpointRow`, `FolderRow`, `TabBar.tsx`, `lib/store.ts`): F5, F22, F24, F11, F23, F12, then F13 last. F36 rides along in `TabBar.tsx`.
- **Quick-request tab** (`ScratchpadPanel.tsx`): F16, then F25 (after F11).
- **Settings tabs** (separate files): F9, F30, F31, F43 can run in parallel with each other and with every other group.
- **Workflows** (`features/scenarios/`): F10, then F15's Run list part and F46's template part. F22 touches only the sidebar list.
- **Variables panel** (`GlobalVariablesPanel.tsx`): F33, F34 after the existing `EXTRACT-ENV-VARIABLES-COMPONENT` (row 49 above).
- **Search** (`CommandPalette.tsx`): F35 and F18 after F11 (they add its commands and keys).
- **Free-agent-ready** (copy or layout change in one or two files, clear before and after, so `plan-for-free-agent` can plan them): marked so in each backlog entry: F3, F4, F5, F16, F22, F24, F30 to F32, F39 to F41, F43 to F45 and most of F15 and F46.

**Wave 1: quick wins that remove confusion**

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| F3 | UX-url-enter-no-send (extended: raise from P3) | P1 | S | proposed | The strongest Postman reflex (owner preference 18: every bit of friction sends switchers back). Free-agent-ready. Start of the address-bar order. |
| F1 | UX-history-tab-environment-label | P1 | S | proposed | A History tab prints a red "production" while development is selected; it reads as a production warning on a harmless send (owner preference 11). Starts the Run view shell order. |
| F2 | UX-example-tab-shows-response | P1 | S–M | proposed | An Example opened in its tab shows "No response yet" though it was saved from a 200; History tabs already show theirs. Reproduce first (a bug). Run view shell, after F1. |
| F4 | UX-empty-screen-dead-cards | P1 | S | proposed | A view-only member's "New Endpoint" card does nothing and the "Import" card is a paragraph (owner preference 9). Settles the import part of `UX-postman-first-run-import`. Free-agent-ready. |
| F5 | UX-sidebar-full-names | P1 | S | proposed | Names like "POST Store a newly cre…" and two identical "PATCH Invoices change…" rows in a 120-endpoint project. Free-agent-ready. Starts the sidebar order. |
| F16 | UX-send-empty-address | P2 | S | proposed | An empty address shows a server-style error and writes a "GET ERR" history row on every press. Free-agent-ready. |
| F17 | UX-new-post-opens-unsaved | P2 | S | proposed | A new POST endpoint opens as "Unsaved" and nags on close (first-hour trap, owner preference 18). Reproduce first. |

**Wave 2: space (the request editor and the response)**

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| F6 | UX-run-view-editor-space | P1 | M | proposed (owner question 2) | Everyone who fills a body scrolls a 95px box on every request. Run view shell, after F2. |
| F7 | UX-response-header-one-row (A-02 and A-26 merged) | P1 | M | proposed | Five rows (about 190px) before the first JSON line; real users read 500-item lists. Same files as `UX-response-tools-gap`; after F6. |
| F8 | UX-history-row-fills-space | P1 | M | proposed (owner question 6) | An opened History row shows the response in a 120px box with 350px empty under it (owner preference 22). Shares question 6 with `UX-readable-json-matches-tree`. |
| F19 | UX-response-search-and-raw (A-27, A-28) | P2 | M | proposed | Search hides everything but the matching line and has no count; Raw is one line with no search. Part of `UX-response-tools-gap`. After F7. |
| F20 | UX-response-denser-lines | P2 | S | proposed (owner question 5) | 24px lines show 25 rows where Postman shows about 35. After F7. |
| F21 | UX-response-hover-icons | P3 | S | proposed | Three look-alike 10px icons on a response line. After F19 (same file). |

**Wave 3: the wordiness cleanup, by screen** (owner preference 23: icon, one to three words, tooltip)

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| F9 | UX-settings-auth-words | P1 | M | proposed | **Settings.** Auth: 379 words, two paragraphs and an always-open login form per login; the owner's daily area. Separate files, parallel with other groups. |
| F30 | UX-settings-overview-words (extends `UX-export-help-wall`, `UX-export-findability`) | P2 | S | proposed | **Settings.** Overview: 277 words and a bulk-edit tool on the first page a newcomer opens. Free-agent-ready. |
| F31 | UX-settings-integrations-words | P2 | S | proposed | **Settings.** Integrations: a 95-word opening paragraph and one note that may be stale. Free-agent-ready. |
| F43 | UX-settings-members-legend | P3 | S | proposed | **Settings.** Members: a five-line role legend above a one-row list. Free-agent-ready. |
| F10 | UX-workflow-editor-compact (absorbs `UX-workflow-editor-scale`, `UX-workflow-helper-prose-repeated`, `UX-workflow-delay-copy-wrong`) | P1 | L | proposed | **Workflow editor.** 7 steps are 5,714px and 1,354 words, all open, with a wrong label on Delay: the wordiest screen in the app. Build in three slices (closed steps and tabs, copy, Save and Create flow). |
| F33 | UX-variables-panel-words | P2 | S | proposed | **Variables.** Three paragraphs and a Shortcuts line. After `EXTRACT-ENV-VARIABLES-COMPONENT`. |
| F34 | UX-environment-row-controls | P2 | S | proposed | **Variables.** Three icons with no tooltip and a name that is secretly a text field. After the split and F33. |
| F32 | UX-compare-dialog-layout | P3 | S | proposed | **Variables.** The reveal button touches the close button; values cut. Different file from F33. Free-agent-ready. |
| F39 | UX-empty-states-pattern | P2 | S | proposed | **Empty states.** Home cards, sidebar Workflow templates, "No response yet", Examples and Extractions explain in sentences. After F4 (same page). Free-agent-ready. |
| F40 | UX-contract-empty-state-words (with `UX-contract-empty-state-synced`) | P2 | S | proposed | **Empty states.** A new endpoint's Contract tab opens with a 60-word lesson. Free-agent-ready. |
| F41 | UX-network-error-short | P2 | S | proposed | **Empty states and errors.** "Could not connect" is a 40-word paragraph. Free-agent-ready. |
| F27 | UX-synced-run-view-words | P2 | S–M | proposed | **Run view.** A sentence banner and three pieces of jargon on every synced endpoint. Run view shell; changes `docs/rules/postman-ui.md` (reviewer required). |
| F29 | UX-base-url-popover-field | P2 | M | proposed | **Run view.** "No base URL" opens a paragraph and a link to another screen, not a field. After F27 (same `URLBar.tsx`). |
| F28 | UX-new-endpoint-fewer-fields | P2 | S | proposed | **New Endpoint dialog.** Asks eight things before anything can be sent (owner preference 18). Free-agent-ready; separate file. |
| F45 | UX-login-screen-polish | P3 | S | **SHIPPED 2026-11-13** | **Sign-in.** A sentence nobody needs; "Create one" offered though sign-up is by invitation. Free-agent-ready. |

**Wave 4: Postman reflexes and wayfinding**

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| F11 | UX-new-request-tab-plus | P1 | S–M | proposed | There is no "+" to start a request tab (owner preference 18). F18, F25 and F35 wait for it. Sidebar and tabs order. |
| F12 | UX-restore-tabs-after-reload (split from `UX-tabs-postman-gestures`) | P1 | M | proposed | Tabs and the last project are lost on reload, under the text "pick up where you left off". Before F13. |
| F22 | UX-workflow-sidebar-meta (extended: raise from P3) | P2 | S | proposed | Workflow names are cut to five letters ("POS c…"). Free-agent-ready; `ScenarioSuitePanel.tsx`. |
| F24 | UX-sidebar-filter-visible | P2 | S | proposed | The filter hides behind a magnifier; Postman users look for a search box. Free-agent-ready. |
| F23 | UX-one-settings-tab-per-project | P2 | S | proposed | Project Settings opens twice, both tabs titled "Project Settings". Sidebar and tabs order. |
| F26 | UX-401-add-auth-button | P2 | S | proposed | A 401 with no auth sent gives no next step. Run view shell, after F7. |
| F25 | UX-quick-request-tab-gaps (extends `UX-scratchpad-no-base-url-chip`, `UX-scratchpad-no-project-404s`) | P2 | M | proposed (name: owner question 4) | The quick-request tab has no Auth, hides Save and shows a wrong chip. After F11 and F16. |
| F35 | UX-search-everywhere-commands (extends `UX-search-word-order`, `UX-palette-focus`) | P2 | M | proposed | "import", "export", "settings" find no command; other projects rank first. After F11. |
| F18 | UX-postman-shortcut-map (extended: new keys) | P2 | S | proposed | The shortcut list has no keys for the most common actions; Alt keys must be checked against owner preference 6 (browser-reserved keys). After F11. |

**Wave 5: the owner decides first**

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| F13 | UX-one-project-sidebar (A-03 and A-04 merged) | P1 | L | proposed (owner question 1) | The top confusion: several projects open, tabs mixed, the environment picker follows the project and not the tab. Last in the sidebar order. |
| F14 | UX-pasted-token-warning (with `UX-workflow-shared-literal-token`) | P1 | M | proposed (owner question 7) | A token pasted into the Auth tab is saved in clear for the whole team (owner preferences 8 and 10). |
| F37 | UX-top-bar-labels | P2 | M | proposed (owner question 3) | Five unlabeled icons and a green dot. |
| F38 | UX-body-mode-labels | P3 | S | proposed (owner question 8) | "Form" reads as form-data to Postman users; check file upload first. |

**Polish (P3)**

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| F15 | UX-workflow-run-view-scan (extended: A-20); UX-postman-polish-nits (extended: A-31); UX-project-create-side-effects (extended: A-47) | P3 | S | proposed | Three existing rows the audit sharpens: the Run list repeats "1 thread" and "delay 0ms"; two dots on a tab; an environment notice on project create. Each its own slice, free-agent-ready. |
| F36 | UX-viewonly-no-unsaved-nag | P3 | S | proposed | Unsaved dots and a leave warning for changes a view-only member can never save. `TabBar.tsx`. |
| F42 | UX-summary-card-light-links | P3 | S | proposed | Light theme: names on the summary card look like errors. Run view shell (`EndpointSummaryCard.tsx`). Free-agent-ready. |
| F44 | UX-login-menu-heading | P3 | S | proposed | "Status in development / EVERYTHING ELSE" heading for a single area. Free-agent-ready. |
| F46 | UX-workflow-template-duplicate-tabs; UX-project-row-menu; UX-endpoint-menu-edit-rename; UX-skip-to-request; UX-422-mark-body-rows | P3 | S–M | proposed | Small fixes, each its own slice: duplicate "Untitled Workflow" tabs; no right-click menu on a project; "Edit" and "Rename" both in the endpoint menu; no skip link; a 422's field names not marked on the body rows (M, a differentiator from Postman). |

## Waiting on the owner

- **Eight questions from the Fable audit (2026-11-12)**, each with the audit's recommendation (mine agrees unless noted). Answering them unlocks rows F13, F6, F37, F25, F20, F8, F14 and F38:
  1. **One project at a time in the sidebar** (F13, `UX-one-project-sidebar`)? Today several can be open and tabs from different projects mix. Recommend yes: a project switcher at the top and the tree shows only that project; clicking a tab from another project switches you to it. It is large (L), so it is built last in the sidebar order.
  2. **Should the response area start as one thin row before the first Send** (F6, `UX-run-view-editor-space`)? Recommend yes, then 50/50 after a Send; Postman does the same. This settles the owner's complaint that the editor is a 95px box.
  3. **Top bar: labels and an avatar menu, or keep the row of icons** (F37, `UX-top-bar-labels`)? A taste call. Recommend labelling Variables and Import and moving refresh, theme, shortcuts, Profile and Log out under the avatar.
  4. **Rename "Scratchpad" to "New request"** (F25, `UX-quick-request-tab-gaps`)? You told us you did not know what it was. Recommend yes, opened by the new "+".
  5. **Denser response lines, about 19px instead of 24px** (F20, `UX-response-denser-lines`)? Recommend yes: it matches Postman and shows about 30% more lines.
  6. **Should History rows and Examples read JSON with the same tree as the Run view** (F8, with `UX-readable-json-matches-tree`)? Already an open question from the owner. Recommend yes: one way to read JSON everywhere.
  7. **How firm should the app be about a pasted token** (F14, `UX-pasted-token-warning`)? Warn only, or mask and offer "Move to my variable". Recommend mask plus the one-click move, never block.
  8. **Is "Form" the right name for the rows editor** (F38, `UX-body-mode-labels`)? Postman users read "Form" as form-data. Recommend keeping the rows-first rule but labelling the modes Fields, Urlencoded and Raw; add file upload fields later only if your projects need them (the audit could not find one and says to check the code first).
- **UX-contract-save-wrapped-list** (M): Save as Resource on a `{data:[…]}` response shows "0 fields" and makes duplicate Resources. Not covered by "small audit fixes"; promote it to add it after row 22.
- **ENUM-INPUT strictness**: shipped as warn-not-block on 2026-10-21; confirm, or ask for pick-only.
- **UX-endpoint-move-no-visible B**: tree multi-select with a bulk **Move to…** (M).
- **Old login endpoints cleanup** (after ADR 039 ships): remove the `environments/{environment}/auth-config` endpoints that now map to the *Default* login.
- **Owner actions, not code**: the teammate session of UX-AUDIT-TASKS; re-push the PMS dev copy with `--dry-run` (UX-sync-dev-copy-stale); run `postboy:migrate-auth-logins --dry-run` on production before deploying AUTH-AREAS-1.
