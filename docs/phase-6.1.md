# Phase 6.1 — Scenario Suite / Project Config UX Follow-Up

## Status: Implemented — all four audit findings (F-01 through F-04) remediated

This phase closes a batch of explicit UX/consistency requests made against the Phase 6 Scenario Suite feature, then audits the result. Per the user's own instruction, everything explicitly requested was implemented first; of the audit findings at the bottom, F-01 and F-02 were remediated first (see their Implementation Notes sections), and F-03/F-04 — initially left as proposals pending further user feedback — were approved and remediated in a follow-up session (see their Implementation Notes section below).

---

## 🎯 Implemented This Phase

### 1. Fixed: Scenario Suite base URL double-prefix bug

`ScenarioSuiteFormModal.handleEndpointSelect` (`frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx`) combined `project.base_url` with the picked endpoint's path unconditionally — an endpoint already authored with a full absolute URL got the project's base URL prepended too, producing a broken concatenated URL. Fixed with the same absolute-URL guard `useExecuteRequest.ts`/`useRefreshAuthToken.ts` already use. Regression test added.

### 2. Variable chip hover-preview + local override, extended beyond the URL bar

`URLBar.tsx`'s existing `{{var}}` chip-with-hover-tooltip-and-session-override pattern was extracted into a shared module (`frontend/src/features/request/components/variableChips.tsx`) and added as an opt-in `chips` prop on the shared `VariableInput` component. Wired into: Scenario Suite step headers and custom-mode URL field, the single-request builder's Headers/Body-form rows, the Endpoint form's path field, and the redesigned Variables panel's Base URL and per-environment variable value fields. Autocomplete continues to trigger on `{{` (not a single `{`) — matching both the pre-existing documented convention (`docs/rules/frontend.md`) and Postman's own behavior; hovering a resolved variable shows its value plus a session-override input, exactly mirroring the URL bar.

### 3. Project default headers applied to Scenario Suite dispatch

The project's default headers (Content-Type/Accept, seeded automatically on project creation via `ProjectDefaultHeaderService::seedDefaults`) were already merged into every single-request dispatch (`useExecuteRequest.ts`) but were never applied to Scenario Suite steps at all. Both the step dry-run path (`ScenarioSuiteFormModal.handleDryRun`) and the real multi-thread run path (`useRunScenarioSuite.ts`) now merge in enabled project defaults, minus any key a step explicitly overrides — same precedence as the single-request builder. **Known gap, not yet closed:** this merge is invisible in the step editor UI — see Audit Finding F-02 below.

### 4. Environments: auto-created on project creation

`ProjectService::create` now seeds `development` and `production` `Environment` rows for every new project (mirroring the existing `ProjectDefaultHeaderService::seedDefaults` call), the same way default headers were already seeded. No more starting from an empty environment list.

### 5. Variables panel redesigned: 2 tabs (Global, Project — organized by environment)

The former 3-tab layout (Global / Project / Environments) is now 2 tabs. "Project" merges the old flat, environment-independent Project Variables list with the Environments accordion: Base URL (operates on the active environment), a new top-level **Add Variable** action that seeds a key/value into every environment at once (creating independent, subsequently-editable copies — not a single shared value), and the existing per-environment add/rename/delete/activate controls. The backend `ProjectVariable` table/API/extraction-scope option are unchanged (still valid, additive-only) — only this panel's UI no longer exposes a dedicated flat editing section for it, since project variables are now modeled as per-environment.

### 6. Scenario Suite Body and Assertions: Form-first, JSON as an explicit secondary mode

Per the new **Form-First Input Principle** (documented in `docs/rules/postman-ui.md`, discoverable via the existing Task Loading Matrix for any UI work): no authoring surface should require hand-typed JSON by default. Body now defaults to a key/value row editor (`StepBodyRows.tsx`) instead of an always-raw `JsonBodyEditor`; Assertions now default to a fixed type/operator/value row editor (`StepAssertionsEditor.tsx`) instead of a raw JSON textarea. Both keep a `Form | Raw` toggle — Raw stays available, explicit, and secondary, seeded from the form's current state in both directions.

