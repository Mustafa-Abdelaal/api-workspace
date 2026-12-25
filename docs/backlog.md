# Feature Backlog

Items tracked here are explicitly deferred from active phases. They are **not** in scope until promoted to a phase doc — with one exception: S-size rows in the **UX Audit Queue** section (written by the `ux-audit` skill) count as promoted when the user runs `/ux-audit fix`. Each entry records the decision date, the reason for deferral, and enough design context to resume without re-litigating the decision.

---

## ⚑ Temporarily promoted 2026-12-17, re-approved 2026-12-22

**2026-12-22:** the first window ended on 2026-12-18 00:30 with 17 of these unbuilt. The owner re-approved all of them for the night run resumed on 2026-12-22 (run `20261207-202833`), so they are promoted until that run closes.

The owner promoted these for 24 hours so the night run can build them, and re-checks them afterwards. Anything not built by then is **not promoted** any more. Status and outcomes: [temporary-promotions-2026-12-17](product/temporary-promotions-2026-12-17.md).

`UX-curl-paste-address-bar`, `UX-use-as-variable-every-send`, `ENV-DUPLICATE`, `UX-folder-check-copy-results`, `UX-project-check`, `UX-workflow-step-bug-report`, `UX-sidebar-folders-remembered`, `UX-raw-body-beautify`, `UX-variables-filter`, `FOLDER-DUPLICATE`, `IAM-SSO-revoke-idle`, `UX-bug-report-size-cap`, `UX-folder-check-send-body`, `UX-postman-query-param-masking`, `UX-firefox-playwright-project`, `UX-new-request-tab-plus-rest`, `UX-tree-readability`, `UX-response-structure-readability`.

- `UX-tree-readability` and `UX-response-structure-readability`: the owner's 2026-12-17 answer lets the worker pick the design. Keep the pick small and reversible, and list the options weighed and the pick under `Decisions:`.
- `UX-new-request-tab-plus-rest`: what is still open in `UX-new-request-tab-plus` (a new-request keyboard shortcut on a key browsers don't reserve, added to the shortcut list; several quick-request tabs at once).

## Proposed 2026-12-24: from the research findings (not promoted)

Drawn from the 18 research reports in [research/findings](research/findings). Nothing here is promoted.

Shipped 2026-12-24: the direct-send HTTP cache false pass and misleading run-screen badge (`926bb884`); rate limits on login, register and IAM exchange, the redirect header leak and two missing blocked cloud addresses in the relay (`607531c0`); the desktop window, permission and certificate hole (`18abf28e`).

Shipped 2026-12-24: false contract alarms on number and true/false enums, silent Postman import losses (turned-off variables, `{{$guid}}` style) and big whole numbers shown wrong in the response tree (`566a97ff`).

Follow-ups from those fixes, *Proposed*:

- `DESKTOP-VIEW-RELOAD-BLANK` (P3, S): in the packaged app, **View > Reload** after the app has changed its address (for example to `/workspace`) probably gives a blank window; not tested.
- `VERIFY-ELECTRON` (P2, S): `scripts/verify.sh` does not check `electron/`. **Needs the owner's OK:** it changes a verification gate.
- `SEC-REDIRECT-NEUTRAL-HEADER` (P3, S): a secret in a custom header under a neutral name (`X-Client: {{secret}}`, typed by hand or a project default) still follows a redirect to another site through the proxy.
- `CONTRACT-EITHER-SHAPE` (P2, M): still open for the whole response. When the response body itself, or everything under `data`, is one of two Resources (`data: oneOf [Card, Wallet]`), the second still raises a false alarm: the endpoint links to one Resource, so there is no field to hold the second shape. The field part shipped 2026-12-25.
- `IMPORT-ENRICH-LOSSES` (P3, S): the enrich import says nothing about turned-off variables or Postman dynamic variables.
- `BIG-NUMBERS-REMAINING` (P3, S): keep big numbers exact in Save as Example and the remaining views.

Updates to the existing concurrency items are under [real concurrency](#proposed-2026-12-14-real-concurrency-needs-an-adr-first).

**Running requests in parallel**

### CONCURRENCY-IN-FLIGHT-COUNT The run screen says "in flight at once: N of M" (P1, M)
*Proposed.* You see how many requests really ran at the same time, and "unknown" when that can't be measured. First check that the packaged desktop app gets the browser's request timings. Report: [U4](research/findings/U4-run-results-visualization.md).

### CONCURRENCY-DESKTOP-LOCALHOST-CAP Desktop lifts the 6-connection limit for localhost (P1, S)
*Proposed.* A parallel run against your own machine really runs in parallel, using one Chromium launch switch. It is a small step before `CONCURRENCY-DESKTOP-SENDER`. Report: [C1](research/findings/C1-browser-connection-cap.md), [C5](research/findings/C5-desktop-sending-engine.md).

### CONCURRENCY-WEB-SETTINGS Web parallel runs through server settings (P1, S)
*Proposed.* The web app gets far past 6 at once: turn on HTTP/2, allow more PHP workers and raise the relay's limit of 60 calls a minute (two 50-thread web runs within a minute go over it today). Report: [C1](research/findings/C1-browser-connection-cap.md). **Needs the owner's OK:** it changes the production server.

### CONCURRENCY-RARE-OUTCOME-FIRST Run results put the rarest outcome first (P2, S)
*Proposed.* Results are grouped by what came back, smallest group first, so the odd one out is the first thing you read. Report: [U4](research/findings/U4-run-results-visualization.md).

### CONCURRENCY-LAST-BYTE-GATE Tighter race tests in the browser (P2, M)
*Proposed.* Each request is sent except its last piece, then all are released together, so they arrive closer in time and catch more races. It only works over HTTP/2 and for requests with a body. Report: [C3](research/findings/C3-race-precision.md).

### CONCURRENCY-WINNER-HISTORY Run history shows how many requests won (P3, S)
*Proposed.* Each past run shows its winner count, so you can spot a race that only sometimes happens. Report: [U4](research/findings/U4-run-results-visualization.md).

### DESKTOP-AUTO-UPDATE The desktop app updates itself (P3, M)
*Proposed.* People get new versions without downloading an installer. Windows signing is a separate cost. Report: [C5](research/findings/C5-desktop-sending-engine.md). **Needs the owner's OK:** we would have to host the update files.

**Features other tools have**

### CONTRACT-BREAKING-CHANGES Each push says "this deploy broke N things" (P1, M)
*Proposed.* After a push you see which changes break existing callers and which only add something. Report: [P3](research/findings/P3-contract-first-tools.md). **Needs the owner's OK:** it is a visible product change.

### WORKFLOW-EXTRACT-HEADER-PATTERN Save a value from a response header or by pattern (P2, S)
*Proposed.* A Workflow step can pick up a token or ID that is not a field in the JSON body. Report: [P1](research/findings/P1-postman-missing-value.md).

### WORKFLOW-MORE-CHECKS More kinds of check on a Workflow step (P2, M)
*Proposed.* Check that a value contains text or is greater than a number, and check the response time and headers, without writing a script. Report: [P1](research/findings/P1-postman-missing-value.md).

### CONTRACT-UNDECLARED-INFO Show undeclared fields and status codes as a note (P2, S-M)
*Proposed.* You learn when the API returns something the contract does not mention. It is information only, never a failure. Report: [P3](research/findings/P3-contract-first-tools.md), [P2](research/findings/P2-similar-projects.md).

### CONTRACT-TRY-BAD-INPUTS A "try bad inputs" button (P2, M)
*Proposed.* Sends a fixed list of wrong values built from the request's fields and shows which ones crash the API or are wrongly accepted. Report: [P3](research/findings/P3-contract-first-tools.md). **Needs the owner's OK:** it can create real records on the API being tested.

### WORKFLOW-HEADLESS-RUN Run a Workflow from the deploy pipeline (P2, M-L)
*Proposed.* A deploy can fail when a Workflow fails. Report: [P1](research/findings/P1-postman-missing-value.md). **Needs the owner's OK:** the pipeline needs a token that does not belong to a person.

### ENUM-LABELS-MAP-FORM Enum labels given as a value-to-label list are read (P3, S)
*Proposed.* Dropdowns show labels when the Laravel API sends them as `x-enumDescriptions`, which the importer ignores today. Follow-up to the shipped `ENUM-LABELS-FROM-SYNC`. Report: [P3](research/findings/P3-contract-first-tools.md).

### SNIPPET-PHP-LARAVEL Copy a request as PHP (Laravel) code (P3, S)
*Proposed.* Backend developers paste a call straight into a Laravel test or service. Report: [P1](research/findings/P1-postman-missing-value.md), [P2](research/findings/P2-similar-projects.md).

**Using the app**

### UX-response-parent-lines Parent lines stay pinned, with a current-path bar (P1, M)
*Proposed.* In a long response you always see which object you are inside and can copy its path. Related: `UX-response-structure-readability`. Report: [U2](research/findings/U2-json-response-readability.md). **Needs the owner's OK:** you pick the design.

### UX-a11y-gaps Fix the accessibility gaps (P2, M)
*Proposed.* Fixes tab close buttons that break the tab list for screen readers, endpoint names that are not read out, pass/fail dots that differ only by colour, spinners that ignore "reduce motion", and low contrast on DELETE in dark. Report: [U5](research/findings/U5-accessibility-baseline.md).

### UX-a11y-release-check An automated accessibility check in the release tests (P2, S)
*Proposed.* Those gaps don't come back unnoticed. Report: [U5](research/findings/U5-accessibility-baseline.md). **Needs the owner's OK:** it adds a test gate.

### UX-response-fold-levels Fold a response to level 1, 2 or 3 (P2, S)
*Proposed.* One action shows just the shape of a big response. Report: [U2](research/findings/U2-json-response-readability.md). **Needs the owner's OK:** it is a design choice.

### UX-response-visible-rows-only Draw only the response rows on screen (P2, M)
*Proposed.* Big responses open and expand without freezing the app. Report: [U2](research/findings/U2-json-response-readability.md), [S2](research/findings/S2-app-performance-at-scale.md).

### UX-method-label-width Method labels take the same width in the sidebar (P2, S)
*Proposed.* Endpoint names line up, so folders are easier to scan. Report: [U3](research/findings/U3-sidebar-tree-navigation.md). **Needs the owner's OK:** it changes how the sidebar looks.

### UX-deep-folder-indent Deep folders stay visibly indented (P3, S)
*Proposed.* Past the third level you can still tell what is inside what. Report: [U3](research/findings/U3-sidebar-tree-navigation.md). **Needs the owner's OK:** it changes how the sidebar looks.

### UX-response-contract-marks Contract problems are marked in the response tree (P2, L)
*Proposed.* A wrong or missing field is flagged on its own line, not only in a list. Report: [U2](research/findings/U2-json-response-readability.md). **Needs the owner's OK:** it is a new design.

### UX-screen-shake-horizontal Screen shake moves side to side only (P3, S)
*Proposed.* The optional effect is less likely to make someone feel sick. Report: [U5](research/findings/U5-accessibility-baseline.md), [U1](research/findings/U1-animation-performance.md). **Needs the owner's OK:** it changes an effect you chose.

**Stack, security and how the app is built**

### RUN-HISTORY-SIZE Stored Workflow runs stay small (P1, M)
*Proposed.* The run list loads fast: cap the stored response bodies, send summaries in the list and delete old runs. Report: [S2](research/findings/S2-app-performance-at-scale.md). **Needs the owner's OK:** it deletes data and changes the API.

### SEC-SECRETS-AT-REST Secret variables are encrypted in the database (P1, M)
*Proposed.* A leaked database or backup does not expose them. Builds on the shipped `VAR-SECRET-FLAG` switch. Report: [S3](research/findings/S3-security-review.md). **Needs the owner's OK:** existing data has to be migrated.

### DEPLOY-DOC-SETTINGS Fix the server settings in DEPLOYMENT.md (P1, S)
*Proposed.* Large saves stop being refused (`client_max_body_size`), JSON is compressed (`gzip_types`), and the guide moves off PHP 8.2, which gets no security fixes after 2026-12-31. Report: [S2](research/findings/S2-app-performance-at-scale.md), [S3](research/findings/S3-security-review.md).

### SEC-TOKEN-EXPIRY-LOGOUT Token sign-in checks expiry, and logout revokes the token (P1, S)
*Proposed.* An old or signed-out token stops working. Report: [S3](research/findings/S3-security-review.md). **Needs the owner's OK:** users will notice the change.

### SCRATCHPAD-LOG-GUARD A huge response cannot break the quick-request log (P2, S)
*Proposed.* A response of several megabytes no longer makes saving the log in the browser fail. Report: [S2](research/findings/S2-app-performance-at-scale.md).

### PERF-TREE-CONTENT-VISIBILITY Recheck `content-visibility` on response tree rows (P2, S)
*Proposed.* Selecting text in a big response does not stall: the lab measured about 20 s with text selected on 20,000 rows. Report: [S1](research/findings/S1-frontend-stack.md).

### SEC-HISTORY-KEY-MASKING Known key formats are masked in shared History (P2, M)
*Proposed.* A pasted provider key is hidden even when its field name does not look secret. Extends the shipped `HIST-MASK`. Report: [S3](research/findings/S3-security-review.md).

### PERF-FEWER-REFETCHES The app reloads the endpoint list less often (P2, S)
*Proposed.* Less waiting and traffic on big projects. Report: [S2](research/findings/S2-app-performance-at-scale.md). **Needs the owner's OK:** lists would refresh less often than now.

### GATE-DEV-DB-MIGRATIONS The check fails when the dev database lacks migrations (P1, S)
*Proposed.* Stops a green check while the live app errors. Report: [W1](research/findings/W1-ai-dev-cycle-gates.md). **Needs the owner's OK:** it changes a verification gate.

### GATE-REVIEW-DIFF-FIRST The reviewer reads the change before the builder's notes (P1, S)
*Proposed.* The reviewer is less likely to be talked out of a real bug. Report: [W1](research/findings/W1-ai-dev-cycle-gates.md). **Needs the owner's OK:** it changes the workflow.

### GATE-WEAKENED-TESTS Flag weakened tests (P2, S)
*Proposed.* A commit that removes or loosens checks in tests gets noticed. Report: [W1](research/findings/W1-ai-dev-cycle-gates.md). **Needs the owner's OK:** it adds a gate.

### STACK-TYPESCRIPT-7 Type check with TypeScript 7 (P2, S)
*Proposed.* The type check drops from 31 s to about 4 s. Report: [S1](research/findings/S1-frontend-stack.md). **Needs the owner's OK:** it changes a gate.

### STACK-VITEST-5 Vitest 5.1 picks which tests to run (P2, M)
*Proposed.* After a small edit far fewer tests run, so commits are quicker. Report: [S1](research/findings/S1-frontend-stack.md). **Needs the owner's OK:** it changes a gate.

### GATE-API-BREAK-BUNDLE-SIZE Check for API breaks and app download size (P3, M)
*Proposed.* An accidental breaking API change or a much bigger first load is caught before release. Report: [W1](research/findings/W1-ai-dev-cycle-gates.md), [S2](research/findings/S2-app-performance-at-scale.md). **Needs the owner's OK:** it adds gates.

### Questions for the owner

- May the production server be changed (HTTP/2, more PHP workers, a higher relay limit) so the web app can send more requests at once?
- May we host the files the desktop app would need to update itself?
- May each push show which changes break existing callers?
- May a "try bad inputs" button send requests that can create real records on the API you point it at?
- May we create a token that belongs to no person, so the deploy pipeline can run Workflows?
- Which design do you want for keeping your place in a long response?
- Do you want "fold to level 1, 2, 3" on responses, and do you want contract problems marked inside the response?
- May the sidebar change its look: equal-width method labels and visible indent for deep folders?
- May the screen shake effect move side to side only?
- May old Workflow runs be deleted and large saved bodies cut, which also changes what the API returns?
- May we migrate existing secret variables into encrypted form?
- Is it fine for people to notice that old or signed-out tokens stop working?
- Is it fine for the endpoint list to refresh less often?
- May the automatic checks and the review workflow be changed: accessibility check, missing-migration check, reviewer reads the change first, weakened-test flag, TypeScript 7, Vitest 5.1, API-break and size checks?

## Proposed 2026-12-22: from the night run's reviews (not promoted)

### UX-use-as-variable-existing-rule "Use as variable" says when a matching Extractions rule already exists (P3, S)
*Proposed.* From the review of `UX-use-as-variable-every-send` (`8bcffbac`). The popover says nothing when the tab already has a rule with the same JSON path and key, and can't change that rule's scope. It should say the rule exists and let the user change the scope.

### UX-curl-apply-keeps-query Edit as cURL → Apply keeps the query string (P2, S)
*Proposed.* From the review of `UX-curl-paste-address-bar` (`1662f4db`). Applying an edited command drops a query such as `?page=2` from the address. It should stay.

### UX-typed-query-saved A query typed into the address is saved without opening Params (P1, S)
*Proposed.* From the same review. The paste path is fixed, but a query typed by hand is still not saved when the Params tab was never opened.

## Proposed 2026-12-17: ten product-owner suggestions (temporarily promoted for one night)

The owner asked the product owner for ten new items to build overnight with Claude workers, then re-check the next day. Each was checked in the code on 2026-12-17 (at `796172a5`) and is not shipped and not already in this backlog. None needs a design pick or an ADR. Each is small UI that follows an existing pattern (owner preference 29's "very simple" exception). Overlaps to watch when building them in parallel: `UX-project-check` and `UX-folder-check-copy-results` both touch the Check folder tab, so build the project check first; `UX-sidebar-folders-remembered` and `FOLDER-DUPLICATE` both touch `FolderRow.tsx`, so land them one after the other, not in parallel lanes.

### UX-curl-paste-address-bar Pasting a cURL command into the address bar fills the request (P2, S)
**✅ SHIPPED 2026-12-22** (`1662f4db`): paste into an empty or fully selected address.
**For:** Postman switchers (`users.md`: "Migrating from Postman … brings existing habits"; "Most users are switchers").
**Pain:** owner preference 18 (every moment of friction is a reason to go back to Postman) and preference 4 (Postman is the yardstick). In Postman, pasting a `curl …` command into the URL field turns it into the request. In Postboy the same paste puts the whole command into the address as text. Getting the same result takes the cURL menu, then **Edit as cURL** or **Import from cURL**.
**Problem:** `URLBar.tsx` has no paste handler. The parser (`lib/parseCurl.ts`) and the apply step (`handleApplyCurl` in `RequestPanel.tsx`, line ~341, and in `ScratchpadPanel.tsx`) already exist, but only the cURL editor can reach them.
**What to build:** when the pasted text, trimmed, starts with `curl ` and parses, the tab's request is replaced exactly as **Edit as cURL → Apply** replaces it, and a short toast says *Filled from cURL*. When the paste doesn't parse, it is pasted as plain text, as it is today.
**Brief.**
- Decided: only in tabs that offer **Edit as cURL** today (endpoint tabs and the Scratchpad; History tabs pass no `onEditCurl`, so not there). The same apply path, `replaceDraft(tab.id, draftFromParsedCurl(parsed))` (`lib/curlDraft.ts`), so Rule 14 (form first) and the synced-endpoint "Not saved: managed by sync" behaviour (F24-RUN) hold as they do for Edit as cURL. Only a paste of the whole command counts: a paste into an address that already has text is left alone unless the paste is the entire field's new value.
- Files: `features/request/components/URLBar.tsx` (a new optional `onPasteCurl(parsed)` prop and an `onPaste` on the address input), `RequestPanel.tsx` and `ScratchpadPanel.tsx` (pass `handleApplyCurl`).
- Copy: `CurlEditMode.tsx` `runParse` for the parse and error handling.
- Tests: Vitest on `URLBar`. A `curl -X POST https://x.test/a -H 'A: b' -d '{"k":1}'` paste sets method, URL, header and body. A plain URL paste and an unparseable `curl` paste stay plain text. A History tab ignores it.
- Traps: `VariableInput` hides the real input in chips mode (see `frontend/CLAUDE.md`), so attach the handler to the real input. Call `preventDefault()` only when the parse succeeds. A pasted `Authorization` header lands as a literal header, exactly as Edit as cURL does today (the pasted-token warning still applies). Don't change that here.

### UX-use-as-variable-every-send "Use as variable" can also keep the variable updated on every send (P2, S)
**✅ SHIPPED 2026-12-22** (`8bcffbac`): **Update on every send** in the popover.
**For:** frontend, mobile and QA developers chaining requests (PRODUCT.md core workflow: "chain variables extracted from one response into a later request").
**Pain:** a shipped feature one step short of its job. The response tree's **Use as variable** (`components/response/UseAsVariableButton.tsx`) saves today's value once. Tomorrow's new id or token needs another click, or the Extractions tab with the JSON path typed by hand. Owner preference 16 (hands-off) and pain theme 1 (auth juggling: tokens copied by hand, `users.md`).
**Problem:** the popover writes a variable value and nothing else. The Extractions rule that would repeat it on every Send has to be built separately, from a path the tree already knows.
**What to build:** a checkbox in the Use as variable popover, **Update on every send**, shown on endpoint tabs the user can edit. When ticked, Save also adds an Extractions rule with the node's JSON path, the chosen key and the chosen scope, and the toast says the rule was added and that saving the endpoint keeps it.
**Brief.**
- Decided: the rule is added with `addChainRuleFromTemplate(tabId, { jsonPath, variableKey, scope })` (`lib/store.ts` ~2726). The tree's path (`data.items[0].id`) is accepted as is by `resolveJsonPath` (`lib/jsonPath.ts`). The popover's scope values are already `ChainRuleScope`. A rule with the same path and key already on the tab is not added twice. Not offered for the reserved Base URL key (`isReservedBaseUrlKey`), on History, Example or Scratchpad tabs, or for members without edit rights (they never get unsaved marks, `UX-viewonly-no-unsaved-nag`). Unticked, it behaves as today.
- Files: `UseAsVariableButton.tsx` (new optional `path` and `tabId` props), `features/request/components/JsonTreeNode.tsx` (pass `path`, around line 288), `components/response/ResponseBodyView.tsx` (pass the tab id through its tree props).
- Copy: the Extractions tab's own rule rows (`features/request/components/ScriptsEditor.tsx`).
- Tests: Vitest. Ticked, it adds one rule with that path, key and scope, and the tab turns dirty. Unticked, it adds no rule. Ticking twice for the same path adds no duplicate. A History tab doesn't show the checkbox.
- Traps: `useUIStore` persists across tests in a file (`resetUIStore()`). The popover is mounted only on hover, so keep `onOpenChange` pinning working.

### ENV-DUPLICATE Duplicate an environment (P2, M)
**✅ SHIPPED 2026-12-22** (`52707649`): **Duplicate** in a shared environment's **…** menu.
**For:** backend and QA members setting up a second environment like an existing one ("Staging 2", a second tenant).
**Pain:** owner preference 4 (Postman's environment menu has Duplicate) and preference 18 (tedious setup sends switchers back). Today a new environment gets the project's keys with **empty values** (`EnvironmentService::seedVariableKeysFromSiblings`), so every value has to be typed again. The environment row menu (`features/variables/components/EnvironmentRow.tsx`) offers only Rename and Delete.
**Problem:** there is no way to copy an environment's values.
**What to build:** **Duplicate** in a shared environment's row menu, for members who can edit. It creates "<name> (copy)" with every variable's key, value and Secret switch, and it appears in the list. The user's selected environment does not change.
**Brief.**
- Decided from the endpoint Duplicate (the precedent): `POST /api/environments/{environment}/duplicate`, 201 with an `EnvironmentResource`; `assertCanEdit`; a non-member or a member's private `local` environment answers 404 (`findForUser`, hide-existence). Copied: name + " (copy)", variables (`key`, `value`, `is_secret`). Not copied: personal overrides, selections, the integration contract and `owner_id` (so the copy is shared, not local, and sync never writes to it). The name is not unique in this model, so no numbering. A copy of "Production" is still production-like by name (`lib/environmentName.ts`), which keeps the write guard on.
- Files: `backend/routes/api.php` (beside `environments/{environment}/activate`), `EnvironmentController::duplicate`, `EnvironmentService::duplicate` (in a transaction; through `getQuery()`; no `auth()`), `frontend/src/features/variables/api.ts` with a mutation hook that invalidates the environment list, and the menu item in `EnvironmentRow.tsx`.
- Copy: `EndpointController::duplicate` / `EndpointService::duplicate` and `tests/Feature/EndpointDuplicateTest.php`.
- Tests: 4-tier (CLAUDE.md Rule 8): 201 with the values and Secret switches copied, 401, 404 for another project's environment and for someone's `local`, and 403 or 404 per the existing pattern for a member without edit rights. Overrides are not copied. Vitest: the menu item shows only for editors and only on shared environments.
- Traps: Rule 10 (additive only; a new route, no field changes). Run the `api-contract-design` skill. The reviewer is required (tenancy).

### UX-folder-check-copy-results Copy a folder check's results to paste into a ticket or chat (P3, S)
**✅ SHIPPED 2026-12-22** (`c7b6dc87`): **Copy results** in the check's tab.
**For:** backend developers and QA after a deploy.
**Pain:** the shipped **Check folder** (`UX-folder-check`, `fa24b632`) story is "after a deploy … see what broke". The owner approved one-click copy for a single response (`UX-copy-bug-report`, *"I like and approve all 4 suggestions"*, 2026-12-07). A check's results can only be read on screen today: `FolderCheckTab.tsx` has Stop and Run again, and nothing to copy.
**Problem:** sharing what broke means retyping it.
**What to build:** a **Copy results** button beside Run again. It copies Markdown: folder name, environment, time, the counts line (`12 passed · 1 failed · 2 don't match contract`), then one line per problem (method, path, status or the missing fields or the skip reason), and the passed endpoints folded into a count.
**Brief.**
- Decided: Markdown, like the bug report. Problems first, passed as a count only. Disabled while the check is running or has no results. The toast says *Copied*.
- Files: a pure formatter `frontend/src/lib/folderCheckReport.ts`; the button in `features/folders/components/FolderCheckTab.tsx`.
- Copy: `lib/bugReport.ts` (format and tone) and the copy button pattern in `ResponseViewer.tsx`.
- Tests: Vitest on the formatter, one per outcome kind (`passed`, `unchecked`, `drift`, `failed` including status 0 as "no response", `skipped`), plus the button's disabled states.
- Traps: `FolderCheckResult` (`lib/folderCheck.ts`) deliberately holds no bodies or headers. Keep it that way: the copied text has no request or response content, so there is nothing to mask.

### UX-project-check Check every GET in a project, including endpoints outside any folder (P3, S)
**✅ SHIPPED 2026-12-22** (`99e5f263`): **Check project** in the project menu.
**For:** backend developers and QA after a deploy.
**Pain:** `UX-folder-check` was decided as "every GET in the folder and subfolders", started from a folder's menu. Endpoints at the project root are in no folder, so no check can ever reach them, and checking a whole project means one check per top folder.
**Problem:** there is no project-level start point.
**What to build:** **Check project** in the project's sidebar menu (`ProjectNavItem.tsx`, beside Export to Postman). It opens the same results tab, titled with the project's name, over every GET in the project in sidebar order.
**Brief.**
- Decided: same rules as Check folder (no confirmation, no edit right needed, results not stored, Stop and Run again). One results tab per project: asking again focuses it and reruns. Tab id `folder-check:project:<projectId>` with `folderId: null`.
- Files: `lib/folderCheck.ts` (`folderCheckTargets` accepting `null` for the root: root subfolders are those with `parent_id === null`, root endpoints those with `folder_id === null`; keep the sidebar's order, so confirm in `FolderTreePanel.tsx` whether root endpoints are drawn before or after folders), `hooks/useFolderCheck.ts` (a null folder, with the name taken from the project), `features/projects/components/ProjectNavItem.tsx` (the menu entry), and the tab label in `TabBar.tsx` if it reads the folder.
- Copy: `checkFolder()` in `features/folders/components/FolderRow.tsx` (~line 173).
- Tests: Vitest. `folderCheckTargets(null, …)` returns root and nested GETs in sidebar order and no POSTs. The menu entry opens one tab, and a second click reuses it.
- Traps: `FolderCheckTab` passes `tab.folderId ?? ''` today; an empty string must not mean "root" by accident. Build before `UX-folder-check-copy-results` (same tab).

### UX-workflow-step-bug-report Copy a bug report from a failed Workflow thread (P3, S)
**✅ SHIPPED 2026-12-22** (`15e00251`): **Copy bug report** on an opened thread.
**For:** QA engineers (PRODUCT.md: "keep evidence"; `users.md` persona table, a hypothesis).
**Pain:** `UX-copy-bug-report` was decided from precedent as "offered wherever a sent response shows". A Workflow thread's request and response show when its chip is opened (`UX-workflow-failed-step-no-response`, `ScenarioStepRunView.tsx` ~line 84), but there is no copy there, so a failed race goes into a ticket by hand.
**Problem:** the one place QA most needs the report is the one place it isn't.
**What to build:** **Copy bug report** in an opened thread's detail. It copies Markdown: Workflow and step name, thread number, environment, login (`loginName`), method and URL, status and time, the step's failed rules, and the response body cut after 200 lines.
**Brief.**
- Decided: Markdown, the same layout and 200-line cut as `buildBugReport` (`lib/bugReport.ts`, `BUG_REPORT_BODY_LINES`). A step stores only method and URL for its request (`ScenarioStepRequest`) and no response headers, so the report says "headers not recorded" rather than inventing any. Offered in live runs and in History runs.
- Files: a `buildStepBugReport` beside `buildBugReport` in `lib/bugReport.ts`, and the button in `features/scenarios/components/ScenarioStepRunView.tsx`.
- Copy: the Copy bug report button in `components/response/ResponseViewer.tsx`; masking from `lib/scenarioRunRedaction.ts` (`redactSharedUrl`, `redactSharedResponseBody`, `maskEchoedValues`) with the run's `sentCredentials`.
- Tests: Vitest. A live run whose step sent a token in the URL and got it echoed in the body produces a report with neither value. A History run (already redacted) copies as stored. A status-0 thread says "no response" with its `statusText`.
- Traps: credentials. Live results are unmasked, so mask the same way the run view and History do (owner preference 10). Reviewer required.

### UX-sidebar-folders-remembered The sidebar remembers open folders and shows the endpoint you opened (P2, M)
**✅ SHIPPED 2026-12-22** (`8b4a94a8`): open folders are remembered; **Collapse all folders**.
**For:** everyone, most of all on big synced projects (`users.md`: PMS has "about 120 synced endpoints, grouped into folders by tag").
**Pain:** owner preference 28 (*"Coming back keeps your place"*). Each folder's open state is component state (`FolderRow.tsx` line 114, `useState(false)`), so every reload or project switch closes every folder. Opening an endpoint from Search everywhere, a link or a tab doesn't open its folder, so the sidebar can't show where it lives: `EndpointRow.tsx` (~line 170) scrolls an active row into view, but only when its folder is already open. Postman's import tree already has **Collapse all folders** (`PostmanImportTree.tsx`); the main sidebar has none.
**Problem:** the sidebar loses its place and never shows the open endpoint's place.
**What to build:** (1) open folders are remembered per user, per project, in this browser; (2) opening or switching to an endpoint tab opens its parent folders, so the row is visible and scrolled into view (VS Code's default "reveal in explorer"); (3) a **Collapse all folders** icon button in the sidebar's tree header.
**Brief.**
- Decided from precedent (VS Code explorer, `UX-restore-tabs-after-reload`): kept in `localStorage` under a per-user key like `lib/splitPanes.ts` does. Opening a folder by reveal is remembered like a click. The sidebar filter's temporary expansion (`forceExpand`) is not remembered and keeps working as today. Ids of deleted folders are dropped when read.
- Files: `lib/store.ts` (open-folder ids per project, in Zustand per CLAUDE.md Rule 5), a small `lib/sidebarFolders.ts` for storage, `features/folders/components/FolderRow.tsx` (read and write the store instead of `useState`), `features/folders/components/FolderTreePanel.tsx` (the reveal effect on the active tab's endpoint, and the Collapse all button).
- Copy: `lib/splitPanes.ts` (per-user storage with a safe read) and `PostmanImportTree.tsx`'s `handleCollapseAll` and its `aria-label`.
- Tests: Vitest. A folder opened, then the panel remounted, is still open. Activating a tab of an endpoint two levels deep opens both ancestors. Collapse all closes every folder and is remembered. Filtering doesn't change the remembered set.
- Traps: `resetUIStore()` in every describe (`frontend/CLAUDE.md`), and existing FolderRow tests assume folders start closed. Keyboard tree navigation in `FolderTreePanel.tsx` (~line 298) reads `aria-expanded` from the DOM, so keep that attribute right. Land separately from `FOLDER-DUPLICATE` (same file).

### UX-raw-body-beautify A Beautify button for a Raw JSON body (P3, S)
**✅ SHIPPED 2026-12-22** (`3f036df2`): a **Beautify** wand beside the Readable | JSON switch.
**For:** Postman switchers and anyone who pastes a minified body.
**Pain:** owner preference 4 (Postman's Raw body has **Beautify**) and preference 18. Rule 14 sends bodies the Fields rows can't hold (a top-level list, a bare `{{variable}}`, a value the rows would round) to Raw, and these are often pasted minified on one line. `JsonBodyEditor.tsx` has a Readable | JSON switch and no way to format.
**Problem:** a one-line body has to be re-indented by hand.
**What to build:** a **Beautify** icon button beside the Readable | JSON switch. It re-indents the body with two spaces. When the text can't be formatted, a short tooltip-style note says why, and nothing changes (owner preference 21).
**Brief.**
- Decided: whitespace only. Every character outside whitespace stays as typed: number text (`1.10`, `12345678901234567890`), key order, escapes, and bare `{{variables}}`. So it is a token re-indenter, not `JSON.parse` then `JSON.stringify` (that would round big numbers, which Rule 14 exists to protect). Text inside strings is never touched.
- Files: a pure `frontend/src/lib/beautifyJson.ts`, and `features/request/components/JsonBodyEditor.tsx` (the button; lucide icon, e.g. `WandSparkles` or `AlignLeft`).
- Copy: the tokenizer behind `renderHighlightedJson` (`lib/jsonHighlight.ts`) for how strings and escapes are walked.
- Tests: Vitest on `beautifyJson`: nested objects and lists, `{}` and `[]`, strings holding `{`, `,` and `\"`, `{"a": {{id}}}`, a big integer and `1.10` kept exactly, unbalanced brackets refused. Component: the button changes the value through `onChange` and leaves the mode as it was.
- Traps: none on auth or saving. The change goes through `onChange`, so the tab's unsaved mark appears as for any edit.

### UX-variables-filter Filter the Variables panel by name (P3, S)
**✅ SHIPPED 2026-12-22** (`6e7ad977`): **Filter variables** under the scope tabs.
**For:** everyone on a project with many variables (several logins, tenants and environments: `users.md` multi-tenant setup).
**Pain:** owner preference 4 (Postman's environment editor has a filter box) and preference 19 (the panel lists every layer, the project defaults inside each environment included), which makes the lists long. The only search in `GlobalVariablesPanel.tsx` is inside the **Override a shared variable** picker (~line 601).
**Problem:** finding one key means scrolling every section.
**What to build:** a **Filter variables** box at the top of the panel, under the scope tabs. It hides rows whose name doesn't contain the text (any case) in the open tab's sections: project variables, each environment's rows and default rows, overrides, Global. A section with no match shows "No match". Escape clears it.
**Brief.**
- Decided: matches **names only**, never values, so a Secret value can never be found by typing it (owner preference 10). Rows being added (not yet saved) always stay visible. The text is component state (`useState`, Rule 5), cleared when the panel closes. An environment's header row stays visible with its rows filtered.
- Files: `features/variables/components/GlobalVariablesPanel.tsx` (the box, passing the text to its sections), `features/variables/components/EnvVariables.tsx` (filter its rows and `DefaultVariableRow`s).
- Copy: `features/folders/components/SidebarFilterInput.tsx` (look, Escape) and the Admin pages' filter boxes.
- Tests: Vitest. Typing `tok` keeps `token` and `api_token` and hides `baseUrl`. A value match alone doesn't show a row. An unsaved new row stays. Escape clears.
- Traps: the panel stays mounted while hidden in full screen (`UX-response-fullscreen` decisions), so clear on close rather than on unmount. Name boxes use `VARIABLE_NAME_CELL` (`VariableRowParts.tsx`); don't touch widths.

### FOLDER-DUPLICATE Duplicate a folder with everything in it (P3, M)
**✅ SHIPPED 2026-12-22** (`552d3221`): in the folder's right-click and **⋯** menus; no hover icon.
**For:** backend developers and QA copying a set of requests to vary them (a v2 of a folder, a second tenant's set).
**Pain:** owner preference 4 (Postman's folder menu has Duplicate) and preference 18. Endpoints and Workflows can be duplicated (`EndpointRow.tsx` menu; `POST endpoints/{endpoint}/duplicate`, `POST scenario-suites/{suite}/duplicate`), folders can't (`FolderRow.tsx` menu), so copying a folder of 15 requests means 15 duplicates and 15 moves.
**Problem:** there is no folder copy.
**What to build:** **Duplicate** in a folder's menu and right-click menu, for members who can edit. It creates "<name> (copy)" right after the original, with every subfolder and endpoint copied under it.
**Brief.**
- Decided from the endpoint Duplicate: `POST /api/folders/{folder}/duplicate`, 201 with the new top `FolderResource`, `assertCanEdit`, 404 for a folder in a project the user isn't a member of. Only the top folder gets " (copy)"; subfolders and endpoints keep their names and order. Each endpoint is copied the way `EndpointService::duplicate` copies one (fields, body, auth, chain rules, response fields), without the " (copy)" suffix, so copies of synced endpoints are hand-made rows that sync never deletes. Members' private local-only endpoints (`local_owner_id` set) are skipped. Copied folders are not `generated`. One transaction. The copy sits at the same depth as the original, so the 20-level limit can't be broken.
- Files: `backend/routes/api.php`, `FolderController::duplicate`, `FolderService::duplicate` (recursive), `EndpointService` (extract the copy part of `duplicate` into a method that takes the target folder and keeps the name; the existing endpoint Duplicate keeps its behaviour), the frontend folder API and a mutation that invalidates folders and endpoints, and the menu items in `features/folders/components/FolderRow.tsx`.
- Copy: `EndpointService::duplicate` and `tests/Feature/EndpointDuplicateTest.php`; `ScenarioSuiteController::duplicate`.
- Tests: 4-tier (Rule 8): 201 with nested folders and endpoints copied and response fields copied, 401, 404 cross-project, the existing pattern for a member without edit rights. Another member's local-only endpoint is not copied. The existing endpoint Duplicate test stays green. Vitest: the menu items show for editors only.
- Traps: Rule 10 (a new route only). Through `getQuery()`, no `auth()` in services (Rules 2–3). Reviewer required (tenancy, sync rows). Land separately from `UX-sidebar-folders-remembered` (same `FolderRow.tsx`).

## Proposed 2026-12-14: real concurrency (needs an ADR first)

Not promoted. This item **contradicts the Phase 8 Scope Boundary** (`CLAUDE.md` §1: no backend-side request orchestration, the client stays the only dispatcher), so nothing is built until the owner confirms and an ADR records the exception.

### CONCURRENCY-SERVER-RELAY Send a batch from the server when it needs more connections than the browser allows (P3, L)
**Owner's words (2026-12-14):** *"let's go with the least invasive option which is a tool in our backend that does it … whenever required concurrent connections is more than the browser's capacity then we fallback to this tool on the server."*
**Problem:** a browser allows 6 connections per host and port over HTTP/1.1, and Electron (Chromium) has the same cap, so a Workflow or folder run that wants more in parallel is throttled to 6.
**Recommended shape:** the client counts how many requests a run wants in parallel. Up to the browser's cap it sends as today. Above it, it hands the batch to a backend endpoint that sends the requests and returns each response. Opt-in and visible in the UI ("sent from the server"), never silent.
**Costs to settle in the ADR:**
- Targets see the server's IP, not the user's; `localhost`, VPN and internal hosts become unreachable from the relay (those must stay on the client path).
- SSRF defence is required: block private and internal addresses, cap size, time and count, and rate-limit per user.
- Credentials: the relay needs the resolved request, so decide how secrets travel and that nothing is logged unmasked.
- Production-environment confirmation and History recording must behave as for a client send.
**Alternatives checked first (cheaper, no rule broken):** serve the proxy origin over HTTP/2 (about 100 parallel requests on one connection); in the Electron app, send from the Node main process, which has no 6-per-host cap; a local helper the web app talks to over one WebSocket (the Postman Desktop Agent pattern).
**Done when:** the ADR is accepted, and tests prove a batch above the cap goes through the relay, private addresses are refused, and a `localhost` target never leaves the client.
**Update 2026-12-24 (research, [C1](research/findings/C1-browser-connection-cap.md), [C2](research/findings/C2-proxy-and-relay-at-scale.md)):** try the web server settings first (`CONCURRENCY-WEB-SETTINGS`); they need no rule exception. If a relay is still wanted, one batch call that sends N copies from one PHP worker released 50 copies within about 1 ms in the lab.

### CONCURRENCY-DESKTOP-SENDER Desktop app sends requests from its Node process, so a parallel run is not capped at 6 (P2, L)
**Owner's words (2026-12-14):** *"we MUST enable it from the postboy desktop app out of the box"*, because *"I can't load-test an app locally"* today.
**Problem:** Electron sends requests through Chromium's network code, so it has the same 6-per-host cap as a browser. Electron's own `net` module has the same cap.
**Recommended shape:** the main process sends requests with Node's `http`/`undici` (no per-host cap) and streams each response to the UI over the app's private bridge. The React UI stays the same. Works for `localhost`, VPN and internal hosts, and removes CORS. A concurrency setting on the run (how many at once) is part of this.
**Conflict to settle in an ADR:** `CLAUDE.md` §1 and `docs/phase-8.md` Guardrails exclude **load benchmarking**. The sender itself is still the client, so the "client is the only dispatcher" rule holds. But a "load test" feature (many requests, timing results) is outside Phase 8, so build the sender and the parallel setting for Workflows and folder runs, and leave load-test reporting to the owner's decision.
**Done when:** the ADR is accepted, and a run set to 50 in parallel against a local HTTP/1.1 server shows 50 requests in flight at once.
**Update 2026-12-24 (research, [C5](research/findings/C5-desktop-sending-engine.md), [C3](research/findings/C3-race-precision.md)):** send from a separate Electron utility process (with `undici`), not the main process as written above. Add precise release modes for race tests (hold back the last piece of every request, then release all together). `CONCURRENCY-DESKTOP-LOCALHOST-CAP` is the small first step.

### CONCURRENCY-LOCAL-HELPER A small standalone helper the web app can send through, for people without the desktop app (P3, L)
**Owner's words (2026-12-14):** *"ship a small helper app like a cross-platform script (most compatible setup possible where user can just run it without installing additional stuff)."*
**Recommended shape:** one single-file program per system (Windows, macOS, Linux), built from one codebase in Go or Rust. Download, run, nothing else to install. A plain script (Node or Python) is less compatible, because Windows has neither by default. It listens on `127.0.0.1`, takes a whole batch over one WebSocket (so the page-to-helper hop isn't capped at 6 either), sends from the machine's own sockets, and streams results back. The desktop app's sender can reuse the same protocol, so the web app talks to either.
**Security (required):** a pairing token shown by the helper and typed into Postboy once, accept only the Postboy origin, bind to loopback only, and refuse anything else. Without this, any website could make the user's machine send requests.
**Known limits:** Safari blocks an `https` page calling `http://127.0.0.1`. Chrome, Edge, Brave and Firefox 153+ each ask for a one-time permission (corrected 2026-12-24 from [C4](research/findings/C4-local-helper-and-agents.md): Firefox is not stricter). Unsigned binaries trigger Windows and macOS warnings; signing is a cost to decide.
**Do first:** `CONCURRENCY-DESKTOP-SENDER`, then decide whether the helper reuses its code.
**Done when:** the ADR is accepted, the web app detects the helper, pairs with it, and runs a parallel batch through it; without the helper it falls back to the browser path (and, once built, the server relay).

---

## Proposed 2026-12-17: from the review of path-param metadata

Not promoted.

- `UX-workflow-step-path-param-menu` (P3, S): Workflow step cards reuse the path-param rows but aren't given the endpoint's path-param docs, so a path enum such as `/orders/:status` is still free text there. Show the type and allowed-values menu on step cards too.

## Proposed 2026-12-17: from the review of the desktop GET-with-body sender

Not promoted.

- `UX-desktop-get-body-accepted-certificates` (P3, S): a certificate the user accepted through the "accept this certificate" prompt is still refused when the desktop app sends a GET with a body. Honour the accepted certificate on that path too.
- `UX-desktop-get-body-system-proxy` (P3, S): the desktop app's GET-with-body sender ignores the computer's system proxy, so it fails on a network that requires one. Use the system proxy there.

## Proposed 2026-12-08: from the night run reviews

Not promoted.

- `IAM-SSO-revoke-idle` (P2, S): a daily scheduled job tries one refresh for each person who has personal sync codes but no live iSupply session. Today the check only runs when that person uses Postboy, so the codes of someone who left and never opens it again keep working. **✅ SHIPPED 2026-12-17** (`c37c821c`, under the one-night temporary promotion): `iam:recheck-sync-codes` runs daily.
- `UX-bug-report-size-cap` (P3, S): also cap the bug report's bodies and cURL by characters, so a one-line minified body doesn't flood the paste. **✅ SHIPPED 2026-12-22** (`893a04f1`)
- `UX-folder-check-send-body` (P3, S): **Check folder** sends a GET's saved body instead of skipping the endpoint as "has a body". Today even an empty `{}`, which the endpoint tab would not send, is skipped. **✅ SHIPPED 2026-12-22** (`a3b96d97`)

## ⚑ DECIDED 2026-12-22: animations still freeze

### ⚑ UX-animation-freeze-theme The sign-in theme switch and RGB crazy mode freeze the page (P1, M)
**Status:** ✅ shipped 2026-12-24 (`d63904d9`). The owner hasn't yet confirmed it in Brave or Chrome. Promoted 2026-12-22 on the owner's complaint.
**Owner's words (2026-12-22):** *"It's not just firefox, it's also slow and freezing on chrome and brave"*
**Evidence:** `git show origin/main:docs/research/findings/U1-animation-performance.md` (the research file is not on local `main` yet; its lab and patches sit beside it under `U1-lab/`).
**Problem:** the theme circle on the sign-in disc (view transition plus `clip-path`) froze the page for up to 1.34 s. Crazy mode in the RGB theme recolours every element every 150 ms and drops the page to about 1 frame per second for 6 s.
**Recommended shape:** grow the circle with `transform: scale` as research section 3 shows; make crazy mode animate one overlay instead of every element.
**Traps:** the container has no graphics card, so compare before and after on the same setup with the CPU slowed 4x and say so. Effects must still show (owner preference 33). Do not add a gate to CI or `verify.sh`.
**Done when:** the commit lists before and after longest frame and 95th-percentile frame gap for each thing changed, measured in Chromium, each clearly better.

### ⚑ UX-animation-freeze-effects Anime effects stutter at the moment they play (P1, M)
**Status:** ✅ shipped 2026-12-24 (`d63904d9`). The owner hasn't yet confirmed it in Brave or Chrome. Promoted 2026-12-22 on the owner's complaint.
**Owner's words (2026-12-22):** *"It's not just firefox, it's also slow and freezing on chrome and brave"*
**Evidence:** `git show origin/main:docs/research/findings/U1-animation-performance.md` (the research file is not on local `main` yet; its lab and patches sit beside it under `U1-lab/`).
**Problem:** screen shake forces a reflow and restyles the whole app, giving frames of 55 to 117 ms.
**Recommended shape:** run the shake through `element.animate`; apply research section 4's three engine patches (cache protected rectangles, compact particles in place, hide the idle canvas) and batch the warp tunnel's stars.
**Traps:** the container has no graphics card, so compare before and after on the same setup with the CPU slowed 4x and say so. Effects must still show (owner preference 33). Do not add a gate to CI or `verify.sh`.
**Done when:** the commit lists before and after longest frame and 95th-percentile frame gap for each thing changed, measured in Chromium, each clearly better.

### ⚑ UX-animation-freeze-idle Always-on scenery and row reveals cost too much (P1, M)
**Status:** ✅ shipped 2026-12-24 (`d63904d9`). The owner hasn't yet confirmed it in Brave or Chrome. Promoted 2026-12-22 on the owner's complaint.
**Owner's words (2026-12-22):** *"It's not just firefox, it's also slow and freezing on chrome and brave"*
**Evidence:** `git show origin/main:docs/research/findings/U1-animation-performance.md` (the research file is not on local `main` yet; its lab and patches sit beside it under `U1-lab/`).
**Problem:** the dark sign-in stage draws a hidden field under its canvas (about 40% of the stage's CPU); row action reveals animate `width`, missing every other frame at 4x.
**Recommended shape:** do not render the hidden field while the canvas runs; replace the width reveal with a transform and opacity overlay; replace the environment picker's `box-shadow` pulse as research section 3 shows. No quality governor and no changed default effect level.
**Traps:** the container has no graphics card, so compare before and after on the same setup with the CPU slowed 4x and say so. Effects must still show (owner preference 33). Do not add a gate to CI or `verify.sh`.
**Done when:** the commit lists before and after longest frame and 95th-percentile frame gap for each thing changed, measured in Chromium, each clearly better.

---

## ⚑ DECIDED 2026-12-08: animations lag

### ⚑ UX-effects-performance Animations are heavy and laggy in Brave too (P1, M)
**Status:** ✅ shipped 2026-12-08 (`ee9d43bf`). The owner hasn't yet confirmed the result in Brave. Promoted the same day by the owner's direct request.
**Owner's words:** *"Animations are still really heavy even on my own brave browser, they lag a lot so this needs to be fixed"*
**Problem:** the app's animations stutter in the owner's own Brave browser, which is built on Chromium. The earlier fix (`UX-firefox-effects-performance`, `893ba196`) gave only Firefox a lighter path and kept Chromium's look unchanged, and no frame times were measured before or after. Which animations and which anime effect level the owner means is not recorded.
**Recommended shape:** measure first, then fix what costs the most, in every browser: the anime effects at each level, the sign-in stage and the RGB theme. Move animation to transform and opacity, and drop or flatten animated blur, `backdrop-filter`, blend modes, SVG filters and animated `box-shadow`. Smoothness wins over keeping a costly detail of the look.
**Brief.** Start from `893ba196`: its Firefox-only `@supports` block in `frontend/src/index.css` and the marker classes it added show the layers already known to be costly, and much of it can likely apply to every browser. Other files it touched: `frontend/src/components/auth/` (`AuthLayout`, `DuelistBackdrop`, `DuelistScenery`, `SharinganEye`), `components/ui/dialog.tsx`, `lib/funMode.ts`, `lib/sakuga/engine.ts`, and the motion budget in `DESIGN.md` (update it with the new rule).
**Traps:** a browser in a container has no graphics card, so its frame times don't match the owner's machine; compare before and after on the same setup (CPU throttled) and say so. A browser with hardware acceleration off draws everything on the CPU, so the fix must hold up there too. Effects must still show: the owner asked for obvious ones (owner preference 33).
**Done when:** the commit lists before and after frame times for the sign-in stage, the RGB theme and the heaviest effect level in Chromium, each clearly better, and no animated layer breaks the motion budget.

---

## ⚑ DECIDED 2026-12-07: the backlog rebuild interview

The owner answered a full interview and asked to *"promote anything ready to be promoted"*. Everything under *Build* is promoted. *Tasks* are audits and checks the owner calls by name; they never go into a night queue. Line numbers in the Briefs are approximate: confirm them in the code.

### Build

#### ⚑ UX-legacy-example-credentials-cleanup (P0, S)
**Status:** ✅ shipped 2026-12-08 (`c0f10b8e`). The stored rows change when `php artisan migrate` runs on each database.
**Decided:** the owner chose to rewrite stored data once (irreversible, approved 2026-12-07). Only secret values become the mask; the Examples stay. Full text in this item's entry below.
**Brief:** idempotent; use the same masker as new Examples and copy the HIST-MASK backfill of older rows. Credentials area: reviewer and `implementer-hard`.

#### ⚑ UX-compare-environments (P2, L)
**Status:** ✅ shipped (`61e2167f`, `93b6d154`).
**Story:** "the orders list works on Dev but breaks on Staging". Send the same request to a second environment and see both answers.
**Decided (owner):** side by side in the response area, stacked on a narrow window. Marked by default: a different status, missing fields and changed types. A switch also marks changed values (*"in case we're recreating something like a calc issue"*). Works for writes too, with a question first that names both environments; Production keeps its own confirmation.
**Decided from precedent:** the second environment is remembered per project per browser; the selected environment never changes; both sends go to History as normal sends; no extraction rules run for the second send; endpoint tabs only.
**Sketch:** `[Send ▾] → Also send to: Staging`, then `Dev · 200` beside `Staging · 200`, a coloured edge on `"total": 200` / `"total": "200"` (number → text), and `2 shape differences [ ] Also mark values`.
**Brief:** resolve with the pure functions in `frontend/src/lib/interpolation.ts` and `buildExecutionRequest`; the second answer needs its own state (`stores/executionStore.ts` holds one per tab); `useProductionRunGuard` already takes a target environment; `lib/textDiff.ts` and `RawBodyDiff.tsx` are the diff to learn from.
**Traps:** `useGoverningEnvironment`, the personal variable scopes and `useRefreshAuthToken` read the *selected* environment, so fix that first; a token must never reach the other environment's host (an all-environments override or a shared `token` variable falls back, ADR 036 §4); environments differ through variables inside the one project Base URL (`baseUrl` is reserved); login automation also POSTs; large bodies make the diff fall back to whole blocks.
**Done when:** tests prove the second request uses the second environment's values and login, a write asks first, and shape-only and values modes mark what is described.

#### ⚑ UX-folder-check (P2, M)
**Status:** ✅ shipped 2026-12-08 (`fa24b632`). A GET with a saved body is skipped as "has a body".
**Story:** after a deploy, right-click a folder, **Check folder**, and see what broke.
**Decided (owner):** results in their own tab: problems on top, passes folded, a row opens that endpoint.
**Decided from precedent:** every GET in the folder and subfolders, one at a time, with Stop; a non-2xx reply is a failure; no value for a path parameter means skipped with the reason; no contract means "not checked"; no confirmation (GET only); results are not stored; no extraction rules; no edit permission needed.
**Sketch:** `12 passed · 1 failed · 2 don't match contract`, then `✗ GET /orders/export 500`, `≠ GET /orders missing: currency`, `– GET /orders/{id} skipped: no value for id`, `▸ 12 passed`.
**Brief:** the menu and ordering to copy are "Make Workflow from folder" (`features/folders/components/FolderRow.tsx`); `lib/driftValidator.ts` `validateDrift` and `lib/responseContract.ts` check the shape; `useInheritedAuthResolver` gives the login.
**Traps:** don't call `useRunScenarioSuite` as is (it blocks the whole run on one unresolved key and saves the run); load the full Resource tree (`useResourceFieldTree`); apply query samples as the endpoint tab does (`fillQuerySamples`); never keep unmasked bodies.

#### ⚑ UX-copy-bug-report (P2, S)
**Status:** ✅ shipped 2026-12-08 (`6d8b9618`).
**Decided (owner):** one click copies a full report: method and path, status, environment, time, URL, request, response and a cURL command, secrets hidden.
**Decided from precedent:** Markdown; bodies cut after 200 lines with a note; hides credentials as History does (not personal data in bodies); offered wherever a sent response shows (endpoint, quick request, History tab).
**Brief:** a pure formatter in `frontend/src/lib/`; the button sits by "Copy response body" in `ResponseViewer.tsx`, which already picks the sent request and masks the URL; reuse the maskers in `lib/headerDedupe.ts` and `lib/scenarioRunRedaction.ts`.
**Traps:** Copy as cURL is unmasked, so never feed it the raw request; use the response masker that also hides returned tokens; a network failure has no response; File and Binary bodies list file names only.
**Done when:** tests show no credential value anywhere in the copied text.

#### ⚑ UX-workflow-file-upload (P2, M–L)
**Status:** ✅ shipped (`e8f50ca4`, `7e8eed78`, `45037751`).
**Slice a done** (`e8f50ca4`, 2026-12-08): the server stores a step's body mode (Form-data parts and Binary, file names only). Still open: the file picker on the step, `stepDraft.ts`, `buildStepRequest`, the stop-before-run message and Make Workflow copying File rows.
**Decided (owner):** the file is picked on the step and stays while the tab is open; Run stops and points at a step still missing one.
**Decided from precedent:** Form-data File rows and Binary; the file is never stored on the server; a missing file stops the run before any step is sent; Make Workflow copies File rows.
**Brief:** copy the endpoint tab (`MultipartBodyEditor.tsx`, `lib/multipartBody.ts`, `lib/multipartFiles.ts`); change `lib/stepDraft.ts`, `types/scenario.ts`, `useRunScenarioSuite.ts` `buildStepRequest` and the step rules and model in the backend. Migration: `implementer-hard`.
**Traps:** saved rows get random ids on load, so step rows need stable ids; step bodies carry no mode, so add a field (additive); duplicate step and update-from-endpoint must handle it; each thread re-reads the file.

#### ⚑ UX-shipped-features-discoverability: What's new (P3, S–M)
**Status:** ✅ shipped 2026-12-24 (`94c06137`).
**Decided (owner):** a **What's new** item in the avatar menu with a dot when there is something unseen; a dated list, each line with **Show me**. No pop-up.
**Decided from precedent:** a hand-written list in the frontend, newest first, "seen" kept per browser.

#### ⚑ DYNAMIC-VARIABLES (P2, M)
**Status:** ✅ shipped (`3ac70e92`).
**Decided (owner):** `{{$guid}}`, `{{$timestamp}}`, `{{$randomInt}}`, `{{$randomEmail}}`, listed in the `{{` popup, new on each Send. Not Postman's full list.
**Decided from precedent:** each Workflow thread gets its own values; imported Postman requests that use these four keep working.

#### ⚑ REQUEST-WAIT-TIME (P2, M)
**Status:** ✅ shipped (`33244901`).
**Decided (owner):** a **Settings** tab on a request with one field, **Wait up to N seconds**. No redirect switch.
**Decided from precedent:** saved with the endpoint, never overwritten by a sync; at most 300 seconds. The server relay's fixed 30 s limit has to follow it. Migration: `implementer-hard`.

#### ⚑ Small ones (all P3, S)
- **UX-restore-workflow-view:** a reloaded Workflow tab reopens on Run or Edit, whichever was open. **✅ SHIPPED 2026-12-17** (`454eb39c`).
- **UX-sidebar-double-click-keeps-tab:** double-clicking a sidebar endpoint only keeps the tab, as Postman does; rename stays in the menu and F2. **✅ SHIPPED** (`e3f2df66`).
- **OFFICIAL-WORKFLOW-DEMO-CLEANUP:** ✅ shipped 2026-12-09 (`08a05808`): "Connect a backend" ends with a step that deletes its demo project.
- **SYNC-READINESS-FILTER-TREE:** ✅ shipped 2026-12-09 (`fc05e2b3`): clicking a missing-docs count filters the sidebar to those endpoints.

#### ⚑ The 16 ready review follow-ups (P3)
Each keeps its own entry below: `UX-urlencoded-history-repeated-keys`, `UX-form-data-to-urlencoded-switch`, `UX-curl-import-binary-body`, `UX-enrich-upgrade-to-form-data`, `UX-link-resource-paginated-extra-keys`, `UX-path-param-metadata`, `UX-get-body-desktop-direct`, `UX-response-image-preview`, `UX-shortcuts-caps-lock`, `UX-logout-dialog-save-endpoints`, `SYNC-SENDER-KIT-ENVIRONMENT`, `UX-login-rename-box-shown-name`, `UX-workflow-run-note-into-view`, `LOGIN-STAGE-MOTION-pulse-finish`, `UX-sidebar-same-name-hint-you`, `UX-remove-set-anime-effects-action`.

### Waiting for a design pick (not buildable yet)

#### 🎨 UX-tree-readability (P1)
**✅ SHIPPED 2026-12-22** (`2b4a2d28`): wider folder indent and a full-strength guide line.
**Owner's words:** *"If I clicked on a folder to expand it, the endpoints' list is almost on the same horizontal (left and right) level as the folder itself, so it's hard to guess if the endpoint under a folder is inside the folder or outside of it. the tree really isn't visually built very good."*

#### 🎨 UX-response-structure-readability (P1)
**✅ SHIPPED 2026-12-22** (`2757929b`): guide lines coloured by depth (violet, sky, amber, teal, repeating) and semibold keys with muted quotes. The options weighed are in the commit's `Decisions:`.
**Owner's words:** *"same thing for big endpoint responses that turns into a mess of characters and needs a good visual cleanup job to be visually appealing to look at and easy to understand the structure of it at a glance, instead of having to use my mouse curor as a ruler"*. Second complaint on this: `UX-response-tree-readability` (2026-11-09) added indent guides and it is still not enough.

### Tasks (call by name; never in a night queue)

| Task | What it is | Who |
|:--|:--|:--|
| TASK-walk-night-runs | Open the items of the last two night runs in the live app; their walk was blocked at sign-in. Start with split view, Postman import, History restore. | Agent |
| UX-fullscreen-layout-audit | Every dialog and screen in full screen; findings become backlog items. **Asked for on 2026-12-07: run first.** | Agent |
| TASK-anime-effects-walk | SAKUGA-FX-2 slice 11 and `SAKUGA-FX-c-visual`: every effect mid-play, light and dark. | Agent |
| TASK-firefox-speed | Measure Firefox animation speed after `893ba196`; may need `UX-firefox-playwright-project`. | Agent |
| UX-sync-dev-copy-stale | Dry-run push from PMS; confirm the 26 old paths are gone. | Agent |
| UX-AUDIT-TASKS (fixtures) | Test data for the five jobs marked *Not ready*. | Agent |
| UX-AUDIT-TASKS (teammate session) | Fill the blank names in `docs/audits/2026-12-07-teammate-session/kit.md`, run it with a PMS coworker. | Owner |
| TASK-iam-registration | In iSupply IAM: add Application `Postboy` (slug `postboy`, phone number not required), one confidential Client per environment with the web and desktop redirect URIs of `docs/iam-sso.md` §2, grant access to yourself and the coworkers, then set the server settings. | Owner (IAM admin) |

### Dropped or parked in this interview

- **Postman gaps dropped:** cookie jar, AWS and other login types, client certificates and proxy, HAR and Insomnia import, streaming replies, mock server, comments, public docs page.
- **Parked ("none for now"):** Workflow runs from a data file, HEAD and OPTIONS, project-wide History. `UX-history-mine-server-side` stays parked.

## ⚑ DECIDED 2026-11-25: the three waiting items go first, and every review proposal is promoted

**The owner's words:** *"promote all reviews proposals. Add the work in 'waiting for you' to the top of the backlog to be finished next"* (2026-11-25), after *"I REALLY want to start building the sakuga UI effects"* the same day. **Status:** ⚑ promoted.

**Next up, in this order, before anything else** (`priorities.md`, *Next up*):
1. ✅ *Shipped 2026-12-02 (`c87873e6`).* **`UX-workflow-a11y-focus-names`** (focus kept on add and remove, named repeated controls, a spoken collapsed Send, fewer per-thread Tab stops in Workflows). Built and parked by the 2026-11-14 night run on branch `lane/ux-workflow-a11y-focus-nam` with failing related tests. The owner hands over the decision: the implementing agent finds why those tests fail (load-sensitive timing or a real bug), fixes the cause without loosening a test (Rule 12), takes light and dark screenshots of the changed Workflow screens, and attaches them to the session report so the owner can look after it lands.
2. **`UX-AUDIT-TASKS`, the open half:** the agent writes the teammate-session kit (a 4-task script and a note sheet in `docs/audits/`) and the fixtures and checks for the five non-core jobs marked *Not ready* in the task bank. Running the session with a PMS teammate stays the owner's; results go to `docs/product/feedback.md`.
3. **`UX-sync-dev-copy-stale`:** re-push the PMS dev copy with `--dry-run` from the PMS repo and confirm the 26 old `/:id/api` tenant paths and old names are gone; report what the dry run would change. The dry run talks to the dev Postboy (it leaves this machine); the owner's instruction covers it.

**Then the Sakuga effects** (`SAKUGA-FX` slices a, b, c), the owner's wish of the same day, before the rest of the queue.

**Promoted: every proposal a review, re-review or docs note made.** Their entries below now say ⚑ promoted 2026-11-25; their rows are in `priorities.md` (rows 56–64 unchanged, new rows from 73). The ones that lived only inside a shipped item's status got their own ID here:
- `LOGIN-STAGE-MOTION-blink`: the Sharingan blink as a sign-in reaction (from the review of slice f; see `LOGIN-STAGE-MOTION`). P3, S. **SHIPPED 2026-11-29** (`fd86ecd7`).
- `UX-workflow-run-as-one-run-per-area`: the one-run **Run as** pick applies only to steps in that login's area (see `UX-workflow-run-as-for-one-run`). P3, S. **SHIPPED 2026-11-26** (`01a3412b`).
- `UX-422-mark-urlencoded-and-step-rows`: a 422 marks Urlencoded and Workflow step body rows too, reusing `lib/bodyErrorPaths.ts` (see `UX-422-mark-body-rows`). P3, S. **SHIPPED 2026-11-26** (`537ce5e1`).
- `UX-workflow-delete-soft-delete`: soft delete, so Undo after a Workflow delete brings its run history back (see `BUNDLE-workflow-history`). P3, S. **SHIPPED 2026-11-26** (`43205b82`).

**Proposed 2026-11-26** (from the reviews of the items shipped that night; the ones not marked shipped were all promoted 2026-12-02, rows 109–114 in `priorities.md`):
- `UX-workflow-step-auth-no-value-marker`: give Workflow step auth fields the same **No value** marker and **Add my value** the Auth tab has (follows `UX-workflow-shared-literal-token`). P3, S. **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`4b847bc2`): a step's Bearer token or Basic password that is a lone `{{variable}}` you have no value for shows the amber **No value** marker and **Add my value**; a name an earlier step extracts is never flagged.
- `UX-login-step-count-skip-deleted-workflows`: a login's step count leaves out steps of Workflows deleted in the last day. P3, XS. **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`8a4d5399`): the login delete dialog's count leaves out steps of Workflows deleted in the last day; they count again after Undo.
- `UX-warn-unsaved-secret-drafts`: warn on reload or logout when an unsaved endpoint draft holds a typed secret, because restored drafts blank secrets. P3, S. **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`9b5d0c4e`): the browser's leave prompt and the **Unsaved changes** log-out dialog also ask when an unsaved endpoint tab holds a typed secret (header, query, path, body or Auth tab) that differs from the saved one; the dialog offers **Log out anyway**. A **Save all** action for that dialog is proposed as `UX-logout-dialog-save-endpoints`.
- `DEFAULT-LOGIN-DEVICE-NAME`: the official Postboy API project's Default login prefills a `device_name` extra field, so its tokens get a recognisable name. P3, XS (low priority). **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`d6042802`): the official project's Default login carries `device_name` = `postboy-api-project`, filled by `postboy:official-project` (also `--existing-only`) while the login has no extra fields; a rerun keeps a changed row and fills an emptied list again.
- `UX-postman-map-palette-command`: add **Coming from Postman** as a Search everywhere command, next to Keyboard shortcuts. P3, S. **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`e11891c4`): **Coming from Postman** (book icon) sits right after Keyboard shortcuts in Search everywhere, also found by *glossary*, *word map* or *terminology*, and opens the same word map dialog as the account menu.
- `UX-drawer-escape-skip-handled`: the sidebar drawer's Escape skips an Escape that is already default-prevented, so on a narrow window one press clears the endpoint selection and the next closes the drawer. P3, S. **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`dc89f97d`): the drawer ignores an Escape that a handler already used, so the first press clears the selection, cancels a name field or leaves the filter, and a further Escape closes it.
- `UX-workflow-rerun-failed-redacted-check`: **Re-run failed steps** pauses on a `[redacted]` placeholder like **Run** does (see `BUNDLE-workflow-run`). P3, S. **SHIPPED 2026-11-29** (`126dfe82`; **Re-run from step N** and **Run from step N onward** pause too).
- `UX-workflow-polish-nits-rest`: the two leftover nits of `UX-workflow-polish-nits`, the bare `token` and the casing (see `BUNDLE-workflow-run`). P3, XS. **SHIPPED 2026-11-30** (`9ae3813b`).
- `UX-body-mode-file-upload-question`: settle the file-upload and body-on-GET question left open by `UX-body-mode-labels`, decided from big-app precedent (owner preference 15). P3, S. *(2026-11-29: the file-upload half moved to `UX-file-upload-body`; only body-on-GET is left.)* **✅ SHIPPED 2026-12-06** (`6696f98f`): Postman and Insomnia let GET and DELETE carry a body and send it, so Postboy does too through both send paths, with an info-icon hint that some servers ignore it; HEAD and OPTIONS stay without a body (deferred). A GET body goes through the Postboy server for public addresses (also from the desktop app) and can't be sent straight to a private host; that part is proposed as `UX-get-body-desktop-direct`.

**Proposed 2026-11-30** (from the reviews of the items shipped that night; the two below were promoted 2026-12-02, rows 115–116 in `priorities.md`):
- `UX-send-blocked-banner-braces`: the endpoint Send-blocked banner's tooltip names unresolved variables as `{{name}}`, matching the Workflow banner (`RequestPanel.tsx`; follows `UX-workflow-polish-nits-rest`). P3, XS. **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`9d94e677`).
- `UX-contract-save-paginated-extra-keys`: for a paginator body with extra root keys (for example `success`), offer Paginated and save the extra keys on the endpoint, so they aren't silently treated as a plain object (follows `UX-contract-save-paginated-response`). P3, S. **⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02).** **✅ SHIPPED 2026-12-07** (`4550ade3`): Save as Resource links the endpoint as Paginated and saves the extra keys as its own response fields.

---

## ⚑ DECIDED 2026-12-02: the owner's nine requests

**The owner's words:** nine messages on 2026-12-02: a failing Postman v2.1 import, a silent environment rename, variable names that stay narrow, slow animations in Firefox, an import screen that does not fill the window, enum labels from Laravel, a Sakuga effect for the import list, a side-by-side editor and a question about two features. Decisions are made; each entry below is written as decided. **Status:** ⚑ promoted 2026-12-02. Rows 117–125 in `priorities.md`; the four P2 bugs first, in the order given.

### ⚑ UX-postman-v21-import-required Importing a Postman v2.1 export fails with "field is required"
**Status:** **SHIPPED 2026-12-06** (`072a4268`): a v2.1 request with an empty, query-only or object-shaped URL imports (as `/` or the written path), a blank-named saved response imports as "Example", nameless body or response fields are left out, and a failed save names the request, field, example or folder in plain words. The owner's exact collection was not available. ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"While exporting a certain v2.1 postman collection and importing it here it failed with something like "field is required" but I'm not sure what that means... but importing the same postman collection as 2.0 export worked perfectly fine, not sure why this is but it needs investigation and fix"* **Level:** P2 (bug). **Size:** S–M.
**Problem:** the same collection imports as a v2.0 export and fails as v2.1 with a 422 whose message names a field but not the request or what to do. The owner's exact collection is not attached yet.
**Recommended shape:** reproduce with v2.1 exports. v2.1 differs from v2.0 mainly in `url` as an object with `raw`, `host`, `path`, `query` and `variable`, `auth` as typed key/value arrays, and `body.options`. Find which field the 422 "is required" comes from (the backend import validation or the frontend mapper), fix the mapping so every collection that imports as v2.0 also imports as v2.1, and make any remaining import error name the request and field in plain words ("Request 'Create order' has no URL").
**Brief.** Files known to be touched: the backend import FormRequest and the Postman importer in `frontend/src` (the worker finds both first). Add a regression test per v2.1 shape (URL object, typed auth arrays, body options). Check the other Postman path too (the Collection import and the Environment import share no code, so name which one fails).

### ⚑ UX-env-rename-local-silent Renaming an environment to "local" is silently reverted
**✅ SHIPPED 2026-12-06** (`3157c4d2`): a refused rename keeps the field open with the typed text and shows the server's reason under it; `Local` with a capital still saves.
**Status:** ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"renaming an environment to "local" is skipped/ignored without ANY warning or errors but "Local" works"* **Level:** P2 (bug). **Size:** S.
**Problem:** the backend already rejects the name with a 422 ("\"local\" is reserved for each member's private local environment. Pick another name.", `backend/app/Services/EnvironmentService.php` near line 255), but the rename box drops the error and the name silently goes back.
**Recommended shape:** show the server's message inline on the rename field and keep the typed text so the user can change it; do the same for every 422 the rename can return. Decision: "Local" with a capital stays allowed. The reserved name is the exact lowercase word the sync code uses, and changing that would touch existing data.
**Brief.** Files known to be touched: the environment rename component and its mutation hook in `frontend/src` (find them), no backend change. Test: renaming to `local` shows the message and keeps the text; `Local` still saves.

### ⚑ UX-variables-name-column-width Variable names get the same room as values
**Status:** ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"In variables tab there's space for variable name and value, sometimes the name is longer than the input field and expanding the side-bar only expands the value input , keeping name input the same size. This needs to be fixed and be more responsive"* **Level:** P2. **Size:** S.
**Problem:** the name box keeps a fixed width while only the value box grows, so a long variable name is cut off however wide the panel gets.
**Recommended shape:** decided from Postman's and Insomnia's variable tables: name and value share the width proportionally (about 40/60) so both grow when the panel widens, each with a sensible minimum; a long name shows in full on hover and when focused.
**Brief.** Applies to every variables table that uses the same row component: environment, global and collection/project variables. Find the shared row component first and change it once; no new styling files (Tailwind only). Test the row's classes and the title/hover text.
**✅ Shipped 2026-12-07** (`4a1de6d7`): the name and value cells of every variable row use the shared `VARIABLE_NAME_CELL` (`flex-[2] min-w-32`) and `VARIABLE_VALUE_CELL` (`flex-[3] min-w-0`) constants in `VariableRowParts.tsx`, so both grow with the panel (the value box still shrinks first when space is short) and the full name shows on hover; the "Project default: …" line under an overridden environment row starts at the row's left edge. Tests: `VariableColumns.test.tsx`.

### ⚑ UX-firefox-effects-performance Animations are heavy and laggy in Firefox
**✅ SHIPPED 2026-12-06** (`893ba196`) except the before and after frame times: the lane had no Firefox, so none were recorded. Someone should measure the sign-in stage and a Go-crazy chromatic split in Firefox once and note the numbers here (`UX-firefox-playwright-project` would automate it). `DESIGN.md` has the new motion budget.
**Status:** ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"our animations works horribly on firefox. I have a developer using firefox and chrome, they work well on chrome but are very heavy and laggy on firefox"* **Level:** P2. **Size:** M.
**Problem:** the Sakuga effects, the sign-in stage motion and other animations run well in Chrome and badly in Firefox.
**Recommended shape:** profile them in Firefox (the e2e container's Playwright Firefox if present) and find what Firefox renders slowly: typically animated `filter` or blur, `backdrop-filter`, `box-shadow`, `mix-blend-mode`, large SVG filters, canvas redraws without `requestAnimationFrame` throttling, and many layers animated at once. Switch those to transform and opacity only, or give Firefox a lighter path, and keep the look in Chrome. Record before and after frame times in the commit.
**Brief.** Files known to be touched: the Sakuga effect engine and its styles, `AuthLayout` and the sign-in stage, and the motion section of `DESIGN.md`, which gets a rule listing the properties not to animate. Later effects (`SAKUGA-FX-2-import-scroll`) must follow that rule.

### ⚑ UX-import-fullscreen-layout The import dialogs use the whole screen in full screen
**✅ SHIPPED 2026-12-06** (`9156b41d`): the maximized Postman preview has a settings column and a tree column that fills the height; the progress log grows with the dialog (fixed height in the normal-size dialog); the done and error screens are centered. The live walk of the maximized dialog (about 1900x1000, light and dark) is still to do; `UX-fullscreen-layout-audit` stays open.
**Status:** ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"in import screen I hit full screen and it looked kinda good, the grid distribution was very off, like I think the fullscreen layout needs a revisit, and when I hit import, the import section that keep scrolling was filling just the top part of the screen with the rest empty. It should have filled the screen, being the only thing running but I think this is bigger than this single screen/popup and I think most of our screens and layout needs a UI revisit especially the fullscreen which I think wasn't handled very well everywhere"* **Level:** P2. **Size:** S–M.
**Problem:** in full screen the import dialog's columns leave large empty bands, and while importing the scrolling progress list fills only the top part of the screen.
**Recommended shape:** in the import dialogs' full-screen mode the columns use the width sensibly, and while importing the progress list fills the dialog's height. Follow-up recorded in this entry: a fullscreen and layout audit of every dialog and screen (`UX-fullscreen-layout-audit`, run with `/ux-audit deep`; its findings become their own entries).
**Brief.** Files known to be touched: the import dialog components and their full-screen wrapper in `frontend/src` (find them). Check light and dark. Do not rework other screens in this slice.

### ⚑ ENUM-LABELS-FROM-SYNC Enum dropdowns show the label and the value
**✅ SHIPPED 2026-12-06** (`344e8c43`): options read `1 — Pending` and still send `1`; labels also come from a `oneOf`/`anyOf` of `{const, title}`. They appear in the owner's project once the Laravel API emits `x-enum-varnames` (sender docs row 2.3).
**Status:** ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"I want the ENUM field when exported from laravel/synced to postboy to show both label and value. so if pending = 1 and confirmed = 2 , then I want the dropdown to show both instead of just 1 and 2"* **Level:** P2. **Size:** M.
**Problem:** a synced enum is a dropdown of bare values, so the user must remember that 1 means Pending.
**Recommended shape:** wherever a synced endpoint's enum dropdown appears (body fields and query or path params, `EnumValueInput`), each option reads `1 — Pending` and the value sent stays `1`. Labels come from the OpenAPI spec's enum label extensions: check which the importer already reads (`x-enum-varnames`, `x-enumNames`, `x-enum-descriptions`, or a `oneOf` with `const` and `title`) and keep them. When a spec has no labels the dropdown shows the bare value as today.
**Brief.** Files known to be touched: the OpenAPI importer, the stored enum shape (additive, Rule 10) and `EnumValueInput`. Sync sender docs get one line: if the owner's Laravel API does not emit labels yet, the sender must add `x-enum-varnames` (or the extension the importer reads) next to `enum`. Test an enum with labels, without labels and with a `oneOf` `const`/`title` shape.

### ⚑ SAKUGA-FX-2-import-scroll Sakuga effects for the import list
**Status:** ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"add sakuga animations for import collection scroll that goes through the list of stuff imported"* **Level:** P3. **Size:** S–M.
**Problem:** the import's scrolling list of imported items has no effects.
**Recommended shape:** while an import runs, each imported row arriving in the list gets a short Sakuga entrance (a speed-line swipe in, a small ink or holo tick when done, per world as `SAKUGA-FX` defines), and the finished import gets one power-up. It obeys the effects level (Off by default) and the reduced motion rules of `SAKUGA-FX-2`, and the Firefox rule from `UX-firefox-effects-performance` (transform and opacity only).
**Brief.** Build after `UX-firefox-effects-performance` and `UX-import-fullscreen-layout`. Files known to be touched: the import progress list and the Sakuga effect kinds.
**✅ SHIPPED 2026-12-07** (`05dd5f02`): each line arriving in the import progress list (plain import and Postman enrich) plays a silent `import-row` entrance, an ink dash (Wanderer) or a scan line with one spark (Duelist) plus a pop-in, from Bold, at most one every 90 ms; the finished import keeps its existing power-up. It is a new row in Tune it's Constant group (65 effects, 62 sounds).

### ⚑ UX-split-view Two endpoints side by side
**Status:** ⚑ promoted 2026-12-02 by the owner's direct request. **Owner's words:** *"I want the option for multiple layouts, like open 2 endpoints at the same time side by side horizontally or vertically, I think paired with fullscreen this can be very robust"* **Level:** P2. **Size:** L, built in slices.
**Problem:** only one endpoint can be on screen, so comparing two requests or reading one while editing another means switching tabs.
**Recommended shape (decided from VS Code's editor groups, the big-app precedent; Postman and Insomnia have no split):**
- **Slice a:** **Split right** and **Split down** on a tab's context menu and as Search everywhere commands. Two panes at most, each with its own active tab and its own request/response panel. A draggable divider. Dragging a tab into the other pane moves it. Closing a pane's last tab removes the split. The split is remembered per browser like open tabs.
- **Slice b (later):** keyboard shortcuts identical on web and desktop, and the fullscreen pairing.
**Brief.** Files known to be touched: the tab bar and workspace layout in `frontend/src` (`TabBar.tsx`, `WorkspacePage.tsx`) and the tab store. Pane layout is UI state, so Zustand only. Traps: shortcuts and the active-tab logic that assume one open request; reviewer required.
**✅ Slice a SHIPPED 2026-12-07** (`e5903ac0`): Split Right / Split Down in a tab's right-click menu and Search everywhere (two or more open tabs), at most two panes each with its own tab strip, active tab and request and response panel, a draggable divider (arrow keys, double-click resets, 20% to 80%), drag a tab or **Move to Other Pane** to move it, Send, Save and the cURL shortcuts act on the focused pane, closing a pane's last tab removes the split, remembered per browser (Scratchpad, Example and History tabs are not). In full screen the other pane is hidden. **Slice b stays open:** keyboard shortcuts for splitting, identical on web and desktop, and the full-screen pairing.
**✅ Slice b SHIPPED 2026-12-07** (`5cb5df87`): split right, split down and focus-other-pane shortcuts, and full screen keeps both panes.

### UX-shipped-features-discoverability Help users find features that already shipped
**Status:** Proposed 2026-12-02 (not promoted). **Found:** by the owner's question the same day (see below). **Level:** P3. **Size:** S.
**Problem:** the owner asked *"What happened to the features about Postboy own fully detailed collection and the thing about exporting the sync API in multiple formats like curl or python so other systems can integrate with us easily"*. Both shipped: `POSTBOY-API-PROJECT` slices a and b (`768b4507`, `fab0d6f7`) and `SYNC-SENDER-KIT` (`39820acf`, the Integrations tab's copy-ready push scripts in cURL, Node, Python, Go, GitHub Actions and Azure Pipelines). The owner could not find them.
**Recommended shape:** a "What's new" note in the account menu listing features shipped in the last two weeks, each with a link to where it lives.

---

## ⚑ DECIDED 2026-11-15: small items built together as bundles

**The owner's words:** *"I feel like we have too many small UI items, can't we merge some of them together so it's faster to implement?"*, then *"Sure, merge the items as you see fit"*. **Status:** ⚑ promoted (every part was already promoted 2026-11-14).

**Why bundles.** Every item pays the same fixed cost whatever its size: a planner, at least one Opus review, a docs note and a landing check. In the 2026-11-14 night run Opus review was $10.40 of $24.64, and the Claude usage limit paused the run for 5h56m. Fewer, bigger slices spend less of that limit per visible change, and items that edit the same files stop waiting for each other's lanes.

**Rules for every bundle.**
- One bundle is **one slice**: one plan, one branch, one review, one commit. The commit names every part's ID, and docs-sync ticks each part.
- Its parts keep their own entries below, which stay the source for each part's design, Brief and tests. The bundle entry only lists them and their order. Build the parts in the order listed.
- A part that already works in the code is skipped and named in `Decisions:` (several audit rows were built before their status was updated).
- A bundle stays at about medium size, 6–8 code files. If the planner finds it larger, it builds the parts in order, stops at a clean point, and says which parts are left.
- Merged only items that change the same screen and files. Bugs that need reproducing first, credential and permission changes beyond the leak pair, public API changes and anything L-sized stay on their own.

### LOGIN-STAGE-MOTION-abc The card and the disc: sign-in reactions, the eyelid success, the circle theme switch
**Status:** SHIPPED 2026-11-15 as one commit (ADR 023 §3.2 and §3.7). Built as the Brief says, with these choices: a failed attempt on either tab shakes the card (the Token tab too); the success light is plain DOM in `lib/loginLight.ts` so it outlives the login page, and the sign-in request stays pending until the screen is covered.
Slices (a), (b) and (c) of `LOGIN-STAGE-MOTION`: the card's load rise, the scale-only disc pulse while signing in, the owner's reference shake on a wrong password; on success the disc opens like a garage-door eyelid onto the light that covers the screen and fades onto the workspace; the theme switch grows the new scene as a circle out of the disc with View Transitions. All three live on `AuthLayout.tsx` and `BrandDisc.tsx`. Follow `LOGIN-STAGE-MOTION`'s Brief. (Slices d, e and f stay one each: the scenery and the Sharingan are each large, and the tumbleweeds roll across the dune slots the scenery adds.)

### BUNDLE-postman-credential-leaks Postman export and import stop leaking credentials — **SHIPPED 2026-11-16** (`aed89f17`; `UX-export-literal-bearer-token` and `UX-import-example-masking` with it)
`UX-export-literal-bearer-token` (a Bearer token typed into an endpoint's auth goes into the export in clear with both credential switches off), then `UX-import-example-masking` (examples from a plain Postman import keep literal `Authorization`, `Cookie` and passwords). P0. Reviewer required (credentials and masking).

### BUNDLE-response-body The response body keeps your place and reads denser
`UX-response-keep-scroll` (real users: switching tabs puts a long response back at the top), `UX-response-denser-lines` (about 19px lines), `UX-response-hover-icons` (one copy icon, one distinct "save as variable" icon), `UX-response-tree-roving-focus` (arrow keys move through the tree). All in `ResponseBodyView.tsx` and the tree.

### BUNDLE-response-header The response header in one row, with a next step on a 401
`UX-response-header-one-row` (five rows of controls before the first JSON line become one; search as an icon), then `UX-401-add-auth-button` (a 401 on an endpoint with no auth offers **Add auth**, in a History tab too).

### BUNDLE-history-reading One JSON tree everywhere, and an opened History row fills its area — **SHIPPED 2026-11-16** (`0a03ba6b`; `UX-readable-json-matches-tree` and `UX-history-row-fills-space` with it)
`UX-readable-json-matches-tree`, then `UX-history-row-fills-space`.

### BUNDLE-history-followups History follow-ups — **SHIPPED 2026-11-16** (`8ddea221`; `UX-history-tab-raw-body-inline-diff` and `UX-masked-header-echo-in-body` with it)
`UX-history-tab-raw-body-inline-diff` (an inline diff for raw bodies on the Recorded view), `UX-masked-header-echo-in-body` (a masked request header's value echoed in the response stays readable). Reviewer required (masking).

### BUNDLE-synced-run-view The synced endpoint's Run view in plain words, with a base URL you can type
`UX-synced-run-view-words` (changes `docs/rules/postman-ui.md`: reviewer required), then `UX-base-url-popover-field` (both parts).

### BUNDLE-variables-panel Split the Variables panel, then fix its words and icons
`EXTRACT-ENV-VARIABLES-COMPONENT` first (the 1,700-line file split, no visible change), then `UX-variables-panel-words` and `UX-environment-row-controls`.

### BUNDLE-sync-enrich Close the last gaps of the Postman enrich import
**SHIPPED 2026-11-16** (`64d2ddbd`), both parts.
`UX-sync-enrich-unmatched-step`, `UX-sync-enrich-script-rules`.

### BUNDLE-empty-workspace The empty workspace screen — **SHIPPED 2026-11-16** (`d12405a0`; `UX-empty-states-pattern` and `UX-empty-screen-dead-cards` with it; the Contract empty state stays `UX-contract-empty-state-words`; `UX-postman-first-run-import` is settled by the Import card)
`UX-empty-states-pattern` (one empty-state pattern), `UX-empty-screen-dead-cards` (a view-only member's New Endpoint card does nothing).

### BUNDLE-tabs New request "+", and one Settings tab per project
**Status:** **SHIPPED 2026-11-19** (`7db11c82`): a **+** after the last tab opens the one quick-request tab with the cursor in the address field; Project Settings tabs are titled with the project's name; the dots were already explained and the unused `ResponseDisplay` was removed. Alt+T and several quick-request tabs stay open under `UX-new-request-tab-plus`.
`UX-new-request-tab-plus`, `UX-one-settings-tab-per-project`, `UX-postman-polish-nits` (a tab's two unexplained dots: unsaved becomes the close **x** turning into a filled dot). All in `TabBar.tsx` and `lib/store.ts`.

### BUNDLE-scratchpad The Scratchpad's gaps, and a harmless empty Send
**SHIPPED 2026-11-25** (`0d5d4e73`).
`UX-send-empty-address` (an empty address writes a "GET ERR" History row on every press), then `UX-quick-request-tab-gaps` with `UX-scratchpad-no-base-url-chip` and `UX-scratchpad-no-project-404s` (keep the name Scratchpad; Auth, an always-visible Save, no false chip, one cURL menu, no 404s).

### BUNDLE-sidebar-menus Sidebar and endpoint menus
**SHIPPED 2026-11-24** (`e20f059c`), with all six items below.
`UX-endpoint-copy-link` (Postman's **Copy link**), `UX-endpoint-menu-edit-rename` with `UX-endpoint-rename-icon-f2`, `UX-project-row-menu` (a "…" and right-click menu instead of a bare trash icon), `UX-move-empty-new-folder`, `UX-export-menu-names-project`.

### BUNDLE-address-bar The address bar and Enter
**SHIPPED 2026-11-24** (`966defce`), with both items below.
`UX-urlbar-ctrl-l-steals-focus`, `UX-enter-sends-with-empty-variable-hint` (Enter must not send while the `{{` popup is only a hint).

### BUNDLE-logins Login menu and login hints — **SHIPPED 2026-11-16** (`bc1ece94`; `UX-login-menu-heading`, `UX-summary-card-light-links`, `UX-token-pointer-when-configured` and `UX-login-delete-step-count` with it)
`UX-login-menu-heading`, `UX-summary-card-light-links` (names look like links in the light theme), `UX-token-pointer-when-configured` (names the area's login, ADR 039), `UX-login-delete-step-count`.

### BUNDLE-summary-card Summary card follow-ups
**Status:** **SHIPPED 2026-11-22** (`5f4e0b63`): both items below (no field count until the fields load; links in an expanded long description open in a new tab, with a chevron **Show less** button).
`UX-summary-resource-zero-fields-flash` (" · 0 fields" until the query settles), `UX-description-links-in-long-text`.

### BUNDLE-import Import preview and large imports
**Status:** **SHIPPED 2026-11-22** (`e9618e14`): both items below (Maximize gives the tree at least 60vh and a folder's count and checkbox follow the search; Resource fields are written in groups of 100).
`UX-import-preview-maximize-and-counts`, `UX-import-resource-field-chunks`.

### BUNDLE-workflow-sidebar Workflow names readable in the sidebar
**Status:** **SHIPPED 2026-12-06** (`0cf3da7c`): names wrap to two lines in the normal font, the thread and step counts moved to the row's tooltip; `UX-workflow-sidebar-reach` skipped (one project shows at a time, `636fcc71`).
`UX-workflow-sidebar-meta` (names cut to five letters), `UX-workflow-sidebar-reach` (its smaller fallback only if `UX-one-project-sidebar` has not landed; skip it if it has).

### BUNDLE-workflow-editor Workflow editor follow-ups
**Status:** **SHIPPED 2026-11-19** (`6cb0b23c`): all four items below, plus a red border on a Matches-schema row with no Resource.
`UX-workflow-rule-empty-value-dropped` (an unfilled expected value vanishes on Save), `UX-workflow-path-param-hint-id-only`, `UX-workflow-picker-flip-up`, `UX-workflow-template-duplicate-tabs`.

### BUNDLE-workflow-run Workflow run screen polish
**Status:** **SHIPPED 2026-11-22** (`cb341941`): all six items below except the bare `token` and casing nits of `UX-workflow-polish-nits`; **Run** pauses on `[redacted]` (Run view only at first; **Re-run failed steps** pausing too shipped 2026-11-29, `126dfe82`); the divergence icon got an accessible name, no visible marker. Follow-ups ⚑ promoted 2026-11-25 (`UX-workflow-rerun-failed-redacted-check`, `UX-workflow-polish-nits-rest`, `UX-body-mode-file-upload-question`): check **Re-run failed steps** for `[redacted]` (P3, S); the two leftover polish nits (P3, XS); settle the file-upload and body-on-GET question left open by `UX-body-mode-labels` (P3, S).
`UX-workflow-flaky-banner`, `UX-workflow-run-collapse-passed`, `UX-workflow-divergence-icon-hover-only`, `UX-workflow-redacted-placeholder`, `UX-run-colour-vocabulary` (one colour meaning for every run result), `UX-workflow-polish-nits`.

### BUNDLE-workflow-history Workflow run history
**Status:** **SHIPPED 2026-11-22** (`9e0cdbc0`): all three items below. Follow-up ⚑ promoted 2026-11-25: `UX-workflow-delete-soft-delete` (P3, S): soft delete, so that Undo after a workflow delete brings its run history back too; today Undo re-creates the workflow with a fresh id and without its runs, and the toast says so.
`UX-workflow-history-step-count`, `UX-workflow-delete-history-undo`, `UX-workflow-history-row-marks`.

## 🔥 Real-user feedback 2026-11-09: the response area and History (top of the list)

The owner brought these from real users who are unhappy with the experience, so they rank above everything else in `docs/product/priorities.md` (rows U1–U5). The designs were settled through `/product-owner` on 2026-11-09; the build go-ahead is still the owner's (say "build U1" or hand the rows to `/batch-run`). Build order is the table's order: the two bugs first, then the tree, then the History tab (which reuses the changes list that U2 builds), then full screen (which needs U1 and looks best with U3).

The owner's words, which the five entries below keep whole:

> *"when handling a big response like listing 500 items the user trying expanding the response section to full page and it did expand but the response section didn't change size and remained the same size with empty space under it. This is very bad UX and the response section should take all remaining space so it can be bigger or smaller depending on the size of the section itself."*
>
> *"I want an ACTUAL full screen mode for response which makes the response take the entire screen with the params/body, headers and auth being a side menu (that can be opened or closed) on the right side of the screen. … constantly opening/closing the full screen mode of response will be really annoying"*
>
> *"loading history doesn't work. … I hit 'load into run' and it routed me back to the 'unauthenticated' response with my current values not being changed, so the history load did literally nothing!"*
>
> *"I also would like the history load to open in a separate tab similar to postman … loading history should [not] cost a network call or anything to the actual endpoint as the data is already saved, it just displays it in a nice way, with the option to send similar to postman (params and stuff is also editable) and actual requests sent from history loaded tab (changing or not changing) gets saved to original endpoint's history as if it was sent from there."*
>
> *"I don't think the tree is clear enough … when stuff is nested I feel it's not clear enough which item is under which (maybe cuz we don't have the lines) … an item and the item under it gets a bit too much of an offset to the right … also omit keywords like (items) in the response, it's ugly and confusing and just show nothing but the raw data similar to postman."*

Decisions made with the owner on 2026-11-09:

- The token the owner saw in History was **masked** (`[redacted]`), so there is no leak to log. History can't give back yesterday's token (owner preference 10); the fix is to say so, not to unmask it.
- The History tab's **Send** replays the **exact recorded request** by default. The user can **choose to use today's settings** instead (the selected environment's address, the active login's auth, the project's default headers), and the tab **shows what changed** from the recording, in plain words, including the user's own edits. The owner: *"my biggest worry in the app is being confusing"*.
- **Load into Run stays** next to the new **Open in new tab**; the owner: *"keep both but fix what's wrong with current one"*.
- The new response tree opens **everything** for responses of normal size, and only the first two levels above a size limit.

### UX-response-fills-space The response body fills the space the response area has
**Status:** Shipped 2026-11-09. **Found:** 2026-11-09, real-user feedback via the owner. **Level:** P1. **Size:** S.
**Problem:** in the Run view the response area is a column of the status and time, the Body/Headers tabs, a search bar and the body. The body itself is capped at `max-h-72` (about 288px) in `ResponseBodyView.tsx` (the raw text, the unparseable-JSON text and the tree all carry it). However tall the area is made (a user dragged the divider up or used a large window), the body stays 288px with empty space under it, so a 500-item list is read through a small window. There is no expand button on the response pane today (the only `maximizable` controls are on dialogs), so what the user pressed to "expand to full page" was most likely the divider or the window; confirm if a button exists in the desktop build.
**Recommended shape:** the status row, tabs and search bar keep their height; the body takes **all the remaining height** of the response area (`flex-1 min-h-0 overflow-auto`) and scrolls inside it, so it grows and shrinks with the area. Same in the Scratchpad's response area, which has its own copy of the divider code.
**Brief.** Files: `frontend/src/components/response/ResponseBodyView.tsx` (the three `max-h-72` uses, lines near 120, 160 and 187), `components/response/ResponseViewer.tsx` (its root and the wrapper in `RequestPanel.tsx`: `<div className="flex-1 overflow-auto">` around `ResponseViewer`), `features/request/components/ScratchpadPanel.tsx`. Check the other places that render `ResponseViewer` or the tree (a Workflow step's dry-run response and an Example tab) still get a sensible height where the parent isn't a sized pane. `features/request/components/ResponseDisplay.tsx` has the same `max-h-72` but appears to be used only by its own test; confirm before changing it. Tests: jsdom has no layout, so a unit test can only assert the class changes; prove it with a Playwright release-gate check that the body's height equals the area's height minus the header rows after the divider is dragged. Trap: nested `overflow` containers: the page's own scroll must stay one scroll area, not two.

### UX-history-load-into-run-noop Load into Run looks like it does nothing
**Status:** Shipped 2026-11-09. **Found:** 2026-11-09, real-user feedback via the owner. **Level:** P1. **Size:** S–M.
**Problem:** the user's token had expired, so Send returned 401. They opened History, found yesterday's working request, pressed **Load into Run**, and landed back on the same 401 response with their values unchanged: *"the history load did literally nothing"*.
**Likely cause (read from the code; confirm live):** `buildHistoryRestore` (`lib/historyRestore.ts`) deliberately keeps the tab's own values for everything History masks or Send injects (the `Authorization` header, the project's default headers, the auth query key). Yesterday's request differed from today's only by the token, which is masked in History, so the restore changed nothing visible. Then the handler (`WorkspacePage.tsx`, `onLoadIntoRun`) switches to the Run view, which still shows the old 401 response. Nothing tells the user that nothing changed and why. The restore also returns without doing anything when the tab has no draft yet.
**Recommended shape:** after **Load into Run**, show a short note in the Run tab saying what was loaded and what was kept: the values that changed from the tab's own (each as *"changed from X to Y"*), and for what it could not bring back, the reason (*"The Authorization header is hidden in History, so your current login is still used. Nothing else was different."*). If the load changes nothing, say that in the same words instead of switching silently. Never unmask a stored value (owner preference 10). The changes list is the same component the History tab uses (UX-history-open-in-tab), so build it here first.
**Brief.** Reproduce with the owner's case: a row sent with a token, then today's tab without one, then Load into Run. Files: `lib/historyRestore.ts` (returns `pathMatched` and `pathVariablesChanged` today; add what it changed and what it kept), `hooks/useRestoreFromHistory.ts`, `pages/WorkspacePage.tsx` (`onLoadIntoRun`), `components/journal/JournalRow.tsx` (the button). Tests: a unit test over `buildHistoryRestore` for "only the masked header differed" returning an empty change list with the reason; a component test for the note. If the live reproduction finds a different cause (for example the restore failing for a tab with no draft), fix that too and say so in `Decisions:`.

### UX-response-tree-readability The response tree shows nesting clearly and reads like raw JSON
**Status:** Shipped 2026-11-09. Supersedes `UX-response-tree-wrapped-list` (priorities row 22). **Found:** 2026-11-09, real-user feedback via the owner. **Level:** P1. **Size:** M.
**Problem:** the owner finds it hard to see which item sits under which, a child sits too far right of its parent (key 2 under key 1 *"feels nested several layers deep, not just 1"*), and labels like *"4 items"* and *"4 fields"* are ugly and confusing; they want just the raw data, like Postman.
**Why it looks that way (read from `JsonTreeNode.tsx`):** each level wraps its children inside its own `div` with `depthClass(depth)` padding, and the wrapper sits inside its parent's, so the indent adds up: 16px, then 48px, then 96px for levels 1, 2 and 3 (about 4× faster than intended). Leaf rows also have no chevron gap, so a leaf's key doesn't line up with a sibling object's key. There are no lines joining a child to its parent.
**Recommended shape:** a foldable raw-JSON view, like Postman's Pretty: keys and text values in quotes, `{` `}` `[` `]` and commas, the closing bracket on its own line at its opener's indent, `""` for an empty string instead of "(empty)", a folded object or list shown as `{…}` or `[…]` with **no count word**. One constant indent per level (the nesting itself carries it, so the step is not added again), a thin vertical guide line at each level so a child visibly belongs to its parent, a fixed gutter for the fold arrows, and keys that line up in a column. Colours by type stay. Hover or keyboard focus still reveals the per-value actions: Copy value, Copy JSON path, **Use as variable**, **View in contract**. JSON paths (`data.items[0].id`) and the accessible names (*"Expand data.items[0]"*) stay as they are. **Expand all / Collapse all** and the search box keep working.
**Open by default (owner's choice):** everything open for responses of normal size, so a `{data:[…]}` list shows its rows; above a size limit only the first two levels open. Start the limit from the large-response warning already in `ResponseBodyView.tsx` and tune it by measuring a 500-item list.
**Brief.** Files: `features/request/components/JsonTreeNode.tsx` (279 lines; the `DEPTH_CLASSES` lookup exists only because inline styles are banned, and real nesting with one `pl-4` and a `border-l` per level removes the need), `components/response/ResponseBodyView.tsx`, and `ResponseViewer.tsx` (the Expand all token). Tests: `JsonTreeNode.test.tsx` (374 lines) and `ResponseDisplay.test.tsx` match texts like `key:` that gain quotes and commas; the `<mark>` highlighting trap in `frontend/CLAUDE.md` applies. Add a test that a level-3 row's indent is one step more than level 2 (class names, not pixels). `JsonTreeNode` also renders in `ScenarioStepCard.tsx` (a Workflow step's dry-run response) and `ExtractResourceDialog.tsx`; check both still look right. Traps: a 500-item list fully open is thousands of rows, so measure before adding anything clever (CLAUDE.md Rule 9 forbids a speculative virtual list; add one only if the measurement needs it). Not in scope: `JsonBlock` (the read-only display in History and Examples) unless the owner says it has the same problem; ask when it ships.

### UX-history-open-in-tab Open a History row in its own tab to read it, edit it and send it again
**Status:** Shipped 2026-11-10 (all three slices: U4a the tab, U4b Send as recorded with What changed and Undo, U4c Use current settings); design settled. **Found:** 2026-11-09, real-user feedback via the owner. **Level:** P1. **Size:** L.
**Problem:** a user wants to look at a past request and its response next to their current endpoint tab, copy values across, and try the old request again, as Postman's History does. Today the only action is **Load into Run**, which overwrites the current tab.
**Recommended shape:**
- Each History row (expanded) gets **Open in new tab** as the main action, beside **Load into Run** (UX-history-load-into-run-noop).
- The tab is a new kind modelled on the Example tab (`exampleTabId` in `lib/exampleDraftSeed.ts`, the `type` union on `WorkspaceTab` in `lib/store.ts`): one tab per History row (opening it again focuses it), labelled with the endpoint and the time it was sent, with a history icon so it can't be mistaken for the live endpoint tab. It opens **without any network call**: the recorded request in the full request editor (params, headers, body, auth) and the recorded response in the response area, under a clear strip: *"Recorded 8 Nov, 14:02 · sent by <name> · login <name> · not sent again"*.
- Everything in the request is editable. Masked values show as masked and are never revealed (owner preference 10); a masked value left in the request stops Send with the existing note that names it (`UX-send-redacted-placeholder`).
- **Two ways to send, the user's choice** (default: as recorded). **As recorded** sends the exact recorded method, address, params, headers and body (faithful replay, as Postman does). **Use current settings** swaps in what is selected now: the environment's address, the active login's auth, the project's default headers. Switching shows what it changed.
- A **What changed** list (plain words, one line per change, *"Address: changed from https://staging.example.com/api/users to https://example.com/api/users"*, *"Parameter page: changed from 1 to 2"*, *"Authorization: hidden in History; now sent with your Seller login"*) appears whenever the request differs from the recording, whether because of the settings switch or the user's own edits. Hidden values are named as hidden, never printed. Each line has **Undo** (back to the recorded value). This is the list UX-history-load-into-run-noop builds; reuse it.
- **Send** is a real request. Its result replaces the recorded response in the area and is saved to the **original endpoint's History** exactly as if sent from the endpoint (the owner's words), with the sender and login as usual. The tab's edits are **never saved to the endpoint** (owner preference 2): say so in the same kind of hint the Example tab shows.
- The production guard (owner preference 11) applies whenever the address Send will use is production, which matters most for **As recorded**, since the recorded host can be a different environment from the one selected now. Show the address Send will use, and its environment name when it matches one, before the user presses Send.
**Brief.** Expected: no backend change, since each row already carries the request (method, URL, headers, body) and the response; confirm `JournalEntry` (`types/execution.ts`) holds everything, including the response headers. Copy: the Example tab (`ExampleManager`'s Open, `exampleDraftSeed.ts`, its not-saved hint) for the tab kind and the seeding, `lib/historyRestore.ts` for splitting the recorded URL back into path, params and values. Files to touch: `lib/store.ts` (tab type, open and focus), `components/journal/JournalRow.tsx` and `RequestJournal.tsx` (the new button), `pages/WorkspacePage.tsx` (rendering the tab), `hooks/useExecuteRequest.ts` (saving the send to the original endpoint's History: pass the endpoint id, not the tab id). Tests: five frontend states; opening makes no request (an MSW check that the target host is never called); editing a param adds a line to What changed and Undo removes it; **Use current settings** swaps the address and shows the line; Send records a History row on the original endpoint; a masked header stops Send with the note; the production confirmation appears. Playwright walk in light and dark. Docs (Rule 11): the History page of `docs/handbook/`, `docs/product/features.md`. Traps: History keeps 50 rows per endpoint, so a tab restored after a reload may point at a pruned row (say *"This History row is no longer available"* instead of an empty tab; open tabs may not survive reloads at all, see `UX-tabs-postman-gestures`); the tab's draft must not leak into the endpoint's own draft state, which is keyed by tab id.

### UX-response-fullscreen A full-screen response with the request on a side menu
**Status:** SHIPPED 2026-11-10 in three slices: U5a (request editors extracted), U5b (full screen on endpoint, Example and History tabs) and U5c (the Scratchpad). Proposed 2026-11-09, design settled. **Found:** 2026-11-09, real-user feedback via the owner. **Level:** P1. **Size:** L.
**Problem:** reading a big response needs the whole screen, but trying other inputs means going back to the request editor, so the user keeps toggling between the large view and the editor (*"constantly opening/closing the full screen mode … will be really annoying"*).
**Recommended shape:** a **Full screen** button (the Maximize2 icon, labelled) in the response area's header. In full screen the response (status and time, tabs, search, body) takes the whole workspace, with the sidebar, tab bar and Variables panel out of the way. A slim bar keeps the method, address and **Send** so the user can send again. On the **right**, a side menu holds **Params / Body**, **Headers** and **Auth**, the same editors as the Run view, **opened and closed with a toggle** (its open state remembered across the session, in the UI store). The user edits a value, presses Send and sees the new response without leaving full screen. **Esc** or the same button leaves it; the tab's draft is shared with the normal Run view, so nothing is lost either way. The response area fills the screen height (UX-response-fills-space). Works in every tab that has a response area: an endpoint, an Example, a History tab (UX-history-open-in-tab) and the Scratchpad.
**Decisions made without asking (owner can overrule):** it is an in-app takeover of the workspace (not the browser's own full screen, which differs between the web app and the desktop app and would hide the Variables panel the request editors link to); Send stays in the slim bar because a response mode without a way to send would defeat the point; no shortcut key until a free key is found (owner preference 6).
**Brief.** Copy the drag-to-resize side panel of the Variables panel (`WorkspacePage.tsx` `handlePanelDragStart`, `variablesPanelWidth` in `lib/store.ts`) for the side menu's width. Reuse the Run view's editors by extracting what the Params/Body, Headers and Auth sub-tabs render in `RequestPanel.tsx` (843 lines) into something both the Run view and the side menu mount; do not copy them. UI state in Zustand (Rule 5), not component state. Do not use `Dialog` (its focus trap and `maximizable` mode would block editing in the side menu). Tests: leaving full screen keeps drafts and the open Params sub-tab; the side menu toggle; Esc; Playwright walk at normal and narrow widths in light and dark. Docs: the Run view page of `docs/handbook/`, `features.md`. Narrow windows, settled when built (U5b): below 900 px the side menu lies over the response (below its header, so the buttons stay reachable) with a close button. Also decided in U5b: the top bar stays (environment picker); the slim bar keeps the Send notes (blocked, hidden values, cURL edit); a Variables panel request leaves full screen; the Esc key skips an open dialog, menu or suggestion list. Reviewer follow-ups (U5b): the sidebar shortcuts (Ctrl+K, Ctrl+Shift+S, Alt+Shift+N) and "Go to contract" links leave full screen; the Variables panel stays mounted (hidden) so its unsaved rows survive; in a narrow window the first Esc closes the overlaid side menu; the header buttons drop to icons below 448 px; Params re-reads an address edited while it was unmounted. Decided in U5c (Scratchpad): the same behaviour through a shared hook (`useResponseFullScreen`) and header buttons (`FullScreenControls`); the Scratchpad's own editors (Params, Headers, Body, no Auth or Extractions) became `ScratchpadEditors`, mounted in the shared side-menu shell, so there are two strips (endpoint and Scratchpad) rather than three; the slim bar drops the *Scratchpad — not saved* row and Save as Endpoint…; the side menu's open state and width are shared with the endpoint tabs. `ParamsEditor` with no endpoint (the Scratchpad) now reads the address's params when it mounts (it showed an empty table before, which the next edit wrote back over the address).

---

## ⚑ DECIDED 2026-11-14: the owner's design session for the 16 app rows

The owner answered every 🎨 row of `docs/product/priorities.md` (except LOGIN-STAGE-MOTION, which has its own session) on a review page of sketches, [Postboy design review](https://claude.ai/artifact/Kt7m1v81NF8sSdLbjvNGH9). Every row was approved as recommended; each entry's **Status** line says which option was picked. In short:

- **Approved, recommended option:** UX-response-header-one-row (search as an icon), UX-response-search-and-raw ("Only matches" off), UX-synced-run-view-words, UX-base-url-popover-field (both parts), UX-422-mark-body-rows (red edge, message on hover), UX-workflow-editor-compact (all three remaining parts), UX-workflow-run-as-for-one-run (a **Run as** menu beside Run), UX-history-tab-login-mismatch and UX-history-tab-compare-recorded (a **Now | Recorded** switch), UX-history-tab-raw-body-inline-diff, UX-login-delete-step-count, UX-masked-header-echo-in-body, UX-search-everywhere-commands with UX-search-word-order and UX-postman-shortcut-map (all three parts), UX-endpoint-move-no-visible option B (Ctrl/Shift+click like a file tree, a bottom bar with **Move to…**), UX-variables-panel-words, UX-environment-row-controls, the five wordiness rows (UX-new-endpoint-fewer-fields, UX-contract-empty-state-words with UX-contract-empty-state-synced, UX-empty-states-pattern, UX-network-error-short, UX-settings-integrations-words), UX-sync-enrich-unmatched-step, UX-sync-enrich-script-rules.
- **Built and parked, land them:** UX-workflow-dryrun-chain was landed by hand on 2026-11-15 (`ddb866f8`). UX-workflow-add-to-existing and UX-workflow-no-deep-link were landed by hand on 2026-11-15 (`75cb2aac`, `84216f53`).
- **Not built:** UX-history-mine-server-side stays parked until a user reports losing their own rows.
- **Owner's note on UX-synced-run-view-words:** *"Make sure when hovering over 'synced' it shows the full details we omitted."* A label that replaces a sentence or several chips keeps everything they said in its tooltip (owner preference 23).

## ⚑ DECIDED 2026-11-14: the audit's open questions, the whole queue promoted, and four new items

The owner answered every open question through `/product-owner` on 2026-11-14 and **promoted the whole proposed queue**: every remaining entry of the Fable audit (*Proposed 2026-11-12*), the end-of-run walk entries (*Proposed 2026-11-12: found by the end-of-run live walk*), the older proposed rows in `docs/product/priorities.md` and the four new entries below. Run order is `docs/product/priorities.md`. The owner's words for the promotion: *"All of it, ranked"*.

Answers to the audit's eight questions (each entry's **Recommended shape** stands as written unless noted):

- **UX-one-project-sidebar → yes, one project at a time.** A project switcher at the top of the sidebar; the tree shows that project's Endpoints, Resources and Workflows; a tab from another project carries its letter, and clicking it switches the sidebar, the environment picker and the login switcher to that project. Built last in the sidebar order.
- **UX-run-view-editor-space → yes.** The response area is one thin row until the first Send, then 50/50; a divider the user dragged wins; double-click resets.
- **UX-top-bar-labels → yes, labels and an avatar menu.** **Variables** gets its label (Import already has one, shipped 2026-11-14); refresh, theme, shortcuts, Profile and Log out move under the avatar; the status dot shows only when the server can't be reached.
- **UX-quick-request-tab-gaps → keep the name "Scratchpad".** The owner chose *"Keep 'Scratchpad'"*: build the Auth tab, the always-visible Save, the chip removal, the merged cURL menu and the 404 fix, but **do not rename the tab**. Drop the *— not saved* row only if it adds nothing beside the tab title.
- **UX-response-denser-lines → yes, about 19px.**
- **UX-history-row-fills-space and UX-readable-json-matches-tree → yes, the same tree everywhere.** History rows and Examples use the Run view's response tree and fill their area; masked values stay masked.
- **UX-pasted-token-warning → mask plus one-click move, never block.**
- **UX-body-mode-labels → "Fields".** The modes read **Fields | Urlencoded | Raw**; stored values and the rows-first rule (CLAUDE.md Rule 14) do not change.

Other calls settled the same day:

- **ENUM-INPUT strictness → keep warn-not-block** (confirmed; QA sends invalid values on purpose to check the 422, and `{{variables}}` must fit).
- **UX-contract-save-wrapped-list → promoted.**
- **AUTH-CONFIG-LEGACY-REMOVE → remove the old endpoints** (new entry below). Removing a public route is the owner's call (CLAUDE.md §1a escalation 3); this is that call.

### UX-response-keep-scroll The response keeps its scroll position and folded nodes when you come back to the tab
**Status:** SHIPPED 2026-11-19 (`7d265d5f`, BUNDLE-response-body). Kept in memory only (`stores/responseViewStateStore.ts`), keyed by tab and response, dropped on tab close; Pretty and Raw keep their own scroll. Was: ⚑ promoted 2026-11-14 (the owner's own item, from real users). **Level:** P1. **Size:** S–M.
**The owner's words:** *"people complained about when scrolling down (reached item 15 out of 20), changed active tab to something else then went back it's always at the top again and they have to scroll down. can we preserve scroll state a bit? ofc as long as response didn't change and endpoint wasn't close or anything. just a frontend thing"*.
**Problem:** switching to another tab and back puts the response at the top, so a reader of a long list loses their place every time.
**Recommended shape:** each open tab remembers the response's scroll position, and the tree's folded and opened nodes, while the tab stays open and the response is the same one. A new response (a Send, a replay, an environment change that re-sends) starts at the top as today; closing the tab forgets it. Applies to the Run view, the History tab, the Example tab and the full-screen response. Frontend only, in memory only: no server, no storage across a reload.
**Brief.** Decided: in-memory per tab, keyed by the tab and the response it shows; reset on a new response and on tab close; the fold state rides with the scroll (VS Code and Postman keep both). Files: `components/response/ResponseBodyView.tsx` (the scroll container and the tree's fold state), `components/response/ResponseViewer.tsx`, `lib/store.ts` (tab-scoped UI state belongs in Zustand per CLAUDE.md Rule 5, never server state). Tests: scroll a long response, switch tabs, switch back, assert the position and an opened node are restored; a new Send resets to the top; a closed and reopened tab starts at the top. jsdom has no layout, so assert the stored and re-applied `scrollTop` value; prove it live in the end-of-run walk. Traps: the tree may mount before its rows render, so apply the stored position after the rows exist; the response tree's roving-focus work (`UX-response-tree-roving-focus`) touches the same file.

### UX-endpoint-copy-link "Copy link" for an endpoint
**SHIPPED 2026-11-24** (`e20f059c`, via `BUNDLE-sidebar-menus`).
**Status:** ⚑ promoted 2026-11-14 (suggested by the product owner, accepted by the owner). **Level:** P2. **Size:** S.
**Problem:** a link to an endpoint already works (the workspace address carries `?p=<project>&e=<endpoint>`, read in `pages/WorkspacePage.tsx`), but nothing copies one, so a teammate asking "which endpoint?" gets a description. Postman has **Copy link** on every request.
**Recommended shape:** **Copy link** in the endpoint's **…** and right-click menus, in a tab's right-click menu and as a Search everywhere command; toast *Link copied*. Opening the link signs in first if needed and lands on that endpoint.
**Brief.** Files: the endpoint row menu (`features/projects/components/EndpointRow.tsx` and its menu), `components/workspace/TabBar.tsx`, `components/workspace/CommandPalette.tsx`. Build the URL from the same `p`/`e` parameters `WorkspacePage.tsx` reads; never invent a new format. Tests: the menu item writes the expected URL to the clipboard (mock `navigator.clipboard`); opening the URL selects the endpoint (existing deep-link test is the model). Trap: a member without access to the project gets the app's normal not-found, not a crash.

### AUTH-CONFIG-LEGACY-REMOVE Remove the old per-environment login endpoints
**Status:** **SHIPPED 2026-11-22** (`c7814d40`): `GET` and `PUT environments/{environment}/auth-config` are gone with their controller, resource, request and DTO; `PATCH auth-logins/{login}` on the Default login is the one way to write it. ⚑ promoted 2026-11-14 (owner approved the removal of a public route). **Level:** P3. **Size:** S.
**Problem:** `GET` and `PUT environments/{environment}/auth-config` (`backend/routes/api.php`, `EnvironmentAuthConfigController`) still exist since ADR 039 moved login setup into areas and logins, and map to the *Default* login. The frontend no longer calls them; two ways to write one login invite drift.
**Recommended shape:** remove both routes, the controller and anything only they use, with their tests; say so in the handbook's API notes if they are listed there.
**Brief.** Check with `grep -rn "auth-config"` over `frontend/`, `backend/` and `docs/` first; remove only code no other route reaches. Reviewer required (a public contract change, approved by the owner on 2026-11-14). No data migration: the data already lives in the Default login.

### LOGIN-STAGE-MOTION The sign-in screen reacts to you, opens onto the app through the disc, gains scenery, and hides two fan easter eggs
**Status:** ⚑ promoted 2026-11-14 (the owner's item; *"not really urgent"*). Slices a, b and c SHIPPED 2026-11-15 (LOGIN-STAGE-MOTION-abc); slice d SHIPPED 2026-11-15 (every object the mock offered, ADR 023 §3.8; the dune shapes moved to `lib/loginDunes.ts` with `duneTop()` for slice e's tumbleweeds); slice e SHIPPED 2026-11-15 (ADR 023 §3.9; under reduced motion a summoned tumbleweed rests still on the dune for five seconds); slice f SHIPPED 2026-11-15 (`87e4b74b`; the sign-in pulse is the default reaction; the eyelid blink was built later as `LOGIN-STAGE-MOTION-blink`, SHIPPED 2026-11-29, `fd86ecd7`); all six slices are done.

**⚑ Promoted 2026-11-25 as `LOGIN-STAGE-MOTION-blink` (proposed 2026-11-16 by the review of slice f); ✅ SHIPPED 2026-11-29 (`fd86ecd7`: two lids in the eye's own SVG, closing and opening inside the pulse's 0.9s, finishing on their own even when a wrong password returns early, none under reduced motion):** the Sharingan **blink** as a sign-in reaction (eyelids close over the eye and open again). The mock offered it beside the pulse and only the pulse was built. Level P3, size S. **Design settled 2026-11-14** in a four-round session against a clickable mock of the real sign-in page. **Level:** P3. **Size:** XL, in six slices (a to f), each its own commit.
**The owner's words (first ask):** *"login screen animation enhancing"*; then *"I want all 3! richer scenes in details and smoother theme switching"*, a light that covers the screen then opens the app, a rolling tumbleweed with the western whistle and a console call to spawn it, and a console call that turns the moon into a big Sharingan. On copyright: *"It's a personal project not commercial so don't worry about copy rights"* (owner preference 27). Every later decision is quoted in `docs/product/feedback.md` (2026-11-14 rows).
**The mock (read it before building):** branch `prototype/login-stage-motion`, never merged. Check it out, start the stack and open `/login?proto` in the dev build; a demo panel drives every piece and has a **Slow motion (×5)** switch. Code: `frontend/src/components/auth/prototype/` (`LoginStagePrototype.tsx` the page and panel, `PrototypeEffects.tsx` the eyelid light, the tumbleweeds and the Sharingan, `Scenery.tsx` the scenery, `SharinganTriggers.tsx` the four triggers). It is throwaway code written with the Web Animations API, no tests; rewrite it, don't copy it. Screenshots: `docs/product/assets/login-stage-motion/` (`desert-day.jpg`, `desert-night.jpg`, `space.jpg`, `sharingan.jpg`).
**Existing stage (read first):** ADR 023 (`docs/decisions/023-visual-identity-rebrand.md`) section 3 and its **section 5 rejected list** (constellation lines, ripple or shockwave pulses, and a lunar moon as Duelist's brand mark must not come back). `components/auth/AuthLayout.tsx`, `DuelistBackdrop.tsx`, `WandererBackdrop.tsx`, `BrandDisc.tsx` (the disc: brand mark and theme toggle), the keyframes in `src/index.css`, the console hook `lib/postboyClock.ts`, `hooks/usePrefersReducedMotion`.

- **(a) The card and the sign-in reactions.**
  - **On load** the card rises about 12px and fades in (about 0.5s). It runs on load and nowhere else: in the mock it also re-ran when a wrong password put the page back in its sign-in state, which the owner saw as the card glitching (dropping, its outline redrawn).
  - **While signing in** the disc pulses slowly by **scale only**. A filter (brightness) on the disc lights up a square around its large soft shadow; the owner spotted it in the mock. The button's existing "Signing in…" text is the progress state; no extra loading bar on the card (the mock's bar read as a glitch on the card's top edge).
  - **Wrong password:** the whole card does the owner's reference shake (quackit "CSS shake error", *"this effect … but for the whole box as a whole"*): sideways only, 0.4s, `cubic-bezier(0.36, 0.07, 0.19, 0.97)` on every step, offsets 10%/90% −1px, 20%/80% +2px, 30%/50%/70% −4px, 40%/60% +4px. Nothing else changes during it: no rotation, no size or opacity change, no red flash (the owner rejected a damped wobble with a flash as *"genuinely glitching"*). Put `will-change: transform` on the card so it isn't re-rasterised when the shake starts. The disc dims (opacity, not a filter) for about 1.5s; the existing error text stays.
- **(b) Success: the disc is an eyelid.** The owner: *"1 eyelid that opens from the bottom to up and then the 'light' that was hidden inside covering the screen then opening the app … like a garage door"*.
  - One lid: the disc's face rolls up from the bottom edge like a garage door (about 0.55s, ease in and out), with a thin lid-edge line, uncovering the light inside: white in Wanderer, a cyan-white glow in Duelist. Not two lids parting (the owner called that the blink and kept it for the Sharingan only).
  - The light then swells from the disc over the whole screen (about 0.5s, ease-in; in Duelist the warp tunnel speeds up as it swells), the route changes underneath, and it fades onto the workspace (about 0.45s). Never blocks: a slow login does not loop it.
  - The owner felt no difference between fading, doors parting and an iris opening for the final reveal, so it is a plain fade.
- **(c) Theme switch: a circle out of the disc.** The owner *"really LOVE[s] the circle from disk"*. Clicking the disc grows the new scene as a circle from the disc's centre to the farthest corner (about 0.7s, `cubic-bezier(.65,0,.35,1)`). Build it with the browser's View Transitions (`document.startViewTransition`, the circle animated on `::view-transition-new(root)` with the default cross-fade switched off): the card, the wordmark and the scene move together, the old frame is a still image for 0.7s, and one backdrop stays mounted as today. That replaces the earlier plan to mount both scenes and cross-fade them. Without View Transitions support it swaps instantly as today. Update ADR 023 section 3.
- **(d) Scenery.** The owner: *"I want more details to the scenery and more objects … Make some stuff up and I'll see what I like"*, and rejected *"just adding more particles"* (the extra comets and stars are dropped). The mock's objects, all kept since the owner named none to drop (they can still trim the list):
  - **Wanderer (desert):** a ranch windmill with turning blades on the far dune; a telegraph line on the mid dune where a glowing "request" runs along the wire every few seconds; a Pony Express rider (the first postboy, orange mail bag) galloping along the far ridge now and then; saguaro cacti that flower in the daytime; a signpost reading "200 OK", "404 mi" and "localhost:8000"; a longhorn skull; a campfire lit only at night (flames, glow, smoke); circling vultures; a dust devil crossing the mid dune now and then; stray tumbleweeds (see e).
  - **Duelist (space):** a ringed planet with drifting bands in a corner; a black hole with a moving accretion disk; a space station drifting across with blinking lights; floating, turning duel cards; a translucent space whale crossing now and then (outline and dots only, no constellation lines); small ships shooting out of the warp tunnel; tumbling asteroids; a scrolling request log in the HUD corner (failed requests in red).
  - Objects sit between the dune layers (the backdrops gain slots per layer). In Duelist they must sit above the warp canvas: its trail fill paints over anything below it.
  - Parallax on mouse move (layers move a few pixels by depth) and sand that blows away from the cursor stay.
  - Keep the frame cost low: one loop per scene, paused when the tab is hidden.
- **(e) Tumbleweeds.**
  - `window.postboyTumbleweed()` (Wanderer) spawns one tumbleweed (a round bramble ball drawn in code) that rolls and bounces across the dunes and off screen; thirty quick calls fill the screen.
  - **Stray tumbleweeds** roll in on their own every 10 to 20 seconds. **They play the whistle too** (owner, round 3: *"I want the sound to play when it enters on its own not just when I use code to call it"*; this reverses the earlier "a login page must not make noise on its own"). Browsers block sound until the visitor's first click on the page, so the first stray may roll by silently.
  - **The sound never overlaps:** each new tumbleweed restarts the one whistle (one shared audio element, `currentTime = 0` then `play()`).
  - **The clip** is the film whistle (*The Good, the Bad and the Ugly*), **cut to its first phrase: 4.57s**, ending in the quiet gap before the second phrase (owner: *"cut only first 4.5s … 1 single loop"*). The cut file is `docs/product/assets/tumbleweed-whistle.mp3` (18 KB); this slice copies it to `frontend/public/sounds/tumbleweed.mp3`. If it fails to load, a short Web Audio wind-and-whistle plays instead.
  - In Duelist the call returns quietly with a one-line `console.info` that it is a desert thing.
- **(f) The Rinne Sharingan (Duelist).**
  - **The look:** exactly the owner's reference image (a Pinterest pin, `https://i.pinimg.com/736x/36/d5/b4/36d5b436b68f670bac6e18afa520635e.jpg`): the Rinne Sharingan on a **red moon** with dark seas, craters and grain; a thick black rim; three thin rings; three comma-shaped tomoe on each ring (head plus a thin tail curling clockwise from the head's outer side), the inner and outer rings at the same angles and the middle ring turned 60°; a round black pupil. The rings and tomoe turn together (about 9s a turn) so the pattern always matches the reference; the moon stays still. The owner rejected the earlier Mangekyō pinwheel (*"I hate the rotating fan"*) and the first Rinne drawing (*"the inner parts look like clouds"*).
  - **On, then off:** the portal leaves its place and grows into a big eye (about 340px, centred above the card), the rings draw in, the tomoe appear, and the whole stage turns Tsukuyomi red (a red colour blend over everything plus a dark vignette). It **stays on until turned off**; turning it off shrinks it back into the portal. Switching to Wanderer turns it off.
  - **Not a conflict with ADR 023 section 5:** the rejected lunar moon was a permanent brand mark; this red moon appears only when the visitor turns it on.
  - **Four ways to turn it on, each also turns it off** (the owner asked for inspired on-screen ways besides the console, and named none to drop):
    1. **Itachi's crow** perched on the bottom-left HUD bracket, its red eye glinting now and then. Click it and it flies into the portal; while the eye is on, the crow's eye stays lit.
    2. **Three faint red stars** in the sky. Each click puts a red tomoe circling the portal; the third wakes the eye.
    3. **Hold the portal** for about 1.3s: a red ring fills around it. Letting go early does nothing, and a short click still switches the theme.
    4. **Type "naruto"** anywhere outside a field (owner: easier to type than "tsukuyomi").
    The console keeps `window.postboyEye()` (toggle) and `window.postboyEye.clear()` (off). In Wanderer the call returns quietly.
  - **Signing in with the eye on:** the eye reacts **the moment Sign in is pressed**, while the request runs (the owner disliked a delay before it). It either **pulses** once or **blinks** (eyelids close over it and open again); the mock offers both and the default is the pulse until the owner picks. On success, as soon as that reaction has finished, the screen dives into the eye as the tomoe spin faster and we fall through the pupil into black, which fades onto the workspace. On a wrong password the eye stays on and the card shakes as in (a).
**Brief.** Shared rules for every slice:
- Every animation sits behind `usePrefersReducedMotion()`. With reduced motion there is no shake, zoom, parallax or roaming scenery, the success light becomes a plain fade, and the console tricks still work without moving the scene.
- Install the console functions the way `lib/postboyClock.ts` does (a `declare global` on `Window`, in every build, no visible control).
- Clean up every animation loop, timer, listener and audio element on unmount.
- No new animation library: CSS keyframes and Tailwind `animate-[…]` utilities first, the canvases, and the browser's Web Animations API where keyframes can't express it (a direction chosen per run, a path computed from the dune curve). The scenery and the Sharingan are inline SVG drawn in code, so no image is downloaded.
- The login form's behaviour and copy stay as they are, so `LoginPage.test.tsx` needs only chrome-related changes.

Tests:
- each console function exists on `window`, spawns or toggles state, and cleans up (fake timers);
- reduced motion turns the motion off;
- a wrong password runs the shake and keeps the error text;
- success runs the eyelid light and still navigates;
- each Sharingan trigger toggles it, and holding the portal doesn't also switch the theme;
- "naruto" typed in a field does nothing.

Live check: both themes, day and night, with and without reduced motion. Docs: ADR 023 (section 3 for the stage and theme switch, section 7 for the console hooks and triggers), the login part of the handbook.

## ⚑ DECIDED 2026-10-26: auth logins and the owner's open calls (ready for `/batch-run`)

The user answered these through `/product-owner` on 2026-10-26 and handed the queue to an overnight `/batch-run`: *"make sure you have everything listed in correct priority order in the backlog as I'll let the overnight run go through it one by one"*. Run order is `docs/product/priorities.md`. Everything below is **promoted**, including the two data rewrites the user approved (CLAUDE.md §1a item 2): dropping the old login storage (AUTH-PROFILES) and masking old rows (HIST-MASK B).

- **AUTH-PROFILES → ADR 039** (`docs/decisions/039-auth-areas-and-logins.md`, accepted). Areas (sets of folders and endpoints) each with one or more logins; one active login per area per person; a top-bar switcher beside the environment picker that logs in at once and stays put on failure; one setup per login with per-environment values from variables; tokens always in the person's own override; **Run as** per Workflow step; History shows the login. The migration copies today's Default Auth and Login Token Automation into a *Default* login, then **drops the old storage** (user: delete, not keep), behind a dry-run command. Ships as AUTH-AREAS-1 … 5 (ADR 039 *Consequences*). Supersedes `UX-token-refresh-readonly` (the switcher gives every member **Log in again**). **AUTH-AREAS-1 SHIPPED 2026-10-27:** the four tables, their endpoints (`projects/{project}/auth-areas`, `auth-areas/{area}`, `auth-areas/{area}/auth-logins`, `auth-logins/{login}`, `auth-logins/{login}/activate`), and migration `2026_10_26_000002` that copies Default Auth and Login Token Automation into each project's *Default* login and drops the old storage, behind `postboy:migrate-auth-logins --dry-run`; applied to the dev database (1,395 projects, 6 with login automation, none needing variables or with disagreeing environments). `ProjectResource`'s default-auth fields and the `environments/{environment}/auth-config` endpoints now read and write the Default login (those endpoints were removed 2026-11-22, AUTH-CONFIG-LEGACY-REMOVE). Pushing `main` runs the migration on production with no approval, so run the dry run first from a separate checkout on the server (steps in `DEPLOYMENT.md`, *Before deploying the auth-areas migration*). **AUTH-AREAS-2 SHIPPED 2026-10-27:** Project Settings → Auth lists the areas, what each covers (picked from the folder tree; a fully picked folder is saved as the folder) and each area's logins with their auth and Login Token Automation; until AUTH-AREAS-3 only the *Default* login is sent, and the screen says so. **AUTH-AREAS-3 SHIPPED 2026-10-27:** `inherit` (Send, the request panel, History's Load into Run, Workflow runs and a step's Send) resolves through the endpoint's area to the person's active login (the area's first until the AUTH-AREAS-4 switcher; a custom-URL step and a scratchpad use *Everything else*); every login's Login Token Automation logs in on Send while its token is empty or missing and once after a 401, a Workflow run logs in each login its steps send, and Refresh Token / Get new token work on every login; a login's token always goes to the person's own override (an editor's refresh no longer writes the shared variable); an empty Bearer token sends the login's own `{{token_variable_key}}` and an OAuth 2.0 login without a Token Variable its own variable (the Default login keeps `oauth2_access_token`). The frontend no longer reads `environments/{environment}/auth-config`. **AUTH-AREAS-4 SHIPPED 2026-10-28:** the top-bar login switcher (statuses per environment, switch logs in first and stays put on failure, **Log in again** for every member, superseding UX-token-refresh-readonly), the palette's **Switch login**, and `Alt+Shift+L`. **AUTH-AREAS-5 SHIPPED 2026-10-28:** History rows record and show the login each request was sent with (`request_history_entries.auth_login_name`, a name snapshot; old rows show none), and a Workflow step set to Inherit has a **Run as** picker (`scenario_steps.auth_login_id`, `nullOnDelete`) that sends that login instead of the active one; the pre-flight logs in every login the run needs, and the Run plan, the run view and a saved run's History tag each step with its login.
- [x] **UX-history-no-sender → A, SHIPPED 2026-10-29:** new History rows record who sent them (`request_history_entries.sent_by`, `nullOnDelete`; Resource fields `sent_by`, `sent_by_name`), shown beside the login name once a teammate has sent to the endpoint, with a **Mine / Everyone** filter (default Everyone, client-side over the loaded 50). Old rows show no sender.
- [x] **HIST-MASK B → yes, SHIPPED 2026-10-26:** migration `2026_10_26_000001` (rules in `SharedCopyRedactor`, fixture `backend/tests/Fixtures/shared-copy-redaction.json` run by both suites), applied to the dev database. Request headers (`Authorization`, `Cookie`, credential-named, the auth's API key header) and the auth's API-key query param are masked too, since History kept `Authorization` until 2026-08-18 and Examples until 2026-09-25; generated "From contract" examples skipped; a secret under an ordinary name stays. A one-off migration masks tokens and passwords in History rows, Examples and Workflow run records saved before the masking shipped (2026-10-22 for responses, 2026-10-24 for request bodies), with the same rules new rows use. The rules live in the frontend today (`lib/scenarioRunRedaction.ts`, `CREDENTIAL_BODY_FIELDS`, `looksSecretLike`); the backfill needs them server-side, so port them with a shared fixture both test suites read, so the two can't drift. The plain-text values are gone for good, which is the point. Run it on the dev database in the same slice.
- [x] **UX-send-redacted-placeholder → promoted, SHIPPED 2026-10-26** (Send pauses with a note naming each field, **Send anyway**), ranked right after HIST-MASK B: the backfill puts more `[redacted]` values into old rows people load.
- [x] **UX-row-actions-hover-only → A, SHIPPED 2026-11-01:** the "…" menu always visible on the selected row and on the row with keyboard focus (right-click everywhere), plus **Rename** for endpoints and double-click to rename. Other rows stay clean.
- [x] **UX-project-variable-copies → A, with the user's additions, SHIPPED 2026-11-02** (parts a–d: an empty environment value falls back to the project value, the Project variables list, every environment lists the project defaults it doesn't set, Compare's Project default column with default/custom cells). The user's words: *"make sure all project variables are listed when I expand an environment variables so I can override them for this environment and I can clearly see which variables inside this environment have custom values and which still have the default value. And also the compare table shows this clearly as well which environments have the default/no override for this variables and which do and what values"*. Shape:
  - The Project tab's **Add Variable** creates one real project variable (`project_variables`, already resolved below environments) and lists it there. No more silent copies.
  - Each environment's list shows its own variables **and every project variable it doesn't set**. A project variable it doesn't set shows its project value, muted, tagged **Project default**, with **Set for <environment>** (edit rights; creates the environment value) and the existing **Use my own value** for anyone. A variable the environment sets over a project value is tagged **Custom here**, shows the default it replaces, and offers **Reset to project default** (deletes the environment row; as shipped it clears the value instead and never deletes the variable).
  - The Compare table has a **Project default** column, and each environment's cell shows either its own value marked custom or the default, muted and labelled as the default.
  - "Override" here means the environment's shared value. Personal overrides keep their own marker (**Overridden by you**), so the two never look alike.
  - Existing copies aren't migrated: they stay as the environment values they already are.
- [x] **UX-sync-folder-fragmentation → A, SHIPPED 2026-11-15** (`638d7c4a`): sync doesn't make a folder for a tag with only one endpoint; the endpoint goes into the nearest parent folder that holds two (or the project root). A tag gets its folder back once it has two. A folder a login area targets is kept. On the next push, a sync-made folder left empty this way is removed as sync already does (ADR 037), and folder placement stays source-layer (ADR 038).
- [x] **VAR-SECRET-FLAG → promoted, SHIPPED 2026-11-02** (the user's go-ahead for the variable storage change): a **Secret** lock on every variable row; unswitched variables keep the name guess.
- [x] **UX-restricted-notice-what-you-can-do → promoted, SHIPPED 2026-11-11** — marker + tooltip instead of an extra line, per owner preference 23.
- **Every open S row of the UX Audit Queue → promoted** (*"Small audit fixes"*). M rows not otherwise decided stay in the queue (UX-contract-save-wrapped-list).

---

## ⚑ Waiting on You — DECIDED 2026-10-15 (ready to implement)

- [x] `UX-env-prod-send-unguarded` → **B-variant:** confirm before any non-GET/HEAD/OPTIONS Send + any Workflow Run on prod-like env, once per login session (clears on logout/re-login). **Shipped 2026-10-15.**
- [x] `UX-request-response-split` → **A:** default split to 40/60 ratio. **Shipped 2026-10-15.**
- [x] `UX-shortcut-search-scope` → **B:** keep chords, fatten palette (recents, Switch environment, Run Workflow, Send). **Shipped 2026-10-15.**
- [x] `UX-sidebar-project-delete-blast-radius` → shared `AlertDialog` with cascade counts. **Shipped 2026-10-15.**
- [x] `UX-perf-no-route-splitting` → **DO measured bundle pass** (web is majority): vendor chunks + lazy heavy dialogs, measure before/after, keep if meaningful. **Shipped 2026-10-16** — first-load JS 1,443 kB → 1,216 kB (402 → 348 kB gzip, −13.5%); an app-only deploy re-downloads ≈157 kB gzip instead of 402 (see the finding's Outcome row).
- [x] Postman Two-Way Sync + Script Engine → **WON'T DO** (see § Won't do — conflicts with PRODUCT.md pillars).

**Ready for the next batch run (no decision needed)**
- [x] `UX-a11y-tab-close-focus-lost` (S) **Shipped 2026-10-15.**
- [x] `UX-a11y-overflow-row-close-nested` (M) **Shipped 2026-10-15.**
- [x] `UX-sidebar-resources-unfiltered` (M) **Shipped 2026-10-15.**

**Housekeeping**
- [x] Delete test data left in the dev DB:
  - project "J1b Orders";
  - user dana.reyes@example.com with project "Coupon Service" and Sanctum token "qa".
- [x] Retake the screenshots listed in `docs/stale-screenshots.md`.

---

## Proposed 2026-10-22 (not promoted)

Ranked in `docs/product/priorities.md`.

### UX-sample-id-from-variable An `*_id` sample offers a variable instead of a bare `1`
**Status:** **SHIPPED 2026-11-19** (`db15eb1f`): a request body `*_id` field with no example or default opens on `{{snake_case_name}}` (a bare `id` and responses keep `1`; integer fields send the variable as a string); the push creates no variable for it, so the chip reads undefined until the user sets it. Was: ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: Proposed 2026-10-29. **Found:** 2026-10-29 by the UX-sync-sample-values product review. **Level:** P2. **Size:** S–M.
**Problem:** a synced endpoint's `customer_id` sample is `1`, so a first Send of an update or delete can land on someone else's record.
**Recommended shape:** an `*_id` sample offers a `{{variable}}` (or a value taken from an earlier response in the same Workflow) instead of a bare `1`, marked as a sample like the other generated values. Needs the owner's call on which variable name to suggest.

### UX-sync-query-param-samples Required query params get a sample too
**SHIPPED 2026-11-24** (`a4ccae56`): every query param with no example or default (not an enum or list), optional ones too, shows a muted `sample: <value>` placeholder that is never sent; the **From contract** example's query uses it. Sending the sample is proposed separately as `UX-sync-query-param-sample-send`.
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: Proposed 2026-10-29. **Found:** 2026-10-29 by the UX-sync-sample-values product review (listed as not done in that row). **Level:** P2. **Size:** S.
**Problem:** only body fields get generated samples; a required query param (`per_page`, a date range) still opens empty, and the "From contract" example's query shows it empty.
**Recommended shape:** run the same `SampleValue` over query-param docs, store the sample with the source-layer `query_param_docs`, and show it muted in the Params table like body samples (team layer still seeded only from an example or default, ADR 038 §3).

### UX-workflow-run-as-for-one-run Run this Workflow as… for a single run
**Status:** **SHIPPED 2026-11-16** (`bdc96751`): a **Run as** menu beside Run, shown once the project has more than one login; it applies to every Inherit step without its own pick, resets when you leave the Run view, and leaves the saved Workflow unchanged. **⚑ Promoted 2026-11-25 as `UX-workflow-run-as-one-run-per-area` (proposed 2026-11-16):** apply the pick only to steps in the picked login's area (P3, size S). **Design approved by the owner 2026-11-14:** a visible **Run as** menu beside Run (not hidden in a split-button arrow). ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: Proposed 2026-10-28. **Found:** 2026-10-28 by the AUTH-AREAS-5 product review. **Level:** P2. **Size:** S–M.
**Problem:** to try a Workflow as another role today, an editor has to change each step's **Run as** and save, which changes the Workflow for everyone.
**Recommended shape:** a one-off login choice in the Run tab, applied to every Inherit step without its own pick, for that run only; the saved Workflow stays unchanged and the run's steps still record the login each sent.

### UX-login-delete-step-count Say how many Workflow steps run as a login before deleting it
**Status:** **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: Proposed 2026-10-28. **Found:** 2026-10-28 by the AUTH-AREAS-5 product review. **Level:** P3. **Size:** S.
**Problem:** the login delete dialog says steps set to **Run as** it go back to the active login, but not how many there are.
**Recommended shape:** count the steps whose `auth_login_id` is the login (a backend count on the login's delete confirmation) and name the number in the dialog.

### UX-history-mine-server-side Mine in History asks the server for your own last 50
**Status:** **Parked: the owner said no on 2026-11-14** (design session; build only if a user reports losing their own rows). ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: Proposed 2026-10-29. **Found:** 2026-10-29 by the UX-history-no-sender review. **Level:** P3. **Size:** S.
**Problem:** the History cap is 50 per endpoint across everyone, and Mine filters only those rows, so on a busy shared endpoint teammates' traffic can push your own requests out of the 50.
**Recommended shape:** only if users report it: a `sent_by=me` filter on the history list and a per-sender cap (or a separate cap of your own last 50 per endpoint).

### UX-restricted-notice-what-you-can-do The view-only notice only says what you can't do
**Status:** SHIPPED 2026-11-11 — marker + tooltip instead of an extra line, per owner preference 23. **Found:** 2026-10-24 by the product review of VAR-OVERRIDE-ADD. **Level:** P2. **Size:** S.
**Problem:** the shared view-only notice (`RestrictedAccessNotice`) in every module that has one (variables, default headers, default auth, contracts) only says *"You have view-only access … Ask the project owner for edit access."* A member without edit rights reads it as "nothing for me here", although they can still run Workflows, send requests, extract values and use their own variable values (owner preference 9). VAR-OVERRIDE-ADD added a second line on the Variables panel only.
**Recommended shape:** each notice gets one line saying what the member can still do on that surface (the component's optional `children` line), for example on Workflows "You can still run them and extract values; your values go to your own overrides".

### VAR-SECRET-FLAG A real "secret" switch on variables instead of the name-based guess
**Status:** SHIPPED 2026-11-02 (`is_secret` nullable boolean on the four variable tables; a **Secret** lock on every row; one test `buildSecretKeyTest` read by the panel, suggestions, chips, Compare, History and Examples bodies, Workflow runs and the Postman export; null keeps the name guess). Decided while building: the switch belongs to the key for shared environment variables (set on every shared environment, never switched off in a private `local` one), Secret wins over not-secret for the same key in another scope, and a copy never switched keeps its name-based mask while another copy is off (so a shared "not secret" cannot unmask your own override), a new row has no switch until the lock is pressed. Was promoted 2026-10-26, with the owner's go-ahead for the storage change (§ ⚑ DECIDED 2026-10-26). **Found:** 2026-10-24 by the product review of HIST-MASK-REQ. **Level:** P2. **Size:** M.
**Problem:** which variables are masked (Variables panel, Workflow run History, now the request body in History and Examples) is guessed from the name (`looksSecretLike`: token, secret, password, auth, key, credential). It flags `authorId` and `keyword` as secrets and misses a secret with an ordinary name (`{{pin}}`, `{{otp}}`).
**Recommended shape:** a **Secret** switch on each variable row (environment, project, global and personal override), defaulting from the current name rule so nothing changes on day one; every masking path reads the switch instead of the name.

### UX-area-picker-owner-labels The area folder picker labels endpoints another area already covers
**Status:** SHIPPED 2026-10-29 (`ownerLabels`, `PostmanImportTree` `rowLabels`; a label only where ownership changes, so a folder's endpoints don't repeat it). **Found:** 2026-10-27 by the product review of AUTH-AREAS-2. **Level:** P3. **Size:** S.
**Problem:** Project Settings → Auth → **Choose folders and endpoints…** opens with only the endpoints the area covers ticked. An unticked endpoint may be in *Everything else* or in another area, and the tree doesn't say which, so ticking it can move it out of another area without the editor noticing.
**Recommended shape:** a small muted label with the owning area's name beside each folder or endpoint another area covers. The tree is the shared Postman-import picker (`PostmanImportTree`), which has no per-row label today, so this needs an optional label prop there.

### UX-auth-tab-switch-inline Switch login from the endpoint's Auth tab
**Status:** SHIPPED 2026-10-29 (`InheritedLoginMenu`, `AreaLoginGroup` shared with the switcher). **Found:** 2026-10-28 by the product review of AUTH-AREAS-4. **Level:** P3. **Size:** S.
**Problem:** an endpoint's Auth tab says *Inherits Tenant API · Seller*, but switching role means going up to the top-bar switcher; the line where you read which login a request sends can't change it.
**Recommended shape:** make the area · login name a small menu with that area's logins (the switcher's statuses and **Log in again**), reusing `useLoginSwitch`, so a role is switched where the request is being looked at.

### UX-request-header-masking-gap New History rows mask fewer request headers than the backfill did
**Status:** SHIPPED 2026-10-29 as recommended (`redactSharedRequestHeaders` in `headerDedupe.ts` and the same rule in `SharedCopyRedactor::redactSharedRequest`; applies to History, Save as Example and the OAuth 2.0 token request's History row; two cases added to the shared fixture). Not covered: headers of an example imported from a Postman file are stored as the file has them. **Found:** 2026-10-26 by the code review of HIST-MASK B. **Level:** P2. **Size:** S.
**Problem:** the HIST-MASK B backfill masked old rows' `Cookie` and credential-named request headers (`X-Auth-Token`, `X-Session-Key`), but new History rows and Examples mask only `Authorization` and the header the endpoint's auth adds (`redactSharedRequest`). A session cookie or a hand-typed token header sent today is stored in clear and readable by every member.
**Recommended shape:** mask a shared request copy's headers with the response header rule (`redactSharedResponseHeaders` plus `Cookie`), the same rule the backfill used, and add the case to the shared fixture so both sides stay equal.

### UX-import-example-masking Examples imported from a Postman file are stored unmasked
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed (the **Enrich synced endpoints** import, 2026-10-29, already masks its examples with these rules; the plain import into a new or unsynced project does not yet). **Found:** 2026-10-29 by the review of UX-request-header-masking-gap. **Level:** P2. **Size:** S.
**Problem:** an example imported from a Postman collection keeps its request headers, request body and response exactly as in the file (`importPostman.ts`, `request_headers: ex.requestHeaders`), so a literal `Authorization`, `Cookie` or password in the file becomes readable by every project member, and Export writes it into the collection again.
**Recommended shape:** mask imported examples with the same rules Save as Example uses (request headers by `redactSharedRequestHeaders`, bodies by `redactSharedRequestBody`, response headers and body by the response rules), and list the masked count in the import's **What changes** box.

### UX-masked-header-echo-in-body A masked request header's value echoed in the response stays readable
**Status:** **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-10-29 by the review of UX-request-header-masking-gap. **Level:** P3. **Size:** S.
**Problem:** `sentCredentialValues` (`scenarioRunRedaction.ts`) collects values only from `Authorization` and the auth's own header, so the value of a newly masked header (a `Cookie`, `X-Session-Key`, a hand-typed `X-Auth-Token`) that the response echoes in its body is not searched for and stays in clear in History and Examples.
**Recommended shape:** collect the values of every header `redactSharedRequestHeaders` masks as sent credentials, so the response body masking covers them (6 characters or more, like the other sent credentials).

### UX-workflow-redacted-placeholder Workflow runs send `[redacted]` without warning
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-10-26 by the product review of UX-send-redacted-placeholder. **Level:** P3. **Size:** S.
**Problem:** a Workflow step filled from an Example or a History row can still hold the `[redacted]` placeholder (a field the endpoint's saved body doesn't have), and **Run** sends that text silently; the single-request Send now stops and names the field, the Workflow runner doesn't.
**Recommended shape:** flag the step before Run, the way the Send note does: name each field that still holds `[redacted]` on the step card and let the run pause with **Run anyway**.

### UX-send-redacted-placeholder Send goes out with a `[redacted]` placeholder in the body

- [x] **SHIPPED 2026-10-26:** a Send whose built request still holds `[redacted]` (a body field by JSON path or form key, a header, a query param) stops before dispatching; an amber note names each field (a click opens its tab) and offers **Send anyway**, and clears once the field has a real value. The single-request Run view only; a Workflow run is not checked (proposed as UX-workflow-redacted-placeholder).

**Status:** shipped 2026-10-26 (was promoted 2026-10-26) (§ ⚑ DECIDED 2026-10-26). **Found:** 2026-10-24 by the product review of HIST-MASK-REQ. **Level:** P3. **Size:** S.
**Problem:** Load into Run and an Example's Open put a masked body field's value back from the tab or the endpoint, but a field neither has keeps `[redacted]`, and Send sends that text.
**Recommended shape:** flag a field that still holds `[redacted]` before Send, the way an unresolved `{{variable}}` is flagged (a banner naming the field), so the user fills it in.

### HIST-MASK-REQ History and Examples save the sent request body in clear

- [x] **SHIPPED 2026-10-24 as recommended:** new History rows and Examples mask the request body's credential fields (`CREDENTIAL_BODY_FIELDS`, JSON or form pairs, any length) and the values of credential-named variables (`{{password}}`, `{{apiKey}}`); Load into Run keeps the tab's own row for a `[redacted]` field, and an Example's Open (and a Workflow step seeded from one) takes it from the endpoint's saved body. Old rows not rewritten (HIST-MASK B).

**Status:** shipped 2026-10-24 (was proposed). **Found:** 2026-10-22 by the product review of HIST-MASK. **Level:** P1. **Size:** S–M.
**Problem:** shared History and Examples store the sent request body with its variables filled in, so a login's password is readable by every project member, and the Postman export writes it out. HIST-MASK masked the request's `Authorization` and API-key credentials and the whole response, not the request body.
**Recommended shape:** mask credential fields (`password`, `client_secret`, `token`…, the `CREDENTIAL_BODY_FIELDS` rule) and secret variables' values in the stored request body. **Load into Run** (History) and **Open** (Examples) put the `{{password}}` reference back where a `[redacted]` replaced a variable's value, so replay still works.

### AUTH-PROFILES Auth profiles: several named logins per project, switch role in one action
**Status:** **promoted 2026-10-26**: designed in ADR 039 (accepted), see § ⚑ DECIDED 2026-10-26. The shape below is the 2026-10-22 proposal; where they differ, ADR 039 wins (areas with logins, top-bar switcher, Run as in this build). Proposed by the user on 2026-10-22.
**The user's words:** *"currently it's static where it's either on/off for the selected endpoints"* … *"now to use landlord endpoints I have to manually store the access token from landlord login endpoint in variable and manually set each landlord endpoint to use it"* … *"seller/buyer/admin can all use the same login endpoint but the system they see/interact with is totally different, so now to switch between them I have to constantly change the project auth"* … *"changing the profile automatically calls the logic with this creds and gains the new auth profile token (and flag an error if that fails) so now I can immediately and freely switch between different application experiences on the fly!"*
**Problem:** one Project Default Auth plus one Login Token Automation per environment serve exactly one login. (1) A multi-tenant API has two login worlds at once: tenant routes and landlord routes. (2) One login endpoint serving several roles needs a different account per role, one at a time.
**Recommended shape (product owner, 2026-10-22):**
- An **auth profile** has a name, a login (Login Token Automation's fields: login endpoint, username and password or `{{variables}}`, token path), its own token variable, and **what it applies to: folders, plus single endpoints**. Folders, so new endpoints a sync push adds to a folder are covered without anyone setting them.
- Keep two ideas apart. Profiles that apply to **different** endpoints (Tenant, Landlord) are all active at once, each on its own endpoints; that fixes case 1 with no switching. Profiles that apply to the **same** endpoints form a **group** (Tenant user: Seller, Buyer, Admin) with one active at a time; that's case 2.
- **The active profile is per person**, like the selected environment (F18): switching to Buyer never changes a teammate's. Its token goes to the switcher's own override for the active environment, like a personal login today.
- **Switching logs in right away** with that profile's credentials. If the login fails, stay on the previous profile and say why (the login response's status and message). Each profile keeps its own token, so switching back to Seller is instant while its token is still valid.
- **Per-environment credentials** come from variables: a profile's username `{{sellerEmail}}` resolves per environment and from personal overrides, so no new per-environment storage.
- **Migration:** today's Project Default Auth and Login Token Automation become one profile named "Default" that applies to every endpoint inheriting project auth. Nothing changes for a project that adds no profiles.
- History rows and Workflow runs record which profile sent the request.
**Follow-up (high value for QA):** a Workflow step can name its profile ("as Buyer"), so one run can play several actors (seller lists, buyer buys, admin approves) and race across them.
**Open, for the design pass:** the switcher's place (top bar beside the environment selector, a shortcut, palette commands like "Switch to Buyer"; the user suggested the Variables panel or somewhere new); how an endpoint inside a profile's folder opts out (its own auth or No Auth wins, as today).
**Size:** L (new tables, migration of existing auth config, Auth tab redesign, switcher, dispatch changes). Workflow per-step profile: M.

### ⚑ UX-AUDIT-TASKS Cold task test: can people do their jobs without knowing the product?

- [x] **Done 2026-10-22:** the permanent `/ux-audit tasks` mode (`.claude/skills/ux-audit/SKILL.md` §9, `tasks/`, the `blind-tester` subagent) and the whole-product bank (32 jobs, 25 core), approved by the owner; first run `core`: 23/47 job runs unaided ([report](audits/2026-10-22-ux-audit-tasks-core/README.md)).
- [ ] **Still open, ⚑ next up (owner 2026-11-25, *⚑ DECIDED 2026-11-25* at the top):** the teammate session. The 4-task script and note sheet are written ([kit](audits/2026-12-07-teammate-session/kit.md), `b3b6316c`, 2026-12-07); running it with a PMS teammate is the owner's (results to `docs/product/feedback.md`). Also open: fixtures and checks for the five non-core jobs marked *Not ready* in the bank.

**Status:** decided by the user on 2026-10-22 (workflow tooling, not a product feature). Next session builds it.
**The user's words:** *"I don't think our product is accessible/intuitive enough"*, after not finding how to add a personal override (VAR-OVERRIDE-ADD).
**Why:** about 20 UX audits since August each had a beginner lens, but the auditor read the handbook and source first, so hidden-only paths (hover a chip, type `{{` in a name) looked fine to it. Audits judged screens, not jobs.
**Decisions (user, 2026-10-22):**
- **Whole product** in the first round (~30 tasks across every module), not just core jobs.
- **A permanent `/ux-audit tasks` mode**, so later features are re-tested the same way. The task bank is committed, and each run reports tasks done unaided against the previous run.
- **A real teammate session later:** a 4-task script and a note sheet for the owner to run with a PMS teammate; results go to `feedback.md` as observed evidence.
**Shape:**
1. **Task bank:** jobs in user terms with no UI words, drawn from `users.md` and `features.md`, each with a success check verifiable in the DB or API. The owner reviews the list before the first run.
2. **Blind testers:** fresh subagents with browser tools only (no repo, handbook or prior audits) as a Postman switcher, a first-time developer and a QA member without edit rights. They think aloud, give up after a fixed action budget, and record where they looked first. One keyboard-only pass of the same tasks.
3. **Hidden-only inventory:** every `features.md` capability with its visible entry points; any reachable only by hover, right-click, double-click, shortcut or typed syntax is a finding (owner preference 17).
4. **Diagnosis:** the existing `/ux-audit` lenses map each failed task to its cause in source, size it and cluster patterns. S rows go to the UX Audit Queue, taste calls to the owner as demos (preference 15).
**Size:** M (skill mode, task bank, runner prompts). Changes `.claude/skills/ux-audit/`, so the reviewer checks it (feature-development §6).

### VAR-OVERRIDE-ADD Personal overrides have no visible way to add one

- [x] **Done 2026-10-24 as recommended:** **Override a shared variable** under Your overrides (searchable list with shared values, credential-like ones masked; applies in the selected environment, else all; a key you already override there is focused, not duplicated) and a per-row icon button on the Project tab's environment rows, **Use my own value** (person-with-plus) or **Overridden by you** (person-with-pencil, a link to it). The panel shows no flat project-variable rows, so a project variable is reached through the button only; a private `local` environment's rows offer neither.

**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed by the user on 2026-10-22. Design settled from precedent (owner preference 15). **Promoted by the user on 2026-10-22** ("sure do 1-2", handed to `/batch-run`).
**The user's words:** *"I've tried using the variable override feature (variables global tab override a variable on dev env with my own creds) but I as a user kept thinking on how to use it and couldn't figure it out (I know it's accessible by hovering over the variable and entering a different value then it's added) but as a user opening variables tab I couldn't figure it out as there's no add buttons or anything"*
**Problem:** the Global tab's **Your overrides in <project>** section has no add control. Its empty state (`GlobalVariablesPanel.tsx` ~352-356) names the only two ways in, both hidden gestures: type `{{` at the start of a *new global variable's name*, or hover a `{{variable}}` chip in a request and type a value there. The Environment and Project tabs mark a row **Overridden by you** (`OverriddenByYouMarker`, ~668) but offer no way to create one. Overrides are how a member uses their own credentials without touching the team's (VAR-01, ADR 036), and the only way a member without edit rights can use their own values at all (owner preferences 8 and 9); the person who built the feature couldn't find it. The `{{`-picker path also always creates an **all-environments** override, while the job here was "my creds on dev".
**Recommended shape (product owner, 2026-10-22):**
- **Override a shared variable** button in the overrides section, always shown when a project is selected (no hover). It opens a searchable picker of the project's shared variables (environment and project keys, each with its current shared value, credential-like ones masked) and adds the override row with its value field focused. **Applies in** defaults to the environment you have selected (falls back to All environments), so "my password on dev" is one pick and one value.
- **Use my own value** on each row of the Environment and Project tabs, visible in the row like the other row actions. It creates the override for that tab's scope (that environment, or all environments for a project variable) and jumps to it. For a member who can't edit the shared row, it is the row's only action. A row that already has one shows **Overridden by you** as a link to it.
- The empty state and the section's info text say what an override is in one line and point at the button; the `{{` and hover paths stay as shortcuts.
**Alternative:** Postman's two-column table (shared *Initial value* beside your *Current value*) in the Environment and Project tabs. Closest to Postman habit, but it crowds the narrow panel and doubles every row; the row action gives the same reach for less.
**Unblocks:** AUTH-PROFILES expects per-person credentials like `{{sellerEmail}}` to come from personal overrides.
**Size:** S–M (frontend only; the override API already exists). Tests: add from the button with the selected environment as default; **Use my own value** for a member without edit rights. Docs: handbook Variables, README.

### HIST-MASK Endpoint History saves response secrets in clear

- [x] **B done 2026-10-26** (HIST-MASK B, § ⚑ DECIDED 2026-10-26): rows saved before the masking were masked in place by a one-off migration.
- [x] **Done 2026-10-22 as option A:** History masks response headers (`redactSharedResponseHeaders`, the OAuth 2.0 token entry's too) and History and Save as Example mask the response body with `redactSharedResponseBody` (`lib/scenarioRunRedaction.ts`, the WSEC rule: credential-named fields and echoed sent credentials). New rows only; B (backfill) still waits.

**Found:** 2026-10-22 during EXTXT (8643ff5), pre-existing. **Promoted by the user on 2026-10-22: option A** ("sure do 1-2", handed to `/batch-run`); B (the backfill) still waits.
**Problem:** History (shared with every member of the project, ADR 022) masks the request's `Authorization` and API-key credentials, but saves the **response** as received (`useExecuteRequest.ts`, `response_headers` and `response_body`). A login endpoint's history therefore holds the access token in its body, and any response's `Set-Cookie` or refreshed `Authorization` header is readable by every member. **Save as Example has the body half of the same gap:** it masks response headers (`SaveAsExampleModal.tsx`, `redactSharedResponseHeaders`) but saves the response body as received, so an example of a login keeps its token, and the Postman export writes it out. Workflow run history masks bodies (`scenarioRunRedaction.ts`) and stores no response headers.
**Options:** **A (recommended, S):** in History, mask response headers with `redactSharedResponseHeaders` (8643ff5); in History and Save as Example, mask token values in the response body the same way Workflow run history does (WSEC); new rows only. **B:** A plus a one-off migration masking History rows and examples already stored (destructive data change, needs the user's OK, like the WSEC backfill).
**Size:** S (A) · S+ (B).

---

## ⚑ DECIDED 2026-10-20: two more for the queue

### ⚑ F24-RUN Synced endpoints: try anything in the Run view, save only what the team owns

- [x] **Done 2026-10-20** as designed below: `buildCurrentFormState`'s `sourceManaged` keeps sync's method, path and query keys out of Save and the dirty diff (values and on/off match by key), `NotSavedHint` under the URL bar and above Params, `closeTab` reseeds a clean tab, and `BulkRemoveEndpointString` skips and counts managed endpoints. A key added in the Run view isn't saved either (Save writes no query keys); recorded in ADR 038 *Confirmation*.

**Status:** DECIDED by the user on 2026-10-20: option **(b)**, *"users can try and change things but they don't get saved."* Answers the open question in ADR 038 *Confirmation* (F24b note). Runs after F24c.
**Problem:** on a source-managed endpoint (project with an integration, ADR 038), the Run view's method selector, URL bar (path) and the Params tab's key cells still save the method, path and query keys, and the next push puts them back, so the edit is silently lost. Project Settings' bulk **Remove a string from endpoints** (`BulkRemoveEndpointString`) rewrites the same fields.
**Design (recommended):** those controls stay editable and every Send uses what is on screen, but Save never writes method, path or query keys for a source-managed endpoint. Save keeps writing the team layer (values, auth, headers, body). The controls carry a short "Not saved: managed by sync" hint that is visible and screen-reader readable (not title-only, A11Y-07). After a save, a tab whose only changes are to those fields doesn't show as dirty and doesn't prompt; reopening the endpoint shows the source's values. The bulk tool skips source-managed endpoints and says how many it skipped, since a bulk tool has no "try" mode. Update ADR 038's open note to record the decision. Hand-made endpoints and projects without an integration are unchanged.
**Size:** S–M, frontend only. Tests: method, path and keys edited on a synced endpoint send as edited but aren't in the save payload; the team-layer change in the same save is kept; the bulk tool's skip count; a hand-made endpoint still saves everything. Docs: handbook endpoints and project-management, README.

### ⚑ ENUM-INPUT Enum parameters: pick from the allowed values

- [x] **Done 2026-10-21 for body fields** as designed below: `EnumValueInput` in the Form (nested rows and F24c samples included) with **Variable or custom value…** and the amber note (`lib/enumValue.ts`). **Strictness settled by the batch-run coordinator on 2026-10-21: warn, never block.** Labels shipped with UX-sync-enum-labels (2026-10-21); query params got it with UX-run-query-params-no-metadata (2026-10-21); path params stay text.

**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed by the user on 2026-10-20: *"why not have those parameters literally be a new ENUM type here? where user can pick only from the available values?"* Agent's notes and recommendation below; confirm the strictness when it is promoted.
**What exists:** the contract already has an `enum` field type (`FieldType::Enum`, `fields.enum_values`; FieldTable, FieldRow and NewFieldRow edit it), and synced request fields keep their enum values. The gap is the request inputs: the Form body rows, the Params tab and path params take free text, so the allowed values show up only in Contract.
**Design (recommended):** a field typed `enum` renders as a select of its allowed values in the Form, nested rows included. Once UX-sync-enum-labels ships, each option shows *label (value)*. The select has one extra entry, **Variable or custom value…**, which turns the cell into the normal text input (with `{{` autocomplete) and shows an amber "not one of the allowed values" note when the text isn't a variable or an allowed value. The app warns and never blocks, because a pick-only select would break chaining (`{{status}}` from an earlier step) and the deliberate wrong-value sends QA uses to check a 422. Hand-made endpoints get the same select for any field typed `enum` in their DTO. Query and path params get it once UX-run-query-params-no-metadata adds their type and enum. A value saved before the field became an enum opens as a custom value with the note. Form-first (Rule 14) is unchanged.
**Relation to other entries:** this builds the "enum select" that UX-run-body-no-field-hints (A) already lists. That entry allows free text as a fallback; this one makes the select the default and free text the explicit fallback. It uses the structured labels from UX-sync-enum-labels (A). Comments in descriptions aren't needed: the 2026-10-17 decision already chose `x-enum-varnames`/`x-enum-descriptions` over text comments, and the sender guide (`docs/integrations/source-sync-sender-changes.md`) asks PMS for them.
**Size:** M, frontend only for body fields (no API change: `enum_values` is already in `FieldResource`). Params depend on UX-run-query-params-no-metadata. Tests: an enum body field renders a select; picking a value sends it; a custom or variable value sends unchanged and shows the note; a hand-made DTO enum field gets the select; a non-enum field is unchanged. Docs: handbook endpoints, README.

---

## ⚑ DECIDED 2026-10-19: answers to the batch run's open questions, and what runs next

The user answered the questions the 2026-10-18/19 batch run left open:
- [x] **Manual OpenAPI file import into a project with an integration:** the endpoints it creates **are** deleted by the integration's next project-code push when no shared contract holds them, as F22 shipped. *"Keep it this way where a sync from an integrated project resets everything."* Recorded in ADR 037 §5 and *Confirmation*.
- [x] **Mass-delete safety net:** the absolute floor goes from more than 5 to **more than 10** deleted endpoints (still with more than 25%). *"Let's increase the safety tolerance to 10 instead of 5."* Shipped with this entry (`SyncDeletionService::MASS_DELETE_MIN`).
- [x] **ADR 038 §2, name/description/folder:** they join the read-only source layer. *"No point in making anything editable if we're not gonna persist it (gone with next sync)."* Hand delete of a source-managed endpoint is locked in the UI too, the Import dialog hides **Override my edits** for a project with an integration, and every push writes those three fields whatever `override` says (ADR 038 §2, §5). F24 builds this.
- [x] **The PMS sender changes:** written up for the sender's developer in [`docs/integrations/source-sync-sender-changes.md`](integrations/source-sync-sender-changes.md). The edits themselves stay in the PMS repo.

**Next-batch order (2026-10-19):**
1. **WF-ANY-01** (below), first.
2. **F24** (ADR 038, as revised on 2026-10-19).
3. The housekeeping entry below (screenshots, flaky test).
4. Then the 2026-10-17 order below, from its first unshipped item.

### ⚑ WF-ANY-01 Workflows usable by every member, end to end (high priority)

- [x] **Done 2026-10-19** as designed below: the routing lives in `useUpsertEnvironmentVariable`/`useUpsertProjectVariable` (`canWriteSharedVariables`), with the scope copy in `StepExtractRows` and the **personal** mark in the Run view's Shared Thread Variables. `baseUrl` still needs edit rights.

**Status:** DECIDED by the user on 2026-10-19: *"I want to make workflows usable to anyone."* Ready for `/batch-run`; the design below is the agent's recommendation and the worker builds it unless it finds a blocker.
**Problem:** ADR 025 lets every member author, save and run Workflows (UX-workflow-qa-role-wall shipped the UI for it on 2026-10-18), but a member who may not edit the project (QA by default) gets a **403** on Run and on a step's dry run as soon as an extraction rule writes to the **environment** or **project** scope. The dry run (`ScenarioSuiteEditView.tsx` ~617-623) and the Run (`useRunScenarioSuite.ts` ~382-386) call `useUpsertEnvironmentVariable` / `useUpsertProjectVariable`, which write the shared variable unless the member already has a personal override for that key (ADR 036 §4), and `EnvironmentVariableService` / `ProjectVariableService` call `assertCanEdit`. The run itself works; the write-back fails, so the next step reads a stale or missing value and a chained Workflow breaks for QA.
**Goal:** every member can author and run any Workflow end to end, without changing ADR 025's permission grain ("may edit this project").
**Design (recommended):** for a member who can't edit the project, an extracted value whose scope is `env` is written to **their personal override for the governing environment** (ADR 036, VAR-01: the environment's own override, created if missing), and one whose scope is `project` to their **all-environments** override. Nothing shared changes, so no permission changes; the value resolves for them exactly as the shared variable would (overrides sit above Environment and Project in the chain), and other members never see it. Members who can edit keep today's behaviour. Put the routing in the shared upsert hooks (where the "already overridden → write the override" branch lives), so Send's chain rules (ADR 034), **Use as variable** and token refreshes get it too. The UI says so: the extraction rule's scope picker shows "saved as your personal value (you can't edit shared variables)" for such a member, and the run's variable summary marks those writes **personal**. `global` is already per user and unchanged.
**Alternatives (not recommended):** (B) let every member write shared environment/project variables: a §1a item 3 permission change that also lets QA overwrite the team's values. (C) keep the values run-local for such members (Workflow scope only): the run works, but nothing persists for the member's next run or for Send. (D) block Run with a clear message: keeps the 403, only explains it.
**Size:** M. Frontend only (the hooks, the scope picker copy, the run summary); the override API already accepts these writes from any member. Tests: a QA member's dry run and Run with env- and project-scoped extraction write overrides and no 403; an editor still writes the shared variable. Docs: handbook Workflows and Variables, README.

### Housekeeping (2026-10-19)
- [x] Retake the screenshots listed in `docs/stale-screenshots.md`: workflows `04-step-login-filled.png`, `05-step-create-fixture-filled.png`, `06-step-race-filled.png`, `11-step-custom-url-mode.png` (reorder grip), and the four variable-chip images (`workflows/06-step-race-filled.png`, `workflows/11-step-custom-url-mode.png`, `project-management/11-auth-bearer-filled.png`, `project-management/35-session-override-hover.png`). Use the `visual-guide` skill; empty the rows once committed. Done 2026-10-20.
- [x] Fix the flaky `waitFor` in `frontend/src/pages/WorkspacePage.test.tsx` that times out under host load (seen in the 2026-10-18/19 batch runs, green when re-run alone). Find what it waits on, make the wait deterministic (await the query it depends on, or `findBy*` with the right condition) rather than raising the timeout. Done 2026-10-20: the waits were paying for the first import of the lazy-loaded Workflow, Project Settings and Variables views; the file now imports them in a `beforeAll`. Same pass: `CopyValueButton` clears its 1.2 s revert timer on unmount, so it no longer fires after a test's environment closes.

---

## ⚑ DECIDED 2026-10-17: audit decisions, ready for `/batch-run`

The user accepted every recommendation from the three 2026-10-17 audits:
- [sync](audits/2026-10-17-ux-audit-sync/README.md);
- [workflows](audits/2026-10-17-ux-audit-workflows/README.md);
- [postman-switch](audits/2026-10-17-ux-audit-postman-switch/README.md).

Each ⚑ entry below carries its **Decision** line, and these entries count as promoted. Two exceptions stay deferred: UX-import-multipart-binary-methods option A, and UX-postman-history-global option A.

Suggested order (dependencies first):
1. **Two-layer ADR** (amends ADR 033), written with ENV-01's F17 ADR. *(Done: ADR 038 with ADR 037; the implementation is F24 in `docs/phase-8.md`.)* Then **UX-workflow-step-host-frozen**, which must land before F21. ENV-01 then runs as planned, with the workflow amendments.
2. **`/ux-audit fix`** for the promoted S rows:
   - workflow reorder keyboard;
   - 1100px collapse;
   - chip contrast;
   - `{{` combobox;
   - Run shortcut;
   - `/api` host strip;
   - import error contrast;
   - QA role wall.
3. **Run-view field hints** (frontend only). *(Done 2026-10-21, with ENUM-INPUT for body fields.)*
4. **Workflows:**
   - failed-step response/request;
   - secrets redaction;
   - Login Token Automation in runs;
   - skip-step and run export.
   *(Done 2026-10-21: all four.)*
5. **Sync source layer:**
   - generated examples;
   - enum labels;
   - query-param metadata;
   - the `{{apiHost}}` seed. *(Done 2026-10-21.)*
6. **Postman import/export:**
   - the "What changes" report;
   - token-script → extraction rule;
   - environment-aware import with `{{apiHost}}` *(done 2026-10-21)*;
   - environment-file export;
   - example text bodies and headers *(done 2026-10-22)*;
   - form-data → urlencoded;
   - "My recent sends".
7. **Postman "Enrich synced endpoints" import**, last, because it writes into the team layer.

**Not for `/batch-run`:** the PMS sender changes (enum `x-enum-varnames`, PHPDoc summaries, param descriptions) live in the PMS repo, which is human-gated. Postboy's side works without them and simply shows more once PMS sends them. *(2026-10-19: the full list for the sender's developer, push API changes included, is [`docs/integrations/source-sync-sender-changes.md`](integrations/source-sync-sender-changes.md).)*

---

## 🔥 High-priority queue (added 2026-10-15 per user — workflows / variables / envs / search)

> All from live workflow session on `rx-dev.isupply.tech` + follow-ups. Implement before UX polish queue below.

### ENV-01 Personal environments, personal sync codes, 24h expiry, sync deletes for real

**Status:** DECIDED by the user on 2026-10-17 and ready for `/batch-run`. Every product call is settled below. The user explicitly approved these §1a escalation items, so workers build them and do not park them: dropping `environments.is_active` after the backfill; permanently deleting endpoints and everything hanging off them on sync and on expiry; a second, per-user sync credential; and amending the Phase 8 Scope Boundary, ADR 028 §2/§8 and ADR 031 to match. The ADR (F17) records this confirmation, so it does **not** wait for another one.
**Size:** XL. Seven slices, F17–F23, run as about three batch-run batches in this order: F17 → F18 → F19+F20 → F21 → F22+F23.
**Amended 2026-10-17 (user):** run UX-workflow-step-host-frozen before F21, and fold UX-workflow-env01-gaps items (2)–(4) into F21/F22: the run environment and runner on each history row, local-only endpoints in shared workflows, and the detach note. Details are in their ⚑ entries below.

#### Why (the user's words, 2026-10-15 and 2026-10-17)
Dev, staging and prod are shared and pushed by the deploy pipeline. "Deleted in git" should mean "deleted on deploy". Local testing collides across developers, stale local environments pile up, and QA should never see someone's local work. Today:
- environments are one shared list per project;
- the **selected** environment is project-wide (`EnvironmentService::activate` flips `environments.is_active` for everyone);
- there is one integration token per project (`project_integrations.project_id` is unique);
- removed endpoints are only marked (`source_removed_at`, "Removed from source" badge) and never deleted (source-sync.md §8, ADR 028).

#### The decisions
1. **Selected environment per account.** Each member picks their own active environment, and switching no longer changes it for anyone else.
   - New `environment_selections` (`project_id`, `user_id`, `environment_id`; unique on project and user; ULID PK; cascade on all three).
   - Backfill: every member of a project starts on the environment that is active today, if there is one.
   - **Then drop `environments.is_active`.** User-approved. `down()` re-adds it, nullable/false.
   - `EnvironmentResource.is_active` stays in the contract (Rule 10) and now means "active for the viewer".
   - Everything that read the project-wide flag now reads the viewer's selection: the Run view, variable resolution, governing-environment presence (F12), the prod-write confirmation, Workflows, Login Token Automation, the Postman export, search and the Integrations tab.
2. **Two kinds of sync code, both managed on the same Integrations tab.**
   - **Project code** (the existing `pbi_` token). Used by deployments. A push that names the `local` environment (or a local environment's name) is **rejected with 422**.
   - **Personal code** (new). Each member with edit rights (ADR 025 "may edit this project": Owner and Backend by default, user-approved) generates one for themselves. Postboy then knows exactly who pushed. A personal code **only** syncs to its owner's local environment: `environment` may be omitted or set to `local`, and anything else is a 422.
   - Storage: new table `integration_user_tokens` (`project_integration_id`, `user_id`, hashed token with its own prefix so the two are distinguishable, `last_used_at`; unique on integration and user). Same hashing, show-once and copy UX as the project code.
   - Each member generates, rotates and revokes **their own** code. The Owner can see every member's code row (never the secret) and revoke any of them. Removing a member from the project revokes their code and deletes their local environment.
   - The push route authenticates either kind. With a personal code it acts **as that user**, which amends "the sync route is the one sanctioned write path without a user" in CLAUDE.md §1.
3. **Local environments are private.**
   - A personal push lands in the pusher's local environment for that project. It is named `local`, created on first push, and there is one per user per project. `environments.owner_id` is nullable: null means shared, set means local to that user.
   - A local environment is visible **only** to its owner. Hidden from everyone else everywhere: environment lists and the picker, presence chips, Contract-view differences, Integrations-tab contract rows, the Postman export, search and Workflows.
   - **Local contracts never write shared rows.** The materialized Endpoint, DTO, Resource and Field rows (source-sync.md §10.3, "most recently synced wins") take only **shared** contracts into account. A local push that changes a shared endpoint shows the owner the difference through the existing per-environment overlay, while their local environment is selected. Everyone else's view never changes. `override` (ADR 033) from a local push never resets user edits on shared rows.
   - Endpoints and generated Resources that exist **only** in someone's local contract are created with `local_owner_id` (nullable column on `endpoints` and `resources`) and are visible to that owner only. Once a shared contract includes them, `local_owner_id` is cleared and they become normal shared rows.
4. **Local environments expire 24 hours after their last push.**
   - `environments.last_pushed_at` is set on every push into that local environment.
   - An hourly scheduled command (`routes/console.php`, next to `sanctum:prune-expired`) permanently deletes each local environment idle for 24 hours or more. That covers its variables, auth config, personal overrides scoped to it (ADR 036), its contract and every member's selection of it (they fall back to no selection), plus its local-only endpoints and Resources, through the same delete path as item 5.
   - Deployment needs `schedule:run` (Sanctum pruning already relies on it). Say so in the deploy docs.
5. **Sync deletes for real.** An endpoint with a `source_key` that is absent from **every current shared contract** gets permanently deleted. Shared contracts are every non-local environment plus the "Manual push" one, which came from the project code. Deletion is checked after each push, after a contract is removed on the Integrations tab, and on expiry for local-only endpoints.
   - **Deleted with it:** its request DTO and fields, examples, request history, saved chain rules (ADR 034) and open-tab state (the frontend already prunes tabs whose endpoint is gone). Also deleted: generated Resources no longer referenced by any remaining endpoint, and generated folders left empty (the existing rule).
   - **Never deleted:** hand-made (manual) endpoints, folders and Resources (source-sync.md §6.3).
   - **Workflows: hands-off, nothing breaks.** A Workflow step already stores its own method, URL, headers, body, auth and assertions; `scenario_steps.endpoint_id` is `nullOnDelete`. Deleting the endpoint leaves the step as a **custom request** that keeps working exactly as before, just no longer linked. Add a nullable `scenario_steps.detached_from` string (e.g. `DELETE /v1/reasons/{id}`), set when the link is cut by a sync deletion. The step shows a muted, dismissible note: "Its endpoint `DELETE /v1/reasons/{id}` was deleted by sync. This step now sends its own request." Dismissing it clears the column.
   - **Login Token Automation** whose login endpoint gets deleted (`environment_auth_configs.login_endpoint_id` is `nullOnDelete`): the Auth tab shows "Its login endpoint was deleted by sync. Pick another." Automation stays off until someone does.
   - **Safety net (user-approved):** a push that would delete **more than 25%** of the project's synced endpoints **and more than 10** (raised from 5 by the user on 2026-10-19) is refused with 409, unless it sends `allow_mass_delete: true`. `dry_run` always lists what would be deleted and which Workflow steps would be detached, and dry runs are never refused. The same threshold applies to removing a contract on the Integrations tab: a confirm dialog shows the counts.
   - **Existing "Removed from source" rows** are deleted on that project's next push, or when a contract is removed. No migration deletes data.
   - **Contract:** *(Settled differently in ADR 037 §5: `removed` keeps ADR 031 §4's meaning, and real deletions are reported in `summary.deleted` plus a `deleted` list.)* `removed` in the push response now means "deleted". Additive fields: `summary.deleted`, `detached_steps` (count plus the step list) and `refused` (when the safety net trips). `source.removed_at` stays on `EndpointResource` and `ResourceResource` for Rule 10, and is always `null` going forward.

#### Slices (Phase 8 Track F; add them to `docs/phase-8.md` as F17–F23 in F17)
- **F17 — ADR 037 plus constraint-doc amendments (docs-only, reviewed).** *(Done: `docs/decisions/037-personal-environments-and-sync-deletion.md`; F18–F23 are in `docs/phase-8.md`.)*
  - Write `docs/decisions/037-personal-environments-and-sync-deletion.md` from this entry, recording the user's 2026-10-17 confirmation.
  - Mark the superseded parts of ADR 028 (§2 "never delete", §8), ADR 031 (removal only "from all snapshots" now means shared ones; local contracts don't materialize) and ADR 001 (active environment).
  - Amend CLAUDE.md §1 Scope Boundary: personal sync codes act as their user; deletion on sync; Phase 2 "as ADR 031 defines it" becomes "as ADR 031 and ADR 037 define it".
  - Update `docs/source-sync.md` §8 and §10, the `docs/phase-8.md` Track F list plus Guardrails, and `PRODUCT.md` if it states "never deletes".
- **F18 — Selected environment per account** (decision 1). Migration with backfill, then the column drop. Every consumer switches to the viewer's selection. Handbook: environments section of project-management.
- **F19 — Personal sync codes** (decision 2, the API part). Table, generate/rotate/revoke for self, Owner revoke-any, push authentication for either code kind, the project code rejecting local and the personal code allowing only local. Revoke on member removal. 4-tier tests: 401 bad token, 404 cross-project, 422 wrong environment for the code kind.
- **F20 — Personal codes on the Integrations tab** (decision 2, the UI part). "Your personal code" card: generate (shown once), copy, rotate, revoke, plus the push snippet with `environment: local`. Owner's list of members' codes with revoke. Handbook and the technical source-sync guide.
- **F21 — Private local environments** (decision 3). `environments.owner_id`, find-or-create of the pusher's `local`, visibility filters everywhere listed above, shared-only materialization, `local_owner_id` on endpoints/Resources and promotion when a shared contract includes them. Tests: a second member and a QA member see nothing of it.
- **F22 — Sync deletes for real** (decision 5). Delete path, Workflow detach plus note (`detached_from`), Login automation warning, safety net (409 plus `allow_mass_delete`), dry-run listing, contract-removal confirm, push response fields. Handbook: Workflows (detached steps), project-management (Integrations and Auth). Log the visual-guide screenshots this makes stale.
- **F23 — 24-hour expiry** (decision 4). `last_pushed_at`, hourly scheduled purge through the F22 delete path, deploy docs (`schedule:run`). Test with time travel (`$this->travel(25)->hours()`).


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

## ⚑ Sync: a safe team layer on synced endpoints (UX-sync-override-wipes-human-values)
**Found:** 2026-10-17 by `/ux-audit deep sync` ([report](audits/2026-10-17-ux-audit-sync/README.md)).
**Problem:** every deploy push overrides by default (ADR 033). It resets body values, descriptions and params people typed, so synced endpoints stay "keys without values", and any Postman import would be wiped.
**Options:** **A (recommended):** two layers. A read-only *source layer* the sync owns: contract, field descriptions, allowed values, constraints, generated examples. A *team layer* it never touches: saved values, notes, examples, Postman-imported metadata. The Run view merges team value → source example → generated sample. **B:** default `override: false`; edits survive, but the contract drifts from the code.
**Size:** L. ADR amending 033, schema for team-layer values/notes, UI lock on source fields.
**Decision (user, 2026-10-17):** **A, two layers.** Only endpoints in a project with an active integration get the read-only source layer; projects without one stay fully editable by hand, exactly as today. Write the ADR alongside ENV-01's F17.
**Decision (user, 2026-10-19):** name, description and folder join the read-only source layer (*"No point in making anything editable if we're not gonna persist it"*); hand delete is locked too and **Override my edits** is hidden for such a project (ADR 038 §2, §5). F24 writes name, description and folder placement on source-managed rows on every push, whatever `override` says (coordinator, option a).
**ADR:** `docs/decisions/038-source-sync-two-layers.md` (2026-10-17). **Implementation:** F24 in `docs/phase-8.md`. **Progress (2026-10-20):** F24a (import semantics, Import dialog without Override for a synced project), F24b (UI locks) and F24c (notes, seeding, Run-view merge) shipped.

## ⚑ Sync: generated "From contract" examples (UX-sync-no-examples)
- [x] **Done 2026-10-21** as option A: `endpoint_examples.generated`; every import into a project with an integration writes **From contract** (request samples, success status, the linked Resource in its envelope) and, with required request fields, **From contract · validation error** (Laravel's 422), in place by name and only where they differ; a document's request/response `example` wins. Listed first, tagged **Generated** with a lock, no Edit or Delete while source-managed. **Not done:** per-environment examples (one per endpoint, from the contract the row holds) (plausible sample values shipped 2026-10-29 as UX-sync-sample-values).
**Found:** 2026-10-17 by `/ux-audit deep sync`.
**Problem:** 0 examples on all 120 PMS endpoints. The spec has none and sync never creates any.
**Options:** **A (recommended):** one read-only generated example per synced endpoint, from the DTO (sample values) plus the linked Resource in its envelope, plus a 422 from the DTO. Regenerated each push. Imported and saved examples sit beside it. **B:** examples only from Postman import or Save as Example.
**Size:** L. **Decision (user, 2026-10-17):** **A.** Postboy generates one read-only "From contract" example per synced endpoint at push time, statically from the stored contract (no request sent, no sender change): request body, the linked Resource in its response envelope, and a 422 from the DTO's required fields. It is regenerated on every push. A spec-provided example always wins over a generated sample. Saved and imported examples sit beside it (team layer).

## ⚑ Sync: Postman "Enrich synced endpoints" import (UX-sync-postman-enrich-import)
**Found:** 2026-10-17 by `/ux-audit deep sync`.
**Problem:** importing a Postman collection into a synced project dedupes only by folder and name, so it duplicates every endpoint as a manual copy.
**Options:** **A (recommended):** for a project with an integration, the import matches each Postman request to a synced endpoint and imports only examples, values and descriptions into the team layer. It never creates endpoints or touches the contract, and remembers the Postman item id. The matching algorithm is in the [report](audits/2026-10-17-ux-audit-sync/findings.md): method equal, normalize the URL, right-align segments with `{}` slots, a literal mismatch disqualifies, unique top score wins, ties go to "Pick a match". **B:** keep today's import and dedupe by method + path only (still creates duplicates for unmatched ones, and brings no metadata onto synced rows).
**Size:** XL. **Decision (user, 2026-10-17):** **A.** A re-import's latest value wins per field. Builds on the team layer (decided A above), so it runs after that ADR and its schema.
**ADR:** `docs/decisions/038-source-sync-two-layers.md` §6 settles how it writes the team layer; it runs after F24.
- [x] **SHIPPED 2026-10-29** as option A: into a project with an integration, **Add to existing project** shows **Enrich synced endpoints** (on by default). Requests are matched by method and path (the audit's algorithm, a remembered `postman_item_id` first), the preview lists Matched (each with a checkbox), **Pick a match** and every request with no match (Copy list), and only examples (masked like Save as Example), query/non-credential header/body values, the request description (**Team notes**) and parameter descriptions (field notes) are written to the team layer; the collection's variables are added. **Not done:** path-param values and request auth (named on a **Not brought over** line), environment and globals files in the same drop (import them on their own), deep merge of nested body objects (a top-level key's value is replaced whole).

## ⚑ Run view: show each body field's description, allowed values and example (UX-run-body-no-field-hints)
- [x] **Done 2026-10-21** as option A: the description as helper text under the row (not a tooltip, so it is visible and read with the value), example → default as the empty value's placeholder, type and **required** on nested rows too (fields of the linked Resource, `useNestedResourceFields`), and the enum select built as ENUM-INPUT.

**Found:** 2026-10-17 by `/ux-audit deep sync`.
**Problem:** Form body rows show type + required only (`FormBodyEditor.tsx:176–181`, top level only). Descriptions, enums, examples and defaults are only visible in Contract.
**Options:** **A (recommended):** helper text or an info tooltip per row, an enum select (free text still allowed for variables), example/default as the placeholder, nested rows included. **B:** a "Docs" side panel listing fields for the open endpoint.
**Size:** M, frontend only, no dependency. **Decision (user, 2026-10-17):** **A.** It ships before the two-layer ADR.

## ⚑ Sync: enum labels end to end (UX-sync-enum-labels)

- [x] **Postboy side done 2026-10-21** as option A: the mapper reads `x-enum-descriptions`, else `x-enum-varnames`, else `x-enumNames` into an additive, nullable `fields.enum_labels` (one label or null per `enum_values` entry, source layer, never set through the field API). Contract shows `one of Unpaid (1) | Paid (2)` (default and example labelled too), and the Form's enum select, its contract samples and the off-list note show `Paid (2)`. **Open:** the PMS sender emitting the extensions (sender guide 2.3, human-gated PMS repo); until then nothing changes on screen.

**Found:** 2026-10-17 by `/ux-audit deep sync`.
**Problem:** allowed values show as "one of 1 | 2". PMS sends `enum` with no labels, and Postboy stores values only.
**Options:** **A (recommended):** the PMS command adds `x-enum-varnames`/`x-enum-descriptions` from the PHP backed enum (case names, plus `#[Description]` or `label()`). The Postboy mapper stores an additive `fields.enum_labels` (read-only source layer), shown in Contract, the Run select and generated examples. **B:** the PMS command writes the allowed values into the field's description as text only.
**Size:** L (schema + mapper + UI; sender change in PMS). **Decision (user, 2026-10-17):** **A, structured labels.** No plain-text comments in descriptions.

## ⚑ Sync: query-param metadata (UX-run-query-params-no-metadata)
- [x] **Done 2026-10-21** as option A: an additive, source-layer `endpoints.query_param_docs` (description, type, required, enum values and labels, example, default) written by every import, on `EndpointResource`; the Params tab shows the type, a **required** tag, the description and the example/default placeholder, and an enum param (or a list with enum items) uses `EnumValueInput` with the off-list note, warn never block. **Not done:** the boolean true/false toggle (a boolean param shows its type and stays text, so `1`/`0` still work) and the Run-view sample merge for query params (F24c's note).
**Found:** 2026-10-17 by `/ux-audit deep sync`.
**Problem:** query-param rows are `{key, value, enabled}`. The mapper drops the param's description, type, enum and required (PMS: 0 of 27 described).
**Options:** **A (recommended):** additive source-layer `description`/`type`/`required`/`enum` on synced param rows, a Description column, type badges and a boolean toggle. **B:** show the spec's param info only in Contract.
**Size:** L (additive `EndpointResource` fields). **Decision (user, 2026-10-17):** **A.** An enum param uses ENUM-INPUT's `EnumValueInput` (select, **Variable or custom value…**, warn never block), shipped for body fields on 2026-10-21.

## ⚑ Sync: seed each environment's base URL (UX-sync-no-base-url)
**Found:** 2026-10-17 by `/ux-audit deep sync`.
**Problem:** every synced environment starts with "No base URL". The sender's `source.app_url` is ignored.
**Options:** **A (recommended):** on a push into an environment whose `baseUrl` variable is empty, seed it from `source.app_url` (seed-once, ADR 032 style). **B:** the sender puts `app.url` in `servers`, giving one project-level base URL, which is wrong for dev/stg/prod.
**Size:** M. **Decision (user, 2026-10-17):** **A host per environment via a template variable**, not a reserved `baseUrl`. This keeps the 2026-09-12 one-Base-URL decision, so it fits CLAUDE.md §1. On a push, if the project Base URL is empty, set it to `{{apiHost}}`. Seed the pushed environment's `apiHost` from `source.app_url` only while that variable is empty; never overwrite it. A personal (ENV-01) push seeds the pusher's local environment the same way. If the project Base URL is already set, leave it alone. It is the same mechanism as UX-postman-env-base-url (B).
- [x] **Done 2026-10-21** as decided: `OpenApiImportService::seedApiHost` after the server seed (an absolute `servers[0].url` still fills an empty Base URL first). Only a push that names an environment and sends a non-blank `app_url` seeds anything; the manual push and the file import don't. The key is mirrored, empty, into every environment; a project variable `apiHost` stops the environment writes. A personal push fills only the member's `local` and never the shared Base URL (ADR 037 §3).

## ⚑ Workflows: keyboard reorder of steps (UX-workflow-reorder-keyboard)
**Found:** 2026-10-17 by `/ux-audit deep workflows` ([report](audits/2026-10-17-ux-audit-workflows/README.md)).
**Problem:** steps reorder by mouse only (`PointerSensor` only); the grip announces "press space" and does nothing. WCAG 2.1.1 (A).
**Options:** copy `FolderTreePanel`'s `KeyboardSensor` + announcements and a 24px button handle (no direction call).
**Size:** S. **Decision (user, 2026-10-17):** Promoted to the next `/ux-audit fix` (its queue row counts as promoted). **Shipped 2026-10-18:** the grip is a 24px button with a focus ring; Space, arrows, Space (Escape cancels) move a step, and a screen reader hears "Step 2, Log in moved to position 3".

## ⚑ Workflows: show a failed step's response and request (UX-workflow-failed-step-no-response)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** a red step says "Expected 200 — got 401" and nothing else. Response bodies are captured and persisted but never shown; the request sent isn't captured.
**Options:** **A (recommended):** thread chip → inline detail with the request line and the response body (`JsonBlock`), identical responses grouped; capture URL + method in the client-written snapshot (additive, no schema). **B:** "Replay in a tab".
**Size:** M. **Decision (user, 2026-10-17):** **A.** **Shipped 2026-10-21:** each thread chip is a button that opens the step's request line (`METHOD url`, saved in the run as `steps[].request`), the thread's failed rules and its response body (`JsonBlock`), with identical responses counted ("4 × this response"); live and in History. Headers are not captured.

## ⚑ Workflows: tokens saved in clear in run history (UX-workflow-secrets-in-run-history)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** `thread_variables` (e.g. `authToken`) and login response bodies are persisted verbatim and returned to every member, including `qa`.
**Options:** **A (recommended):** redact credential-like and auth-used values before persisting (and inside stored bodies); live view masks with reveal; reviewer required. **B:** stop persisting thread variables and bodies.
**Size:** M. **Decision (user, 2026-10-17):** **A.** The reviewer is required. **Shipped 2026-10-21 (forward only):** a run is saved with credential variables as `[redacted]` and their values, the sent credentials and JSON credential fields masked in bodies, URLs and assertion messages (`lib/scenarioRunRedaction.ts`); the live view masks with a per-value reveal and a per-thread **Show credentials**. **Open:** runs saved before this still hold tokens in clear (only masked on screen); scrubbing them is a data-rewriting migration (CLAUDE.md §1a item 2) awaiting the user.

## ⚑ Workflows: use Login Token Automation in runs (UX-workflow-login-automation-ignored)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** runs ignore the automation: an empty token blocks the run without mentioning it; an expired one turns every step 401 with no hint (`useExecuteRequest.ts:125-131`).
**Options:** **A (recommended):** one login in the run pre-flight (like Client Credentials), and a **Refresh token** prompt after an all-401 step; never auto-retry threads. **B:** messaging only.
**Size:** M. **Decision (user, 2026-10-17):** **A.** **Shipped 2026-10-21:** a run whose step sends the environment's Login Token Automation token, while that token is empty, logs in once in its pre-flight before any thread fires (no step of the run extracting the token itself); a failed login blocks the run naming the automation. After a step whose every thread got a `401` with the token, the Run view offers **Refresh token**, which logs in again and re-runs nothing. The token is masked in the run and in History however a step sends it.

## ⚑ Workflows: steps freeze the environment's host (UX-workflow-step-host-frozen)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** picking an endpoint stores the resolved Base URL of the environment active then; switching environment still calls the old host; `{{baseUrl}}` in a custom step is reserved and unresolved. ENV-01 would publish developers' local hosts into shared workflows.
**Options:** **A (recommended):** endpoint steps store the path; the Base URL resolves at run time from the run's environment; old steps convert one click at a time from the divergence note. **B:** rewrite hosts on environment switch.
**Size:** L. **Decision (user, 2026-10-17):** **A.** Schedule it before ENV-01's F21. **Shipped 2026-10-17:** endpoint steps store the path; card and Run plan show it resolved; old steps convert from the divergence note (**Use the environment's Base URL**). `{{baseUrl}}` stays reserved: a custom step typed as a path (`/users`) already gets the Base URL in front.

## ⚑ Workflows: QA role wall (UX-workflow-qa-role-wall)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** `qa` members can edit and save workflows (server and ADR 025 allow every member) but the sidebar hides New/Duplicate/Delete and an empty workflow says "a project editor adds them".
**Options:** **A (recommended):** follow ADR 025: actions for every member, copy fixed. **B:** make workflows editor-only on the server (§1a permission change).
**Size:** S (A). **Decision (user, 2026-10-17):** **A.** Follow ADR 025: show New, Duplicate and Delete to every member, and fix the copy. **Shipped 2026-10-18:** the sidebar's New workflow menu, every row's Edit/Duplicate/Delete (Delete keeps its confirm), the empty Run view's **Edit steps** and the Contract tab's **Add to workflow** show for every member; "a project editor adds them" is gone. The server already allowed every member (now covered by a QA-member feature test).

## ⚑ Workflows: step body unusable at 1100px with the Variables panel (UX-workflow-editor-narrow-collapse)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** Headers and Body sit side by side; body inputs shrink to 26px and the pane scrolls sideways (UI-07).
**Options:** container-query stack + `min-w-0` (no direction call).
**Size:** S. **Decision (user, 2026-10-17):** Promoted to the next `/ux-audit fix` (its queue row counts as promoted). **Shipped 2026-10-18:** the step card is a container; Headers and Body sit side by side only from 672px (`@2xl`), otherwise Body stacks under Headers, and both columns are `min-w-0`.

## ⚑ Variables: chip contrast and `{{` combobox (UX-variable-chip-contrast-light, UX-variable-input-combobox-a11y)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** resolved chips are 3.22:1 in light (`variableChips.tsx:130`, emerald-600); the `{{` autocomplete has no combobox role or active descendant (`VariableInput.tsx:303-312`). Both pattern-wide.
**Options:** `text-green-700 dark:text-green-400`; copy `EndpointPicker`'s combobox wiring (no direction call).
**Size:** S each. **Decision (user, 2026-10-17):** Promoted to the next `/ux-audit fix` (its queue row counts as promoted). **Shipped 2026-10-18:** resolved chips are `text-green-800 dark:text-green-400` (green-700 measured 4.4:1 on the chip's own green tint, so light goes one step darker; ≥5.0:1 on every surface a chip sits on (background, card, popover, muted, sidebar)); the `{{` field is a `role="combobox"` with `aria-controls`, `aria-activedescendant`, option ids and labelled scope groups, like `EndpointPicker`.

## ⚑ Workflows: Run shortcut runs the wrong workflow (UX-workflow-run-shortcut-target)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** Ctrl/Cmd+Shift+R runs the workflow last picked in the sidebar or palette, not the tab on screen; it can fire another workflow's concurrent writes.
**Options:** target the active workflow tab first (no direction call).
**Size:** S. **Decision (user, 2026-10-17):** Promoted to the next `/ux-audit fix` (its queue row counts as promoted). **Shipped 2026-10-18:** the shortcut runs the active Workflow tab; from any other tab, the last one picked. An unsaved Workflow tab runs nothing.

## ⚑ ENV-01: Workflow gaps in the plan (UX-workflow-env01-gaps)
**Found:** 2026-10-17 by `/ux-audit deep workflows` ([findings](audits/2026-10-17-ux-audit-workflows/findings.md)).
**Problem:** the decided plan misses: (1) frozen hosts leaking local URLs (UX-workflow-step-host-frozen); (2) run history records neither runner nor environment, so History/Compare/Flaky mix local, staging and prod; (3) local-only endpoints bound in shared workflows show others an empty picker and get detached by someone's 24h expiry; (4) any member dismisses the detach note for everyone, and Run/History show no detached marker.
**Options:** **A (recommended):** add (2)–(4) to F21/F22 (additive `environment_name` in the run snapshot, runner + environment per history row, flakiness per environment; block or label local-only endpoints in shared workflows; keep the note until re-bound or show who dismissed it; detached marker in Run and History) and do (1) before F21. **B:** ship ENV-01 as planned and backlog these.
**Size:** M. **Decision (user, 2026-10-17):** **A.** Items (2)–(4) join F21/F22; UX-workflow-step-host-frozen runs before F21.

## ⚑ Workflows: Postman Runner parity (UX-workflow-postman-runner-parity)
**Found:** 2026-10-17 by `/ux-audit deep workflows`.
**Problem:** no way to skip a step, export a run, or run iterations from a data file.
**Options:** **A (recommended):** skip step (additive `scenario_steps.enabled`, M) + export run as JSON/JUnit (S–M) now; iterations/data file (L) deferred. **B:** all three. **C:** none.
**Size:** L overall. **Decision (user, 2026-10-17):** **A.** Skip-step and run export are promoted. Iterations and data files stay deferred. **Shipped 2026-10-21 (skip step + export):** additive `scenario_steps.enabled` (default `true`) with **Skip in runs** on the step card; runs, their pre-flight, re-runs and the plan's totals leave skipped steps out, the plan shows them struck through with a **skipped** tag, and a variable only a skipped step extracts blocks the run naming that step. An expanded History run has **Export JSON** and **Export JUnit**, both masked like History. Iterations and data files remain deferred.

## ⚑ Postman: environments' Base URL (UX-postman-env-base-url)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch` ([report](audits/2026-10-17-ux-audit-postman-switch/README.md)).
**Problem:** a Postman environment's `baseUrl` is stored but ignored (`baseUrl` is reserved; one project Base URL, 2026-09-12). With *Production* selected, Send still went to the staging host.
**Options:** **B (recommended):** on import, write per-environment hosts into a normal variable (e.g. `apiHost`) and set the project Base URL to `{{apiHost}}`; works today, keeps the one-Base-URL decision. **A:** let an environment override the Base URL (reverses 2026-09-12). The same answer settles `UX-sync-no-base-url`.
**Size:** M (B) · L (A). **Decision (user, 2026-10-17):** **B.** `{{apiHost}}` template, the same mechanism as UX-sync-no-base-url.
- [x] **Done 2026-10-21** with UX-postman-env-import (ADR 032 amendment §9): an environment's `baseUrl` becomes its `apiHost`; when the requests' host variable is set by an environment file, the Base URL becomes that variable (`{{apiHost}}` for the reserved `baseUrl`); a new project gets it, an existing one only while its Base URL is empty (otherwise the done screen says how to switch).

## ⚑ Postman: environment-aware import (UX-postman-env-import)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** only the last environment file is kept; an environment file alone is refused; a globals file becomes an environment; re-import duplicates environments by name; a later environment gets blank copies of earlier keys; `secret` values become plain shared values; the imported environment isn't selected.
**Options:** **A (recommended):** any number of environment files (alone or with a collection), matched by name and filled (never overwritten), collection values copied into new environments, `secret` values to the importer's personal per-environment overrides (ADR 036), globals to Global variables, first one selected. Amend ADR 032. **B:** one environment per import; warn about ignored files and pre-select.
**Size:** L. **Decision (user, 2026-10-17):** **A**, with the ADR 032 amendment.
- [x] **Environments and globals done 2026-10-21** (ADR 032, Postman environment and globals files): any number of environment files, alone or with a collection; matched by exact name and filled, never overwritten; collection values in created environments; a globals file to Global variables; a new project keeps only the files' environments; the first one selected. `secret` values to the importer's per-environment overrides done 2026-10-21 too (ADR 032 amendment §8), and each environment's host (`UX-postman-env-base-url`, §9). Fully done.

## ⚑ Postman import: say what changed and what was dropped (UX-import-silent-changes)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** only auth and flattening are warned about. Scripts, file fields, GraphQL/binary bodies, HEAD/OPTIONS → GET, disabled rows → enabled, descriptions, example headers/text bodies and folder auth copying all happen silently.
**Options:** **A (recommended):** plan warnings rendered as a "What changes" section in the preview and on the done screen (Dropped · Changed · Kept with a caveat, per request, copyable). **B:** a static note linking to a handbook page.
**Size:** M. **Decision (user, 2026-10-17):** **A.**
- [x] **Done 2026-10-21:** a **What changes** section in the import preview and (as **What changed**) on the done screen: Dropped · Changed · Kept with a caveat, one line per kind of change naming its requests, folders or the collection (five, then *and N more*), following the tree's selection, with **Copy list**. Covers scripts (pointing to Extractions), GraphQL/binary bodies, form-data file fields, field/folder/collection descriptions, example response headers and non-object bodies, HEAD/OPTIONS → GET, form-data → urlencoded, disabled body fields → enabled, unsupported auth (replacing the old amber auth banner), folder auth copied per request and a leading `/api` moved into the Base URL.

## ⚑ Postman import: multipart/file, binary, HEAD/OPTIONS (UX-import-multipart-binary-methods)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** no multipart or binary body and no HEAD/OPTIONS. Form-data is sent as JSON with files empty; HEAD/OPTIONS become GET.
**Options:** **B (recommended now, S):** text-only form-data → urlencoded, file rows as disabled "(file)" rows, warnings. **A (scope call, L):** additive `multipart` body mode with file rows, a binary body, and HEAD/OPTIONS methods.
**Size:** L (A) · S (B). **Decision (user, 2026-10-17):** **B now.** A (multipart/file and binary bodies, HEAD/OPTIONS) stays a deferred scope call and is not promoted.
- [x] **B done 2026-10-21:** form-data imports as x-www-form-urlencoded; file fields are left out of the body (the stored body has no per-row disabled flag, so a disabled "(file)" row can't be kept) and from the request DTO, and named in the What changes report, as are HEAD/OPTIONS → GET; a `Content-Type: multipart/form-data` header imports turned off. Send now interpolates each urlencoded row before encoding it, so `{{variables}}` in an imported form body resolve (and block Send when unresolved). A stays deferred.

## ⚑ Postman import: keep the login token habit (UX-import-token-script)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** the `pm.environment.set('accessToken', pm.response.json().token)` test script is dropped; every bearer request then sends an empty token, and nothing points to Extractions.
**Options:** **A (recommended):** recognise that narrow `…set('<name>', pm.response.json().<path>)` pattern and import it as a saved extraction rule (ADR 034); no code runs (consistent with the script-engine "won't do"). **B:** list scripts only.
**Size:** M. **Decision (user, 2026-10-17):** **A.**
- [x] **Done 2026-10-22:** a request's test-script line `pm.environment|collectionVariables|variables|globals.set('<name>', <json>.<path>)` (and `postman.setEnvironmentVariable`/`setGlobalVariable`), where `<json>` is `pm.response.json()`, `JSON.parse(responseBody)` or a `var` holding either, imports as a saved Extractions rule on the new endpoint (`lib/postmanScriptRules.ts`); `globals` → Global, the rest → the active environment. The What changes report lists it under Changed, and any other code in the script under Dropped. Folder and collection scripts stay dropped. ADR 034 amended.

## ⚑ Postman export: a collection that runs (UX-export-roundtrip)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** environment-held values export empty (`apiVersion=""`), there's no environment file, form-data becomes raw JSON, the collection description is never imported, and text examples come back empty.
**Options:** **A (recommended):** export one `.postman_environment.json` per environment alongside the collection (values opt-in, credential-like keys blanked, personal overrides never included); keys equal across environments go out as collection values; import `info.description`. Amend ADR 032's export paragraph. **B:** add a "What doesn't round-trip" note.
**Size:** M. **Decision (user, 2026-10-17):** **A**, with the ADR 032 export amendment.
- [x] **Done 2026-10-22:** **Export Postman collection** also downloads one `.postman_environment.json` per shared environment (never the viewer's `local` one or personal overrides). Values stay opt-in under **Include variable values**; credential-looking names (`looksSecretLike`) stay empty unless **Include credentials too** is ticked, and are typed `secret` in the environment files. A key with the same non-credential value in every environment carries it as a collection variable. A urlencoded body with the import's turned-off `multipart/form-data` header exports as `formdata`. A new project now takes the collection's `info.description` as its Description. ADR 032 amended (export, 2026-10-22). Text example bodies and response headers stay with `UX-examples-text-headers`; folder auth stays flattened (Postboy folders carry none).

## ⚑ Postman import: `/api` stripping loses hosts (UX-import-api-strip-host)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** `https://legacy…/v1/reports/api/summary` imported as `/summary` on the project's host (`importPostman.ts:502-507`, `:978-982`).
**Options:** strip only a prefix equal to the project's Base URL; never touch an absolute URL on another origin (no direction call).
**Size:** S. **Decision (user, 2026-10-17):** Promoted to the next `/ux-audit fix` (its queue row counts as promoted).
- [x] **Done 2026-10-21:** the `/api` prefix is stripped only when no Base URL was detected, only as the first segment after at most one `{{variable}}`, never from an absolute URL, and not at all when the prefixes name different variables (`importPostman.ts` `stripApiPrefixes`).

## ⚑ Import dialogs: error and warning contrast in light (UX-import-error-contrast-light)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** red-500 error text 3.02:1 and amber-700 warnings 4.25:1 on their tints; unselected tree rows at `opacity-60`.
**Options:** reuse `OpenApiImportDialog`'s `ErrorBox` (red-700), amber-800, drop the opacity, `role="alert"` (no direction call).
**Size:** S. **Decision (user, 2026-10-17):** Promoted to the next `/ux-audit fix` (its queue row counts as promoted).
- [x] **Done 2026-10-21:** the Postman/OpenAPI import dialogs' parse and import errors use the shared `ErrorBox` (red-700, `role="alert"`), tinted warnings in the import, OpenAPI and cURL dialogs use amber-800, and unselected tree rows are no longer dimmed.

## ⚑ History: find a request across endpoints (UX-postman-history-global)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** history is per endpoint (50, shared, no sender or environment); a Postman user can't find "what I sent on Tuesday".
**Options:** **B (recommended first, M):** a client-side "My recent sends" list in Search everywhere and the sidebar, with Load into Run. **A (L):** an additive project history endpoint filtered to the viewer, with `user_id` and environment name on new rows.
**Size:** L (A) · M (B). **Decision (user, 2026-10-17):** **B now** ("My recent sends"). A (a server-side project history) stays deferred.
- [x] **Option B done 2026-11-14 (night run, `2bc32e16`):** a client-side "My recent sends" list (the last 12 sends, per user, in this browser only) in Search everywhere (newest 5, with project names) and in a collapsible sidebar section above Workflows (every kept send of the selected project); a row is Load into Run. Option A stays deferred. Follow-ups are listed under *Proposed 2026-11-14: found by the Opus reviews of My recent sends and the tab gestures*.

## ⚑ Examples: text bodies and response headers (UX-examples-text-headers)
**Found:** 2026-10-17 by `/ux-audit deep postman-switch`.
**Problem:** `response_body` must be a JSON object and there are no response headers, so imported 429/CSV examples show "No response body saved" and lose `Retry-After`/`Location`.
**Options:** **A (recommended):** additive `response_headers` and a text body field, used by import, export and Save as Example. **B:** report the loss only.
**Size:** L. **Decision (user, 2026-10-17):** **A.**
- [x] **Done 2026-10-22:** examples keep a response's headers (`response_headers`) and a body that isn't JSON (`response_body_text`), written by Save as Example, the New/Edit Example form (**Response Headers** rows; a Raw body that isn't JSON saves as text), the Postman import (in the collection's order) and the export (saved headers as written, a text body with a matching preview language). The preview lists the headers and shows a text body as written. **What changes** no longer reports example headers or text bodies as dropped; it reports a response header listed twice (only its last value kept).

---

## ⚑ Found 2026-10-22 by `/ux-audit tasks core` ([report](audits/2026-10-22-ux-audit-tasks-core/README.md))

Blind testers failed or detoured on these; the full text is in [findings](audits/2026-10-22-ux-audit-tasks-core/findings.md). S and M ones also have a queue row.

### ⚑ Requests can't be moved into a folder without dragging (UX-endpoint-move-no-visible) — **SHIPPED 2026-10-22 (ba8f98a), option A; B (tree multi-select with bulk Move to…) SHIPPED 2026-11-16 (`918d6963`)**
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** T-FLD-01 failed for all three testers who tried it: the endpoint menu has no *Move to…* (folders do), drag is the only quick way, and the Edit-dialog route costs ~5 clicks or ~16 keys per request. **Options:** A (recommended) *Move to…* on the endpoint "…" and right-click menus, reusing the folder picker; B A plus tree multi-select with bulk Move (M). **Size:** S (A). **Decision needed:** promote A.

### ⚑ Project Settings has no visible way in (UX-settings-entry-hidden) — **SHIPPED 2026-10-24**, option A
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** the only opener is a hover gear on the project row (`ProjectNavItem.tsx:185`); auth, headers, members, Contract Health and Integrations sit behind it, and the request's "inherited from the project's default configuration" doesn't link there (owner preference 17). **Options:** A (recommended) gear always visible on the selected project + links from the Auth and Headers tabs; B a *Project settings* entry in the top bar. **Size:** S. **Decision (user, 2026-10-22):** promote **A** ("sure do 1-2", handed to `/batch-run`).

### ⚑ Saving a quick request goes through "Import from cURL" (UX-scratchpad-save-flow) — **SHIPPED 2026-10-24**, option A
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** *Save as Endpoint…* opens the cURL import dialog: no name, project or folder; named after the last path segment; auth `none` instead of inherit; host swapped for `{{apiHost}}`, after which the request fails with no environment selected. **Options:** A (recommended) a save dialog of its own (name, project, folder), inherit auth, and select the environment that resolves the swapped host; B keep the cURL dialog but add name/folder and inherit auth. **Size:** M. **Decision (user, 2026-10-22):** promote **A** ("sure do 1-2", handed to `/batch-run`).

### ⚑ The `{{variable}}` popover shows secret values (UX-variable-chip-secret-shown) — **SHIPPED 2026-10-22 (61fe817)**
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** hovering `{{password}}` shows "password = secret" to every member; the Variables panel masks the same key (`looksSecretLike`). Owner preference 10. **Options:** A (recommended) mask secret-like values in the popover and the `{{` suggestions, with reveal. **Size:** S. **Decision needed:** promote.

### ⚑ Login Token Automation is silent (UX-token-automation-silent) — **SHIPPED 2026-10-22 (e03cf2c)**
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** nothing says it logs in on first need and after a 401; a successful Refresh Token shows nothing; placeholders mislead. A tester set it up correctly and still couldn't tell it worked. **Options:** A (recommended) one explanatory line, a success toast naming the variable, better placeholders, a pointer from the Extractions token template. **Size:** S. **Decision needed:** promote.

### ⚑ History doesn't say who sent each request (UX-history-no-sender) — **SHIPPED 2026-10-29**
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** shared History has no sender, so "what did my teammate send" can't be answered; workflow runs already show the runner. **Options:** A (recommended) record the sender on new entries (additive column and Resource field), show it, and add a *Mine / Everyone* filter; B a browser-local "mine" marker, no schema change. **Size:** L (A) · S (B). **Decided 2026-10-26: A** (§ ⚑ DECIDED 2026-10-26).

### ⚑ Row actions only on hover (UX-row-actions-hover-only) — **SHIPPED 2026-11-01**
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** rename, favorite, duplicate and delete appear only on hover; endpoints have no *Rename* item or double-click rename. Owner preference 17 vs preference 5 (no hover-icon clutter). **Options:** A (recommended) the "…" always visible on the active row and on keyboard focus, plus *Rename* and double-click rename; B a faint "…" on every row. **Size:** S. **Decided 2026-10-26: A** (§ ⚑ DECIDED 2026-10-26).

### ⚑ "Project" variables are copies in each environment (UX-project-variable-copies) — **SHIPPED 2026-11-02**
**Found:** 2026-10-22 by `/ux-audit tasks`. **Problem:** the Project tab's *Add Variable* copies the value into each environment ("added to 2 environments") and then doesn't list it; testers expected one project-wide value. **Options:** A (recommended) the Project tab manages real project-scope variables (`project_variables`, already resolved below environments); B keep copies and show them as one row with per-environment values. **Size:** M. **Decided 2026-10-26: A, with the user's additions** (§ ⚑ DECIDED 2026-10-26).

---

## ⚑ Promoted 2026-11-14 (proposed 2026-11-12): Fable full-product UX audit

A senior UX and product agent (the Fable 5.2 audit agent) walked the whole product live on 2026-11-11/12, as an owner and as a view-only member, in dark and light, at 1440, 1100, 800 and 480 pixels wide. Its report ([report](audits/2026-11-12-fable-ux-audit/report.md), 54 findings numbered A-01 to A-54, a wordiness inventory, a Postman-parity list, a build order and eight owner questions) is the source of every entry below. Nothing here is promoted; the owner promotes (`docs/product/priorities.md`, rows F1 onward). Ranking and build order are in `priorities.md`; the *Waiting on the owner* list there holds the eight questions with a recommendation each.

**How the findings became entries.** One entry per finding, except: near-duplicates are merged (A-03 with A-04, A-02 with A-26, A-27 with A-28), and findings that restate an entry already in the **UX Audit Queue** below are not duplicated: they are listed in *Extended entries* at the end of this section with what the audit adds, and the existing row is the one to build. The finding number is kept in each entry so the report can be read beside it.

**Rule for every wordiness entry** (owner preference 23, review rule `UI-13`): a note, hint, banner or help paragraph becomes an icon, one to three words, or a tooltip. Never replace a long sentence with a shorter sentence on screen. Tooltips must be reachable by keyboard focus too (a focusable trigger), and anything that explains a state a screen-reader user needs keeps an accessible name or description. Copy that tests match by text (`getByText`) will break: update the tests with the copy.

**Common Brief for the copy-and-layout entries marked "free-agent-ready"** (a weak model can build them from a plan): touch only the files named; follow the five frontend states in `docs/rules/testing.md`; run `scripts/verify.sh --fix`; update the matching `docs/handbook/` page and `docs/product/features.md` line in the same commit (Rule 11); live-check in light and dark.

### UX-run-view-editor-space The request editor gets the room; the response area starts as one thin row
**Status:** **Shipped 2026-11-15** (`3d8f5cd3`, night run). ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-01), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** M. **Owner question:** 2 (recommended: yes).
**Problem:** the top part of the Run view (summary card, address bar, notes, tabs, editor) is fixed at 40% of the height (`REQUEST_PANE_DEFAULT_HEIGHT = '40%'` in `lib/store.ts`) and the strips above the editor eat most of it. An 18-field body shows 3 rows at 1440 wide, 1.5 rows at 1100 wide with the Variables panel open and none at 800 wide, while "No response yet" fills the other 60%.
**Recommended shape:** before the first Send the response area is one thin row (*Response · nothing sent yet*) and the editor takes the rest. After a Send the split is 50/50, measured from below the address bar. The editor never goes under about 5 rows (180px). Double-click on the divider resets it. Postman keeps the response collapsed until there is one.
**Brief.** Files: `lib/store.ts` (`REQUEST_PANE_DEFAULT_HEIGHT` and the stored divider height), `features/request/components/RequestPanel.tsx`, `features/request/components/ScratchpadPanel.tsx` (it has its own copy of the divider code), `components/response/ResponseViewer.tsx`. Builds on the shipped response-fills-space work. Tests: jsdom has no layout, so assert the class or height value chosen before and after a Send; prove the real sizes with a Playwright release-gate check at 1440, 1100 and 800 wide. Traps: a divider height the user dragged must win over the default; full-screen response mode shares these panels; build in the Run view shell order (see `priorities.md`).

### UX-response-header-one-row One row of controls above the response body, and the contract question becomes a small button
**Status:** **SHIPPED 2026-11-15** (BUNDLE-response-header, `a114c584`): one row; the called-URL line stays above it; in a narrow pane the status text shortens and Get new token / Full screen become icons; in full screen the Save as Resource icon shows even with no Resource linked. **Design approved by the owner 2026-11-14:** search as an icon (opens on click or Ctrl+F while the response has focus), not an always-visible box. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-02 and A-26, merged), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** M.
**Problem:** five rows of controls sit before the first line of the body (about 190px): *RESPONSE / Save as Example / Full screen*; *Save this response shape as your contract? / Save as Resource*; *200 OK 123 ms 2.4 KB* with three icons; *Body / Headers (8) / Raw / Pretty*; a full-width *Search response…* box. A normal view shows about 10 lines of JSON. The same stack appears in full screen and in the History tab.
**Recommended shape:** one row: `Body  Headers 8   200 OK · 123 ms · 2.4 KB   Raw|Pretty [search] [expand] [collapse] [copy] [save example] [full screen]`. Search is an icon that opens the box (Ctrl+F while the response has focus). The contract question row is removed; where the summary card says *None linked* a small button **Use this response** appears, with the old sentence as its tooltip.
**Brief.** Files: `components/response/ResponseViewer.tsx`, `ResponseBodyView.tsx`, `FullScreenControls.tsx`, `features/request/components/RequestPanel.tsx`, `components/workspace/EndpointSummaryCard.tsx`. Same files as `UX-response-tools-gap`; build one after the other. Traps: every icon-only button needs an accessible name and tooltip; Ctrl+F must not steal the browser's find when focus is elsewhere; the Save-as-Resource nudge is hidden for members who cannot edit and where a sync overwrites the Resource (shipped behaviour, keep it); the response tree and its tests match several of the current labels.

### UX-one-project-sidebar One project at a time in the sidebar, with Endpoints, Resources and Workflows together
**SHIPPED 2026-12-02** (`636fcc71`; drop at the next ranking).
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-03 and A-04, merged), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** L.
**Problem:** several projects can be open at once, tabs from different projects sit side by side with no project mark, and the environment picker follows the selected project, not the tab on screen: the audit looked at a request whose environment was "development" under a top bar that said "No Environment", so a Send can go out with the wrong environment in mind. The selected project's Resources and Workflows sit at the very bottom, below every other project (in a 40-folder project, below 40 folders and three other project names), with nothing saying whose they are.
**Recommended shape:** the sidebar header becomes a project switcher (`[P] PMS Sync Check v (gear)`) and the tree shows only that project: Endpoints, Resources and Workflows are three sections of it. Clicking a tab that belongs to another project switches the sidebar and the top bar to that project. A tab from a project other than the current one carries that project's coloured letter. Sketch in the report, A-03.
**Open:** question 1 (one project at a time? recommended: yes). Without the owner's yes, the smaller fallback is to move Resources and Workflows inside the selected project's block (`UX-workflow-sidebar-reach` covers the distance only).
**Brief (only after the owner says yes).** Files: `features/projects/components/ProjectPanel.tsx`, `ProjectNavItem.tsx`, `pages/WorkspacePage.tsx`, `components/workspace/TabBar.tsx`, `TopBar.tsx`, `lib/store.ts`, `features/scenarios/components/ScenarioSuitePanel.tsx`, `features/resources/`. Traps: the selected environment is per account and per project (ENV-01), so switching project must switch it as well; tabs restored after a reload (`UX-restore-tabs-after-reload`) and this entry both change the tab model, so build them in the order `priorities.md` gives; a project the member can open but not edit must still appear in the switcher.

### UX-sidebar-full-names Endpoint and folder names use the whole sidebar row
**Status:** shipped 2026-11-13 — Let sidebar names use the full row width. **Found:** by the Fable audit (A-05), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** S.
**Problem:** folder rows start 65px from the left and stop about 45px before the right edge (kept for hover buttons), leaving about 110px for a name: *Cash Register Ac…*, *POST Store a newly cre…*, and two rows that both read *PATCH Invoices change…*.
**Recommended shape:** indent 12px per level from 8px. The name gets the full row; the **…** button overlays the end of the row only on hover or when the row is selected; the full name is in a tooltip.
**Brief.** Files: `features/endpoints/components/EndpointRow.tsx`, `features/folders/components/FolderRow.tsx`, `FolderTreePanel.tsx`. Tests: the row renders the full name as one text node; the **…** button stays reachable by keyboard (focus shows it). Traps: owner preference 17 says every capability keeps a visible way in, and shipped `UX-row-actions-hover-only` keeps **…** always visible on the open row, so keep that; drag-and-drop handles and the favourite star share the row.

### UX-new-request-tab-plus A "+" after the last tab starts a new request
**✅ Rest SHIPPED 2026-12-22** (`UX-new-request-tab-plus-rest`, `cbbb3af8`): `Alt+N` (not Alt+T) and several quick-request tabs. Nothing is left open.
**Status:** first slice **SHIPPED 2026-11-19** (`7db11c82`, via `BUNDLE-tabs`): a **+** opens one quick-request tab; a keyboard shortcut (Alt+T, to be checked against owner preference 6, keys browsers don't reserve; Firefox uses Alt+T for its Tools menu) and several tabs at once are still open. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-07), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** S (one such tab) to M (several at once).
**Problem:** the quick-request tab (called "Scratchpad") can be opened only from the empty screen (the link *Or send a quick request*, visible only when no tab is open) or from the cURL import's **Run Only**. There is no button, shortcut or command otherwise, so a Postman user's reflex of pressing "+" does nothing.
**Recommended shape:** a **+** after the last tab opens a quick request with the cursor in the address field. Shortcut Alt+T, and **New request** in Search everywhere. Owner question 4 asks whether the tab should be renamed **New request** (see `UX-quick-request-tab-gaps`).
**Brief.** Files: `components/workspace/TabBar.tsx`, `pages/WorkspacePage.tsx` (`openScratchpad` is called only here and in `CurlImportDialog.tsx`), `lib/store.ts`, `components/workspace/CommandPalette.tsx`. Traps: the store allows one quick-request tab today, so several tabs means a store change (keep the first slice to one tab: pressing + again focuses it); Alt+T must be checked against owner preference 6 (keys browsers do not reserve) and added to the shortcut list (`UX-postman-shortcut-map`).

### UX-send-empty-address Send with an empty address does nothing harmful
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-09), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.**
**Problem:** in a quick-request tab, Send with nothing typed shows a red *Request Failed — The url field is required.* and each press adds a *GET ERR* row with no address to *All requests* in History.
**Recommended shape:** with an empty address, Send focuses and outlines the address field and records nothing.
**Brief.** Files: `features/request/components/ScratchpadPanel.tsx`, `lib/requestDispatcher.ts`. Tests: Send with an empty address makes no request (MSW sees none), writes no history row, focuses the field. Trap: the project-less path posts through the proxy, so the check must run before the dispatcher call; the Run view's endpoint tabs already require an address, so confirm they are unaffected.

### UX-history-tab-environment-label A History tab names the environment that is really selected
**Status:** shipped 2026-11-13 — "Name the selected environment on a History tab, not Production" (1a702cab). **Found:** by the Fable audit (A-10), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** S.
**Problem:** beside *As recorded / Current environment* a History tab prints the environment the address "belongs to". When all environments share one address (a project whose base URL is set once), it picks *production*, in red, though *development* is selected: it reads as a production warning on a harmless send (owner preference 11 wants production guarded, not falsely flagged).
**Recommended shape:** if the selected environment's address matches the request address, show that environment. If several match and none is selected, show nothing. Red *production* only when production is the single match.
**Brief.** Files: `features/request/components/RequestPanel.tsx` (around line 663, where the label is fed), `lib/historySettings.ts`, `components/journal/HistorySendMode.tsx`. Tests: three cases (selected environment matches; several match and none selected; production is the only match). Reproduce first with a project whose environments share one base URL. Trap: the production confirmation before Send must keep keying off the real address match, not the label.

### UX-history-row-fills-space An opened History row reads the response in the same tree as the Run view and fills the area
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-11), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** M. **Owner question:** 6 (shared with `UX-readable-json-matches-tree`; recommended: yes).
**Problem:** clicking a History row shows its response in a box about 120px tall (5 lines) with 350px of empty space under it, drawn as label-and-value pairs, not the Run view's JSON tree.
**Recommended shape:** the request details collapse to one line (*> request · 3 headers*); the response takes all remaining height and uses the same tree as the Run view; **Open in new tab** and **Load into Run** stay on the row's header line.
**Brief.** Files: `components/journal/RequestJournal.tsx`, `JournalRow.tsx`. Copy: the response area of the History tab (shipped). Owner preference 22 (a results area uses all the space it is given). Traps: masked values must stay masked in the tree; rows are in a list, so the filled height applies to the opened row only.

### UX-empty-screen-dead-cards No card on the empty screen does nothing
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-12), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** S. **Free-agent-ready.**
**Problem:** in a project with no tab open, a view-only member clicking **New Endpoint** gets no dialog and no message; for everyone the **Import** card is not a button, only a paragraph pointing at *Import in the top bar*.
**Recommended shape:** view-only members see **Send a quick request** and **Run a workflow** instead (owner preference 9: everyone can use everything, editing is the only gate). For editors the **Import** card opens the import dialog. (The import part overlaps `UX-postman-first-run-import`, which this settles.)
**Brief.** File: `pages/WorkspacePage.tsx`. Tests: view-only member sees the two other cards and no dead card; the Import card opens the dialog; editors keep **New Endpoint**. Words follow `UX-empty-states-pattern`.

### UX-new-endpoint-fewer-fields New Endpoint asks for method, path and name first
**Status:** **Shipped 2026-11-15** (`72aa4a7b`, salvaged by hand from `lane/ux-new-endpoint-fewer-fiel`): New Endpoint shows method, path and name; the other fields sit behind More options. **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-13), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.**
**Problem:** the dialog asks for eight things before anything can be sent: Name, Method, Path, Description, Authentication, Response Resource, Request Schema (DTO) with a help sentence, Folder.
**Recommended shape:** show `[GET v] [/users/{{id}}]` and *Name (optional)*; the other five go behind a closed **More options**; the schema's help sentence becomes a tooltip on its label. Zero-setup default (owner preference 18).
**Brief.** File: `features/endpoints/components/EndpointFormModal.tsx` (also used to edit; keep the edit dialog fully open or remember the choice). Tests: create with only method and path; the closed section opens and its fields are submitted; validation errors on a hidden field open the section.

### UX-base-url-popover-field The "No base URL" chip opens a field, not a paragraph
**Status:** **Design approved by the owner 2026-11-14:** both parts: the field and Save inside the popup, and the offer to keep a typed https:// host as the project's base URL. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-14), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** M.
**Problem:** the amber chip opens two sentences and a link *Set a Base URL in Project Settings*: to type a host the user leaves the request, opens Settings, types, saves and comes back.
**Recommended shape:** the popup is a field, `Base URL [https://api.example.com] Save`, plus one link **Send as typed**. When a user types a full `https://…` address in a project that has no base URL, offer *Use https://host for this project*.
**Brief.** File: `features/request/components/URLBar.tsx`. Traps: the base URL may be per environment (`UX-postman-env-base-url`, shipped), so say which environment the field saves to; members without edit rights get no Save, only **Send as typed**; same chip is removed in the quick-request tab by `UX-scratchpad-no-base-url-chip`.

### UX-settings-auth-words Project Settings → Auth stops being a wall of text
**Status:** shipped 2026-11-13 — "Cut Project Settings -> Auth to short labels, tooltips and closed sections" (e1ff8b97). **Found:** by the Fable audit (A-15), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** M.
**Problem:** 379 words. Two opening paragraphs (about 150 words) explain areas and logins; each login then shows the full *Login Token Automation* form, always open, with two more paragraphs and three help sentences.
**Recommended shape:** a heading *Logins (i)* with one tooltip; each login is one closed row (`Admin  Bearer · logs in at /login  [edit] [delete]`); inside, *Log in automatically (i)* is a closed section with its help in tooltips on the field labels (*Username*, *Token variable*); the *Existing Endpoints* paragraph becomes a button **Reassign endpoint auth…** with a tooltip. Exact before and after text: report section 3, rows "Settings Auth".
**Brief.** Files: `features/projects/components/tabs/AuthTab.tsx`, `features/variables/components/LoginTokenAutomationSection.tsx`, `components/workspace/AreaLoginGroup.tsx`. Traps: the automation summary and *Log in now* are used by `UX-token-pointer-when-configured`; tests for the Auth tab match many sentences; first-hour friction (owner preference 18): closed sections must open by themselves when the login has an error.

### UX-settings-overview-words Settings → Overview: short hints, and the bulk remove tool moves out of sight
**Status:** shipped 2026-11-13. **Found:** by the Fable audit (A-16), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.** Extended `UX-export-help-wall` and `UX-export-findability`; both are shipped with it (see below).
**Problem:** a 45-word hint under Base URL; about 150 words under Export; between them *Remove string from all endpoints*, a bulk edit of every endpoint, on the first page a newcomer opens.
**Recommended shape:** Base URL hint becomes the placeholder (`https://api.example.com or {{apiHost}}`). Export is one line per switch (**Include values**, **Include credentials**) with the detail behind a closed **What is included?**. The remove-string tool moves to a closed **Maintenance** group at the bottom. **Export** also appears in the top bar's Import menu (this is `UX-export-findability`).
**Brief.** Files: `features/projects/components/tabs/OverviewTab.tsx`, `ExportPostmanSection.tsx`, `features/endpoints/components/BulkRemoveEndpointString.tsx`. Traps: the export switches' meaning is covered by `UX-export-roundtrip` tests; keep their default values.

### UX-settings-integrations-words Settings → Integrations opens with one line, and a stale note is checked
**Status:** **Shipped 2026-11-15 (night run, `6a38459c`):** the intro is one line with an info icon and a **How it works** button; Personal codes reads *Push your local work as you.*; the key placeholder is `key, e.g. pms`; the stale dry-run note was out of date (private local environments exist) and is deleted, with `"dry_run": true` removed from the sample push request. *(Earlier status:)* **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-17), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.**
**Problem:** a 95-word explanation of Source Sync comes before the list. The *Personal codes* paragraph ends "…send `"dry_run": true`, since private local environments aren't available yet", while CLAUDE.md lists private local environments as settled scope: the note may be out of date.
**Recommended shape:** *Your backend pushes its OpenAPI contract here. (i)* with a **How it works** link; personal codes: *Push your local work as you. (i)*; the key field uses a placeholder (`key, e.g. pms`). Check whether the dry-run note is still true (`docs/source-sync.md`, ADR 037) and delete it if not.
**Brief.** File: `features/projects/components/tabs/IntegrationsTab.tsx`. Docs: the Integrations page of the handbook.

### UX-settings-members-legend Members: the role legend moves into the role menu
**Status:** shipped 2026-11-13 — the legend sits behind a "Roles" info icon (41c46e45). **Found:** by the Fable audit (A-18), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.**
**Problem:** a five-line legend of role sentences sits above a one-row list.
**Recommended shape:** remove the legend; each role's sentence is the second line of its option in the role menu and a tooltip on the role badge.
**Brief.** File: `features/projects/components/tabs/MembersTab.tsx`. Trap: permission grain stays "may edit this project" (ADR 025), so the sentences must not promise finer roles.

### UX-workflow-editor-compact The Workflow editor: closed steps, small tabs, no repeated prose
**Status:** **All three parts shipped (slice 1 2026-11-13; slices 2 and 3 on 2026-11-15, night run, `b3992bda`):** shorter labels and tooltips with the example once, Save and Create pinned top right with Ctrl/Cmd+S, and Create opens the Workflow in Run; this also finishes `UX-workflow-editor-scale`, `UX-workflow-helper-prose-repeated` and `UX-workflow-delay-copy-wrong`. *(Earlier status:)* **Design approved by the owner 2026-11-14:** all three remaining parts: shorter labels and tooltips with the example once, Save pinned top right with Ctrl+S, and Create opens the Workflow in Run. ⚑ promoted 2026-11-14; slice 1 of 3 shipped 2026-11-13 (closed steps and small tabs, 54811b3b, 59d3367d); the copy slice and the Save and Create slice remain. **Found:** by the Fable audit (A-19), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** L. **Absorbs** `UX-workflow-editor-scale`, `UX-workflow-helper-prose-repeated` and `UX-workflow-delay-copy-wrong`: build them as this one slice.
**Problem:** the wordiest and longest screen in the app. Seven steps are 5,714px and 1,354 words. Every step is fully open and repeats *(optional)* six times, two checkbox sentences, two explanation lines and a 45-word example paragraph. *Delay (ms): Wait before each thread starts* is wrong (it is a pause between steps). After **Create** the screen stays on the form instead of going to Run.
**Recommended shape:** steps closed by default, one row each (`6 POST Charge the cart  ×5  2 checks >`). An open step uses small tabs **Request · Checks · Extract · Options**. Drop every *(optional)*. Labels *Threads* and *Pause between steps (ms)*; checkboxes **Continue on failure** and **Skip** with tooltips; *Each thread (i)* and *Whole batch (i)* with the example once, in the *Whole batch* tooltip. **Save** pinned top right with Ctrl+S. **Create** then goes to Run. Exact text: report section 3, rows "Workflow editor". Sketch: report A-19.
**Brief.** Files: `features/scenarios/components/ScenarioSuiteEditView.tsx`, `ScenarioStepCard.tsx`, `StepAssertionsEditor.tsx`. Traps: keyboard reorder of steps (`UX-workflow-reorder-keyboard`, shipped) and the narrow-width layout (`UX-workflow-editor-narrow-collapse`, shipped) must keep working; focus handling when a step opens or is removed (`UX-workflow-a11y-focus-names`); build before `UX-workflow-run-view-scan` extension and the other `features/scenarios/` entries. Break it into slices: closed steps and tabs first, copy second, Save and Create flow third.

### UX-variables-panel-words The Variables panel stops explaining itself in paragraphs
**Status:** **SHIPPED 2026-11-15** (BUNDLE-variables-panel, `626f67f9`): **Only you** with the detail in a tooltip (also as screen-reader text), **My values for this project** with **None yet**, the Shortcuts line gone. **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-21), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.**
**Problem:** the Global tab, the overrides section and the Project tab each open with a sentence or three, and a *Shortcuts:* line repeats what the `{{` autocomplete already offers.
**Recommended shape:** a lock icon and *Only you* beside the Global heading (tooltip: private to your account, synced between web and desktop; teammates never see these); overrides heading *My values for this project (i)* with empty state *None yet*; delete the *Shortcuts:* line; the Project tab sentence moves to the existing **i** icon. Exact text: report section 3, rows "Variables".
**Brief.** File: `features/variables/components/GlobalVariablesPanel.tsx` (1700+ lines; `EXTRACT-ENV-VARIABLES-COMPONENT` should land first so the diff is small). Owner preference 17: an override still needs a visible add control, keep **Override a shared variable**.

### UX-environment-row-controls Environment rows: click opens, rename and delete live in a menu
**Status:** **SHIPPED 2026-11-15** (BUNDLE-variables-panel, `626f67f9`): click opens, rename by double-click, F2 or **Rename** in the **…** menu (focus returns to the **…** button after a rename), **Delete** in the menu, **active** and **PROD** labels. **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-22), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. After `EXTRACT-ENV-VARIABLES-COMPONENT`.
**Problem:** in the Project tab the circle (select), arrow (open) and **x** (delete the whole environment) have no tooltips, and the name is an always-live text field, so clicking it to open the environment puts a cursor in the name. Delete does ask to confirm.
**Recommended shape:** clicking the row opens it; rename by double-click or from a **…** menu that also holds **Delete**; the circle gets a tooltip and the selected row says *active* (production shows *PROD*).
**Brief.** Files: `GlobalVariablesPanel.tsx` or, after the split, the extracted environment component. Traps: delete keeps its confirmation (owner preference 11); keyboard rename needs F2 or the menu.

### UX-compare-dialog-layout Compare Environments: the reveal button no longer touches the close button
**Status:** shipped 2026-11-13 — "Give the Compare dialog room beside Close and show long values in full" (aa9f61d1). **Found:** by the Fable audit (A-23), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.**
**Problem:** *Reveal secret values* sits against the dialog's close button, and long values are cut with no way to read them.
**Recommended shape:** right padding; the full value in a tooltip; the dialog up to 90% of the window.
**Brief.** File: `features/variables/components/EnvironmentComparisonDialog.tsx`. Trap: secret values stay masked in the tooltip until revealed (owner preference 10).

### UX-contract-empty-state-words The Contract tab greets a new endpoint with two buttons, not a lesson
**Status:** **Shipped 2026-11-15** (`aae0843c`, night run, together with `UX-contract-empty-state-synced`). **Design approved by the owner 2026-11-14:** as recommended, with the synced wording of UX-contract-empty-state-synced. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-24), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.** Related: `UX-contract-empty-state-synced` (the synced case; build together).
**Problem:** about 60 words (*Contracts catch bad requests and drifted responses automatically…* plus a paragraph and a sample code box) before any action.
**Recommended shape:** heading *No contract yet*; two buttons named for what they do, **Build from the request body** and **Build from the last response**; one **What is a contract?** link; remove the sample code box. View-only members: a lock icon and *View only* with the old sentence as tooltip.
**Brief.** File: `features/dtos/components/ContractView.tsx`. Trap: a synced endpoint's wording is the other entry's.

### UX-synced-run-view-words Synced endpoints lose the sentence banner and the jargon on the Run view
**Status:** **Design approved by the owner 2026-11-14:** as recommended. Owner's note: *"Make sure when hovering over 'synced' it shows the full details we omitted"*: the **Synced** chip's tooltip names the source (From OpenAPI) and the environment, and the lock's tooltip keeps the full Not-saved sentence. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-25), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S–M.
**Problem:** (a) a full-width line *Not saved: managed by sync. A method or path you change here is used by Send only.*; (b) *Single object, not under data* under the resource name; (c) chips *From OpenAPI* and *production* with no hint what *production* means there; (d) an extra row *Not yet validated*.
**Recommended shape:** (a) a lock icon inside the address bar with the sentence as tooltip (owner preference 2 still holds: the lock says why it is not kept); (b) removed from the Run view; (c) one chip **Synced** with a tooltip; (d) a grey shield icon in the Response Resource column. Sketch: report A-25.
**Brief.** Files: `features/request/components/NotSavedHint.tsx`, `URLBar.tsx`, `components/workspace/EndpointSummaryCard.tsx`, `features/endpoints/components/EndpointSourceBadges.tsx`, `EndpointEnvironmentBadges.tsx`; update the health-line rule in `docs/rules/postman-ui.md` in the same slice (a constraint document: reviewer required). Traps: same files as the Run view shell group; the chip text is matched by tests and by the handbook's synced-project page.

### UX-response-search-and-raw Response search keeps the tree and counts matches; Raw can be searched and wrapped — **SHIPPED 2026-11-16** (`88398df4`; Wrap and Text mode not built, Raw already wraps)
**Status:** **Design approved by the owner 2026-11-14:** "Only matches" starts off (matches shown in the full tree first). ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-27 and A-28, merged), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** M. Part of `UX-response-tools-gap` (the rest of it, save to file, cookies and timing, stays there).
**Problem:** searching "Sync" leaves only the matching line (its id and sibling fields are hidden), with no match count and no next or previous. **Raw** is one unbroken line with no search.
**Recommended shape:** keep the tree, highlight matches, show *1 of 3* with arrows, scroll to the match; **Only matches** as a toggle. In Raw: search, a **Wrap** toggle, and check that selecting lines in the tree copies valid JSON (if it does not, add a formatted plain **Text** mode).
**Brief.** File: `components/response/ResponseBodyView.tsx`. Traps: the `<mark>` highlighting trap in `frontend/CLAUDE.md`; a 3,000-row response, so measure before adding anything clever (Rule 9); same file as `UX-response-header-one-row`, build after it.

### UX-response-hover-icons One copy icon, one distinct "save as variable" icon on a response line
**Status:** SHIPPED 2026-11-19 (`7d265d5f`, BUNDLE-response-body). Was: ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-29), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.**
**Problem:** hovering a response line shows two identical copy pictures (value, path) and a `{}`, about 10px each.
**Recommended shape:** one copy icon (value; a small menu holds **Copy path**) and one distinct **save as variable** icon, 12 to 14px.
**Brief.** Files: `components/response/ResponseBodyView.tsx`, `components/response/UseAsVariableButton.tsx`. Traps: the keyboard path (rows are tab stops, `UX-response-tree-roving-focus` is queued); accessible names stay *Copy value*, *Copy JSON path*, *Use as variable*.

### UX-response-denser-lines Response lines are 19px, not 24px
**Status:** SHIPPED 2026-11-19 (`7d265d5f`, BUNDLE-response-body). Was: ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-30), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready** once approved.
**Problem:** 24px per line; a full-screen response at 900px high shows 25 lines where Postman shows about 35.
**Recommended shape:** 18 to 20px lines (recommended: about 19px, about 30% more lines).
**Brief.** File: `components/response/ResponseBodyView.tsx`. Check `DESIGN.md` density rules and the row's hover buttons still fit; live-check both themes.

### UX-new-post-opens-unsaved A brand-new POST endpoint does not open as "Unsaved"
**Status:** **SHIPPED 2026-11-19** (`9e64ffd8`): the cause was the Body Form's first fill from the request schema's fields (the saved endpoint has no body), not the body mode; that fill now counts as the saved body. Was: ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-32), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S.
**Problem:** New Endpoint → POST → **Create** opens a tab that says *Unsaved* with a **Save** button before anything is touched; closing it asks to save. (`UX-phantom-unsaved` fixed another cause: a compact JSON body compared as text.)
**Recommended shape:** the first draft equals the saved endpoint for POST. Likely cause: the default body or body mode is applied to the draft but not to the saved row.
**Brief.** Reproduce first (`bug-fix` skill). Files: `lib/store.ts`, `lib/serializeBody.ts`. Rule 14: any fix must go through `defaultBodyMode()`, never hard-code `'raw'`. Test: create a POST endpoint, assert the tab is clean.

### UX-pasted-token-warning A token pasted into the Auth tab warns that the whole team can read it
**Status:** **SHIPPED 2026-11-19** (`b3af419f`): a literal Bearer token or Basic password is masked with an amber key and **Move to my variable** (own override for the selected environment; `{{bearer_token}}` / `{{basic_password}}`); never blocks; History's own-token fields are unchanged. Follow-up proposed: `UX-shared-auth-variable-only-author-has`. Was: ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-33), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** M. Related: `UX-workflow-shared-literal-token` (the Workflow side).
**Problem:** a bearer token pasted into the Auth tab is shown in clear, saved on the shared endpoint for everyone, and copied into a Workflow step built from that endpoint. Owner preferences 8 (personal never leaks into shared) and 10 (secrets are masked).
**Recommended shape (recommended by the audit; never blocks):** when the field holds a literal secret-looking value, an amber key icon with the tooltip *Everyone on this project can read this* and one click **Move to my variable**; the field is masked by default with an eye icon.
**Brief.** Files: `features/request/components/AuthPanel.tsx`, `features/scenarios/components/StepAuthFields.tsx`. Reuse `looksSecretLike` (`lib/secretVariables.ts`, used by the variable chip popover). Traps: members without edit rights write to their own override, not the endpoint; the variable name chosen for **Move to my variable** must not collide with an existing one.

### UX-401-add-auth-button A 401 with no auth sent offers "Add auth"
**Status:** **SHIPPED 2026-11-15** (BUNDLE-response-header, `a114c584`): the amber key opens the Auth tab (inside the side menu in full screen), also from a History tab; a hand-written Authorization header counts as auth and offers nothing. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-34), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S.
**Problem:** a 401 while the request sends no auth (*None · inherited*) gives no next step.
**Recommended shape:** a small amber key button **Add auth** beside the status opens the Auth tab.
**Brief.** Files: `components/response/ResponseViewer.tsx`, `features/request/components/RequestPanel.tsx`. Trap: owner preference 25 (a replayed request must be able to authenticate): the same button must work in a History tab; the active login switcher is the other fix for inherited auth.

### UX-quick-request-tab-gaps The quick-request tab gets Auth, always-visible Save and plain names
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-35), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** M. Extends `UX-scratchpad-no-base-url-chip` and `UX-scratchpad-no-project-404s` (build them in this slice).
**Problem:** (a) no Auth tab; (b) **Save as Endpoint…** appears only after a response (`ScratchpadPanel.tsx` line 164); (c) an amber *No base URL* chip though full addresses are expected; (d) two `>_` icons side by side; (e) the header *Scratchpad — not saved*, a name the owner did not understand; (f) 404 errors in the console on open.
**Recommended shape:** add an Auth tab (never saved); always show **Save**; remove the chip; merge the two icons into one cURL menu; rename the tab **New request** and drop the *— not saved* row; stop the 404s.
**Brief.** Files: `features/request/components/ScratchpadPanel.tsx`, `ScratchpadEditors.tsx`, `components/workspace/TabBar.tsx`. Build after `UX-new-request-tab-plus`. Owner preference 26: say "quick request" in docs before the old name. Docs: handbook page and feature guide for the renamed tab.

### UX-network-error-short "Could not connect" is a heading and two short lines
**Status:** **Shipped 2026-11-15 (night run, `0a1372fc`):** in the browser build a request that cannot connect shows the heading **Could not connect** with two muted lines, **Server unreachable** and **Blocked by the browser (CORS)**, each with an info tooltip; the desktop app keeps its host-naming message. *(Earlier status:)* **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-36), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.**
**Problem:** a 40-word paragraph (*the server may be unreachable, or blocking cross-origin requests (CORS), a browser-only restriction Postboy's desktop app doesn't hit…*).
**Recommended shape:** heading *Could not connect*; two lines, *Server unreachable* and *Blocked by the browser (CORS)*, each with an **i** tooltip; never mention CORS in the desktop app.
**Brief.** Files: `lib/requestDispatcher.ts`, `components/response/ResponseViewer.tsx`. Trap: the desktop-app check is `window.electronAPI`, which `describeConnectionFailure` in `lib/requestDispatcher.ts` already takes; do not guess from the user agent.

### UX-search-everywhere-commands Search everywhere finds commands and ranks the open project first
**Status:** **Shipped 2026-11-15** (`3283f51a`, with the Mac text-field follow-up `19c37f35`, together with `UX-search-word-order` and `UX-postman-shortcut-map`): the commands New request, New endpoint, New folder, Project settings, Open variables and Log out (shown only where they can act), words in any order with the open project first, the footer `↑↓ move · Enter open`, and the shortcut list with an **In Postman** column and the keys Alt+Shift+E, F, 1–4 and [ ]. Switch login was already there. **Design approved by the owner 2026-11-14:** all three parts: the new commands, the open project first with words in any order, and a shortcut list with a Postman column (UX-postman-shortcut-map). ⚑ promoted 2026-11-14; the Import and Export commands shipped 2026-11-14 (60e5f30b). **Found:** by the Fable audit (A-37), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** M. Extends `UX-search-word-order` and `UX-palette-focus`.
**Problem:** typing "import", "export", "settings" or "quick" finds no command; other projects' results come before the open project's; "cancel invoices" and "POST invoices" find nothing though *Invoices cancel* exists; the footer is a 25-word sentence.
**Recommended shape:** add commands (New request, New endpoint, New folder, Import, Export project, Project settings, Open variables, Switch login, Log out); current project first; words in any order, method included; footer `↑↓ move · Enter open`.
**Brief.** Files: `components/workspace/CommandPalette.tsx`, `features/endpoints/components/GlobalSearchResults.tsx`. Build after `UX-new-request-tab-plus` (it adds the New request command). Trap: the Switch login command only appears when the project has more than one login.

### UX-sidebar-filter-visible The sidebar filter is a visible box
**Status:** shipped 2026-11-13 — "Show the sidebar filter box under Endpoints" (13a5efec, 99774a4b). **Found:** by the Fable audit (A-38), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.**
**Problem:** the filter hides behind a small magnifier icon; Postman users look for a search box.
**Recommended shape:** a one-line box `Filter  Ctrl+K` above the tree and a `Search  Shift Shift` field in the top bar.
**Brief.** Files: `features/endpoints/components/EndpointPanel.tsx`, `components/workspace/TopBar.tsx`. Traps: `UX-sidebar-filter-enter-collapses` shares the filter's keyboard path; the top-bar field is a trigger for the palette, not a second search.

### UX-project-row-menu A project row has a "…" and right-click menu instead of a bare trash icon
**SHIPPED 2026-11-24** (`e20f059c`, via `BUNDLE-sidebar-menus`).
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-40), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.**
**Problem:** a project row has no right-click menu, and its delete icon sits beside the gear.
**Recommended shape:** a **…** and right-click menu: Settings, Rename, Export, Delete; remove the bare trash icon.
**Brief.** File: `features/projects/components/ProjectNavItem.tsx`. Copy the endpoint row's menu (`EndpointRow.tsx`). Delete keeps its confirmation.

### UX-endpoint-menu-edit-rename The endpoint menu says "Details…" below "Rename"
**SHIPPED 2026-11-24** (`e20f059c`, via `BUNDLE-sidebar-menus`; the Details… hover icon is a sliders icon so it is not mistaken for the Rename pencil).
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-41), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.** Related: `UX-endpoint-rename-icon-f2`.
**Problem:** the menu offers both **Edit** and **Rename**.
**Recommended shape:** rename **Edit** to **Details…** and place it below **Rename**.
**Brief.** File: `features/endpoints/components/EndpointRow.tsx`. Handbook screenshots/text that name **Edit** change in the same commit.

### UX-one-settings-tab-per-project Project Settings opens once per project, titled with the project
**Status:** **SHIPPED 2026-11-19** (`7db11c82`, via `BUNDLE-tabs`): the tab is always the gear plus the project's name ("Project Settings" only while the project list loads); one settings tab per project already held. Was: ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-42), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S.
**Problem:** Project Settings can open twice (two tabs both titled *Project Settings*), and the tab title does not always name the project.
**Recommended shape:** one settings tab per project; the title is always the gear plus the project name.
**Brief.** Files: `lib/store.ts`, `components/workspace/TabBar.tsx`, `features/projects/components/ProjectSettingsView.tsx`. Same files as the sidebar-and-tabs group.

### UX-restore-tabs-after-reload Open tabs and the last project come back after a reload or a new sign-in
**SHIPPED 2026-11-25** (`b82ec14d`): unsaved endpoint drafts (secrets blanked) and the last project, per person and browser; logging out asks only for unsaved Workflow tabs. Workflow, History and Example tabs are not restored (follow-ups proposed as `UX-restore-workflow-tabs` and `UX-no-leave-prompt-for-endpoint-drafts`).
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-43), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** M. Split out of `UX-tabs-postman-gestures`.
**Problem:** endpoint and Workflow tabs are lost on reload (settings tabs survive), and after sign-in nothing is selected under the text *pick up where you left off*.
**Recommended shape:** remember, per person and browser, the last project, the open tabs and the active one; keep unsaved drafts too.
**Brief.** Files: `lib/store.ts`, `pages/WorkspacePage.tsx`. Traps: a History tab points at a row that may be pruned (say *This History row is no longer available*, see `UX-history-open-in-tab`); draft values must never include secrets in clear (owner preference 10; the store persists only what the user typed, check masked fields); per-person key so two accounts in one browser do not mix.

### UX-workflow-template-duplicate-tabs Clicking a Workflow template twice reuses the untouched tab
**Status:** **SHIPPED 2026-11-19** (`6cb0b23c`, via `BUNDLE-workflow-editor`): the same untouched template activates its open tab, and an untouched template tab is not unsaved. Was: ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-44), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S.
**Problem:** clicking a template twice leaves two *Untitled Workflow* tabs; the untouched tab later triggers the browser's *Leave site?* prompt.
**Recommended shape:** reuse an untouched *Untitled Workflow* tab and do not count it as unsaved.
**Brief.** Files: `features/scenarios/components/ScenarioSuitePanel.tsx`, `lib/store.ts`.

### UX-login-screen-polish The sign-in screen centres the form and hides "Create one" when sign-up is closed
**Status:** **Shipped 2026-11-13.** Proposed 2026-11-12. **Found:** by the Fable audit (A-45), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.**
**Problem:** the form sits low; *Create one* is offered though sign-up is by invitation; the two mode buttons are not marked as tabs for screen readers; the token helper is a sentence.
**Recommended shape:** centre the logo and form together; hide *Create one* when registration is closed; Token helper `From Profile → Access Token`; mark the buttons as tabs; drop *Enter your credentials to access your workspace.*
**Brief.** File: `frontend/src/pages/LoginPage.tsx`. Trap: how the page learns that registration is closed (check the existing register route's flag before adding an endpoint; no backend change is the goal).
**Shipped scope:** dropped the header sentence; shortened the Token helper to "From Profile → Access Token"; marked the two mode buttons as ARIA tabs. *Create one* was already hidden when registration is disabled. The form centring was left out because it lives in the shared `AuthLayout.tsx` (layout maths, not copy/markup) and is a separate slice.

### UX-empty-states-pattern Empty states: icon, two to four words, one button
**Status:** **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-46), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** S. **Free-agent-ready.**
**Problem:** the home cards, the Workflow templates in the sidebar, *No response yet*, Examples and Extractions explain in sentences.
**Recommended shape:** one pattern everywhere; the sentence becomes the button's tooltip. Exact before and after: report section 3 (rows Home, Sidebar Workflows, Response, Extractions, Examples, History). Examples: *No workflows* with buttons **Race one endpoint**, **Login → setup → race**, **Blank**; *No examples* with **Save current as example**; *No requests yet*.
**Brief.** Files: `pages/WorkspacePage.tsx`, `features/scenarios/components/ScenarioSuitePanel.tsx`, `components/response/ResponseViewer.tsx`, `features/examples/components/ExampleManager.tsx`. Build after `UX-empty-screen-dead-cards` (same page).

### UX-top-bar-labels The top bar labels Variables and Import and moves the rest under an avatar menu
**Status:** **SHIPPED 2026-11-19** (`993d931b`): **Variables** is labelled; Refresh all data, Toggle theme, Keyboard shortcuts, Profile and Log out are in an avatar menu (tooltip and first line: the email); the status dot shows only when the backend is unreachable, still checking or warming up. Was: ⚑ promoted 2026-11-14, owner answered question 3: labels and an avatar menu; the Import label shipped 2026-11-14 (60e5f30b). **Found:** by the Fable audit (A-48), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P2. **Size:** M.
**Problem:** the top bar is a row of five small unlabeled icons (refresh, import, theme, `{}`, shortcuts) and a green status dot, then the account name and **Log out**.
**Recommended shape:** `[Search ⇧⇧] [development v] [Default v]  Import v  {} Variables  (T) v`; label **Variables** and **Import**; the status dot only when offline; refresh, theme, shortcuts, Profile and Log out go under the avatar menu. Sketch: report A-48.
**Brief (after the owner says yes).** File: `components/workspace/TopBar.tsx`. Traps: the keyboard shortcut dialog and theme toggle must stay reachable; the logout dialog counts unsaved tabs (`UX-viewonly-no-unsaved-nag`).

### UX-viewonly-no-unsaved-nag A view-only member sees no "unsaved" marks and no leave warning
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-49), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. Near `UX-restricted-notice-what-you-can-do`.
**Problem:** a view-only member gets unsaved dots and *1 open tab … has unsaved changes* on log out for changes they can never save.
**Recommended shape:** for view-only members: no unsaved dot, no leave warning; the *View only* lock shows from the moment the endpoint opens. Owner preference 9: they still send and edit locally.
**Brief.** Files: `components/workspace/TabBar.tsx`, `features/request/components/RequestPanel.tsx`, `components/workspace/TopBar.tsx`. Trap: a History tab and an Example tab are never saved for anyone; they already say so.

### UX-summary-card-light-links Summary card names look like links, not errors, in the light theme
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-50), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.**
**Problem:** in light, *Request DTO* and the other names on the summary card use the Send button's red-orange, so they read as errors.
**Recommended shape:** normal text colour, underline on hover. Check `DESIGN.md` first.
**Brief.** File: `components/workspace/EndpointSummaryCard.tsx`. Same file as the Run view shell group.

### UX-login-menu-heading The login menu has no heading for a single area and calls the default area "All endpoints"
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-51), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S. **Free-agent-ready.**
**Problem:** the top-bar login menu is headed *Status in development / EVERYTHING ELSE*.
**Recommended shape:** no heading for a single area; the default area is named **All endpoints**; each login's state is a dot on its row.
**Brief.** Files: `components/workspace/LoginSwitcher.tsx`, `components/workspace/AreaLoginGroup.tsx`. Trap: the default area is a stored row (`is_default`) whose name the project owner can set; change only the fallback label shown, never stored names (a data rename is an escalation, CLAUDE.md §1a).

### UX-example-tab-shows-response An Example opened in its own tab shows its saved response
**Status:** shipped 2026-11-13 — "Open an Example's own tab with the response it was saved with" (e9aa0e5a). **Found:** by the Fable audit (A-52), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P1. **Size:** S–M.
**Problem:** Endpoint → Examples → **Open** on a saved example shows the saved request but *No response yet*, although the example was saved from a 200 response. A History tab shows its recorded response at once. Seen once, on a fresh example.
**Recommended shape:** show the example's saved response (status, headers, body) when the tab opens, marked *saved* until a new Send replaces it.
**Brief.** Reproduce first with the `bug-fix` skill (screenshot `77-example-open.png` is in the author's scratchpad only). Files: `features/examples/components/ExampleManager.tsx`, `features/request/components/RequestPanel.tsx`. Copy: the History tab's seeding of the recorded response (`UX-history-open-in-tab`, shipped). Test: open an example and assert the response area shows its status and body with no network call.

### UX-skip-to-request A "Skip to request" link and F6 move between the three areas
**Status:** **SHIPPED 2026-11-22** (`026d0e2f`): a hidden **Skip to request** link is the first tab stop on the workspace (Enter focuses the address field, or the main area when the tab has none), and **`Alt+Shift+J`** (not F6, which browsers reserve: owner preference 6) moves focus sidebar, request, response, skipping areas that aren't shown; the Scratchpad's response joins the cycle and the Shortcuts dialog lists the key. ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-53), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S.
**Problem:** Tab from the top bar passes 10 top-bar controls, then every sidebar row, before reaching the request. Ctrl+L does focus the address.
**Recommended shape:** a hidden **Skip to request** link as the first tab stop; F6 cycles sidebar, request, response.
**Brief.** File: `pages/WorkspacePage.tsx`. The response tree's own tab stops are `UX-response-tree-roving-focus`. Check F6 against owner preference 6 (browsers reserve F6 for the address bar: this may need another key; ask rather than ship a clash).

### UX-422-mark-body-rows A 422 marks the body rows it names
**Status:** **SHIPPED 2026-11-16** (`8d517493`): in the Form body editor, a red edge and alert icon on each row a 422 names (nested paths and closed Object/List rows included), the message on hover and in the value's accessible description; editing the row clears it. Urlencoded and Workflow step body rows are not marked yet: **⚑ promoted 2026-11-25 as `UX-422-mark-urlencoded-and-step-rows`** (proposed 2026-11-16; P3, size S, reuse `lib/bodyErrorPaths.ts`). **Design approved by the owner 2026-11-14:** red edge with the message on hover (not inline text under the row). ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (A-54), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** M. A differentiator from Postman, not a fix.
**Problem:** the response lists `errors.name`, but the body form does not mark the *name* row.
**Recommended shape:** for a 422 with Laravel's `errors` shape, put a red edge and the message as a tooltip on each matching body row.
**Brief.** Files: `features/request/components/FormBodyEditor.tsx`, `features/request/components/RequestPanel.tsx`. Traps: nested keys (`items.0.name`) must map to nested rows; the edge clears when the row is edited; colour is never the only signal (accessible description).

### UX-body-mode-labels The three body modes are labelled for Postman users
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the Fable audit (section 4 and question 8), [report](audits/2026-11-12-fable-ux-audit/report.md). **Level:** P3. **Size:** S.
**Problem:** the body modes are Form (typed JSON rows), Urlencoded and Raw, and a Postman user reads *Form* as form-data. File upload fields were not found in the Run view.
**Recommended shape:** keep the rows-first rule (Rule 14) but label the modes **Fields**, **Urlencoded** and **Raw**. Before queuing file upload or a body on GET (the Body tab is disabled for GET, Postman allows it), verify in code whether multipart/file bodies exist (`UX-import-multipart-binary-methods` is shipped for import) and decide with the owner; low value for GET.
**Brief.** Rename is a label-only change in the body-mode switch (`lib/serializeBody.ts` has `defaultBodyMode()`; do not rename stored values: contracts are additive-only, Rule 10). Handbook and Rule 14's wording ("Form first") mention the old name: a constraint document, reviewer required.

### Extended entries (the audit's finding is covered by a row that already exists)

These are not duplicated above. The existing row stays the one to build; the audit adds the following. Where a row's priority changes, `priorities.md` carries the new level.

| Existing ID | Audit finding | What the audit adds |
|:--|:--|:--|
| `UX-workflow-sidebar-meta` | A-06 | Raise from P3 to P2. The Workflow name is cut to five letters (*POS c…*) because each row also shows *1 thread · 7 steps*, three icons and an arrow. Show the full name in the normal font; move *1 thread · 7 steps* to the tooltip; icons on hover. File `ScenarioSuitePanel.tsx`. Free-agent-ready. |
| `UX-url-enter-no-send` | A-08 | Raise from P3 to P1: the strongest Postman reflex. Enter sends when the variable suggestion list is closed. Files `URLBar.tsx` and the `VariableInput` component. Free-agent-ready. Test both: list open (Enter picks the suggestion) and list closed (Enter sends). |
| `UX-workflow-run-view-scan` | A-20 | The Run list repeats *1 thread* and *delay 0ms* on every row and says *Environment: No environment active*. Show threads only above 1 (badge **×5**), delay only above 0, the environment as a chip. Files `ScenarioRunView.tsx`, `ScenarioStepRunView.tsx`. P3, S. **Shipped 2026-11-14** with `UX-workflow-run-view-scan`. |
| `UX-postman-polish-nits` | A-31 | **SHIPPED 2026-11-19** (`7db11c82`, via `BUNDLE-tabs`): the dots were already explained (title and aria-label, unsaved dot in the close slot); the unused `ResponseDisplay` was removed. Was: Tabs carry up to two unexplained dots (green last response, amber unsaved; amber also means 4xx). Unsaved becomes the close **x** turning into a filled dot; the status dot keeps a tooltip. Files `TabBar.tsx`, `docs/rules/postman-ui.md`. P3, S. |
| `UX-postman-shortcut-map` | A-39 | The shortcut list has no keys for new request, new endpoint, full-screen response, next or previous tab, or the four views, and lists *Search everywhere* twice. Proposed Alt+T, Alt+N, Alt+F, Alt+←/→, Alt+1 to 4; a **Postman** column. Trap: Alt+←/→ is Back in many browsers and Alt+F opens the browser menu on some systems, so check each against owner preference 6 before choosing keys. P2, S. |
| `UX-project-create-side-effects` | A-47 | **SHIPPED 2026-11-19** (`5dcce110`): the two-sentence notice is gone; the environment picker shows the picked name and its ring pulses once (twice, about 0.9 s each; none under reduced motion; a hand pick never pulses). File `TopBar.tsx`. P3, S. |
| `UX-workflow-editor-scale`, `UX-workflow-helper-prose-repeated`, `UX-workflow-delay-copy-wrong` | A-19 | Absorbed into `UX-workflow-editor-compact` above. |
| `UX-workflow-sidebar-reach` | A-04 | Covers distance only; `UX-one-project-sidebar` is the full answer. |
| `UX-postman-first-run-import` | A-12 | Settled by `UX-empty-screen-dead-cards` (the Import card opens the dialog); the palette and icon-only-Import parts remain in the existing row and in `UX-search-everywhere-commands` and `UX-top-bar-labels`. |
| `UX-export-help-wall`, `UX-export-findability` | A-16 | Built inside `UX-settings-overview-words`. |
| `UX-scratchpad-no-base-url-chip`, `UX-scratchpad-no-project-404s` | A-35 | Built inside `UX-quick-request-tab-gaps`. |
| `UX-search-word-order`, `UX-palette-focus` | A-37 | Built inside `UX-search-everywhere-commands` (shipped 2026-11-15, `3283f51a`). |
| `UX-tabs-postman-gestures` | A-43 | Restoring tabs is split out as `UX-restore-tabs-after-reload`; preview tabs, reorder, middle-click and reopen-closed stay in the existing row. |
| `UX-response-tools-gap` | A-27, A-28 | The search and Raw parts are `UX-response-search-and-raw`; save to file, cookies and timing stay in the existing row. |
| `UX-readable-json-matches-tree` | A-11 | The owner's open question; the audit recommends yes (question 6). `UX-history-row-fills-space` builds the History half either way. |
| `UX-workflow-shared-literal-token` | A-33 | The Workflow-side half; the Auth-tab half is `UX-pasted-token-warning`. |
| `EXTRACT-ENV-VARIABLES-COMPONENT` | A-21, A-22 | Must land before the two Variables entries. |
| `UX-restricted-notice-what-you-can-do` | A-49 | Related; `UX-viewonly-no-unsaved-nag` is the unsaved-mark half. |
| `UX-response-tree-roving-focus` | A-53 | Unchanged; `UX-skip-to-request` covers the page level. |
| `UX-contract-empty-state-synced` | A-24 | Build together with `UX-contract-empty-state-words`. |

---

## UX Audit Queue

Open UX findings from `/ux-audit` runs. The Fable audit of 2026-11-12 (section *Proposed 2026-11-12* above) extends some rows below; its *Extended entries* table says which. S-size rows count as promoted when the user runs `/ux-audit fix`. Everything else waits for explicit promotion like any backlog item.

**Promoted 2026-10-26 by the user** (*"Small audit fixes"*, for the overnight `/batch-run`): every open S row, plus the decided ⚑ rows (UX-row-actions-hover-only A, UX-project-variable-copies A, UX-sync-folder-fragmentation A). UX-token-refresh-readonly is superseded by ADR 039's switcher. Still waiting: UX-contract-save-wrapped-list (M).

**Promoted 2026-10-17 by the user** ("our entire backlog", handed to `/batch-run`): every row open on that date except UX-sync-folder-fragmentation (direction call) and UX-sync-dev-copy-stale (an action on the sender).

| ID | Sev | Size | Persona | Summary | Report |
|---|---|---|---|---|---|
| UX-sync-sample-values | P2 | M | Both | **SHIPPED 2026-10-29** (promoted P1). The synced body opened with `""`/`0`/first enum. Plausible samples are now generated at import from the format, then the field name, then min/max (`SampleValue`, stored as `fields.sample_value`) when the spec has no example or default; the Run view's Form and the "From contract" example use the same value. Not done: query-param values and array/object samples. | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-contract-empty-state-synced | P3 | S | Both | **Shipped 2026-11-15** (`aae0843c`, with `UX-contract-empty-state-words`). **Proposed 2026-10-29** (product review of UX-sync-missing-response-contracts). The Contract view on a synced endpoint with no response Resource says a passive "No Resource linked"; replace it with "the code defines no response shape yet" plus a link to the endpoint's saved examples. | — |
| UX-sync-endpoint-descriptions | P2 | M | Both | **POSTBOY SIDE SHIPPED 2026-10-29** (a Description line in the Run view's summary card, replacing the one-line tab-row text; `summary` stays unread, ADR 029). Still open on the sender: PHPDoc on PMS controller methods. 3/120 endpoints have a description. | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-sync-missing-response-contracts | P2 | M | Both | **POSTBOY SIDE SHIPPED 2026-10-29** (Save-as-example nudge after a 2xx Send; Save as Resource hidden where a sync overwrites it or the member can't edit). Still open on the sender: Resource classes or Scramble annotations in PMS. 46/120 synced endpoints have no response Resource. | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-sync-folder-fragmentation | P2 | M | Power | 18 of 39 synced folders hold one endpoint. Don't create single-endpoint folders. **Decided 2026-10-26: A (merge into parent).** **SHIPPED 2026-11-15** (`638d7c4a`). | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-sync-dev-copy-stale | P3 | S | Both | **⚑ Next up (owner 2026-11-25):** the agent runs the dry run, see *⚑ DECIDED 2026-11-25* at the top. Dev copy (pushed 2026-10-04) has 26 `/:id/api` tenant paths and old names. Re-push with `--dry-run` to confirm they're gone. | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-sync-docs-ownership-contradiction | P3 | S | — | `source-sync.md:315` says body/query values are user-owned; ADR 033 resets them on every push. | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-urlbar-no-base-url-contrast | P3 | S | Both | "No base URL" chip 4.37:1 in light (`URLBar.tsx:123`, amber-700 → amber-800). **Shipped 2026-11-13:** chip and popover text are amber-800 in light. | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-summary-resource-zero-fields-flash | P3 | S | Both | Summary card shows "· 0 fields" until the field query settles (`EndpointSummaryCard.tsx:117`). | [report](audits/2026-10-17-ux-audit-sync/findings.md) |
| UX-workflow-reorder-keyboard ⚑ | P0 | S | Both | Steps reorder by mouse only (WCAG A); add KeyboardSensor + announcements like the folder tree. **Shipped 2026-10-18.** | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-editor-narrow-collapse ⚑ | P1 | S | Both | At 1100px + Variables panel, step body inputs are 26px; stack Headers/Body with a container query. **Shipped 2026-10-18.** | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-variable-chip-contrast-light ⚑ | P1 | S | Both | Resolved `{{var}}` chips 3.22:1 in light (`variableChips.tsx:130`); use green-700/-400. **Shipped 2026-10-18** (green-800/-400). | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-variable-input-combobox-a11y ⚑ | P1 | S | Both | `{{` autocomplete has no combobox role/active descendant (`VariableInput.tsx:303`); copy EndpointPicker. **Shipped 2026-10-18.** | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-run-shortcut-target ⚑ | P1 | S | Power | Ctrl/Cmd+Shift+R runs the last sidebar-picked workflow, not the active tab. **Shipped 2026-10-18.** | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-run-view-scan | P2 | M | Both | No run summary or per-step ✓/✗; failure below the fold; 1-thread steps get full timelines. **Shipped 2026-11-14:** a verdict bar (badge, `n of m failed`, duration, **First failure**), ✓/✗/⚠ on step headings, no timeline for 1-thread steps, `×N` and delay only when above the default, the environment as a chip (this also ships A-20 below). | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-expected-status-red ⚑ | P2 | S | Both | Expected 409s red, caught race green; colour threads by rule outcome, lead with the verdict. **Shipped 2026-11-12.** | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-delay-copy-wrong | P2 | S | Beginner | **Done 2026-11-15 (`b3992bda`, inside `UX-workflow-editor-compact`).** Was: "Wait before each thread starts" is wrong; delay is a pause between steps. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-custom-url-baseurl | P2 | S | Both | Custom steps don't say `/path` uses the Base URL; `{{baseUrl}}` unresolved without explanation. **Shipped 2026-11-14:** the custom step's URL box reads `/path or full URL` with a hover explanation, and an unresolved `{{baseUrl}}` in a request URL explains itself in its chip popover and in the Run view's pre-flight tooltip. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-editor-scale | P2 | M | Power | **Done (closed steps 2026-11-13; Save at the top and Ctrl/Cmd+S 2026-11-15, `b3992bda`).** Was: 7 steps = 5,633px, all expanded, Save at the bottom, no Ctrl/Cmd+S, Add step doesn't focus. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-dryrun-chain | P2 | M | Both | **SHIPPED 2026-11-15** (`ddb866f8`): an empty required body field warns (amber Send, **Send anyway**) instead of blocking, a variable chip is amber until a Send or Run gives it a value, and a **N/M pass** badge previews the checks. **Owner approved the built version 2026-11-14: salvage and land.** Step Send: required gate with no override, green chip before a value exists, no assertion check. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-picker-search | P2 | S | Power | Step endpoint picker is single-substring, grey methods, no folder; reuse Search everywhere. **Shipped 2026-11-14:** the step picker and the Login Endpoint picker match by name, path or method plus path (abbreviated words work), list the best match first, and show the coloured method, path, name and folder path; opening upward near the bottom of the screen shipped 2026-11-19 (`UX-workflow-picker-flip-up`). | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-add-to-existing | P2 | M | Both | **Shipped 2026-11-15** (`75cb2aac`): **Add to workflow** is a menu (new or any existing Workflow, with a filter), **Used in N workflows** lists them, folders have **New workflow from folder**. Owner approved the built version 2026-11-14. "Add to workflow" always creates new; "Used in N" not clickable; no workflow from folder. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-rerun-failed-chains | P2 | M | Power | Re-run failed disabled for any extracting workflow; offer "Re-run from step N". **Shipped 2026-11-14:** History shows an enabled **Re-run from step N** that replays the earlier extracting steps once, then the failed steps, as a new run. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-no-deep-link | P2 | S | Both | **Shipped 2026-11-15** (`84216f53`): a saved Workflow's address bar is a link (`?p=&w=`, plus `&run=` for an expanded History run). Owner approved the built version 2026-11-14. Workflow tabs clear the URL; add `?w=` (and `&run=`). | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-divergence-no-action | P2 | S | Both | "Step differs from endpoint" has no Update action and hides the fields in a title. **Shipped 2026-11-14:** an open step names the differing fields (method, URL, auth) beside the warning, and **Update from endpoint** copies only those from the endpoint; a collapsed step's icon still explains itself only in a hover title (`UX-workflow-divergence-icon-hover-only`). | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-compare-shallow | P2 | S | Both | Compare shows no why, matches thread 1 only, unlabeled columns. **Shipped 2026-11-14:** Compare names the failing rule per side with passed/total threads across every thread, labels the columns Earlier/Later, shows each side's status distribution and marks allowed-to-fail steps. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-a11y-focus-names | P2 | M | Both | **✅ SHIPPED 2026-12-02** (`c87873e6`). Was: **⚑ Next up (owner 2026-11-25):** finish from branch `lane/ux-workflow-a11y-focus-nam`, see *⚑ DECIDED 2026-11-25* at the top. Focus lost on remove/add, unscoped repeated names, silent collapsed Send, per-thread Tab stops. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-flaky-banner | P2 | S | Both | Flaky title 4.49:1 light, colour-only dots, "flaky" after two runs. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-run-render-cost | P2 | M | Power | No memoization; each thread result re-renders every step. **SHIPPED 2026-11-22** (`ece4e296`): a Run step and an Edit step card redraw only when their own data changes. No visible change. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-delete-history-undo | P2 | S | Both | Inline delete confirm; Undo loses run history; step remove has no undo. **SHIPPED 2026-11-22** (`9e0cdbc0`, inside BUNDLE-workflow-history): the confirm shows the run count, the Undo toast says run history is not restored, and removing a step has an Undo toast. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-synced-generic-labels | P3 | S | Both | Synced steps labelled "Store a newly created resource in storage"; default to METHOD + path. **Shipped 2026-11-14:** a step picked from an endpoint with a shared or empty name starts labelled METHOD + path. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-step-required-markers | P3 | S | Beginner | Step body rows don't mark required DTO fields; path params don't suggest earlier variables. **Shipped 2026-11-14:** body rows carry the `required` tag; an empty path param's placeholder names an earlier step's variable (`required, e.g. {{cartId}}`). | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-step-duplicate | P3 | S | Power | No Duplicate step. **Shipped 2026-11-13:** a copy icon on each step's row inserts a copy below it, unsaved until Save. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-sidebar-meta | P3 | S | Both | Row says "1 thread" for a 5-thread race; names cut; no selected state; mono names. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-sidebar-reach | P3 | S | Power | Workflows ~1,400px down; Ctrl+Shift+S only scrolls (guide says it opens the menu). | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-helper-prose-repeated | P3 | S | Both | **Done 2026-11-15 (`b3992bda`):** the example now appears once, in a tooltip. Was: The 195-char assertion example repeats in every step. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-history-step-count | P3 | S | Both | "7 steps · 6/6 passed" doesn't explain the excluded step. **SHIPPED 2026-11-22** (`9e0cdbc0`, inside BUNDLE-workflow-history): the tooltip names the steps not counted and why. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-workflow-polish-nits | P3 | S | Both | "proj", red-600 errors, bare `token`, pulse w/o reduced motion, no title, no retry, casing. | [report](audits/2026-10-17-ux-audit-workflows/findings.md) |
| UX-import-api-strip-host ⚑ | P1 | S | Both | An absolute URL on another host with `/api/` imports as `/summary` on the project host; strip only the Base URL prefix. **Done 2026-10-21.** | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-error-contrast-light ⚑ | P1 | S | Both | Import error red-500 3.02:1, amber warnings 4.25:1, unselected rows opacity-60 in light; use ErrorBox/red-700, amber-800. **Done 2026-10-21.** | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-silent-changes ⚑ | P1 | M | Both | No kept/changed/dropped report: scripts, files, GraphQL/binary, HEAD/OPTIONS, disabled rows change silently. *(Done 2026-10-21.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-postman-env-base-url ⚑ | P1 | M | Power | An environment's `baseUrl` is ignored; Production sent to staging. Recommend `{{apiHost}}` template on import. *(Done 2026-10-21.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-token-script ⚑ | P1 | M | Both | The `pm.environment.set(token)` script is dropped; import that pattern as a saved extraction rule. *(Done 2026-10-22.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-export-roundtrip ⚑ | P1 | M | Both | The export doesn't run in Postman: env-held values empty, no environment file, form-data → raw. *(Done 2026-10-22.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-preview-names | P2 | S | Power | The import tree shows method+path, not request names; tree roles without treeitems; 16px chevron. *(Done 2026-11-12.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-env-not-selected | P2 | S | Both | After import, "No Environment" is selected beside two empty default environments; select the imported one. *(Done 2026-10-21 with UX-postman-env-import.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-folder-order | P2 | S | Both | Root folders created concurrently all get order 0; the sidebar order is scrambled. *(Done 2026-11-12.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-existing-project-defaults | P2 | S | Both | Ignore duplicates starts off; the project list includes projects you can't edit (OpenAPI filters `my_can_edit`). *(Done 2026-11-13.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-feedback-gaps | P2 | S | Both | Env-only refusal copy, silent non-.json drops, raw SyntaxError, v2.0/v2.1 mismatch, no count on Import. **Shipped 2026-11-14:** Import counts the selected requests, `.json` in any letter case, skipped and invalid files are named (invalid JSON with line and column), one "Postman Collection v2.0 or v2.1" wording, and a **Choose another file** button on the error. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-variable-empty-resolves-green | P2 | S | Both | An empty variable shows a green chip and sends `/api//books`; add an amber "empty" state. **Shipped 2026-10-22:** amber chip with "has no value in <env>", and a non-blocking note under the URL bar after Send. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-sidebar-filter-enter-collapses | P2 | S | Power | **Shipped 2026-11-12:** Filter → ↓ lands on the first matching endpoint (not the folder); a changed query re-opens folders collapsed during a search. The scroll-margin fix applied the same day. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-tabs-active-offscreen | P2 | S | Power | **Shipped 2026-11-12:** The tab strip scrolls horizontally to keep the active tab in view when opening or switching tabs. The scroll-margin fix applied the same day (the margin now sits on the scrolled tab, not its wrapper). | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-tabs-postman-gestures | P2 | M | Power | **Done 2026-11-14 (night run, `6d498624`):** preview tabs, reorder, middle-click close and reopen-closed shipped; drafts and responses lost on reload stay in `UX-restore-tabs-after-reload`. Was: No preview tabs, reorder, middle-click, reopen closed; drafts and responses lost on reload. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-response-tools-gap | P2 | M | Power | No save to file, cookies or timing breakdown; body capped at max-h-72; search Pretty-only. **Shipped 2026-11-14 (save to file, cookies, timing breakdown):** a Download icon, a Cookies (n) tab and a DNS / Connect / TLS / Wait / Download breakdown behind the response time; the body cap and Pretty-only search stay in `UX-response-search-and-raw`. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-postman-first-run-import | P2 | S | Both | The first-run screen has no Import; Import is icon-only; no Import/Export in the palette. **Shipped 2026-11-14:** the top-bar Import shows the word **Import**, and Search everywhere has Import Postman / OpenAPI, Import cURL and Export to Postman (the first-run Import card was settled by `UX-empty-screen-dead-cards`). | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-postman-terminology-map | P2 | S | Both | No "Coming from Postman" map (collection→project, Runner→Workflows, scripts→Extractions). **SHIPPED 2026-11-14** (handbook page only; the done-screen line and in-app links were not built: no in-app docs URL, text budget). | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-search-word-order | P3 | S | Power | **Shipped 2026-11-15** (`3283f51a`, inside `UX-search-everywhere-commands`). "stats orders" and "GET /orders" find nothing; match tokens in any order, including the method. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-dto-field-writes | P3 | M | Power | DTO fields are written one request at a time; every progress line is announced. *(Done 2026-11-14.)* | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-postman-shortcut-map | P3 | S | Power | **Shipped 2026-11-15** (`3283f51a`, `19c37f35`, inside `UX-search-everywhere-commands`): one Search everywhere row, an **In Postman** column, keys Alt+Shift+E, F, 1–4 and [ ]. Duplicate "Search everywhere" key; no Postman column; desktop Ctrl+W swallowed silently. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-curl-import-form-file | P3 | S | Power | `--form f=@file` becomes literal text; `--data-urlencode` without -G becomes query params. **SHIPPED 2026-11-13.** | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-export-findability | P3 | S | Both | Export only at the bottom of Settings → Overview; object URL revoked right after click. **Shipped 2026-11-12.** | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-postman-code-snippets | P3 | M | Power | Copy as cURL only; add fetch and Python requests (not SDK codegen). **SHIPPED 2026-11-22** (`65053f44`): **Copy as fetch** and **Copy as Python** in the cURL actions menu. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-import-descriptions | P3 | S | Both | `info.description` isn't imported (the export writes it); markdown descriptions show raw. **Shipped 2026-11-14** (the import half was already in; this slice shows markdown formatted, in the endpoint Description line and the project Description). | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-openapi-import-preview-paths | P3 | S | Power | The OpenAPI preview shows `{}` paths; show the original path. **Shipped 2026-11-14:** the preview and the done list show each path as written in the file, with its parameter names. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-postman-polish-nits | P3 | S | Both | Dead ResponseDisplay.tsx; colour-only tab status dot; status aria-labels replace visible text. | [report](audits/2026-10-17-ux-audit-postman-switch/findings.md) |
| UX-endpoint-move-no-visible ⚑ | P1 | S | Both | No *Move to…* for requests; T-FLD-01 failed for every tester. Add it to the endpoint menus (folder picker). **Shipped 2026-10-22 (ba8f98a).** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-settings-entry-hidden ⚑ | P1 | S | Both | Project Settings opens only from a hover gear; show it on the selected project and link from the Auth/Headers tabs. **Shipped 2026-10-24.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-scratchpad-save-flow ⚑ | P1 | M | Both | *Save as Endpoint…* = cURL import: no name/folder, auth none, host swapped and unsendable. A real save dialog. **SHIPPED 2026-10-24.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-variable-chip-secret-shown ⚑ | P1 | S | Both | `{{password}}` popover shows the value in clear; mask with `looksSecretLike` + reveal. **Shipped 2026-10-22 (61fe817).** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-token-automation-silent ⚑ | P1 | S | Both | Login Token Automation: no description, silent success, misleading placeholders. **Shipped 2026-10-22 (e03cf2c).** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-row-actions-hover-only ⚑ | P2 | S | Both | Rename/favorite/duplicate/delete only on hover; no endpoint Rename. **Decided 2026-10-26: A — SHIPPED 2026-11-01.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-phantom-unsaved | P2 | S | Both | Body dirty check compares text: a compact JSON body reads Unsaved on open. Compare JSON semantically. **SHIPPED 2026-11-02.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-response-tree-wrapped-list | P2 | S | Both | `{data:[…]}` items open collapsed ("4 fields"); add a one-line preview, quote strings. Superseded by U3 (shipped 2026-11-09). | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-extract-template-path | P2 | S | Both | Token template inserts `$.token` and silently matches nothing; pick the detected path, show each rule's result. **SHIPPED 2026-11-02** (each rule says whether the last Send saved it, or to Send again). | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-auth-strip-shows-saved | P2 | S | Both | Summary card shows saved auth ("None · inherited") while the Auth tab has Bearer. **SHIPPED 2026-11-02.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-contract-save-wrapped-list (**SHIPPED 2026-11-19**, `fe556c53`; ⚑ promoted 2026-11-14) | P2 | M | Beginner | Save-as-Resource on `{data:[…]}`: "0 fields", disabled Create, duplicate resources; offer List-of-item inside data. Shipped: one item Resource, linked as a wrapped List, and a tooltip on a disabled Create. Left out: linking an existing Resource does not default to List (`UX-contract-link-existing-list-shape`) and no automatic reuse by field names. | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-project-variable-copies ⚑ | P2 | M | Both | Project tab variables are per-environment copies that then vanish from view. **Decided 2026-10-26: A with the user's additions — SHIPPED 2026-11-02** (see § ⚑ DECIDED 2026-10-26). | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-env-unselected-first-run | P2 | S | Beginner | A member starts on No Environment and the first Send fails; select the first non-prod environment. **SHIPPED 2026-11-02.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-workflow-shared-literal-token | P2 | S | QA | Race step without login: 5×401, no hint; a pasted token is saved in a shared step. Hint + warning. **SHIPPED 2026-11-12.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-scratchpad-no-curl-copy | P2 | S | Both | Copy/Edit as cURL (menu and shortcuts) missing in the Scratchpad. **SHIPPED 2026-10-24.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-palette-focus | P2 | S | Power | Search everywhere doesn't preselect its result; focus lands on the env selector after opening. **SHIPPED 2026-11-12.** The Tab-order check was left open. | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-settings-save-feedback | P2 | S | Both | Default Auth, Headers "+", Overview and Base URL save with no confirmation. **Shipped 2026-10-24.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-url-enter-no-send | P3 | S | Power | Enter in the URL field doesn't send (Postman habit). **SHIPPED 2026-11-12.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-scratchpad-no-base-url-chip | P3 | S | Beginner | "No base URL" chip beside an absolute URL and in the Scratchpad. | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-env-switch-stale-response | P3 | S | Both | Old response unmarked after an environment switch; the called URL isn't shown. **First half SHIPPED 2026-11-14** (the **From <name>** marker); **the called URL SHIPPED 2026-11-15** (`bd9a439e`, `UX-env-switch-stale-response-b` below); the **No Environment** marker moved to `UX-env-switch-stale-response-c` and **SHIPPED 2026-11-26** (`97e3f495`). | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-workflow-blank-copy | P3 | S | Beginner | Blank workflow placeholders read race-only; new step not scrolled to; endpoint extract rules not offered. **Shipped 2026-11-14:** neutral name and description hints; **Add step** scrolls to the new step and puts the cursor in its endpoint search; a picked endpoint's saved extract rules fill the step's Extract rows when it has none. | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-project-create-side-effects | P3 | S | Beginner | New project switches the workspace and adds unannounced environments. | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-viewonly-contract-nudge | P3 | S | QA | "Save as Resource" nudge shown to members who can't edit. **SHIPPED 2026-11-12.** (already hidden when the member can't edit) | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-member-role-default | P3 | S | Both | Add member defaults to Backend (can edit); no default instead. **Shipped 2026-10-24.** | [report](audits/2026-10-22-ux-audit-tasks-core/findings.md) |
| UX-token-refresh-readonly | P2 | S | QA | A member who can't edit sees the automation summary but has no *Refresh Token* / "Log in now"; it would write to their own override (WF-ANY-01). **Superseded 2026-10-26 by ADR 039's switcher (Log in again for every member).** | [report](audits/2026-10-22-ux-audit-fix/findings.md) |
| UX-move-dialog-extra-step | P3 | S | Power | Move to… dialogs (endpoint and folder) need a click on *Select folder* before picking; open the list with the dialog, name the target in the "Moved" toasts, show the New folder icon in the empty-state copy. **Shipped 2026-11-12.** | [report](audits/2026-10-22-ux-audit-fix/findings.md) |
| UX-token-pointer-when-configured | P3 | S | Both | The Extractions pointer says "use Login Token Automation" even when it's already set up for this environment; say "already logs in for {{token}} here". | [report](audits/2026-10-22-ux-audit-fix/findings.md) |
| UX-sidebar-same-name-projects | P3 | S | Both | Two projects named "Bookshop" look and read identical in the sidebar; append the owner or description when names collide. **Shipped 2026-11-13** with the description, or creation time when no distinct description; the owner's name needs an API field (`UX-sidebar-same-name-owner-hint`). The owner's name shipped 2026-11-25 (`65829ac0`, `owner_name` on the project resource) as the first choice when every owner differs. | [report](audits/2026-10-22-ux-audit-fix/findings.md) |
| UX-export-help-wall | P3 | S | Beginner | Settings → Overview → Export: ~420 characters of edge cases under one checkbox; one line per option, details behind a disclosure. **Shipped 2026-11-13.** | [report](audits/2026-10-22-ux-audit-fix/findings.md) |

### UX-sync-enrich-unmatched-step Bring the unmatched Postman requests in as hand-made endpoints in a second step
**Status:** **SHIPPED 2026-11-16** (BUNDLE-sync-enrich, `64d2ddbd`): the done screen's **Add N as endpoints** creates the No match requests in the collection's folders, then shows **Added N** and *M already there*. **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-10-29 by the product review of UX-sync-postman-enrich-import. **Level:** P2. **Size:** M.
**Problem:** the enrich import skips requests with no synced twin. To keep them the user must run the import again with **Enrich** unticked and select just those requests.
**Recommended shape:** after enriching, the done screen offers **Add the N left-out requests as hand-made endpoints**, which creates them (folders as in the collection) in the same project, never touching synced rows.

### UX-sync-enrich-script-rules Carry a request's token-script Extractions rules onto the matched endpoint
**Status:** **SHIPPED 2026-11-16** (BUNDLE-sync-enrich, `64d2ddbd`): the rule lands on the matched endpoint only for a variable it has no rule for, up to 50 rules; the preview counts them as *N rules*. **Design approved by the owner 2026-11-14:** as recommended. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-10-29 by the product review of UX-sync-postman-enrich-import. **Level:** P2. **Size:** S.
**Problem:** a Postman request's test script that saves a response value (a login token) imports as an Extractions rule in the plain import, but the enrich import leaves it out (it is named under **Not brought over**), so the chain stops at the synced login endpoint.
**Recommended shape:** copy each such rule onto the matched endpoint when it has no rule for that variable yet; never replace an existing one.

### OPENAPI-FORM-BODY-RAW Open stored `form` bodies from the OpenAPI importer in Raw when the rows would round them — **SHIPPED 2026-11-16** (`89ec51a7`)
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-02 during the review of the row-actions, first-run, token template, project variables and Secret switch work. **Level:** P1. **Size:** S.
**Problem:** Rule 14 says a body the rows cannot hold opens in Raw, but `openingBodyMode` only re-checks stored `raw` bodies, so a stored `form` body from the OpenAPI importer opens in Form even when the rows would round a value.
**Recommended shape:** run the same can-the-rows-hold-it check for `form` bodies before opening them in Form.

### ENV-NONE-SERVER-SELECTION Save "No Environment" as the account's selection on the server
**Status:** **SHIPPED 2026-11-22** (`230e19a4`): `environment_selections.environment_id` is nullable, `POST projects/{project}/environments/deselect` saves "No Environment" for the caller, and the environment list answers `meta.no_environment_selected`; a browser that already chose none keeps that choice. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-02 during the review of the row-actions, first-run, token template, project variables and Secret switch work. **Level:** P3. **Size:** S.
**Problem:** the account's selected environment is stored on the server, but choosing "No Environment" is not, so it does not survive logout.
**Recommended shape:** store "none" as an explicit selection next to the environment id.

### EXTRACT-ENV-VARIABLES-COMPONENT Extract EnvVariables out of GlobalVariablesPanel.tsx
**Status:** **SHIPPED 2026-11-15** (BUNDLE-variables-panel, `626f67f9`): `EnvVariables.tsx`, `VariableRowParts.tsx`, `variableRows.ts` and `EnvironmentRow.tsx` now hold what `GlobalVariablesPanel.tsx` did. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-02 during the review of the row-actions, first-run, token template, project variables and Secret switch work. **Level:** P2. **Size:** S.
**Problem:** `GlobalVariablesPanel.tsx` is over 1700 lines, with `EnvVariables`, `DefaultVariableRow` and the Secret switch inside it.
**Recommended shape:** move them to their own files in `features/variables/components/`, no behaviour change.

### UX-endpoint-rename-icon-f2 A visible Rename icon and F2 for endpoints
**SHIPPED 2026-11-24** (`e20f059c`, via `BUNDLE-sidebar-menus`).
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-02 during the review of the row-actions, first-run, token template, project variables and Secret switch work. **Level:** P3. **Size:** S.
**Problem:** Rename is in the **…** and right-click menus and on double-click, but has no icon beside the row and no F2 shortcut.
**Recommended shape:** a Rename icon on the open row and F2 on the focused row.

### UX-history-tab-compare-recorded Compare a History tab's new response with the recorded one
**Status:** **Shipped 2026-11-15** (`62d44a86`, night run). **Design approved by the owner 2026-11-14:** a **Now | Recorded** switch (not a side-by-side diff). ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-10 by the end-of-run product review of the History tab (U4). **Level:** P2. **Size:** S–M.
**Problem:** after a Send in a History tab the recorded response is replaced by the new one, so the user who went back to yesterday's request to see what changed can no longer see yesterday's answer next to today's.
**Recommended shape:** a **Now | Recorded** switch on the tab's response (default Now after a Send) that shows either one, the recorded response kept in the tab for as long as it is open. Recorded in `docs/product/users.md` pain theme 6 (replaying the past and comparing it with today's).

### UX-readable-json-matches-tree Should History rows and Examples read like the new response tree?
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: Owner said yes 2026-11-14 (same tree everywhere; build with UX-history-row-fills-space). **Found:** 2026-11-10 by the end-of-run product review of the response tree (U3). **Level:** P3. **Size:** S–M.
**Problem:** the live response now draws as a raw-JSON-looking tree (even indent, guide lines), while History rows and Examples still show their bodies through `JsonBlock`/ReadableJson, so the same JSON looks different depending on where it is read.
**Owner question:** should History rows and Examples get the same raw-JSON look as the response tree? Rule 13 (JSON is never the only view) stays either way.

### UX-scratchpad-no-project-404s Opening the Scratchpad with no project selected fires 404 requests
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-10 during the live walk of the full-screen response work; it predates those slices. **Level:** P3. **Size:** S.
**Problem:** with no project selected, the Scratchpad's Params and Body editors are given `projectId=""`, and the variable hooks they use (`useEnvironmentList`, `useProjectVariableList`, the variable-overrides query) only skip a `null` id, so they request `/api/projects//environments`, `/variables` and `/variable-overrides` and log 404s in the console (21 in one run). Unchanged since before 2026-11-09 (`ScratchpadPanel` passed `projectId=""` already).
**Recommended shape:** treat an empty id like `null` in those hooks' `enabled` (`!!projectId`), as `useAuthAreas` and `useProjectDefaultHeaders` already do.

### UX-response-tree-roving-focus One tab stop for the response tree, moved with the arrow keys
**Status:** SHIPPED 2026-11-19 (`7d265d5f`, BUNDLE-response-body). Was: ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-10 by the accessibility review of the response tree follow-ups. **Level:** P3. **Size:** M.
**Problem:** every value row of the response tree is its own tab stop and its own labelled group (named by its JSON path), so on a 3,000-row response a keyboard user tabs through thousands of stops and a screen reader announces a group per row.
**Recommended shape:** the tree becomes one tab stop with roving focus (Up/Down move between rows, Left/Right fold and unfold, Enter or the row's action keys reach Copy value, Copy JSON path and Use as variable), the way a file tree works, and the per-row group labels go away.


### UX-history-tab-raw-body-inline-diff Show a changed Raw body in a History tab, and after Load into Run, as a text diff
**Status:** **Design approved by the owner 2026-11-14:** a **Changes** switch in the Raw toolbar, as sketched. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-10 by the product review of the in-place change marks. **Level:** P3. **Size:** M.
**Problem:** a changed row in Form or a header is marked in place with the old value struck through, but a Raw body is one text: today it gets a dot on the Body tab and a revert control in the toolbar, so the user sees *that* it changed, not *where*.
**Recommended shape:** a read-only inline diff of the Raw body against the recording (removed text struck through, added text highlighted) behind a small *Changes* toggle in the Raw editor's toolbar. Hidden values stay hidden (a body holding a credential field or `[redacted]` shows no text, only the lock).

### UX-history-tab-login-mismatch Say when a History row was recorded with another login than the current one
**Status:** **Shipped 2026-11-15** (`cfedbfae`, night run). **Design approved by the owner 2026-11-14:** amber dot with *Recorded with Seller* and a one-click **Use Seller**. ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed. **Found:** 2026-11-10 by the product review of the History tab's Auth tab. **Level:** P2. **Size:** S.
**Problem:** the tab now sends the current login by default, but the row may have been recorded with another one (recorded as Seller, current Buyer), and the 403 or empty answer that follows reads as a bug in the replay. The first half is in place (the Auth sub-tab's dot); the comparison is not.
**Recommended shape:** next to the login's name on the Auth tab, an amber dot with the tooltip *Recorded with Seller* when the recorded login differs from the active one, and a one-click switch to the recorded login when it still exists.


## ⚑ Promoted 2026-11-14 (proposed 2026-11-12): found by the end-of-run live walk of the Postman export, the Workflow run view and the Move dialog

Not promoted. Each entry was found by the live walk or the product review that followed the 2026-11-12 batch run; ranking rows are in `docs/product/priorities.md` (rows 58 to 65).

### UX-export-literal-bearer-token A literal Bearer token typed into an endpoint's auth field is exported in clear text
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P1. **Size:** S.
**Problem:** a Bearer token typed straight into an endpoint's Auth field is written in clear text into the Postman export, even with both Settings export checkboxes off. The live walk of the export found it with the token `LITERALTOKEN777`; the menu export and the Settings export both do it. Variable values and credentials are masked, but this typed token is not.
**Recommended shape:** treat a literal Bearer token (and a literal Basic password or API key value) in an endpoint's auth like a credential: mask it in the export unless the user ticks the credentials box, with the owner's masking rules in `docs/rules` and the same helper History and Examples use.
**Brief.** Files: the frontend Postman exporter and the shared masking helper. Relates to HIST-MASK (the masking work already shipped for History and Examples). Tests: an endpoint with a typed token exports masked with both boxes off and in clear with the credentials box on.

### UX-workflow-rule-empty-value-dropped An unfilled expected value in a Workflow rule is silently dropped on Save
**Status:** **SHIPPED 2026-11-19** (`6cb0b23c`, via `BUNDLE-workflow-editor`): Save refuses an empty Form-mode rule value, naming and opening the step, with a red border and a "Needs a value" tooltip; a Response field row with a path but no expected value is still allowed. Was: ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P2. **Size:** S.
**Problem:** in a Workflow's whole-batch rules and per-thread rules, a rule whose expected value is left empty is thrown away on Save, with no warning. The greyed example (for instance `201`) looks like a filled value, and afterwards the saved step reads "no rules set".
**Recommended shape:** keep the row and mark the empty value (red edge, one-word tooltip), or refuse to Save while a rule has no value; never drop it quietly. Make the example text look clearly like an example.
**Brief.** Files: the Workflow step rule editors. Tests: save with an empty expected value keeps the rule or blocks the save, and shows the marker.

### UX-run-colour-vocabulary One colour meaning for every run result
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P3. **Size:** S.
**Problem:** the bars of Workflow steps that have no rules use yellow for 4xx answers while their dots use red for the same answers, so one result reads two ways.
**Recommended shape:** one vocabulary everywhere: green means the rules held, red means failed, amber means check this. Colour the bars the same way as the dots.
**Brief.** Files: the Workflow run timeline and thread chips. Tests: a step without rules and a 4xx answer gives the same colour on the bar and the dot.

### UX-move-empty-new-folder A New folder button inside the empty Move to… dialog
**SHIPPED 2026-11-24** (`e20f059c`, via `BUNDLE-sidebar-menus`).
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P3. **Size:** S.
**Problem:** when a project has no folders, the Move to… dialog shows "No folders yet" with a tooltip saying where to make one, so the dialog is a dead end.
**Recommended shape:** put a **New folder** button inside the empty state; it creates the folder and moves the endpoint into it.
**Brief.** Files: `EndpointMoveDialog.tsx`, the folder create hook. Tests: the button creates a folder and the endpoint ends up in it.

### UX-palette-import-export-commands Import and Export to Postman as Search everywhere commands
**Status:** **Shipped 2026-11-14** by `UX-postman-first-run-import` (commands **Import Postman / OpenAPI**, **Import cURL** and **Export to Postman**; Export runs directly with the Settings defaults and toasts the file name, it does not open a dialog). Proposed 2026-11-12. **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P3. **Size:** S.
**Problem:** typing "export" or "import" in Search everywhere finds nothing, although both live in the top bar's Import / Export menu.
**Recommended shape:** add two commands, **Import**, **Export to Postman**, that open the same dialogs.
**Brief.** Files: the command palette's command list. Tests: typing each word shows the command and Enter opens the dialog.

### UX-export-menu-names-project The Export menu entry names the project it exports
**SHIPPED 2026-11-24** (`e20f059c`, via `BUNDLE-sidebar-menus`).
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P3. **Size:** S.
**Problem:** the top bar's Import / Export menu exports the selected project, which may not be the project of the tab on screen, so the user can export the wrong one.
**Recommended shape:** label the entry **Export to Postman · <project name>** (truncated, full name in a tooltip).
**Brief.** Files: the top bar's Import / Export menu. Tests: the entry shows the selected project's name.

### UX-import-preview-maximize-and-counts Import preview: Maximize makes the tree taller, folder counts follow the search
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P3. **Size:** S.
**Problem:** in the import preview, the Maximize button does not make the tree taller (it stays about six rows), and when a search shows one row under a folder, the folder still shows its full count (2/2).
**Recommended shape:** Maximize gives the tree the room; a folder's count follows what the search shows.
**Brief.** Files: the import preview tree component. Tests: Maximize changes the tree's height class; a search changes the folder count.

### UX-enter-sends-with-empty-variable-hint Enter must not send while the {{ popup is only a hint
**SHIPPED 2026-11-24** (`966defce`, via `BUNDLE-address-bar`).
**Status:** ⚑ promoted 2026-11-14 (owner: "All of it, ranked"; any owner question is answered in *⚑ DECIDED 2026-11-14*). **Found:** by the end-of-run live walk and product review of the 2026-11-12 batch run. **Level:** P3. **Size:** S.
**Problem:** with no variables defined, typing `{{` opens a popup that is only a hint ("No variables defined yet…"), and Enter then sends the request instead of being swallowed by the popup.
**Recommended shape:** while that hint is open, Enter closes it and does nothing else; a second Enter sends.
**Brief.** Files: `VariableInput.tsx`, `URLBar.tsx`. Tests: Enter with the hint open does not send.

### UX-sidebar-same-name-owner-hint Show the owner's name as the hint for same-named projects
**SHIPPED 2026-11-25** (`65829ac0`): when every same-named project has a different owner, the grey hint is the owner (**Bookshop by Sara Ali**), also in the tooltip and screen-reader name; otherwise the description, then the creation time, as before. The project resource gained `owner_name` (additive).
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-13. **Found:** by the Opus review of `UX-sidebar-same-name-projects`. **Level:** P3. **Size:** S.
**Problem:** same-named projects in the sidebar are told apart by description or creation time. The audit that raised `UX-sidebar-same-name-projects` asked for the owner's name, which reads better than a date, but the project resource carries no owner name.
**Recommended shape:** add the owner's display name to the project data the API returns, as a new field only (rule 10, additive contracts), and use it as the hint first.
**Brief.** Files: the project Resource and its TypeScript type, `frontend/src/lib/projectDisambiguation.ts`. Tests: the 4-tier backend tests for the new field; a colliding group shows owner names.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-14): found by the Opus review of UX-env-switch-stale-response-a

### UX-urlbar-ctrl-l-steals-focus The address bar's Ctrl+L focus doesn't fire when the bar first appears
**SHIPPED 2026-11-24** (`966defce`, via `BUNDLE-address-bar`).

**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-09; until 2026-11-14 it was only a row in `priorities.md`, with no entry here. **Found:** 2026-11-09 by the re-review of the Load into Run note (U2). **Level:** P3. **Size:** S.

**Problem:** the URL bar's effect that focuses the address on Ctrl+L also runs when the URL bar mounts, once the Ctrl+L counter is above 0, so it takes focus from whatever just appeared (for example the Load into Run note).

**Recommended shape:** run the focus only when the counter changes after mount, never on mount.

**Brief.** File: `frontend/src/features/request/components/URLBar.tsx` (the Ctrl+L focus effect). Test: press Ctrl+L once, open another endpoint tab, and check the address bar does not take focus on mount; Ctrl+L still focuses it.

### UX-env-switch-stale-response-b Show the called URL in the response header, and mark a response when no environment is selected
**Status:** **The URL half shipped 2026-11-15** (`bd9a439e`): the response header shows the method and the full URL on a second line, with credentials and Secret values masked (see features.md). The other half in the title, marking a response when no environment is selected, did not ship; it is the new entry `UX-env-switch-stale-response-c`. *(Earlier status:)* ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-env-switch-stale-response-a`; the URL half is the rest of `UX-env-switch-stale-response`. **Level:** P3. **Size:** S.
**Problem:** the response header still doesn't say which URL was called. The **From <name>** marker also needs a selected environment to compare against, so a response sent in Local stays unmarked after the user switches to **No Environment** (the marker can't tell "nothing selected" from "environment list still loading").
**Recommended shape:** show the called URL (host included) in the response header. Show the marker when the environment list has loaded and the selected environment is null, with the tooltip "Sent with Local; no environment is selected now".
**Brief.** Files: `frontend/src/components/response/ResponseViewer.tsx`, `frontend/src/stores/executionStore.ts`. Tests: a response sent in Local shows the marker after switching to no environment, and none while the list loads.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-14): found by the Opus reviews of the Workflow run view, step markers, re-run, and description slices

### UX-workflow-run-collapse-passed Collapse passed steps once a run has finished
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-workflow-run-view-scan`. **Level:** P3. **Size:** S.
**Problem:** a long Workflow shows every step open after a run, so the failures are still buried even with the verdict bar and **First failure**.
**Recommended shape:** once a run has finished, open only the failed and errored steps and leave passed ones collapsed to their heading, built on the `stepRunVerdict` helper (`lib/stepRunVerdict.ts`).

### UX-workflow-history-row-marks Show each step's result mark in the History row summaries
**Status:** **SHIPPED 2026-11-22** (`9e0cdbc0`, inside BUNDLE-workflow-history). Was: ⚑ promoted 2026-11-14 (owner promoted the whole queue); proposed 2026-11-14. **Found:** by the Opus review of `UX-workflow-run-view-scan`. **Level:** P3. **Size:** S.
**Problem:** the ✓/✗/⚠ marks show only inside an opened run, so a past run can't be scanned without opening it.
**Recommended shape:** a small row of the same marks in each collapsed History row, from `stepRunVerdict`.

### UX-workflow-rerun-from-chosen-step Re-run from a step the user picks
**Status:** **SHIPPED 2026-11-22** (`3b0e839c`): every step in an opened History run has a **Run from step N onward** icon that replays the earlier extracting steps, then runs that step and every enabled step after it, as a new run. Was: ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-workflow-rerun-failed-chains`. **Level:** P3. **Size:** S.
**Problem:** **Re-run from step N** always starts at the first failed step; a user who wants to run from a different step, or a passed one, has no way to say so.
**Recommended shape:** let the user choose the starting step; run from it onward, replaying the earlier extracting steps first (`stepIdsToReplay`).

### UX-workflow-path-param-hint-id-only Suggest an earlier variable for a path param only when its name looks like an id
**Status:** **SHIPPED 2026-11-19** (`6cb0b23c`, via `BUNDLE-workflow-editor`): the fallback to the newest variable applies only to `id`, `*_id` and `*Id`; a variable whose name contains the param name still matches. Was: ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-workflow-step-required-markers`. **Level:** P3 (Beginner). **Size:** S.
**Problem:** the empty path param hint can fall back to any earlier extracted variable, so a login `token` could be offered for `:orderId`.
**Recommended shape:** fall back only to a variable whose name looks like an id (ends in `Id`, `_id` or is `id`); otherwise show plain `required`. Files `PathParamRows.tsx`.

### UX-description-links-in-long-text Make links clickable in an expanded long endpoint description
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-import-descriptions`. **Level:** P3. **Size:** S.
**Problem:** in a long, clamped endpoint description the text sits inside the show-all toggle button, so links render underlined but can't be clicked.
**Recommended shape:** move the expanded text out of the toggle button so its links are real links.

### UX-workflow-picker-flip-up Open the Workflow step endpoint picker upward when it is near the bottom of the screen
**Status:** **SHIPPED 2026-11-19** (`6cb0b23c`, via `BUNDLE-workflow-editor`): the picker opens upward when under about 264px is free below and there is more room above. Was: ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-workflow-picker-search`. **Level:** P3 (polish). **Size:** S.
**Problem:** the picker's list always opens downward, so near the bottom of the screen part of it is cut off.
**Recommended shape:** open the list upward when there is not enough room below the input.

### UX-workflow-divergence-icon-hover-only Give a collapsed step's divergence icon a visible marker or accessible name
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-workflow-divergence-no-action`. **Level:** P3. **Size:** S.
**Problem:** a collapsed step's divergence warning icon explains itself only in a hover title, so keyboard and screen-reader users and touch users get no explanation (rule `A11Y-07`).
**Recommended shape:** a short visible marker or an accessible name on the icon, so it no longer relies on hover alone.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-14): found by the Opus reviews of the Postman import and top-bar Import slices

### UX-import-resource-field-chunks Send the import's Resource field writes in groups of 100
**Status:** ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-import-dto-field-writes`. **Level:** P3. **Size:** XS.
**Problem:** the Postman import writes a Resource's fields in one batch request, and the batch route accepts at most 100. A saved response whose JSON body has more than 100 top-level keys makes the import fail with a 422 error. The DTO field writes are already sent in groups of 100.
**Recommended shape:** send the Resource field writes in groups of up to 100, the same way the DTO writes are.
**Brief.** Files: `frontend/src/lib/importPostman.ts` (the Resource-field batch call). Tests: a response body with 101 top-level keys imports without an error.

### BUG-store-trigger-replays-on-remount Search everywhere and Keyboard shortcuts reopen by themselves after leaving the workspace
**Status:** SHIPPED 2026-11-19 (`98472d70`): `TopBar` now skips the counter value seen at mount for Search everywhere and Keyboard shortcuts, like the import dialog. Was: ⚑ promoted 2026-11-14 (owner promoted the whole queue). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-postman-first-run-import`. **Level:** P3. **Size:** S.
**Problem:** if the user opened Search everywhere or the Keyboard shortcuts dialog earlier through its store counter, it opens again by itself when they leave the workspace (for Profile or Admin) and come back. The import dialog had the same bug and `UX-postman-first-run-import` closed it for that dialog only.
**Recommended shape:** the same fix used for the import dialog: skip the counter value already seen when the component mounts.
**Brief.** Files: `frontend/src/components/workspace/CommandPalette.tsx`, the Keyboard shortcuts dialog, `frontend/src/lib/store.ts`. Tests: open the dialog, unmount and remount the workspace, and the dialog stays closed.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-14): found by the Opus reviews of the import feedback, Postman word map and response tools slices

### UX-import-reimport-variable-count The Variables count after a re-import counts rows that already existed
**✅ SHIPPED 2026-11-26** (`cb0d9d68`): the done screen counts only variables the import created.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-import-feedback-gaps`. **Level:** P3. **Size:** S.
**Problem:** after re-importing into an existing project, the "Variables 7" count includes environment rows the project already had, although nothing new is added for them.
**Recommended shape:** count only the variables the import will actually add.

### UX-postman-map-in-app-link Link the Coming from Postman page from inside the app
**✅ SHIPPED 2026-11-26** (`3f403a13`): shipped as an in-app dialog from the account menu's **Coming from Postman**, not a docs link.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-postman-terminology-map`. **Level:** P3. **Size:** S.
**Problem:** the word map is a handbook page only; nothing in the app points to it. The link from the import done screen that this item dropped would come back with it.
**Recommended shape:** a link from the Shortcuts dialog footer or a Help menu, once the app can open a docs page.

### UX-response-timing-direct-sends Show the time breakdown for direct sends
**✅ SHIPPED 2026-12-03** (`b886e205`): a direct send opens the same response-time breakdown as a proxied one when the browser can see its timing (normally always in the desktop app; in the browser build only when the target allows it with `Timing-Allow-Origin` or shares the app's origin); time outside the steps, such as a CORS preflight, shows as an "Other" row. The live walk was still pending when it landed.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-response-tools-gap`. **Level:** P3. **Size:** S.
**Problem:** the DNS / Connect / TLS / Wait / Download breakdown exists only for requests sent through the proxy; the desktop app and localhost targets show the plain time.
**Recommended shape:** use the browser's Resource Timing data for direct sends where the target allows it.

### UX-response-save-binary Saving an image or PDF response gives a working file
**✅ SHIPPED 2026-11-30** (`650b50f9`): the Save icon writes images, PDFs, zips and other binary responses as working files (`.png`, `.pdf`, `.zip`, …); the Body tab shows `[Binary response, N bytes]`; a binary body over the proxy's 10MB limit isn't kept and can't be saved.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-response-tools-gap`. **Level:** P3. **Size:** M.
**Problem:** the response body is kept as text, so the Download icon saves a broken file for a binary response.
**Recommended shape:** keep binary bodies as bytes and save them with the right extension.

### UX-response-timing-redirects A Redirects row in the time breakdown
**✅ SHIPPED 2026-11-30** (`52913fd6`): the response-time popover has a Redirects row first, holding the time of the earlier hops, so the phases add up to the total; hidden without a redirect.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-response-tools-gap`. **Level:** P3. **Size:** S.
**Problem:** the phases cover only the last redirect hop, so a request that followed redirects shows phases that don't add up to the total.
**Recommended shape:** a backend change that reports the time of the earlier hops as a Redirects row.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-16): found by the Opus reviews of the 2026-11-16 night run

### UX-export-legacy-example-credentials Examples saved by an earlier plain Postman import still export their credentials
**Status:** ✅ SHIPPED 2026-11-26 (`b78d677e`). ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-16. **Found:** by the Opus review of `BUNDLE-postman-credential-leaks`. **Level:** P2. **Size:** S.
**Problem:** examples stored by a plain import before 2026-11-16 still hold literal credentials, and the Postman export writes them unmasked whatever the Include credentials checkbox says.
**Recommended shape:** mask them on export unless Include credentials is on, or clean the stored examples once.

### UX-examples-empty-save-current The Examples empty state can save the tab's last response
**✅ SHIPPED 2026-11-26** (`c5b10ea3`).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-16. **Found:** by the Opus review of `BUNDLE-empty-workspace`. **Level:** P3. **Size:** S.
**Problem:** the empty Examples tab offers only **Add example**, which opens the blank form, even when the tab has a response to keep.
**Recommended shape:** also offer saving the tab's last response through the existing prefilled Save as Example flow.

### UX-endpoint-selection-escape Escape clears the endpoint selection
**✅ SHIPPED 2026-11-26** (`73c33f2d`).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-16. **Found:** by the Opus review of `UX-endpoint-move-no-visible`. **Level:** P3. **Size:** S.
**Problem:** a picked set of endpoints can only be cleared with the bar's **Clear selection** button.
**Recommended shape:** Escape in the sidebar tree clears the selection.

### UX-endpoint-selection-shift-arrows Shift+arrow keys extend the endpoint selection
**✅ SHIPPED 2026-12-02** (`0d180356`): `Shift+Up/Down` from a focused endpoint row extends the selection from a fixed anchor and moves focus with it; folders and synced endpoints are skipped.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-16. **Found:** by the Opus review of `UX-endpoint-move-no-visible`. **Level:** P3. **Size:** S.
**Problem:** picking several endpoints works only with the mouse (Ctrl/Cmd+click, Shift+click).
**Recommended shape:** Shift+Up and Shift+Down extend the selection from the focused row, so keyboard users can move several endpoints too.

### UX-login-label-all-endpoints-everywhere Show the default area as All endpoints on every screen
**✅ SHIPPED 2026-11-29** (`26ae9054`): Settings → Auth, its folder picker, *Inherits …*, *Runs as …*, the Run as picker and the palette's Switch login read **All endpoints** while the area has its stock name; an owner-chosen name shows as stored, and the stored name stays *Everything else*. Left as it was: the folder picker's dialog title (`AuthAreaTargetsDialog.tsx` builds it from `area.name`) still reads *Folders and endpoints in “Everything else”*.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-16. **Found:** by the Opus review of `BUNDLE-logins`. **Level:** P3. **Size:** S.
**Problem:** the top-bar login menu now says **All endpoints** for the stock default area, but Settings → Auth and the "Inherits …" label still say *Everything else*.
**Recommended shape:** change only the label shown on those screens, never the stored name.

## Proposed 2026-12-02: follow-ups from the night run's reviews (⚑ promoted 2026-12-02)

### SAKUGA-FX-2-streak-in-store Count the green streak when the Run view is closed
**Status:** ⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02). Was: proposed 2026-12-02. **Found:** by the review of `SAKUGA-FX-2` slice 10. **Level:** P3 (polish). **Size:** S.
**Problem:** only a run that finishes while its Run view is open grows or breaks the **Green streak**.
**Recommended shape:** count the streak in the run store, so a run that finishes while its tab is closed counts too.
**✅ SHIPPED 2026-12-07** (`615cea6e`): a run that finishes with its Run view closed now grows or resets the **Green streak**; a stopped run or a run error leaves it as it was, and reopening a finished run still counts and plays nothing. Built in the run hook (`useRunScenarioSuite.ts`, through `lib/scenarioFinishEffect.ts`), not in the run store, because `lib/store.ts` already imports the run store and importing back would be a cycle; the Run view only plays the animation.

### UX-binary-body-import-curl Import a Postman file body as Binary, and write it in Copy as cURL
**Status:** ⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02). Was: proposed 2026-12-02. **Found:** by the review of `UX-file-upload-body-b`. **Level:** P2. **Size:** S. Slice 3 of `UX-file-upload-body` shipped without it (`af6e589c`).
**✅ SHIPPED 2026-12-07** (`29a186f1`): a Postman `file` body imports as **Binary** naming the file (the tab opens with **Choose the file again**) and drops out of the **What changes** report; **Copy as cURL** and **Show preview** write `--data-binary '@<file name>'` (no body flag when no file is named). `UX-file-upload-body-c` already shipped Form-data File rows, and slice 2 the Binary mode and its sending; this adds the import and the cURL flag.
**Recommended shape:** import a Postman `file` body as **Binary** (it opens with **Choose the file again**), and have **Copy as cURL** write `--data-binary @<file name>`.

### UX-binary-history-restore Don't restore a Binary send's file description as body text
**✅ SHIPPED 2026-12-07** (`2dc4bdb0`): an expanded History row shows a Binary send as its file (a paperclip and its name); **Load into Run** and **Open in new tab** reopen the tab in Binary mode with that file named and **Choose the file again**; What changed reads the tab as Binary. A Raw JSON body shaped exactly like the file description also reads back as Binary.
**Status:** ⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02). Was: proposed 2026-12-02. **Found:** by the review of `UX-file-upload-body-b`. **Level:** P3. **Size:** S. Extends `UX-form-data-history-rows`.
**Problem:** **Load into Run** and **Open in new tab** from an endpoint's History put the recorded file description into the body as text, so Send there sends that description instead of the file.
**Recommended shape:** reopen the tab as **Binary** with **Choose the file again**.

### UX-workflow-a11y-focus-rest Keep focus on Undo and when removing an extract or assertion row
**✅ SHIPPED 2026-12-07** (`60c942ea`).
**Status:** ⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02). Was: proposed 2026-12-02. **Found:** by the review of `UX-workflow-a11y-focus-names`. **Level:** P3. **Size:** S.
**Recommended shape:** **Undo** on the "Removed step" toast moves focus to the restored step, and removing an extract or assertion row keeps focus nearby.

## Proposed 2026-12-02: follow-ups from UX-file-upload-body slice 3 (not promoted)

### UX-enrich-upgrade-to-form-data Let the enrich import switch an Urlencoded endpoint to Form-data
**✅ SHIPPED 2026-12-09** (`6159568b`): the enrich import now switches a saved Urlencoded endpoint to Form-data when the Postman request has file fields, keeping its old fields as Text rows; Form and Raw bodies still stay as saved.
**Status:** Proposed 2026-12-02. **Found:** by the review of `UX-file-upload-body-c`. **Level:** P3. **Size:** S.
**Recommended shape:** when the Postman request has file fields, the enrich import switches an Urlencoded endpoint to **Form-data**, so endpoints imported before slice 3 get their File rows back.

### UX-enrich-form-data-content-type-header Turn off the old Content-Type header when the enrich import switches a body to Form-data
**Status:** Proposed 2026-12-17 (Opus review of `UX-enrich-upgrade-to-form-data`; not promoted). **Level:** P3. **Size:** S.
**Pain:** an endpoint the enrich import switches to Form-data keeps an enabled `Content-Type: application/x-www-form-urlencoded` header row. The send is right (Content-Type is removed from a Form-data send), but the Headers tab misleads. **Shape:** turn that saved header off when the body switches.

### UX-form-data-to-urlencoded-switch Switching Form-data to Urlencoded reads the part list as one key
**✅ SHIPPED 2026-12-17** (`8bb872f1`): switching Form-data to **Urlencoded** now carries the Text rows over (names, values, on/off), leaves File rows out, and no longer reads the saved part list as one key.
**Status:** Proposed 2026-12-02. **Found:** while building `UX-file-upload-body-c`, by reading the code (not reproduced). **Level:** P3. **Size:** S.
**Problem:** switching a Form-data tab to **Urlencoded** with no Urlencoded rows yet reads the saved JSON list of parts as one key (`setBodyMode` in `lib/store.ts`).

## Proposed 2026-12-02: follow-up from UX-file-upload-body slice 1 (⚑ promoted 2026-12-02)

### UX-form-data-history-rows Show a Form-data send as rows in History
**✅ SHIPPED 2026-12-07** (`4168d866`): History and What changed show a Form-data send as name/value rows (a paperclip and the file name for a file), and **Load into Run** and **Open in new tab** reopen it as Form-data rows with **Choose the file again**. A secret retyped over a `[redacted]` field is masked again in the shared row, Send pauses on one, and repeated field names keep separate rows. The same follow-up for Urlencoded is proposed as `UX-urlencoded-history-repeated-keys`.
**Status:** ⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02). Was: proposed 2026-12-02. **Found:** by the review of `UX-file-upload-body-a`. **Level:** P2. **Size:** S.
**Problem:** a saved endpoint's History records a Form-data send as a JSON list of its parts. History and What changed show it as text, and **Load into Run** or **Open in new tab** put that list into **Raw**, so pressing Send there would send the list as text with no files.
**Wanted:** the parts shown as rows in History and What changed, and a restore that reopens the Form-data rows with **Choose the file again**, as the Scratchpad journal already does.

## Proposed 2026-12-02: follow-ups from SAKUGA-FX-2 slice 2 (⚑ promoted 2026-12-02)

### SAKUGA-FX-2-slider Add a shadcn Slider component before the Tune it panel needs it
**Status:** ⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02). Was: proposed 2026-12-02. **Found:** while building the Profile page's Volume control in `SAKUGA-FX-2` slice 2. **Level:** P3 (polish). **Size:** S.
**Problem:** the app has no shared Slider component, and the Tune it panel (slice 3) needs about 65 strength sliders (0 to 150 %, step 5), so each would be a bare range input styled by hand.
**Recommended shape:** add the shadcn Slider (Base UI) to `components/ui/`, use it for Volume on Profile and for the Tune it strength rows, labelled per row.
**✅ SHIPPED 2026-12-07** (`1bec024c`): `components/ui/slider.tsx` (Base UI, single thumb) replaces the native range inputs for **Volume** and every Tune it strength row. It takes the brand accent in Wanderer and Duelist and shows a focus ring on the thumb; range, step and the disabled behaviour are unchanged. Volume is named by `aria-label`, not a label `htmlFor`.

### SAKUGA-FX-2-level-preview Preview the chosen level when it changes between two non-Off levels
**Status:** ⚑ promoted 2026-12-02 (owner promoted every proposal listed to them on 2026-12-02). Was: proposed 2026-12-02. **Found:** by the review of `SAKUGA-FX-2` slice 2. **Level:** P3 (polish). **Size:** S.
**Problem:** the power-up plays only when effects turn on from Off, so moving from Subtle to Bold or Go crazy shows nothing, and the user cannot tell what the new level looks like until they send something.
**Recommended shape:** replay the power-up (a short preview of the new level) when the level changes between two non-Off levels, through the same hook, quietly under reduced motion.
**✅ SHIPPED 2026-12-07** (`9d40961c`): `usePowerUpEffect` plays the power-up on every change to a non-Off level, so Bold, Go crazy and Anime opening preview when picked. Moving to Subtle and to Off draws nothing (Off still clears the canvas) and reduced motion stays quiet. No rate limit, so fast cycling through Search everywhere's **Anime effects: next level** replays it each time.

## Proposed 2026-11-30: found by the Opus reviews of the 2026-11-29 night run (not promoted)

### UX-login-rename-box-shown-name Open the default area's rename box with the name it shows
**Status:** ✅ shipped 2026-12-17 (`82d310f2`). Was: proposed 2026-11-30. **Found:** by the Opus review of `UX-login-label-all-endpoints-everywhere`. **Level:** P3. **Size:** S.
**Problem:** the default area reads **All endpoints** on every screen, but its rename box opens with the stored name, *Everything else*, so the box starts with a name the user never saw.
**Recommended shape:** open the box with the name the area shows (**All endpoints**), and save nothing when that name is submitted unchanged, so the stored name stays *Everything else* until the user types another.

### UX-workflow-run-note-into-view Bring the redacted pause note into view after a re-run click in History
**Status:** ✅ shipped 2026-12-17 (`53b3f72a`). Was: proposed 2026-11-30. **Found:** by the Opus review of `UX-workflow-rerun-failed-redacted-check`. **Level:** P3. **Size:** XS.
**Problem:** **Re-run failed steps** and the step restart icons sit in History at the bottom of the Run view, while the amber `[redacted]` pause note and the blocked-re-run banner show higher up, so a click can seem to do nothing.
**Recommended shape:** when the click came from History, scroll the pause note or the banner into view.

### LOGIN-STAGE-MOTION-pulse-finish Let the Sharingan's sign-in pulse finish when a wrong password comes back early
**Status:** ✅ shipped 2026-12-17 (`4816c207`). Was: proposed 2026-11-30. **Found:** by the Opus reviews of `LOGIN-STAGE-MOTION-blink`. **Level:** P3. **Size:** XS.
**Problem:** the blink now runs its whole 0.9s whatever the request does, but the eye's pulse (`eye-pulse`) is still tied to the request, so on a fast wrong password the eye snaps back to its normal size mid-pulse.
**Recommended shape:** start the pulse on the change to signing in and end it on its own animation end, the way the blink does.

### UX-response-image-preview Show an image response as an image in the Body tab
**Status:** ✅ shipped 2026-12-17 (`20babeea`). Was: proposed 2026-11-30. **Found:** by the Opus review of `UX-response-save-binary`. **Level:** P3. **Size:** S.
**Problem:** an image response now saves as a working file, but its Body tab shows only the note `[Binary response, N bytes]`, so the user has to save the file to see the picture.
**Recommended shape:** show the image itself in the Body tab from the response's `bodyBase64` and content type, keeping the bytes in memory only.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-14): found by the Opus reviews of My recent sends and the tab gestures

### UX-recent-sends-search Search my recent sends by name or URL as you type in Search everywhere
**✅ SHIPPED 2026-11-26** (`a9cb3af9`): a typed Search everywhere query now finds kept sends by endpoint name, method or URL as `Send` rows that do Load into Run, ranked after other kinds on a tie (shipped as one `Send` kind in the ranked list, not a separate group).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-postman-history-global`. **Level:** P3. **Size:** S.
**Problem:** Search everywhere lists only the 5 newest sends when its box is empty, so "what I sent on Tuesday" still needs the sidebar or a trip into the endpoint's History.
**Recommended shape:** once something is typed, match the kept sends by endpoint name, method and URL and list them as a results group.

### UX-recent-sends-pinned Keep My recent sends reachable at the bottom of the sidebar
**✅ SHIPPED 2026-11-26** (`6054c1eb`).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus re-review of `UX-postman-history-global`. **Level:** P3. **Size:** S.
**Problem:** the section sits inside the scrolling sidebar, between Resources and Workflows, so a long Resources list pushes it out of sight.
**Recommended shape:** pin the section at the bottom of the sidebar, outside the scrolling area, still collapsible.

### UX-tabs-preview-setting A setting to turn preview tabs off
**✅ SHIPPED 2026-11-30** (`36f9cf70`).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-14. **Found:** by the Opus review of `UX-tabs-postman-gestures`. **Level:** P3. **Size:** S.
**Problem:** a user who wants every click to keep its tab has no way to say so; Postman has a setting for it.
**Recommended shape:** a user setting (kept in this browser) that makes every sidebar click open a normal tab.

### Open owner decision: double-clicking a sidebar endpoint keeps the tab and also starts a rename
**Status:** Open question, raised 2026-11-14 by the Opus review of `UX-tabs-postman-gestures`. For members who can edit, a double-click on an endpoint's name keeps the preview tab and also starts renaming it, because the owner earlier asked for double-click to rename. Postman's own double-click only keeps the tab. Decide whether the double-click should keep the tab only (rename stays in the **…** menu and right-click menu) or keep both. **Decided 2026-12-07: keep the tab only; shipped (`e3f2df66`).**

## ⚑ Promoted 2026-11-25 (proposed 2026-11-15): found by the docs notes of the four landings of that day

### HIST-MASK-URL-SECRETS History masks Secret variable values in the sent URL
**SHIPPED 2026-11-25** (`34243d17`): the History row stores the URL with every Secret variable value (and sent credential) as `[redacted]`, in path and query, typed or URL-encoded; values under 6 characters stay visible, except a value typed over a masked path segment. Send pauses on a path segment still holding `[redacted]`. Older entries are not backfilled.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal); proposed 2026-11-15; ranked in `priorities.md` row 56. **Found:** by the called-URL slice (`UX-env-switch-stale-response-b`, `bd9a439e`). **Level:** P2. **Size:** S. Reviewer required (credentials).
**Problem:** History stores the sent URL with Secret variable values in clear, readable by every member in the History list and on a History tab's Recorded side. The response header's called-URL line masks them, and History's request body already does.
**Recommended shape:** mask the URL's Secret variable values (plain and URL-encoded) before the History row is saved, as the body already is.
**Brief.** Its own slice because it changes how credentials are stored. File: `frontend/src/hooks/useExecuteRequest.ts` (`redactSharedRequest(request, credentialKeys).url`). Test: a Send with a Secret variable in the URL stores `[redacted]` in its History row; a value shorter than 6 characters stays visible, as elsewhere.

### UX-import-shortcut-ctrl-o Ctrl/⌘+O opens Import, like Postman
**Status:** ✅ SHIPPED 2026-11-26 (`c289f7e1`). ⚑ promoted 2026-11-25 (owner promoted every review proposal); proposed 2026-11-15; ranked in `priorities.md` row 57. **Found:** by the shortcut-list slice (`UX-postman-shortcut-map`). **Level:** P2. **Size:** S.
**Problem:** Postman's `Ctrl/⌘+O` opens its full Import. Postboy has no key for Import, so the shortcut list's Import cell in the **In Postman** column is empty on purpose.
**Recommended shape:** `Ctrl/⌘+O` opens the Import dialog (the top bar's **Import Postman / OpenAPI**), the same on web and desktop; the shortcut list and the README table gain the row.
**Brief.** Files: `pages/WorkspacePage.tsx` (the key handler), `components/ShortcutsDialog.tsx`. Trap: in a browser `Ctrl+O` is Open file; check that the page can take it (owner preference 6, 15: decide from big-app precedent).

### UX-env-switch-stale-response-c Mark a response sent in an environment when No Environment is selected
**Status:** ✅ SHIPPED 2026-11-26 (`97e3f495`). ⚑ promoted 2026-11-25 (owner promoted every review proposal); proposed 2026-11-15; ranked in `priorities.md` row 58. **Found:** the split-off half of `UX-env-switch-stale-response-b`. **Level:** P3. **Size:** S.
**Problem:** a response sent in Local stays unmarked after the user switches to **No Environment**, because the **From <name>** marker needs a selected environment to compare against, and the code can't tell "nothing selected" from "the environment list is still loading".
**Recommended shape:** show the marker once the environment list has loaded and the selection is empty, with the tooltip "Sent with Local; no environment is selected now", and no marker while the list loads.
**Brief.** Files: `frontend/src/components/response/ResponseViewer.tsx`, `frontend/src/stores/executionStore.ts`. Tests: a response sent in Local shows the marker after switching to no environment, and none while the list loads.

### UX-palette-narrow-window-drawer New folder and New project from Search everywhere open the sidebar drawer on a narrow window
**Status:** ✅ SHIPPED 2026-11-26 (`15ed5bfd`). ⚑ promoted 2026-11-25 (owner promoted every review proposal); proposed 2026-11-15; ranked in `priorities.md` row 59. **Found:** by the Search everywhere commands slice. **Level:** P3. **Size:** S.
**Problem:** on a narrow window the sidebar is a drawer, and while it is closed the **New folder** and **New project** commands open a row nobody can see: nothing visible happens.
**Recommended shape:** open the drawer first.
**Brief.** File: `pages/WorkspacePage.tsx`: open the drawer when `pendingNewFolderProjectId` or `isCreatingProject` is set while `sidebarOverlay` is true, as `handleShowWorkflows` does.

### UX-workflow-step-send-check-lines A Workflow step's Send result lists every check, not only the failed ones
**Status:** ✅ SHIPPED 2026-11-26 (`8952d580`). ⚑ promoted 2026-11-25 (owner promoted every review proposal); proposed 2026-11-15; ranked in `priorities.md` row 60. **Found:** by the step Send slice (`UX-workflow-dryrun-chain`). **Level:** P3. **Size:** S.
**Problem:** the **N/M pass** badge counts the step's per-thread checks and the Send result lists only the failed ones as text under **Failed checks**, so the passed checks can't be read.
**Recommended shape:** the Send result lists each check's pass or fail line.

### UX-sync-folder-counts-across-environments Count a synced folder's endpoints across every shared environment contract
**Status:** ✅ SHIPPED 2026-11-26 (`c4ae4666`). ⚑ promoted 2026-11-25 (owner promoted every review proposal); proposed 2026-11-15; ranked in `priorities.md` row 61. **Found:** by the sync folder slice (`UX-sync-folder-fragmentation`, `638d7c4a`). **Level:** P3. **Size:** M.
**Problem:** folder membership is counted per imported document, so while environments run different code a shared endpoint can flip between a folder and its parent from one deploy's push to the next (the environments take turns, as for name and description under ADR 038).
**Recommended shape:** count folder membership across all of the project's shared environment contracts, not just the pushed document.
**Brief.** Files: `backend/app/Services/SourceSync/FolderCollapse.php`, `OpenApiMapper.php`, `OpenApiImportService.php`. Trap: personal (local) pushes stay on their own document (ADR 037); amend ADR 029's 2026-11-12 amendment when it ships.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-19): found by the Opus review of UX-contract-save-wrapped-list

### UX-contract-link-existing-list-shape Linking an existing Resource to a list response should default to List inside data
**✅ SHIPPED 2026-11-26** (`40a954f5`).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-19. **Found:** by the Opus review of `UX-contract-save-wrapped-list`. **Level:** P2. **Size:** S.
**Problem:** when the user links a Resource that already exists from the endpoint's Resource picker on a response that is a list, the shape stays Object, so the Contract view and the drift checks read the wrong shape until the user changes it by hand.
**Recommended shape:** on a list response, default the shape to List, inside `data`, as Save as Resource now does.

### UX-contract-save-paginated-response Save as Resource on a paginated response should set the shape to Paginated
**✅ SHIPPED 2026-11-30** (`74d0ab9b`): also covers linking an existing Resource; a body with extra root keys keeps the plain-object save.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-19. **Found:** by the Opus review of `UX-contract-save-wrapped-list`. **Level:** P3. **Size:** M.
**Problem:** a response with `data` plus `links` and `meta` is saved as a plain object Resource; only a lone `{data:[…]}` list is recognised.
**Recommended shape:** create the item Resource and set the shape to Paginated, with `links` and `meta` known.

### UX-shared-auth-variable-only-author-has Tell teammates when an endpoint's auth uses a variable only its author defined
**✅ SHIPPED 2026-11-26** (`3b59f085`).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-19. **Found:** by the Opus review of `UX-pasted-token-warning`. **Level:** P2. **Size:** S.
**Problem:** **Move to my variable** saves the token as the mover's own override, so the shared endpoint now sends `{{bearer_token}}` and a teammate who has not defined that variable gets a silent 401.
**Recommended shape:** when an endpoint's auth uses a variable only the author (or no one) has a value for, say so for the other members, so a moved token never becomes a silent 401.

### UX-account-menu-on-profile-and-admin Give the Profile and Admin page headers the same avatar menu
**Status:** **SHIPPED 2026-12-06** (`a87f97d3`): the Profile, Admin Users and Admin Projects headers show the shared avatar account menu (`components/AccountMenu.tsx`) in place of their theme, sparkles, shortcuts and Log out buttons. ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-19. **Found:** by the Opus review of `UX-top-bar-labels`. **Level:** P3. **Size:** S.
**Problem:** the workspace top bar now keeps the account actions (Profile, Refresh all data, Toggle theme, Keyboard shortcuts, Log out) in an avatar menu, while the Profile and Admin pages keep their own header icons (theme, shortcuts, Log out).
**Recommended shape:** show the same avatar menu in those headers, so the account actions sit in one place on every screen.

## ⚑ Promoted 2026-11-25 (proposed 2026-11-25): follow-ups from the overnight run's reviews

⚑ Promoted 2026-11-25 by the owner (every review proposal). Each came from a docs note or an Opus review of a slice that landed on 2026-11-24 or 2026-11-25.

### UX-sync-query-param-sample-send An empty query param is sent with its sample in the Run view
**SHIPPED 2026-11-29** (`85ce335f`; drop at the next ranking).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the docs note of `UX-sync-query-param-samples`. **Level:** P2. **Size:** M.
**Pain:** a synced endpoint's required `per_page` shows `sample: 15`, but Send leaves it out, so the first Send fails. **Shape:** in the Run view only, fill an empty enabled query row with its sample the way a body sample is sent (sent, never saved).

### UX-restore-workflow-tabs Saved Workflow tabs come back after a reload
**✅ SHIPPED 2026-12-06** (`07f8bea3`): saved Workflow tabs reopen in Edit view with their project selected; a never-saved new Workflow is dropped, and a Workflow deleted elsewhere closes its tab by itself without landing on Reopen Closed Tab. Unsaved edits, the Run or Edit view and a linked run stay memory-only.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the docs note of `UX-restore-tabs-after-reload`. **Level:** P2. **Size:** S.
**Pain:** endpoint tabs survive a reload but Workflow tabs don't. **Shape:** a saved Workflow has a real id and its address already opens it: restore those tabs and drop any whose Workflow was deleted. Unsaved new Workflows (temporary ids) stay excluded.

### UX-restore-workflow-view Restore a Workflow tab's Run or Edit view after a reload
**Status:** ✅ shipped 2026-12-17 (`454eb39c`). Was: proposed 2026-12-07 (Opus review of `UX-restore-workflow-tabs`). **Level:** P3. **Size:** S.
**Pain:** a restored Workflow tab always reopens in Edit view, even when it was in Run view. **Shape:** remember each saved Workflow tab's view mode across a reload, if the owner finds the reset annoying; nothing recorded asks for it yet.

### UX-get-body-desktop-direct Send a GET with a body to localhost and private hosts from the desktop app
**Status:** ✅ shipped 2026-12-17 (`4996335c`). Was: proposed 2026-12-07 (Opus review of `UX-body-mode-file-upload-question`). **Level:** P3. **Size:** M.
**Pain:** a GET body goes through the Postboy server for public addresses, but one to localhost or a private host can't be sent, because the browser's fetch refuses it. **Shape:** the desktop app sends it through Electron's main process, as Postman desktop does.

### UX-firefox-playwright-project Add a Playwright Firefox project to the e2e container
**Status:** proposed 2026-12-07 (Opus review of `UX-firefox-effects-performance`; not promoted). **Level:** P3. **Size:** S.
**Pain:** no lane or test can measure motion in Firefox, so the lighter Firefox path shipped without before and after frame times. **Shape:** a Firefox project in `docker compose run --rm e2e` that measures the sign-in stage and a Go-crazy chromatic split, and checks them against regressions.

### UX-path-param-metadata Give path params the same metadata as query params
**Status:** ✅ shipped 2026-12-17 (`6273af37`). Was: proposed 2026-12-07 (Opus review of `ENUM-LABELS-FROM-SYNC`). **Level:** P3. **Size:** M.
**Pain:** a path param has no type, enum or labels, so a path enum such as `/orders/{status}` stays a text box. **Shape:** carry type, enum values and labels for path params, so it gets a dropdown that reads `1 — Pending`.

### UX-curl-import-binary-body Import `--data-binary @file` from cURL as a Binary body
**Status:** ✅ shipped (`4523f64d`, `f20f7d42`). Was: proposed 2026-12-07 (Opus review of `UX-binary-body-import-curl`; not promoted). **Level:** P3. **Size:** S.
**Pain:** **Copy as cURL** now writes `--data-binary '@books.csv'` for a Binary request, but the cURL import (`parseCurl.ts`) reads it as a Raw body holding the text `@books.csv`, so a copied Binary request pastes back wrong. **Shape:** read `--data-binary @<file>` as a Binary body naming the file, the way `-F name=@file` already becomes a File row.

### UX-logout-dialog-save-endpoints Offer Save all in the log-out dialog
**Status:** ✅ shipped 2026-12-17 (`a8b62cbb`). Was: proposed 2026-12-07 (Opus review of `UX-warn-unsaved-secret-drafts`). **Level:** P3. **Size:** S.
**Pain:** when the **Unsaved changes** dialog warns about endpoint tabs holding a typed secret, the only ways out are **Log out anyway** (the secret comes back blank) or **Cancel** and saving each tab by hand. **Shape:** a **Save all** action in the dialog that saves the unsaved endpoint tabs first, then logs out.

### IAM-SSO-recheck-end-reason Say why the daily iSupply check ended a session
**Status:** proposed 2026-12-17 (Opus review of `IAM-SSO-revoke-idle`; not promoted). **Level:** P3. **Size:** S.
**Pain:** when the daily check ends a session, the next visit says "Your session expired", although the person's personal sync codes may already be deleted. **Shape:** show the real iSupply reason at that next visit.

### IAM-SSO-recheck-no-session Cover code holders who have no stored iSupply session
**Status:** proposed 2026-12-17 (Opus review of `IAM-SSO-revoke-idle`; not promoted). **Level:** P2. **Size:** M.
**Pain:** someone who logs out and then leaves the company keeps working personal sync codes, because there is no refresh token left to check with. **Shape:** to be designed.

### UX-urlencoded-history-repeated-keys Keep repeated Urlencoded field names as separate rows when restoring from History
**Status:** ✅ shipped 2026-12-09 (`803f6678`); proposed 2026-12-07 (Opus review of `UX-form-data-history-rows`; not promoted). **Level:** P3. **Size:** S.
**Pain:** restoring an Urlencoded recording with a repeated field name (`tags=red&tags=blue`) gives two rows the same id, so editing one edits both and deleting one deletes both. The Form-data restore now uses each of the tab's own rows once; the Urlencoded path still matches by name without using a row up. **Shape:** the same pairing the Form-data restore uses (`spare.splice`), with a test for two fields of one name.

### UX-link-resource-paginated-extra-keys Link an existing Resource on a paginator body with extra root keys
**✅ SHIPPED 2026-12-17** (`69b40ac1`).
**Status:** proposed 2026-12-07 (Opus review of `UX-contract-save-paginated-extra-keys`; not promoted). **Level:** P3. **Size:** S.
**Pain:** Save as Resource now links a paginator body with extra root keys (such as `success`) as Paginated and saves those keys on the endpoint, but **Use existing resource** still needs a body with only `data`, `links` and `meta`, so the same response behaves differently on the two paths. **Shape:** offer Paginated on the link path too and save the extra keys on the endpoint, as Save as Resource now does.

### UX-no-leave-prompt-for-endpoint-drafts No browser "Leave site?" prompt when only endpoint tabs are unsaved
**✅ SHIPPED 2026-11-26** (`0028b87a`).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the docs note of `UX-restore-tabs-after-reload`. **Level:** P2. **Size:** S.
**Pain:** unsaved endpoint edits now survive a reload, so the browser's prompt is friction a Postman user doesn't get. **Shape:** warn on reload only when a Workflow tab is unsaved, as the logout prompt does.

### UX-scratchpad-auth-mask Mask the quick request's Auth token
**SHIPPED 2026-11-29** (`5da246a7`; drop at the next ranking).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the Opus review of `BUNDLE-scratchpad`. **Level:** P3. **Size:** S.
**Pain:** the quick request's Auth tab shows the token in clear text and its request log keeps it. **Shape:** mask the token with a reveal toggle, and mask its value in the Scratchpad request log.

### OFFICIAL-PROJECT-MARKER An Official badge on the Postboy API project
**SHIPPED 2026-11-29** (`a8c09de3`; drop at the next ranking).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the Opus review of `POSTBOY-API-PROJECT` slice (a). **Level:** P3. **Size:** S.
**Pain:** the Postboy API project looks like any other project in the list. **Shape:** an **Official** badge in the project list with the tooltip "Postboy's own API, kept current on each deploy. View-only."

### OFFICIAL-PROJECT-SETUP-IN-DEPLOY Run the official project's setup in the deploy step
**SHIPPED 2026-11-29** (`fb36b8f9`; drop at the next ranking).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the Opus re-review of `POSTBOY-API-PROJECT` slice (b). **Level:** P3. **Size:** S.
**Pain:** the Postboy API project's login link and the sync endpoint's `Bearer {{syncCode}}` are set only when an admin reruns `php artisan postboy:official-project` by hand after the first deploy push. **Shape:** run the command in the deploy step after the push. This changes CI, so the owner decides.

### DEFAULT-LOGIN-EXTRA-FIELDS Extra fixed body fields for a project's Default login
**✅ SHIPPED 2026-11-26** (`d41eaee4`): on every login, not only the Default login.
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the Opus review of `POSTBOY-API-PROJECT` slice (b). **Level:** P3. **Size:** S.
**Pain:** the Default login sends only a username and password, so a login route that also needs a fixed field (such as `device_name`) can't be used. **Shape:** let the login step send extra fixed body fields.

### SYNC-FORBIDDEN-EXAMPLE Read a documented 403 as a From contract example
**SHIPPED 2026-11-29** (`d7926da5`; drop at the next ranking).
**Status:** ⚑ promoted 2026-11-25 (owner promoted every review proposal). Was: proposed 2026-11-25. **Found:** by the Opus review of `SYNC-ERROR-EXAMPLES`. **Level:** P3. **Size:** S.
**Pain:** senders whose routes check permissions document a 403 that no example shows. **Shape:** a documented 403 with a JSON body becomes **From contract · forbidden**, like the 401, 404 and 422 ones.

## ⚑ Promoted 2026-11-26: Sakuga effects, round two

### ⚑ SAKUGA-FX-2 Anime effects everywhere: a level picker, 65 effects, sound and a Tune it panel
**Status:** ⚑ promoted 2026-11-26 by the owner, ranked at the top of *Next up* in `docs/product/priorities.md`. **Level:** P3 (delight; the owner wants it as the thing that impresses users). **Size:** L in total, built as eleven slices of S or M. **Progress 2026-12-02:** slices 1 to 10 built (9b is `45ca9cce`) and slice 11's `DESIGN.md` section written (`7e6e3060`); open until the slice 11 live walk is done.

**The owner's words:** after trying the shipped effects in production, *"THEY'RE SO SUBTLE !! … I want effects for even the very mundane stuff like switching active tab, writing something, search animations... etc. Go crazy !"*; after three rounds of a clickable demo, *"I LOVE it! … lock everything in with full design and details ready to implement it (bring it high into the backlog as something impressive for the users)"* (all 2026-11-26).

**Problem:** the nine shipped effects (`SAKUGA-FX` a, b, c) are too subtle and fire only on a few results, so users barely notice them.

**Recommended shape (approved by the owner in the demo, owner preference 29 met):**
- The Anime effects switch becomes a level picker: **Off / Subtle** (today's nine, unchanged) **/ Bold / Go crazy / Anime opening**, remembered per browser, Off by default.
- 56 new effects on everyday actions: tabs, typing, Search everywhere, the sidebar tree, request editors, menus, dialogs, environments, sign-in and sign-out, import, empty states, sync and Workflows; each has its own light (Wanderer: ink and dust) and dark (Duelist: shards, scan lines, gold) look.
- A step combo inside one Workflow run and a green-streak badge for passing runs in a row. Nothing grows with the number of Sends (owner preference 20).
- Sound, off by default, synthesized with WebAudio. Every sound starts on its action and cuts the one still playing (owner preference 21). The typing and endpoint-hover ticks are on by default once Sound is on. There are no pitched beeps.
- A **Tune it** panel on the Profile page: per-effect on/off and strength, and per-sound on/off.
- Reduced motion turns every visual off. No effect flashes more than 3 times a second, and none delays state or blocks input.

**Brief.** The full design, the catalogue (one row per effect with its real trigger file), the engine and sound changes, the safety rules and the eleven slices with their tests live in **`docs/plans/SAKUGA-FX-2.md`**. That spec wins over this summary. The visual and audio reference is the demo in `docs/prototypes/sakuga-fx-demo/` (open `index.html`). Build the slices in the spec's order; slice 1 (settings model, engine, sound engine) blocks the rest.

**Open (the owner decides; the spec's section 7 gives a recommendation for each):**
- The default level for everyone: ship Off, then move to Subtle after a week of feedback?
- Whether sounds still play under reduced motion.
- Whether the constant visual decorations (typing, focus, hover) start off in Tune it.
- Parking the sync-conflict effect, because the app has no conflict state.

## Proposed 2026-11-24: the owner's official Postboy API project, Sakuga effects, and four additions

Two owner requests from one message (2026-11-24, `/product-owner`), plus four additions the product owner suggests around the first. **Status per entry.** `SAKUGA-FX` is ⚑ promoted by the owner's direct instruction. `POSTBOY-API-PROJECT`, `SYNC-READINESS-REPORT`, `SYNC-ERROR-EXAMPLES` and `OFFICIAL-PROJECT-STARTER-WORKFLOWS` are ⚑ promoted 2026-11-24 (*"go with your recommendation, approve all four additions except for #1"*). `SYNC-SENDER-KIT` was promoted later that day, after the owner had the scripts explained (*"YES OFC ! I approve"*).

### ⚑ SAKUGA-FX Optional anime-style hit effects ("Sakuga effects"), off by default, themed per world
**Status:** slice (c), the polish pass, ✅ SHIPPED 2026-11-26 (`043be1c9`): lettering only on Workflow run results and the theme switch, softer dust, heavier failures. ⚑ promoted 2026-11-24 by the owner. Not 🎨-gated: the owner asked the implementing agent to design it, ship it behind a default-off switch and push, and will judge it from real users' feedback afterwards (owner preference 31). **Level:** P3. **Size:** L, built as three slices in order (a, b, c below).

**The owner's words:** *"I've seen and LOVED sakuga vfx, integrate it into our UI but make it toggelable from under the theme toggle with the default off, until I decide it's good enough to be our default, keep it as an option and gather feedback for it (Also do a bunch of UI/UX audits to make sure it fits our whole theme both in dark and light mode and customize it to suit both, like I can imagine dark mode effects being futuristic and different than desert-dawn-style dark mode of primitive animations, again you can let the implementing agent do its best to fit the app theme itself with a bunch of UI/UX work to make it looks good and push, and I'll give it feedback afterwards from actual users)"*

**What Sakuga VFX is** (read 2026-11-24 from its README, not its code): `finktheartist/sakuga-vfx` on GitHub, MIT licensed, live gallery at `https://sakuga-vfx.vercel.app`. Twelve web components (`<sakuga-button>`, toggle, slider, checkbox, radio, input, tabs, progress, rating, toast, tooltip) that react like anime "sakuga" key animation: a press squashes then bursts, smoke puffs and wedges fly, a tick draws itself, Japanese sound-effect lettering lands (ドン!, ズザッ, ゴゴゴゴ). All effects draw on **one canvas over the page** (pointer events off) from a shared ~40 KB core (springs, effects layer, lettering as vector paths). Colours are `--sk-*` CSS variables (`--sk-ink`, `--sk-card`, `--sk-pri`, `--sk-acc` …). The README says reduced motion turns every effect off and keeps the springs and state changes. Its author tested it only in headless Chromium. The toggle uses a 500 KB, 43-frame AI-generated sprite sheet in lavender.

**Problem:** none; this is delight. The owner wants the anime feel in Postboy as an option to try on real users before deciding whether it becomes the default.

**Recommended shape (settled; the implementing agent decides the visual details):**
- **One switch, under Toggle theme.** In the top bar's avatar menu, directly below **Toggle theme**: **Anime effects** with a sparkles icon, an on/off state and a small **Beta** tag; hover explains it (owner preference 23): *"Sakuga-style hit effects on Send, Save and Workflow runs. Off by default."* The same switch in Search everywhere (**Toggle anime effects**), and on the Profile and Admin page headers wherever their own theme toggle sits. **Off by default**, remembered per browser like the theme.
- **Effects at moments, not on every keystroke.** Postboy is used for hours at a stretch (PRODUCT.md), so effects mark results, never typing, scrolling, hover or tree clicks. Candidate moments: Send result (a burst on 2xx, a heavier "crack" with a small shake on 4xx/5xx, nothing on a network error), Save, a Workflow run finishing (pass burst / fail crack) and its progress "charging", a toast landing, a checkbox ticking in the rule editors, the theme switch itself. Never Sakuga's per-keystroke input dust.
- **Two worlds, two effect styles** (DESIGN.md: Wanderer is desert day, Duelist is desert night). **Wanderer (light):** hand-drawn, primitive ink — sand and dust puffs, terracotta brush bursts, ink-stroke lettering, slightly rough timing like hand-drawn frames. **Duelist (dark):** futuristic — ice-cyan holographic shards, thin scanline or glitch flicker, gold-trim sparks, glow, crisp HUD-style lettering. Colours come from the theme's own tokens, never Sakuga's lavender/pink defaults.
- **Never in the way.** Effects play after the state change and never delay it, stay short (about 400 ms or less), never hide a response or dialog text for more than a frame, and cost nothing when off.
- **Reduced motion wins.** With `prefers-reduced-motion: reduce` effects stay off; the menu item is disabled with a hover saying why (owner preference 21).

**Brief.**
- *Decisions already made:* default off; the switch sits under Toggle theme; per-world styles as above; the owner wants it **pushed** once done and will collect users' feedback themselves; feedback rows go to `docs/product/feedback.md` as they come.
- *How to bring it in (CLAUDE.md Rule 6: Tailwind + shadcn only, no competing UI library, no CSS files):* do **not** use Sakuga's custom elements or replace our shadcn controls. Port only its effects core (the one overlay canvas, springs, particles, lettering) into a TypeScript module, e.g. `frontend/src/lib/sakuga/`, keep the MIT notice and a credit line in that folder, and fire effects from our existing components through one small hook or function (e.g. `playEffect(el, 'send-ok')`). Load the module with a dynamic `import()` only when the switch is on, so the bundle is unchanged for everyone else. Do not ship the 500 KB sprite-sheet toggle.
- *Files known to be touched:* `frontend/src/lib/store.ts` (the persisted `theme` lives here; add the effects flag beside it, Rule 5: UI state in Zustand), `frontend/src/components/workspace/TopBar.tsx` (the avatar menu's **Toggle theme** item, about line 501), `frontend/src/components/workspace/CommandPalette.tsx` (the `toggle-theme` action, about line 256), `frontend/src/pages/ProfilePage.tsx` and `AdminUsersPage.tsx` / `AdminProjectsPage.tsx` (their own theme toggles), `DESIGN.md` (a short "Anime effects (optional)" motion section per world). Find the Send, Save, toast and Workflow-run call sites from there.
- *Copy for the timing and restraint:* the sign-in stage motion (`LOGIN-STAGE-MOTION`, `components/auth/`, `lib/loginLight.ts`) is the existing precedent for theme-specific motion and its review findings. Keep the sign-in stage's own motion as it is; effects run in the workspace.
- *Performance traps:* one canvas for the whole app; `requestAnimationFrame` only while an effect is alive; a particle cap; a 50-thread Workflow run plays one effect per step or per run, never per thread (precedent: `UX-workflow-run-render-cost`). Canvas over modals: make sure it never intercepts clicks (pointer events off) and does not sit over the Base UI dialog focus trap in a way that breaks screen readers (`aria-hidden`).
- *Slices:* **(a)** the engine, the switch in all three places, reduced motion, and Send + Save effects in both worlds. **(b)** Workflow run progress and finish, toasts, rule-editor checkboxes, the theme switch. **(c)** the audit pass the owner asked for: run the `impeccable` critique and polish and a `ux-audit` look-and-feel pass on the effects in light and dark, walk every moment in Playwright with screenshots mid-effect in both themes, fix what fails, and note in `Decisions:` what was tuned and why.
- *Tests that prove it is done:* off by default and remembered after reload; the menu item, the palette command and the Profile/Admin toggles change the same flag; with the flag off the effects module is never imported and no canvas is mounted; with reduced motion the item is disabled and nothing plays; a 2xx Send and a 4xx Send each ask for their effect (spy on the effect function); a Workflow run with many threads asks for one finish effect. Playwright light + dark walk is required (styling).
- *Docs:* the handbook page that covers the theme and account menu, `features.md`, `DESIGN.md`.
- *Known trap:* scripted keyboard and Select clicks in Playwright are unreliable (CLAUDE.md §9); time screenshots to land mid-effect (effects are short).

### POSTBOY-API-PROJECT An official "Postboy API" project: every Postboy endpoint, with notes and examples, kept current by Postboy syncing itself
**Slice (a) SHIPPED 2026-11-25** (`768b4507`): Scramble export of Postboy's own API, the `postboy:official-project` command, every account a view-only member (admins edit), the reserved `postboy` integration key and the deploy self-push step. **Slice (b) SHIPPED 2026-11-25** (`fab0d6f7`): an example on every request and response field, a Default Auth that logs in through `POST /api/auth/login` with each member's own `{{email}}` / `{{password}}`, the sync endpoint's `Bearer {{syncCode}}`, and the three empty personal variables, set by rerunning `postboy:official-project` after the first deploy push. The production environment flag was not part of that commit.
**Status:** ⚑ promoted 2026-11-24; the owner chose the recommended visibility (*"go with your recommendation"*). **Level:** P2. **Size:** L, two slices.

**The owner's words:** *"So I noticed postboy doesn't have official project for postboy endpoints themselves. We did integrate manually with other projects like WMS or PMS, but some projects I don't have the repo for also wants to integrate, some aren't even written with laravel, so for those I can just expose the sync endpoint and they can use it for their own projects to make custom commands or logic calling it. So I want Postboy's endpoints to be available as an official projects with full examples and notes and everything for all end points as we have full access to them!"*

**Problem:** teams whose repos the owner can't touch, some not on Laravel, want to push their contracts into Postboy. Today the only sender is PMS's own `php artisan postboy:sync` command, and the push is documented only in markdown files in this repo (`docs/source-sync.md` §4, `docs/integrations/source-sync-sender-changes.md`). Those teams need to see and try the sync endpoint, and the rest of Postboy's API, the way they see any other API: as a Postboy project with notes and examples.

**Recommended shape:**
- **Postboy describes itself the way PMS does.** Add `dedoc/scramble` (the generator PMS already uses, `^0.13.49`) so Postboy produces its own OpenAPI document from its routes, Form Requests and Resources. Every one of the ~90 routes in `backend/routes/api.php` gets a PHPDoc description (the "notes") and every request field an example value (the "examples").
- **It syncs itself on every deploy, with the same request an outside team would send.** A deploy step runs `php artisan scramble:export` and then a plain `curl -X PUT {POSTBOY_URL}/api/integrations/postboy/sync` with the project code from a pipeline secret. That step is itself the copy-ready example for a team without Laravel. Because it goes through the normal sync route, the owner's sync rules hold: code is the source of truth, deleted in git means deleted on deploy, and the team layer (values, notes, saved examples, Workflows) survives (owner preferences 12 and 13).
- **What a reader gets:** folders by area (Auth, Projects, Endpoints, Environments, Workflows, Integrations …); every endpoint with its description, filled Form rows, a "From contract" example and its response shape; Project Default Auth set to log in through `POST /api/auth/login` with each member's own account (personal values, owner preference 8); the sync endpoint with a small sample `spec` and a `{{syncCode}}` personal Secret variable.
- **Safety:** running a request in this project acts on the caller's real Postboy data, exactly like the UI does. Mark the production environment as production so the existing "confirm once per login before writes" guard applies (owner preference 11).

**Decided 2026-11-24 (owner): who sees the project.**
- **Chosen: every account becomes a view-only member automatically** (added at invite or registration, and once for existing accounts). It uses the existing membership and "may edit this project" grain (ADR 025); admins edit; an owner can still remove someone.
- Not chosen: a normal project the admin owns and shares by hand; a new "visible to everyone" project kind.

**Brief:**
- *Visibility (decided):* each instance's official project is marked once (e.g. by its `postboy` integration or a config value naming the project), every existing account is added as a view-only member once, and every new account is added when it is created (invite or registration). Admins get edit rights. Membership is the existing kind, so the "may edit this project" grain (ADR 025) and the 404 hide-existence pattern do not change. This touches membership on account creation: reviewer required (permissions), and backend tests that a new account sees the project read-only and cannot edit it.
- *Slice (a):* Scramble installed and configured; a feature test that every route in `routes/api.php` appears in the exported document, and that every operation has a non-empty description (so "full notes" stays true when someone adds an endpoint); the deploy step that exports and pushes; the project and its `postboy` integration created once (idempotently) on each Postboy instance. The deploy step is a CI pipeline change (CLAUDE.md §1a escalation 7): the owner's request covers it, name it in `Decisions:`.
- *Slice (b):* descriptions and field examples on every controller method, Form Request and Resource, area by area, plus the project's Default Auth and the `syncCode` variable.
- *Copy:* how PMS configures Scramble for its push (`~/Projects/pharmacy-management-system`, `composer.json` has `dedoc/scramble`); the wire contract in `docs/source-sync.md` §4.
- *Traps:* Postboy reads only the first 2xx response and ignores 4xx/5xx (`docs/source-sync.md` §4), so error examples need the addition `SYNC-ERROR-EXAMPLES` below; the sync route's own request body (`spec`) is a free-form object that Scramble will describe loosely, so give it a hand-written example; Postboy pushing to itself must not count against the 30-per-minute sync throttle in tests.

### SYNC-SENDER-KIT Copy-ready push snippets for any language on the Integrations tab
**SHIPPED 2026-11-25** (`39820acf`): each integration row has a closed **Push from your pipeline** box with cURL, Node, Python, Go, GitHub Actions and Azure Pipelines scripts and a Copy button. The scripts read the OpenAPI file directly (`POSTBOY_SPEC_FILE`), so the sketch's "Generate payload.json" and "See it in Postboy API" lines were dropped.
**Status:** ⚑ promoted 2026-11-24 after the explanation (*"YES OFC ! I approve"*). **Level:** P2. **Size:** M.
**For:** the outside teams the owner described (no repo access, not on Laravel). **Pain:** the only working sender is a Laravel command in PMS; the push rules (dry run first, the 409 safety net, 401/422 handling) live in a markdown file in this repo.
**Recommended shape:** on Project Settings → Integrations, beside the project code, a **Push from your pipeline** box with tabs **cURL · Node · Python · Go · GitHub Actions · Azure Pipelines**. Each snippet is filled with this Postboy's address and this integration's key (never the code itself; it reads `POSTBOY_SYNC_CODE` from the environment), does a dry run first, stops on `would_be_refused`, and exits non-zero on 401/422. A **Copy** button per tab. Sketch:

```
 Integrations ─ pms ──────────────────────────────────────────────
  Project code  pbi_••••••••••  [Rotate]
  Push from your pipeline   (i)
  [cURL] [Node] [Python] [Go] [GitHub Actions] [Azure Pipelines]
  ┌─────────────────────────────────────────────────────── [Copy] ┐
  │ curl -X PUT https://postboy.example.com/api/integrations/pms/sync \
  │   -H "Authorization: Bearer $POSTBOY_SYNC_CODE" \
  │   -H "Content-Type: application/json" \
  │   --data @payload.json                                         │
  └────────────────────────────────────────────────────────────────┘
  Generate payload.json from your OpenAPI file · See it in Postboy API ↗
```

**Why now:** it is the other half of `POSTBOY-API-PROJECT` (the project shows the endpoint; the kit gives the script). Not SDK code generation (a `PRODUCT.md` non-goal): these are fixed scripts that call one endpoint.

### SYNC-READINESS-REPORT After a push, show what the pushed contract is missing
**Status:** ✅ SHIPPED 2026-11-26 (`c3690145`). ⚑ promoted 2026-11-24 by the owner. **Level:** P2. **Size:** M.
**For:** backend developers of every sender; frontend, mobile and QA readers downstream. **Pain:** "synced endpoints must be ready to use" (`users.md` pain theme 2): when descriptions were first shown, only 3 of PMS's 120 endpoints had one (`UX-sync-endpoint-descriptions`). An outside team pushing its first spec has no way to see what its readers will miss.
**Recommended shape:** on the Integrations tab, under the integration, one line per gap from the last shared push, each a short count with the list on hover or click (owner preference 23): *"41 endpoints have no description · 12 request fields have no example · 9 endpoints have no response shape"*, each linking to the endpoints. Sketch:

```
  pms · last push production · 2h ago
  ⚠ 41 no description   ⚠ 12 fields without example   ⚠ 9 no response shape
     └ hover: GET /v1/customers, POST /v1/orders … (click to open)
```

**Decided 2026-11-24 (owner took the recommendations):** the counts come from the stored contracts at view time (no new storage; ADR 028 forbids a run-history table).

### SYNC-ERROR-EXAMPLES Read error responses (401, 404, 422) from a pushed contract as examples
**SHIPPED 2026-11-25** (`3af15a8a`, with the ADR 038 amendment): a document's 401, 404 and 422 responses with a JSON body become **From contract · unauthenticated**, **From contract · not found** and **From contract · validation error**; a document's own 422 example replaces the generated one.
**Status:** ⚑ promoted 2026-11-24 by the owner, including the ADR amendment it needs (write the amendment to `docs/decisions/` in the same slice; reviewer required, it changes a constraint document). **Level:** P3. **Size:** M. **Changes a settled decision:** today the importer reads only the first 2xx response and ignores 4xx/5xx (`docs/source-sync.md` §4), so this needs an ADR amendment.
**For:** frontend and mobile developers and QA. **Pain:** they need to know what a validation failure looks like before they hit one; "full examples" in the owner's request includes the failures.
**Recommended shape:** a pushed 401, 404 and 422 response with an example becomes a read-only **From contract** example beside the success one, regenerated on every push like today's. For Postboy itself the examples come from the four test cases every endpoint already has (CLAUDE.md Rule 8: 2xx, 401, 404, 422).

### OFFICIAL-PROJECT-STARTER-WORKFLOWS Ready-made Workflows in the Postboy API project for the common integration jobs
**SHIPPED 2026-11-25** (`4efca6e6`): rerunning `php artisan postboy:official-project` after the first deploy push seeds **Connect a backend** (5 steps) and **Check a spec before pushing** (1 step) once, plus an empty, non-secret personal `integrationKey` variable. Each run of **Connect a backend** creates its own demo project and integration. Since 2026-12-09 (`08a05808`) Connect a backend has a sixth step that deletes its demo project.
**Status:** ⚑ promoted 2026-11-24 by the owner. **Level:** P3. **Size:** S–M. After `POSTBOY-API-PROJECT`.
**For:** an outside team setting up its first push; any member learning Workflows. **Pain:** connecting a backend today means reading `docs/integrations/source-sync-sender-changes.md` and doing the steps by hand.
**Recommended shape:** two Workflows in the official project that a member runs with their own login: **Connect a backend** (create a project → add an integration → dry-run push of a tiny sample spec → real push → list the project's endpoints) and **Check a spec before pushing** (dry run only, the result's counts and `would_be_refused` as checks). They live in the team layer, so a sync never removes them. They double as a live demo of Workflows on real endpoints.

## Proposed 2026-11-26: follow-ups from the 2026-11-25 overnight run's reviews

Not promoted: each waits for the owner.

### UX-sidebar-same-name-hint-you Say "by you" instead of your own name in the same-name hint
**Status:** ✅ shipped 2026-12-17 (`37d0544e`). Was: proposed 2026-11-26. **Found:** by the Opus review of `UX-sidebar-same-name-owner-hint`. **Level:** P3. **Size:** S.
**Pain:** among same-named projects, your own one reads **Bookshop by <your name>**, which is slower to spot than "by you". **Shape:** show "by you" for projects you own, in the hint, tooltip and screen-reader name.

### SYNC-SENDER-KIT-ENVIRONMENT Fill the CI push scripts' environment with one of the project's own environments
**Status:** ✅ shipped 2026-12-17 (`e8349b8b`). Was: proposed 2026-11-26. **Found:** by the Opus review of `SYNC-SENDER-KIT`. **Level:** P3. **Size:** S.
**Pain:** the GitHub Actions and Azure Pipelines scripts set `POSTBOY_ENVIRONMENT` to a hard-coded `production`, so a pasted step can create a stray environment in a project that names its environments differently. **Shape:** fill it with one of the project's own environment names.

### OFFICIAL-WORKFLOW-DEMO-CLEANUP Connect a backend leaves no demo project behind
**Status:** ✅ shipped 2026-12-09 (`08a05808`); proposed 2026-11-26. **Found:** by the Opus review of `OFFICIAL-PROJECT-STARTER-WORKFLOWS`. **Level:** P3. **Size:** S.
**Pain:** every run of the official project's **Connect a backend** Workflow leaves a "My backend (demo)" project in the member's sidebar. **Shape:** add a last step that deletes it, or say in the Workflow's description that the demo project stays.

### UX-shortcuts-caps-lock Letter shortcuts also work with Caps Lock on
**Status:** ✅ shipped 2026-12-17 (`8e13378a`). Was: proposed 2026-11-26. **Found:** by the Opus review of `UX-import-shortcut-ctrl-o`. **Level:** P3. **Size:** S.
**Pain:** with Caps Lock on, `Ctrl+K`, `Ctrl+L`, `Ctrl+O` and `Ctrl+E` do nothing in Postboy and the browser's own action runs instead, because the key check matches only the lower-case letter. **Shape:** match the physical key (`e.code`) or the lower-cased key for every letter shortcut without Shift (first seen at `frontend/src/pages/WorkspacePage.tsx`, the key handler).

### SAKUGA-FX-c-visual Check every anime effect mid-play in light and dark
**Status:** proposed 2026-11-26. **Found:** by the Opus review of `SAKUGA-FX-c`. **Level:** P3. **Size:** XS.
**Pain:** the polish pass was judged from the code only, because the browser was blocked in the overnight lane, so a dust puff or lettering placed wrongly on screen could go unnoticed. **Shape:** if the end-of-run walk does not capture every effect mid-play in both themes, spend 15 minutes looking at all nine effects in light and dark.

### UX-remove-set-anime-effects-action Remove the unused one-click effects action from the store
**Status:** proposed 2026-12-06. **Found:** by the Opus review of `UX-account-menu-on-profile-and-admin`. **Level:** P3. **Size:** XS.
**Pain:** the store action `setAnimeEffects` (one-click on/off that came back at the last level used) had one caller, the sparkles button the shared account menu replaced, so it is now dead code (`frontend/src/lib/store.ts`). **Shape:** remove it, or give it a caller again if the owner wants one-click on and off back on the Profile and Admin pages.

### SYNC-READINESS-FILTER-TREE A readiness count filters the endpoint tree
**Status:** ✅ shipped 2026-12-09 (`fc05e2b3`); proposed 2026-11-26. **Found:** by the Opus review of `SYNC-READINESS-REPORT`. **Level:** P3. **Size:** S.
**Pain:** the hover list under a readiness count on the Integrations tab stops at 50 endpoints, so a team with more gaps can't work through all of them from there. **Shape:** clicking a count also filters the sidebar's endpoint tree to exactly those endpoints.

### UX-legacy-example-credentials-cleanup Mask the credentials older saved examples still hold, once, on the server
**Status:** ✅ shipped 2026-12-08 (`c0f10b8e`); proposed 2026-11-26. **Found:** by the Opus review of `UX-export-legacy-example-credentials`. **Level:** P3, raised to P0 on 2026-12-07. **Size:** S.
**Pain:** examples a plain Postman import stored before 2026-11-16 still hold literal tokens; the export now masks them, but every teammate can still read them in the app. **Shape:** a one-time server-side clean-up that masks them the way **Save as Example** does, keeping `{{variable}}` references.

## Proposed 2026-12-08: follow-up from the older-Examples clean-up (not promoted)

- `UX-postman-query-param-masking`: the Postman import and export mask any query parameter whose name contains `key`, `auth` or `token` (`keyword`, `author`), plus every echo of its value, so ordinary search values are lost. Narrow it to the request credential-field rule that the clean-up now uses. P3, S. **✅ SHIPPED 2026-12-22** (`ebbd6f57`)

## Proposed 2026-12-22: Urlencoded Content-Type against a project default (not promoted)

- `UX-urlencoded-default-content-type`: an Urlencoded send keeps its own `Content-Type` when the project's default header says `application/json`, on the endpoint tab and **Check folder** alike. Found by reading the code in the review of `UX-folder-check-send-body`; confirm with a live send first. P2, S.

## ⚑ Promoted 2026-11-29: send a file in the request body (owner)

### UX-file-upload-body Send files as multipart form-data or as a binary body
**Status:** ⚑ promoted 2026-11-29, second in the queue since that evening, after `SAKUGA-FX-2` (owner's later call that day); first promoted at the top of the queue (owner: *"Add support to file uploading to the top of our backlog, I mean sending a body of type file, since I had to use postman to do it!"*). **Slice 1 of 3 shipped 2026-12-02** (`UX-file-upload-body-a`, `20fe04b8`: Form-data Text and File rows through both send paths). **Slice 2 of 3 shipped 2026-12-02** (`7775fd42`: the Binary body); **Slice 3 of 3 shipped 2026-12-02** (`af6e589c`: Postman form-data import keeping File rows, cURL `-F` import, Copy as cURL and the **What changes** report), so the item is complete. Binary import and `--data-binary @file` were left to `UX-binary-body-import-curl`, shipped 2026-12-07 (`29a186f1`); History restore and Workflow files are not covered. Reverses the 2026-10-17 deferral of the body half of `UX-import-multipart-binary-methods` option A; HEAD/OPTIONS stays deferred. Replaces the file half of `UX-body-mode-file-upload-question` (only the body-on-GET question is left there). **Level:** P1 (the owner had to go back to Postman for it). **Size:** M–L, three slices.
**Problem:** Postboy has no way to send a file. The body modes are Fields, Urlencoded and Raw; a Postman form-data request with file fields imports as urlencoded with the files dropped, and a cURL `-F field=@file` import skips the file. An upload endpoint can't be tested at all.
**Decided (owner, 2026-11-29):** **pick the file per send.** The user chooses the file in the open tab and sends it; the request saves the field's name and type and the file's name, never the file. After a reload, on another machine or for a teammate, the row shows the file name with **Choose the file again** (owner preference 2: don't show as kept what isn't). No file storage on the server. Rejected: uploading the file to Postboy so the saved request keeps it (L: storage, size limits, clean-up, permissions); revisit only if Workflows need files.
**Recommended shape:**
1. **Form-data mode** (Postman's *form-data*): a fourth body mode with key rows whose type is **Text** or **File**; a File row has a file picker and shows the chosen file's name and size. Send builds real multipart with the boundary set automatically.
2. **Binary mode**: one file sent as the whole body, `Content-Type` from the file unless the user set one.
3. **Interop**: Postman form-data import keeps file rows as File rows (*choose the file again*) instead of converting to urlencoded; export writes them back as `formdata` with `type: file`; cURL import maps `-F name=@path` to a File row and **Copy as cURL** writes `-F name=@<file name>`. The *What changes* report stops listing file fields as dropped.
**Out of this item:** files in Workflow steps (needs saved files); a body on GET; HEAD/OPTIONS methods.
**Brief.**
- Stored values are additive (Rule 10): add new `body_mode` values (e.g. `multipart`, `binary`) to the `Rule::in` lists in `backend/app/DataTransferObjects/EndpointDTO.php:133`, `StoreEndpointRequest.php:58`, `UpdateEndpointRequest.php:60`; never rename `form`/`urlencoded`/`raw`. Run the `api-contract-design` and `contract-drift-check` skills.
- Rule 14 (Form first) still holds: imports and new requests open in Fields unless they carry files; a body with File rows opens in Form-data. Choose through `defaultBodyMode()` / `openingBodyMode()` in `frontend/src/lib/serializeBody.ts`.
- Two send paths in `frontend/src/lib/requestDispatcher.ts`: direct `fetch` (private hosts) can pass a `FormData`/`Blob` as is; the backend proxy (`POST /proxy/dispatch`, `ProxyController` → `ProxyService`) takes `body` as a nullable string today (`ProxyRequestDTO.php:40`), so it needs an additive multipart upload path. Keep the SSRF checks and the throttle; add a size cap and check PHP `upload_max_filesize`/`post_max_size` in the Docker image.
- Traps: a user or import `Content-Type: multipart/form-data` header without a boundary breaks the request (the Postman import adds a turned-off one), so the sender sets it; History, My recent sends and drafts record the file name and size, never the bytes; a restored draft or reopened tab has no file (show **Choose the file again**, block Send with a clear reason); the desktop app behaves the same as the web app.
- Tests: 4-tier backend tests for the proxy upload path (2xx, 401, 422 for missing/oversized file); Vitest for building the multipart body, the opening mode, the import/export/cURL mapping; one Playwright walk uploading a file to a local echo endpoint through each send path.

## ⚑ Promoted 2026-11-29: Login with iSupply (owner)

### IAM-SSO-LOGIN Sign in to Postboy with the company's iSupply IAM account
**Status:** ⚑ promoted 2026-11-29, third in the queue since that evening, after `SAKUGA-FX-2` and `UX-file-upload-body` (owner's later call that day); first promoted second, after `UX-file-upload-body` and before `SAKUGA-FX-2` (owner: *"since postboy is technically part of isupply company, there's now an IAM equivilant for isupply called ISupply IAM … So also make this on top of our backlog (right after file upload … and before the new sakuga effects which are very impressive and I love it, but this is more useful)"*). **Level:** P1. **Size:** L, three slices, plus setup in IAM that only an IAM admin can do.
**Problem:** every Postboy account is created and removed by hand. When someone leaves iSupply or changes team, their Postboy access, tokens and sync codes stay until an admin remembers to remove them. Every other iSupply back office (WMS, masterfile, hris, cloud-ops, rx landlord, field-force, marketplace) is moving to one sign-in through iSupply IAM.
**Spec:** `docs/iam-sso.md`, written for Postboy by the iSupply IAM rollout (team docs PR 16894; rollout ticket `isupply-thoth:docs/wayfinder/iam-sso-rollout/tickets/24-api-workspace-pkce-spec.md`). The owner's answers are at its top and override its defaults. The rx-backend PR the owner named (16891, rx landlord login) and the `iam-sso-client` skill are references for linking and refusal logic only: they are server-session Blade apps, while Postboy is a React app and an Electron app on Sanctum tokens, so the flow follows the spec.
**Decided (owner, 2026-11-29):** first sign-in creates the account (an IAM Access Grant is the invite); linked users lose password and raw-token login while SSO is on; revoked IAM access also revokes the person's personal sync codes. **Decided from precedent:** confidential IAM Client with PKCE, secret only on the server (works with IAM as it is today).
**Slices** (✅ all shipped 2026-12-08: 1 `ac45da5b`, 2 `cc2463ac`, 3 `91d44d5f`; off by default, not yet tried against a live IAM):
1. **Sign in.** `users.iam_subject_id`, nullable `password`, the `/api/auth/iam/exchange` endpoint (link by `sub`, then email; create on first sign-in), the `iam_sso` block in `/api/config`, and the **Login with iSupply** button on web and desktop, reusing `oauth2Authorize.ts` and the Electron window with its own `persist:iam` partition.
2. **Revocation.** The `iam_sessions` table and the refresh middleware (hourly refresh under a lock, 15-minute grace when IAM is down), deleting the Sanctum token and the person's personal sync codes on a refused refresh; one global 401 handler in `apiFetch` that signs the user out from any screen.
3. **Closing the other ways in.** Password and raw-token login refused for linked users while SSO is on; `regenerateToken` keeps the IAM link; logout revokes the token; Profile hides the raw token for an SSO session; handbook sign-in page and README.
**Brief.** Follow `docs/iam-sso.md` sections 3–6 with the owner's answers. Migrations and auth: build with `implementer-hard`, reviewer required, ADR before code (CLAUDE.md §1a item 3). Traps the spec lists: the password hash check must guard a null hash; refresh tokens rotate, so two parallel refreshes break each other (lock and reread); IAM's CORS blocks a browser-side token exchange (the backend exchanges); the e2e release-gate suite signs in by password and must still pass with the switch off. **Outside this repo, before slice 1 can be tried live:** an IAM admin adds a **Postboy** Application (with **Requires phone number** off) and one confidential Client per environment with the redirect URIs `<origin>/oauth2/callback` and `http://127.0.0.1/oauth2/callback`.

## Proposed 2026-11-29: what Postman does that Postboy can't yet (talk first)

**Status:** proposed, not promoted. The owner: *"Keep all of those suggestions as each of them requires we talk about them later to guage the value and details, but they're good suggestions."* Each needs a conversation with the owner about its value and shape before it is ranked. Found by a product-owner comparison with Postman on 2026-11-29. Gaps already in the backlog are not repeated: HEAD/OPTIONS methods (`UX-import-multipart-binary-methods`), CSV/JSON data-file iterations (`UX-workflow-postman-runner-parity`), a server-side project History (`UX-postman-history-global` option A). Scripts, GraphQL, gRPC, two-way Postman sync, load testing, AI and monitors are non-goals (`PRODUCT.md`).

- `PM-GAP-dynamic-variables`: Postman's built-in random and time values (`{{$guid}}`, `{{$timestamp}}`, `{{$randomInt}}`, fake names and emails), so a create request gets a unique value without typing one each time. None exist today. P2?, S–M.
- `PM-GAP-request-settings`: per-request settings: follow redirects on or off, skip SSL certificate checks, a timeout. Today they are fixed: 30 s and 5 redirects on the proxy (`backend/app/Services/ProxyService.php:24`, `:29`), 120 s in the browser (`frontend/src/lib/requestDispatcher.ts:127`). P2?, M.
- `PM-GAP-cookie-jar`: keep the cookies a response sets and send them back on later requests to that domain, with a place to see and delete them. Today cookies are only shown in the response's Cookies tab. Matters for APIs that sign in with a session cookie. P2?, M.
- `PM-GAP-auth-types`: more auth types. AWS Signature and Digest first; OAuth 1.0, NTLM, Hawk, JWT bearer and the OAuth 2.0 Password grant later. Today: Bearer, Basic, API key, OAuth 2.0 Client Credentials and Authorization Code with PKCE. P2–P3?, M each.
- `PM-GAP-client-certs-proxy`: client certificates (mTLS) per host, and HTTP proxy settings for corporate networks. P3?, M.
- `PM-GAP-har-insomnia-import`: import a HAR file (a network log saved from browser dev tools) and Insomnia collections. P3?, M.
- `PM-GAP-streaming-responses`: show Server-Sent Events and other streamed responses as they arrive. Unverified whether Postboy handles them today: check first. P3?, M.
- `PM-GAP-team-api-docs`: mock servers, a published read-only documentation page, and comments and edit history on endpoints. Team features rather than daily ones. P3?, L each.

## Proposed 2026-12-25 (not promoted)

### UX-binary-reopen-file-name-field A reopened Binary endpoint shows a `file_name` field in Fields
**Status:** proposed 2026-12-25. **Level:** P3. **Size:** S.
**Pain:** open a saved **Binary** endpoint and switch its body to **Fields**: there is a `file_name` row the user never typed. **Shape:** the draft seeding (`buildDraftSeedPatch`, `frontend/src/lib/store.ts`) should not turn a saved Binary body into Fields rows.

### UX-compare-same-generated-values Also send to should use the same built-in values for both environments
**Status:** proposed 2026-12-25. **Level:** P3. **Size:** S.
**Pain:** `{{$guid}}` and the other built-in values are generated separately for each of the two sends, so the answers can differ only because the requests did. **Shape:** generate them once per **Also send to** and use them for both.
