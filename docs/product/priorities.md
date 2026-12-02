# Priorities

The product owner's ranking of open work. `batch-run`, `night` and `project-planning` take work in this order, top to bottom. Ranking an item does not promote it (CLAUDE.md §1, `docs/backlog.md`); on 2026-11-14 the owner promoted every row below. Full item text, design and Brief live in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-11-29, evening (owner: `SAKUGA-FX-2` to the very top, then `UX-file-upload-body`, then `IAM-SSO-LOGIN`); earlier the same day `UX-file-upload-body` then `IAM-SSO-LOGIN` were added above everything (owner's wish then: real gaps before the Sakuga effects); before that 2026-11-25 (*Next up* added, every review proposal promoted as rows 56–64 and 73–101); before that 2026-11-15, after the 2026-11-14 night run (7 items landed) and the owner's two calls the next morning: *"merge the items as you see fit"* and *"move login screen to the top with the things that started but didn't finish, then all the cool UI items I've reviewed last night and the real users' pains like endpoint response scroll preserve"*. The small items now run as **bundles**: one slice, one review and one commit for several items that change the same screen (owner preference 30; each bundle's parts are listed in `docs/backlog.md`, *⚑ DECIDED 2026-11-15: small items built together as bundles*). Shipped rows were dropped (they live in `features.md` and the backlog), except rows 5–10, which stay marked SHIPPED until the next re-rank; older rankings are in git history (`git log -p docs/product/priorities.md`). On 2026-11-15, after rows 5, 7, 9 and 10 landed, six items from their docs notes were added as **proposed** rows 56–61 (appended, so no row was renumbered; ranked among themselves by level, then by size). **Status:** every row is `promoted` (⚑ 2026-11-14) unless it says otherwise.

**Before building any row:** confirm it still applies in the code (several audit rows were built by night runs before their backlog status was updated, so an unticked row can already be done). Rows marked *reproduce first* are bugs.

**🎨 The owner sees it first.** A row marked 🎨 changes what users see in a way the owner has not approved yet (owner preference 29). It is not built, and not handed to `night` or `batch-run`, until the owner has seen a sketch or clickable demo and said yes; record the answer in the row's backlog entry and remove the 🎨. Unmarked rows are approved designs, have no visible change, or are small enough to decide from precedent (preference 15). No row is marked today.

## Next up (owner, 2026-11-25): before row 1

*"promote all reviews proposals. Add the work in 'waiting for you' to the top of the backlog to be finished next"*, after *"I REALLY want to start building the sakuga UI effects"*. These run first, in this order; then the Sakuga effects (rows 65, 66, 67); then the open rows below in table order. Full text: `docs/backlog.md`, *⚑ DECIDED 2026-11-25*.

| # | Item | Level | Size | What finishing means |
|:--|:--|:--|:--|:--|
| ▲1 | SAKUGA-FX-2 | P3 | 11 slices, S–M each | **⚑ Moved to the very top 2026-11-29 by the owner** (*"move the sakuga to the VERY TOP of the backlog so they get picked up first and hopefully are done by morning, ofc followed by our next items like body file upload or Isupply IAM"*); **promoted 2026-11-26 by the owner's wish** (*"bring it high into the backlog as something impressive for the users"*). Level picker, 65 effects, sound and Tune it, as `docs/plans/SAKUGA-FX-2.md` slices 1–11 define it. Demo: `docs/prototypes/sakuga-fx-demo/`. |
| ▲2 | UX-file-upload-body | P1 | M–L, 3 slices | **⚑ Promoted 2026-11-29, by the owner's wish; second since 2026-11-29, after the Sakuga effects** (*"Add support to file uploading to the top of our backlog … since I had to use postman to do it!"*). Form-data with File rows, a Binary body, and Postman/cURL import and export of file fields. The file is picked per send, never stored. **Slice 1 (Form-data rows) shipped 2026-12-02** (`20fe04b8`). |
| ▲3 | IAM-SSO-LOGIN | P1 | L, 3 slices | **⚑ Promoted 2026-11-29, after file upload; since 2026-11-29 also after the Sakuga effects** (*"this is more useful"*). Login with iSupply through iSupply IAM on web and desktop, revoking access (and personal sync codes) when IAM does; first sign-in creates the account. Spec: `docs/iam-sso.md`. Needs an IAM admin to add the Postboy Application and Client. |
| A | UX-workflow-a11y-focus-names | P2 | M | Built and parked on branch `lane/ux-workflow-a11y-focus-nam`. Find why its related tests fail, fix the cause without loosening them, attach light and dark screenshots for the owner. |
| B | UX-AUDIT-TASKS (open half) | P3 | S–M | The teammate-session kit (4-task script, note sheet) and fixtures for the five non-core jobs. The owner runs the session itself. |
| C | UX-sync-dev-copy-stale | P3 | S | Re-push the PMS dev copy with `--dry-run`; confirm the 26 old tenant paths and old names are gone. |
| D | SAKUGA-FX (a), (b), (c) | P3 | 3 × M | **SHIPPED 2026-11-26** (rows 65–67). |

