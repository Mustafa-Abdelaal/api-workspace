# Findings — UX Audit 2026-10-17 (deep, scope `workflows`)

Every open finding, P0 → P3. Evidence comes from the live app at 1280×900 (and 1100×900) in both themes, the seeded workflows in "PMS Sync Check" (see the [README](README.md#seeded-data)), a throwaway PMS-shaped mock API that let runs really pass and fail, and source. Screenshots are in `screenshots/`. Each finding was confirmed at the cited `file:line`.

**Postman Collection Runner parity at a glance:**

| A Postman user expects… | Postboy Workflows today |
|---|---|
| Click a request in the run to see its request and response | Not possible; the body is stored but never shown, the request isn't captured (UX-workflow-failed-step-no-response). |
| A run summary and a jump to the failure | One small badge; the failing step can be 900px down (UX-workflow-run-view-scan). |
| `{{baseUrl}}` everywhere, so switching environment switches host | The host is frozen into each step at pick time (UX-workflow-step-host-frozen). |
| The auth token refreshed for the run | Login Token Automation is ignored (UX-workflow-login-automation-ignored). |
| Skip a request, duplicate a request, run a folder | None (UX-workflow-postman-runner-parity, UX-workflow-step-duplicate, UX-workflow-add-to-existing). |
| Iterations with a CSV/JSON data file; export results | No (UX-workflow-postman-runner-parity). |
| **What Postman can't do** | Real per-step concurrency, Each-thread and Whole-batch rules, the timeline, flaky detection, run compare. These work. |

---

## ⚑ P0

### UX-workflow-reorder-keyboard — steps can only be reordered with a mouse  ⚑
- **Severity / size:** P0 · S · Both (keyboard, screen reader) · Lens: Accessibility
- **Evidence:** `ScenarioSuiteEditView.tsx:140` registers only `PointerSensor`. The grip (`ScenarioStepCard.tsx:234-241`) is a 12px `<span>` that `useSortable` makes a focusable `role=button` with dnd-kit's "press space to pick up" description; Space then ArrowDown did nothing (verified live). No focus style, no announcements (`:669`). `FolderTreePanel.tsx:149` already uses `KeyboardSensor` + `sortableKeyboardCoordinates`. WCAG 2.1.1 (A); A11Y-07, A11Y-08, A11Y-03. The identical folder defect was rated P0 in 2026-08-17.
- **Repro:** 1) Workflow → Edit. 2) Tab to step 2's grip, Space, ArrowUp. 3) Nothing moves.
- **Why it matters:** order is the workflow (setup before race); the only keyboard workaround is delete and rebuild.
- **Direction:** copy the folder tree: `KeyboardSensor`, a 24×24 `<button>` handle with a focus ring, announcements ("Step 2, Log in, moved to position 3"); optionally Move up/down in a step menu.
- **Fix-now?** Eligible for `/ux-audit fix` (S, existing pattern); not fixed in deep mode.

---

## ⚑ P1

### UX-workflow-failed-step-no-response — a failed step can't show what came back (or what was sent)  ⚑
- **Severity / size:** P1 · M · Both · Lens: Feedback/state, Clarity
- **Evidence:**
  - `06-401-no-body-no-refresh.png`: "Expected status to be 200 — got 401 · 1 of 1 threads"; the body (`{"message":"Unauthenticated."}`) is nowhere; the `401 · 15ms` chip is a `div` and clicking it does nothing (`ScenarioStepRunView.tsx:104-113`).
  - `03-failed-race-step-no-response.png`: five 201s; the five invoice numbers that prove the double charge can't be read.
  - Each thread's `responseBody` is captured (`useRunScenarioSuite.ts:334`, `types/scenario.ts:153`) and persisted (`useRunScenarioSuite.ts:511`); no run or history component renders it (only the Edit dry run, `ScenarioStepCard.tsx:764-795`).
  - The request sent (resolved URL, method, headers, body) isn't captured per step (`ScenarioStepRun`, `types/scenario.ts:178-186`), so a mis-resolved `{{cartId}}` can't be diagnosed.
  - Beyond five lines, per-thread failure text is only in a hover `title` ("hover a thread's ✗", `ScenarioStepRunView.tsx:141`; A11Y-07).
