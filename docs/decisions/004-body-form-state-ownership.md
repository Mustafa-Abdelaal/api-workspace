# ADR 004 — Body Form State Ownership

**Status:** Accepted
**Date:** 2026-05-31

## Context

The Body tab of the request panel needs to support two editing modes: **Form** (key-value row table) and **Raw** (JSON textarea). Both modes share the same underlying draft body and must survive tab switches.

Several state ownership options were considered:

| Option | Problem |
|:-------|:--------|
| `useState` inside BodyEditor | Lost on tab switch — user loses form rows every time they navigate away |
| TanStack Query | Form rows are pure UI state with no server source of truth |
| Single global Zustand field | Would mix all tabs' rows in one flat list |

## Decision

Body form state lives in the Zustand `useUIStore` as two per-tab Records keyed by `tabId`:

```typescript
bodyModes: Record<string, 'form' | 'raw'>   // defaults to 'raw' when absent
formRows:  Record<string, FormBodyRow[]>    // each row: {id, key, value, enabled}
```

**Initialization strategy (Raw → Form):**
1. If `formRows[tabId]` is already non-empty, keep existing rows (idempotent — preserves in-progress edits).
2. Otherwise, parse the raw draft body as JSON. If the top-level value is a plain object, each key becomes a row.
3. If JSON parse fails or yields a non-object, seed from DTO fields (name → key, default_value → value).
4. If neither source has data, start with an empty row list.

**Serialization (Form → Raw):**
Enabled rows whose key is non-empty are serialized to a JSON object (`JSON.stringify(…, null, 2)`) and written into `requestDrafts[tabId].body`. Disabled rows and blank-key rows are excluded.

**Selector stability:**
Selectors that fall back to an empty array must use a stable module-level constant (`EMPTY_FORM_ROWS: FormBodyRow[] = []`) rather than an inline `?? []`. Inline `?? []` creates a new reference on every render, causing Zustand to see a "changed" value and trigger an infinite re-render loop.

## Consequences

- Form rows survive tab switches, page view changes within a tab, and component remounts.
- Closing a tab atomically cleans up `bodyModes[tabId]` and `formRows[tabId]` (same cleanup path as `requestDrafts` and `chainRules`).
- `useExecuteRequest` reads `bodyModes[tabId]` and `formRows[tabId]` directly to serialize form mode body before dispatch — no React component involvement in send path.
- `BodyEditor` fetches DTO fields via `useDTOQuery` + `useFieldListForDTO`; data is already cached from `EndpointSummaryCard` consumers so no extra network requests are made.

## Exception — Example Load

`loadExampleIntoDraft` intentionally overrides the "preserve existing rows" invariant. When a user explicitly loads a saved example, the expectation is that the example snapshot replaces the current draft — not that in-progress edits are preserved. The action therefore always writes a fresh `formRows[tabId]`:

- If `bodyModes[tabId] === 'form'` and the example body is valid JSON: parse it into new form rows immediately so the UI reflects the example without a mode switch.
- Otherwise (raw mode, or non-object body): set `formRows[tabId]` to `[]`, clearing any stale rows. On the next Raw → Form switch, `setBodyMode` will re-seed from the new raw body string (the empty rows list bypasses the "existing rows" early-return guard).