## The order, in four groups (owner, 2026-11-15)

1. **The sign-in screen animation** (rows 1–4), the owner's item.
2. **Work that started and didn't finish** (rows 5–10): each had a kept branch with commits on it; all six landed by hand on 2026-11-15 (see each row).
3. **The designs the owner approved in the 2026-11-14 design session** (rows 11–21).
4. **Real users' pains** (rows 22–23): a long response that jumps back to the top, and reading big responses in History.

Then **the rest of the queue** (rows 24 onward), ranked by level. Rows 24 and 25 are the P0/P1 safety and correctness fixes, first after the owner's four groups.

## Build order and file conflicts

Rows in the same group touch the same files and must be built one after the other, in table order; rows in different groups can run in parallel lanes.

- **Sign-in stage** (`components/auth/`): 1, 2, 3, 4, in order.
- **Run view shell** (`RequestPanel.tsx`, `ResponseViewer.tsx`, `EndpointSummaryCard.tsx`, `URLBar.tsx`): 9, 11, 13, 46, 47, then 58 (`ResponseViewer.tsx`).
- **Response body** (`ResponseBodyView.tsx`): 12 (after 11), 22, 23.
- **Sidebar and tabs** (`ProjectPanel`, `EndpointRow`, `TabBar.tsx`, `lib/store.ts`): 26, 27, 34, then 29 (one project at a time) last; 37 after 29.
- **Scratchpad** (`ScratchpadPanel.tsx`): 30, after 26.
- **Top bar** (`TopBar.tsx`): 35, then 36.
- **Search everywhere and shortcuts** (`CommandPalette.tsx`, `WorkspacePage.tsx`, `ShortcutsDialog.tsx`): 5 (shipped), then 57 and 59.
- **Workflows** (`features/scenarios/`): 7, 8, then 15, 38, 41, 42, 43, 44, 60.
- **Variables panel** (`GlobalVariablesPanel.tsx`): 14, then 53.
- **`WorkspacePage.tsx`** is touched by almost everything; the night run makes items that edit it wait for each other, so the bundles above keep the number of separate items that edit it small.

## The queue

