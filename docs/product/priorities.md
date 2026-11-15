# Priorities

The product owner's ranking of open work. `batch-run`, `night` and `project-planning` take work in this order, top to bottom. Ranking an item does not promote it (CLAUDE.md §1, `docs/backlog.md`); on 2026-11-14 the owner promoted every row below. Full item text, design and Brief live in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-11-14, after the owner answered every open question from the Fable audit (`docs/backlog.md`, *⚑ DECIDED 2026-11-14*) and promoted the whole queue: *"All of it, ranked"*. Rows that shipped up to `2bc32e16` were dropped (the 2026-11-14 night run shipped *My recent sends*, UX-postman-history-global, and the Postman tab habits, UX-tabs-postman-gestures; UX-import-existing-project-defaults was already done 2026-11-13) (they live in `features.md` and the backlog). Older rankings are in git history (`git log -p docs/product/priorities.md`). **Status:** every row is `promoted` (⚑ 2026-11-14) unless it says otherwise.

**Before building any row:** confirm it still applies in the code (several audit rows were built by night runs before their backlog status was updated, so an unticked row can already be done). Rows marked *reproduce first* are bugs.

**🎨 The owner sees it first.** A row marked 🎨 changes what users see in a way the owner has not approved yet (owner preference 29). It is not built, and not handed to `night` or `batch-run`, until the owner has seen a sketch or clickable demo and said yes; record the answer in the row's backlog entry and remove the 🎨. A row already built and parked (42) is shown to the owner as screenshots before it lands; 36 and 37 were approved in the 2026-11-14 design session. Unmarked rows are approved designs, have no visible change, or are small enough to decide from precedent (preference 15).

## Build first: the owner's approved designs

Owner, 2026-11-14: *"Give the UI feature I just approved (login screen + 16 others) higher priority to be done first"*. These rows run before everything else in the queue table, in this order; the rest of the table follows in its own order (rows 1 and 2, the leaked-secret fixes, come straight after). Rows 5 and 34 are pulled up with them because an approved row must wait for them (6 after 5, 35 after 34). The table keeps its row numbers so the file groups below still read correctly.

5, 6, 12, 19, 24, 27, 29, 30, 32, 33, 34, 35, 36, 37, 39, 40, 46, 50, 53.

- Rows 36 and 37: the 2026-11-14 night run's parked branches (`lane/ux-workflow-dryrun-chain`, `lane/ux-workflow-add-to-existin`, `lane/ux-workflow-no-deep-link`) are the starting point: bring their work in and fix the tests that broke on rebase rather than building again.
- Row 42's UX-workflow-a11y-focus-names stays out of the next run: its parked build needs the owner's decision on its failing tests and a look at screenshots first.

## Build order and file conflicts

Rows in the same group touch the same files and must be built one after the other, in table order; rows in different groups can run in parallel lanes.

- **Run view shell** (`RequestPanel.tsx`, `ResponseViewer.tsx`, `EndpointSummaryCard.tsx`, `URLBar.tsx`): 5, 6, 26, 32, 33.
- **Response body** (`ResponseBodyView.tsx`): 3, 18, 19, 44.
- **Sidebar and tabs** (`ProjectPanel`, `EndpointRow`, `TabBar.tsx`, `lib/store.ts`): 8, 9, 22, 20, then 13 (one project at a time) last.
- **Scratchpad** (`ScratchpadPanel.tsx`): 14, then 23 (after 8).
- **Top bar** (`TopBar.tsx`): 21.
- **Search everywhere** (`CommandPalette.tsx`): 15, then 24 and 20's palette command.
- **Workflows** (`features/scenarios/`): 12, then 28, 30, 36, 37, 25, 42, 43.
- **Variables panel** (`GlobalVariablesPanel.tsx`): 34 (the split) before 35.
- **Sign-in stage** (`components/auth/`): 53 alone, slices a to e in order.

## The queue

