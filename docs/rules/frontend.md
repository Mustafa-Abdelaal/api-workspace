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

- Mode state lives in Zustand UIStore as `bodyModes: Record<tabId, 'form' | 'raw'>` (defaults to `'form'` when absent — Phase 5.12 Track 7.3).
- Form row state lives in `formRows: Record<tabId, FormBodyRow[]>` — each row has `{id, key, value, enabled}`.
- Switching Form → Raw serializes enabled rows to a pretty-printed JSON string into `requestDrafts[tabId].body`.
- Switching Raw → Form parses the raw body JSON into rows (best-effort); if JSON is non-object or invalid, seeds from DTO fields; otherwise starts empty.
- Form rows seeded from DTO fields when a DTO exists and no rows are present; manual rows can always be added.
- Selectors must use a stable empty-array constant (`EMPTY_FORM_ROWS`) instead of `?? []` to avoid infinite re-render from new reference equality.
- PUT requests use the body as-is — no `_method` override or body spoofing. The HTTP verb is set correctly on the fetch/XMLHttpRequest.

---

## JSON Is Never the Only View

Users must never be forced to read JSON. Anywhere the UI shows JSON — a saved request or response body, a history entry, an example, a config blob — it must also offer a human-readable view.

- **Read-only displays** use `JsonBlock` (`components/ReadableJson.tsx`): it opens in the **Readable** view (labelled rows, nested sections, numbered list items, `Yes`/`No`/`None` instead of `true`/`false`/`null`) with a **Readable | JSON** toggle to the exact JSON. Non-JSON text renders verbatim with no toggle; bodies over 300 KB open in JSON (the readable tree renders synchronously).
- **JSON editors** (a textarea the user types JSON into) pair the editor with the same `JsonViewModeToggle` and a `ReadableJson` preview of the current value, or — better, where the shape is a flat map — a Form/key-value editor per the Form-First Input Principle (`docs/rules/postman-ui.md`).
- Readable labels come from `humanizeKey()` (`lib/readableJson.ts`); the raw key is the label's `title` on hover, and the JSON view always shows the body exactly as stored/received — never re-serialized (a parse → stringify round-trip silently rounds integer IDs past 2^53).
- The toggle is `JsonViewModeToggle`: the same `role="tablist"` strip as the Form | Raw toggles (`docs/rules/postman-ui.md`), labelled `"<what> view"`.
- The request/response `ResponseViewer` already satisfies this with its Pretty tree view.
- Review rule: `UI-11` (`docs/rules/review-checklist.md`).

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

## Project Tab System

### Tab Type Discriminator

