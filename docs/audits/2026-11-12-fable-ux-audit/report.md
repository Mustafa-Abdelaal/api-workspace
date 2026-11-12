# Postboy full-product audit, 2026-11-11/12

> **Provenance.** Produced by the Fable 5.2 audit agent on 2026-11-11/12 (read-only, one agent acting as product owner and UI/UX engineer). This is the committed copy required by CLAUDE.md §10. The 79 screenshots the findings cite live only in the author's scratchpad; the 14 most telling are kept in [`screenshots/`](screenshots/) (see the list below), and the others are named in the text for reference only. The findings became backlog entries `UX-…` in [`docs/backlog.md`](../../backlog.md), section *Proposed 2026-11-12 (not promoted): Fable full-product UX audit*, and rows in [`docs/product/priorities.md`](../../product/priorities.md). Finding numbers `A-01` to `A-54` are kept in each entry as *Found by the Fable audit (A-nn)*.
>
> **Screenshots kept:** [run view after a 200, dark](screenshots/14-run-200-dark-1440.png) (A-02, A-26, A-31, A-33) · [full-screen response](screenshots/15-fullscreen-response.png) (A-02, A-30) · [opened History row](screenshots/22-history-row-open.png) (A-11) · [History tab with the red production label](screenshots/23-history-tab.png) (A-10) · [sidebar with several projects](screenshots/25-pms-project.png) (A-03, A-38, A-40) · [cut-off names in the sidebar](screenshots/26-sidebar-folder-open.png) (A-05) · [synced POST, run view](screenshots/27-synced-post-run.png) (A-01, A-25) · [Variables panel at 1100 px](screenshots/30-variables-panel-light-1100.png) (A-21) · [Workflow editor](screenshots/36-workflow-edit-light.png) (A-19) · [Settings, Auth](screenshots/10-settings-auth.png) (A-15) · [Settings, Overview](screenshots/09-settings-overview.png) (A-16) · [view-only member, empty project](screenshots/62-viewonly-project.png) (A-12) · [quick request tab, empty](screenshots/44-scratchpad-empty.png) (A-35) · [network error](screenshots/46-scratchpad-network-error.png) (A-36).

Screenshots named below that are not in `screenshots/` were in `/tmp/claude-1000/-home-mustafa-Projects-api-workspace/07464d65-29f4-4ded-ad22-84fcf7c55cae/scratchpad/audit/` and are not kept.

**How it was done.** Live walk in the Playwright browser against the running app, signed in as an owner (`test@example.com`) and as a view-only QA member (`omar.qa@example.com`), dark and light themes, at 1440, 1100, 800 and 480 pixels wide.

**Words used in this report**
- *Run view*: the screen where you edit a request and press Send.
- *Summary card*: the strip above the address bar showing Request Schema, Response Resource and Authentication.
- *Quick request tab*: the tab the app calls "Scratchpad", a request that belongs to no project.
- *History tab*: an old request opened in its own tab from an endpoint's History list.
- *Sidebar*: the left column with projects, folders, endpoints, resources and workflows.
- *Variables panel*: the right column opened with the `{}` icon.
- *Workflow*: an ordered list of requests, each sent by one or many threads at once.
- *Backlog id*: the name an item already has in `docs/backlog.md`; "new" means it is not there.

## 1. Verdict

1. The core loop (open endpoint, Send, read the response, full screen, History tab) works and looks clean and dense. The recent History and full-screen work is the best part of the product.
2. The owner's top complaint, too many words, is fixed on the newest screens only. Measured words on screen: Workflow editor 1,354 (7 steps); Settings Auth 379; Settings Overview 277; Settings Integrations 231.
3. The biggest confusion is the sidebar and tab model: several projects open at once, tabs from different projects side by side, and the environment picker follows the selected project, not the tab you are looking at.
4. The request editor is too small by default: an 18-field body shows 3 rows at 1440 wide and 1.5 rows at 1100 wide, while "No response yet" takes more than half the screen.
5. Daily Postman habits are missing: a "+" for a new request tab, Enter to send, an always-visible search box, tabs that come back after a reload.
6. Some controls do nothing or mislead: the "New Endpoint" card does nothing for a view-only member; a History tab says "production" in red while development is selected; a brand-new POST endpoint opens as "Unsaved"; an opened Example shows no response.
7. The response area spends five rows of controls before the first line of the body, so a normal view shows about 10 lines.
8. Workflows are powerful, but the editor is the wordiest and longest screen, and Workflow names in the sidebar are cut to five letters ("POS c…").
9. View-only members read and send fine; they hit dead cards and an "unsaved" nag for changes they can never save.
10. Against the owner's hope (clean, minimal text, never confusing, nothing lost from Postman): about two thirds there.

**The biggest 5 problems**
1. Words everywhere outside the newest screens (A-15 to A-21, A-24, A-25, A-46; inventory in section 3).
2. The sidebar and tabs mix projects, and the top bar does not follow the tab (A-03, A-04).
3. The request editor is squeezed and the response header wastes rows (A-01, A-02).
4. Missing Postman reflexes: "+", Enter to send, visible search, restored tabs (A-07, A-08, A-38, A-43).
5. Controls that do nothing or mislead (A-10, A-12, A-32, A-52, A-09).

## 2. Findings

Priority: **P0** wrong or unsafe, **P1** daily pain or a Postman switcher's dealbreaker, **P2** friction with a workaround, **P3** polish. Size: **S** under half a day, **M** about a day, **L** several days. Paths are under `frontend/src/`.

### A-01 The request editor is squeezed to a few rows; the empty response area takes most of the screen
- **Where:** Run view of any endpoint with a body, e.g. project "PMS Sync Check" → Invoices → "POST Store a newly created resource in storage".
- **Wrong:** The top part of the Run view (summary card, address bar, notes, tabs and the editor) is fixed at 40% of the height, and the strips above the editor eat most of it. An 18-field body shows 3 rows at 1440×900, 1.5 rows at 1100 wide with the Variables panel open, none at 800 wide. "No response yet" fills the other 60%.
- **Evidence:** `27-synced-post-run.png`, `30-variables-panel-light-1100.png`, `67-narrow-800-light.png`, `68-narrow-480-light.png`; `REQUEST_PANE_DEFAULT_HEIGHT = '40%'` in `lib/store.ts`.
- **Change:** Before the first Send the response area is one thin row and the editor takes the rest. After a Send, split 50/50 measured from below the address bar. The editor never goes under about 5 rows (180px). Double-click the divider to reset.
```
BEFORE                                AFTER (before first Send)
[summary card              ]          [summary card              ]
[POST /api/v1/pos/invoices Send]      [POST /api/v1/pos/invoices Send]
[Params Headers Body Auth ...]        [Params Headers Body Auth ...]
[ cart_id      | value ]              [ cart_id      | value ]
[ cash_reg_id  | value ]              [ cash_reg_id  | value ]
[ session_id   | value ]              [ ... 13 more rows visible ... ]
[------- RESPONSE -------]            [                            ]
|    No response yet     |            [ Response · nothing sent yet ]
|    (60% of screen)     |
```
- **Why:** Everyone who fills a body scrolls a 95px box on every request. Postman keeps the response collapsed until there is one.
- **Size / priority:** M / **P1**. **Backlog:** new.
- **Files:** `lib/store.ts`, `features/request/components/RequestPanel.tsx`, `ScratchpadPanel.tsx`, `components/response/ResponseViewer.tsx`.

