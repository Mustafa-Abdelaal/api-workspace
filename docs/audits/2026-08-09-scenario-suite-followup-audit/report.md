# Scenario Suite & Project-Config Integration — Follow-Up UX Audit

**Date:** 2026-08-09
**Scope:** Scenario Suite authoring vs. the newly-redesigned Variables/Environments panel and per-endpoint default headers (`frontend/src/features/scenarios/`, `frontend/src/features/variables/`) — specifically the "half-works" integration seam the user called out between these two areas.
**Method:** Live Playwright session against a freshly registered account and a brand-new "Coupon Service" project, run immediately after implementing every explicitly-requested fix in this work session (base-URL double-prefix fix, 2-tab Variables redesign, variable chip/autocomplete, project-default-header merge in Scenario Suite dispatch, Form-first Body/Assertions editors). The goal was specifically to stress the seam between the newly-redesigned pieces, not to re-run the full prior audit. `docs/audits/2026-08-06-scenario-suite-concurrency-audit/report.md` (the prior audit) was skimmed for continuity but not re-verified line-by-line this pass — see "Since the Prior Audit" below.
**Also published as an interactive artifact:** https://claude.ai/code/artifact/4e0e0fa1-c20d-4edd-b47b-bf7cd5ac8dbd — this file is the durable, repo-committed copy per `CLAUDE.md` §10.

**Findings this pass: 2 confirmed defects (both directly reproduce the user's "combining this with project configs only half works" complaint) + 2 lower-severity UX observations.**

---

## Executive Summary

Everything explicitly requested this session works exactly as designed, verified live:

- The Variables panel is now 2 tabs (Global, Project); a new project auto-gets `development`/`production` environments; the new "Add Variable" bulk action correctly seeded a key into both environments in one action.
- The `{{var}}` autocomplete dropdown, hover-to-preview chip, and session-override input all work end-to-end in a Scenario Suite step's header value field — typed `{{api`, got a live-filtered suggestion list, selected it, and hovering the resulting chip showed `apiKey = secret-abc` with a working override input.
- Scenario Suite Body and Assertions both default to a fixed-option Form view with no JSON visible; the Raw/JSON toggle is present and seeds correctly from the form's current state in both directions.
- The base-URL double-prefix bug (endpoint with an absolute URL getting the project base URL prepended) is fixed.

But the audit surfaced a **second, more subtle instance of the same class of bug** the user flagged, in a spot the explicit bug report didn't cover: the Scenario Suite's endpoint-picker resolves the base URL from `project.base_url` only, at the moment an endpoint is picked — it never looks at the active environment's `{{baseUrl}}` variable, which is exactly the field the redesigned Variables panel (this session's other headline feature) teaches the user to fill in instead. Set your base URL the new, recommended way and the very next thing you do — pick an endpoint in a Scenario Suite — silently produces a request that can never succeed. This is the same "project configs only half work with Scenario Suite" complaint, one layer deeper than the bug already fixed this session.

A second, smaller gap: the project's default headers (Content-Type/Accept, seeded automatically on project creation) are applied to every Scenario Suite dispatch — dry run and real run — per the fix shipped this session, but they're never *shown* anywhere in the step editor. A user who adds a step, sends it, and gets a response has no way to tell those two headers were sent at all, short of reading the network tab.

---

## Since the Prior Audit (2026-08-06)

Spot-checked without a full re-run, since this pass focused elsewhere:

- **F-02 (no Auth tab on steps)** — appears resolved. This session's live walkthrough showed a full "Auth" section (No Auth / Inherit from Project / Bearer Token / Basic Auth / API Key) on every step card.
- **F-06 (no feedback when example-prefill is empty)** — confirmed resolved live: picking an endpoint with no saved Example showed "No saved example to prefill from." exactly as F-06 recommended.
- **F-01 (Dry Run extraction never persists)** — not re-tested this pass (no multi-step extraction chain was built); `stepDraft.ts`/`useRunScenarioSuite.ts` source shows the persistence call is present, consistent with F-01 having been fixed, but this is a code-read, not a live re-verification.
- **F-04 (hover-only suite row controls)** and **F-05 (no keyboard shortcuts for suites)** — not investigated this pass; status unknown.

---

## Findings

### F-01 — 🔴 Critical — Scenario Suite endpoint-picker ignores the active environment's `{{baseUrl}}` variable

The one workflow this session's other headline feature (the redesigned Variables panel) actively steers users toward — set a per-environment Base URL — silently breaks the very next feature the user is likely to touch (Scenario Suite endpoint selection).

