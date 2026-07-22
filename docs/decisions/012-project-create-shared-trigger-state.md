---
name: 012-project-create-shared-trigger-state
description: Project-create-inline toggle lifted from ProjectPanel local state into Zustand store so the zero-project empty-state CTA and the new-project keyboard shortcut trigger the same flow as the sidebar +.
metadata:
  type: project
---

# 012 — Project-Create Trigger in Global UI Store

**Date:** 2026-07-22
**Status:** Accepted

## Context

Phase 5.10 Track E requires a primary "New Project" button inside the zero-project empty-state pane, wired to the same handler as the sidebar's `+` icon. Track H requires a `Ctrl/Cmd+Shift+N` keyboard shortcut for the same action.

Previously, `ProjectPanel` managed the inline-create form's visibility (`isCreating`) in local `useState`. This worked for the sidebar's own `+` button but could not be triggered from `WorkspacePage`'s `EmptyState` component or its global keydown handler — both live outside `ProjectPanel`.

## Decision

Added `isCreatingProject: boolean` + `setIsCreatingProject(creating)` to `useUIStore` (Zustand).

- `ProjectPanel`'s sidebar `+` button, `WorkspacePage`'s empty-state "New Project" button, and the `Ctrl/Cmd+Shift+N` shortcut all call `setIsCreatingProject(true)`
- `ProjectPanel` renders `ProjectCreateInline` when `isCreatingProject` is true — the single render location; the empty-state button and shortcut do not render a second form, they only open the existing sidebar one
- Not persisted to `localStorage` (ephemeral UI state)
- `resetUIStore()` resets it to `false` for test isolation
- Follows the same pattern as ADR 011 (`activeSubTab`): local state promoted to shared Zustand state purely to let a second, unrelated component trigger the same UI transition

## Consequences

1. `ProjectPanel.test.tsx` and `WorkspacePage.test.tsx` both reset `isCreatingProject: false` in `beforeEach` — the flag is now global and would otherwise leak between tests (previously each test got a fresh component instance with its own local state)
2. The empty-state CTA and the shortcut open the sidebar's inline form rather than rendering a second create form in the main pane — acceptable per Track E/H's own wording ("wired to the same handler")
3. Single source of truth for "is the create-project form open," matching the state-ownership rule in `docs/rules/frontend.md` (Global UI state → Zustand: panel open/close)