### A-02 Five rows of controls sit above the response body
- **Where:** Run view after Send; same in full screen and the History tab.
- **Wrong:** Rows before the first line of JSON: "RESPONSE / Save as Example / Full screen"; "Save this response shape as your contract? / Save as Resource"; "200 OK 123 ms 2.4 KB" with three icons; "Body / Headers (8) / Raw / Pretty"; a full-width "Search response…" box. About 190px.
- **Evidence:** `14-run-200-dark-1440.png`, `15-fullscreen-response.png`.
- **Change:** One row; search becomes an icon that opens the box (and Ctrl+F while the response has focus); the contract question becomes a small button (A-26).
```
BEFORE
RESPONSE                         Save as Example   Full screen
Save this response shape as your contract?   Save as Resource  x
200 OK  123 ms  2.4 KB                              [+] [-] [copy]
Body  Headers (8)                                   Raw | Pretty
[ Search response...                                          ]
AFTER
Body  Headers 8   200 OK · 123 ms · 2.4 KB   Raw|Pretty [search][+][-][copy][save example][full screen]
```
- **Why:** Real users read 500-item lists (the "big responses" pain theme in `docs/product/users.md`).
- **Size / priority:** M / **P1**. **Backlog:** new; same files as the open item about missing response tools (`UX-response-tools-gap`).
- **Files:** `components/response/ResponseViewer.tsx`, `ResponseBodyView.tsx`, `FullScreenControls.tsx`, `features/request/components/RequestPanel.tsx`.

### A-03 Several projects are open at once and the top bar does not follow the tab on screen
- **Where:** Open an endpoint in project A, then click project B in the sidebar.
- **Wrong:** Project A stays expanded, B expands too, and tabs from both sit side by side with no project mark. The environment picker switches to B's environment while the visible tab is still A's request. I was looking at a ZZ Audit request (environment "development") under a top bar that said "No Environment".
- **Evidence:** `25-pms-project.png`, `26-sidebar-folder-open.png`.
- **Change:** One project at a time. The sidebar header becomes a project switcher and the tree shows only that project. Clicking a tab from another project switches the sidebar and top bar to it. Tabs from another project carry that project's coloured letter.
```
BEFORE                         AFTER
PROJECTS            +          [P] PMS Sync Check  v   (gear)
 v [Z] ZZ Audit 1111           ENDPOINTS   [filter] [folder+] [+]
     GET List projects          > Backup
   [E] Examples Check           > Barcode
 v [P] PMS Sync Check           v Invoices
     > Backup ...                   GET Invoices index
   [T] TaskFlow ...            RESOURCES 84
 RESOURCES 84   (whose?)       WORKFLOWS
 WORKFLOWS      (whose?)
```
- **Why:** The owner's "biggest worry is being confusing"; a Send can go out with the wrong environment in mind.
- **Size / priority:** L / **P1**. **Backlog:** new. Needs the owner (question 1).
- **Files:** `features/projects/components/ProjectPanel.tsx`, `ProjectNavItem.tsx`, `pages/WorkspacePage.tsx`, `components/workspace/TabBar.tsx`, `TopBar.tsx`, `lib/store.ts`.

### A-04 Resources and Workflows sit under the whole project list, away from their project
- **Where:** Sidebar.
- **Wrong:** The selected project's endpoints open under its name, but its Resources and Workflows are at the very bottom, below every other project (in "PMS Sync Check": below 40 folders and three other project names). Nothing says whose they are.
- **Evidence:** `05-new-project-created.png`, `35-workflow-editor-light.png`.
- **Change:** With A-03: Endpoints, Resources and Workflows are three sections of the one open project. Without it: move both inside the selected project's block.
- **Size / priority:** M / **P1** (build with A-03). **Backlog:** the open item about Workflows being far down the sidebar (`UX-workflow-sidebar-reach`) covers distance only.
- **Files:** as A-03 plus `features/scenarios/components/ScenarioSuitePanel.tsx`, `features/resources/`.

### A-05 Endpoint and folder names are cut short in the sidebar while space sits empty
- **Where:** Sidebar of a synced project (PMS Sync Check → Invoices).
- **Wrong:** Folder rows start 65px from the left and stop about 45px before the right edge (kept for hover buttons), leaving about 110px for the name: "Cash Register Ac…", "POST Store a newly cre…", and two rows both reading "PATCH Invoices change…".
- **Evidence:** `26-sidebar-folder-open.png`.
- **Change:** Indent 12px per level from 8px. The name gets the full row; the "…" button overlays the end only on hover or selection; full name in a tooltip.
```
BEFORE                              AFTER
      > [] Cash Register Ac…        > [] Cash Register Activity
          PATCH Invoices change…        PATCH Invoices change payment type
          PATCH Invoices change…        PATCH Invoices change courier
```
- **Size / priority:** S / **P1**. **Backlog:** new.
- **Files:** `features/endpoints/components/EndpointRow.tsx`, `features/folders/components/FolderRow.tsx`, `FolderTreePanel.tsx`.

### A-06 Workflow names in the sidebar are cut to a few letters
- **Where:** Sidebar → Workflows.
- **Wrong:** Each row shows the name, then "1 thread · 7 steps", then three icons and an arrow on the selected row. The name becomes "POS c…".
- **Evidence:** `35-workflow-editor-light.png`.
- **Change:** Row shows the full name in the normal font. "1 thread · 7 steps" moves to the tooltip. Icons appear on hover.
- **Size / priority:** S / **P2**. **Backlog:** `UX-workflow-sidebar-meta` (ranked P3; raise).
- **Files:** `features/scenarios/components/ScenarioSuitePanel.tsx`.

### A-07 There is no "+" to start a new request tab
- **Where:** Tab bar.
- **Wrong:** The quick request tab opens only from the empty screen ("Or send a quick request", visible only with no tab open) or from cURL import's "Run Only". No button, shortcut or command otherwise.
- **Evidence:** `14-run-200-dark-1440.png`; `openScratchpad` is called only in `pages/WorkspacePage.tsx` and `CurlImportDialog.tsx`.
- **Change:** A "+" after the last tab opens a quick request with the cursor in the address field. Shortcut Alt+T. Add "New request" to Search everywhere.
```
BEFORE  [GET List projects x] [POST Create x]
AFTER   [GET List projects x] [POST Create x] [+]
```
- **Size / priority:** S (one such tab) or M (several) / **P1**. **Backlog:** new.
- **Files:** `components/workspace/TabBar.tsx`, `pages/WorkspacePage.tsx`, `lib/store.ts`, `components/workspace/CommandPalette.tsx`.

