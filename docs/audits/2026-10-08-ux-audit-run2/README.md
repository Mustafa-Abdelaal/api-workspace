# UX Audit — 2026-10-08, second run (fix mode)

**Mode:** `fix`, scope `all`, with a cap of 3 slices. This run follows the [2026-10-08 Form-first run](../2026-10-08-ux-audit/README.md) on the same day.
**Baseline:** the [2026-10-07 full round](../2026-10-07-ux-audit/README.md), the 2026-10-08 run, and the UX Audit Queue in `docs/backlog.md`.
**Files:** [`fixed.md`](fixed.md) lists three fixes in three commits. Open findings are in the [Open findings](#open-findings) section below, because a separate `findings.md` could not be written in this session (the same limit as on 2026-10-07).

## ⚑ Needs your decision

The user asked to leave every pending ⚑ untouched for now. They are still open:

- `UX-endpoint-base-url-hidden`
- `UX-global-browser-reserved-shortcuts`
- `UX-scenario-pillar-buried`
- `UX-variables-server-active-env-ignored`
- `UX-response-default-json-tree`
- `UX-admin-lists-unpaginated`

Nothing shipped this run pre-empts any of them. Two new ones are below.

| ID | Size | Decision |
|---|---|---|
| UX-auth-one-session-per-account | M | Every web or desktop login deletes the account's other "Web Browser" tokens, so signing in anywhere signs out every other browser and the desktop app. Option A (recommended) gives sessions per client so they coexist. Option B keeps one session per account and says so on Login. |
| UX-saved-empty-object-becomes-list | L | The backend's `array` cast stores a saved `{}` Example or Workflow step body as `[]`, so the request sent changes after a save. Option A (recommended) keeps JSON objects as objects in those columns, which changes the Resource output for this case (Rule 10). Option B leaves it as is. |

## How the run went

- **Scope.** A full impeccable critique, an audit, a live walk in both themes and contrast scans all ran on 2026-10-07, and only three Rule 14 commits have landed since. This run did not re-run the critique cold. It did three things:
  - a fresh source sweep for Rule 13/14 violations, which the user's direction makes top priority;
  - a live walk of the changed and queued surfaces;
  - the queue's eligible S rows.
- **Live walk.**
  - Setup: Playwright at 1280×900 on the dev DB, as `nadia.farouk@example.com` (*Fleet Telemetry API*).
  - Journeys covered: 1 (Login, both tabs, its error state and session expiry), 2 (body editor Form/Raw, Send), 7 (Import cURL with Run Only and the preview, History and Examples empty states), 6 (a new Workflow from a template, then closing it), 9 (theme toggle and session expiry).
  - Element screenshots of the changed surfaces were taken in both themes and kept in the scratchpad. Screenshots worked this session.
  - `contrast-scan.js` ran on the workspace and on Login in Duelist and Wanderer, plus the cURL dialog in both themes.
- **Skipped this run** (all walked on 2026-10-07 or earlier):
  - Contract and drift (journey 3)
  - Environments (journey 4)
  - The sidebar at scale (journey 5)
  - Project settings, members and Admin (journey 8)
  - The real OAuth2 popup
  - A read-only role pass
- **Review.** Every slice went through the `reviewer` subagent, and all three were approved on the first round. The Suggestions were applied:
  - store-level tests for `{}`;
  - handbook wording;
  - the JSDoc.

  The reviewers also surfaced the two new ⚑ items.
- **Verification.** `scripts/verify.sh` ran through the pre-commit gate on every commit: eslint, tsc and the related vitest tests, all green. The `WorkspacePage.test.tsx` flake seen on 2026-10-08 did not recur.
- **Seeded data.** None. Two personal access tokens were minted for `nadia.farouk@example.com` to drive the browser: `ux-audit-2026-10-08b`, and the "Web Browser" session token the token login created. Both were deleted during the session-expiry check, so none is left. The Login tab's unsaved draft from the Run Only repro was discarded, and the Scratchpad holds an unsaved `POST /api/health` with body `{}`.

## Shipped

| Slice | What a user sees | Commit |
|---|---|---|
| cURL preview is readable | Import from cURL previews the pasted body as labelled rows (`Yes`/`No`, lists as chips) under a **Body** label, with **JSON** one toggle away. Form-encoded text still shows verbatim. | `3126201` |
| `{}` bodies are kept | A `{}` body from History, a Workflow step, a cURL `-d '{}'` or an Example prefill opens in Raw, so it is still sent. Before, it opened in empty Form rows that sent no body. | `314056f` |
| Session expiry and token help | An ended session lands on Login with "Your session expired. Sign in again." The Token tab asks for an "access token" and says to copy it from Profile → Access Token. | `d58ab8b` |

## Rule 14 sweep (re-checked in source this run)

Every path that opens, imports, seeds or restores a body still goes through `defaultBodyMode()` or `openingBodyMode()`, as listed in the [2026-10-08 sweep](../2026-10-08-ux-audit/README.md#rule-14-sweep-where-a-body-can-still-open-as-json). After `314056f`, a `{}` body opens in Raw on every one of those paths.

Read-only places where a body could still show as JSON by default:

| Place | State |
|---|---|
| cURL import preview | Fixed (`3126201`). It was the last import surface with a JSON-only view. |
| Response panel (Pretty tree) | ⚑ `UX-response-default-json-tree`, pending |
| Workflow step **Send** result line | New: `UX-step-dry-run-json-preview`. It follows that ⚑. |
| History, Examples, cURL preview | Open in the Readable view (`JsonBlock`). Bodies over 300 KB open in JSON for render speed, which is the documented exception. |
| Raw tab of any body editor | Opens on its JSON view. That is correct, because the user (or a body the rows can't hold) chose Raw. |
| `ResponseDisplay.tsx` | Defaults to `raw`, but it is not rendered anywhere in the app; only its own test imports it. Dead code, not a finding. |

## Scorecard

Scores are 0–4. No impeccable re-score was done this run; the last one, on 2026-10-07, was critique 27/40 and audit 16–17/20.

| Dimension | 2026-10-07 | 2026-10-08 | Now | Why |
|---|---|---|---|---|
| Beginner clarity | 3 | 3.5 | 3.5 | The token help and the readable cURL preview landed. The response tree is still the ⚑. |
| Beginner discoverability | 2 | 2 | 2 | Workflows are still buried (⚑). Drift detail is still two clicks away. |
| Power-user efficiency | 3 | 3 | 3 | No change. Still no cancel or timeout, and no Workflow draft guard. |
| Keyboard & a11y | 3 | 3 | 3 | The token help is linked as the field's description. The `role="tab"` toggles and weak focus are unchanged. |
| Feedback & states | 2 | 2 | 2.5 | Session expiry is no longer silent, and `{}` bodies are no longer dropped. Run Only rewriting a tab is new. |
| Look & feel (Wanderer) | 3 | 3 | 3 | No new failures. The known near-misses remain. |
| Look & feel (Duelist) | 4 | 4 | 4 | 0 failures on the screens walked. |
| Consistency | 2 | 2 | 2.5 | Example bodies (2026-10-08) and the cURL preview now follow the same Form and Readable patterns as History. |

## Look and feel — contrast scan

- **Duelist:** 0 failures on the workspace (endpoint body in Form), the Import from cURL dialog with the new preview, and Login (Token tab).
- **Wanderer:** 0 failures in the cURL dialog. On Login, the help line passes. On the workspace (Scratchpad, Raw body), the only hits were two scan false positives:
  - the decorative `LOCAL hh:mm` clock over the hero art, which the scan can't see behind;
  - the transparent Raw textarea over its highlighted overlay.

  A first light scan run without waiting for the theme transition gave stale readings and was discarded.

## Beginner experience

The import and sign-in paths now explain themselves. A pasted cURL shows its body as readable labelled rows before you commit to anything. An ended session says so. The Token tab says what to paste and where to find it, and its old "Bearer token" wording sent people to the wrong token. What still trips a beginner:

- the response panel's JSON-style tree (⚑);
- Run Only quietly rewriting the endpoint you had open ([UX-curl-run-only-replaces-tab](#ux-curl-run-only-replaces-tab--run-only-overwrites-the-open-endpoint-tab-without-a-word));
- being signed out of one browser by signing in on another ([⚑ UX-auth-one-session-per-account](#ux-auth-one-session-per-account--signing-in-anywhere-signs-out-every-other-browser--)).

## Power-user experience

Unchanged since 2026-10-07. Confirmed live this run:

- Closing a new Workflow (template) draft discards it with no prompt (`UX-workflow-draft-unguarded`).
- The Request sub-tab still opens on Headers for a POST (`UX-request-default-subtab`).
- Enter in the Token field adds a newline instead of signing in ([UX-login-token-enter](#ux-login-token-enter--enter-in-the-token-field-adds-a-newline-instead-of-signing-in)).

`Ctrl/Cmd+Shift+U` opens Import cURL as documented.

## What's working

- **Beginner:**
  - The Readable view is now the default everywhere a read-only body appears: History, Examples and the cURL preview.
  - Form opens for every JSON object body.
  - The unsaved-changes dialog on closing an endpoint tab names the endpoint and offers Save and close.
- **Power:**
  - `Ctrl/Cmd+Shift+U` opens cURL import.
  - The Form rows' Sent-as types survive every import path.
  - The discard / save-and-close guard on endpoint tabs.
- **Look:** Duelist has no failures; the new preview reuses existing tokens.

## Queue re-verification

The commits since the 2026-10-07 audit (`ff2c851`, `b41cfa6`, `51c42a8`, then this run's three) touch none of the carried rows except the three fixed here. Every other queue row was re-checked in source and is still open. Rows also seen live this run: `UX-request-default-subtab` (POST Login opened on Headers) and `UX-workflow-draft-unguarded` (a template draft closed without a prompt).

## Resolved since last run

- `UX-form-empty-object-body` (P3 · S) → `314056f` (queue row removed)
- `UX-session-expired-silent` (P3 · S) → `d58ab8b` (queue row removed)
- `UX-login-token-help` (P3 · S) → `d58ab8b` (queue row removed)
- `UX-curl-import-preview-json` (P2 · S, new this run) → `3126201`

## Open findings

Findings new this run, ordered P2 to P3. Rows carried over from earlier runs keep their original reports.

### UX-auth-one-session-per-account — Signing in anywhere signs out every other browser · ⚑

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both (anyone using two browsers, or the web and desktop apps) |
| **Lens** | Feedback/state |
| **Evidence** | Every web and desktop login sends `device_name: 'Web Browser'` (`frontend/src/lib/constants.ts:10`). `AuthService::login` (`backend/app/Services/AuthService.php:55`) then deletes the user's tokens with that name, which `test_login_replaces_existing_token_for_same_device` guards. Signing in on browser B therefore ends browser A's session, and A now shows "Your session expired. Sign in again." (`d58ab8b`) on its next check. Until this run, the handbook said other browsers "stay active" after a logout; `d58ab8b` corrected it. |
| **Repro** | 1. Sign in on browser A. 2. Sign in as the same user on browser B. 3. Reload A. It is sent to Login. |
| **Why it matters** | A developer with the desktop app and a browser open, or a QA user on two machines, keeps getting signed out. Using the Profile → Access Token to sign in elsewhere signs out the browser it was copied from. |
| **Direction** | **A (recommended):** a per-client device name (for example `Web Browser · <random id>` kept in local storage), so sessions coexist and a login replaces only its own client's earlier token. This is what the handbook used to describe. **B:** keep one session per account (the Sanctum device-isolation design in `docs/rules/laravel-12.md`) and say so on the Login screen. |
| **Size** | M (A changes auth semantics: the device-name contract and the login test) or S (B) |
| **Fix-now?** | No. It changes auth/session semantics that users would notice (CLAUDE.md §1a escalation #3). |

### UX-curl-run-only-replaces-tab — Run Only overwrites the open endpoint tab without a word

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Feedback/state |
| **Evidence** | In `CurlImportDialog.tsx` `handleRunOnly`, when an endpoint or Example tab is active, `replaceDraft(activeTabId, …)` replaces that tab's method, URL, headers and body with the pasted request and sends it. It opens the Scratchpad only when no endpoint tab is active. Live: with *POST Login* open, Import cURL → Run Only turned the Login tab into `POST /v1/vehicles`, with an unsaved dot and "Request failed". The handbook (`visual-guide-endpoints-and-contract.md:206`) says only "Run Only sends it once without saving anything". |
| **Repro** | 1. Open any endpoint. 2. Choose Import → Import cURL and paste a command for a different request. 3. Click Run Only. 4. The endpoint's tab now holds the pasted request, and any unsaved edits it had are gone. |
| **Why it matters** | "Run Only" reads as "try this without touching anything", but it rewrites the request you were working on. Unsaved edits in that tab are lost with no confirmation. Discard-on-close restores the saved version, but not unsaved work. |
| **Direction** | **A (recommended):** Run Only always runs in the Scratchpad, like a quick request, and leaves endpoint tabs alone. **B:** keep loading into the active tab, but label it "Run in this tab" and confirm when the tab has unsaved changes. |
| **Size** | S |
| **Fix-now?** | No. There are two plausible directions, and A changes where a documented action lands. |

### UX-saved-empty-object-becomes-list — A saved `{}` Example or step body comes back as `[]` · ⚑

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Both |
| **Lens** | Feedback/state |
| **Evidence** | `EndpointExample::casts()` maps `request_body` and `response_body` to `array` (`backend/app/Models/EndpointExample.php:37-38`), and `ScenarioStep::$casts` maps `body` to `array` (`ScenarioStep.php:39`). PHP decodes a JSON `{}` to `[]`, and the cast stores and returns `[]`. The `314056f` reviewer found this; it was confirmed in source, not live. |
| **Repro** | 1. Edit a Workflow step, switch its Body to Raw and type `{}`. 2. Save. 3. Reopen the Workflow. The body is now `[]`, and a run sends `[]`. |
| **Why it matters** | It is rare, but the request on the wire changes after a save with no warning. An API that rejects an array body then fails in the Workflow but not from the endpoint tab. |
| **Direction** | **A (recommended):** keep JSON objects as objects in these three columns, for example with a cast that decodes with `JSON_OBJECT_AS_ARRAY` off, or by storing the body text as sent. That changes the Resource output for this one case from `[]` to `{}`, a type change on a public field that needs your sign-off (Rule 10). **B:** leave it. A `{}` body is rare, and the frontend now keeps it until it is saved. |
| **Size** | L (backend model cast plus public Resource output) |
| **Fix-now?** | No. It is a backend and API contract change (Rule 10). |

**Resolved 2026-10-10 (Option A, approved by the user 2026-10-09).** The three columns now use the `JsonPreservingObjects` cast (objects decode to objects, and a change between `{}` and `[]` counts as a change), and the Example and Workflow Form Requests restore the object shape from the raw request body, so `{}` and nested `{}` stay objects and `[]` stays a list. Rows saved before the fix still hold `[]` where `{}` was meant, and no migration can tell those apart from a real empty list; re-saving that Example or Workflow with `{}` repairs it.

### UX-step-dry-run-json-preview — A step's Send result shows the response as a line of JSON

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Beginner, QA |
| **Lens** | Clarity |
| **Evidence** | In `ScenarioStepCard.tsx:654-665`, the collapsed dry-run line shows `dryRun.bodyPreview`, the first 200 characters of the raw response text. Expanding it shows the `JsonTreeNode` tree (`:678-685`), which is the response panel's Pretty view. |
| **Repro** | 1. Open a Workflow and go to Edit. 2. Pick an endpoint for a step and press its Send. 3. The result line reads `{"id":1,"name":…` until you expand it. |
| **Why it matters** | It is the last place that shows a body as JSON text by default (Rules 13 and 14). Because it is a one-line preview, the harm is small. |
| **Direction** | Follow the ⚑ `UX-response-default-json-tree` decision. The expanded dry-run should match whatever the response panel opens in, and the collapsed line should become a summary ("JSON object · 5 fields") instead of raw text. |
| **Size** | S (after the ⚑ decision) |
| **Fix-now?** | No. It would pre-empt the pending ⚑ response-view decision, which the user asked to leave alone. |

### UX-login-token-enter — Enter in the Token field adds a newline instead of signing in

| Field | Content |
|---|---|
| **Severity** | P3 |
| **Persona** | Power |
| **Lens** | Efficiency |
| **Evidence** | In `LoginPage.tsx`, the Access Token field is a 3-line `Textarea`, so Enter inserts a newline. The value is trimmed, so a later click on Sign in still works. Live: pasting a token and pressing Enter did nothing visible, while the Email/Password tab submits on Enter. |
| **Direction** | Use a one-line `Input`, since tokens have no newlines. That matches the Email tab. |
| **Size** | S |
| **Fix-now?** | Eligible, but over this run's cap of 3 slices. |

## Recommended next sessions

1. `/ux-audit fix` on the eligible S rows: `UX-drift-detail-two-clicks` and `UX-login-token-enter`. `UX-toast-success-contrast` is also eligible if the sonner override uses an existing token.
2. When you are ready: the ⚑ decisions. `UX-response-default-json-tree` also unblocks `UX-step-dry-run-json-preview`, and `UX-auth-one-session-per-account` is the one users are most likely to hit.