### 7. Documentation

- `docs/rules/postman-ui.md`: new "Form-First Input Principle" section.
- `CLAUDE.md`: new §10 "Reporting & Audit Artifacts" — any audit/report published as a claude.ai Artifact must also be committed to the repo as a `.md` file (this document and `docs/audits/2026-08-09-scenario-suite-followup-audit/report.md` are the first instances of that rule). Also added two new §9 tooling-quirk entries (ambiguous "Form"/"Raw" tab labels across multiple toggles in the same tree; `VariableInput`'s `chips`-mode opacity-hidden input).

**Files touched:** `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx`, `ScenarioStepCard.tsx`, `StepHeaderRows.tsx`, `StepBodyRows.tsx` (new), `StepAssertionsEditor.tsx` (new); `frontend/src/features/request/components/VariableInput.tsx`, `variableChips.tsx` (new), `HeadersEditor.tsx`, `FormBodyEditor.tsx`; `frontend/src/features/endpoints/components/EndpointFormModal.tsx`; `frontend/src/features/variables/components/GlobalVariablesPanel.tsx`; `frontend/src/features/variables/queries/useEnvironments.ts`; `frontend/src/lib/stepDraft.ts`; `frontend/src/lib/store.ts`; `frontend/src/hooks/useRunScenarioSuite.ts`; `frontend/src/components/workspace/TopBar.tsx`; `backend/app/Services/ProjectService.php`, `EnvironmentService.php`; plus corresponding test files. Full backend suite (548 tests) and frontend suite (1815 tests) pass.

---

## 📋 Full Audit Report

**Also published as an interactive artifact:** https://claude.ai/code/artifact/4e0e0fa1-c20d-4edd-b47b-bf7cd5ac8dbd — [`docs/audits/2026-08-09-scenario-suite-followup-audit/report.md`](audits/2026-08-09-scenario-suite-followup-audit/report.md) is the durable, repo-committed copy per `CLAUDE.md` §10.

The audit specifically targeted the seam between this phase's two headline changes — the redesigned Variables panel and Scenario Suite — since that's exactly where the user's original "combining this with project configs which only half works for now" complaint lives.

### Finding F-01 — 🔴 Critical — Scenario Suite endpoint-picker ignores the active environment's `{{baseUrl}}` variable

Picking an endpoint in a Scenario Suite resolves the base URL from the legacy `project.base_url` field only (`ScenarioSuiteFormModal.tsx:204`) — it never checks the active environment's `baseUrl` variable the way the single-request builder does (`useExecuteRequest.ts:150-151`). A user who sets their base URL the new, recommended way (via the redesigned Variables panel) gets a silently broken relative-path URL the moment they pick an endpoint in a Scenario Suite. Live-reproduced this session. See the full report for repro steps and root cause detail.

### Finding F-02 — 🟡 Moderate — Project default headers are invisible in the Scenario Suite step editor

Item 3 above fixed the dispatch-time behavior but the merged-in headers (Content-Type/Accept) never appear anywhere in the step editor's Headers section — unlike the single-request builder, which shows them as dashed, read-only "inherited from project" rows. A user has no way to know those headers are being sent.

### Finding F-03 — 🟢 Minor (normal-user lens) — Concurrency controls always visible on every step

Pre-existing (from the Phase 6 per-step-override work), not a regression — flagged as a normal-user friction point worth watching, not an urgent fix.

### Finding F-04 — 🟢 Minor (power-user lens) — No memory of Form vs. Raw preference across steps

Inherent to the Form-first design shipped this phase. Noted as a possible future request, not something to speculatively build now.

### Proposed remediation

| # | Finding | Proposed change | Effort | Status |
|:--|:--------|:-----------------|:-------|:-------|
| 1 | F-01 | Resolve base URL via active-environment `baseUrl` variable first, `project.base_url` as fallback — same priority chain as `useExecuteRequest.ts`. Separately decide whether a step should snapshot a *resolved* URL (current behavior) or an *unresolved* `{{baseUrl}}`-templated one. | Small–Medium | `[x]` Implemented 2026-08-10 — see Implementation Notes below. |
| 2 | F-02 | Thread `projectDefaultHeaders` down to `ScenarioStepCard`; render the same read-only dashed "project" rows `HeadersEditor.tsx` already has. | Small | `[x]` Implemented 2026-08-10 — see Implementation Notes below. |
| 3 | F-03 | Collapse the per-step "Threads (opt.)"/"Delay ms (opt.)" inputs behind a disclosure toggle, collapsed by default, auto-expanded when an override is already set. | Small | `[x]` Implemented 2026-08-10 — see Implementation Notes below. |
| 4 | F-04 | Remember the user's last-chosen Body/Assertions Form/Raw mode (session-scoped) and seed new steps from it instead of always defaulting to Form. | Small | `[x]` Implemented 2026-08-10 — see Implementation Notes below. |

---

## 📐 Implementation Notes — Finding F-01: endpoint-picker base URL resolution (Implemented 2026-08-10)

**Why:** picking an Endpoint in a Scenario Suite step resolved the base URL from the legacy `project.base_url` field only — a project configured the new, recommended way (an active environment's `baseUrl` variable) got a silently broken relative-path URL the moment an endpoint was selected, the exact seam this phase's audit targeted.

**Fix:** `ScenarioSuiteFormModal.handleEndpointSelect` now builds the same `[envScope, projectScope, globalScope]` scope set the step dry-run path already builds (`buildVariableMap` over `envVarRows`/`projectVarRows`/`globalVariables`), reads `envScope['baseUrl']`, and falls back to `project?.base_url` when unset — interpolating the resolved base (in case it itself embeds a variable) before `combineBaseAndPath`. This mirrors `useExecuteRequest.ts:150-151`'s priority chain exactly. The absolute-URL guard (an Endpoint path that's already a full URL skips base-prefixing entirely) is unchanged. Per the proposed-change note above, the step still snapshots a *resolved* URL at selection time (unchanged behavior) — moving to an unresolved `{{baseUrl}}`-templated snapshot remains a separate, undecided question, not part of this fix.

**Files:** `frontend/src/features/scenarios/components/ScenarioSuiteFormModal.tsx` (`handleEndpointSelect`), `ScenarioSuiteFormModal.test.tsx` (+1 regression case: active environment's `baseUrl` variable takes precedence over a differing `project.base_url` when an endpoint is selected).

**Deferred (not part of this slice):** Finding F-02 (project default headers invisible in the step editor) and F-03/F-04 (explicitly no action pending further user feedback).

---

## 📐 Implementation Notes — Finding F-02: project default headers visibility in the step editor (Implemented 2026-08-10)

**Why:** item 3 in this phase's "Implemented This Phase" section merged the project's default headers into Scenario Suite dispatch (dry run and real run), but the step editor UI never showed them — a user had no way to know Content-Type/Accept were being sent for a step whose Headers section looked empty.

**Fix:** `ScenarioStepCard` now accepts a `projectDefaultHeaders: ProjectDefaultHeader[]` prop (threaded from `ScenarioSuiteFormModal`'s existing `useProjectDefaultHeaders(projectId)` fetch, previously only consumed by `handleDryRun`) and renders a read-only dashed "proj" row per default header above the editable `StepHeaderRows` list — same visual language as `HeadersEditor.tsx`'s "inherited from project" rows, condensed to the step card's smaller row scale. A default header is hidden the moment the step defines its own header with the same key (case-insensitive), matching the exact precedence `handleDryRun`/`useRunScenarioSuite.ts` already apply at dispatch time — the display now reflects what's actually sent. No per-step disable/toggle affordance was added (unlike the single-request builder's `disabledProjectHeaders`), since the proposed change only asked for visibility and no per-step override state exists in the data model — adding one would be scope creep beyond this finding.

**Files:** `frontend/src/features/scenarios/components/ScenarioStepCard.tsx` (+`projectDefaultHeaders` prop, filtered read-only rows), `ScenarioStepCard.test.tsx` (+3 cases: renders a default row, hides an overridden one, renders nothing when none configured), `ScenarioSuiteFormModal.tsx` (passes `projectDefaultHeaders` through).

**Deferred (not part of this slice):** a per-step disable toggle for inherited headers (not requested by this finding); F-03/F-04 (at the time, no action pending further user feedback — since approved and implemented, see below).

---

## 📐 Implementation Notes — Findings F-03 & F-04: concurrency-field disclosure and remembered Body/Assertions mode (Implemented 2026-08-10)

**Why:** both findings were initially left as proposals pending further user feedback; the user subsequently approved both for this session (choosing "Both F-03 and F-04" when asked which to scope). F-03 is a normal-user friction point (concurrency controls always visible on a plain step); F-04 is a power-user friction point (no memory of Form vs. Raw across steps). Neither touches the backend, the assertion/extract engine, or any persisted contract.

**Fix — F-03 (concurrency override disclosure):** `ScenarioStepCard` gained a local `concurrencyExpanded` boolean (`useState`, initialized `true` when the step already has a non-blank `threadCountOverride`/`delayMsOverride`, else `false`). The "Threads (opt.)"/"Delay ms (opt.)" inputs now render behind a small "Concurrency override (opt.)" toggle button with a chevron, matching the card's own bespoke collapse-toggle pattern rather than introducing a new shadcn disclosure primitive (none existed in the codebase). A step that already has an override set starts expanded, so an already-configured race step never hides its own settings.

**Fix — F-04 (remembered Body/Assertions mode):** `useUIStore` gained two plain, non-persisted fields — `defaultStepBodyMode`/`defaultStepAssertionsMode` (both `'form' | 'raw'`, default `'form'`), with setters `setDefaultStepBodyMode`/`setDefaultStepAssertionsMode`. `ScenarioSuiteFormModal.updateStep` calls the relevant setter whenever a patch includes `bodyMode`/`assertionsMode`; `addStep` reads both values and passes them into `newStepDraft(initialBodyMode, initialAssertionsMode)` (previously a no-arg function always seeding `'form'`) so a brand-new step starts in whichever mode the user last actually chose, on any step, in any suite, this session. Scoped as in-memory session state (not `localStorage`-backed) per the audit's own "per-suite/session memory" wording — deliberately smaller in scope than the `theme`/`variablesPanelWidth` persisted-preference pattern. See ADR 020 for the full state-ownership rationale.

**Files:** `frontend/src/features/scenarios/components/ScenarioStepCard.tsx` (+`concurrencyExpanded` state, disclosure toggle), `ScenarioStepCard.test.tsx` (+4 cases: starts collapsed, auto-expands with an existing thread/delay override, reveals on click), `frontend/src/lib/store.ts` (+`defaultStepBodyMode`/`defaultStepAssertionsMode` + setters, `resetUIStore()` reset), `frontend/src/lib/stepDraft.ts` (`newStepDraft` gains optional `initialBodyMode`/`initialAssertionsMode` params, default `'form'`), `stepDraft.test.ts` (+2 cases), `ScenarioSuiteFormModal.tsx` (`addStep`/`updateStep` wiring), `ScenarioSuiteFormModal.test.tsx` (+3 cases, +`resetUIStore()` added to every describe block's `beforeEach` for test isolation now that this module-scoped state can leak across tests in the same file); `docs/decisions/020-scenario-step-mode-memory-state.md` (new ADR).

**Deferred (not part of this slice):** none — both findings' proposed remediation was implemented in full as scoped.

---

## Scope Boundary

Same guardrails as Phase 6 (`docs/phase-6.md` §"Scope Boundary" / Guardrails 2 & 3) continue to apply unchanged: no backend-side request orchestration, no programmable assertion/expression DSL. Nothing in this phase's remediation proposals crosses either guardrail — all four findings (F-01 through F-04) are client-side-only fixes (data-plumbing for F-01/F-02, pure UI-state/disclosure for F-03/F-04).