### A-08 Enter in the address field does not send
- **Where:** Address bar of endpoints and quick requests.
- **Wrong:** Enter does nothing; only Ctrl+Enter or the Send button sends.
- **Evidence:** live: typed an address, pressed Enter, nothing changed.
- **Change:** Enter sends when the variable suggestion list is closed.
- **Size / priority:** S / **P1**. **Backlog:** `UX-url-enter-no-send` (ranked P3; the strongest Postman reflex, raise).
- **Files:** `features/request/components/URLBar.tsx`, the `VariableInput` component.

### A-09 Send with an empty address shows a server-style error and saves a history row
- **Where:** Quick request tab, Send with nothing typed.
- **Wrong:** Red "Request Failed — The url field is required.", and each press adds a "GET ERR" row with no address to "ALL REQUESTS".
- **Evidence:** first capture of `46-scratchpad-network-error.png`; history text "GET ERR 446ms".
- **Change:** With an empty address, Send focuses and outlines the field and records nothing.
- **Size / priority:** S / **P2**. **Backlog:** new.
- **Files:** `features/request/components/ScratchpadPanel.tsx`, `lib/requestDispatcher.ts`.

### A-10 A History tab shows a red "production" label while development is selected
- **Where:** Endpoint → History → row → "Open in new tab", in a project whose address is set once for the whole project and that has environments named development and production.
- **Wrong:** Beside "As recorded / Current environment" the tab prints the environment the address "belongs to". When all environments share one address it picks "production", in red, though "development" is selected.
- **Evidence:** `23-history-tab.png`; `components/journal/HistorySendMode.tsx`, fed from `features/request/components/RequestPanel.tsx` line 663.
- **Change:** If the selected environment matches the address, show it. If several match and none is selected, show nothing. Red "production" only when production is the single match.
- **Size / priority:** S / **P1**. **Backlog:** new.
- **Files:** `features/request/components/RequestPanel.tsx`, `lib/historySettings.ts`, `components/journal/HistorySendMode.tsx`.

### A-11 An opened History row shows its response in a tiny box with empty screen below
- **Where:** Endpoint → History → click a row.
- **Wrong:** The response sits in a box about 120px tall (5 lines) with 350px empty under it, drawn as label/value pairs instead of the Run view's JSON tree.
- **Evidence:** `22-history-row-open.png`.
- **Change:** Request details collapse to one line; the response takes all remaining height and uses the same tree as the Run view.
```
BEFORE                                  AFTER
GET 200 http://…/api/projects           GET 200 http://…/api/projects  [open in tab][load]
REQUEST          Open in new tab …      > request · 3 headers
 Accept        application/json         {
 Content-Type  application/json           "data": [ { "id": "01m…", "name": "ZZ Audit 1111",
 Authorization [redacted]                 ... (fills the screen)
RESPONSE
 [ 5 lines, scroll ]   (empty space)
```
- **Why:** Owner preference "a results area uses all the space it is given".
- **Size / priority:** M / **P1**. **Backlog:** related open question `UX-readable-json-matches-tree` (recommend yes).
- **Files:** `components/journal/RequestJournal.tsx`, `JournalRow.tsx`.

### A-12 Cards on the empty screen that do nothing
- **Where:** A project with no tab open.
- **Wrong:** For a view-only member the "New Endpoint" card does nothing when clicked. For everyone, the "Import" card is not a button, only a paragraph pointing to "Import in the top bar".
- **Evidence:** `62-viewonly-project.png`; live click produced no dialog and no message.
- **Change:** View-only: show "Send a quick request" and "Run a workflow" instead. Editors: the Import card opens the import dialog.
- **Size / priority:** S / **P1**. **Backlog:** Import part is in `UX-postman-first-run-import`; the dead card is new.
- **Files:** `pages/WorkspacePage.tsx`.

### A-13 "New Endpoint" asks eight things before you can send anything
- **Where:** Sidebar "+" or the "New Endpoint" card.
- **Wrong:** Name, Method, Path, Description, Authentication, Response Resource, Request Schema (DTO) with a help sentence, Folder.
- **Evidence:** `06-new-endpoint.png`.
- **Change:** Show Method, Path, Name. The other five go behind a closed "More options". The help sentence becomes a tooltip.
```
BEFORE (8 controls)        AFTER
Name                       [GET v] [/users/{{id}}        ]
Method  Path               Name (optional) [            ]
Description                > More options
Authentication                        [Cancel] [Create]
Response Resource
Request Schema (DTO) + help
Folder
```
- **Size / priority:** S / **P2**. **Backlog:** new.
- **Files:** `features/endpoints/components/EndpointFormModal.tsx`.

### A-14 "No base URL" opens a paragraph and a link to another screen, not a field
- **Where:** New project → first endpoint → amber "No base URL" chip.
- **Wrong:** The popup has two sentences and a link "Set a Base URL in Project Settings". To type a host you leave the request, open Settings, type, Save and come back.
- **Evidence:** `08-base-url-popover.png`, `09-settings-overview.png`.
- **Change:** The popup is a field: "Base URL [https://api.example.com] Save", plus one link "Send as typed". When a user types a full `https://…` address in a project with no base URL, offer "Use https://host for this project".
- **Size / priority:** M / **P2**. **Backlog:** new.
- **Files:** `features/request/components/URLBar.tsx`.

### A-15 Project Settings → Auth is a wall of text (379 words)
- **Where:** Gear on the project → Auth.
- **Wrong:** Two opening paragraphs (about 150 words); each login then shows the full "Login Token Automation" form with two more paragraphs and three help sentences, always open.
- **Evidence:** `10-settings-auth.png`, `59-login-switcher.png`.
- **Change:** One line plus an "i" tooltip at the top. Each login is one closed row; inside, "Log in automatically" is a closed section with help in tooltips. The "Existing Endpoints" paragraph becomes a button with a tooltip.
```
BEFORE                                        AFTER
AREAS AND LOGINS                              Logins (i)                         [+ area]
An area is a set of folders … (150 words)     All endpoints
Everything else                                > Default  No Auth                     [edit]
 Default · No Auth                             > Admin    Bearer · logs in at /login  [edit][del]
  Auth Type [No Auth] [Save auth]              [+ login]
  LOGIN TOKEN AUTOMATION (90 words)
  6 fields + 3 help sentences
```
- **Size / priority:** M / **P1**. **Backlog:** new.
- **Files:** `features/projects/components/tabs/AuthTab.tsx`, `features/variables/components/LoginTokenAutomationSection.tsx`, `components/workspace/AreaLoginGroup.tsx`.

### A-16 Project Settings → Overview: long help paragraphs and a risky tool in the wrong place (277 words)
- **Wrong:** A 45-word hint under Base URL; about 150 words under Export; between them "Remove string from all endpoints", a bulk edit of every endpoint, on the first page a newcomer opens.
- **Evidence:** `09-settings-overview.png`.
- **Change:** Base URL hint → placeholder only. Export → one line per switch, details behind a closed "What is included?". Move the remove-string tool to a closed "Maintenance" group at the bottom. Add Export to the top bar's Import menu.
- **Size / priority:** S / **P2**. **Backlog:** `UX-export-help-wall`, `UX-export-findability` (open); the rest new.
- **Files:** `features/projects/components/tabs/OverviewTab.tsx`, `ExportPostmanSection.tsx`, `features/endpoints/components/BulkRemoveEndpointString.tsx`.

