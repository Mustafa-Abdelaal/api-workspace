# UX Audit — 2026-10-07 (fix mode, full round)

**Mode:** `fix`, scope all, no fix cap ("all you can handle"). The full round the 2026-10-06 run deferred: impeccable critique and audit, the live walk in both themes with `contrast-scan.js`, and the journeys the last two runs skipped.
**Baseline:** [2026-10-05](../2026-10-05-ux-audit/README.md) and [2026-10-06](../2026-10-06-ux-audit/README.md) plus the Queue in `docs/backlog.md`. All carried rows were re-verified in code; none changed state except as listed under "Resolved".
**Files:** [`fixed.md`](fixed.md) (eight fixes, six commits) · open findings are in the "Open findings" section below (a separate `findings.md` could not be written in this session)

## ⚑ Needs your decision

Pending and untouched: the four from 2026-10-05 (`UX-endpoint-base-url-hidden`, `UX-global-browser-reserved-shortcuts`, `UX-scenario-pillar-buried`, `UX-variables-server-active-env-ignored`) and the two from 2026-10-06 (`UX-form-existing-raw-bodies`, `UX-response-default-json-tree`). New this run:

| ID | Size | Decision |
|---|---|---|
| UX-step-remembered-raw-mode | S | The Workflow editor remembers a Raw pick for the session (Finding F-04), so one Raw click makes every later step open in Raw. Keep it (A), or always open new steps in Form (B, recommended by Rule 14)? |
| UX-admin-lists-unpaginated | L | Both Admin lists return and render every row (1,313 users in this dev DB). Paginate server-side (needs an API change, A), or leave it for the small installs it is meant for (B)? |

## How the run went

