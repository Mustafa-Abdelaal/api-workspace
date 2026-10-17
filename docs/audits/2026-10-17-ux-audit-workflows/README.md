# UX Audit — 2026-10-17 (deep, scope `workflows`)

**Mode:** `deep` (read-only; no product code changed). **Scope:** Workflows (Scenario Suites) end to end: building and adding steps (synced endpoints and custom URLs), chaining and extractions, auth and Login Token Automation, assertions/threads/delay, the run view and timeline, failures, history/compare/re-run, keyboard and scale, empty/loading/error/unsaved states, the read-only `qa` member, Postman Collection Runner parity, and how the decided ENV-01 plan lands on Workflows.
**Baseline:** the [2026-10-11 full round](../2026-10-11-ux-audit/README.md) and the [2026-10-17 sync audit](../2026-10-17-ux-audit-sync/README.md); the 2026-10-15 high-priority queue (WF-01…WF-07, VAR-01, SEARCH-01).
**Files:** [`findings.md`](findings.md) · `screenshots/` (13 images; `*.png` is gitignored, so they live in the working copy only unless force-added)

## ⚑ Needs your decision

| ID | Sev · Size | What | Decision needed (recommendation) |
|---|---|---|---|
| [UX-workflow-reorder-keyboard](findings.md#ux-workflow-reorder-keyboard--steps-can-only-be-reordered-with-a-mouse--) | P0 · S | Steps can't be reordered from the keyboard (WCAG 2.1.1). | Promote to the next `/ux-audit fix`. |
| [UX-workflow-failed-step-no-response](findings.md#ux-workflow-failed-step-no-response--a-failed-step-cant-show-what-came-back-or-what-was-sent--) | P1 · M | A failed step never shows its response or the request sent. | **A:** thread chip → request line + response body. |
| [UX-workflow-secrets-in-run-history](findings.md#ux-workflow-secrets-in-run-history--extracted-tokens-and-login-responses-are-saved-in-plain-text-for-every-member--) | P1 · M | Extracted tokens and login bodies are stored in clear in history. | **A:** redact before persisting. |
| [UX-workflow-login-automation-ignored](findings.md#ux-workflow-login-automation-ignored--runs-never-use-login-token-automation--) | P1 · M | Runs ignore Login Token Automation. | **A:** one login in the pre-flight; Refresh on all-401. |
| [UX-workflow-step-host-frozen](findings.md#ux-workflow-step-host-frozen--picking-an-endpoint-bakes-the-current-environments-host-into-the-step--) | P1 · L | Steps keep the host of the environment active when picked. | **A:** store the path; resolve at run time. |
| [UX-workflow-qa-role-wall](findings.md#ux-workflow-qa-role-wall--qa-can-edit-workflows-but-is-told-it-cant-create-one--) | P1 · S | QA edits and saves, but can't create; copy says editors only. | **A:** follow ADR 025 for every member. |
| [UX-workflow-editor-narrow-collapse](findings.md#ux-workflow-editor-narrow-collapse--at-1100px-with-the-variables-panel-open-a-steps-body-is-unusable--) | P1 · S | Body inputs 26px at 1100px + Variables panel. | Promote (container-query stack). |
| [UX-variable-chip-contrast-light](findings.md#ux-variable-chip-contrast-light--resolved-variable-chips-are-322-1-in-wanderer--) | P1 · S | Resolved chips 3.22:1 in light. | Promote (green-700). |
| [UX-variable-input-combobox-a11y](findings.md#ux-variable-input-combobox-a11y--the--autocomplete-is-silent-to-screen-readers--) | P1 · S | `{{` autocomplete isn't a combobox. | Promote. |
| [UX-workflow-run-shortcut-target](findings.md#ux-workflow-run-shortcut-target--ctrlcmdshiftr-runs-the-last-sidebar-picked-workflow-not-the-one-on-screen--) | P1 · S | The Run shortcut can fire another workflow. | Promote. |
| [UX-workflow-env01-gaps](findings.md#ux-workflow-env01-gaps--what-the-env-01-plan-leaves-out-for-workflows--) | P2 · M | ENV-01 misses four Workflow details. | Add to F21/F22; host-frozen before F21. |
| [UX-workflow-postman-runner-parity](findings.md#ux-workflow-postman-runner-parity--skip-a-step-iterations-with-a-data-file-export-results--) | P2 · L | No skip-step, export, iterations. | Skip-step + export now; defer iterations. |

## Executive summary

The concurrency engine is the strongest thing in Postboy and it works: against a mock with a real check-then-act race, 5 threads fired within 1.9 ms, the Whole-batch rule caught 5×201, and the locked path passed with 1×201 + 4×409. The 2026-10-15 high-priority items all shipped (WF-01…WF-07, VAR-01, SEARCH-01).

What still needs work is everything around that moment:

- **Diagnosis.** A failed step can't show its response or the request it sent, though the body is already stored. A caught race is drawn in green; expected 409s in red.
- **Environments and auth.** Steps freeze the host of the environment active when they were picked; Login Token Automation doesn't apply to runs; extracted tokens are saved in clear in shared history. ENV-01's personal environments make all three sharper.
- **Authoring at scale.** Seven steps are a 5,600px form with Save at the bottom, no Ctrl+S, no keyboard reorder (WCAG A), no duplicate or skip, and a substring-only endpoint picker.
- **Roles.** QA, the persona Workflows are for, can edit and save but is told it can't create.

36 open findings: 1 P0, 9 P1, 16 P2, 10 P3. 12 are ⚑ (all P0/P1 plus one plan amendment and one L). 21 are S.

## How the run went

- **Method:** dual-agent impeccable critique (Assessment A design review with its own headless Chromium walk; Assessment B detector + overlay) on the editor and the run view, plus a separate impeccable `audit` sub-agent (source-only). All three stopped once on a usage limit and were resumed from their saved state; none was degraded. The critique snapshot wasn't persisted to `.impeccable/critique/`.
- **Browser:** Playwright MCP Chromium, 1280×900 (and 1100×900 for the narrow check), Duelist and Wanderer, `contrast-scan.js` on every primary screen.
- **Environment:** Docker was down; the audit started it and left it running for the next audit. Vite on 5174 and a throwaway PMS-shaped mock API on 5199 (racy/safe invoice endpoint, login, search, cart) were started and stopped.
- **Verification:** every finding is confirmed at `file:line`. Sub-agent claims were re-checked; two were adjusted (the chip contrast was measured live at 3.22:1, which the scan misses because chips are `aria-hidden`; the 1100px collapse was measured at 26px inputs).

**Journeys covered:** new blank workflow → add step from 120 synced endpoints (picker, keyboard pick) → discard guard; editing a 7-step chained workflow; dry-run Send; passing run, caught race, 401 failure, blocked run; history expand, compare, flaky banner, re-run-failed; QA member (run, edit, sidebar); 1100px + Variables panel; both themes.
**Skipped:** firing Ctrl+Shift+R live (confirmed in code); OAuth2 steps (unchanged since 2026-10-11); a production-environment run (the guard shipped in 616ef36, confirmed in code); data loss on reload mid-run.

### Seeded data

All in **PMS Sync Check** (`firstOrCreate`, left in the dev DB):
- `omar.qa@example.com` as a `qa` member.
- Environment **Local mock (audit)**: `mockHost`, `tenant`, `email`, `password`, an expired `token`; Login Token Automation on the synced login endpoint (`data.token`). The project's active environment was restored to *production* afterwards.
- **POS checkout — duplicate invoice race** (7 steps: log in → search items → open a cart → add item (`:cart` = `{{cartId}}`) → check the cart → charge the cart with 5 threads (Whole batch: exactly 1×201, exactly 4×409) → custom-URL list step, continue on failure); runs: one pass, one caught race.
- **Item lookup with the saved login token** (2 steps on `{{token}}`); one 401 run.
- Ten one-step workflows for sidebar scale.
- Audit tokens were revoked.

## Scorecard (first run of this scope)

| Dimension | Score | Why |
|---|---|---|
| Beginner clarity | 2 | "Each thread / Whole batch" teach well; delay help is wrong, jargon (thread, jsonPath, "proj"), a failed step can't explain itself. |
| Beginner discoverability | 2 | Templates and the empty state help; Add to workflow only creates new, Workflows sit below a 39-folder tree. |
| Power-user efficiency | 1.5 | No Ctrl+S, keyboard reorder, duplicate/skip step, deep link; substring picker; re-run failed off for chains. |
| Keyboard & a11y | 2 | Live region on run is good; reorder fails WCAG A; `{{` autocomplete silent; chips 3.22:1 in light. |
| Feedback & states | 2 | Pre-flight, unsaved guard and prod guard are good; no response view, no run summary, caught race reads green. |
| Look & feel (Wanderer) | 3 | Coherent; chip 3.22:1, flaky title 4.49:1. |
| Look & feel (Duelist) | 3.5 | 0 contrast failures; caught race drawn in success green. |
| Consistency | 2 | QA role copy vs behaviour, colour by HTTP class vs by rule, picker vs Search everywhere. |

**impeccable critique (Assessment A):** Editor **19/40**, Run view **21/40**. The 2026-10-11 round scored the Workflow run view 25/40 on a shallower walk. Weakest: 7 Flexibility (1/1), 8 Minimalism (editor 1), 9 Error recovery (run 1).
**impeccable audit:** **12/20**: Accessibility 2 · Performance 2 · Responsive 2 · Theming 3 · Integrity 3.
**Detector:** `detect.mjs` 0 findings in `features/scenarios`; browser overlay 152 (Run) / 371 (Edit) hits, almost all DESIGN.md-sanctioned 10px density; the real one is the repeated helper prose.

## Beginner experience

A blank workflow explains thread count well ("How many requests fire at once, per step") but says Delay waits "before each thread starts", the opposite of what it does. Adding a step from a synced endpoint prefills the body and names the step "Store a newly created resource in storage". Required DTO fields block Send with the field named, but the rows don't mark which are required. The assertion editor's two sections and worked example are the best teaching on the surface. After a run, a red step says "Expected status to be 200 — got 401" and nothing else: no body, no request, no hint that the token expired.

## Power-user experience (Postman lens)

What a Postman user misses most: per-request request/response in the run; a run summary; `{{baseUrl}}`-style environment switching; token refresh; skip/duplicate step; keyboard save and reorder; a picker that finds "add item cart"; a link to share. What they gain that Postman lacks: real per-step concurrency, Whole-batch rules, the timeline and spread, flaky detection and compare.

## Look & feel

| Theme | Screen | Checked | Real failures |
|---|---|---|---|
| Duelist | Run view (401 run) | 93 | 0 |
| Duelist | Edit (7 steps) | 459 | 0 (14 hits are the chip overlay's transparent input, 1:1, a known false positive) |
| Wanderer | Edit (7 steps) | 459 | 0 by scan; resolved chip measured by hand at **3.22:1** |
| Wanderer | Run + History | 131 | 1: flaky banner title `#bb4d00` on `#fdf0e0`, 4.49:1 |

Wanderer and Duelist read as one instrument. The visual problem is semantic, not palette: a caught race (the product's peak moment) renders as five green chips and five green bars with two 10px red lines below, while a passing race paints four expected 409s red.

## What's working

- **Beginner:** "Each thread must… / Whole batch must…" with the 5-thread example; the amber "Nothing checks how many of the N threads may succeed"; the step plan with totals and per-step rule summaries before Run; the unsaved guard naming the workflow; the GET-body warning.
- **Power:** the concurrency engine and timeline (spread, serialization warning); workflow-scoped extractions (WF-06); Query Params rows on endpoint steps (WF-01); chips in step auth (WF-07); the compare hint (WF-04); the prod-write confirmation.
- **Look:** 0 Duelist failures; method colours and "(own)" overrides read clearly; the collapsed step summary.

## Resolved since last run

| Item | Commit |
|---|---|
| WF-01 step query params/body; Run warns on unsaved edits | fbf01a1 |
| WF-07 chips in step auth | fbf01a1 |
| WF-02 tree arrow submitted the form | 19b945e |
| WF-03 unnumbered list items | 19b945e |
| WF-04 history compare selection | 8aebc5c |
| WF-05 + UX-workflow-run-intent-hidden | 8aebc5c |
| WF-06 workflow-scoped variables | 4df093e |
| VAR-01 personal per-environment overrides | 30b3170, 9c689d2 |
| SEARCH-01 search everywhere | e92fbd0 |
| UX-env-prod-send-unguarded (workflow Run + step Send) | 616ef36 |
| UX-workflow-flaky-label-latest | f162d0a |
| UX-workflow-step-meta-hover-only | 0fe5db1 |
| UX-workflow-discard-unnamed | ac82504 |

## Recommended next sessions

1. **`/ux-audit fix`** with the S ⚑ items: keyboard reorder, chip contrast, `{{` combobox, the 1100px stack, the Run shortcut target; then the delay copy, custom-URL hint and expected-status colour.
2. **Your calls** on failed-step response view (A), secret redaction (A), Login Token Automation in runs (A), QA role wall (A).
3. **Host-frozen (A)** before ENV-01's F21, with UX-workflow-env01-gaps folded into F21/F22.
4. **A run-view pass** (summary, per-step outcome, compact single-thread steps) together with the response view.
5. **An editor pass** (collapsed by default, sticky Save + Ctrl+S, picker matcher, Add to existing workflow).