### A-17 Project Settings → Integrations opens with a 95-word paragraph; one note may be out of date
- **Wrong:** A full explanation of Source Sync before the list. The "Personal codes" paragraph ends "…send "dry_run": true, since private local environments aren't available yet", while CLAUDE.md lists private local environments as settled scope. Check and delete if stale.
- **Evidence:** `55-pms-integrations.png`.
- **Change:** "Your backend pushes its OpenAPI contract here. (i)" with a "How it works" link. Personal codes: "Push your local work as you. (i)".
- **Size / priority:** S / **P2**. **Backlog:** new.
- **Files:** `features/projects/components/tabs/IntegrationsTab.tsx`.

### A-18 Project Settings → Members: a five-line legend above a one-row list
- **Evidence:** `10-settings-members.png`.
- **Change:** Remove the legend; put each role's sentence as the second line of its option in the role menu and as a tooltip on the role badge.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `features/projects/components/tabs/MembersTab.tsx`.

### A-19 The Workflow editor is the wordiest and longest screen in the app
- **Where:** Sidebar → a Workflow → Edit.
- **Wrong:** 7 steps = 5,714px and 1,354 words. Every step is fully open and repeats "(optional)" six times, two checkbox sentences, two explanation lines and a 45-word example paragraph. "Delay (ms): Wait before each thread starts" is wrong (it is a pause between steps). After "Create" the screen stays on this form instead of Run.
- **Evidence:** `36-workflow-edit-light.png`, `70-workflow-template-new.png`.
- **Change:** Steps closed by default, one row each. An open step uses small tabs (Request · Checks · Extract · Options). Drop every "(optional)". The example appears once behind an "i". Save pinned top right with Ctrl+S. After Create, go to Run.
```
BEFORE (one step ≈ 800px)                   AFTER
1 [Log in as cashier] [POST /auth/login]    STEPS                              [+ step] [Save]
  Query Params (optional)                    1 POST Log in as cashier   1 thread  2 checks >
  Concurrency override (opt.)                2 GET  Search items        1 thread  2 checks >
  [ ] Continue on failure — don't fail …     v 6 POST Charge the cart   ×5        2 checks
  [ ] Skip in runs — Run leaves this …          [Request][Checks][Extract][Options]
  Auth / Headers (optional) / Body (optional)   Each thread: status is 201
  Assertions (optional) + 45-word example       Whole batch (i): exactly 1 × 201, 4 × 409
  Extract Variables (optional)
```
- **Size / priority:** L / **P1**. **Backlog:** `UX-workflow-editor-scale`, `UX-workflow-helper-prose-repeated`, `UX-workflow-delay-copy-wrong` (open, ranked P2–P3; raise as one slice).
- **Files:** `features/scenarios/components/ScenarioSuiteEditView.tsx`, `ScenarioStepCard.tsx`, `StepAssertionsEditor.tsx`.

### A-20 The Workflow Run list repeats "1 thread" and "delay 0ms" on every row
- **Evidence:** `35-workflow-editor-light.png`. Header reads "· Environment: No environment active".
- **Change:** Show threads only above 1 (badge "×5") and delay only above 0; environment as a chip.
- **Size / priority:** S / **P3**. **Backlog:** near `UX-workflow-run-view-scan`. **Files:** `ScenarioRunView.tsx`, `ScenarioStepRunView.tsx`.

### A-21 The Variables panel explains itself in three paragraphs
- **Where:** `{}` icon → Global tab. Exact text in section 3.
- **Evidence:** `30-variables-panel-light-1100.png`, `31-variables-project-light-1440.png`.
- **Change:** Lock icon and "Only you" beside the Global heading. Overrides: heading "My values for this project (i)", empty state "None yet". Delete the "Shortcuts:" line. Project tab sentence → the existing "i" icon.
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `features/variables/components/GlobalVariablesPanel.tsx`.

### A-22 Environment rows: three icons with no tooltip, and a name that is secretly a text field
- **Where:** `{}` → Project tab → environments.
- **Wrong:** Circle (select), arrow (open), "x" (delete the whole environment) have no tooltips. The name is an always-live text field, so clicking it to open the environment puts a cursor in the name. Delete does ask to confirm.
- **Evidence:** `31-variables-project-light-1440.png`, `78-env-delete-confirm.png`.
- **Change:** Clicking the row opens it. Rename by double-click or from a "…" menu that also holds Delete. The circle gets a tooltip; the selected row says "active".
```
BEFORE  ( ) development     >  x        AFTER  (•) development  active    ...
        ( ) production      >  x               ( ) production   PROD      ...
```
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `GlobalVariablesPanel.tsx` (the backlog item `EXTRACT-ENV-VARIABLES-COMPONENT` wants this file split first).

### A-23 In "Compare Environments" the "Reveal secret values" button touches the close button
- **Evidence:** `33-variables-compare.png`; long values cut with no way to read them.
- **Change:** Right padding; full value in a tooltip; dialog up to 90% of the window.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `features/variables/components/EnvironmentComparisonDialog.tsx`.

### A-24 The Contract tab greets a new endpoint with a 60-word lesson
- **Evidence:** `21-view-contract.png`.
- **Change:** Heading "No contract yet" and two buttons named by what they do: "Build from the request body", "Build from the last response". One "What is a contract?" link. Remove the sample code box.
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `features/dtos/components/ContractView.tsx`.

### A-25 Synced endpoints carry a sentence banner and three pieces of jargon on the Run view
- **Wrong:** (a) a full-width line "Not saved: managed by sync. A method or path you change here is used by Send only."; (b) "Single object, not under data" under the resource name; (c) chips "From OpenAPI" and "production" with no hint what "production" means there; (d) an extra row "Not yet validated".
- **Evidence:** `27-synced-post-run.png`, `28-synced-post-run-light-1440.png`.
- **Change:** (a) a lock icon inside the address bar with the sentence as tooltip; (b) remove from the Run view; (c) one chip "Synced" with a tooltip; (d) a grey shield icon in the Response Resource column.
```
BEFORE                                                    AFTER
[Run][Contract][Examples][History] [From OpenAPI][production]   [Run][Contract][Examples][History] [Synced]
RESPONSE RESOURCE: Store a newly… Respon…                       RESPONSE RESOURCE (shield): Store a newly… Response
                   Single object, not under data
( ) Not yet validated
[POST][No base URL] /{{tenant}}/api/v1/pos/invoices [Send]      [POST][lock] /{{tenant}}/api/v1/pos/invoices [Send]
[lock] Not saved: managed by sync. A method or path …
```
- **Size / priority:** S–M / **P2**. **Backlog:** new.
- **Files:** `features/request/components/NotSavedHint.tsx`, `URLBar.tsx`, `components/workspace/EndpointSummaryCard.tsx`, `features/endpoints/components/EndpointSourceBadges.tsx`, `EndpointEnvironmentBadges.tsx`; update `docs/rules/postman-ui.md` (health line) in the same slice.