- **Repro:** run "Item lookup with the saved login token" (expired token) and try to find out why both steps fail.
- **Why it matters:** the first question after a red run. Today you leave the workflow, rebuild the request on the endpoint and Send it. Postman's runner shows request and response per item.
- **Direction:**
  - **A (recommended):** each thread chip (and timeline bar) becomes a button opening an inline detail: status, duration, response body via `JsonBlock` (Rule 13), and the request line sent (`METHOD url`). Capture the resolved URL and method per step in the client-written run snapshot (additive JSON keys, no schema change). Headers only after the redaction in UX-workflow-secrets-in-run-history. With many threads, group identical responses ("4 × 409 This cart has already been invoiced").
  - **B:** "Replay in a tab" (opens the step as a Scratchpad request). Cheaper, but it re-sends instead of showing what happened, which is wrong for a race.
- **Decision needed:** A or B (A recommended).

### UX-workflow-secrets-in-run-history — extracted tokens and login responses are saved in plain text for every member  ⚑
- **Severity / size:** P1 · M · Both, every role · Lens: Feedback/state (credentials)
- **Evidence:**
  - `02-failed-run-top-token-in-clear.png` and `08-history-token-persisted-light.png`: `authToken=pms_…7f3a9c2e41b8d6` in Shared Thread Variables and again in History.
  - `useRunScenarioSuite.ts:511` persists `thread_variables` verbatim; every thread's `responseBody` (the login response with the token) is persisted (`:354`); `ScenarioRunResource` returns both to every member, including `qa` (walked live as `omar.qa@example.com`).
  - Elsewhere the product redacts (`lib/headerDedupe.ts:72` `redactAuthorizationHeader`, `:107` `redactSharedRequest`; secret-like keys masked in the Variables panel). WF-06 keeps workflow values out of the shared stores, but the run snapshot publishes them.
- **Why it matters:** any member, now or later, can lift a live session token from a past run; with ENV-01, developers' local credentials land in shared history.
- **Direction:**
  - **A (recommended):** redact before persisting: a thread variable whose name or JSON path looks like a credential (`token`, `secret`, `password`, `key`, `auth`) or whose value is used in any step's auth or `Authorization` header is stored as `[redacted]`, and the same value is masked inside persisted response bodies; the live view masks with a per-value reveal. Credentials/masking → the slice needs the `reviewer`.
  - **B:** stop persisting `thread_variables` and response bodies. Simpler, but it removes the history half of UX-workflow-failed-step-no-response.
- **Decision needed:** A or B (A recommended).

### UX-workflow-login-automation-ignored — runs never use Login Token Automation  ⚑
- **Severity / size:** P1 · M · Both · Lens: Feedback/state, Efficiency
- **Evidence:**
  - `05-run-blocked-token-no-login-automation.png`: the environment has Login Token Automation configured, yet the run is "blocked — 1 unresolved variable: token. Select an environment that defines it, or run a setup step first." No mention of the automation.
  - `06-401-no-body-no-refresh.png`: with an expired `{{token}}`, every step 401s; nothing refreshes or suggests it.
  - `useExecuteRequest.ts:125-131`: the automation is "scoped to this single-request Send path; the Scenario Suite runner's N-thread fan-out … is out of scope". `useRunScenarioSuite.ts:430-434` pre-fetches OAuth2 Client Credentials once per run and "runs never refetch on a 401"; no equivalent for Login Token Automation. The user guide is silent.
- **Why it matters:** the automation exists so nobody thinks about tokens; in workflows every workflow needs a login step or a manual Send first, and an expired token turns a whole run red without a hint.
- **Direction:**
  - **A (recommended):** in the run pre-flight, if a step references the automation's token variable and it is empty, log in once before any thread fires (like the Client Credentials pre-flight). After a step whose threads all got 401, show "The token was rejected. Refresh it with Login Token Automation" with **Refresh token**. Never retry threads automatically (it would change race timing).
  - **B:** messaging only (blocked banner and the 401 case name the automation and link to Project Settings → Auth).