`WorkspaceTab` has a `type: 'endpoint' | 'project' | 'scratchpad' | 'scenario'` field. The `id` field holds the endpoint ID, project ID, `'scratchpad'`, or the Workflow (scenario suite) ID respectively — for a not-yet-saved Workflow, `id` is a client-only temp uuid until the create mutation succeeds (see `scenarioDrafts`/`pendingScenarioSeed` in `store.ts`). `WorkspacePage` uses a conditional branch on `type` to render `EndpointView`, `ProjectSettingsView`, `ScratchpadPanel`, or `ScenarioTabView` (Run/Edit toggle for one Workflow, Run-first to match an endpoint tab's order — Workflow-as-a-Tab, P2-7). The status dot in the tab bar is suppressed for project, scratchpad, and scenario tabs. Scenario tabs are excluded from tab persistence (`_persistTabs` in `store.ts`) — an unsaved Workflow's draft is in-memory-only, so there is nothing meaningful to restore across a reload.

Store actions (`openTab`, `closeTab`, `setActiveTab`) are type-agnostic — they operate on `id` regardless of type. No separate project-tab state slice is needed.

### `ProjectSettingsView`

A full-height content area with a secondary sub-tab strip: **Overview | Auth | Headers | Members | Contract Health**.

Sub-tab state is local (`useState`) — it does not persist across tab close/reopen (each open of the project tab starts on Overview).

### Role-Gating Rules

The `my_role` field from `ProjectResource` controls what is interactive:

| Role | Overview | Auth | Headers | Members | Contract Health |
|:-----|:---------|:-----|:--------|:--------|:-----------------|
| `owner` | Editable | Editable | Editable | Full control | Read-only |
| `backend` | Read-only | Editable | Editable | Read-only | Read-only |
| `frontend` | Read-only | Read-only | Read-only | Read-only | Read-only |
| `qa` | Read-only | Read-only | Read-only | Read-only | Read-only |

Read-only fields render the current value as muted text (not a disabled input). Save/submit buttons are hidden for read-only sub-tabs. The Members sub-tab's invite row and role dropdowns are hidden for non-owner roles.

### Member Invite Combobox

- Queries `GET /api/users?q=<query>` debounced at 300ms. Minimum 2 characters before firing.
- Displays results as `Name — email` option labels.
- Filters out already-listed members client-side before rendering options.
- On selection, populates a hidden `user_id` field; a role `Select` (default `backend`) sits beside it.
- `Add` button fires `POST /api/projects/{id}/members`; invalidates `['project-members', projectId]` and `['projects']`.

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

## Variable Intelligence

### Variable Resolver Priority

When resolving `{{varName}}` in a URL, header, or any value field, apply this priority chain (highest first):

1. **Session overrides** — `useUIStore.sessionOverrides[key]` (ephemeral, cleared on reload)
2. **Active environment variables** — from the backend, keyed by `activeEnvironmentId`
3. **Project variables** — from the backend, keyed by `selectedProjectId`
4. **Global variables** — `useUIStore.globalVariables` (Zustand, session-only)

`sessionOverrides` is stored in Zustand only — never in `localStorage` or any backend. The resolver must be a pure function: `resolveVariables(template: string, scope: VariableScope): string`.

### Variable Autocomplete

- Trigger: any `{{` sequence typed in the URL bar or a header key/value input.
- Render a floating `Command`-style dropdown anchored to the input cursor position.
- List all variables from all scopes, grouped with section headers (Session / Environment / Project / Global). Variables defined in a higher-priority scope shadow lower-priority duplicates — show only the highest-priority instance, dim duplicates with a strikethrough.
- Selecting a variable completes to `{{varName}}` and dismisses the dropdown. Pressing Escape or moving focus away dismisses without inserting.
- Do **not** trigger on single `{` — only on `{{`.

### Variable Chip Rendering

- URL bar renders `{{varName}}` tokens as yellow-tinted `<span>` chips when the field is not focused.
- Focusing the URL bar converts all chips back to raw `{{varName}}` text for editing.
- Hovering a chip shows a `Tooltip` containing the resolved value ("not set" when absent). The tooltip contains a small inline `<input>` pre-filled with the resolved value — editing it writes to `sessionOverrides` immediately (no submit button, instant update on `onChange`). A "× clear" link next to the input removes the session override.
- Chips must not be tab-focusable; only the underlying URL text input is in the tab order.

### Session Overrides

- Zustand store key: `sessionOverrides: Record<string, string>`.
- Actions: `setSessionOverride(key, value)`, `clearSessionOverride(key)`, `clearAllSessionOverrides()`.
- Never serialized to `localStorage`. Cleared by `resetUIStore()`.
- The variable resolver reads `sessionOverrides` before all other scopes.

---

## Base URL Resolution

- Each project has a `base_url` field (nullable string, stored on the backend).
- The **resolved base URL** for a given request is: active environment variable `baseUrl` ?? `project.base_url` ?? `''`. The same variable resolver priority chain applies.
- The URL bar displays the resolved base URL as a non-editable muted prefix left of the path input. If the path already begins with `http://` or `https://`, no prefix is applied.
- On request send, the actual URL is `resolvedBaseUrl + path` (no prefix if path is absolute).
- The resolved base URL prefix is re-computed whenever the active environment changes or variables change — it is a derived value, not stored in the draft.

---

## Sidebar & Panel Resize

- Left sidebar and right variables panel are both user-resizable.
- Each has a 4px drag handle (`cursor: col-resize`) on the edge facing the main content area.
- Constraints: sidebar min 180px / max 50vw; variables panel min 200px / max 50vw.
- Double-clicking the drag handle resets to the default width (sidebar: 256px; variables panel: 340px).
- Widths are persisted in `localStorage`: keys `sidebarWidth` and `variablesPanelWidth`.
- Width is stored as `UIState` in Zustand and initialized from `localStorage` on module load (same pattern as `theme`).
- Do **not** use `useEffect` to sync width — initialize from `localStorage` once in the Zustand store initializer.

### Responsive Shell Collapse (P0-1)

- The shell enforces a real minimum center-content width — `MIN_CENTER_WIDTH = 400` (`frontend/src/lib/workspaceShellLayout.ts`) — so the request-bar row (URL input + Send button) can never be squeezed below the point where it becomes unreachable. Fixed a real bug: at 900px viewport width with the Variables panel open, the Send button rendered partially underneath the Variables panel and was unclickable (`getBoundingClientRect`/`elementFromPoint` proof in the 2026-08-11 Product Feel & UX Audit).
- `computeShellCollapse({ windowWidth, sidebarWidth, variablesPanelWidth, variablesPanelOpen })` (pure, unit-tested in `workspaceShellLayout.test.ts`) decides, given the live `window.innerWidth` (`useWindowWidth()`) and the two panels' persisted widths, whether the **sidebar** must switch from a flex sibling to an overlay/drawer. It reserves the Variables panel's width from the check whenever it's open, since that reservation is unavoidable regardless of how the Variables panel itself is rendered (see the next bullet) — the sidebar is the only lever that actually frees room.
- **Only the sidebar gets an overlay/drawer form.** The Variables panel deliberately stays a normal flex sibling always. Reasoning (found the hard way — an earlier version of this fix made the Variables panel an absolute overlay too, and a Playwright check caught it): while the Variables panel is open, its width must be reserved from the center column *regardless* of whether it's a flex sibling or an absolute overlay, because the request-bar row still stretches to fill whatever box the center column is given — as an overlay, that box would recover the panel's width, and the row would then stretch straight into the region the overlay's own footprint covers, placing the Send button right back underneath it. Making it an overlay bought nothing. The sidebar is different: its overlay form defaults to *closed* (a slim edge tab), which genuinely frees its width with no such conflict, since the user isn't simultaneously demanding it be open the way the Variables-panel-open scenario requires.
- **Sidebar overlay/drawer form** (used only when `sidebarOverlay` is true): renders as an `absolute`-positioned drawer with a `bg-black/10 backdrop-blur-xs` full-shell backdrop (same visual language as `DialogOverlay` in `components/ui/dialog.tsx`), dismissible via backdrop click or Escape — like any modal/drawer, the rest of the workspace is intentionally not interactive while it's open; the point is that it defaults to *closed*, not that it's usable open at the same time as everything else. A slim edge tab (`aria-label="Open sidebar"`) reopens it while collapsed. The **same inner JSX** (`sidebarBody` in `WorkspacePage.tsx`) is reused between the inline and drawer forms — never duplicate a panel's content between the two.
- This is a shell-level fix: any future panel added as a flex sibling of the center column should route through `computeShellCollapse` (or its own analogous check) rather than assuming its fixed width will always fit — and should think through the same "does an overlay actually free anything, or does its open state conflict with the very scenario being fixed" question before choosing overlay-vs-clamp.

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