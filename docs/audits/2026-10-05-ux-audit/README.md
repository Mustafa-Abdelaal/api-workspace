# UX Audit — 2026-10-05 (fix mode)

**Mode:** `fix`, `--fixes=5` (invoked as `/ux-audit fix 5`; the bare `5` was read as the fix cap, since it isn't a module name). **Scope:** all.
**Baseline:** [2026-09-16 autonomous product refinement](../2026-09-16-autonomous-product-refinement/README.md) and [2026-08-20 product-feel audit](../2026-08-20-product-feel-ux-audit/report.md); 57 frontend commits since 2026-09-16 (Phase 7 roles, Phase 8 OAuth2, Postman export, OpenAPI import, Source Sync F5–F14, the Contract-tab redesign) were weighted up.
**Files:** [`findings.md`](findings.md) (every open finding) · [`fixed.md`](fixed.md) (the five fixes) · [`screenshots/`](screenshots/)

## Second fix run (same day)

**Invoked as** `/ux-audit fix all you can handle in this session`: `fix` mode, scope all, no fix cap ("all you can handle" lifted the default 3).
**No re-audit.** The first run finished hours earlier and no frontend commit landed in between (`abf1557` was the last commit), so the run took the open queue as its baseline instead of walking every journey cold (skill §1). Carried rows were re-checked in code, and live where a fix touched them. impeccable critique/audit were not re-run, so the scores below are carried, with deltas only where a shipped fix moves them.

**Shipped** (details in [`fixed.md`](fixed.md#second-fix-run-same-day-ux-audit-fix-all-you-can-handle)): non-JSON bodies labelled by Content-Type (`84e7481`); the 0-step workflow hint (`b93c3ae`); the summary strip resolves inherited auth and stops offering read-only members contract actions (`e8e4f2e`); the Members role prose, avatar contrast and the Integrations placeholder (`55d50ad`); and Ctrl/Cmd+Shift+R no longer runs an empty workflow or replays a workflow after Run → Edit → Run (`eee2b6d`, found by review). Six queue rows closed, plus one new bug fixed.

**Attempted and reverted:** `UX-perf-no-route-splitting`. Lazy-loading Admin and Profile split off 27 kB of a 1,365 kB entry chunk (2%); the weight is the UI framework and the workspace itself. The finding was rewritten with the measurements and resized to M.

**Not eligible** (each needs your call first, so they stay queued): `UX-settings-base-url-copy` (follows ⚑ Base URL), `UX-tabs-unsaved-vs-4xx-dot` (ring vs italic), `UX-accent-tint-contrast` (DESIGN.md recipe), `UX-response-duplicate-extract-cta` (which CTA survives), `UX-workspace-empty-state-cards` (follows ⚑ Scenario Suite), `UX-request-default-subtab` (two plausible defaults), `UX-sidebar-lattice-texture` (identity element).

**New findings:** `UX-workflow-shortcut-pending-trigger` (P2, M, queued — an ignored Ctrl/Cmd+Shift+R fires the next workflow you open); `UX-response-extract-nonjson` (P3, S, queued — fix with the duplicate-CTA call); `UX-workflow-shortcut-empty-run` (P2, fixed: the replay fired an unasked-for concurrency race). Two dead components still carry old copy and aren't findings: `features/request/components/ResponseDisplay.tsx` and `features/endpoints/components/EndpointDetailView.tsx` are imported only by their own tests.

**Live walk:** Vite started on `:5174` for this run and stopped at the end; seeded users and projects reused as-is, nothing new seeded. The Health check endpoint's URL was changed for the HTML test and restored without saving.

| Dimension | First run | Second run | Why |
|---|---|---|---|
| Beginner clarity | 2 | 3 | HTML responses no longer look like failures; inherited auth is named; the empty workflow points to Edit; roles explained |
| Beginner discoverability | 2 | 2 | Scenario Suite placement still waits on ⚑ |
| Power-user efficiency | 3 | 3 | — |
| Keyboard & a11y | 3 | 3 | Members initials now pass AA; inline confirms still ignore Escape |
| Feedback & states | 2 | 2 | Host at Send still hidden (⚑); unsaved vs 4xx dot unchanged |
| Look & feel (Wanderer) | 3 | 3 | Accent-tint near-miss still open |
| Look & feel (Duelist) | 4 | 4 | — |
| Consistency | 2 | 2 | Read-only copy now consistent; "Workflow" vs "Scenario Suite" still open |

## How the run went

- **Live walk:** Playwright MCP at 1280×900 against the dev stack (backend `:8010`, Vite started on `:5174` for this run and stopped at the end). Contrast measured with `contrast-scan.js` on every screen walked, in Duelist and Wanderer.
- **impeccable critique:** dual-agent — Assessment A (design review over source + this run's screenshots) and Assessment B (detector CLI + in-page overlay) ran as isolated sub-agents; synthesis persisted to `.impeccable/critique/` (first run for this target, no trend yet). One critique pair covered all five primary surfaces instead of one pair per surface, to keep the session short. B's overlay was injected successfully but the page reloaded several times under Vite HMR while fixes were being made, so no overlay is left visible; its console findings are the evidence.
- **impeccable audit:** run by Assessment B over `frontend/src` (289 `.tsx` files).
- **Journeys covered:** 1 (login → workspace → first request, Scratchpad entry seen), 2 (endpoint builder, send, response viewer — JSON and HTML bodies), 3 (Contract tab empty state, both roles), 4 (environment picker, variables panel), 5 (sidebar tree, filter, Ctrl+K, Command Palette with 56 endpoints), 6 (workflow run view, empty suite), 8 (project settings: Overview, Members, Integrations; read-only QA member), 9 (shortcuts dialog, theme toggle, unknown route).
- **Journeys skipped:** suite *execution* and run history (the seeded suite has no steps), drift report with a linked Resource, Examples/History tabs, folder drag-and-drop, Postman/OpenAPI import of a real file, Source Sync push, OAuth2 sign-in, Admin pages, session expiry, the ≈1100px width check. They're the first things the next run should walk.

### Seeded data (left in the dev DB)

Created with `firstOrCreate` and stable names so the next run reuses them: users `dana.owner@example.com` (admin, owner) and `omar.qa@example.com` (`qa` member, read-only by role default), password `UxAudit!2026`; projects **Storefront API**, **Payments Gateway**, **Mobile Backend** (base URL `http://localhost:8010/api`), each with **Staging** / **Production** environments (`baseUrl`, `token`); Storefront API has nested folders (Catalog › Products › Variants, Catalog › Categories, Orders › Returns, Customers, Auth), 56 endpoints and the suite **Coupon redemption race** (0 steps).

## ⚑ Needs your decision

| ID | Sev | Size | Decision |
|---|---|---|---|
| [UX-endpoint-base-url-hidden](findings.md#ux-endpoint-base-url-hidden--the-host-a-request-will-hit-is-never-visible-at-send) | P1 | M | Show the resolved host in the Base URL chip (reverses the recorded "label only" decision) — **A, recommended** — or show it in the environment trigger instead. |
| [UX-global-browser-reserved-shortcuts](findings.md#ux-global-browser-reserved-shortcuts--advertised-shortcuts-the-browser-keeps-for-itself) | P1 | M | Web-safe alternates for Ctrl+W / Ctrl+Shift+T / Ctrl+Shift+N with a per-platform dialog — **A, recommended** — or label them "Desktop app only". |
| [UX-scenario-pillar-buried](findings.md#ux-scenario-pillar-buried--the-concurrency-pillar-is-buried-and-mislabelled) | P1 | L | One term ("Scenario Suite" vs "Workflow"), pinned Resources/Workflows sections, a Scenario Suite card on the empty state — **A** — or rename + `1 thread` copy only. |
| [UX-variables-server-active-env-ignored](findings.md#ux-variables-server-active-env-ignored--the-servers-active-environment-is-written-but-never-read) | P2 | M | Adopt the server's active environment when this browser has no pick — **A** — or drop the "teammates see it" promise. |

## Executive summary

- **Five easy wins shipped** (two P1, three P2), each its own commit: the first Ctrl+K now focuses the endpoint filter (`d99de6b`); the light-theme project delete confirmation went from 1.62:1 to 5.54:1 (`92d005f`); hidden Workflow row actions no longer squeeze the name or take invisible clicks (`dff4cac`); "Extract as Resource" no longer wraps its icon onto a second line (`21dfd6f`); the top bar's icon buttons explain themselves and its unresolved-variable badge is readable (`e85d144`). Four were reviewed by the `reviewer` subagent (one round of changes on the Ctrl+K fix); the one-class layout fix was review-exempt. See [`fixed.md`](fixed.md).
- **Four decisions need you** (above). The biggest is that the host a request will hit is never visible at Send — Postboy's core loop has no "you're about to hit production" signal.
- **The two items carried from 2026-09-16 are resolved:** QA members can be granted edit per member (ADR 025, `ad88adf`/`8e1f280`), and the backend's 28 inline role lists were replaced by `assertCanEdit` (`ad88adf`).
- **Look & feel is in good shape:** the contrast scan found zero failures on every Duelist screen walked and a handful of near-misses on Wanderer (one P1 fixed here; the accent-tint 4.35:1 near-miss needs a DESIGN.md recipe change and is queued).

## Scorecard

First `/ux-audit` run, so there is no delta; the 2026-09-16 run didn't score.

| Dimension | Score (0–4) | Note |
|---|---|---|
| Beginner clarity | 2 | Contract tab teaches well; "Inherited", "1×", HTML responses framed as JSON errors, a 0-step workflow that says "Click Run" |
| Beginner discoverability | 2 | Scratchpad entry exists; Scenario Suites are below the fold and named differently from the docs |
| Power-user efficiency | 3 | Command Palette, shortcuts, tree keyboard nav; first Ctrl+K was dead (fixed); three browser-reserved shortcuts |
| Keyboard & a11y | 3 | Roving tree, labelled icon buttons, focus return; inline confirms ignore Escape; colour-only tab dots |
| Feedback & states | 2 | Host hidden at Send, unsaved/4xx dots look the same, active environment not shared |
| Look & feel (Wanderer) | 3 | One P1 contrast failure (fixed), accent-tint near-miss across the active tab pattern |
| Look & feel (Duelist) | 4 | Zero contrast failures on every screen walked; coherent ice/void palette |
| Consistency | 2 | "Workflow" vs "Scenario Suite"; one action named three ways; inline Yes/No confirms vs AlertDialog |

**impeccable critique:** 25/40 (Acceptable) — 1 Status 2 · 2 Match 2 · 3 Control 3 · 4 Consistency 2 · 5 Error prevention 2 · 6 Recognition 3 · 7 Flexibility 3 · 8 Minimalism 3 · 9 Error recovery 2 · 10 Help 3. Detector: primary surfaces clean; 1 finding in `frontend/src` (bounce easing in the opt-in fun mode — false positive).
**impeccable audit:** 12/20 (Acceptable) — Accessibility 3 · Performance 2 · Responsive 2 · Theming 2 · Integrity 3. Its top issues that aren't already findings here — 238 hard-coded status colours with no semantic tokens, six copies of the status-colour helper (two inconsistent), un-gated `animate-pulse` status dots, width-animated hover trays — are engineering debt rather than UX findings and aren't queued; the report keeps them as a record.

**Critique trend:** first run for this target (`.impeccable/critique/`), no trend yet.

## Beginner experience (Persona A)

Reaching a first successful request is straightforward: select a project, the empty state explains Method + Path, Contracts and Examples, and "Or send a quick request" opens the Scratchpad. The Contract tab is the best teaching surface in the app: it defines Request Schema, Response Resource and drift in place, with an annotated example, and the read-only QA member gets a clear "view-only" banner.

Where it breaks down:
- The first error a beginner is likely to see — an HTML error page — arrives under a yellow "Could not parse response as JSON", which reads as the tool failing ([UX-response-nonjson-warning](findings.md#ux-response-nonjson-warning--every-non-json-body-is-shown-as-a-json-parse-failure)).
- The strip says auth is "Inherited" in the warning colour without saying from what, even when the project has no auth ([UX-endpoint-auth-inherited-unresolved](findings.md#ux-endpoint-auth-inherited-unresolved--inherited-auth-is-shown-as-protected-without-saying-what-it-inherits)).
- Scenario Suites — half of the product's purpose — are a "Workflows" list below the whole endpoint tree, and an empty one says "Click Run" next to a disabled Run ([⚑ UX-scenario-pillar-buried](findings.md#ux-scenario-pillar-buried--the-concurrency-pillar-is-buried-and-mislabelled), [UX-workflow-empty-run-copy](findings.md#ux-workflow-empty-run-copy--a-0-step-workflow-says-click-run-while-run-is-disabled)).
- The top bar's theme and variables buttons were bare icons with no tooltip (fixed).

## Power-user experience (Persona B)

The Command Palette is fast and scales to 56 endpoints without lag; tree keyboard navigation (arrows, Home/End, roving tabindex) is solid; Ctrl+Enter sends. Pain points:
- **Fixed:** the first Ctrl+K after load revealed the filter without focusing it, so the most-used shortcut did nothing on its first press.
- **⚑** The destination host isn't on screen when you press Send, and Staging/Production look identical in the picker.
- **⚑** Ctrl+W, Ctrl+Shift+T and Ctrl+Shift+N are listed but belong to the browser in the web build.
- The request sub-tab opens on Headers even for a POST; unsaved and 4xx tab dots are the same yellow.

## Look & feel

**Duelist (dark):** `contrast-scan.js` found **0 failures** on every screen walked (login, workspace, endpoint Run/Contract, variables panel, workflow, settings, sidebar filter, import dialog). The palette reads as one system; the detector's glow/cyan/texture hits are sanctioned by DESIGN.md.
**Wanderer (light):** failures were concentrated in two places — the project delete confirmation (1.62:1 prompt, 2.07:1 "Yes"; **fixed**, now 5.54:1) and the `bg-primary/10 text-primary` active-tab pattern (4.35:1, queued as [UX-accent-tint-contrast](findings.md#ux-accent-tint-contrast--accent-text-on-the-accent-tint-is-4351-in-wanderer) because the recipe lives in DESIGN.md). Near-misses: placeholder text 3.84:1, JSON strings on the textured response background 4.47:1, Members avatar initials 3.75:1, primary button text on hover 4.26:1.
**Feel:** the response header after a 2xx offers about ten controls, and "Extract as Resource" and the "Save as Resource" banner are the same action under two names ([UX-response-duplicate-extract-cta](findings.md#ux-response-duplicate-extract-cta--one-action-three-names-two-buttons)). The three-card empty state with blue/green/purple icons is the most generic surface in the app.

## What's working

**Beginner**
- The Contract tab's guided empty state (definitions in place, annotated example, read-only banner for QA).
- "Or send a quick request" on every workspace empty state — the 2026-09-16 Scratchpad fix holds.
- Integrations and Overview tabs explain what each field does in one or two sentences.

**Power user**
- Command Palette: one fuzzy search across endpoints, resources, workflows, environments and projects.
- Sidebar tree keyboard model (role="tree", roving tabindex, arrows, Home/End).
- `beforeunload` guard and the Save / Discard / Cancel close prompt protect unsaved edits.

## Resolved since last run

| Carried item (2026-09-16 `deferred.md`) | Resolved by |
|---|---|
| [P0 structural] QA can never edit endpoints anywhere | `ad88adf` (one per-member edit right checked everywhere) + `8e1f280` (owner grants/revokes edit per member) — ADR 025; verified live: the Members tab shows a "Can edit" checkbox per member |
| [Secondary] backend `[Owner, Backend]` role list duplicated 28+ times | `ad88adf` — services call `ProjectMemberService::assertCanEdit`; review rule SEC-02 updated |

## Docs sync

Slice 5 updated `README.md` (environment picker label). `docs/sync-state.md` was **not** advanced: its bookmark (`3435302`) predates several commits this session didn't review, so advancing it would claim a sync that didn't happen. Each fix commit carries its own `Docs:` line.

## Recommended next sessions

1. **Decide the four ⚑ items**, starting with the Base URL host — it's the highest-risk gap for a power user.
2. **`/ux-audit fix`** again: eligible S rows remain in the queue (non-JSON response label, 0-step workflow copy, resolved "Inherited" auth, read-only contract CTAs, Members prose, integration placeholder).
3. **`/ux-audit deep workflows`** with a seeded multi-step suite and run history: suite execution, the concurrency timeline and drift with a linked Resource were not walked this run.
