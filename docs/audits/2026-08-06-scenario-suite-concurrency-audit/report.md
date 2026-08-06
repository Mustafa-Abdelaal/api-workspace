# Scenario Suite & Race-Condition Testing — UX Audit

**Date:** 2026-08-06
**Scope:** Scenario Suite authoring, dry run, concurrency execution, run history (`frontend/src/features/scenarios/`)
**Method:** Live Playwright session against the running app. `docs/phase-6.md` was treated as a hypothesis only, never as ground truth — the live UI was the source of truth throughout, and every discrepancy between doc and UI is called out explicitly. Source code was read only *after* the full end-to-end walkthrough concluded, to root-cause findings, never to shortcut verification.
**Also published as an interactive artifact** (screenshots inline, clickable lightbox, same content): https://claude.ai/code/artifact/24c84248-5164-496f-9fc4-ea318e722b2d — this file is the durable, repo-committed copy for anyone without access to that link. Screenshots live alongside this file in `screenshots/`.

**Overall UX score: 6.5/10 · Production readiness: 5/10 · 1 Critical finding · 7 findings total · 30 screenshots · 202 tool calls**

---

## Executive Summary

The Scenario Suite feature's central claim — chain real endpoints, race a critical path, and catch concurrency bugs — genuinely works. The two most dangerous historically-documented defects (extracted variables never persisting, and concurrency settings applying suite-wide instead of per-endpoint — see phase-6.md Findings 8 & 9) are correctly fixed **for the primary Run path**: a real 50-thread execution against a fresh fixture came back 1×201 / 49×409, both assertions passed, and the shared-variable panel showed values verified fresh in the database at the run timestamp.

But **Dry Run** — the feature built specifically to let a user verify a chain safely before committing to a real run (phase-6.md Finding 7) — reintroduces the exact same silent non-persistence failure in a different code path. Four dry-run sends across a four-step chain never wrote a single environment variable; the chain *appeared* to work only because a leftover auth token from an unrelated prior session happened to still be valid. That is worse than not having a dry run at all: a feature whose entire job is verification is, itself, unverified.

Layered on top: authenticated endpoints silently drop their own Bearer-auth config when referenced from a step (no Auth tab exists in the step editor at all), and the "live validation" fixed in a prior pass (phase-6.md Finding 3) only actually covers the Assertions field — Body and Extract still fail silently until submit.

### Documentation vs. observed reality

`docs/phase-6.md` was treated as a hypothesis only, per audit protocol. Two claims did not match the live UI:

1. Selecting an endpoint with a saved Example was expected to prefill the step body — it does, but only when an Example exists, and the UI gives no indication when it doesn't, reading as broken.
2. "Inline validation" was assumed to cover all step fields — it covers only Assertions, not Body or Extract Variables.

---

## Environment & Method

Backend brought up via `docker compose up -d` (app on :8010), frontend via `npm run dev` (:5173). A pre-existing "Storefront API" project already contained the four endpoints the canonical workflow needs — `POST /auth/register`, `POST /auth/login`, `POST /concurrency-fixtures`, `POST /concurrency-fixtures/{fixtureId}/claim` — left over from an earlier verification pass. Per the audit brief's preference for reusing existing project endpoints, this project was used as-is; a new suite ("Auth Chain Race") was authored from scratch as a first-time user would, and an older suite with prior run history ("Coupon Race — Concurrency") was used to test the history-compare flow.

Mistakes were made intentionally throughout: a missing required field, a 401 from an unconfigured auth step, malformed JSON, and a suspected-then-confirmed stale-variable chain.

---

## Findings

