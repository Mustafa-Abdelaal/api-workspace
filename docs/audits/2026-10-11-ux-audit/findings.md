# Findings: UX Audit 2026-10-11 (deep, scope `all`)

Every open finding from this run, ordered P1 to P3. Each was confirmed in source (file:line) and, where noted, live. Findings marked ⚑ need your decision; see [README](README.md#-needs-your-decision) and `docs/backlog.md`.

Severity: **P0** blocks a core journey, fails WCAG A, or risks data loss without warning. **P1** major friction, misleading state, or a keyboard dead end. **P2** noticeable friction with a workaround. **P3** polish.
Size: **S** frontend-only, ≤ ~3 files, existing pattern. **M** several components, new UI state, or a new pattern. **L** backend/API/cross-cutting. **XL** new entity or flow.

Several of Assessment A's claims did not survive source verification. They are listed under [Rejected on verification](#rejected-on-verification) so later runs don't re-raise them.

---

## P1

### UX-env-prod-send-unguarded — Send and Workflow runs fire at a PROD-tagged environment with no check · ⚑

| Field | Content |
|---|---|
| **Persona** | Both, QA |
| **Lens** | Error prevention |
| **Evidence** | `isProductionLikeEnvironment()` (`frontend/src/lib/environmentName.ts:14`) is read only by `TopBar.tsx:205` and `:270`, for the red dot and PROD tag. Nothing in the Send path (`useExecuteRequest.ts`) or the Workflow run path reads it. Live: with *Production* active, Ctrl+Enter sent `GET /health` at once ([03-send-to-production.png](screenshots/03-send-to-production.png)), and Run fired 5 concurrent threads at Production with no prompt ([02-workflow-run-flaky-label.png](screenshots/02-workflow-run-flaky-label.png)). `Ctrl/Cmd+Shift+E` cycles environments silently, so a keyboard user can land on Production and send in two keystrokes. |
| **Repro** | 1. Sign in as a project owner. 2. Pick an environment named *Production* (it shows the PROD tag). 3. Open any endpoint and press Ctrl+Enter, or open a Workflow and press Run. 4. The request or the whole batch goes out with no confirmation. |
| **Why it matters** | The PROD tag (f472565) makes production visible but doesn't stop anything. Workflows exist to fire many concurrent writes (coupon redemptions, payments); firing that at production by mistake creates real duplicate records. This is the highest-risk action in the product. |
| **Direction** | **A (recommended):** confirm before a Workflow run, and before a single Send whose method isn't GET/HEAD/OPTIONS, when the active environment is production-like: "Send to Production?" with a "Don't ask again for this tab" option. Reads stay one keystroke. **B:** confirm the first Send of any method to a production-like environment once per session. **C:** no confirmation; repeat the environment name in the response status line and tint the composer. |
| **Size** | M (frontend: a confirm in the Send and Run paths, per-tab or per-session state, shortcut paths too) |
| **Fix-now?** | No. P1 with three plausible directions; it changes what Send does. |

### UX-a11y-send-result-not-announced — A Send result is never announced to screen readers · ⚑

| Field | Content |
|---|---|
| **Persona** | Both (screen reader) |
| **Lens** | Accessibility, feedback |
| **Evidence** | The status line (`components/response/ResponseViewer.tsx:158-180`), the error panel (`:119-123`) and the "Run blocked" banner (`features/request/components/RequestPanel.tsx:456-458`) have no `aria-live`/`role="status"`/`role="alert"`. Workflows already do this right with an sr-only live region (`ScenarioRunView.tsx:82`). WCAG 4.1.3 (AA). Found by the impeccable audit sub-agent; confirmed in source. |
| **Repro** | 1. With a screen reader on, open an endpoint. 2. Press Ctrl+Enter. 3. Nothing is announced: not "200 OK", not a failure, not a cancel or timeout, not that Send was blocked by an unresolved variable. |
| **Why it matters** | Send is the core loop. A screen-reader user has to hunt for the result after every request. |
| **Direction** | Copy the Workflow sr-only polite live region into `ResponseViewer` ("200 OK, 91 ms, 65 bytes" / "Request failed: …"), and give the blocked banner `role="alert"`. |
| **Size** | S |
| **Fix-now?** | Eligible for `/ux-audit fix` (S, existing pattern, frontend-only). Deep mode ships nothing, so it is ⚑ as an open P1. |

### UX-settings-contract-health-collapse — Contract Health table hides the endpoint column when the Variables panel is open · ⚑

| Field | Content |
|---|---|
| **Persona** | Both |
| **Lens** | Look & feel, responsive |
| **Evidence** | `features/projects/components/tabs/ContractHealthTab.tsx:158-210`: Request Schema `w-32`, Response Resource `w-52`, Examples `w-28`, Last Modified `w-32` (576px fixed) with `flex-1 min-w-0` for Endpoint. At 1280px with the 340px Variables panel open, the Endpoint column is about 30px. The method prints over "None" in the next column, and the endpoint's name and path are gone ([01-contract-health-collapsed.png](screenshots/01-contract-health-collapsed.png)). Rule UI-07. |
| **Repro** | 1. Open Project Settings → Contract Health for a project with endpoints. 2. Open the Variables panel (Ctrl/Cmd+Shift+V). 3. Rows read `DELETE` over `None`, with no endpoint name. |
| **Why it matters** | The table exists to tell you *which endpoint* lacks a contract. At a common width it can't. |
| **Direction** | **A (recommended):** a CSS grid with `minmax(12rem,1fr)` for Endpoint and truncating, narrower fixed columns (titles on truncation), so Endpoint keeps a floor and the table scrolls horizontally below it. **B:** hide Examples and Last Modified below a container width. |
| **Size** | S |
| **Fix-now?** | Eligible for `/ux-audit fix` (A follows UI-07's truncate-plus-title pattern). ⚑ as an open P1. |

---

## P2

### UX-workflow-run-intent-hidden — A Workflow's Run view doesn't say what the run proves

| Field | Content |
|---|---|
| **Persona** | QA, Beginner |
| **Lens** | Recognition, feedback |
| **Evidence** | `ScenarioRunView.tsx` renders neither the suite's `description` nor any assertion (grep: no `description` or assertion summary in the file). Live: *Coupon redemption race* is described "Exactly one of 20 concurrent redemptions should succeed" but runs 5 threads with only a per-thread `status is 200` rule and no batch rule. It reports **passed** with all 5 succeeding ([02-workflow-run-flaky-label.png](screenshots/02-workflow-run-flaky-label.png)). |
| **Repro** | 1. Open a Workflow whose racing step has more than one thread and no Batch rule. 2. Run it. 3. It says "passed", and nothing on the Run view shows which rules were checked. |
| **Why it matters** | Race detection is the product's second pillar. A "passed" race that checked nothing about how many threads may win is a false all-clear, and to see what was checked you have to switch to Edit. |
| **Direction** | **A (recommended):** under the title, a one-line assertion summary per step ("Per thread: status is 200 · Batch: none"), plus a muted warning on a step with more than 1 thread and no Batch rule: "Nothing checks how many threads may succeed." **B:** the summary only, no warning. |
| **Size** | M |
| **Fix-now?** | No. Two directions, and it adds new run-view content. |

### UX-workflow-flaky-label-latest — The flaky-assertion banner quotes the latest run, which may be a pass

| Field | Content |
|---|---|
| **Persona** | QA |
| **Lens** | Clarity |
| **Evidence** | `lib/scenarioFlakiness.ts:75-79` sets `label` from the last run in the loop, which is the newest. After a passing run the banner reads "Redeem coupon: Expected status to be 200 — got 200" next to ●●●● history ([02-workflow-run-flaky-label.png](screenshots/02-workflow-run-flaky-label.png)). The banner title is also 49 characters of all-caps body text (impeccable overlay `all-caps-body`). |
| **Repro** | 1. Run a Workflow so one rule fails in some runs and passes in others, with the latest run passing. 2. The History banner quotes the passing result. |
| **Why it matters** | The banner's job is to say what went wrong. It shows a sentence that reads as a pass. |
| **Direction** | Name the rule ("status is 200"), then the most recent *failing* outcome ("got 409 in 3 of 5 runs"). Sentence-case the title. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-readonly-save-offered — A read-only member is offered Save that can only fail

| Field | Content |
|---|---|
| **Persona** | Both (QA, Frontend, or any member without edit rights) |
| **Lens** | Feedback/state |
| **Evidence** | `pages/WorkspacePage.tsx:984-991` shows the Save button whenever the tab is unsaved, with no `canEditActiveProject` check. Ctrl/Cmd+S (`RequestPanel.tsx:378`) is also ungated. The server refuses the save, and `useSaveEndpointDraft.ts:80` shows an error toast. Live as `omar.qa` (qa): typing a body value showed "● Unsaved · Save" ([06-readonly-save-offered.png](screenshots/06-readonly-save-offered.png)). The Contract tab already does this right with a view-only banner. |
| **Repro** | 1. Sign in as a member without edit rights. 2. Open an endpoint and change a header or body value. 3. "Unsaved" and **Save** appear. 4. Save fails with an error toast. |
| **Why it matters** | Editing a request to send it is legitimate for read-only members. Offering a Save that fails is a misleading affordance, and the failure arrives only after they try. |
| **Direction** | For non-editors, replace Save with a muted "View only — changes aren't saved" note (the Contract banner's wording), and make Ctrl/Cmd+S a no-op with the same note. Keep the draft so it can still be sent. |
| **Size** | S |
| **Fix-now?** | Eligible. Display only; server enforcement is unchanged. |

### UX-send-no-base-url-error — Sending a path with no base URL fails as "Could not resolve host"

| Field | Content |
|---|---|
| **Persona** | Beginner |
| **Lens** | Error recovery (UI-04) |
| **Evidence** | Live as a new user: a new project (name only), new endpoint `GET /health`, Send → "Request Failed — Could not resolve host: health" ([04-no-base-url-error.png](screenshots/04-no-base-url-error.png)). The chip says "No base URL" right beside it. `describeUnresolvedUrl()` (`lib/urlTokens.ts:58`) handles `{{var}}` and `{param}`, but not a URL that is only a path. The browser build relays the path to the proxy, which reports the curl error. |
| **Repro** | 1. Create a project with no Base URL. 2. Create endpoint `GET /health`. 3. Send. |
| **Why it matters** | It is the first request a new user sends. The error names a host that doesn't exist instead of the missing base URL. |
| **Direction** | Pre-flight: a URL with no scheme and no resolved base URL stops Send with "This request has only a path (`/health`). Set a Base URL from the chip, or type a full URL." That is the same blocked-banner pattern as unresolved variables. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-network-error-firefox-raw — Firefox shows the raw "NetworkError when attempting to fetch resource."

| Field | Content |
|---|---|
| **Persona** | Both (Firefox users of the web build) |
| **Lens** | Error recovery (UI-04) |
| **Evidence** | `lib/requestDispatcher.ts:215` only treats `'Failed to fetch'` (Chromium) and `'Load failed'` (Safari) as connection failures, so Firefox's `TypeError` message falls through as-is ([05-firefox-network-error.png](screenshots/05-firefox-network-error.png)). |
| **Repro** | 1. In Firefox, send a request to an unreachable host (`http://localhost:9/nothing`). 2. The panel shows the browser's raw string. |
| **Direction** | Treat any `TypeError` from `fetch` (or also match `NetworkError when attempting to fetch resource.`) as a connection failure, so `describeConnectionFailure()` runs. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-shortcut-ctrl-shift-v-paste — Ctrl/Cmd+Shift+V in a text field toggles the Variables panel instead of pasting

| Field | Content |
|---|---|
| **Persona** | Power |
| **Lens** | Efficiency, consistency |
| **Evidence** | `pages/WorkspacePage.tsx:701-706` handles the chord globally with `preventDefault()` and no editable-target guard. TopBar's `?` handler has one. Live: with focus in the URL field, Ctrl+Shift+V resized the URL field from 648 to 308px (panel opened) and pasted nothing. Ctrl+Shift+V is "paste as plain text" in Chrome, Firefox and most Linux apps. |
| **Repro** | 1. Copy a URL or JSON. 2. Click into the URL bar or a body field. 3. Press Ctrl+Shift+V. 4. The Variables panel opens; nothing is pasted. |
| **Direction** | Skip the shortcut when the event target is an input, textarea or contenteditable (as the `?` handler does). The panel stays one click away on the braces icon. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-sidebar-filter-keyboard — The endpoint filter has no keyboard path to its results

| Field | Content |
|---|---|
| **Persona** | Power |
| **Lens** | Efficiency, keyboard |
| **Evidence** | The filter input's `onKeyDown` handles only Escape (`features/folders/components/FolderTreePanel.tsx:670-671`). Live (Assessment A): Ctrl+K → type `order` → ArrowDown / Enter did nothing. Tab still reaches the tree. |
| **Repro** | 1. Press Ctrl/Cmd+K. 2. Type part of an endpoint name. 3. Press ArrowDown or Enter. Nothing happens. |
| **Why it matters** | Filter → open is the power-user loop (Postman/VS Code: type, Enter). Today it needs the mouse or a Tab hunt through the clear button. |
| **Direction** | ArrowDown moves focus to the first visible treeitem (the tree's roving tabindex already exists). Enter opens the first match. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-sidebar-row-path-hint — Sidebar rows never show the path once an endpoint has a name

| Field | Content |
|---|---|
| **Persona** | Power |
| **Lens** | Recognition |
| **Evidence** | `features/endpoints/components/EndpointRow.tsx:224`: a named row shows the name and its `title` is the name too. The path appears only for unnamed endpoints (`:226`). The filter (`matchesEndpointQuery`) also matches the path, so a filter hit can look unrelated to the query ([09-sidebar-filter.png](screenshots/09-sidebar-filter.png), `order`). On *ISupply RX* (imported before F7's method+path names), dozens of rows read "Store a newly cre…". |
| **Direction** | Make the row title `METHOD /path — name`. When the filter matched only the path, show the path muted under or after the name. |
| **Size** | S |
| **Fix-now?** | Eligible (title part). The "show path on a path match" part is part of the same S slice. |

### UX-sidebar-project-delete-blast-radius — Deleting a project is a one-line inline confirm with no blast radius

| Field | Content |
|---|---|
| **Persona** | Both (owner) |
| **Lens** | Error prevention (UI-05) |
| **Evidence** | `features/projects/components/ProjectNavItemDeleteConfirm.tsx:32-50` renders `Delete "<name>"?  Delete  Cancel` inline in the sidebar row. Nothing says it also deletes every endpoint, folder, Resource, Example, Workflow, run, history entry and membership, and there is no undo. Endpoint delete has an undo toast. |
| **Repro** | 1. As a project owner, hover the project row → trash. 2. The row turns into the inline confirm. |
| **Direction** | The shared `AlertDialog` with counts ("Delete Storefront API? 58 endpoints, 8 folders, 1 Workflow and 3 members' access go with it. This can't be undone."), as UI-05 requires. |
| **Size** | M (needs per-project counts in the client; the Admin projects list has them server-side) |
| **Fix-now?** | No: M. |

### UX-a11y-response-tree-disclosure — The response tree's expand buttons are unnamed and stateless

| Field | Content |
|---|---|
| **Persona** | Both (screen reader, keyboard) |
| **Lens** | Accessibility (A11Y-06, A11Y-08) |
| **Evidence** | `features/request/components/JsonTreeNode.tsx:230-233`: every toggle is named "Expand"/"Collapse" with no key and no `aria-expanded`. Leaf actions at `:174-181` and `:245` shrink `CopyValueButton`/`UseAsVariableButton` to `w-4 h-4` (16px). Since a7733f8 this tree is the default response view. `FormBodyEditor.tsx:150-151` already does it right. |
| **Direction** | Copy the Form editor's toggle (`aria-label="Collapse address"`, `aria-expanded`), and drop the `w-4 h-4` overrides. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-a11y-nested-form-path-names — Nested Form rows are only indented visually

| Field | Content |
|---|---|
| **Persona** | Both (screen reader); Power (deep bodies) |
| **Lens** | Accessibility (WCAG 1.3.1) |
| **Evidence** | `features/request/components/FormBodyEditor.tsx:109-113`, `:169`, `:200` and `features/scenarios/components/StepBodyRows.tsx:89-92`, `:142`, `:167`: depth is `aria-hidden` indent rails, and every input is named "Row key"/"Row value". So `address › street` and a top-level `street` sound the same. Each level also costs 20px plus a 24px arrow from a `minmax(140px,1fr)` key column (10px per level in step cards), so from about depth 5 the key input shrinks to almost nothing. |
| **Direction** | Name the inputs by path ("Value of address › street"), and floor the key input width (scroll the row instead). |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-composer-host-chip-crowds-url — The Base URL host chip never shrinks, so the URL field does

| Field | Content |
|---|---|
| **Persona** | Power (narrow windows, Variables panel open) |
| **Lens** | Responsive (UI-07) |
| **Evidence** | `features/request/components/URLBar.tsx:118`: the chip is `shrink-0 … max-w-60`. Live at 1100px with the Variables panel open and an 18-character host (`localhost:8010/api`, chip 148px), the URL input is **128px** ([08-host-chip-1100.png](screenshots/08-host-chip-1100.png)). A host near the 240px cap would leave it about 36px. The host was a short "Base URL" label before f472565. |
| **Direction** | Let the chip shrink (`shrink min-w-16`, host truncates; the full value is already in `title` and the popover), and give the URL input a floor. |
| **Size** | S |
| **Fix-now?** | Eligible. |

---

## P3

### UX-workspace-first-run-copy — The zero-projects screen says "Select a project" and leaves out Workflows

| Field | Content |
|---|---|
| **Persona** | Beginner |
| **Lens** | Clarity |
| **Evidence** | Live as a new user ([07-first-run-empty.png](screenshots/07-first-run-empty.png)): "Postboy — Select a project to get started" while the sidebar says "No projects yet". The three cards are Request Schemas ("Define DTOs…"), Drift Detection and Examples. Workflows, the second pillar, isn't mentioned, and "DTOs" is the first word a new user reads. The *project* empty state (4cf73e8) already gets this right. |
| **Direction** | With no projects: "Create a project to get started". Make the third card Workflows ("Race one request from many threads…"), and write "request shape" for DTO. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-settings-base-url-link-focus — "Set a Base URL in Project Settings" doesn't land on the field

| Field | Content |
|---|---|
| **Persona** | Beginner |
| **Lens** | Efficiency |
| **Evidence** | Live: the "No base URL" chip popover's link opens Project Settings → Overview with focus on `BODY`. The Base URL field is third on the page and isn't focused or highlighted (`URLBar.tsx:65`, popover link). |
| **Direction** | Open Overview with the Base URL input focused (`initialFocus` pattern), or open the Variables panel's Base URL row, which edits the same field. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-response-search-placeholder-contrast — The "Search response…" placeholder is 3.87:1 in Wanderer

| Field | Content |
|---|---|
| **Persona** | Both |
| **Lens** | Accessibility (A11Y-01/02) |
| **Evidence** | `contrast-scan.js`, Run view after Send, light: `#837f7d` on `#fefbf9`, 12px. The only failure across 13 screens × 2 themes. Input: `components/response/ResponseBodyView.tsx:122`. |
| **Direction** | Use `placeholder:text-muted-foreground` (not a faded step), as the other inputs do. |
| **Size** | S |
| **Fix-now?** | Eligible. |

### UX-a11y-faded-muted-text — Five places fade muted text with an opacity modifier

| Field | Content |
|---|---|
| **Evidence** | A11Y-02. `URLBar.tsx:120` (off-state host `text-muted-foreground/70` + line-through, about 4.3:1 light and 3.9:1 dark at 11px, estimated), `URLBar.tsx:378` (`/80`), `EnvironmentComparisonDialog.tsx:131` and `:135` ("—", "(empty)" at `/50`), `AdminProjectsPage.tsx:138` (`/70`). |
| **Direction** | Plain `text-muted-foreground`; carry the state with the icon, line-through or border. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-request-stop-reads-as-failure — Stopping your own request shows "Request Failed" in red

| Field | Content |
|---|---|
| **Evidence** | `useExecuteRequest.ts:400-403` routes a user Stop to `setError`. `ResponseViewer.tsx:119-123` renders red "Request Failed" over "Request cancelled", the tab dot turns red (`TabBar.tsx:168-175`), and the previous response is replaced. |
| **Direction** | A neutral "Stopped" state that keeps the last response. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-oauth-stop-noop-token-fetch — Stop does nothing while an OAuth2 token is being fetched

| Field | Content |
|---|---|
| **Evidence** | `useExecuteRequest.ts:173`, `:177`, `:315`, `:383`: `isLoading` includes `isFetchingOAuth2Token`, so Stop shows, but `cancel()` aborts a controller the token fetch never receives. The dispatch then starts already aborted. |
| **Direction** | Pass the abort signal into the token fetch, or hide Stop during that phase. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-a11y-weak-focus-remaining-inputs — Nine standalone inputs still have no focus ring

| Field | Content |
|---|---|
| **Evidence** | `outline-none focus:border-muted-foreground` with no ring: `FolderRow.tsx:263`, `:504`; `FolderTreePanel.tsx:666`, `:746` (the endpoint filter); `ResponseBodyView.tsx:122`; `CommandPalette.tsx:134`; `PostmanImportTree.tsx:114`; `variableChips.tsx:76`. 52bf5e6 fixed the auth inputs only. |
| **Direction** | The shared ring 52bf5e6 used. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-tree-form-vocabulary — The response tree and Form say different things for the same data

| Field | Content |
|---|---|
| **Evidence** | UI-09. Tree / step dry run: "3 keys", `item-0` (`JsonTreeNode.tsx:116-124`, `:202`). Form: "Object · 3 fields", "item 0" (`serializeBody.ts:95-98`, `FormBodyEditor.tsx:122`). |
| **Direction** | One vocabulary: "3 fields", "item 0". |
| **Size** | S · **Fix-now?** Eligible. |

### UX-tabs-names-no-title — Truncated tab names have no tooltip

| Field | Content |
|---|---|
| **Evidence** | UI-07. Endpoint, project and Workflow tab names are `max-w-32 truncate` with no `title` (`TabBar.tsx:219`, `:221`, `:315`, `:352`). Only Example tabs have one (`:260`). |
| **Size** | S · **Fix-now?** Eligible. |

### UX-a11y-tab-close-nested — The tab close button is nested inside `role="tab"`

| Field | Content |
|---|---|
| **Evidence** | A11Y-06. `TabBar.tsx:196-233`: the × `<button>` (which holds the unsaved dot since 7e746c5) sits inside the `div role="tab"`, whose children are presentational. Enter on the × also bubbles to the tab's `onKeyDown` and activates it while closing. |
| **Direction** | Make the close button a sibling of the tab element inside a non-tab wrapper (the EndpointRow pattern), and stop propagation. |
| **Size** | M · **Fix-now?** No: M. |

### UX-send-title-hardcoded-cmd — The Send tooltip hard-codes "⌘/Ctrl"

| Field | Content |
|---|---|
| **Evidence** | UI-08. `components/request/SendButton.tsx:35`: `"Send (⌘/Ctrl+Enter)"` instead of `isMacPlatform()`. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-workflow-discard-unnamed — The Workflow discard prompt doesn't name the Workflow

| Field | Content |
|---|---|
| **Evidence** | UI-05. `hooks/useUnsavedTabCloseGuard.tsx:66-67` says "This workflow…"; the endpoint prompt names the endpoint. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-workflow-step-meta-hover-only — A step's own thread count and delay are marked only by weight and a hover title

| Field | Content |
|---|---|
| **Evidence** | A11Y-07. `ScenarioStepCard.tsx:236-238`, `:370-371` and `ScenarioRunView.tsx:176-180`: an override is semibold text plus a `title` on a non-focusable span; the Run view's delay column is a bare "0ms". |
| **Direction** | Visible words: "5 threads (own)", "delay 0ms". |
| **Size** | S · **Fix-now?** Eligible. |

### UX-perf-response-search-reparse — Searching a response re-parses the whole body on every keystroke

| Field | Content |
|---|---|
| **Evidence** | `ResponseBodyView.tsx:89`, `:108`: each keystroke runs a `TextEncoder` copy, `JSON.parse` and a full tree filter on bodies up to the 300 KB guard. |
| **Direction** | `useMemo` the parsed body; `useDeferredValue` for the query. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-copy-feedback-ignores-denial — "Copied" shows even when the clipboard refused

| Field | Content |
|---|---|
| **Evidence** | `CopyValueButton.tsx:16-19`, `URLBar.tsx:77-81`, `ResponseViewer.tsx:96-99` confirm without awaiting `navigator.clipboard.writeText`. Carried from the 2026-10-07 notes. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-contract-shared-resource-blast-radius — "shared Resource" doesn't say how many endpoints an edit changes

| Field | Content |
|---|---|
| **Evidence** | Assessment A, live in the Contract view on *ISupply RX*: "20 fields · shared Resource", with no count of the endpoints using it and no warning when editing a field that changes them all. |
| **Direction** | "Used by N endpoints" in place of "shared", linked to the list. |
| **Size** | M (needs a per-Resource usage count in the client) · **Fix-now?** No: M. |

### UX-contract-wrapped-jargon — "Wrapped in data / withoutWrapping()" is Laravel-only language

| Field | Content |
|---|---|
| **Evidence** | Contract view → Response shape: the toggle's help says "Turn off when the backend calls withoutWrapping()". The Run strip says "Single object, not under data". |
| **Direction** | Lead with "The response is inside a `data` key", with the Laravel note as secondary text. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-request-response-split — The request pane keeps 400px even when its sub-tab is empty

| Field | Content |
|---|---|
| **Evidence** | `lib/store.ts:118` defaults `postboy:request-response-split` to 400px (chosen so Basic Auth's fields fit). A GET with no params leaves about 280px of empty Params area while the response, about 300px at 900px tall, scrolls ([03-send-to-production.png](screenshots/03-send-to-production.png)). It's resizable and persisted. |
| **Direction** | **A:** default the split to a ratio (40/60). **B:** keep 400 but let an empty sub-tab collapse to its content. Recommend A. |
| **Size** | M · **Fix-now?** No: a direction call. |

### UX-sidebar-resources-unfiltered — The Resources section ignores the filter and doesn't scale

| Field | Content |
|---|---|
| **Evidence** | Assessment A, *ISupply RX* (43–86 Resources): the Resources list stays fully expanded while the endpoint filter is active, and dominates the sidebar ([09-sidebar-filter.png](screenshots/09-sidebar-filter.png)). |
| **Direction** | Apply the filter to Resources too, and collapse the section by default above about 20 items. |
| **Size** | M · **Fix-now?** No: M. |

### UX-shortcut-search-scope — Ctrl/Cmd+K filters this project; searching everything is Ctrl/Cmd+Shift+K

| Field | Content |
|---|---|
| **Evidence** | `ShortcutsDialog.tsx`: Ctrl+K "Search endpoints" (the sidebar filter for the selected project), Ctrl+Shift+K "Command palette" (all projects, Workflows, environments). In Postman and VS Code, Ctrl+K / Ctrl+P is "search everything". The palette's commands are only theme, shortcuts and new project (`CommandPalette.tsx:98-103`): no recent items, no "send", no "switch environment". |
| **Direction** | **A:** swap the two chords. **B:** keep them and add recent items plus "Switch environment" and "Run Workflow" commands to the palette. Recommend B (no muscle memory broken for existing users). |
| **Size** | M · **Fix-now?** No: a direction call. |

### UX-shortcut-alt-w-single-tab — Alt+W silently does nothing when one tab is open

| Field | Content |
|---|---|
| **Evidence** | `pages/WorkspacePage.tsx:673`: `if (activeTabId && openTabs.length > 1)`. The Shortcuts dialog doesn't mention the limit, and the × on the same tab closes it. |
| **Direction** | Let Alt+W close the last tab too (same path as its × button). |
| **Size** | S · **Fix-now?** Eligible. |

### UX-settings-no-environments-entry — Project Settings has no Environments entry

| Field | Content |
|---|---|
| **Evidence** | Assessment A. Project Settings tabs: Overview, Auth, Headers, Members, Integrations, Contract Health. Environments are created and edited only from the Variables panel and the top-bar picker. |
| **Direction** | A one-line pointer on Overview ("Environments and their variables live in the Variables panel →", opening it). Not a new tab. |
| **Size** | S · **Fix-now?** Eligible. |

### UX-login-token-error-copy — The Token tab's error doesn't say which token it wants

| Field | Content |
|---|---|
| **Evidence** | `AuthService.php:85` matches the stored access token shown on Profile, so a Sanctum bearer (`01m…|…`), which API developers will try, fails with "The provided token is invalid." The help line (d58ab8b) names Profile → Access Token, but the error doesn't. |
| **Direction** | When the pasted value contains `|`, say: "That looks like an API bearer token. Paste the access token from Profile → Access Token." |
| **Size** | S · **Fix-now?** Eligible (client-side message on a 422 for a value with `|`). |

### UX-perf-no-route-splitting — The entry bundle is one 1.39 MB chunk (carried)

| Field | Content |
|---|---|
| **Evidence** | Re-measured 2026-10-11: `vite build` → `index-*.js` **1,385.26 kB** (383.38 kB gzip), up from 1.37 MB. Original report: [2026-10-05](../2026-10-05-ux-audit/findings.md#ux-perf-no-route-splitting--the-entry-bundle-is-one-137-mb-chunk-and-route-splitting-barely-dents-it). |
| **Size** | M · **Fix-now?** No: M. |

---

## Rejected on verification

Raised by a sub-agent this run, then checked and dropped. Recorded so later runs don't re-raise them.

| Claim | Why it's not a finding |
|---|---|
| A read-only (`qa`) member can open the Workflow editor and Save | By design: ADR 025 and the handbook's Roles section ("Workflows and saved Examples currently have no role restriction at all"). `UpdateScenarioSuiteRequest::authorize()` is membership-only on purpose. |
| "Remove string from all endpoints" has no confirmation | It has an `AlertDialog` and states the count ("Remove from N endpoints", `BulkRemoveEndpointString.tsx:30-76`). |
| Integration rotate/delete are unlabeled icons | Both have `aria-label` and `title` (`IntegrationsTab.tsx:335-346`). |
| History compare checkboxes are unlabeled | `aria-label="Select run from … for comparison"` (`ScenarioRunHistorySection.tsx:97`). |
| The decorative texture behind the sidebar tree | Kept deliberately in 70a6f93 (ADR 023 amendment). |
| The presence chip never shows at the default sidebar width | Below 220px it becomes a `Layers` icon with the same tooltip (`EndpointRow.tsx:240`). |
| Many imported endpoints share summary-based names | *ISupply RX* was imported before F7 (a3f0758). New imports name endpoints from method + path, and the default override (ADR 033) renames them on re-import. The tooltip part is kept as `UX-sidebar-row-path-hint`. |
| The Token tab rejects a working token | By design: it matches the access token shown on Profile, not a Sanctum bearer. The copy part is kept as `UX-login-token-error-copy`. |
| Profile shows "—" for the access token | An artifact of the audit seeding the session without a login. A real password login shows it (checked live). |