### A-26 "Save this response shape as your contract?" takes a full row after a first 2xx
- **Evidence:** `14-run-200-dark-1440.png`.
- **Change:** Remove the row. Where the summary card says "None linked", show a small button "Use this response" with the explanation as tooltip.
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `RequestPanel.tsx`, `EndpointSummaryCard.tsx`.

### A-27 Response search hides everything except the matching line
- **Wrong:** Searching "Sync" leaves only `"name": "PMS Sync Check"`; its id and other fields are hidden. No match count, no next/previous.
- **Evidence:** `17-response-search.png`.
- **Change:** Keep the tree, highlight matches, show "1 of 3" with arrows, scroll to the match; "Only matches" as a toggle.
- **Size / priority:** M / **P2**. **Backlog:** part of `UX-response-tools-gap`. **Files:** `components/response/ResponseBodyView.tsx`.

### A-28 "Raw" is one unbroken line with no search
- **Evidence:** `18-response-raw.png`.
- **Change:** Search in Raw, a "Wrap" toggle, and check that selecting lines in the tree copies valid JSON; if not, add a formatted plain "Text" mode.
- **Size / priority:** M / **P2**. **Backlog:** part of `UX-response-tools-gap`. **Files:** `ResponseBodyView.tsx`.

### A-29 Three tiny look-alike icons appear when hovering a response line
- **Wrong:** Two identical "copy" pictures (value, path) and a `{}`, about 10px.
- **Evidence:** `17b-state.png`.
- **Change:** One copy icon (value; small menu for "Copy path") and one distinct "save as variable" icon, 12–14px.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `ResponseBodyView.tsx`, `UseAsVariableButton.tsx`.

### A-30 Response lines are tall, so fewer fit
- **Wrong:** 24px per line; full screen at 900px shows 25 lines, Postman about 35.
- **Evidence:** `15-fullscreen-response.png`.
- **Change:** 18–20px lines. Ask the owner (question 5).
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `ResponseBodyView.tsx`.

### A-31 Tabs carry up to two unexplained dots
- **Wrong:** Green (last response) and amber (unsaved) side by side; amber also means 4xx.
- **Evidence:** `14-run-200-dark-1440.png`.
- **Change:** Unsaved = the close "x" becomes a filled dot. Status dot keeps a tooltip.
- **Size / priority:** S / **P3**. **Backlog:** `UX-postman-polish-nits`. **Files:** `components/workspace/TabBar.tsx`, `docs/rules/postman-ui.md`.

### A-32 A brand-new POST endpoint opens as "Unsaved"
- **Where:** New Endpoint → POST → Create.
- **Wrong:** "Unsaved" and a Save button before anything is touched; closing asks to save.
- **Evidence:** `51-post-endpoint-body.png`.
- **Change:** Make the first draft equal to the saved endpoint for POST (likely the default body or body mode).
- **Size / priority:** S / **P2**. **Backlog:** new (another cause was fixed as `UX-phantom-unsaved`). **Files:** `lib/store.ts`, `lib/serializeBody.ts`.

### A-33 A token pasted into the Auth tab is saved for the whole team with no hint
- **Wrong:** Shown in clear, saved on the shared endpoint, and copied into a Workflow step built from that endpoint.
- **Evidence:** `14-run-200-dark-1440.png`.
- **Change:** When the field holds a literal secret-looking value: amber key icon with tooltip "Everyone on this project can read this" and one click "Move to my variable". Mask the field by default with an eye icon.
- **Why:** Owner preferences "personal never leaks into shared" and "secrets are masked".
- **Size / priority:** M / **P1**. **Backlog:** related `UX-workflow-shared-literal-token` (Workflow side only).
- **Files:** `features/request/components/AuthPanel.tsx`, `features/scenarios/components/StepAuthFields.tsx`.

### A-34 A 401 with "None · inherited" auth gives no next step
- **Evidence:** `11-run-401-dark-1440.png`.
- **Change:** On a 401 while no auth is sent, a small amber key button "Add auth" beside the status opens the Auth tab.
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `ResponseViewer.tsx`, `RequestPanel.tsx`.

### A-35 The quick request tab lacks Auth, hides Save, shows a wrong chip and two look-alike icons
- **Wrong:** (a) no Auth tab; (b) "Save as Endpoint…" appears only after a response (`ScratchpadPanel.tsx` line 164); (c) amber "No base URL" chip though full addresses are expected; (d) two `>_` icons side by side; (e) header "Scratchpad — not saved", a name the owner did not understand; (f) 404 errors in the console on open.
- **Evidence:** `44-scratchpad-empty.png`.
- **Change:** Add an Auth tab (never saved). Always show Save. Remove the chip. Merge the two icons into one cURL menu. Rename the tab "New request" and drop the "— not saved" row.
- **Size / priority:** M / **P2**. **Backlog:** `UX-scratchpad-no-base-url-chip`, `UX-scratchpad-no-project-404s` (open); rest new.
- **Files:** `features/request/components/ScratchpadPanel.tsx`, `ScratchpadEditors.tsx`, `components/workspace/TabBar.tsx`.

### A-36 The "could not connect" message is a 40-word paragraph
- **Evidence:** `46-scratchpad-network-error.png`.
- **Change:** Heading "Could not connect", two short lines ("Server unreachable", "Blocked by the browser (CORS)") each with an "i" tooltip. Never mention CORS in the desktop app.
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `lib/requestDispatcher.ts`, `ResponseViewer.tsx`.

### A-37 "Search everywhere" misses common commands and ranks other projects first
- **Wrong:** "import", "export", "settings", "quick" find no command. Other projects' results come before the open project's. "cancel invoices" and "POST invoices" find nothing though "Invoices cancel" exists. Footer is a 25-word sentence.
- **Evidence:** `42-palette-everywhere.png`.
- **Change:** Add commands: New request, New endpoint, New folder, Import, Export project, Project settings, Open variables, Switch login, Log out. Current project first. Words in any order, method included. Footer "↑↓ move · Enter open".
- **Size / priority:** M / **P2**. **Backlog:** `UX-search-word-order`, `UX-palette-focus` (open); ranking and commands new.
- **Files:** `components/workspace/CommandPalette.tsx`, `features/endpoints/components/GlobalSearchResults.tsx`.

### A-38 The sidebar filter is hidden behind a small magnifier
- **Evidence:** `25-pms-project.png`, `41-palette-ctrlk.png`.
- **Change:** Always show a one-line "Filter  Ctrl+K" box above the tree; a "Search  Shift Shift" field in the top bar.
```
BEFORE  ENDPOINTS      [q][folder+][+]     AFTER  ENDPOINTS         [folder+][+]
        > Backup                                  [ Filter      Ctrl+K ]
```
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `features/endpoints/components/EndpointPanel.tsx`, `components/workspace/TopBar.tsx`.