Findings are numbered F-01–F-07 in this report; the corresponding TODOs in `docs/phase-6.md` are tracked as **Finding 10–16** (continuing the Scenario Suite Step Authoring audit's own numbering, since every finding here lives in the same `ScenarioSuiteFormModal`/`ScenarioStepCard` surface that audit covers).

### F-01 — Critical — Dry Run's Extract Variables silently never persist

Chained authoring works against stale leftover data with no error surfaced.

- **Category:** Data integrity / silent failure
- **Frameworks violated:** Nielsen — Visibility of System Status, Error Prevention; Don't Make Me Think (invisible false success)
- **Status:** ⚠ Still present — a regression of phase-6.md Finding 8's bug class, in a code path that fix never touched
- **User impact:** A user can dry-run every step in a chain, see green 2xx responses and "extracted" chips at every stage, and still be racing against week-old data with zero indication anything is wrong — until a downstream step returns an unexplained 409/404.
- **Evidence:** Extracted `authToken` and `fixtureId` via four separate dry-run sends across the chain. Queried `environment_variables` directly via `artisan tinker`: both values were last written 2026-08-05 — a full day before this session — untouched by any dry run. Step 4's dry run returned 409 with a fixture from the stale ID; the chain had "worked" only because a leftover token from an unrelated session happened to still be valid.
- **Root cause:** `handleDryRun` in `ScenarioSuiteFormModal.tsx` never calls the persistence mutations. The real Run path (`useRunScenarioSuite.ts`, lines ~201–222) correctly calls `upsertEnvVariable`/`upsertProjectVariable`/`upsertGlobalVariable` after extraction — Dry Run's extraction preview never reaches that call at all.
- **Recommended fix:** Wire `handleDryRun` to call the same upsert mutations `useRunScenarioSuite.ts` already uses, immediately after a successful extraction — the exact pattern already proven one file over.
- **Expected improvement:** Dry Run becomes trustworthy for its one job: verifying a chain before spending a real run against it.
- **Engineering effort:** Small
- **Screenshot:** `screenshots/18-step4-dry-run-409-stale-fixtureid-suspected.png` — Step 4 dry-run: 409, fixture timestamped a day earlier than the one just created in step 3.

### F-02 — High — No Auth tab or inheritance in the Scenario Step editor

An endpoint's own Bearer auth config is silently dropped when referenced by a step.

- **Category:** Consistency / Reuse over recreation
- **Frameworks violated:** Nielsen — Consistency & Standards, Error Prevention
- **Status:** ⚠ Still present
- **User impact:** Any authenticated endpoint added as a step fails with 401 the first time, with no visible reason — the single-request builder shows "Bearer Token" plainly on the same endpoint, but that config is invisible and unused inside a step. The only workaround is manually retyping `Authorization: Bearer {{authToken}}` as a raw header.
- **Evidence:** Selected "Create Coupon Fixture" (a Bearer-auth endpoint) as step 3. Checked every tab in the step editor — Headers, Body, Assertions, Extract — no Auth section exists anywhere. Dry run returned 401 until a header was added by hand.
- **Root cause:** The step editor was built around Headers/Body/Assertions/Extract only; it never adopted the single-request builder's Auth tab component.
- **Recommended fix:** Reuse the existing single-request Auth tab component in the step editor, defaulting to "inherit from endpoint" when the step is in endpoint-backed mode.
- **Engineering effort:** Large — highest-impact remaining gap
- **Screenshot:** `screenshots/16-step3-401-unauthenticated-no-auth-tab-in-step-editor.png`

### F-03 — Medium — "Live validation" only actually covers Assertions

Body and Extract Variables still validate on submit only, with one all-or-nothing banner.

- **Category:** Documentation accuracy / Error Prevention
- **Frameworks violated:** Nielsen — Error Prevention, Help & Documentation
- **Status:** ✗ Documentation overstated (phase-6.md Finding 3 claimed general "inline validation")
- **User impact:** Typing `{invalid json` into a step's Body field and clicking away produces no error at all. The only feedback is a single generic banner on submit — after the fact, and without pointing at the field.
- **Evidence:** Blurred a malformed-JSON Body field: no inline error. Clicked Create: exactly one banner — `Step 4 ("Redeem Coupon"): body must be valid JSON.`
- **Root cause:** `StepFieldTouched` tracking only wraps the Assertions field; Body and Extract were never extended to the same pattern. (Note: Extract itself was later converted to a row editor per phase-6.md's "Scenario Step Extract Variables Row Editor" slice, which structurally eliminates its invalid-JSON failure mode — Body remains the only field with this gap now.)
- **Recommended fix:** Extend the existing `onTouchField`/`StepFieldTouched` pattern to Body.
- **Engineering effort:** Small
- **Screenshot:** `screenshots/20-create-submit-with-malformed-json-error.png`

### F-04 — Medium — Suite row Edit/Delete controls are hover-only via `display:none`

Inconsistent with the Endpoint row's `opacity` pattern.

- **Category:** Discoverability / Accessibility
- **Frameworks violated:** Nielsen — Recognition over Recall, Consistency & Standards
- **Status:** ⚠ Still present
- **User impact:** First hover + snapshot attempt showed nothing, reading as "suites cannot be edited at all" — a false dead-end. Even once found, the controls are removed from the accessibility tree entirely (`hidden group-hover:flex`), unreachable by keyboard or screen reader — unlike the identical interaction on Endpoint rows.
- **Evidence:** `ScenarioSuiteRow` uses `hidden group-hover:flex`; `EndpointRow.tsx` uses `opacity-0 group-hover:opacity-100` for the same reveal-on-hover pattern — one keeps the control in the a11y tree, the other removes it.
- **Recommended fix:** Swap the class to match `EndpointRow.tsx` exactly — a one-line change.
- **Engineering effort:** Trivial
- **Screenshot:** `screenshots/26-suite-row-hover-no-edit-affordance.png`

### F-05 — Medium — Zero keyboard-shortcut coverage for Scenario Suites

- **Category:** Efficiency / Power-user workflow
- **Frameworks violated:** Nielsen — Flexibility & Efficiency of Use
- **Status:** ⚠ Still present
- **User impact:** 14 shortcuts exist for endpoints, tabs, and the environment picker; none for opening the suite panel, running the active suite, or navigating steps.
- **Recommended fix:** Add 2–3 shortcuts (open Scenario Suite panel, run active suite) to the existing shortcuts registry.
- **Engineering effort:** Small
- **Screenshot:** `screenshots/30-keyboard-shortcuts-panel.png`

### F-06 — Low / Polish — No feedback on why endpoint-prefill was empty

- **Category:** Feedback
- **Frameworks violated:** Nielsen — Visibility of System Status
- **Status:** ⚠ Still present
- **User impact:** Selecting the Register endpoint left the Body empty with no message — reads as a broken prefill feature. It was correctly empty: the endpoint simply has no saved Example.
- **Recommended fix:** One line of hint text under Headers/Body: "No saved example to prefill from."
- **Engineering effort:** Trivial
- **Screenshots:** `screenshots/06-endpoint-selected-body-not-prefilled.png`, `screenshots/07-register-endpoint-examples-tab.png`

### F-07 — Low — Single-worker dev-server serialization is invisible in-product

- **Category:** Observability
- **Frameworks violated:** Nielsen — Visibility of System Status
- **Status:** ⚠ Still present, pre-known (already documented in `CLAUDE.md` §9)
- **User impact:** Response durations climbed near-linearly across the 50-thread run (752ms → 2112ms) — the known `php artisan serve` single-worker artifact. Client-side fire-spread telemetry (18.7ms) was accurate; the appearance of concurrency was not verified server-side in this particular run.
- **Recommended fix:** Out of scope as a product defect — infra/local-dev quirk only. Worth a subtle "requests may be serialized in local dev" note near the thread-count control, purely for user trust calibration.
- **Engineering effort:** N/A — infra, disclosed
- **Screenshot:** `screenshots/25-race-run-results-1x201-49x409-passed.png`

---

## Narrative Walkthrough Log

**1. Suite creation.** The "New Scenario Suite" dialog opened cleanly; Maximize/Restore worked as expected. Step 1 defaults to an endpoint-picker combobox rather than a raw URL field — confirming endpoint-backed authoring is genuinely the primary path. Selecting "Register" auto-filled the label and URL correctly.
`screenshots/01-initial-workspace-state.png` · `02-new-scenario-suite-dialog-empty.png` · `03-new-scenario-suite-dialog-maximized.png` · `04-new-suite-step1-endpoint-picker-default.png` · `05-endpoint-picker-dropdown-open.png`

**2. Hesitation — empty Body after endpoint selection.** Expected the Register endpoint's saved Example to prefill the body JSON, per `phase-6.md`. It stayed empty. Checked the endpoint's own Examples tab directly: "No examples yet." Not a bug — but the UI gives zero indication *why* nothing filled in, reading as broken until independently verified. (F-06.)
`screenshots/06-endpoint-selected-body-not-prefilled.png` · `07-register-endpoint-examples-tab.png`

**3. Dry Run — genuinely valuable, when it works.** Typed a body by hand, ran Dry Run on step 1: 201 in 402ms, response previewed inline, and "Insert from last run" jsonPath chips appeared (`user.id`, `token`). Clicking `token` auto-added an Extract Variables row. A well-executed feature — until F-01 surfaced later in the chain.
`screenshots/08-step1-dry-run-result.png` · `09-step1-register-dry-run-success-with-suggestion-chips.png` · `10-extract-rule-added-from-chip.png`

**4. Intentional mistake — missing `device_name`.** Login step returned 422: `"The device name field is required."` — an undocumented Sanctum requirement, with no request schema on the endpoint to hint at it. The raw-JSON dump had no field-level guidance, but Dry Run at least caught this before wasting a 50-thread run on a broken chain.
`screenshots/11-step2-login-dry-run-with-console-error.png` · `12-login-dry-run-422-device-name-required.png`

**5. A 401 uncovers the missing Auth tab.** "Create Coupon Fixture" (a Bearer-auth endpoint) as step 3 dry-ran to 401. No Auth section exists in any step-editor tab. Manually added `Authorization: Bearer {{authToken}}` as a raw header to proceed. (F-02.)
`screenshots/13-step2-login-success-authtoken-extracted.png` · `14-steps-collapsed-showing-summary.png` · `15-step3-create-fixture-dry-run-result.png` · `16-step3-401-unauthenticated-no-auth-tab-in-step-editor.png` · `17-step3-dry-run-with-manual-auth-header-result.png`

**6. The critical catch — stale-variable trap.** Step 4's dry run (referencing `{{fixtureId}}`) returned 409 with a fixture from 2026-08-05 — a day earlier, not the one just created in step 3. A direct `artisan tinker` query confirmed `authToken`/`fixtureId` were untouched by any of the four dry runs. The apparent chain across steps 1→3 was coincidental: authenticated by a leftover token from an unrelated prior session. This is F-01.
`screenshots/18-step4-dry-run-409-stale-fixtureid-suspected.png`

**7. Intentional mistake — malformed JSON.** Typed `{invalid json` into step 4's Body, blurred the field: no inline error anywhere. Submitting produced exactly one banner: `Step 4 ("Redeem Coupon"): body must be valid JSON.` — the all-or-nothing behavior described in F-03.
`screenshots/19-malformed-json-body-live-validation-test.png` · `20-create-submit-with-malformed-json-error.png`

**8. The real run — and it actually works correctly.** Fixed the body, filled the batch assertions (1×201, 49×409 eq), set step 4's thread override to 50, saved, clicked Run. Result: 1×201 / 49×409, both assertions passed, and the shared-variable panel showed fresh values — confirmed via a second DB query matching the run timestamp exactly. The real Run path's earlier variable-persistence fix holds. Durations climbed near-linearly (752ms → 2112ms) — the documented single-worker dev-server quirk, not a genuine concurrency failure (F-07).
`screenshots/21-suite-created-successfully.png` · `22-suite-opened-view.png` · `23-run-dialog-before-execution.png` · `24-run-results-after-execution.png` · `25-race-run-results-1x201-49x409-passed.png`

**9. Modify the suite — no static Edit affordance found at first.** Looked for how to edit "Auth Chain Race." The Run dialog has only Clear/Run/Maximize/Close; a hover attempt on the sidebar row showed nothing in the first snapshot — nearly reported as "cannot be edited at all." Post-walkthrough source inspection found `ScenarioSuiteRow` does render Edit/Delete buttons, gated by `hidden group-hover:flex` — a second, careful hover confirmed they appear; the first attempt was a stale-snapshot false negative. The real, corrected finding: the controls exist but are removed from the accessibility tree rather than just visually hidden (F-04).
`screenshots/26-suite-row-hover-no-edit-affordance.png`

**10. Compare history.** Opened "Coupon Race — Concurrency," a pre-existing suite with prior run history. Two failed runs listed with timestamp, step count, pass-fraction, and a badge at a glance. Clicking a row expands it in place to the full thread-chip/timeline/assertion view — one run shows a genuine caught race (non-monotonic durations, a 500 error, a failed `409×eq49 (got 48)` assertion). The accordion works well; there's no side-by-side diff between two runs, only sequential expand — a minor gap, not raised as its own numbered finding given low severity.
`screenshots/27-existing-suite-history-view.png` · `28-history-entry-expanded-failed-run.png`

**11. Resize and keyboard checks.** Resized to 900×700: layout held up cleanly, no overflow or breakage. Opened the Keyboard Shortcuts panel: 14 shortcuts listed for endpoints/tabs/environment, none for Scenario Suites (F-05).
`screenshots/29-narrow-window-resize-layout.png` · `screenshots/30-keyboard-shortcuts-panel.png`

---

## Biggest Win Per Engineering Hour

Wire `handleDryRun` in `ScenarioSuiteFormModal.tsx` to call the same `extractVariables`/`upsertEnvVariable` mutations `useRunScenarioSuite.ts` already uses (lines ~201–222) — the identical "reuse the mutation that already works one file over" pattern the original Finding 8 fix used. Small diff, closes the one Critical finding, and the precedent is already proven in this codebase.

## Quick Wins (<1 day)

1. Suite row hover CSS — swap `hidden group-hover:flex` for `opacity-0 group-hover:opacity-100` in `ScenarioSuiteRow` (F-04).
2. Extend touched-field tracking to Body, reusing the existing `onTouchField` pattern (F-03).
3. Empty-prefill hint: "No saved example to prefill from." (F-06).
4. Dry-run persistence fix (F-01) — small, self-contained diff.

## Medium Improvements

- Add 2–3 Scenario-Suite keyboard shortcuts (open panel, run active suite) to the existing shortcuts registry (F-05).
- Surface per-step thread/delay overrides in the Run dialog's summary line, not just the suite-level default.

## Major Redesign Opportunity

A real Auth section on Scenario Steps (F-02) — reuse the single-request builder's Auth tab component, defaulting to "inherit from endpoint" when a step is endpoint-backed. This is the most impactful remaining gap — it silently breaks any authenticated-endpoint chain the first time.

## Things Done Well

- Endpoint-backed step picker with a graceful freeform fallback for custom requests.
- Single-step Dry Run caught a real 422 validation error before a 50-thread run would have wasted it against a broken chain.
- "Insert from last run" jsonPath suggestion chips — clicking a value in a dry-run response auto-adds an Extract rule.
- Collapse/expand on step cards, plus resizable and maximizable dialogs.
- Per-step thread/delay override — the phase's own canonical workflow (setup once, race once) is genuinely buildable in a single suite now.
- Real-Run variable persistence, DB-verified fresh at the exact run timestamp.
- Batch assertion evaluation with accurate pass/fail reporting.
- Run history's per-entry expand-in-place, with accurate pass-fraction badges at a glance.

## Comparison Against Industry Tools

| Dimension | This tool | Industry norm |
|---|---|---|
| Verify-before-run | Dry Run exists per-step — more thoughtful than most | Postman: send and see, no dedicated pre-flight check |
| Variable discovery | Suggestion chips from last response, click to extract | Most tools require hand-typing the jsonPath |
| Auth reuse across contexts | Dropped entirely when an endpoint becomes a step | Postman/Insomnia inherit collection-level auth automatically |
| Row-level management controls | Hover-only, inconsistent visibility pattern | Consistent hover or persistent affordance across all list types |

## Prioritized Roadmap

1. Dry-run extraction persistence fix — Critical, Small effort (F-01)
2. Suite-row hover CSS fix — Medium, Trivial effort (F-04)
3. Extend live validation to Body field — Medium, Small effort (F-03)
4. Scenario Suite keyboard shortcuts — Medium, Small effort (F-05)
5. Empty-prefill hint text — Low, Trivial effort (F-06)
6. Auth-tab reuse for Scenario Steps — High severity but Large effort; schedule after the quick wins (F-02)

---

## Full Screenshot Manifest

All screenshots live in `screenshots/`, numbered in workflow order:

| # | File | Caption |
|---|---|---|
| 01 | `01-initial-workspace-state.png` | Initial workspace state |
| 02 | `02-new-scenario-suite-dialog-empty.png` | New suite dialog, empty |
| 03 | `03-new-scenario-suite-dialog-maximized.png` | Dialog maximized |
| 04 | `04-new-suite-step1-endpoint-picker-default.png` | Step 1 endpoint picker default |
| 05 | `05-endpoint-picker-dropdown-open.png` | Endpoint picker dropdown open |
| 06 | `06-endpoint-selected-body-not-prefilled.png` | Body not prefilled |
| 07 | `07-register-endpoint-examples-tab.png` | Register endpoint's Examples tab |
| 08 | `08-step1-dry-run-result.png` | Step 1 dry run result |
| 09 | `09-step1-register-dry-run-success-with-suggestion-chips.png` | Dry run success + suggestion chips |
| 10 | `10-extract-rule-added-from-chip.png` | Extract rule added from chip |
| 11 | `11-step2-login-dry-run-with-console-error.png` | Login dry run, console error |
| 12 | `12-login-dry-run-422-device-name-required.png` | 422 device_name required |
| 13 | `13-step2-login-success-authtoken-extracted.png` | authToken extracted |
| 14 | `14-steps-collapsed-showing-summary.png` | Steps collapsed, summary view |
| 15 | `15-step3-create-fixture-dry-run-result.png` | Step 3 dry run result |
| 16 | `16-step3-401-unauthenticated-no-auth-tab-in-step-editor.png` | 401, no Auth tab in step editor |
| 17 | `17-step3-dry-run-with-manual-auth-header-result.png` | Fixed via manual auth header |
| 18 | `18-step4-dry-run-409-stale-fixtureid-suspected.png` | 409, stale fixtureId suspected |
| 19 | `19-malformed-json-body-live-validation-test.png` | Malformed JSON, no live validation |
| 20 | `20-create-submit-with-malformed-json-error.png` | Submit-time-only error banner |
| 21 | `21-suite-created-successfully.png` | Suite created successfully |
| 22 | `22-suite-opened-view.png` | Suite opened view |
| 23 | `23-run-dialog-before-execution.png` | Run dialog before execution |
| 24 | `24-run-results-after-execution.png` | Run results after execution |
| 25 | `25-race-run-results-1x201-49x409-passed.png` | Race results, 1×201/49×409 passed |
| 26 | `26-suite-row-hover-no-edit-affordance.png` | Suite row hover, no edit affordance |
| 27 | `27-existing-suite-history-view.png` | Existing suite history view |
| 28 | `28-history-entry-expanded-failed-run.png` | History entry expanded, failed run |
| 29 | `29-narrow-window-resize-layout.png` | Narrow window resize layout |
| 30 | `30-keyboard-shortcuts-panel.png` | Keyboard shortcuts panel |