| # | Item (bundles list their parts in the backlog) | Level | Size | Why this rank |
|--:|:--|:--|:--|:--|
| 1 | LOGIN-STAGE-MOTION-abc | P3 | L | **SHIPPED 2026-11-15** (drop at the next ranking). The owner's item, moved to the top 2026-11-15. The card and the disc: sign-in reactions, the garage-door eyelid on success, the circle theme switch. Design settled 2026-11-14 against the clickable mock (branch `prototype/login-stage-motion`). |
| 2 | LOGIN-STAGE-MOTION-d | P3 | L | **SHIPPED 2026-11-15** (drop at the next ranking). Desert and space scenery, parallax, one loop per scene. After 1. |
| 3 | LOGIN-STAGE-MOTION-e | P3 | M | **SHIPPED 2026-11-15** (drop at the next ranking). Tumbleweeds with the one 4.57s whistle; they roll across the dune slots row 2 adds. After 2. |
| 4 | LOGIN-STAGE-MOTION-f | P3 | L | **SHIPPED 2026-11-15** (drop at the next ranking). The Rinne Sharingan on the red moon, its four triggers and the sign-in reaction (the pulse; the blink is proposed in the backlog). After 3. |
| 5 | UX-search-everywhere-commands (with UX-search-word-order, UX-postman-shortcut-map) | P2 | M | **SHIPPED 2026-11-15** (`3283f51a`, `19c37f35`): landed by hand from the kept branch, with the review's open findings fixed: the new commands shown only where they can act, words in any order with the open project first, a shortcut list with an In Postman column and the new Alt+Shift keys; a follow-up lets the Mac letter shortcuts work in text fields again. |
| 6 | UX-new-endpoint-fewer-fields | P2 | S | **SHIPPED 2026-11-15** (`72aa4a7b`): landed by hand; its failed check was a run cut off by the time limit, not a failing test. |
| 7 | UX-workflow-dryrun-chain | P2 | M | **SHIPPED 2026-11-15** (`ddb866f8`): landed by hand from the kept branch: an empty required body field warns (amber Send, **Send anyway**) instead of blocking, workflow variable chips are amber until they have a value, and a **N/M pass** badge previews the checks beside Send. |
| 8 | UX-workflow-add-to-existing, UX-workflow-no-deep-link | P2 | S–M | **SHIPPED 2026-11-15** (`75cb2aac`, `84216f53`): landed by hand; two tests updated for what landed meanwhile, and a flaky Workflow editor test fixed (`d3693532`). |
| 9 | UX-env-switch-stale-response-b | P3 | S | **SHIPPED 2026-11-15** (`bd9a439e`): the response header shows the method and the full URL that was called, with Secret values masked, including variables switched to Secret after the Send (the two review findings fixed). The "No Environment" half moved to row 58. |
| 10 | UX-sync-folder-fragmentation | P2 | M | **SHIPPED 2026-11-15** (`638d7c4a`): a tag with one endpoint no longer makes a folder; the endpoint goes into the nearest folder that holds two, or the project root. Finished by hand from the branch and the plan; a folder a login area targets is kept. Counting across environments is row 61. |
| 11 | BUNDLE-response-header | P1 | M | **SHIPPED 2026-11-15** (drop at the next ranking). Approved 2026-11-14: five rows of controls before the first JSON line become one; real users read 500-item lists. A 401 with no auth then offers **Add auth** (preference 25). |
| 12 | UX-response-search-and-raw (rest of UX-response-tools-gap) | P2 | M | **SHIPPED 2026-11-16** (`88398df4`). Approved 2026-11-14: search keeps the tree and shows a count, Raw gets search, "Only matches" starts off. After 11. |
| 13 | BUNDLE-synced-run-view | P2 | M | **SHIPPED** (`8d097a9c`; found shipped 2026-11-25, drop at the next ranking). Approved 2026-11-14: a sentence banner and jargon on every synced endpoint, and "No base URL" opens a paragraph instead of a field. Changes `docs/rules/postman-ui.md` (reviewer required). |
| 14 | BUNDLE-variables-panel | P2 | M | **SHIPPED 2026-11-15** (drop at the next ranking). Approved 2026-11-14: split the 1,700-line file first, then the panel's paragraphs and unlabeled icons. |
| 15 | UX-workflow-run-as-for-one-run | P2 | S–M | **SHIPPED 2026-11-16** (`bdc96751`; drop at the next ranking). Approved 2026-11-14: QA plays another role for one run without editing the Workflow (builds on ADR 039). |
| 16 | BUNDLE-sync-enrich | P2 | S–M | **SHIPPED 2026-11-16** (`64d2ddbd`; drop at the next ranking). Approved 2026-11-14: the last gaps of the Postman enrich import. |
| 17 | UX-endpoint-move-no-visible B | P2 | M | **SHIPPED 2026-11-16** (`918d6963`). Approved 2026-11-14: tree multi-select with a bulk **Move to…**. |
| 18 | UX-422-mark-body-rows | P3 | M | **SHIPPED 2026-11-16** (`8d517493`; drop at the next ranking). Approved 2026-11-14: a 422 marks the body rows it names, a differentiator from Postman. |
| 19 | BUNDLE-history-followups | P3 | S–M | **SHIPPED 2026-11-16** (`8ddea221`). Approved 2026-11-14: an inline diff for raw bodies, and a masked header echoed in the response body. Reviewer required (masking). |
| 20 | BUNDLE-empty-workspace | P1–P2 | S | **SHIPPED 2026-11-16** (`d12405a0`). Approved 2026-11-14 (the empty-state pattern, preference 23), with the New Endpoint card that does nothing for a view-only member (preference 9). |
| 21 | BUNDLE-logins | P3 | S | **SHIPPED 2026-11-16** (`bc1ece94`). Holds UX-login-delete-step-count, approved 2026-11-14, with three small login-menu and login-hint fixes in the same files. |
| 22 | BUNDLE-response-body | P1 | M | **SHIPPED 2026-11-19** (`7d265d5f`). **Real users' complaint, 2026-11-14:** switching tabs puts a long response back at the top (preference 28). Denser lines, the hover icons and arrow keys in the tree go with it (same file). After 12. |
| 23 | BUNDLE-history-reading | P1 | M | **SHIPPED 2026-11-16** (`0a03ba6b`). Real users read big responses in History: one JSON tree everywhere, and an opened History row fills its area (preference 22; users.md pain theme 6). |
| 24 | BUNDLE-postman-credential-leaks | P0 | S | **SHIPPED 2026-11-16** (`aed89f17`). A typed Bearer token goes into the Postman export in clear, and the plain import keeps passwords and cookies readable by every member (preference 10). Reviewer required. |
| 25 | OPENAPI-FORM-BODY-RAW | P1 | S | **SHIPPED 2026-11-16** (`89ec51a7`). Stored `form` bodies the rows would round should open in Raw (CLAUDE.md Rule 14); otherwise the request sent differs from the contract. |
| 26 | BUNDLE-tabs | P1 | S–M | **SHIPPED 2026-11-19** (`7db11c82`; drop at the next ranking). The **+** and the project-named settings tab shipped; a shortcut for a new request (Alt+T) stays open under `UX-new-request-tab-plus`. No "+" to start a request (preference 18), Project Settings opening twice, and the tab's two unexplained dots. Row 30 waits for it. |
| 27 | UX-restore-tabs-after-reload | P1 | M | **SHIPPED 2026-11-25** (`b82ec14d`; drop at the next ranking). Tabs and the last project are lost on reload. Before 29. |
| 28 | UX-pasted-token-warning | P1 | M | **SHIPPED 2026-11-19** (`b3af419f`; drop at the next ranking). Decided 2026-11-14: mask plus one-click **Move to my variable**, never block (preferences 8, 10). |
| 29 | UX-one-project-sidebar | P1 | L | Decided 2026-11-14: one project at a time, a switcher on top, tabs from other projects carry a letter and switch the project. The top confusion of the audit (a Send under the wrong environment). Last of the sidebar group. |
| 30 | BUNDLE-scratchpad | P2 | M | **SHIPPED 2026-11-25** (`0d5d4e73`; drop at the next ranking). An empty address writes a "GET ERR" History row on every press; the Scratchpad lacks Auth and Save and shows a false chip and 404s. After 26. |
| 31 | BUG-store-trigger-replays-on-remount | P2 | S | **SHIPPED 2026-11-19** (`98472d70`). Search everywhere and Keyboard shortcuts reopen by themselves after leaving the workspace. Reproduce first. |
| 32 | UX-new-post-opens-unsaved | P2 | S | **SHIPPED 2026-11-19** (`9e64ffd8`; drop at the next ranking). A brand-new POST endpoint nags as Unsaved (first-hour trap, preference 18). Reproduce first. |
| 33 | UX-contract-save-wrapped-list | P2 | M | **SHIPPED 2026-11-19** (`fe556c53`). Save as Resource on the owner's normal `{data:[…]}` list reads 0 fields and duplicates Resources. |
| 34 | BUNDLE-sidebar-menus | P2 | M | **SHIPPED 2026-11-24** (`e20f059c`; drop at the next ranking). Postman's **Copy link**, Rename with F2, a real project row menu, and the Move and Export menu fixes. |
| 35 | UX-top-bar-labels | P2 | M | **SHIPPED 2026-11-19** (`993d931b`; drop at the next ranking). Decided 2026-11-14: **Variables** label, an avatar menu, the dot only when offline. |
| 36 | UX-project-create-side-effects | P3 | S | **SHIPPED 2026-11-19** (`5dcce110`; drop at the next ranking). Creating a project pops a two-sentence notice; pulse the environment picker instead. Same file as 35, after it. |
| 37 | BUNDLE-workflow-sidebar | P2 | S | Workflow names cut to five letters. After 29. |
| 38 | BUNDLE-workflow-editor | P2 | S–M | **SHIPPED 2026-11-19** (`6cb0b23c`; drop at the next ranking). An unfilled expected value vanishes on Save and the step reads "no rules set", with three small editor fixes. |
| 39 | UX-sample-id-from-variable | P2 | S | **SHIPPED 2026-11-19** (`db15eb1f`; drop at the next ranking). A sample `id` of 1 can land an update on someone else's record. |
| 40 | UX-sync-query-param-samples | P2 | S | **SHIPPED 2026-11-24** (`a4ccae56`; drop at the next ranking). Required query params still open empty. |
| 41 | BUNDLE-workflow-run | P2–P3 | M | **SHIPPED 2026-11-22** (`cb341941`; drop at the next ranking). The flaky banner, collapsing passed steps, colour meanings and the run screen's small fixes. |
| 42 | BUNDLE-workflow-history | P2–P3 | S–M | **SHIPPED 2026-11-22** (`9e0cdbc0`; drop at the next ranking). Step counts, undo for deleted history, result marks on the rows. |
| 43 | UX-workflow-run-render-cost | P2 | M | **SHIPPED 2026-11-22** (`ece4e296`; drop at the next ranking). Each thread result re-rendered every step. |
| 44 | UX-workflow-rerun-from-chosen-step | P3 | S–M | **SHIPPED 2026-11-22** (`3b0e839c`; drop at the next ranking). Re-run a Workflow from a step the user picks. |
| 45 | UX-body-mode-labels | P3 | S | **SHIPPED 2026-11-22** (`d519ef38`; drop at the next ranking). Decided 2026-11-14: **Fields \| Urlencoded \| Raw**; label only. Rule 14's wording changes too (reviewer required). |
| 46 | BUNDLE-address-bar | P3 | S | **SHIPPED 2026-11-24** (`966defce`; drop at the next ranking). Ctrl+L focus when the bar first appears; Enter must not send while the `{{` popup is only a hint. After 9. |
| 47 | BUNDLE-summary-card | P3 | S | **SHIPPED 2026-11-22** (`5f4e0b63`; drop at the next ranking). The "0 fields" flash and clickable links in long descriptions. |
| 48 | BUNDLE-import | P3 | S | **SHIPPED 2026-11-22** (`e9618e14`; drop at the next ranking). A taller import preview with counts that follow the search; Resource field writes in groups of 100. |
| 49 | UX-viewonly-no-unsaved-nag | P3 | S | **SHIPPED 2026-11-22** (`f35df30b`; drop at the next ranking). A view-only member sees "unsaved" marks and a leave warning for changes they can't save. |
| 50 | UX-skip-to-request | P3 | S | **SHIPPED 2026-11-22** (`026d0e2f`; drop at the next ranking). A "Skip to request" link and Alt+Shift+J (not F6, which browsers reserve) between the three areas. |
| 51 | UX-postman-code-snippets | P3 | M | **SHIPPED 2026-11-22** (`65053f44`; drop at the next ranking). Copy as cURL only; fetch and Python requests added. |
| 52 | UX-sync-docs-ownership-contradiction | P3 | S | **SHIPPED 2026-11-22** (`a1e315d1`; drop at the next ranking). `docs/source-sync.md` says body and query values belong to the user; ADR 033 resets them on every push. |
| 53 | ENV-NONE-SERVER-SELECTION | P3 | S | **SHIPPED 2026-11-22** (`230e19a4`; drop at the next ranking). "No Environment" is saved as the account's selection on the server, so it survives logout and follows the account. |
| 54 | UX-sidebar-same-name-owner-hint | P3 | S | **SHIPPED 2026-11-25** (`65829ac0`; drop at the next ranking). Same-named projects with different owners show **by <owner>**; the project resource gained `owner_name`. |
| 55 | AUTH-CONFIG-LEGACY-REMOVE | P3 | S | **SHIPPED 2026-11-22** (`c7814d40`; drop at the next ranking). Approved 2026-11-14: the old per-environment login endpoints are removed (a public route; reviewer required). |
| 56 | HIST-MASK-URL-SECRETS | P2 | S | **SHIPPED 2026-11-25** (`34243d17`; drop at the next ranking). **⚑ Promoted 2026-11-25** (proposed 2026-11-15; found by the called-URL slice). History stores the sent URL with Secret variable values in clear, readable by every member in the History list and on a History tab's Recorded side. Mask them before the row is saved, as the body already is. Its own slice because it changes how credentials are stored. Reviewer required (masking). |
| 57 | UX-import-shortcut-ctrl-o | P2 | S | **SHIPPED 2026-11-26** (`c289f7e1`) (proposed 2026-11-15; found by the shortcut-list slice). Postman's `Ctrl/⌘+O` opens its full Import and Postboy has no key for it, so the list's Import cell stays empty; a switcher reaches for it first. |
| 58 | UX-env-switch-stale-response-c | P3 | S | **SHIPPED 2026-11-26** (`97e3f495`) (proposed 2026-11-15; the split-off half of row 9). A response sent in Local stays unmarked after the user switches to **No Environment**; show the **From Local** marker once the environment list has loaded and nothing is selected. After 9. |
| 59 | UX-palette-narrow-window-drawer | P3 | S | **SHIPPED 2026-11-26** (`15ed5bfd`). **⚑ Promoted 2026-11-25** (proposed 2026-11-15; found by the Search everywhere slice). On a narrow window, **New folder** and **New project** from Search everywhere do nothing visible because the sidebar drawer is closed; open it first. After 57 (same file). |
| 60 | UX-workflow-step-send-check-lines | P3 | S | **SHIPPED 2026-11-26** (`8952d580`). **⚑ Promoted 2026-11-25** (proposed 2026-11-15; found by the step Send slice). The step's Send result lists only the failed checks as text; list every check's pass or fail line. |
| 61 | UX-sync-folder-counts-across-environments | P3 | M | **SHIPPED 2026-11-26** (`c4ae4666`). **⚑ Promoted 2026-11-25** (proposed 2026-11-15; found by the sync folder slice). Count folder membership across all of a project's shared environment contracts, so a shared endpoint doesn't flip folders between deploys while environments run different code. |
| 62 | UX-workflow-run-as-one-run-per-area | P3 | S | **SHIPPED 2026-11-26** (`01a3412b`; drop at the next ranking). **⚑ Promoted 2026-11-25** (proposed 2026-11-16; found by the review of the one-run **Run as** menu). The one-run pick replaces the active login only for steps in that login's area, so landlord steps keep the landlord login while you play Buyer. Today it applies to every Inherit step whatever its area. |
| 63 | UX-422-mark-urlencoded-and-step-rows | P3 | S | **SHIPPED 2026-11-26** (`537ce5e1`; drop at the next ranking). **⚑ Promoted 2026-11-25** (proposed 2026-11-16; found by the review of the 422 body marks). Mark Urlencoded body rows and Workflow step body rows from a 422 the same way, reusing `lib/bodyErrorPaths.ts`. |
| 64 | UX-workflow-delete-soft-delete | P3 | S | **SHIPPED 2026-11-26** (`43205b82`; drop at the next ranking). **⚑ Promoted 2026-11-25** (proposed 2026-11-22; found by the review of BUNDLE-workflow-history). Soft delete, so that Undo after a workflow delete brings its run history back too; today Undo re-creates the workflow with a fresh id and without its runs. |
| 65 | SAKUGA-FX (a) | P3 | M | **Promoted 2026-11-24 by the owner.** Optional anime hit effects, off by default, a switch under Toggle theme; the engine, the switch and Send/Save effects in both worlds. Not 🎨-gated (owner preference 31). |
| 66 | SAKUGA-FX (b) | P3 | M | **SHIPPED 2026-11-26**: b1 effect kinds `b528c7d9`, b2 Workflow runs `2a188447`, b3 toasts `5f0709f0` (2026-11-25), b4 field-rule ticks and the theme switch `eda397d2`. **Promoted 2026-11-24.** Workflow run, toasts, checkboxes, theme switch effects. After 65. |
| 67 | SAKUGA-FX (c) | P3 | M | **SHIPPED 2026-11-26** (`043be1c9`; the light and dark mid-effect walk is left to the end-of-run UI walk). **Promoted 2026-11-24.** The UI/UX audit and polish pass in light and dark the owner asked for. After 66; then push. |
| 68 | POSTBOY-API-PROJECT | P2 | L | **SHIPPED 2026-11-25**: slice (a) `768b4507`, slice (b) `fab0d6f7` (field examples, login Default Auth, personal `email`/`password`/`syncCode`). **Promoted 2026-11-24** (every account a view-only member, admins edit). Postboy's own ~90 endpoints as a project with notes and examples, synced by Postboy's deploy; lets teams without Laravel or repo access integrate. |
| 69 | SYNC-SENDER-KIT | P2 | M | **SHIPPED 2026-11-25** (`39820acf`). **Promoted 2026-11-24** after the explanation. Copy-ready push scripts per language on the Integrations tab. The other half of 68. |
| 70 | SYNC-READINESS-REPORT | P2 | M | **SHIPPED 2026-11-26** (`c3690145`). **Promoted 2026-11-24.** Counts of missing descriptions, examples and response shapes after a push (users.md pain theme 2; 3 of 120 PMS endpoints had a description). |
| 71 | OFFICIAL-PROJECT-STARTER-WORKFLOWS | P3 | S–M | **SHIPPED 2026-11-25** (`4efca6e6`; plus the empty personal `integrationKey` variable). **Promoted 2026-11-24.** "Connect a backend" and "Check a spec" Workflows in the official project. After 68. |
| 72 | SYNC-ERROR-EXAMPLES | P3 | M | **SHIPPED 2026-11-25** (`3af15a8a`, ADR 038 amendment). **Promoted 2026-11-24** (with its ADR amendment). 401/404/422 examples from a pushed contract; needs an ADR amendment (the importer reads only 2xx today). |
| 73 | UX-export-legacy-example-credentials | P2 | S | **SHIPPED 2026-11-26** (`b78d677e`). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Examples saved by an earlier plain Postman import still export their credentials. Reviewer required (credentials). |
| 74 | UX-shared-auth-variable-only-author-has | P2 | S | **SHIPPED 2026-11-26** (`3b59f085`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). An endpoint's auth uses a variable only its author defined, so teammates' Sends fail with no hint. |
| 75 | UX-contract-link-existing-list-shape | P2 | S | **SHIPPED 2026-11-26** (`40a954f5`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Linking an existing Resource to a list response should default to List inside data. |
| 76 | UX-restore-workflow-tabs | P2 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Saved Workflow tabs come back after a reload, like endpoint tabs now do. |
| 77 | UX-no-leave-prompt-for-endpoint-drafts | P2 | S | **SHIPPED 2026-11-26** (`0028b87a`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). No browser "Leave site?" prompt when only endpoint tabs are unsaved, since their drafts now survive. |
| 78 | UX-sync-query-param-sample-send | P2 | M | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). An empty query param is sent with its sample in the Run view. |
| 79 | UX-scratchpad-auth-mask | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Mask the quick request's Auth token while typing. Reviewer required (masking). |
| 80 | UX-account-menu-on-profile-and-admin | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). The Profile and Admin page headers get the same avatar menu. Build before SAKUGA-FX (a) if possible: that slice puts its switch there. |
| 81 | OFFICIAL-PROJECT-MARKER | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). An Official badge on the Postboy API project. |
| 82 | OFFICIAL-PROJECT-SETUP-IN-DEPLOY | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). The deploy runs the official project's setup, so the second manual command run is not needed. CI change (reviewer required). |
| 83 | DEFAULT-LOGIN-EXTRA-FIELDS | P3 | S | **SHIPPED 2026-11-26** (`d41eaee4`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Extra fixed body fields for a project's Default login. |
| 84 | SYNC-FORBIDDEN-EXAMPLE | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Read a documented 403 as a From contract example, beside the 401, 404 and 422. |
| 85 | UX-import-reimport-variable-count | P3 | S | **SHIPPED 2026-11-26** (`cb0d9d68`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). The Variables count after a re-import counts rows that already existed. |
| 86 | UX-postman-map-in-app-link | P3 | S | **SHIPPED 2026-11-26** (`3f403a13`; shipped as an in-app dialog from the account menu, not a link; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Link the Coming from Postman page from inside the app. |
| 87 | UX-examples-empty-save-current | P3 | S | **SHIPPED 2026-11-26** (`c5b10ea3`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). The Examples empty state can save the tab's last response. |
| 88 | UX-endpoint-selection-escape | P3 | S | **SHIPPED 2026-11-26** (`73c33f2d`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Escape clears the endpoint multi-selection. |
| 89 | UX-endpoint-selection-shift-arrows | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Shift+arrow keys extend the endpoint selection. |
| 90 | UX-login-label-all-endpoints-everywhere | P3 | S | **SHIPPED 2026-11-29** (`26ae9054`; drop at the next ranking). Promoted 2026-11-25 (owner promoted every review proposal). Show the default login area as All endpoints on every screen. |
| 91 | UX-recent-sends-search | P3 | S | **SHIPPED 2026-11-26** (`a9cb3af9`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Search my recent sends by name or URL in Search everywhere. |
| 92 | UX-recent-sends-pinned | P3 | S | **SHIPPED 2026-11-26** (`6054c1eb`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Keep My recent sends reachable at the bottom of the sidebar. |
| 93 | UX-tabs-preview-setting | P3 | S | **SHIPPED 2026-11-30** (`36f9cf70`; drop at the next ranking). Promoted 2026-11-25 (owner promoted every review proposal). A setting to turn preview tabs off. |
| 94 | UX-response-timing-direct-sends | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Show the time breakdown for direct sends too. |
| 95 | UX-response-timing-redirects | P3 | S | **SHIPPED 2026-11-30** (`52913fd6`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). A Redirects row in the time breakdown. |
| 96 | UX-workflow-rerun-failed-redacted-check | P3 | S | **SHIPPED 2026-11-29** (`126dfe82`; drop at the next ranking). Promoted 2026-11-25 (owner promoted every review proposal). Re-run failed steps pauses on a `[redacted]` placeholder like Run does. |
| 97 | UX-body-mode-file-upload-question | P3 | S | **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Settle the body-on-GET question left open by UX-body-mode-labels, from big-app precedent (the file-upload half moved to `UX-file-upload-body`, 2026-11-29). |
| 98 | LOGIN-STAGE-MOTION-blink | P3 | S | **SHIPPED 2026-11-29** (`fd86ecd7`; drop at the next ranking). Promoted 2026-11-25 (owner promoted every review proposal). The Sharingan blink as a sign-in reaction, beside the pulse. |
| 99 | UX-workflow-polish-nits-rest | P3 | XS | **SHIPPED 2026-11-30** (`9ae3813b`; drop at the next ranking). Promoted 2026-11-25 (owner promoted every review proposal). The two leftover Workflow polish nits: the bare `token` and the casing. |
| 100 | UX-response-save-binary | P3 | M | **SHIPPED 2026-11-30** (`650b50f9`; drop at the next ranking). **⚑ Promoted 2026-11-25** (owner promoted every review proposal). Saving an image or PDF response gives a working file. |
| 101 | UX-contract-save-paginated-response | P3 | M | **SHIPPED 2026-11-30** (`74d0ab9b`; drop at the next ranking). Promoted 2026-11-25 (owner promoted every review proposal). Save as Resource on a paginated response sets the shape to Paginated. |
| 102 | SAKUGA-FX-2-slider | P3 | S | **Proposed 2026-12-02** (not promoted; found while building slice 2's Volume control). Add a shadcn Slider component before the Tune it panel needs about 65 strength sliders. Slice 3 shipped the panel with the same native range inputs (one look for every slider); a shadcn Slider would restyle both together. |
| 103 | SAKUGA-FX-2-level-preview | P3 | S | **Proposed 2026-12-02** (not promoted; found by the review of slice 2). Preview the chosen level (replay the power-up) when the level changes between two non-Off levels. |
| 104 | UX-form-data-history-rows | P2 | S | **Proposed 2026-12-02** (not promoted; found by the review of UX-file-upload-body slice 1). Show a Form-data send's fields and file names as rows in History and What changed, and restore them as Form-data rows instead of Raw text. |

## Waiting on the owner

- **The Postman gap list** (`docs/backlog.md`, *Proposed 2026-11-29: what Postman does that Postboy can't yet*): eight proposals the owner wants to talk through one by one before any is ranked.
- **IAM setup for IAM-SSO-LOGIN:** an IAM admin adds the Postboy Application and a confidential Client per environment (redirect URIs in `docs/iam-sso.md`) before the sign-in can be tried live.
- **The teammate session of UX-AUDIT-TASKS:** the owner runs it once row B's kit exists.
- Moved to *Next up* on 2026-11-25: the UX-AUDIT-TASKS kit, the PMS dev-copy dry run and UX-workflow-a11y-focus-names (the owner handed the test decision to the implementing agent).
- UX-history-mine-server-side: parked by the owner.