- **Decision needed:** A or B (A recommended).

### UX-workflow-step-host-frozen — picking an endpoint bakes the current environment's host into the step  ⚑
- **Severity / size:** P1 · L · Both · Lens: Consistency, Error prevention
- **Evidence:**
  - `ScenarioSuiteEditView.tsx:316-318`: `combineBaseAndPath(effectiveBase, endpoint.path)`, where `effectiveBase` is the resolved Base URL of the environment active at pick time (`:207-211`, `lib/interpolation.ts:66-76`). The step stores `https://dev.example.com/…` literally.
  - A run sends to that host whatever environment is selected (`useRunScenarioSuite.ts:43-69` adds the Base URL only to relative URLs). The PROD confirmation can ask "Run on production?" while requests go to dev.
  - After a switch every step shows "Step differs from current endpoint config" (`07-editor-delay-copy-step-differs.png`), with no fix (UX-workflow-divergence-no-action).
  - The Postman workaround fails: a custom step `{{baseUrl}}/…` is reported unresolved (`01-custom-step-baseurl-unresolved.png`), because `baseUrl` is reserved (`lib/interpolation.ts:130-135`).
- **Repro:** Base URL `https://{{env}}.example.com`, environments dev and staging; with dev selected add a step; switch to staging; Run → it calls dev.
- **Why it matters:** one workflow should run on dev, staging and prod. With ENV-01, a developer building on their personal `local` publishes `http://localhost:8000` into a shared workflow QA then runs.
- **Direction:**
  - **A (recommended):** endpoint steps store the endpoint **path** and the Base URL is resolved at run time from the run's governing environment, like Send; the card and plan show the resolved URL. Steps whose URL starts with the Base URL resolved for any of the project's environments get a one-click "Use the environment's Base URL" on the divergence note; nothing rewrites saved data silently.
  - **B:** re-resolve the host on environment switch (a per-viewer rewrite of shared data; fragile).
- **Decision needed:** A or B (A recommended), and on-demand conversion (recommended) vs a one-off client pass.

### UX-workflow-qa-role-wall — QA can edit workflows but is told it can't create one  ⚑
- **Severity / size:** P1 · S · QA (read-only member) · Lens: Consistency, Discoverability
- **Evidence:** `09-qa-no-create-but-edit-light.png` as `omar.qa@example.com` (`qa`): the sidebar hides New, Edit, Duplicate, Delete (`ScenarioSuitePanel.tsx:149`, `:287`); an empty workflow says "No steps yet — a project editor adds them" (`ScenarioRunView.tsx:278`). The Edit tab is there and Save is enabled for the same member (checked live; `ScenarioTabView.tsx` never gates Edit on `canEdit`). The server lets every member create and update (`StoreScenarioSuiteRequest::authorize` and `UpdateScenarioSuiteRequest::authorize` return `true`; ADR 025: Workflows are member-level; `project-management.md:189`).
- **Why it matters:** QA is the persona PRODUCT.md names for race workflows, and the UI tells them the opposite of what they may do.
- **Direction:** **A (recommended):** follow ADR 025: New/Duplicate/Delete for every member (Delete with its confirm), drop "a project editor adds them". **B:** make workflows editor-only on the server (permission change, §1a; takes the feature from QA).
- **Decision needed:** A or B (A → S, eligible for `/ux-audit fix`).

### UX-workflow-editor-narrow-collapse — at ~1100px with the Variables panel open, a step's body is unusable  ⚑
- **Severity / size:** P1 · S · Both · Lens: Look & feel, Efficiency
- **Evidence:** `13-editor-1100-variables-panel-body-collapsed.png`: center pane 504px; Headers and Body side by side (`ScenarioStepCard.tsx:503-504`, `:540`; no `min-w-0`, no container query); body key/value inputs measured **26px**; Raw tab clipped; horizontal scroll (510 > 504). UI-07.
- **Direction:** stack Headers above Body under a container width (`@container`, `flex-col`) plus `min-w-0`, as the contract field grid does.
- **Fix-now?** Eligible (S).

