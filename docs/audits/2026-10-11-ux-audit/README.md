# UX Audit — 2026-10-11 (deep, scope `all`)

**Mode:** `deep` (read-only; no code changed), scope `all`. This is the first full round after Phase 8 closed (v1.3.0).
**Baseline:** the [2026-10-08 run 2](../2026-10-08-ux-audit-run2/README.md), the [2026-10-07 full round](../2026-10-07-ux-audit/README.md), and the UX Audit Queue in `docs/backlog.md`. About 30 commits since 2026-10-08 cleared every pending ⚑ and every queue row except one.
**Files:** [`findings.md`](findings.md) (every open finding in full, plus the claims rejected on verification) · [`screenshots/`](screenshots/) (9 cited images)

## ⚑ Needs your decision

| ID | Sev · Size | What | Decision needed |
|---|---|---|---|
| [UX-env-prod-send-unguarded](findings.md#ux-env-prod-send-unguarded--send-and-workflow-runs-fire-at-a-prod-tagged-environment-with-no-check--) | P1 · M | The PROD tag is cosmetic only. Ctrl+Enter and a 5-thread Workflow run both fired at *Production* without a word. | **A (recommended):** confirm before a Workflow run and before a non-GET Send to a production-like environment, with "Don't ask again for this tab". **B:** confirm the first Send of any method per session. **C:** no confirmation, louder environment display only. |
| [UX-a11y-send-result-not-announced](findings.md#ux-a11y-send-result-not-announced--a-send-result-is-never-announced-to-screen-readers--) | P1 · S | Nothing tells a screen-reader user what came back from Send (status, failure, cancel, blocked). Workflows already announce. | No direction call. Promote it: the next `/ux-audit fix` can ship it (copy the Workflow live region). |
| [UX-settings-contract-health-collapse](findings.md#ux-settings-contract-health-collapse--contract-health-table-hides-the-endpoint-column-when-the-variables-panel-is-open--) | P1 · S | With the Variables panel open, Contract Health's Endpoint column collapses to about 30px and the method prints over the next column. | **A (recommended):** grid with a `minmax` floor for Endpoint, truncation plus titles elsewhere. **B:** hide Examples/Last Modified when narrow. A is the existing UI-07 pattern, so the next `/ux-audit fix` can ship it. |

No L/XL finding came up this run, and nothing needs a §1a escalation.

## Executive summary

Phase 8 left the product in its best shape yet. Every ⚑ from the last four runs is resolved, and contrast is clean: 13 screens in both themes, with one placeholder near-miss. The two pillars now read as product-specific: the drift report and the concurrency timeline are the strongest moments in the app. What's left is mostly at the edges of the core loops:

- **Safety at the moment of action.** Production is marked but never guarded (⚑), and a Workflow "passes" without saying what it checked.
- **The beginner's first request.** No base URL gives "Could not resolve host: health". Firefox shows a raw browser string. The zero-projects screen says "Select a project".
- **Power-user keyboard flow.** Filter → Enter does nothing. Ctrl+Shift+V eats "paste as plain text". The host chip squeezes the URL field.
- **Accessibility depth.** Send results aren't announced (⚑), and the new response tree and nested Form rows are only structured visually.

39 open findings: 3 P1 (all ⚑), 12 P2, 24 P3. 30 are S and eligible for `/ux-audit fix`; 9 are M.

## How the run went

- **Method: dual-agent critique.** Assessment A (design review, live) and Assessment B (detector) ran as isolated sub-agents, plus a third sub-agent for the impeccable `audit`. The parent ran the detector's browser overlay, the contrast scans, its own live walk and all source verification.
- **Browser.** The Playwright MCP's Chromium build is not installed on this machine. Both the parent and Assessment A used the repo's own Playwright with **Firefox**, headless, 1280×900, scripted per walk. Chromium (Chrome, Edge, the Electron desktop app) was **not** walked this run. One finding (`UX-network-error-firefox-raw`) is Firefox-specific.
- **Verification.** Every finding was checked in source. Nine sub-agent claims were rejected on verification (see [findings.md § Rejected](findings.md#rejected-on-verification)). The biggest: a read-only member reaching the Workflow editor is by design (ADR 025).
- **Detector.** `detect.mjs` CLI: 0 findings on the five surfaces (Assessment B), and 1 false positive over all of `frontend/src` (the opt-in fun-mode bounce, already gated by reduced motion). Browser overlay injected into Run view, Workflow run, Project settings and Profile: 9–34 hits per page. All are documented, intentional patterns (10–11px labels per DESIGN.md's Low-Ceiling scale, clipping shell panels, the kept sidebar texture, tab underlines), except the flaky banner's all-caps title, which is folded into `UX-workflow-flaky-label-latest`.
- **Environment.** Docker was down at the start; the audit started it. Port 5174 is held by another local project (`rx-main`), so Vite ran on **5181**.

**Journeys covered:**
1. Empty workspace → first project → first request (new user, live)
2. Run view, sub-tabs, Send, response, Validation
3. Contract view in both themes
4. Environments and variables (unresolved-variable send, picker, Variables panel)
5. Sidebar at scale (127 endpoints) and filter
6. Workflow run, history and edit
7. OpenAPI import dry-run preview, Integrations tab
8. Project settings (all tabs), Members, read-only `qa` role, Profile
9. Shortcuts dialog, theme toggle, unknown route, session expiry

**Skipped:**
- Admin pages (walked 2026-10-07; only `a14f269`'s reorder changed since)
- Drag and drop
- A real OAuth2 sign-in (walked live in E1 on 2026-10-11)
- Postman export download
- The error boundary
- Per-environment field differences (the fixtures have only one pushed environment)

**Seeded data (left in the dev DB):**
- User `riley.chen@example.com` (password `Postboy-Audit-2026`, created with `firstOrCreate`).
- Their project *Weather Probe*, with endpoint `GET /health`, Base URL `http://localhost:8010/api`, and the default `development`/`production` environments.
- Riley's password sign-in left one "Web Browser" session token.
- Audit tokens `ux-audit-2026-10-11` minted for `dana.owner@`, `test@`, `omar.qa@` and `riley.chen@` were revoked at the end.

**Live actions on existing data:**
- Sent `/health` a few times.
- Ran *Coupon redemption race* once (5 threads).
- Typed one unsaved body value as `omar.qa`.
- Nothing was saved, deleted or rotated.

## Scorecard

Scores are 0–4. Deltas are against [2026-10-08 run 2](../2026-10-08-ux-audit-run2/README.md#scorecard).

| Dimension | 2026-10-08 | Now | Why |
|---|---|---|---|
| Beginner clarity | 3.5 | 3 (−0.5) | The drift explainer, readable response rows and the unresolved-variable block teach well. New this run: three first-request errors that don't explain themselves (no base URL, Firefox, zero-projects copy). |
| Beginner discoverability | 2 | 3 (+1) | Workflows now appear in the project empty state and the sidebar templates (b4526e1, 4cf73e8). "Drift detected" opens Validation (1c8b509). |
| Power-user efficiency | 3 | 3 | Request Stop/timeout landed (c42e18e). New: filter → Enter is dead, Ctrl+Shift+V hijacks paste, the host chip squeezes the URL field. |
| Keyboard & a11y | 3 | 3 | Focus rings and arrow-key tabs landed (52bf5e6). New: Send results aren't announced (⚑), the tree and nested Form are visual-only. |
| Feedback & states | 2.5 | 3 (+0.5) | Workflow unsaved guard, unsaved dot, Stop. Still: no PROD guard (⚑), a flaky banner that quotes a pass, Save offered to read-only members. |
| Look & feel (Wanderer) | 3 | 3.5 (+0.5) | 0 failures on 12 of 13 screens. One placeholder at 3.87:1. Light JSON text fixed (1c8b505). |
| Look & feel (Duelist) | 4 | 4 | 0 failures on all 13 screens. |
| Consistency | 2.5 | 3 (+0.5) | The response tree now reads like Form (a7733f8). Still two vocabularies ("3 keys" vs "3 fields"). |

**impeccable critique** (heuristics; Assessment A scores, adjusted for the rejected claims):

| Surface | Score | Trend |
|---|---|---|
| Workspace / Run view | 26/40 | 25 → 27 → 26 |
| Contract view | 25/36 (H9 n/a) | 19/40 → 25/36 |
| Workflow run view | 25/40 | 24 → 25 |
| Sidebar | 21/36 (H9 n/a) | first run |
| Project settings | 21/36 (H9 n/a) | first run |

Weakest heuristics everywhere: 2 (Match: Drift/Resource/DTO/"wrapped" jargon), 5 (Error prevention: PROD), 10 (Help).

**impeccable audit:** 16/20 (Good), with the same exclusions as 2026-10-07: Accessibility 3 · Performance 3 · Responsive 3 (from 3.5: the host chip) · Theming 3.5 (from 3) · Integrity 3.5 (from 4: tree/Form vocabulary, Stop shown as a failure).

## Beginner experience

A new user lands on a calm empty workspace. It says "Select a project to get started" while the sidebar says "No projects yet", and its feature cards lead with "Define DTOs" and leave out Workflows ([07](screenshots/07-first-run-empty.png); `UX-workspace-first-run-copy`). Creating a project asks only for a name, and the project's own empty state is good: New Endpoint, Import and Workflows, each with one line of why.

The first request is where it stumbles. `GET /health` with no Base URL fails with "Could not resolve host: health" ([04](screenshots/04-no-base-url-error.png); `UX-send-no-base-url-error`), though the chip beside it already says "No base URL". The chip's "Set a Base URL in Project Settings" opens Overview without focusing the field. Once the base URL is set, the first 200 lands well:
- the response reads as labelled rows;
- "Save this response shape as your contract?" invites the next step;
- an unresolved `{{city}}` blocks Send with a sentence naming the variable and the fix.

In Firefox, an unreachable host shows the browser's raw "NetworkError when attempting to fetch resource." ([05](screenshots/05-firefox-network-error.png)).

Contract language is still the main tax: "Request Schema", "Response Resource", "Drift", and "Wrapped in data / withoutWrapping()". The Contract tab's two-sentence section intros and the Validation tab's "Drift: when the live response stops matching the shape you documented" are the best teaching in the app, and they sit one view away from where the words first appear.

## Power-user experience

The keyboard set is broad and matches the Shortcuts dialog:
- Ctrl+Enter, Ctrl+L and Ctrl+E;
- Ctrl+Shift+E (environment cycle, checked live);
- Ctrl+Shift+U (cURL import), Ctrl+Shift+R (run Workflow), Alt+W.

Request Stop and a timeout now exist. Gaps found:
- **Filter → result.** Ctrl+K, type, then ArrowDown/Enter does nothing (`UX-sidebar-filter-keyboard`). Rows show the name, never the path, even in the tooltip (`UX-sidebar-row-path-hint`).
- **Ctrl+Shift+V** in the URL or body field opens the Variables panel instead of pasting as plain text (checked live; `UX-shortcut-ctrl-shift-v-paste`).
- **Narrow windows.** At 1100px with the Variables panel open, the URL field is 128px because the host chip never shrinks ([08](screenshots/08-host-chip-1100.png)).
- **Production.** Nothing stands between Ctrl+Enter, or a 5-thread run, and Production ([03](screenshots/03-send-to-production.png); ⚑).
- **Workflows.** The Run view shows a timeline but not the rules it checked, and a "race" with no Batch rule passes ([02](screenshots/02-workflow-run-flaky-label.png); `UX-workflow-run-intent-hidden`). The flaky banner then quotes the passing run.
- **Read-only members** can edit a request to send it (good), but are offered a Save that only 403s ([06](screenshots/06-readonly-save-offered.png)).

## Look & feel

**Contrast scan** (`contrast-scan.js`, after the theme transition settled). Screens: Run view after Send, Workflow run, Workflow edit, Project Settings (Overview, Auth, Members, Integrations, Contract Health), Variables panel, Contract view, Profile.

| Theme | Screens | Failures |
|---|---|---|
| Duelist (dark) | 13 | 0 |
| Wanderer (light) | 13 | 1: "Search response…" placeholder, `#837f7d` on `#fefbf9`, 3.87:1 (`UX-response-search-placeholder-contrast`) |

Not caught by the scan (estimated in source): five opacity-faded muted labels (`UX-a11y-faded-muted-text`), including the new off-state host chip.

**Coherence.** Wanderer and Duelist read as one system. Terracotta and cyan each carry exactly one primary per view, method colours are untouched, and the concurrency timeline is the clearest "this product" moment in either light. The one layout break is the Contract Health table with the Variables panel open ([01](screenshots/01-contract-health-collapsed.png); ⚑).

## What's working

- **Beginner:**
  - The OpenAPI import preview: counts, a grouped list, and a plain-language explanation of what a re-import does.
  - Unresolved variables block Send with the variable's name and the fix.
  - The project empty state, which now includes Workflows.
  - The Validation tab's drift explanation.
  - "Your session expired. Sign in again."
- **Power:**
  - The concurrency timeline with start offsets, spread and the single-worker caveat.
  - Ctrl+Shift+E environment cycling.
  - Request Stop and timeout.
  - The Workflow unsaved-edits guard.
  - Form rows with Sent-as types.
- **Look:**
  - 0 contrast failures in Duelist.
  - One near-miss in Wanderer.
  - The PROD tag reads as text plus colour.
  - The host chip is a real popover, and Escape returns focus to it.

## Resolved since last run

All of these were verified in code and the commit log.

| Finding | Commit |
|---|---|
| ⚑ UX-endpoint-base-url-hidden | f472565 |
| ⚑ UX-global-browser-reserved-shortcuts | 0253162, 4cf73e8 |
| ⚑ UX-scenario-pillar-buried | b4526e1 |
| ⚑ UX-variables-server-active-env-ignored | 613868a |
| ⚑ UX-response-default-json-tree | a7733f8 |
| ⚑ UX-admin-lists-unpaginated (option B) | a14f269 |
| ⚑ UX-auth-one-session-per-account | 506b58a |
| ⚑ UX-saved-empty-object-becomes-list | 562a5ac |
| UX-curl-run-only-replaces-tab, UX-login-token-enter, UX-toast-success-contrast | 13ec46b |
| UX-drift-detail-two-clicks | 1c8b509 |
| UX-step-dry-run-json-preview | a7733f8 |
| UX-workflow-draft-unguarded, UX-workflow-shortcut-pending-trigger | a399dfe |
| UX-dispatch-no-cancel-timeout | c42e18e |
| UX-a11y-weak-input-focus, UX-a11y-tab-roles-on-toggles | 52bf5e6 |
| UX-step-concurrency-hidden | 9656c69 |
| UX-tabs-unsaved-vs-4xx-dot | 7e746c5 |
| UX-accent-tint-contrast, UX-workspace-empty-state-cards | 4cf73e8 |
| UX-request-default-subtab, UX-response-duplicate-extract-cta, UX-response-extract-nonjson | 0c44d17 |
| UX-sidebar-lattice-texture | 70a6f93 |
| UX-form-nested-values | 98dd15a, c77f553 |
| UX-settings-base-url-copy | f472565 |
| UX-admin-create-user-below-list | a14f269 |

**Still open:** `UX-perf-no-route-splitting`. Re-measured at 1,385.26 kB (383 kB gzip).

## Recommended next sessions

1. **`/ux-audit fix`** with the two S ⚑ items first (`UX-a11y-send-result-not-announced`, `UX-settings-contract-health-collapse`), then the beginner first-request trio (`UX-send-no-base-url-error`, `UX-network-error-firefox-raw`, `UX-workspace-first-run-copy`).
2. **A second `/ux-audit fix`** for power-user keyboard flow: `UX-sidebar-filter-keyboard`, `UX-shortcut-ctrl-shift-v-paste`, `UX-composer-host-chip-crowds-url`.
3. **Your call on `UX-env-prod-send-unguarded`** (A/B/C above). Once decided it is an M slice, and it pairs naturally with `UX-workflow-run-intent-hidden`, which needs the same Run-view space.
4. **Before the next live walk:** install the Playwright MCP's Chromium build (`npx playwright install chromium` in the MCP's environment), so Chrome and the Electron renderer get walked, not only Firefox.