- **impeccable:** `critique` ran dual-agent (Assessment A design review and Assessment B detector, as two isolated sub-agents); synthesis persisted to `.impeccable/critique/` (trend for the workspace target: 25 → 27 of 40). `audit` ran inside Assessment B over `frontend/src`. The in-page detector overlay was **skipped**: the single Playwright browser was owned by the parent session, so B ran the CLI and the source audit only.
- **Live walk:** Playwright at 1280×900 and 1100×800, `contrast-scan.js` in Duelist and Wanderer on every screen below. Vite on `:5174` was already running and was left running.
- **Review:** every behavioral slice went through the `reviewer` subagent (one Important finding in round 1 of the run-view slice, fixed; the rest approved first time).
- **Journeys covered:** 1 (login, workspace; not the empty-workspace/first-project path), 2 (Form-first body of a Source Sync endpoint, Auth tab with OAuth 2.0 client-credentials and PKCE screens, send, response), 3 (extract a Resource from a response, link it, drift report with a deliberately drifting Resource, Contract tab), 5 (folder drag-and-drop, sidebar), 6 (built the seeded suite's first step in the UI, ran it passing and failing, run history), 7 (Source Sync push: created an integration, pushed an OpenAPI spec, saw "Applied · 2 added" and the synced endpoints), 8 (Integrations tab, Admin → Users and Projects in both themes), 9 (session expiry, theme toggle, the ≈1100px width check with the Variables panel open, unsaved-draft behaviour for a Workflow, login Token tab and error state).
- **Still unwalked:** the real OAuth2 provider popup (needs a provider), environment switching with real Staging/Production values, the manual OpenAPI-file import dialog this run (walked 2026-10-06), a role pass as the read-only member (`omar.qa`), keyboard-only tree walk, 200+ endpoint scale, the 404 page and shortcuts dialog (walked 2026-10-05).
- **Seeded data left in the dev DB:** on the Storefront API project the suite **Coupon redemption race** now has one step (`Redeem coupon`, GET `/health`, 5 threads, assertion status = 200) and three run-history rows; a Resource **Health Check** that *drifts* against the live `/health` (`db` typed integer, an extra required `version`); an integration **billing-service** with a pushed spec (endpoints **Create invoice**, **List invoices** and two Resources). `dana.owner`'s API tokens were deleted to test session expiry and she was signed in again. The dev DB also holds about 1,300 users and 1,075 projects from earlier test runs. `.impeccable/critique/` holds one new gitignored snapshot.

## Shipped

| Slice | What a user sees | Commit |
|---|---|---|
| Workflow step body re-reads Raw edits | Editing the JSON in a step's Raw tab and switching back to Form shows (and saves) your edit | `e4917f3` |
| Refresh honesty and toast theme | "Refresh all data" no longer says "refreshed" when nothing loaded; toasts match the Duelist/Wanderer toggle, not the OS | `8d2ad9f` |
| AA contrast on drift labels, four named inputs | Validation count and Type Mismatch label readable in Wanderer; screen readers hear a name for the tab filter, invite search, step label and raw assertions box | `5bd188e` |
| Failed thread reasons on screen | A Workflow run lists "Expected status to be 201 — got 200 · 5 of 5 threads" instead of a bare red X | `817a863` |
| Narrow-pane and Admin layout | Form key boxes stay usable at 1100px with the Variables panel open; Admin → Users emails stay on one line | `06f17d0` |
| New steps no longer start in Raw by accident | Picking an endpoint whose Example body is a list no longer makes every later step open in Raw | `a93f88a` |

## Scorecard

Scores are 0–4. The 2026-10-05 first run scored without any later run re-measuring; 2026-10-06 carried them.

| Dimension | 2026-10-05 | 2026-10-06 | Now | Why |
|---|---|---|---|---|
| Beginner clarity | 3 | 3 | 3 | Contract, Source Sync and Integrations copy teach well; Token login help and session-expired message missing |
| Beginner discoverability | 2 | 2 | 2 | Workflows still sit below the tree (⚑); Drift detail is two clicks away |
| Power-user efficiency | 3 | 3 | 3 | Narrow-pane Form fixed; no cancel for a hung request, no Workflow draft guard |
| Keyboard & a11y | 3 | 3 | 3 | Four unnamed inputs fixed; 33 `role="tab"` toggles without the tab pattern, weak input focus ring |
| Feedback & states | 2 | 2 | 2 | Run reasons and Refresh now honest; host still hidden (⚑), tab dots still alike |
| Look & feel (Wanderer) | 3 | 3 | 3 | Drift chips fixed; placeholder, hover button, tint and JSON-string near-misses remain |
| Look & feel (Duelist) | 4 | 4 | 4 | Zero contrast failures on every screen walked, incl. login, admin, run view, OAuth2 |
| Consistency | 2 | 2 | 2 | Example modal still opens in JSON (Rule 14); response panel vs History |

**impeccable critique:** 27/40 (Good), up from 25 — 1 Status 3 · 2 Match 2 · 3 Control 2 · 4 Consistency 3 · 5 Error prevention 2 · 6 Recognition 3 · 7 Flexibility 3 · 8 Minimalism 3 · 9 Error recovery 3 · 10 Help 3. The detector found one false positive (bounce easing in the opt-in fun mode).
**impeccable audit:** 16–17/20 (Good) — Accessibility 3 · Performance 3 · Responsive 3.5 · Theming 3 · Integrity 4. Not like-for-like with 12/20 on 2026-10-05: this run's brief excluded the already-recorded debt (hard-coded status colours, status-colour helpers, un-gated pulses, the 1.37 MB chunk).

## Look and feel — contrast scan

- **Duelist:** 0 failures on the suite run (passed and failed), run history, Integrations (empty and with a token), the Body Form editor, the Auth tab with OAuth 2.0 and PKCE, login (both tabs and the error state), Admin Users, and 1100px with the Variables panel.
- **Wanderer:** the known near-misses — placeholder `Search response…` 3.84:1, primary button text while hovered 4.26:1, active-tab tint 4.36:1 (Run, Contract, Extract as Resource), JSON strings on the textured background 4.47:1. New: the drift badge 4.21:1 and Type Mismatch 4.33:1 (both **fixed**, `5bd188e`) and the sonner success toast 4.26:1 (queued). Admin Users and Projects, Contract tab, suite run view: no others.

## Beginner experience

Source Sync and Integrations are the best-explained surfaces: the page says what a push does, the token is shown once with a clear warning, and the result reads "Applied · 2 added · 0 changed". Extracting a Resource from a response, then seeing "Response matches contract", then a drift report that names the field, the type and the miss, is a clean teaching loop. Gaps: a drifting response says "Drift detected: 2 fields" as plain text, and the report is behind a tab called Validation ([UX-drift-detail-two-clicks](#open-findings)); the login Token tab never says where the token is; an expired session lands on Login without a word.

## Power-user experience

Folder drag-and-drop moves an endpoint into a folder smoothly. Suite runs give a timeline, per-thread chips and persisted history. What hurts: a hung request cannot be cancelled or time out ([UX-dispatch-no-cancel-timeout](#open-findings)); a Workflow draft has no unsaved marker and is lost on reload with no prompt ([UX-workflow-draft-unguarded](#open-findings)); a step's thread count is invisible while collapsed ([UX-step-concurrency-hidden](#open-findings)). At 1100px with the Variables panel open the center pane is 500px, which the Form fix now survives.

## What's working

- **Beginner:** Source Sync and Integrations copy; Extract Response Resource's live "Will create…" summary; the drift report's plain "expected integer · got string".
- **Power:** the Command Palette and tree keyboard model carried from earlier runs; run history reopening in the same view as a live run; the Form key/value rows with a Sent-as type per row; folder drag with an Undo toast.
- **Look:** Duelist is clean everywhere; Wanderer holds apart from the near-misses above.

## Open findings

New this run, P0 to P3. Repro steps start logged in as `dana.owner@example.com`. Screenshots (w01–w48) stayed in the scratchpad and are named where a finding uses one. Fix-now is "No" unless stated. The earlier findings stay in the [2026-10-05](../2026-10-05-ux-audit/findings.md) and [2026-10-06](../2026-10-06-ux-audit/README.md#new-open-findings) reports.

### UX-example-form-json-default · P2 · M · Both · Rule 14 / UI-12
- **Evidence:** `ExampleFormModal.tsx:164-165` `JsonField` opens `useState<JsonViewMode>('json')` for Request Body (`:328`) and Response Body (`:352`); the Headers and Query Params beside them are key/value rows. Found by critique Assessment A, confirmed in source.
- **Repro:** an endpoint → Examples → New example → Request Body is a 4-row JSON textarea.
- **Why it matters:** the last authoring surface that makes you type JSON by default; Rule 14 calls that a bug.
- **Direction:** the Request Body becomes typed Form rows (the `FormBodyEditor` row component fed from the modal's own state, not the request tab's store) with Raw as the opt-in tab, opened through `defaultBodyMode()`; the Response Body gets the same rows-or-Raw switch.
- **Fix-now?** No: M, the rows component is tied to the tab store today. Recommended next.

### UX-workflow-draft-unguarded · P2 · M · Power, QA · Feedback, error prevention
- **Evidence:** live: editing a Workflow's name showed no dot on its tab, and a reload with the draft dirty raised no `beforeunload` (an endpoint tab with an unsaved edit does); the workflow tab was gone afterwards. Closing the tab with × keeps the draft in memory (Edit showed the edited name again), so critique A's "silently discarded on close" is only half right. `useUnsavedTabCloseGuard.tsx` gates on `tab?.type === 'endpoint'`; `WorkspacePage.tsx:348-352` reads `saveStatus`, which scenario drafts never set.
- **Repro:** edit a Workflow, add a step with a body, reload.
- **Direction:** report the draft-vs-saved difference through `saveStatus` for scenario tabs, so the tab dot, the Save/Discard prompt and `beforeunload` cover them.

### UX-dispatch-no-cancel-timeout · P2 · M · Power, QA · User control
- **Evidence:** `lib/requestDispatcher.ts:136` `fetch(request.url, init)` has no `AbortSignal`; Send stays disabled and Run says "Running…" until the browser gives up. Only the health ping uses an `AbortController`.
- **Why it matters:** race and lock-contention runs are what hang; the only way out is a reload, which drops unsaved drafts.
- **Direction:** an `AbortController` through `dispatch()` and the scenario runner; Send and Run turn into Stop while in flight; a timeout returns a `status: 0` "timed out after Ns" result.

### UX-step-concurrency-hidden · P2 · M · QA, Beginner · Discoverability
- **Evidence:** `ScenarioStepCard.tsx:204-214` the collapsed header shows method, label and URL only; the override is behind a 10px "Concurrency override (opt.)" link (`:335-343`); the suite's thread count applies per step, so a login step also fires N times.
- **Direction:** an `N×` chip in the collapsed header, the override fields inline, and a hint "setup steps: set 1".

### UX-drift-detail-two-clicks · P3 · S · Beginner · Discoverability
- **Evidence:** `EndpointSummaryCard.tsx:236-239` renders "Drift detected: 2 fields" as text; the report is the response panel's **Validation** tab (`ResponseViewer.tsx:238`, default tab `body`). Seen live (w21).
- **Direction:** make the line a button that opens the Validation tab (S). Renaming the tab "Drift" is a vocabulary call tied to the ⚑ Scenario Suite decision, so leave it.
- **Fix-now?** Eligible for the button; not done for lack of time.

### UX-session-expired-silent · P3 · S · Both · Feedback
- **Evidence:** live: deleting the account's tokens and pressing Refresh redirected to `/login` (the redirect works; critique A's "no global 401 handling" is wrong), with no message and 16 console 401s. `useAuthMutations.ts:106-110` clears auth on `useMe`'s 401 only.
- **Direction:** on that clear, `toast.info("Your session expired — sign in again")`.
- **Fix-now?** Eligible; not done for lack of time.

### UX-toast-success-contrast · P3 · S · Both · Accessibility
- **Evidence:** `contrast-scan.js` (light): "Workspace data refreshed" `#008a2e` on `#ecfdf3`, 13px/500, 4.26:1: sonner's `richColors` palette in `App.tsx`, visible now that toasts follow the app theme.
- **Direction:** `toastOptions.classNames` with a darker green for light. Not done: it overrides a library palette and the dark variants need checking.

### UX-admin-create-user-below-list · P3 · S · Admin · Efficiency
- **Evidence:** `AdminUsersPage.tsx` renders the create form after the table; with 1,313 users you scroll past all of them.
- **Direction:** A: an "Add user" button in the card header opening a dialog (recommended); B: the form above the table. Two plausible directions, so not done.

### UX-login-token-help · P3 · S · Beginner · Clarity
- **Evidence:** Login → Token shows "Access Token — Paste your Bearer token here…" and nothing about where a token comes from (w29). The handbook says Profile → Access Token.
- **Direction:** one help line: "Find yours under Profile → Access Token." Eligible; not done for lack of time.

### UX-a11y-tab-roles-on-toggles · P2 · M · Both (screen reader, keyboard) · WCAG 4.1.2, 2.1.1
- **Evidence:** impeccable audit: 33 `role="tab"` elements, one `tabpanel`, no roving tabindex or arrow handling on the Form/Raw/Urlencoded, Table/Bulk Edit, Pretty/Raw, Run/Edit and other toggles (`BodyEditor.tsx:140-160`, `ParamsEditor.tsx:183`, `ResponseViewer.tsx:256`, `ScenarioStepCard.tsx`, 14 files). `frontend/CLAUDE.md` and many tests treat them as tabs.
- **Direction:** `aria-pressed` buttons in a `role="group"` for the toggles, or one shared tab primitive with arrow keys.

### UX-a11y-weak-input-focus · P3 · S · Both (keyboard) · WCAG 1.4.11, 2.4.7
- **Evidence:** audit: about 26 inputs use `focus:outline-none … focus-visible:ring-0` plus a `border-ring/60` colour change (`AuthPanel.tsx:90-196`, `StepAuthFields.tsx:117-216`, `AuthTab.tsx`, `OAuth2AuthFields.tsx:92`, `ParamsEditor.tsx:258`); likely under 3:1.
- **Direction:** drop the overrides so the shared ring applies; check both themes. Not measured in a browser, so not done.

### ⚑ UX-step-remembered-raw-mode · S · decision
- **Evidence:** the Workflow editor remembers the last Form/Raw pick for the session (Finding F-04, `ScenarioSuiteEditView.tsx:228-237`), so one Raw click makes every later step open in Raw; Rule 14 says Raw is only something the user switches to. This run only stopped *prefills* from setting it (`a93f88a`).
- **Decision needed:** keep (A) or always open new steps in Form (B).

### ⚑ UX-admin-lists-unpaginated · P3 · L · Admin · decision
- **Evidence:** `AdminUserController::index` and the projects index return every row and the pages filter client-side; 1,313 users and 1,075 projects render as one page each (the scan visited 5,278 and 8,613 text nodes).
- **Decision needed:** paginate server-side (an API change, so L), or leave it for the small installs the console is meant for.

### Carried unchanged
`UX-form-nested-values`, `UX-form-existing-raw-bodies` ⚑ and `UX-response-default-json-tree` ⚑ from 2026-10-06. Re-verified: a spec pushed through Source Sync (`POST /invoices`) opened in Form with typed rows (`customer` Text, `amount` Number, `paid` True/false).

### Known-debt notes (not findings)
- Wanderer near-misses still open: placeholder `Search response…` 3.84:1, primary button text while hovered 4.26:1, JSON strings on the textured response background 4.47:1, active-tab tint 4.36:1.
- Audit extras: 283 `text-[10px]` uses (sanctioned by DESIGN.md; help text and the 10px `<pre>` curl are the risky ones), `localStorage` reads at module load without try/catch (`lib/store.ts:106-117`), popover and select animations not gated by `prefers-reduced-motion`, 69 `<Label>` without `htmlFor`.
- Critique A minor observations: error text `text-red-600` on light in `ScenarioSuiteEditView.tsx:636,641`, `ResourceFormModal`, `ResourceFieldManager`, `ProjectCreateModal` (A11Y-01 says `-700`); `ResponseViewer.tsx:86` shows the copied check even when the clipboard write is denied; a one-time integration token lives in local state and is likely lost on switching settings tabs (inferred, not run); removing a step is a 12px icon beside "Send step" with no confirm or undo.

## Resolved since last run

- `UX-step-rawform-reread` (P3, S, from 2026-10-06): fixed in `e4917f3`.
- `UX-drift-chip-contrast`, `UX-inputs-unlabeled`, `UX-refresh-false-success`, `UX-toast-theme-mismatch`, `UX-run-failed-rule-hidden`, `UX-form-key-squeezed-narrow`, `UX-admin-users-narrow` and `UX-step-default-raw-poisoned` were found and fixed in the same run, so none is queued.
- All other 2026-10-05 and 2026-10-06 queue rows were re-verified open (checked in code: the Base URL help text, the dots, the active-tab tint, the inline delete confirms, the two CTAs, the Headers default sub-tab, the texture, the shortcut trigger).

## Docs sync

README and the scenario-suite handbook gained the failed-assertion bullet in `817a863`. Nothing else described the changed surfaces. `docs/sync-state.md` is not advanced (its bookmark still predates commits this session did not review). No visual-guide screenshot shows the changed surfaces, so `docs/stale-screenshots.md` is unchanged.

## Recommended next sessions

1. `UX-example-form-json-default` (P2, M): finish Rule 14 for the Add/Edit Example modal.
2. Then `UX-workflow-draft-unguarded` and `UX-dispatch-no-cancel-timeout` (both M), the QA persona's two real gaps.
3. A quick `/ux-audit fix` for the eligible S rows left: `UX-drift-detail-two-clicks` (the button), `UX-session-expired-silent`, `UX-login-token-help`.
4. When you are ready: the eight ⚑ decisions above and in the earlier reports.
