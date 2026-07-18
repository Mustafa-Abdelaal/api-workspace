---
name: 011-requestpanel-subtab-state
description: Per-tab RequestPanel active sub-tab persisted in Zustand store for cross-component navigation (Auth chip → Auth tab).
metadata:
  type: project
---

# 011 — RequestPanel Active Sub-Tab in Global UI Store

**Date:** 2026-07-18
**Status:** Accepted

## Context

Track A (URL Bar) consolidated the orphaned "Switch to Auth tab" pill into the metadata strip. The Auth chip in `EndpointSummaryCard` now needs to navigate the Run tab's RequestPanel to the 'auth' sub-tab. This requires shared state between the metadata strip (`EndpointSummaryCard`) and the `RequestPanel`.

Previously, `RequestPanel` managed its active sub-tab (`params` | `headers` | `body` | `auth` | `scripts`) in local `useState`. This worked for self-contained interaction but could not be driven from the metadata strip.

## Decision

Added `activeSubTab: Record<string, RequestSubTab>` to `useUIStore` (Zustand) with `setActiveSubTab(tabId, subTab)`.

- Keyed by `tabId` (`WorkspaceTab.id`) so each endpoint tab retains its own sub-tab selection
- Values: `'params' | 'headers' | 'body' | 'auth' | 'scripts'`
- Defaults to `'params'` (implicit via `Record` default)
- Not persisted to localStorage (ephemeral UI state, like `activeSubTab` was previously local to `RequestPanel`)
- `resetUIStore()` clears it for test isolation

## Consequences

1. `EndpointSummaryCard` receives `onNavigateToAuth` callback → calls `setActiveSubTab(tabId, 'auth')` + switches view to `'run'`
2. `RequestPanel` reads `activeSubTab[tabId]` via selector instead of internal `useState`
3. No persistence across reload — tab state resets to default sub-tab, matching prior behavior
4. Single source of truth for sub-tab selection across metadata strip + request panel
5. Follows existing Zustand pattern in `useUIStore` (cf. `bodyModes`, `formRows`, `dismissedContractNudges` — all per-tab ephemeral records)