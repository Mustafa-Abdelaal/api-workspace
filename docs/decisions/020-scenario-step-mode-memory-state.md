# ADR 020 — Scenario Step Body/Assertions Mode Memory State Ownership

**Status:** Superseded (2026-10-07) — the remembered mode was removed: every new Workflow step starts in Form, and a Raw pick stays on the step it was made on (CLAUDE.md Rule 14, the user's 2026-10-07 direction; audit finding `UX-step-remembered-raw-mode`). `defaultStepBodyMode`/`defaultStepAssertionsMode` and their setters no longer exist. Kept as the record of why they were added.
**Date:** 2026-08-10

## Context

Phase 6.1 audit Finding F-04 flagged that a new Scenario Suite step's Body and Assertions editors always default to Form mode — a power user who prefers Raw JSON for every step must re-click the Raw tab on every single new step, with no memory of the last-chosen mode. The question was where that remembered preference should live.

## Decision

The remembered mode lives in `useUIStore` as two plain, non-persisted fields:

- `defaultStepBodyMode: 'form' | 'raw'`
- `defaultStepAssertionsMode: 'form' | 'raw'`

Both default `'form'` and are updated via `setDefaultStepBodyMode`/`setDefaultStepAssertionsMode`, called from `ScenarioSuiteFormModal.updateStep` whenever a patch includes `bodyMode`/`assertionsMode`. `ScenarioSuiteFormModal.addStep` reads the current values and passes them into `newStepDraft(initialBodyMode, initialAssertionsMode)` so a brand-new step seeds from the last mode the user actually chose, on any step, in any suite, this session.

## Rationale

- **Session memory, not cross-restart memory.** The audit's own wording asked for "per-suite/session memory" — deliberately scoped smaller than `localStorage`-backed prefs like `theme`/`variablesPanelWidth`. Plain in-memory Zustand state (no module-load `localStorage` read, no write-through) matches that scope exactly and avoids scope creep.
- **Matches the existing `bodyModes` precedent.** The single-request builder's per-tab `bodyModes: Record<tabId, 'form' | 'raw'>` (ADR 004) is the same "UI state, not server state" pattern, also non-persisted. This decision extends that precedent to a global (not per-tab) default, since Scenario Suite steps don't have a stable `tabId`-equivalent to key by — a step's `key` is regenerated per authoring session, not a durable identity.
- **Global, not per-suite.** The preference intentionally applies across all suites opened in the same session, not scoped to one suite's draft — the audit's repro was a power user's general workflow preference, not a suite-specific one.

## Consequences

- `newStepDraft()` keeps a `'form'` default for both parameters so existing no-arg call sites (tests, any future caller that doesn't care) are unaffected.
- `resetUIStore()` resets both fields to `'form'` for test isolation.
- Loading an existing saved suite (`defaultForm()`) is unaffected — it still always seeds `bodyMode`/`assertionsMode` as `'form'` regardless of this preference, since that path renders already-persisted data, not a blank new step.
