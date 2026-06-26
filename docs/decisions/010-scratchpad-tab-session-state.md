---
name: 010-scratchpad-tab-session-state
description: Scratchpad added as a session-only singleton tab type in the Zustand store; not endpoint-backed; excluded from localStorage persistence.
metadata:
  type: project
---

# 010 — Scratchpad Tab: Session-Only Singleton

**Date:** 2026-06-26
**Status:** Accepted

## Context

The cURL "Run Only" flow (Phase 5.7 §2a) requires a workspace where a parsed cURL request can be executed without creating or modifying a saved endpoint. This scratch surface must integrate with the existing tab system (tab bar, routing, request/response panels) but must not persist across page reloads — it is inherently ephemeral.

## Decision

`WorkspaceTab.type` was extended from `'endpoint' | 'project'` to `'endpoint' | 'project' | 'scratchpad'`.

Key shape rules:
- **Fixed id:** The scratchpad tab always uses the literal id `'scratchpad'` (never a ULID). This enforces the singleton constraint via identity.
- **Excluded from persistence:** `_persistTabs()` filters out `type === 'scratchpad'` before writing to localStorage. The tab itself vanishes on reload; only its `requestDraft` may survive if not explicitly cleared.
- **Singleton enforcement:** `openScratchpad()` checks for `openTabs.find(t => t.id === 'scratchpad')` and re-activates rather than creating a duplicate.
- **No `endpointId` / `projectId`:** Both fields are empty string `''` for scratchpad tabs — they carry no backend reference.

## Consequences

1. Any code branching on `tab.type` must handle the `'scratchpad'` case. Missing handling falls through silently to a no-op for most UI rendering.
2. The literal string `'scratchpad'` must never be used as an endpoint or project ULID (ULIDs are 26-char Crockford base32; `'scratchpad'` does not collide in practice).
3. `replaceDraft(tabId, draft)` was added to `RequestState` as a bulk-replace escape hatch, used by both `CurlEditMode` and the "Run Only" path to atomically overwrite draft fields without partial-merge semantics.
4. `curlImportInitialInput: string | null` was added to `UIState` so the TopBar cURL button can pre-seed the import dialog textarea before it mounts.