### UX-variable-chip-contrast-light — resolved `{{variable}}` chips are 3.22:1 in Wanderer  ⚑
- **Severity / size:** P1 · S · Both · Lens: Accessibility
- **Evidence:** `variableChips.tsx:130` `text-emerald-600 … bg-emerald-500/10`; measured live in light on a step body chip: **3.22:1** at 11px. `contrast-scan.js` misses it (the chip overlay is `aria-hidden`). Off-palette vs `postman-ui.md` green-700/-400. A11Y-01, A11Y-02. Pattern-wide (endpoint, workflow, Variables panel).
- **Direction:** `text-green-700 dark:text-green-400`.
- **Fix-now?** Eligible (S).

### UX-variable-input-combobox-a11y — the `{{` autocomplete is silent to screen readers  ⚑
- **Severity / size:** P1 · S · Both (screen reader) · Lens: Accessibility
- **Evidence:** `VariableInput.tsx:303-312`: `aria-autocomplete`/`aria-expanded` on a plain textbox, no `role="combobox"`, `aria-controls`, `aria-activedescendant`; options (`:240-255`) have no ids. A11Y-06. Pattern-wide. `EndpointPicker.tsx:104-109` and `ExtractVariableNameInput` do it right.
- **Direction:** copy `EndpointPicker`'s wiring.
- **Fix-now?** Eligible (S).

### UX-workflow-run-shortcut-target — Ctrl/Cmd+Shift+R runs the last sidebar-picked workflow, not the one on screen  ⚑
- **Severity / size:** P1 · S · Power · Lens: Error prevention
- **Evidence:** the shortcut runs `activeScenarioSuiteId` (`ScenarioRunView.tsx:101-114`), which is set only by a sidebar click (`ScenarioSuitePanel.tsx:81`) or the command palette (`CommandPalette.tsx:150`, `:200`), never by switching tabs. Open A from the sidebar, switch to B's tab, press the shortcut: A opens and runs its concurrent writes. With nothing picked this session, the shortcut does nothing. (Assessment A; confirmed in code, not fired live.)
- **Direction:** when the active tab is a workflow, target it; otherwise the last picked one; name the target in the shortcut's toast/hint.
- **Fix-now?** Eligible (S).

---

## ⚑ P2 (plan amendment, L)

### UX-workflow-env01-gaps — what the ENV-01 plan leaves out for Workflows  ⚑
- **Severity / size:** P2 · M (additions to F21/F22) · Both + QA · Lens: Consistency, Feedback/state
- **Context:** ENV-01 is decided (`docs/backlog.md` § ENV-01); nothing here re-litigates it. Gaps:
  1. **Frozen hosts leak local URLs into shared workflows** (UX-workflow-step-host-frozen). Do that first, or at least have F21 warn when a step's host matches a private environment's Base URL.
  2. **History doesn't say who or where.** `ScenarioRun.created_by` is never shown and no environment is recorded (`ScenarioRunResource.php`, `ScenarioRunHistorySection.tsx:80`). With per-account selection and private `local` environments, History, Compare and the Flaky banner mix local, staging and prod runs unlabelled. Add a client-written `environment_name` (additive, like the rest of the snapshot), show runner + environment per row, and compute flakiness per environment.
  3. **Local-only endpoints in shared workflows.** F21 hides `local_owner_id` endpoints from others; a step bound to one shows others an empty picker (`ScenarioStepCard.tsx:188-194`), and F23's 24-hour expiry then detaches steps in a shared workflow because of someone's private environment. Block picking a local-only endpoint in a shared workflow, or label it "private to <name>, expires" in the picker and step.
  4. **The detach note:** F22 lets any member dismiss it for everyone; with QA editing (UX-workflow-qa-role-wall) say who dismissed it or keep it until re-bound. Show a "detached" marker in the Run plan and History too, where QA spends its time.
- **Decision needed:** add 2–4 to F21/F22 (recommended) and order UX-workflow-step-host-frozen before F21.

