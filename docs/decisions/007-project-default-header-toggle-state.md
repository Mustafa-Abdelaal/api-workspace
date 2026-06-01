# ADR 007 — Project Default Header Toggle State Ownership

**Status:** Accepted
**Date:** 2026-06-01

## Context

`HeadersEditor` must display project default headers (from ADR 006) alongside endpoint-specific draft headers. Users need to be able to disable individual inherited headers per-request without deleting them from the project. The question was where to store that enabled/disabled toggle state.

## Decision

Per-tab toggle state lives in `useUIStore` as `disabledProjectHeaders: Record<string, string[]>` — a map of `tabId → headerId[]` for headers the user has explicitly disabled.

- Toggled via `toggleDisabledProjectHeader(tabId, headerId)`: adds the ID if absent, removes it if present.
- Cleared in `closeTab` alongside `requestDrafts`, `bodyModes`, `formRows`, and `chainRules`.
- Reset in `resetUIStore()` for test isolation.

## Rationale

- **UI state, not server state.** The enabled/disabled toggle is a per-session request composition choice, not a persisted resource. Zustand (UI state tier) is the correct owner; TanStack Query is not involved.
- **Tab-scoped.** Each open tab has its own draft headers, so the toggle set must be keyed by `tabId` — not by `endpointId` or global, which would bleed across concurrent tabs open to the same endpoint.
- **Suppression, not mutation.** Disabled project headers are excluded from the request at execution time; they are not removed from the project. This preserves the project default without requiring a server write.

## Consequences

- `useExecuteRequest` must filter out disabled project headers when assembling the outgoing request's header map.
- `HeadersEditor` suppresses project defaults whose key already exists in the endpoint-specific draft (draft headers shadow project defaults without needing to disable them).
- The store slice follows the existing pattern established by `bodyModes`, `formRows`, and `chainRules`.