- **Category:** Data integrity / silent failure, cross-feature consistency
- **Frameworks violated:** Nielsen — Consistency & Standards (the single-request builder resolves this correctly; Scenario Suite doesn't), Visibility of System Status (no warning at pick-time or at dispatch-time about which base URL source is in play)
- **Status:** New finding this pass
- **User impact:** A user follows the new Variables panel's own guidance, sets `{{baseUrl}}` on their `development` environment, activates it, then builds a Scenario Suite by picking an existing endpoint (the primary, recommended authoring path — see `docs/phase-6.md` Finding 1). The step's URL field silently ends up as a bare relative path (`/coupons/redeem`), and every dry run and real run against it fails with `The url field must be a valid URL.` The only workaround — setting `project.base_url` (a *different*, legacy field, edited from a different screen entirely) — is not surfaced anywhere in the Scenario Suite UI, and a user who has only ever used the new environment-based Base URL field has no reason to know it exists.
- **Evidence:** Live repro — created project "Coupon Service", set `development` environment's `baseUrl` to `https://api.coupons.test` via the redesigned Variables panel, activated `development`, created endpoint `POST /coupons/redeem` (relative path), opened a new Scenario Suite, picked the endpoint via the search combobox. The step's URL field showed `/coupons/redeem` — no base URL prepended. Clicking Send on the step produced the inline error `The url field must be a valid URL.`, reproducing on every attempt.
- **Root cause:** `ScenarioSuiteFormModal.tsx:204` — `handleEndpointSelect` computes the step's URL as:
  ```ts
  const url = /^https?:\/\//i.test(endpoint.path)
    ? endpoint.path
    : combineBaseAndPath(project?.base_url ?? '', endpoint.path)
  ```
  This only ever reads `project?.base_url` (the legacy per-project field). Contrast with the single-request builder's own resolution, `useExecuteRequest.ts:150-151`:
  ```ts
  const envBaseUrl = flatVariableMap['baseUrl'] ?? ''
  const effectiveBase = interpolate(envBaseUrl || projectBaseUrl, scopes)
  ```
  which checks the active environment's `baseUrl` variable *first*, falling back to `project.base_url` only if unset. The two code paths implement two different priority chains for the same concept.
- **Recommended fix:** Make `handleEndpointSelect` resolve the base URL the same way `useExecuteRequest.ts` does — read the active environment's `baseUrl` variable (already available in this component via `envVarRows`, used a few lines away for dry-run interpolation) ahead of `project.base_url`. Since the step's URL is a snapshot at pick-time (not a live join), consider whether to store the *unresolved* `{{baseUrl}}`-prefixed template instead of a fully-resolved URL, so a later environment switch doesn't silently point a saved suite at the wrong host — that's a slightly bigger design question worth a deliberate answer rather than a quick patch, and is flagged here rather than decided unilaterally.
- **Engineering effort:** Small for the immediate priority-chain fix; Medium if the template-vs-resolved-URL question above is addressed at the same time.

### F-02 — 🟡 Moderate — Project default headers (Content-Type/Accept) are invisible in the Scenario Suite step editor

The header-merge fix shipped this session works correctly at dispatch time but has no on-screen presence, unlike the single-request builder's equivalent (dashed "inherited from project" rows in `HeadersEditor.tsx`).

- **Category:** Visibility of System Status
- **Frameworks violated:** Nielsen — Visibility of System Status, Consistency & Standards (the single-request builder shows this exact information for the exact same data)
- **Status:** New finding this pass — a known gap in this session's own implementation (see task tracking: the plan called for a read-only inherited-header display in `ScenarioStepCard`, which was not actually built)
- **User impact:** A step's "Headers (optional)" section shows nothing when no explicit header has been added — a user has no way to know Content-Type/Accept are being sent at all short of inspecting network traffic or reading source. This directly echoes the user's original "combining this with project configs which only half works for now" complaint: the dispatch-time behavior is now correct, but the UI never says so.
- **Evidence:** Live repro — picked the `POST /coupons/redeem` endpoint (no saved Example) as a step. The "Headers (optional)" section rendered with zero rows and just an "Add Header" button. The project's default headers (Content-Type, Accept — auto-seeded on project creation, confirmed present and correctly shown in this same project's single-request builder tab) never appear here, in either the visible-rows list or any "inherited" indicator.
- **Root cause:** `ScenarioSuiteFormModal.tsx:87` fetches `projectDefaultHeaders` and uses it only inside `handleDryRun` (line 259, header merge before dispatch) and passes it to `useRunScenarioSuite` indirectly (the hook fetches its own copy for the real run) — it is never passed down as a prop to `ScenarioStepCard`/`StepHeaderRows` for display.
- **Recommended fix:** Pass `projectDefaultHeaders` down to `ScenarioStepCard` and render the same dashed, muted, "project"-labeled read-only rows `HeadersEditor.tsx`'s `visibleProjectDefaults` block already renders for the single-request builder — reusing that exact visual pattern rather than inventing a new one, per `docs/rules/postman-ui.md`.
- **Engineering effort:** Small — the display pattern already exists and just needs to be threaded through one more prop layer.