| # | Backlog ID(s) | Level | Size | Why this rank |
|--:|:--|:--|:--|:--|
| 1 | UX-export-literal-bearer-token | P0 | S | A Bearer token typed into an endpoint's auth goes into the Postman export in clear even with both credential switches off (owner preference 10). |
| 2 | UX-import-example-masking | P1 | S | Examples imported from a Postman file keep literal `Authorization`, `Cookie` and passwords readable by every member, and Export writes them out again (preference 10). The enrich import already masks; the plain import doesn't. |
| 3 | UX-response-keep-scroll | P1 | S–M | **Real users' complaint, 2026-11-14:** switching tabs puts a long response back at the top (preference 28). Builds on the response tree and full-screen work (users.md pain theme 6). |
| 4 | OPENAPI-FORM-BODY-RAW | P1 | S | Stored `form` bodies the rows would round should open in Raw (CLAUDE.md Rule 14); otherwise the request sent differs from the contract. |
| 5 | UX-run-view-editor-space | P1 | M | Decided 2026-11-14: thin response row until the first Send, then 50/50. Everyone filling a body scrolls a 95px box today. Run view shell, first. **Shipped 2026-11-15** (`3d8f5cd3`). |
| 6 | UX-response-header-one-row | P1 | M | Five rows of controls before the first JSON line; real users read 500-item lists. After 5. |
| 7 | UX-history-row-fills-space, UX-readable-json-matches-tree | P1 | M | Decided 2026-11-14: one JSON tree everywhere; an opened History row fills its area (preference 22). |
| 8 | UX-new-request-tab-plus | P1 | S–M | No "+" to start a request (preference 18). Rows 14, 23 and 24 wait for it. |
| 9 | UX-restore-tabs-after-reload | P1 | M | Tabs and the last project are lost on reload. Before 13. |
| 10 | UX-empty-screen-dead-cards | P1 | S | A view-only member's New Endpoint card does nothing (preference 9). Free-agent-ready. |
| 11 | UX-pasted-token-warning | P1 | M | Decided 2026-11-14: mask plus one-click **Move to my variable**, never block (preferences 8, 10). |
| 12 | UX-workflow-editor-compact (slices 2 and 3; absorbs UX-workflow-delay-copy-wrong, UX-workflow-helper-prose-repeated, UX-workflow-editor-scale) | P1 | M | **Shipped.** Slice 1 (closed steps, small tabs) 2026-11-13; the copy and the Save and Create flow 2026-11-15 (`b3992bda`). |
| 13 | UX-one-project-sidebar | P1 | L | Decided 2026-11-14: one project at a time, a switcher on top, tabs from other projects carry a letter and switch the project. The top confusion of the audit (a Send under the wrong environment). Last of the sidebar group, after 9. |
| 14 | UX-send-empty-address | P2 | S | An empty address writes a "GET ERR" History row on every press. Free-agent-ready. |
| 15 | BUG-store-trigger-replays-on-remount | P2 | S | Search everywhere and Keyboard shortcuts reopen by themselves after leaving the workspace. Reproduce first. |
| 16 | UX-new-post-opens-unsaved | P2 | S | A brand-new POST endpoint nags as Unsaved (first-hour trap, preference 18). Reproduce first. |
| 17 | UX-contract-save-wrapped-list | P2 | M | Promoted 2026-11-14: Save as Resource on the owner's normal `{data:[…]}` list reads 0 fields and duplicates Resources. |
| 18 | UX-response-denser-lines | P2 | S | Decided 2026-11-14: about 19px lines. After 3 (same file). |
| 19 | UX-response-search-and-raw (rest of UX-response-tools-gap) | P2 | M | Search hides the tree and has no count; Raw has no search. After 6. (Save to file, cookies and the time breakdown shipped 2026-11-14, 3d4f9ed1.) |
| 20 | UX-endpoint-copy-link | P2 | S | Accepted 2026-11-14: Postman's **Copy link**; links already work, nothing copies one. |
| 21 | UX-top-bar-labels | P2 | M | Decided 2026-11-14: **Variables** label, an avatar menu, the dot only when offline (Import label shipped). |
| 22 | UX-one-settings-tab-per-project | P2 | S | Project Settings opens twice under one title. |
| 23 | UX-quick-request-tab-gaps (with UX-scratchpad-no-base-url-chip, UX-scratchpad-no-project-404s) | P2 | M | Decided 2026-11-14: **keep the name Scratchpad**; add Auth, always-visible Save, no false chip, one cURL menu, no 404s. After 8 and 14. |
| 24 | UX-search-everywhere-commands (with UX-search-word-order), UX-postman-shortcut-map | P2 | M | Commands like "settings" find nothing; the shortcut list lacks the common actions (check preference 6). Import/Export commands shipped. |
| 25 | UX-workflow-sidebar-meta | P2 | S | Workflow names cut to five letters. Free-agent-ready. |
| 26 | UX-401-add-auth-button | P2 | S | A 401 with no auth gives no next step; must work in a History tab too (preference 25). After 6. |
| 27 | UX-settings-integrations-words, UX-empty-states-pattern, UX-contract-empty-state-words (with UX-contract-empty-state-synced), UX-network-error-short, UX-new-endpoint-fewer-fields | P2 | S each | The wordiness cleanup (preference 23), one slice each, all free-agent-ready. Shipped 2026-11-15: UX-settings-integrations-words (`6a38459c`), UX-network-error-short (`0a1372fc`) and UX-contract-empty-state-words with UX-contract-empty-state-synced (`aae0843c`). |
| 28 | UX-workflow-rule-empty-value-dropped | P2 | S | An unfilled expected value vanishes on Save and the step reads "no rules set". |
| 29 | UX-history-tab-login-mismatch, UX-history-tab-compare-recorded | P2 | S–M | Replaying the past (pain theme 6): say which login recorded a row; compare today's answer with the recorded one. **Both shipped 2026-11-15**: UX-history-tab-login-mismatch (`cfedbfae`) and UX-history-tab-compare-recorded (`62d44a86`). |
| 30 | UX-workflow-run-as-for-one-run | P2 | S–M | QA plays another role for one run without editing the Workflow (builds on ADR 039). |
| 31 | UX-sample-id-from-variable, UX-sync-query-param-samples | P2 | S–M | A sample `id` of 1 can land an update on someone else's record; required query params still open empty. |
| 32 | UX-synced-run-view-words | P2 | S–M | A sentence banner and jargon on every synced endpoint. Changes `docs/rules/postman-ui.md` (reviewer required). |
| 33 | UX-base-url-popover-field | P2 | M | "No base URL" opens a paragraph, not a field. After 32. |
| 34 | EXTRACT-ENV-VARIABLES-COMPONENT | P2 | S | Splits a 1,700-line file so 35 can be built safely. |
| 35 | UX-variables-panel-words, UX-environment-row-controls | P2 | S | Paragraphs and unlabeled icons in the Variables panel. After 34. |
| 36 | UX-workflow-dryrun-chain | P2 | M | Building a chain still needs guesswork. **Built and parked by the 2026-11-14 night run** (its tests failed after rebasing; branch `lane/ux-workflow-dryrun-chain` kept): the owner approved it 2026-11-14: salvage and land. |
| 37 | UX-workflow-add-to-existing, UX-workflow-no-deep-link, UX-workflow-custom-url-baseurl | P2 | S–M | Workflow authoring friction left from the 2026-10-17 audit. (UX-workflow-custom-url-baseurl shipped 2026-11-14, 67b84d0b.) **Add-to-existing and the deep link were built and parked by the 2026-11-14 night run** (tests failed after rebasing; branches `lane/ux-workflow-add-to-existin` and `lane/ux-workflow-no-deep-link` kept): the owner approved both 2026-11-14: salvage and land. |
| 38 | UX-sync-folder-fragmentation | P2 | M | One-endpoint tags make one-endpoint folders (18 of 39 on PMS). A plan exists in `docs/plans/`. |
| 39 | UX-sync-enrich-unmatched-step, UX-sync-enrich-script-rules | P2 | S–M | Close the last gaps of the Postman enrich import. |
| 40 | UX-endpoint-move-no-visible B | P2 | M | Tree multi-select with a bulk **Move to…**. |
| 41 | UX-body-mode-labels | P3 | S | Decided 2026-11-14: **Fields \| Urlencoded \| Raw**; label only. Rule 14's wording changes too (reviewer required). |
| 42 | UX-workflow-a11y-focus-names, UX-workflow-flaky-banner, UX-workflow-run-render-cost, UX-workflow-history-step-count, UX-workflow-delete-history-undo, UX-workflow-sidebar-reach, UX-workflow-polish-nits | P2–P3 | S–M | Accessibility, performance and polish debts in Workflows. UX-workflow-a11y-focus-names was built and parked by the 2026-11-14 night run (load-sensitive test timing); UX-workflow-run-render-cost was stopped before its first task. |
| 43 | UX-workflow-run-collapse-passed, UX-workflow-history-row-marks, UX-workflow-rerun-from-chosen-step, UX-workflow-path-param-hint-id-only, UX-workflow-picker-flip-up, UX-workflow-divergence-icon-hover-only, UX-workflow-redacted-placeholder | P3 | S | Follow-ups from the 2026-11-12/14 Workflow reviews. |
| 44 | UX-response-hover-icons, UX-response-tree-roving-focus | P3 | S–M | Response polish and keyboard reach. After 18 and 19. |
| 45 | UX-viewonly-no-unsaved-nag, UX-summary-card-light-links, UX-login-menu-heading, UX-workflow-template-duplicate-tabs, UX-project-row-menu, UX-endpoint-menu-edit-rename (with UX-endpoint-rename-icon-f2), UX-skip-to-request | P3 | S | Audit polish, one slice each. |
| 46 | UX-422-mark-body-rows | P3 | M | A 422 marks the body rows it names: a differentiator from Postman. |
| 47 | UX-run-colour-vocabulary, UX-move-empty-new-folder, UX-export-menu-names-project, UX-import-preview-maximize-and-counts, UX-enter-sends-with-empty-variable-hint | P3 | S | From the 2026-11-12 end-of-run walk. |
| 48 | UX-token-pointer-when-configured, UX-project-create-side-effects, UX-sync-docs-ownership-contradiction, UX-summary-resource-zero-fields-flash, UX-postman-code-snippets, UX-postman-polish-nits | P3 | S–M | Small fixes from the October runs. UX-token-pointer-when-configured names the area's login (ADR 039). |
| 49 | UX-env-switch-stale-response-b, UX-urlbar-ctrl-l-steals-focus, ENV-NONE-SERVER-SELECTION | P3 | S | Small Run view and environment follow-ups. |
| 50 | UX-history-tab-raw-body-inline-diff, UX-masked-header-echo-in-body, UX-login-delete-step-count | P3 | S–M | Review follow-ups for History and logins. |
| 51 | UX-description-links-in-long-text, UX-import-resource-field-chunks, UX-sidebar-same-name-owner-hint | P3 | XS–S | Small review follow-ups. The owner hint needs an additive API field. |
| 52 | AUTH-CONFIG-LEGACY-REMOVE | P3 | S | Approved 2026-11-14: remove the old per-environment login endpoints (a public route; reviewer required). |
| 53 | LOGIN-STAGE-MOTION (slices a to f) | P3 | XL | The owner's item, *"not really urgent"*; **design settled 2026-11-14** against a clickable mock (branch `prototype/login-stage-motion`): the card's reference shake, the disc as a garage-door eyelid opening onto the light, a circle-from-the-disc theme switch, desert and space scenery, tumbleweeds with the whistle, and the red-moon Rinne Sharingan with four on-screen triggers. |

## Waiting on the owner

- **Owner actions, not code:** the teammate session of UX-AUDIT-TASKS; re-push the PMS dev copy with `--dry-run` (UX-sync-dev-copy-stale).
- **🎨 Design looks:** the 16 app rows were answered in the 2026-11-14 design session (all approved; see `docs/backlog.md`, *⚑ DECIDED 2026-11-14: the owner's design session*). LOGIN-STAGE-MOTION (row 53) was settled in its own session the same day; nothing waits for a design look. UX-history-mine-server-side was dropped from row 50: parked by the owner.