### UX-workflow-postman-runner-parity — skip a step, iterations with a data file, export results  ⚑
- **Severity / size:** P2 · L · Power · Lens: Efficiency
- **Evidence:** no per-step enabled flag (`types/scenario.ts:66-97` has `blocking` only); no iterations/data file in `features/scenarios`; History has no export.
- **Direction (separable):** **Skip step:** additive `scenario_steps.enabled` (default true), greyed in the plan, pre-flight flags variables only it extracts (M, first). **Export run:** JSON (redacted snapshot) and JUnit XML (S–M, frontend). **Iterations/data file:** N sequential iterations from CSV/JSON rows, one run each, kept visibly distinct from threads (L; defer unless QA asks). **Run a folder:** see UX-workflow-add-to-existing.
- **Decision needed:** which pieces to promote (recommended: skip step + export; defer iterations).

---

## P2

### UX-workflow-run-view-scan — a failed run doesn't say which step failed until you scroll
- **Severity / size:** P2 · M · Both · Lens: Feedback/state, Efficiency
- **Evidence:** `02-failed-run-top-token-in-clear.png`: the top says only "assertions failed"; step 6 is below the fold. Step headings have no outcome mark (`ScenarioStepRunView.tsx:87-98`); each 1-thread step gets a full timeline (~120px, `:116`); no total duration.
- **Direction:** summary line ("Failed: 1 of 7 steps · 11 requests · 1.4 s"), ✓/✗ per step heading, failed steps expanded and others collapsible, "Jump to first failure", a one-line row instead of a timeline for 1-thread steps.

### UX-workflow-expected-status-red — an expected 409 is painted as a failure, a caught race as success
- **Severity / size:** P2 · S · Both · Lens: Clarity
- **Evidence:** `04-expected-409-shown-red.png`: the passing race shows four red 409 chips under "exactly 4 responses with status 409 — got 4 ✓"; the caught race (`03`) shows five green 201s and green bars. Colour = HTTP class (`scenarioRunStore.ts:123`, `ScenarioStepRunView.tsx:17-22`; the dot is red while the 4xx bar is yellow, `ConcurrencyTimeline.tsx:7-13`).
- **Direction:** with rules, colour threads by rule outcome and lead with the verdict ("Race caught: 5 × 201, expected exactly 1") above the threads; without rules, neutral status colours.

### UX-workflow-delay-copy-wrong — "Delay" help describes the opposite of what it does
- **Severity / size:** P2 · S · Beginner · Lens: Clarity
- **Evidence:** `07-editor-delay-copy-step-differs.png`: "Wait before each thread starts, in milliseconds." (`ScenarioSuiteEditView.tsx:643`); the run waits once between steps and never before step 1 (`useRunScenarioSuite.ts:306-308`); the plan still shows "delay 0ms" on step 1 (`ScenarioRunView.tsx:218-227`).
- **Direction:** "Pause before each step (not the first). Threads in a step always fire together." Hide delay on step 1 in the plan; rename Thread count "Default threads per step".

### UX-workflow-custom-url-baseurl — custom steps don't say how to use the Base URL
- **Severity / size:** P2 · S · Both · Lens: Clarity, Error prevention
- **Evidence:** `01-custom-step-baseurl-unresolved.png`: `{{baseUrl}}/…` → "Run will be blocked until this resolves: {{baseUrl}}"; placeholder `https://api.example.com/path` (`ScenarioStepCard.tsx:314`); nothing says a `/path` gets the project Base URL (`buildExecutionRequest`).
- **Direction:** placeholder "/path (uses the project Base URL) or a full URL"; for an unresolved `{{baseUrl}}`: "Postboy adds the project Base URL to paths that start with /. Remove `{{baseUrl}}`."

### UX-workflow-editor-scale — seven steps make a 5,600px form with Save at the bottom
- **Severity / size:** P2 · M · Power · Lens: Efficiency
- **Evidence:** measured live: 5,633px and 315 controls; every step opens expanded (`ScenarioSuiteEditView.tsx:268`); the Save footer isn't sticky (`:712-721`); Ctrl/Cmd+S saves endpoints only (`RequestPanel.tsx:395`; confirmed live in a workflow); Add step doesn't focus or scroll to the new card (`:276-278`).
- **Direction:** open saved workflows with steps collapsed to their summaries (or one open at a time), Collapse all / Expand all, sticky Save with unsaved state, Ctrl/Cmd+S, focus the new step's picker.