### F-03 — 🟢 Minor (normal-user lens) — Every step shows concurrency-testing controls, even for a simple one-off chain

- **Category:** Progressive disclosure
- **Frameworks violated:** Nielsen — Aesthetic & Minimalist Design (a normal user building a simple 2-step "does this even work" chain sees the same UI as someone deliberately racing 50 threads)
- **Status:** Pre-existing (from the Finding 9 per-step-override slice), not introduced this session — flagged here because it's the first thing a normal user sees when adding a step in the newly-restyled card.
- **User impact:** "Threads (opt.)" / "Delay ms (opt.)" number inputs are always visible on every step, immediately below the URL row, before Headers/Body/Assertions. For a first-time user who has never touched the concurrency features, this reads as unexplained/intimidating jargon on what may be a completely ordinary single-request chain.
- **Recommended fix:** Not a regression to fix reflexively — `docs/phase-6.md`'s own Finding 9 remediation explicitly chose "always-visible-but-compact instead of a togglable disclosure" to avoid extra UI-state complexity. Worth revisiting only if user feedback confirms this is actually confusing in practice; noted here for completeness, not urgency.

### F-04 — 🟢 Minor (power-user lens) — No per-suite/session memory of Form vs. Raw preference

- **Category:** Efficiency / Power-user workflow
- **Frameworks violated:** Nielsen — Flexibility & Efficiency of Use
- **Status:** New observation this session (inherent to the Form-first design just shipped)
- **User impact:** A power user who prefers Raw JSON for every step (e.g., pasting a body from an existing Postman collection) must click the Raw tab on every single new step — the toggle is per-step, per-field state with no suite-level or session-level default.
- **Recommended fix:** Out of scope for this pass — the Form-First Input Principle (`docs/rules/postman-ui.md`) deliberately defaults every field to Form for new users, and a persisted "always start new fields in Raw" preference is a reasonable follow-up request but should come from an actual power user, not be speculatively added.

---

## Proposed Remediation (for review — nothing below has been implemented)

| # | Finding | Proposed change | Effort |
|:--|:--------|:-----------------|:-------|
| 1 | F-01 | `ScenarioSuiteFormModal.handleEndpointSelect` resolves base URL via active-environment `baseUrl` variable first, falling back to `project.base_url` — same priority chain as `useExecuteRequest.ts`. Decide separately whether the step should store a resolved URL (current behavior) or an unresolved `{{baseUrl}}`-prefixed template (survives environment switches, matches how headers/body already use `{{var}}` templates). | Small–Medium |
| 2 | F-02 | Thread `projectDefaultHeaders` down to `ScenarioStepCard`, render read-only dashed "project" rows above `StepHeaderRows`, reusing `HeadersEditor.tsx`'s existing visual pattern. | Small |
| 3 | F-03 | No action recommended without further user feedback. | — |
| 4 | F-04 | No action recommended without further user feedback. | — |

---

## Things Done Well (this session's shipped work, confirmed live)

- Variables panel: 2 tabs exactly as requested; `development`/`production` auto-created for the brand-new project with zero manual setup; the bulk "Add Variable" action correctly created independent, editable copies in both environments from a single form.
- `{{var}}` autocomplete: typing `{{api` in a Scenario Suite step's header value field live-filtered to the seeded `apiKey` variable, grouped and labeled correctly.
- Variable chip hover preview: hovering a resolved `{{apiKey}}` chip showed `apiKey = secret-abc` plus a working session-override input — matches the URL bar's existing pattern exactly, now available in Scenario Suite headers too. (See `screenshots/01-variable-chip-hover-tooltip.png`.)
- Body and Assertions both default to Form mode with zero JSON visible on a brand-new step; the Raw toggle is present, clearly labeled, and round-trips correctly.
- The original base-URL double-prefix bug (absolute-URL endpoints getting the project base prepended) did not reproduce in this session's testing — confirmed fixed.

---

## Screenshot Manifest

| # | File | Caption |
|---|---|---|
| 01 | `01-variable-chip-hover-tooltip.png` | Scenario Suite step header value — `{{apiKey}}` chip hover showing resolved value + session-override input |