### A-39 The shortcut list has no keys for the most common actions
- **Wrong:** Nothing for new request, new endpoint, full screen response, next/previous tab, or the four views; "Search everywhere" is listed twice.
- **Evidence:** `37-shortcuts-dialog.png`.
- **Change:** Alt+T, Alt+N, Alt+F, Alt+←/→, Alt+1–4; merge the duplicate row; add a "Postman" column.
- **Size / priority:** S / **P2**. **Backlog:** `UX-postman-shortcut-map`. **Files:** the shortcuts dialog, `pages/WorkspacePage.tsx`.

### A-40 A project row has no right-click menu, and its delete icon sits beside the gear
- **Evidence:** `25-pms-project.png`.
- **Change:** A "…" and right-click menu: Settings, Rename, Export, Delete. Remove the bare trash icon.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `features/projects/components/ProjectNavItem.tsx`.

### A-41 The endpoint menu offers both "Edit" and "Rename"
- **Evidence:** `49-endpoint-context-menu.png`.
- **Change:** Rename "Edit" to "Details…" and move it below Rename.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `features/endpoints/components/EndpointRow.tsx`.

### A-42 Project Settings can open twice, and its tab title does not always name the project
- **Evidence:** `59-login-switcher.png`, `70-workflow-template-new.png` (two tabs titled "Project Settings").
- **Change:** One settings tab per project; title is always gear + project name.
- **Size / priority:** S / **P2**. **Backlog:** new. **Files:** `lib/store.ts`, `TabBar.tsx`, `ProjectSettingsView.tsx`.

### A-43 Open tabs and the last project do not come back after a reload or a new sign-in
- **Wrong:** Endpoint and Workflow tabs are lost (settings tabs survive). After sign-in nothing is selected, under the text "pick up where you left off".
- **Evidence:** `03-home-1440.png`; a live reload dropped the endpoint and Workflow tabs.
- **Change:** Remember, per person and browser, the last project, the open tabs and the active one; keep unsaved drafts too.
- **Size / priority:** M / **P1**. **Backlog:** part of `UX-tabs-postman-gestures` (ranked P2); split out and raise.
- **Files:** `lib/store.ts`, `pages/WorkspacePage.tsx`.

### A-44 Clicking a Workflow template twice leaves two "Untitled Workflow" tabs
- **Evidence:** `70-workflow-template-new.png`; the untouched tab later triggers the browser's "Leave site?" prompt.
- **Change:** Reuse an untouched "Untitled Workflow" tab and do not count it as unsaved.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `ScenarioSuitePanel.tsx`, `lib/store.ts`.

### A-45 Sign-in screen: the form sits low, and "Create one" is offered though sign-up is by invitation
- **Evidence:** `01-login-light-1440.png`, `02-login-token.png`. The two mode buttons are not marked as tabs for screen readers.
- **Change:** Centre logo and form together; hide "Create one" when registration is closed; Token helper "From Profile → Access Token"; mark the buttons as tabs.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** the login page under `pages/`.

### A-46 Empty states explain in sentences
- **Where:** home cards, Workflow templates in the sidebar, "No response yet", Examples, Extractions (exact text in section 3).
- **Evidence:** `05-new-project-created.png`, `07-run-view-empty-1440-dark.png`.
- **Change:** One pattern everywhere: icon, 2–4 words, one button; the sentence becomes the button's tooltip.
- **Size / priority:** S / **P2**. **Backlog:** new.
- **Files:** `pages/WorkspacePage.tsx`, `ScenarioSuitePanel.tsx`, `ResponseViewer.tsx`, `features/examples/components/ExampleManager.tsx`.

### A-47 Creating a project pops a two-sentence notice about the environment
- **Evidence:** `05-new-project-created.png`.
- **Change:** No message; pulse the environment picker once.
- **Size / priority:** S / **P3**. **Backlog:** `UX-project-create-side-effects`. **Files:** `TopBar.tsx`.

### A-48 The top bar is a row of five small unlabeled icons and a green dot
- **Evidence:** `03-home-1440.png`.
- **Change:**
```
BEFORE  [development v]   (↻)(⇪)(☼)({})(⌨) •   test@example.com  Log out
AFTER   [ Search ⇧⇧ ]  [development v] [Default v]   Import v   {} Variables   (T) v
```
Label Variables and Import; show the status dot only when offline; move refresh, theme, shortcuts, Profile and Log out under an avatar menu.
- **Size / priority:** M / **P2**. **Backlog:** new. Owner taste call (question 3). **Files:** `TopBar.tsx`.

### A-49 A view-only member gets "unsaved" marks and a leave warning for changes they cannot save
- **Evidence:** `66-viewonly-contract.png`; logout dialog "1 open tab … has unsaved changes."
- **Change:** For view-only members: no unsaved dot, no leave warning; show the "View only" lock from the moment the endpoint opens.
- **Size / priority:** S / **P3**. **Backlog:** near `UX-restricted-notice-what-you-can-do`. **Files:** `TabBar.tsx`, `RequestPanel.tsx`, `TopBar.tsx`.