### UX-workflow-dryrun-chain — step-by-step Send dead-ends and gives misleading signals
- **Severity / size:** P2 · M · Both · Lens: Feedback/state
- **Evidence (Assessment A, confirmed):** the required-DTO gate disables Send with no override (`ScenarioStepCard.tsx:221-225`, `:330`) even when the synced DTO is stale (step 1 required `identifier` while the API takes email/password and real runs pass, `07`); a later step's `{{authToken}}` chip is green because an earlier step declares it, though the session pool is empty, so its Send 401s (`ScenarioSuiteEditView.tsx:476-482`); Send never evaluates the step's assertions (`:458-550`); the result renders at the card's bottom, far from Send (`ScenarioStepCard.tsx:753`).
- **Direction:** gate → warning with "Send anyway"; an amber chip state "set by step N — not sent yet" until a value exists; evaluate assertions on Send and show pass/fail beside the button.

### UX-workflow-picker-search — the step endpoint picker can't find "add item cart"
- **Severity / size:** P2 · S · Power · Lens: Efficiency, Consistency
- **Evidence:** `10-picker-multiword-no-match.png`: "No endpoints found."; one substring match (`EndpointPicker.tsx:45-53`), ~4 rows (`max-h-48`), unsorted, method in muted text (`:133-137`) instead of its method colour, no folder; it can open past the viewport bottom. Search everywhere (e92fbd0) ranks multi-word queries.
- **Direction:** reuse Search everywhere's matcher, `MethodBadge`, folder path as the second line, flip upward near the bottom.

### UX-workflow-add-to-existing — "Add to workflow" always makes a new workflow
- **Severity / size:** P2 · M · Both · Lens: Discoverability, Efficiency
- **Evidence:** `ContractWorkflowUsage.tsx:24-29` always opens a new workflow; "Used in N workflows" is plain text; no way to add an endpoint or a folder to an existing workflow.
- **Direction:** a menu: New workflow / existing workflows (searchable) → appends a step and opens Edit on it; "Used in N" opens the list; a folder's menu gets "New workflow from folder".

### UX-workflow-rerun-failed-chains — "Re-run failed steps" is off for every chained workflow
- **Severity / size:** P2 · M · Power · Lens: Efficiency
- **Evidence:** `08-history-token-persisted-light.png`: disabled on the POS workflow because a step extracts (`ScenarioRunView.tsx:380`, `ScenarioRunHistorySection.tsx:144-148`); the reason is only a `title`.
- **Direction:** "Re-run from step N" (replays earlier steps once, then the failed ones); show the reason as visible text when off.

### UX-workflow-no-deep-link — a workflow can't be linked to
- **Severity / size:** P2 · S · Both · Lens: Efficiency
- **Evidence:** a workflow tab clears the query string (`WorkspacePage.tsx:587`); endpoint tabs get `?p=&e=` (`:582`).
- **Direction:** `?p=<project>&w=<workflow>` (and `&run=<id>`), parsed on load.

### UX-workflow-divergence-no-action — "Step differs from current endpoint config" has no fix
- **Severity / size:** P2 · S · Both · Lens: Error prevention
- **Evidence:** `07`: shown on 6 of 7 steps; fields only in a hover title (`ScenarioStepCard.tsx:372-380`); the collapsed variant is an icon with a `title` only (`:268-275`, A11Y-07).
- **Direction:** name the fields inline ("URL: dev host vs staging") and offer **Update from endpoint** (method, URL/path, auth; keeps body, rules, extractions).

### UX-workflow-compare-shallow — Compare doesn't say why, and compares only thread 1
- **Severity / size:** P2 · S · Both · Lens: Clarity, Integrity
- **Evidence:** `12-compare-no-why.png`: "assertions failed 5 threads" vs "passed"; distributions not shown; columns are timestamps in click order. `RunComparisonView.tsx:13` flattens per-thread results and `:85-86` takes the first match per label; batch labels embed the observed value ("— got 5"), so batch diffs never match; a non-blocking step with a passing rule reads "no assertions" (`:41`).
- **Direction:** match rules by index and kind, aggregate passed/total threads, show each side's batch distribution, label columns Earlier/Later, "allowed to fail" for non-blocking steps.

