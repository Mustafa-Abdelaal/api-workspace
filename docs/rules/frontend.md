# Frontend Rules

## Scope

These are the frontend implementation rules for the React workspace. Keep this file terse, enforceable, and non-overlapping with `CLAUDE.md`.

---

## State & Data Ownership

| State type          | Owner                      | Rules                                                                                                                                                                               |
|:--------------------|:---------------------------|:------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Server state**    | TanStack Query exclusively | No server data in Zustand/useState. No `useEffect` fetching. No manual cache patching (prefer invalidation). No `getQueryData()` in render. No Context/useReducer for server state. |
| **Global UI state** | Zustand via selectors      | Used only for: active tabs, panel open/close, selection IDs, request drafts, body mode (form/raw), theme preference. No `getState()` in render paths.                               |
| **Local UI state**  | `useState`                 | Form drafts, modal toggles, short-lived component-scoped flags only.                                                                                                                |

---

## Type & Contract Heuristics

- `unknown` at untrusted boundaries. Explicit, backend-mirrored contract types in `src/types/[domain].ts`.
- Strict `no-any`. No non-null assertions unless structurally guaranteed.

---

## Code Architecture

- **Constants:** Single source of truth in `src/lib/constants.ts`. No inline duplicated arrays, Sets, or mappings.
- **Runtime:** Direct API calls from frontend to backend. Use `globalThis`, not `global`.
- **Hooks:** Predictable state transitions over effect-driven synchronization. Treat `set-state-in-effect` as a code smell (allowed only with explicit ESLint disable + comment explaining why it's safe).
- **Components:** Thin and reactive. Split components when data loading, rendering, and interaction logic mix in one file.
- **Styling:** Tailwind + shadcn/ui exclusively. No inline styles. No feature-level CSS files. No competing UI libraries.
- **Icons:** `lucide-react` exclusively. No UTF-8 character buttons. No other icon libraries.
- **DOM:** Treat direct DOM manipulation as an anti-pattern. Always use a stable `key` (never array index) for lists.
- **Asset location:** `frontend/src/` is the sole source of truth. Delete any CLI-generated `frontend/@/` directories.

---

## Theme System

Phase 4 adds dark/light mode. Rules:

- Theme is controlled by a `dark` class on `<html>`. Tailwind's `dark:` variant system handles color switching.
- Theme preference stored in `localStorage` key `theme` (`"dark"` | `"light"`).
- Default: `"dark"`.
- Theme state lives in Zustand UIStore (not React context). A `useThemeStore` or equivalent selector applies the class on mount and on change.
- All new components must include `dark:` variants for any color that would break contrast in the opposite theme.
- Never hardcode a color that only works in dark mode.

---

## Body Input Mode

The request body editor supports two modes: **Form** (key-value rows) and **Raw** (JSON text area).

- Mode state lives in Zustand UIStore as `bodyModes: Record<tabId, 'form' | 'raw'>` (defaults to `'raw'` when absent).
- Form row state lives in `formRows: Record<tabId, FormBodyRow[]>` — each row has `{id, key, value, enabled}`.
- Switching Form → Raw serializes enabled rows to a pretty-printed JSON string into `requestDrafts[tabId].body`.
- Switching Raw → Form parses the raw body JSON into rows (best-effort); if JSON is non-object or invalid, seeds from DTO fields; otherwise starts empty.
- Form rows seeded from DTO fields when a DTO exists and no rows are present; manual rows can always be added.
- Selectors must use a stable empty-array constant (`EMPTY_FORM_ROWS`) instead of `?? []` to avoid infinite re-render from new reference equality.
- PUT requests use the body as-is — no `_method` override or body spoofing. The HTTP verb is set correctly on the fetch/XMLHttpRequest.

---

## EndpointSummaryCard Rules

- Rendered in `WorkspacePage` between the view mode tab strip and main content, only when `viewMode === 'run'`.
- Data sources: `useDTOQuery`, `useFieldListForDTO`, `useResourceList` (find by `endpoint.resource_id`), `useFieldListForResource`, `useDriftValidation`.
- All data is already cached from other consumers — no extra network requests.
- "Define in Contract tab →" link calls `onNavigateToContract()` prop (sets viewMode to 'contract').
- No navigation links for drift violations — the Validation tab in the response section handles that.

---

## Contract View Rules

`ContractView` wraps `DTOManager` + `ResourceContractTree` in a single scrollable column.

- `DTOManager` handles request schema (create/edit/delete DTO and fields).
- `ResourceContractTree` renders the ancestor chain of the linked resource, one `ResourceLevel` per generation, indented with `ml-4 border-l`. Each level fetches its own fields via `useFieldListForResource`.
- `ContractView` requires both `endpointId` and the full `Endpoint` object. Pass from `WorkspacePage` which fetches via `useEndpointList`.

---

## Postman Import Orchestrator

The importer (`src/lib/importPostman.ts`) is a pure TypeScript module with no React dependencies.

- Accepts a Postman Collection v2.1 JSON (and optionally an Environment JSON) — identified by `info.schema` vs. `values` shape.
- Parses the file into an `ImportPlan` intermediate representation before making any API calls.
- Drives existing CRUD endpoints sequentially in dependency order (project → folders → endpoints → DTOs → examples → variables). No new backend endpoints required.
- Emits progress via an `onStep(label, done, total)` callback — the React component (`ImportPreviewDialog`) subscribes to render a live step log in the modal.
- Returns an `ImportResult` summary. Never rolls back partially-created resources on failure.
- URL template variables (`{{varName}}`) are preserved as literal strings in endpoint URLs.

The React layer (`ImportPreviewDialog`) handles file selection, preview (counts before any calls), progress display, and the success/error toast. It does not contain parsing or sequencing logic.

---

## Testing

See `docs/rules/testing.md` for all frontend testing doctrine (5-state coverage, network-level mocking, cache reactivity verification, multi-entity isolation).

---

## Execution Priority

1. Read the contract from the backend / resource shape.
2. Implement server state via TanStack Query.
3. Implement UI layout state via Zustand.
4. Keep components thin and reactive.
5. Add explicit tests for transitions and multi-entity isolation.