### A-50 In the light theme, names on the summary card look like errors
- **Evidence:** `28-synced-post-run-light-1440.png` ("Request DTO" in the Send button's red-orange).
- **Change:** Normal text colour, underline on hover. Check `DESIGN.md` first.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `EndpointSummaryCard.tsx`.

### A-51 The login menu in the top bar is headed "Status in development / EVERYTHING ELSE"
- **Evidence:** `59-login-switcher.png`.
- **Change:** No heading for a single area; rename the default area "All endpoints"; show each login's state as a dot on its row.
- **Size / priority:** S / **P3**. **Backlog:** new. **Files:** `components/workspace/LoginSwitcher.tsx`, `AreaLoginGroup.tsx`.

### A-52 An Example opened in its own tab shows "No response yet"
- **Where:** Endpoint → Examples → "Open" on a saved example.
- **Wrong:** The tab shows the saved request but the response area says "No response yet", although the example was saved from a 200 response. A History tab shows its recorded response at once. Seen once, on a fresh example.
- **Evidence:** `77-example-open.png`.
- **Change:** Show the example's saved response (status, headers, body) when the tab opens, marked "saved" until a new Send replaces it.
- **Size / priority:** S–M / **P1**. **Backlog:** new. **Files:** `features/examples/components/ExampleManager.tsx`, `features/request/components/RequestPanel.tsx`. Reproduce first with the `bug-fix` skill.

### A-53 Keyboard: reaching the request from the top takes a walk through the whole sidebar
- **Wrong:** Tab from the top bar passes 10 top-bar controls, then every sidebar row. There is no "skip to request" link (Ctrl+L does focus the address).
- **Change:** A hidden "Skip to request" link as the first tab stop; F6 cycles sidebar, request, response.
- **Size / priority:** S / **P3**. **Backlog:** new (the response tree's tab stops are already queued as `UX-response-tree-roving-focus`). **Files:** `pages/WorkspacePage.tsx`.

### A-54 A 422 names the wrong fields only in JSON
- **Where:** Send a POST with a missing required field.
- **Wrong:** The response lists `errors.name`, but the body form does not mark the "name" row.
- **Evidence:** live 422 on "Create project".
- **Change:** For a 422 with Laravel's `errors` shape, put a red edge and the message as tooltip on each matching body row.
- **Size / priority:** M / **P3** (a differentiator from Postman, not a fix). **Backlog:** new. **Files:** `features/request/components/FormBodyEditor.tsx`, `RequestPanel.tsx`.

## 3. Wordiness inventory

| Screen | Exact text now | Proposed |
|:--|:--|:--|
| Home, no project | "Pick one from the sidebar to pick up where you left off" | remove |
| Home, empty project (empty state) | "Save a request — method + path — that you can send, document and validate." | card "New endpoint", sentence as tooltip |
| Same | "Bring in a Postman collection, OpenAPI file or cURL command from Import in the top bar." | button "Import" that opens the dialog |
| Same | "Chain endpoints into steps that run in order, or race one request from many threads." | card "New workflow", tooltip |
| Sidebar Workflows (empty state) | "No workflows yet — start from a template:" + two descriptions | "No workflows" + buttons "Race one endpoint", "Login → setup → race", "Blank" |
| New project | toast "Using the development environment. Change it from the environment selector in the top bar." | remove; pulse the picker |
| New Endpoint | "The expected shape of this endpoint's request body — reuse one from another endpoint to keep both in sync, or leave unset." | tooltip on the label |
| Base URL popup | "No base URL is set for this project or environment — the request below has no resolvable host." | field "Base URL" + Save |
| Same | "Turning it off sends the URL exactly as typed, with no auth, for this request only." | link "Send as typed", tooltip |
| Run view, synced | "Not saved: managed by sync. A method or path you change here is used by Send only." | lock icon in the address bar, tooltip |
| Run view, synced | "Single object, not under data" | remove from Run view |
| Run view | "None defined — define in Contract →" | "None" + small "+" button |
| Response (empty state) | "Send this request to inspect its status, body, headers and timing here." | remove; keep "No response yet" |
| Response | "Save this response shape as your contract?" | button "Use this response" in the summary card |
| Auth tab | "Appends Authorization: Bearer <value> to every request. Use {{variable}} to reference an environment variable." | placeholder "{{token}} or paste"; tooltip |
| Auth tab | "Prefix sent before the token (e.g. Token, ApiKey). Defaults to Bearer." | placeholder "Bearer" only |
| Auth tab | "Auth settings are inherited from the project's default auth (No Auth), set in Project Settings → Auth." | "From project: No Auth" + gear link |
| Headers tab | "Inherited rows are set in Project Settings → Headers." | gear icon on the inherited rows, tooltip |
| Extractions (empty state) | "No extraction rules. Add a rule to capture a response value into a variable after each request." | "No rules" + "Add rule"; tooltip |
| Contract (empty state) | "Contracts catch bad requests and drifted responses automatically — before your users do." + 55-word paragraph | "No contract yet" + 2 buttons + "What is a contract?" |
| Contract | "The shape your API returns. Postboy checks every live response against it and flags drift. One Resource can serve many endpoints; the shape controls say how this endpoint wraps it." | already behind an "i"; shorten to the first sentence |
| Contract, view-only | "You have view-only access to this project's contracts. Ask the project owner for edit access." | lock icon + "View only", tooltip |
| Examples (empty state) | "Save a request/response pair here to document expected behavior and reuse it as a regression reference." | "No examples" + "Save current as example" |
| History (empty state) | "Send a request to this endpoint to see it recorded here." | "No requests yet" |
| Quick request tab | "Scratchpad — not saved" | remove the row |
| Network error | "Could not connect — the server may be unreachable, or blocking cross-origin requests (CORS), a browser-only restriction Postboy's desktop app doesn't hit. Check the server's CORS config, or switch to the desktop app" | "Could not connect" + two short lines with tooltips |
| Variables, Global | "Private to your account and synced across the web and desktop apps. Teammates never see these — use Project variables for anything the team should share." | lock icon + "Only you", tooltip |
| Variables, overrides | "None yet. An override swaps one of this project's shared values, say a login, for your own; teammates keep the shared one. Click Override a shared variable below to add one." | "None yet"; heading "My values for this project (i)" |
| Variables | "Shortcuts: type {{ in a new variable's name above, or hover any {{variable}} in a request or Workflow and type your value there." | remove |
| Variables, Project | "One value shared by every environment. An environment that sets its own value uses that instead." | the existing "i" icon |
| Settings Overview | "Shown as the host on the Base URL chip at the start of the URL bar (click it for the full value), and editable as a shortcut from the Variables panel — both edit this same field. Mix static text with {{variable}} segments as usual." | remove; placeholder "https://api.example.com or {{apiHost}}" |
| Settings Overview | "Strips this exact text (a literal match, not a pattern) from every endpoint's path, query params, headers, and auth config in this project. Useful for cleaning up junk variable syntax left over from an import." | move to closed "Maintenance"; one line "Removes this exact text from every endpoint" |
| Settings Overview, Export | three paragraphs, about 150 words ("Download this project as a Postman Collection v2.1 file…", "Off: every variable is exported with an empty value…", "Needs Include variable values. Off: a variable whose name looks like a credential…") | "Export to Postman" + two switches "Include values", "Include credentials"; closed "What is included?" |
| Settings Auth | "An area is a set of folders and endpoints that log in the same way…" and "Every endpoint set to "Inherit from Project" sends its area's login…" (about 150 words) | "Logins (i)" |
| Settings Auth | "One setup for every environment and everyone on the project. Put what differs … in {{variables}}." + "Once you pick a login endpoint, Postboy logs in for you…" (about 90 words) | closed section "Log in automatically (i)" |
| Settings Auth | "Sent instead of the login endpoint's own body. The field names on the right are the JSON body keys…" | tooltip on "Username" |
| Settings Auth | "Variable this login saves its token in — reference it as {{token}}. Each login has its own." | tooltip on "Token variable" |
| Settings Auth | "Select endpoints to switch their own auth to Inherit from Project (or No Auth) in one batch — e.g. select all, then deselect a login endpoint that needs its own auth." | button "Reassign endpoint auth…" with tooltip |
| Settings Members | five role sentences | role menu descriptions and badge tooltips |
| Settings Integrations | 95-word paragraph "A backend can push its OpenAPI contract to this project…" | "Your backend pushes its OpenAPI contract here. (i)" |
| Settings Integrations | "A personal code pushes your local work as you, so Postboy knows who pushed…" | "Push your local work as you. (i)" |
| Settings Integrations | "The key the backend sends with each push, e.g. pms. Lowercase letters, digits and hyphens." | placeholder "key, e.g. pms" |
| Settings Contract Health | "Which endpoints have no request schema, no linked resource, or examples that no longer match the current contract. Click a row to open that endpoint." | remove |
| Import dialog | "Supports Postman Collection v2.0 and v2.1 with any environment and globals files, which never overwrite existing endpoints or values (into a synced project a collection enriches its synced endpoints instead), and OpenAPI 3.x JSON documents, which update the endpoints an earlier import created." | "Postman v2.0/v2.1 or OpenAPI 3 (.json)" + "i" tooltip |
| Search everywhere | "Type to search endpoints, resources, workflows, variables, environments, and projects. Press Shift twice to open this from anywhere." | "↑↓ move · Enter open" |
| Workflow editor | "How many requests fire at once, per step." / "Wait before each thread starts, in milliseconds." | labels "Threads", "Pause between steps (ms)" |
| Workflow editor | "Continue on failure — don't fail the run if this step fails" / "Skip in runs — Run leaves this step out and sends nothing for it" | "Continue on failure", "Skip", tooltips |
| Workflow editor | "Each thread must… — checked against every thread's own response" / "Whole batch must… — counts responses by status across all of this step's threads" | "Each thread (i)", "Whole batch (i)" |
| Workflow editor | "Example — 5 threads redeem one coupon. "Each thread must: status is 200" fails as soon as one thread is refused; …" on every step | once, in the "Whole batch" tooltip |
| Workflow editor | "(optional)" on Query Params, Headers, Body, Assertions, Extract Variables, Description | remove all |
| Workflow editor | "Set Auth to Inherit from Project to pick which login this step runs as." | tooltip on a disabled "Run as" menu |
| Workflow run | "Compare needs 2 runs — run again to get a second" / "Select 2 runs to compare" | disabled "Compare" with that text as tooltip |
| Sign-in | "Enter your credentials to access your workspace." | remove |
| Sign-in, Token | "Copy it from Profile → Access Token, or ask whoever gave you access." | "From Profile → Access Token" |

## 4. Missing for Postman parity

- **A "+" to start a new request tab** (A-07). Not queued.
- **Enter sends** (A-08). Queued as `UX-url-enter-no-send`.
- **Tabs and the last project restored after reload** (A-43); preview tabs, drag to reorder, middle-click to close, reopen closed tab. Queued as `UX-tabs-postman-gestures`.
- **An always-visible search box** in the sidebar and top bar (A-38). Not queued.
- **Find in response with next/previous and a count**, search in Raw, wrap toggle (A-27, A-28); save response to a file, cookies tab, timing breakdown. Queued as `UX-response-tools-gap`.
- **Auth in a quick request and saving before sending** (A-35). Not queued.
- **One workspace at a time** with its own environments (A-03). Not queued.
- **Import and Export together in one obvious menu and in search** (A-16, A-37). Queued as `UX-export-findability`, `UX-postman-first-run-import`.
- **Global "what did I send" history across endpoints.** Queued as `UX-postman-history-global`.
- **Code snippets beyond cURL** (fetch, Python). Queued as `UX-postman-code-snippets`.
- **A body on GET requests.** The Body tab is disabled for GET; Postman allows it. Not queued, low value.
- **File upload fields (multipart form-data).** The body modes are Form (JSON rows), Urlencoded and Raw; I found no file field. A Postman user reads "Form" as form-data. Not verified in code beyond the Run view; check before queuing.
- **Folder-level settings** (auth or variables on a folder). Postboy answers this with auth areas; say so in a "Coming from Postman" map. Queued as `UX-postman-terminology-map`.
- **Shortcut parity** (A-39). Queued as `UX-postman-shortcut-map`.

## 5. Recommended build order

**Groups that touch the same files and cannot be built in parallel**
- *Run view shell:* A-01, A-02, A-26, A-34, A-25, A-10, A-52 (`RequestPanel.tsx`, `ResponseViewer.tsx`, `EndpointSummaryCard.tsx`, `URLBar.tsx`). Order: A-10 → A-52 → A-01 → A-02 with A-26 → A-25 → A-34.
- *Response body:* A-27, A-28, A-29, A-30 (`ResponseBodyView.tsx`), after A-02.
- *Sidebar and tabs:* A-05 → A-06 → A-38 → A-07 → A-42 → A-43 → A-03 with A-04 (`ProjectPanel`, `EndpointRow`, `FolderRow`, `TabBar.tsx`, `lib/store.ts`). A-31, A-44, A-49 ride along in `TabBar.tsx`.
- *Address bar:* A-08, A-14 (`URLBar.tsx`), after A-25.
- *Quick request tab:* A-09, A-35, after A-07.
- *Settings:* A-15, A-16, A-17, A-18 are separate files and can run in parallel with each other and with everything above.
- *Workflows:* A-19 → A-20, A-44 (`features/scenarios/`), parallel with the rest.
- *Variables panel:* A-21, A-22, A-23, after the queued file split `EXTRACT-ENV-VARIABLES-COMPONENT`.
- *Search:* A-37, A-39 (`CommandPalette.tsx`), parallel.
- *Standalone:* A-11, A-12, A-13, A-24, A-32, A-33, A-36, A-45, A-46, A-47, A-48, A-50, A-51, A-53, A-54.

**Suggested waves**
1. Quick wins that remove confusion: A-10, A-12, A-08, A-05, A-32, A-52, A-09, A-42.
2. Space: A-01, A-02 with A-26, A-11, A-30.
3. Words: A-15, A-16, A-17, A-21, A-24, A-25, A-46, A-36, A-18.
4. Postman reflexes: A-07, A-38, A-43, A-37, A-39, A-35.
5. Big ones after the owner answers: A-03 with A-04, A-19, A-48, A-33.

**A weak free model could build these from a plan** (copy or layout changes in one or two files, clear before/after): A-05, A-06, A-08, A-09, A-12, A-13, A-16, A-17, A-18, A-20, A-21, A-23, A-24, A-26, A-29, A-30, A-36, A-38, A-39, A-40, A-41, A-45, A-46, A-47, A-50, A-51.

**These need a stronger model** (state, layout maths, root-cause work or security): A-01, A-02, A-03, A-04, A-07 (several tabs), A-10, A-11, A-14, A-15, A-19, A-22, A-25, A-27, A-28, A-32, A-33, A-35, A-37, A-42, A-43, A-44, A-48, A-49, A-52, A-53, A-54.

## 6. Questions only the owner can answer

1. **One project at a time in the sidebar?** (A-03) Today several can be open and tabs mix. *Recommendation:* yes, one project with a switcher at the top; tabs from another project switch you to it.
2. **Should the response area start collapsed before the first Send?** (A-01) *Recommendation:* yes, one thin row; 50/50 after a Send.
3. **Top bar: labels and an avatar menu, or keep the row of icons?** (A-48) *Recommendation:* label Variables and Import, move the rest under the avatar.
4. **Rename "Scratchpad" in the app?** (A-35) You said you did not know what it was. *Recommendation:* "New request", opened by the "+".
5. **Denser response lines (about 19px instead of 24px)?** (A-30) *Recommendation:* yes, it matches Postman and shows about 30% more.
6. **Should History rows and Examples use the same JSON tree as the Run view?** (A-11; already your open question `UX-readable-json-matches-tree`) *Recommendation:* yes, one way to read JSON everywhere.
7. **How firm should the app be about a pasted token?** (A-33) Warn only, or mask and offer "Move to my variable"? *Recommendation:* mask plus the one-click move; never block.
8. **Is "Form" the right name for the JSON rows editor?** Postman users read it as form-data. *Recommendation:* keep the rule (rows first) but label the three modes "Fields", "Urlencoded", "Raw", and add file upload fields later if your projects need them.