### UX-workflow-a11y-focus-names — focus and names across N step cards
- **Severity / size:** P2 · M · Both (keyboard, screen reader) · Lens: Accessibility
- **Evidence (audit sub-agent, confirmed):** removing a step/row drops focus to `<body>` (`ScenarioSuiteEditView.tsx:280-282`, `StepHeaderRows.tsx:41-43`; A11Y-09); identical names in every card ("Search endpoints", "Header name", "Body row key"; `ScenarioStepCard.tsx:288-294`, `StepHeaderRows.tsx:59-81`, `StepBodyRows.tsx:145-202`); section `<Label>`s with no control (`ScenarioStepCard.tsx:403,493,505,542,637,729`); a collapsed step's Send shows and announces nothing (`:324-333` vs `:355`); one Tab stop per thread on role-less divs (`ConcurrencyTimeline.tsx:222-229`).
- **Direction:** `role="group"` + `aria-labelledby` ("Step 2 Headers"), step-scoped picker names, focus after remove/add, a one-line result outside the collapse branch, one roving-tabindex timeline.

### UX-workflow-flaky-banner — colour-only history, 4.49:1 in light, and "flaky" after two runs
- **Severity / size:** P2 · S · Both · Lens: Accessibility, Clarity
- **Evidence:** `08`: title `#bb4d00` on `#fdf0e0` = **4.49:1** at 10px (`ScenarioRunHistorySection.tsx:203-204`); 6px green/red dots with the count in a `title` (`:183-189`; A11Y-07); a deliberate pass then a real regression already reads "Flaky".
- **Direction:** `text-amber-800`; visible "3/5 passed" + ✓/✗; require ≥ 3 runs and ≥ 2 flips, otherwise "Changed since last run".

### UX-workflow-run-render-cost — every thread result re-renders every step
- **Severity / size:** P2 · M · Power · Lens: Performance
- **Evidence (audit sub-agent, confirmed):** `ScenarioStepRunView` and `ScenarioStepCard` aren't memoized; each `recordThreadResult` (`scenarioRunStore.ts:119-130`) re-renders all steps' chips and timelines (10 × 50 threads ≈ 500 renders of 1,000 chips); each Edit keystroke re-renders all cards (`ScenarioSuiteEditView.tsx:682-694`).
- **Direction:** `memo` both; pass ids, not built elements; `useCallback` per step key.

### UX-workflow-delete-history-undo — deleting a workflow silently loses its history, even after Undo
- **Severity / size:** P2 · S · Both · Lens: Error prevention
- **Evidence (audit sub-agent, confirmed):** inline confirm (`ScenarioSuitePanel.tsx:333-372`), not `AlertDialog`, no mention that runs cascade; Undo re-creates with a new id, so history doesn't return (`:98-139`); removing a configured step is instant with no undo (`ScenarioSuiteEditView.tsx:280`). UI-05.
- **Direction:** `AlertDialog` naming the run count; Undo worded "Re-create (without history)" or a soft delete; Undo toast for step removal.

---

## P3

### UX-workflow-synced-generic-labels — synced endpoints name steps "Store a newly created resource in storage"
- **Severity / size:** P3 · S · Both · **Evidence:** `11-synced-step-generic-label.png`; the label defaults to `endpoint.name` (`ScenarioSuiteEditView.tsx:332`); 30+ PMS endpoints share it; the linked-Resource hint then reads "linked Store a newly created resource in storage Response Resource". **Direction:** when the name is shared, default to `METHOD` + the last two path segments. Pairs with UX-sync-endpoint-descriptions.

### UX-workflow-step-required-markers — required body fields aren't marked in a step
- **Severity / size:** P3 · S · Beginner · **Evidence:** `11`: "Send is off until the required body field is filled: value", but rows carry no required tag (`StepBodyRows.tsx`), unlike the endpoint Form (`FormBodyEditor.tsx:176-181`); the DTO fields are already loaded (`ScenarioStepCard.tsx:219-224`). Empty path params (`:cart`) don't suggest earlier steps' variables. **Direction:** the same required tag; suggest `{{cartId}}`-style workflow variables for empty path params.

