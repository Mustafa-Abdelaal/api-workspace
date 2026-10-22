# Findings — 2026-10-22 cold task test (`/ux-audit tasks core`)

Every open finding from the run, P0 → P3, in the `/ux-audit` §5 format. **Jobs** names the task-bank jobs and
tester sessions that hit it (S Postman switcher · N first-time developer · Q QA without edit rights · K keyboard);
per-job detail is in [`tasks.md`](tasks.md). Causes were confirmed in `frontend/src/` at the lines given.
Screenshots sit in the working copy's `.playwright-mcp/ux-tasks/` (gitignored); the ones findings cite are copied to
`screenshots/`.

Severity: **P0** blocks a core job / data loss / WCAG A · **P1** major friction, misleading state or a secret shown ·
**P2** friction with a workaround · **P3** polish. Size: **S** frontend ≤ ~3 files on an existing pattern · **M**
several components or new UI state · **L** backend/schema or cross-cutting.

---

## P1

### UX-endpoint-move-no-visible — a request can't be moved into a group without dragging ⚑
- **Severity** P1 · **Persona** Both · **Lens** Discoverability, Efficiency · **Size** S (Move to…) · M (multi-select)
- **Jobs** T-FLD-01 **failed** for S, N and K: every tester ran out of budget part-way (S and N moved the four seeded
  requests through the Edit dialog, not the fifth). K (keyboard only) moved one
  request in ~16 key presses (Tab into the row's "…", Edit, 7 Tabs through the form to *Folder*, Save), and after Save
  focus jumped out of the tree to the URL bar's `>_` button (`T-FLD-01-K-1.png`).
- **Evidence** Dragging never registered for either tester (the grip is `opacity-0` until hover, `EndpointRow.tsx:200`);
  the endpoint's "…" and right-click menus have *Add to favorites / Edit / Duplicate / Delete* and no **Move to…**
  (`EndpointRow.tsx:380-425`), although folders have one (`FolderRow.tsx:391/425/452`). The only non-drag route is
  Edit → *Folder (optional)* → Save: 4–5 actions per request, and each Save opens the request in a new tab. No
  multi-select. Screenshots `T-FLD-01-S-1.png`, `T-FLD-01-N-1.png`. (Drag works for people; the e2e release gate
  covers it. Testers' synthetic drags may be too fast, so the failure is the missing alternative, not drag itself.)
- **Repro** Sign in → Bookshop → new folder "Books" → try to put Get book in it without dragging.
- **Why it matters** Organizing a project is a first-hour job, and drag is mouse-only and imprecise. A keyboard user
  (WCAG 2.1.1) and anyone whose drag misses has a 5-step-per-row workaround.
- **Direction** Add **Move to…** to the endpoint's "…" and right-click menus, reusing the folder Move-to picker (S).
  Later, multi-select in the tree with a bulk Move to… (M).
- **Fix-now?** S part yes (existing picker, menu item).

### UX-settings-entry-hidden — Project Settings has no visible way in ⚑
- **Severity** P1 · **Persona** Both · **Lens** Discoverability · **Size** S
- **Jobs** T-AUTH-01, T-AUTH-02, T-PRJ-01, T-PRJ-02 (S, N): every tester got there only by hovering the project row.
  N first clicked the request's *AUTHENTICATION None · inherited* strip, which leads to the Auth tab: "Auth settings
  are inherited from the project's default configuration", with no link to it.
- **Evidence** The project row's gear is `hidden group-hover:flex group-focus-within:flex` (`ProjectNavItem.tsx:185`).
  The other ways in are the Base URL chip's popover (`URLBar.tsx:169`), the palette and a deep link
  ([inventory](inventory.md)). Behind it: Default Auth, Login Token Automation, Default Headers, Members, Contract
  Health, Integrations, Export.
- **Repro** Sign in → look for where the project's auth or members are set without hovering anything.
- **Why it matters** Owner preference 17. The whole project configuration sits behind one hover target, and the
  request's *inherited* copy points at a place it doesn't link to.
- **Direction** Show the gear (or a *Settings* label) always on the selected project's row, and link the Auth tab's
  "inherited from the project's default configuration" and the Headers tab's project-header note to the matching
  Settings tab.
- **Fix-now?** Yes (S, existing button, copy links).

### UX-scratchpad-save-flow — saving a quick request goes through "Import from cURL" and breaks it ⚑
- **Severity** P1 · **Persona** Both · **Lens** Clarity, Feedback/state · **Size** M
- **Jobs** T-REQ-02 detour for S and N; it caused a failed first Send in T-REQ-03 (N) and a reassign in T-AUTH-01.
- **Evidence** *Save as Endpoint…* (`ScratchpadPanel.tsx:138`) opens a dialog titled **Import from cURL**
  (`CurlImportDialog.tsx:301`) with no name, project or folder field. The name is the last path segment ("books",
  `:229`); the auth is the cURL's, so a request with no auth saves `auth_type: none` and opts out of the project's
  auth (`:231-241`; DB: List books `none` for S and N). The host matching the project's base URL is silently
  replaced by an amber `{{apiHost}}` chip, and with *No Environment* selected the request that just worked fails:
  "The URL contains unresolved variable: {{apiHost}}…" (`T-REQ-02-S-1.png`, `T-REQ-03-N-1.png`).
- **Repro** Sign in → *Or send a quick request* → `http://localhost:5199/books` → Send → *Save as Endpoint…*.
- **Why it matters** Send-then-keep is the first loop every user runs. Three surprises in one save (wrong dialog,
  wrong name, request no longer sends) teach a beginner the app is fragile.
- **Direction** A save dialog of its own: name prefilled *GET /books*, project and folder pickers; auth **inherit**
  when the cURL carries none; when the host is swapped for `{{apiHost}}`, say so in the dialog and select the
  environment whose value matches if none is selected.
- **Fix-now?** No: M (new dialog state and environment selection).

### UX-variable-chip-secret-shown — hovering `{{password}}` shows the team's password ⚑
- **Severity** P1 · **Persona** Both (every member) · **Lens** Accessibility of secrets / Consistency · **Size** S
- **Jobs** T-VAR-02 (Q): the popover read "password = secret".
- **Evidence** The chip popover renders `${varKey} = ${resolvedLabel}` unmasked (`variableChips.tsx:53-55/96-97`);
  the Variables panel masks the same keys with `looksSecretLike` (`GlobalVariablesPanel.tsx:216/379/780`).
- **Repro** Sign in as any member → open *Log in* → hover `{{password}}` in the body.
- **Why it matters** Owner preference 10 (secrets masked wherever others can read them). Hover is also how people
  look for the override field, so the secret shows during screen shares and pairing.
- **Direction** Mask secret-like values in the popover (and in `{{` autocomplete suggestions, same helper) with a
  reveal toggle, as the panel does.
- **Fix-now?** Yes (S, existing helper).

### UX-token-automation-silent — Login Token Automation never says what it does or that it worked ⚑
- **Severity** P1 · **Persona** Both · **Lens** Clarity, Feedback/state · **Size** S
- **Jobs** T-AUTH-02 (S) ended **UNSURE**, although the check passes: "Nothing on screen says the app will log in
  again by itself"; N found two overlapping mechanisms (Extractions and this section) and couldn't tell them apart.
- **Evidence** The section is a bare heading (`LoginTokenAutomationSection.tsx:137`) with no line saying it logs in
  on first need and once after a 401. Only errors render (`:246`); a successful **Refresh Token** shows nothing, and
  the token variable then reads "(empty)" in the panel (the value went to the member's own override). The path
  placeholder `data.user.token.access_token` looks like a value; the username/password placeholder is cut off
  ("Independent of the login e…", `:186/207`). Screenshot `T-AUTH-02-S-1.png`.
- **Why it matters** The owner's main auth workflow (users.md, theme 1) is invisible when it works.
- **Direction** One line under the heading ("Logs in for you the first time a request needs the token, and again
  after a 401"); a success toast on Refresh ("Logged in as {{email}} · token saved as your {{token}}"); placeholder
  "e.g. data.token"; shorter field hints; a one-line pointer from the Extractions tab's token template to this
  section ("Want it refreshed automatically? Use Login Token Automation").
- **Fix-now?** Yes (S, copy and a toast).

---

## P2

### UX-history-no-sender — History doesn't say who sent each request ⚑
- **Severity** P2 · **Persona** Both · **Lens** Clarity · **Size** L (schema)
- **Jobs** T-HIS-01 (N UNSURE, Q assumed), T-HIS-02 (S): "nothing shows who sent each history entry", so testers
  couldn't tell a teammate's failure from their own. Workflow run history shows the runner ("Nora Newdev").
- **Evidence** `request_history_entries` has no sender (`RequestHistoryEntry.php` fillable); `JournalRow.tsx` shows
  status, URL, time.
- **Why it matters** History is shared by the team (ADR 022); "what did *they* send" is its main job.
- **Direction** **A (recommended):** record the sender on new entries (additive column + Resource field) and show the
  name on each row, plus a *Mine / Everyone* filter. **B:** frontend-only *Mine* marker using a local list of entry
  ids this browser created (no schema change, but lost across devices).
- **Decision needed** A or B; A is an additive migration and Resource field (CLAUDE.md Rule 10 allows additive).

### UX-row-actions-hover-only — rename, favorite, duplicate and delete appear only on hover ⚑
- **Severity** P2 · **Persona** Both · **Lens** Discoverability · **Size** S
- **Jobs** T-REQ-02 (S, N): both tried double-click to rename a request (it only selects text) and found Rename as
  *… → Edit*; T-FLD-02 worked through the folder's hover "…".
- **Evidence** The endpoint action cluster is `w-0 group-hover:w-[106px]` and the narrow-row "…" is
  `opacity-0 group-hover:opacity-100` (`EndpointRow.tsx:300/373`); folders the same (`FolderRow.tsx:371/410`); no
  endpoint *Rename* item, no double-click rename on endpoints (folders have it, `FolderRow.tsx:343`).
  [Inventory](inventory.md).
- **Why it matters** Owner preference 17 (hover is an accelerator, never the only path) meets preference 5 (no
  hover-icon clutter on every row): it needs the owner's call.
- **Options** **A (recommended):** the "…" is always visible on the active row (the open request) and on keyboard
  focus, hover-only elsewhere; add **Rename** to the endpoint menu and double-click rename like folders. **B:** a
  faint "…" on every row at all times (VS Code-style), plus the same Rename.
- **Decision needed** A or B.

### UX-phantom-unsaved — a body stored in another JSON format reads as "Unsaved" on open
- **Severity** P2 · **Persona** Both (incl. QA without edit rights) · **Lens** Feedback/state · **Size** S
- **Jobs** Every session: Create book and Log in show *Unsaved* (and the tab's dirty dot) right after opening, with
  no edits; logout then warns "2 open tabs … have unsaved changes"; QA saw it on view-only tabs; N saw it again after
  moving an endpoint with the Edit dialog.
- **Evidence** The status follows the computed diff (`RequestPanel.tsx:166-178`, `:383-388`).
  Confirmed live (`diag-phantom-unsaved.png`): the tooltip reads *Changes to save: Body:
  ~~[form] {"title":"","author":""}~~ → [form] { "title": "", "author": "" }*. The body is compared as text, so the
  Form's re-serialisation of a compactly stored body counts as a change. **Mostly a fixture artifact:** the app and
  Source Sync store 2-space JSON, and only the 5 seeded compact bodies in the dev DB trigger it (the seed now stores
  2-space bodies). Real triggers remain: a body created through the API in another format, or a Postman raw body
  formatted differently.
- **Repro** Sign in → open *Create book* → don't touch anything → the status reads *Unsaved*.
- **Why it matters** A false unsaved state trains people to ignore the real one, and *Discard and log out* becomes a
  habit that will one day discard real work.
- **Direction** Compare JSON bodies semantically (parse both, compare values and key order) in the diff, falling
  back to text only when either side isn't JSON.
- **Fix-now?** Yes (S).

### UX-response-tree-wrapped-list — a `{data:[…]}` list opens with every item collapsed
- **Severity** P2 · **Persona** Both · **Lens** Clarity, Efficiency · **Size** S
- **Jobs** T-REQ-01 for S, N and Q: all three switched to Raw to read the titles ("› 4 fields" ×3); Pretty resets
  after each Send.
- **Evidence** `JsonTreeNode.tsx:148` expands `depth < 2`: root and `data` open, items closed. Laravel and most JSON
  APIs wrap lists in `data`. Q also read `published_year: 1969` as a number in Pretty (strings unquoted).
- **Direction** Show a one-line preview on a collapsed object (`{ id: 1, title: "Dune Messiah", … }`, as browser
  devtools do), and quote string values. Keep the expansion depth.
- **Fix-now?** Yes (S).

### UX-extract-template-path — the token template stores nothing for a wrapped login response
- **Severity** P2 · **Persona** Both · **Lens** Feedback/state · **Size** S
- **Jobs** T-VAR-04 detour for S and N.
- **Evidence** *Templates → Extract token from response* inserts `$.token` (`ScriptsEditor.tsx:54-75`); this API
  returns `data.token`, the rule matches nothing, and nothing says so: the variable stays "(empty)". N's fix came
  from the JSON-path suggestions, which drop the `$.` and made her doubt the path.
  K also fixed the path from the suggestions, then ran out of budget looking for proof the token was stored: no
  message says a rule stored a value, and the Variables panel has no tab for the environment the rule writes to
  (`T-VAR-04-K-1.png`).
- **Direction** When the tab has a last response, the template picks the token path it finds (`token`,
  `access_token`, under `data` too); after a Send, each rule shows its result on its row ("✓ token updated" or "No
  value at $.token").
- **Fix-now?** Yes (S).

### UX-auth-strip-shows-saved — the summary card's auth contradicts the Auth tab while editing
- **Severity** P2 · **Persona** Both · **Lens** Feedback/state · **Size** S
- **Jobs** T-REQ-04 (S, N): after choosing Bearer or Basic, the strip still said "AUTHENTICATION None · inherited".
- **Evidence** `EndpointSummaryCard.tsx:160-176` reads the saved endpoint's `auth_type`, not the draft.
- **Direction** Read the draft auth and mark it "(unsaved)" until saved.
- **Fix-now?** Yes (S).

### UX-contract-save-wrapped-list — saving a list response as a contract makes duplicates
- **Severity** P2 · **Persona** Beginner · **Lens** Clarity · **Size** M
- **Jobs** T-CON-01 (N detour): the dialog footer read 'Will create "List Books" — 0 fields: no fields' with
  *Create* disabled and no reason; *Save as its own Resource →* created "Data" at once; the result was three
  resources (List Books, Data and the existing Book) instead of "a list of Book inside data". S's route (link Book)
  defaulted to *Object* for a list response.
- **Evidence** `ExtractResourceDialog.tsx:343` (Create needs a root field or an extracted branch); the dialog doesn't
  recognise the `data` wrapper the contract page supports (*Response is inside a data key*, List shape).
- **Direction** For a single-key wrapper holding a list, offer "List of ⟨item⟩ inside `data`": create (or reuse a
  matching existing Resource, by field names) one item Resource and set shape List + wrapped. Say why Create is
  disabled when it is. Linking a Resource to a list response defaults the shape to List.
- **Fix-now?** No (M).

### UX-project-variable-copies — "Project" variables are copies in each environment, then vanish from view ⚑
- **Severity** P2 · **Persona** Both · **Lens** Clarity · **Size** M
- **Jobs** T-VAR-03 (S, N): toast "Variable added to 2 environments"; afterwards the Project tab doesn't list it
  (only Compare or expanding an environment shows it); the explanation "value (used to seed every environment)" is a
  placeholder cut to "value". Both expected one project-wide value and doubted a later environment gets it.
- **Evidence** `GlobalVariablesPanel.tsx:537` (Project tab *Add Variable* seeds environments); the inventory found no
  direct UI for a flat project variable, although `project_variables` exists and resolves below environments.
- **Options** **A (recommended):** the Project tab lists project variables as real single values (the
  `project_variables` scope) and *Add Variable* creates one; per-environment values stay in each environment.
  **B:** keep seeding, but list seeded keys in the Project tab as one row with per-environment values and say
  "copied into each environment, including new ones" if that's true (it isn't today).
- **Decision needed** A or B (a model choice the owner should confirm).

### UX-env-unselected-first-run — a new member starts on "No Environment" and every request fails
- **Severity** P2 · **Persona** Beginner, QA · **Lens** Feedback/state · **Size** S
- **Jobs** T-CON-02 (Q), T-REQ-03 (N): the first Send of a saved request failed on `{{apiHost}}`; only the amber chip
  and the error hint pointed at the selector.
- **Evidence** The selection is per person (F18) with no default; the error copy is good ("Select an environment that
  defines it…") but arrives after a failed Send.
- **Direction** When a member opens a project that has environments and has none selected, select the first
  non-production one (and say so in a toast with *Change*), or show the environment picker inline in the URL bar's
  unresolved state before Send.
- **Fix-now?** Needs a direction pick between auto-select and inline prompt; recommend auto-select (Postman keeps the
  last selected; a first selection is the analogue).

### UX-workflow-shared-literal-token — a race step with no login fails 5×401, and the fix stores a token for the team
- **Severity** P2 · **Persona** QA · **Lens** Feedback/state, Security · **Size** S
- **Jobs** T-WF-02 (Q detour): *Race a single endpoint* on Reserve book with *Inherit from Project* (project auth
  none) → 5×401 with no hint; the tester pasted a literal bearer token into the step, saved in clear in a workflow the
  whole team sees (DB: step `auth_config.token = tok-me-…`). Screenshots `T-WF-02-Q-1.png`, `T-WF-02-Q-2.png`.
- **Direction** When every thread of a step gets 401, the run says "All threads got 401: this request needs a login —
  use the *Login → setup → race* template or a token variable". A literal token typed into a step's Auth gets an inline
  warning ("Saved for the whole team: use a {{variable}}"), with a one-click *Store as my override*.
- **Fix-now?** Yes (S).

### UX-scratchpad-no-curl-copy — a quick request can't be copied as cURL
- **Severity** P2 · **Persona** Both · **Lens** Consistency, Efficiency · **Size** S
- **Jobs** T-REQ-05 **failed** for K: in the Scratchpad, Ctrl+Shift+C and Ctrl+E did nothing (no toast, nothing on the
  clipboard) although the shortcut list advertises both, and the `>_` button disappeared once a URL was typed
  (`T-REQ-05-K-1.png`). S passed the same job from a saved request.
- **Evidence** Copy/Edit as cURL and their shortcuts live in `RequestPanel.tsx:395-410` and `URLBar.tsx:404-426`
  (saved-request tabs); `ScratchpadPanel.tsx` only builds a cURL to hand to *Save as Endpoint…* (`:89-96`).
- **Direction** Give the Scratchpad the same cURL actions menu and shortcuts.
- **Fix-now?** Yes (S).

### UX-palette-focus — Search everywhere doesn't preselect its result or return focus to what it opened
- **Severity** P2 · **Persona** Power · **Lens** Accessibility, Efficiency · **Size** S
- **Jobs** T-SRCH-01 (K): done in 5 keys, but the only result wasn't highlighted (first Enter did nothing), and when
  the palette closed focus landed on the environment selector, not the opened request. From the sidebar, Tab skipped
  the method and URL and went to `>_` (T-VAR-04, K).
- **Direction** Highlight the first result as the query changes; after opening a result, focus the opened tab's URL
  field. Check the request bar's Tab order (method → URL → `>_` → Send).
- **Fix-now?** Yes (S).

### UX-settings-save-feedback — project settings save silently
- **Severity** P2 · **Persona** Both · **Lens** Feedback/state · **Size** S
- **Jobs** T-AUTH-01 (S, N): Default Auth *Save* only dims; T-PRJ-01 (S, N): a header row is committed by "+", with no
  Save or confirmation ("I wasn't sure whether + saves the row"); T-PRJ-03 (N): Overview *Save* and the Variables
  panel's Base URL confirm nothing.
- **Direction** A "Saved" toast or inline ✓ on each, matching the toasts the rest of the app uses; label the header
  add button *Add header*.
- **Fix-now?** Yes (S).

---

## P3

### UX-url-enter-no-send — Enter in the URL field doesn't send
- **Persona** Power · **Size** S · **Jobs** T-REQ-01 (S). Postman and Insomnia send on Enter in the URL bar; here only
  Ctrl+Enter does (`RequestPanel.tsx:391`). **Direction** Enter in the URL input sends (not while the `{{`
  autocomplete is open).

### UX-scratchpad-no-base-url-chip — "No base URL" warns next to a full URL
- **Persona** Beginner · **Size** S · **Jobs** T-REQ-01 (S, Q). The amber chip (`URLBar.tsx:66/106`) shows in the
  Scratchpad before and beside an absolute URL. **Direction** Hide the chip when the URL is absolute, and in the
  Scratchpad.

### UX-env-switch-stale-response — the old response stays after switching environment
- **Persona** Both · **Size** S · **Jobs** T-VAR-01 (Q, N): no mark that the shown response came from another
  environment; the response area never shows the URL that was called. **Direction** Show the called URL (host
  included) in the response header, and dim the response with "From Local" after a switch.

### UX-workflow-blank-copy — blank workflows read as race-only
- **Persona** Beginner · **Size** S · **Jobs** T-WF-03 (N): placeholders "Coupon Race" / "Tests duplicate coupon
  redemption" and race-oriented help for a simple check; the editor didn't scroll to a new step; the Log in endpoint's
  saved Extractions rule wasn't carried into the step. **Direction** Neutral placeholders, scroll to and focus a new
  step; offer the endpoint's saved rules as step extract rules when it's picked.

### UX-project-create-side-effects — creating a project switches the workspace and adds environments
- **Persona** Beginner · **Size** S · **Jobs** T-PRJ-03 (N): the new project became current and the open Bookshop
  tab started warning about `{{apiHost}}`; it came with *development* and *production* environments nobody asked for.
  **Direction** Say so in the create toast ("Created with development and production environments"), keep the open
  tabs' environment resolution with their own project.

### UX-viewonly-contract-nudge — QA is offered "Save as Resource" on a request they can't edit
- **Persona** QA · **Size** S · **Jobs** T-VAR-02 (Q). **Direction** Hide the contract nudge banner when the member
  can't edit (`RequestPanel.tsx:729`).

### UX-member-role-default — adding a member defaults to Backend (can edit)
- **Persona** Both · **Size** S · **Jobs** T-PRJ-02 (S): "a quick click on Add would give edit access". **Direction**
  Default to the least-privileged role, or no default so the role must be picked. (Taste call; recommend no default.)

---

## Existing IDs with new evidence

- **VAR-OVERRIDE-ADD** (proposed): the empty-state copy *did* lead S and Q to the hover path (8 and 9 actions), but
  S's first look was the environment selector, which has no manage entry, and the `{ }` icon is unlabeled. The owner
  couldn't find it; testers who read the empty state could. Keep the button; the copy is worth keeping too.
- **UX-workflow-run-view-scan** (promoted): T-WF-01 (Q) **UNSURE**: a run without assertions never says passed or
  failed ("no assertions"), and the workflow doesn't surface the contract drift the endpoint flags
  (`T-WF-01-Q-1.png`).
- **UX-postman-terminology-map** (promoted): S looked for Postman's places first (environment quick-look for personal
  values, collection Authorization for project auth) and found the right place second each time.