### UX-workflow-step-duplicate — no "Duplicate step"
- **Severity / size:** P3 · S · Power · **Evidence:** step actions are Send and Remove only (`ScenarioStepCard.tsx:324-342`). **Direction:** Duplicate inserts a copy below.

### UX-workflow-sidebar-meta — the row says "1 thread" for a workflow that races 5
- **Severity / size:** P3 · S · Both · **Evidence:** `09`: "1 thread · 7 steps" from the suite default (`ScenarioSuitePanel.tsx:283`); names cut to ~15 characters; the open workflow's row has no selected state (`:271`); names render in mono (`:280`, and the Run header `ScenarioRunView.tsx:132`), which DESIGN.md reserves for technical data. **Direction:** "7 steps · peak 5", a `title` with the full name, the shared selection style, sans names.

### UX-workflow-sidebar-reach — Workflows sit below the whole tree; Ctrl+Shift+S only scrolls
- **Severity / size:** P3 · S · Power · **Evidence:** with PMS's 39 folders collapsed, the Workflows header is at y≈1,392px; Ctrl/Cmd+Shift+S scrolls there without focus (`ScenarioSuitePanel.tsx:48-50`); the user guide says it opens the New-workflow menu (`scenario-suite.md`, Creating and authoring, step 1). **Direction:** the shortcut focuses the + menu and the guide matches; consider a Workflows filter like Resources (4c5ddbf).

### UX-workflow-helper-prose-repeated — the same 195-character example repeats in every step
- **Severity / size:** P3 · S · Both · **Evidence:** Assessment B overlay: "Example — 5 threads redeem one coupon…" in all 7 steps at 10px, ~195 characters per line, `leading-tight` (`StepAssertionsEditor.tsx:305-310`), plus the linked-Resource hint in 5 steps. **Direction:** show once (first multi-thread step) or behind "How do these differ?"; cap line length.

### UX-workflow-history-step-count — "7 steps · 6/6 steps passed"
- **Severity / size:** P3 · S · Both · **Evidence:** `04`: a non-blocking step is excluded from the fraction (`ScenarioRunHistorySection.tsx:41-45`) without saying so. **Direction:** "6 of 6 checked steps passed · 1 not counted (continue on failure)".

### UX-workflow-polish-nits — small copy and colour nits
- **Severity / size:** P3 · S · Both · **Evidence:** "proj" badge on inherited headers (`ScenarioStepCard.tsx:527`; the endpoint editor says "project", UI-09); Edit-view errors in `text-red-600` (`ScenarioSuiteEditView.tsx:702,707`, A11Y-01); the blocked banner prints `token` bare while the pre-flight prints `{{baseUrl}}` (`ScenarioRunView.tsx:298-327` vs `:261`); `animate-pulse` without `motion-reduce:` (`ScenarioStepRunView.tsx:19`); a truncated collapsed URL with no `title` (`ScenarioStepCard.tsx:257-260`); "Failed to load workflows." with no retry; "Add Extract Rule" vs "Add rule" casing; "Continue on failure" is an inverted checkbox (`ScenarioStepCard.tsx:470-482`). **Direction:** one polish slice.

---

## Not a finding (checked)

- **WF-01…WF-07, VAR-01, SEARCH-01** shipped and were re-checked (Query Params rows on endpoint steps, chips in step auth, "Each thread must… / Whole batch must…" with the worked example and the amber batch warning, "Select 2 runs to compare", workflow-scoped extraction with no scope dropdown, unnumbered list items).
- **Unsaved guard:** closing an unsaved new workflow asks "“Untitled Workflow” has unsaved changes" with Discard/Cancel (live).
- **The concurrency engine:** racy mock → 5×201 within 1.9 ms, caught by the Whole-batch rule; safe mock → 1×201 + 4×409, passed.
- **Live region:** the Run view announces start, finish and blocked (`ScenarioRunView.tsx:119-129`).
- **Detector:** `detect.mjs` 0 issues in `features/scenarios`; overlay hits are DESIGN.md-sanctioned density except the repeated helper prose.
