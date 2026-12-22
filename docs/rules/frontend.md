# Frontend Rules

## Scope

These are the frontend implementation rules for the React workspace. Keep this file terse, enforceable, and non-overlapping with `CLAUDE.md`.

---

## State & Data Ownership

| State type          | Owner                      | Rules                                                                                                                                                                               |
|:--------------------|:---------------------------|:------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Server state**    | TanStack Query exclusively | No server data in Zustand/useState. No `useEffect` fetching. No manual cache patching (prefer invalidation). No `getQueryData()` in render. No Context/useReducer for server state. |
| **Global UI state** | Zustand via selectors      | Used only for: active tabs, panel open/close, selection IDs, request drafts, body mode (form/raw/urlencoded), theme preference. No `getState()` in render paths.                               |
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
- **DOM:** Treat direct DOM manipulation as an anti-pattern. Always use a stable `key` (never array index) for lists.
- **Asset location:** `frontend/src/` is the sole source of truth. Delete any CLI-generated `frontend/@/` directories.

---

## Theme System

- Theme is controlled by a `dark` class on `<html>`. Tailwind's `dark:` variant system handles color switching. Palettes: `DESIGN.md`.
- Theme preference stored in `localStorage` key `theme` (`"dark"` | `"light"`). Default: `"dark"`.
- Theme state lives in Zustand UIStore (`theme`, not React context); `lib/store.ts` applies the class at module load and on toggle.
- All new components must include `dark:` variants for any color that would break contrast in the opposite theme. Never hardcode a color that only works in one theme.

---

## Form First, JSON Opt-In

Hard rule (CLAUDE.md Rule 14, review rule `UI-12`). Every path that opens a body — a new endpoint, an OpenAPI/Source Sync import (`OpenApiMapper` emits `body_mode: form`), a Postman or cURL import, History's Load into Run, an Example's tab, a replaced draft — opens it in **Form**. Raw/JSON is the third tab of the body editor and is only ever selected by the user. The one exception is a body the rows cannot hold exactly (text, a top-level list, JSON with a bare `{{variable}}` outside a string, or a value the rows would round: a number of 16+ digits, an empty or whole-number key; or `{}`, since no rows send no body at all, not an empty object): `defaultBodyMode(body)` returns `'raw'` for it, because Form would drop or change it on Send. Never write `'raw'` as a default; call `defaultBodyMode()`. A saved `body_mode: raw` is not a default either: an endpoint (or an Example that inherits its mode) opens through `openingBodyMode()`, which turns a stored Raw back into Form whenever the rows can hold the body (a saved `{}` stays Raw, since no rows send no body) — endpoints imported or synced before Form became the default stored JSON bodies as Raw, and Source Sync never rewrites an existing endpoint's body. Choosing Raw lasts for the open tab; the next open starts in Form again. Nothing — a body, an import result, a restore — is shown or entered as JSON until the user switches to Raw/JSON.

## Body Input Mode

The request body editor supports three modes: **Form** (key-value rows with a per-row type; the switch labels it **Fields** — a label only, the stored `body_mode` value and the code name stay `form`, and the same label is used on the workflow step Body and Example body switches, while Headers, Params and Assertions strips keep "Form"), **URL-encoded** (`application/x-www-form-urlencoded` rows) and **Raw** (text area).

- Mode state lives in Zustand UIStore as `bodyModes: Record<tabId, 'form' | 'raw' | 'urlencoded'>` (defaults to `'form'` when absent); URL-encoded rows live in `urlencodedRows`.
- Form row state lives in `formRows: Record<tabId, FormBodyRow[]>` — each row has `{id, key, value, enabled, literal?}`. A row with `literal: true` holds a typed value (number, true/false, null, list or object) written as text and is **sent as that type**; every other row is sent as a string. The **Sent as** select on each row switches it (`retypeFormRow`), `formRowKind` reads it back, and `formRowsToObject` is the one place rows become the dispatched object (Send, Save, history restore). Reading a JSON body into rows (`parseJsonBodyToFormRows`) keeps every value's type, so Form → Send never changes what an endpoint receives. List and Object rows are edited as text in the Value box (no nested editor yet — `docs/backlog.md`).
- Switching Form → Raw serializes enabled rows to a pretty-printed JSON string into `requestDrafts[tabId].body`.
- Switching Raw → Form keeps the existing rows when the body text is still what Form → Raw wrote, and re-reads the rows from the text when the user edited it in Raw (and it is a JSON object) — Raw edits are never silently lost. With no rows it parses the raw body JSON best-effort; if that is non-object or invalid, seeds from DTO fields; otherwise starts empty.
- Form rows seeded from DTO fields when a DTO exists and no rows are present; manual rows can always be added.
- Selectors must use a stable empty-array constant (`EMPTY_FORM_ROWS`) instead of `?? []` to avoid infinite re-render from new reference equality.
- PUT requests use the body as-is — no `_method` override or body spoofing. The HTTP verb is set correctly on the fetch/XMLHttpRequest.

---

## JSON Is Never the Only View

Users must never be forced to read JSON. Anywhere the UI shows JSON — a saved request or response body, a history entry, an example, a config blob — it must also offer a human-readable view.

- **Read-only displays** use `JsonBlock` (`components/ReadableJson.tsx`): it opens in the **Readable** view — the Run view's JSON tree (`ResponseBodyView` with `bodyMode="pretty"`, quoted keys, fold arrows, guide lines) — with a **Readable | JSON** toggle to the exact JSON. Non-JSON text renders verbatim with no toggle; bodies over 300 KB open in JSON (the readable tree renders synchronously). `JsonBlock` accepts a `fill?: boolean` prop: with `fill`, the block is `flex-1 min-h-0` with no max-height and the tree scrolls inside it; without it, the shared `maxHeightClassName` (default `max-h-32`) still applies. `ReadableJson` (labelled rows) stays exported for JSON editors' previews (`ExampleFormModal`, `CurlPreviewPanel`).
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
- "Define in Contract tab →" link calls `onNavigateToContract()` prop (sets viewMode to 'contract'). Only for members who can edit (`canEdit`); a read-only member gets "None defined" / "None linked" as plain text.
- No navigation links for drift violations — the Validation tab in the response section handles that.

---

## Contract View Rules

`ContractView` wraps `DTOManager` + `ResourceContractTree` in a single scrollable column.

- `DTOManager` handles request schema (create/edit/delete DTO and fields).
- `ResourceContractTree` renders the linked resource's fields as one table on the shared `FIELD_ROW_GRID` (`fieldFormUtils.ts`): ancestors follow as depth-0 groups headed "Inherited from X", and an expanded nested Resource's fields are further rows of the same table, indented inside the name cell (`NameIndent` guide spans) so the type and presence columns never shift. In the Contract view it takes an `envelope`: when the response is wrapped, the whole chain renders at depth 1 under an expandable `data` row (`EnvelopeDataRow`, `[]` after the name for a list), plus `links`/`meta` rows when paginated; unwrapped, or without `envelope` (the Resource field manager), at depth 0. Each level fetches its own fields via `useFieldListForResource`. `FIELD_ROW_GRID` is container-responsive (`@max-[48rem]`): every table or list built on it needs its own `@container` wrapper, and its details/actions cells take `FIELD_DETAILS_CELL`/`FIELD_ACTIONS_CELL` (plus `stackedDetailsIndent` in a tree) so the details drop under the row in a narrow table instead of collapsing.
- `ContractView` requires both `endpointId` and the full `Endpoint` object. Pass from `WorkspacePage` which fetches via `useEndpointList`.

---

## Project Tab System

### Tab Type Discriminator

`WorkspaceTab` has a `type: 'endpoint' | 'project' | 'scratchpad' | 'scenario' | 'example'` field (`example` opens a saved Example in its own tab, headed by `ExampleTabHeader`). For the first four, the `id` field holds the endpoint ID, project ID, a quick-request id (`'scratchpad'` for the first such tab, `scratchpad-<uuid>` for later ones, so code checks `type`, never the id), or the Workflow (scenario suite) ID respectively — for a not-yet-saved Workflow, `id` is a client-only temp uuid until the create mutation succeeds (see `scenarioDrafts`/`pendingScenarioSeed` in `store.ts`). `WorkspacePage` uses a conditional branch on `type` to render the endpoint Run/Contract/Examples/History views, `ProjectSettingsView`, `ScratchpadPanel`, `ScenarioTabView` (Run/Edit toggle for one Workflow, Run-first to match an endpoint tab's order — Workflow-as-a-Tab, P2-7), or the example view (`ExampleTabHeader` + request panel). The status dot in the tab bar is suppressed for project, scratchpad, and scenario tabs. Scratchpad, scenario and example tabs are excluded from tab persistence (`_persistTabs` in `store.ts`) — their drafts are in-memory only, and reopening re-seeds them.

Store actions (`openTab`, `closeTab`, `setActiveTab`) are type-agnostic — they operate on `id` regardless of type. No separate project-tab state slice is needed.

### `ProjectSettingsView`

A full-height content area with a secondary sub-tab strip: **Overview | Auth | Headers | Members | Contract Health**.

Sub-tab state is local (`useState`) — it does not persist across tab close/reopen (each open of the project tab starts on Overview).

### Role-Gating Rules

Two `ProjectResource` fields control what is interactive: `my_role === 'owner'` for owner-only surfaces, and `my_can_edit` (read through `canEditProject(project)`, `lib/permissions.ts`) for everything edit-gated. Never derive edit rights from `my_role` — the owner can grant or revoke them per member (ADR 025).

| Viewer | Overview | Auth | Headers | Members | Contract Health |
|:-----|:---------|:-----|:--------|:--------|:-----------------|
| owner | Editable | Editable | Editable | Full control | Read-only |
| `my_can_edit` (not owner) | Read-only, plus "Remove string from all endpoints" | Editable | Editable | Read-only | Read-only |
| no edit right | Read-only | Read-only | Read-only | Read-only | Read-only |

Project rename (Overview, sidebar double-click) is owner-only; Base URL also follows `my_can_edit` in the Variables panel.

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

- Accepts a Postman Collection v2.1 JSON plus any number of Environment JSONs and a Globals JSON, or the variable files alone — identified by `info.schema` vs. `values` shape, and `_postman_variable_scope: "globals"` for globals. Environment files are matched by name and only fill values; a Postman `secret` value becomes the importer's per-environment override, never a shared value (ADR 032, Postman environment and globals files, §8).
- Parses the file into an `ImportPlan` intermediate representation before making any API calls.
- Drives existing CRUD endpoints sequentially in dependency order (globals → project → folders → endpoints → DTOs → examples → environments → variables → selection). No new backend endpoints required.
- Emits progress via an `onStep(label, done, total)` callback — the React component (`ImportPreviewDialog`) subscribes to render a live step log in the modal.
- Returns an `ImportResult` summary. Never rolls back partially-created resources on failure.
- URL template variables (`{{varName}}`) are preserved as literal strings in endpoint URLs.

The React layer (`ImportPreviewDialog`) handles file selection, preview (counts before any calls), progress display, and the success/error toast. It does not contain parsing or sequencing logic.

## Postman Export

The exporter (`src/lib/exportPostman.ts`) is the importer's counterpart and follows the same split: `loadPostmanExportSource()` fetches through the existing list endpoints, `buildPostmanCollection()` is a pure function from that data to a Postman v2.1 collection, and the React layer (`ExportPostmanSection`, Project Settings → Overview) only triggers the download. No backend endpoint is involved.

- Export and import round-trip: a change to either side keeps `exportPostman.test.ts`'s round-trip suite green (every auth type, body mode, folder nesting, examples, variables).
- Variable values are written only when the user opts in (`includeVariableValues`); the reserved `baseUrl` row is never exported as a variable — the project's `base_url` is written as the `baseUrl` collection variable instead.
- Bodies follow what Send dispatches (`BODY_METHODS`, Form rows as JSON), and auth follows what `authInjector.ts` sends, legacy variable-name fields included.
- `buildPostmanEnvironments()` writes one `.postman_environment.json` per shared environment (never the viewer's `local` one, never personal overrides), and the section downloads them after the collection. The round trip through the importer's environment-file path stays covered in `exportPostman.test.ts` (ADR 032, export amendment 2026-10-22).
- Every value goes through `valueWriter()`: empty unless `includeVariableValues`; a `looksSecretLike` name also needs `includeCredentialValues` and is typed `secret` in environment files; a variable the Base URL template names is always written, like the Base URL. A urlencoded body with a turned-off `Content-Type: multipart/form-data` header (the importer's form-data mark, added when the request had no Content-Type) exports as `formdata`.

---

## Variable Intelligence

### Variable Resolver Priority

When resolving `{{varName}}` in a URL, header, or any value field, apply this priority chain (highest first):

1. **Session overrides** — `useUIStore.sessionOverrides[key]` (ephemeral, cleared on reload)
2. **Your overrides** — per-user personal Variable Overrides for the project (server state, `/api/projects/:id/variable-overrides`). An override is for one environment (`environment_id`) or for all (`null`); the governing environment's own override beats an all-environments one, and other environments' overrides don't apply (`buildOverrideMap(rows, environmentId)`, ADR 036)
3. **Active environment variables** — from the backend, keyed by the governing environment (`useGoverningEnvironment`)
4. **Project variables** — from the backend, keyed by `selectedProjectId`
5. **Global variables** — per-user server state (`/api/global-variables`, ADR 024)

An environment row with an empty value is left out of the environment scope when the project has a variable of the same key, so the project value applies (`buildEnvironmentScope` / `usesProjectDefault`, `lib/interpolation.ts`); build every environment scope through `buildEnvironmentScope`, never `buildVariableMap`. With no project variable of that key the empty value still resolves to `''`.

`sessionOverrides` is stored in Zustand only — never in `localStorage` or any backend. Interpolation is the pure `interpolate()` (`lib/interpolation.ts`); new resolvers get their scopes from `usePersonalVariableScopes(projectId)`, never by reading the queries directly (review rule FE-02).

### Variable Autocomplete

- Trigger: any `{{` sequence typed in the URL bar or a header key/value input.
- Render a floating `Command`-style dropdown anchored to the input cursor position.
- List all variables from all scopes, grouped with section headers (Session / Your overrides / Environment / Project / Global). Variables defined in a higher-priority scope shadow lower-priority duplicates — show only the highest-priority instance, dim duplicates with a strikethrough.
- Selecting a variable completes to `{{varName}}` and dismisses the dropdown. Pressing Escape or moving focus away dismisses without inserting.
- Do **not** trigger on single `{` — only on `{{`.

### Variable Chip Rendering

- URL bar renders `{{varName}}` tokens as yellow-tinted `<span>` chips when the field is not focused.
- Focusing the URL bar converts all chips back to raw `{{varName}}` text for editing.
- Hovering a chip shows a `Tooltip` containing the resolved value ("not set" when absent). The tooltip contains a small inline `<input>` for the user's own value: it saves the same personal Variable Override the Variables panel lists (no separate mechanism), for the governing environment by default or for **All environments** (toggle buttons), on Enter or when focus leaves the tooltip; emptying it removes that override, and "× remove" deletes it. The chip's project is `VariableOverrideProjectContext` (endpoint tab, Workflow) or the selected project. With no project at all (a Scratchpad with nothing selected) the input writes `sessionOverrides` instead. A Workflow-local value (WF-06) shows no input.
- Chips must not be tab-focusable; only the underlying URL text input is in the tab order.

### Session Overrides

- Zustand store key: `sessionOverrides: Record<string, string>`.
- Actions: `setSessionOverride(key, value)`, `clearSessionOverride(key)`, `clearAllSessionOverrides()`.
- Never serialized to `localStorage`. Cleared by `resetUIStore()`.
- The variable resolver reads `sessionOverrides` before all other scopes.
- Only a chip with no project writes it (see Variable Chip Rendering); with a project, the chip saves a personal override instead.

---

## Base URL Resolution

- Each project has a `base_url` field (nullable string, stored on the backend).
- The **resolved base URL** for a given request is: active environment variable `baseUrl` ?? `project.base_url` ?? `''`. The same variable resolver priority chain applies.
- The URL bar shows the resolved base URL on the **Base URL chip** left of the path input: its host, scheme and trailing slash dropped and path kept (`formatBaseUrlHost`), "No base URL" when empty, and a value with an unresolved `{{variable}}` as written — never a fake host. The chip's click opens a popover with the full value, Copy, Edit and the per-tab on/off control. If the path already begins with `http://` or `https://`, no base URL is applied and the chip is hidden (unless it's switched off).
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

### Responsive Shell Collapse

- The shell enforces a minimum center-content width — `MIN_CENTER_WIDTH = 400` (`lib/workspaceShellLayout.ts`) — so the request bar (URL input + Send) is never squeezed under a side panel.
- `computeShellCollapse({ windowWidth, sidebarWidth, variablesPanelWidth, variablesPanelOpen })` (pure, unit-tested) decides whether the **sidebar** switches from a flex sibling to an overlay/drawer. It always reserves the open Variables panel's width.
- **Only the sidebar gets an overlay form.** The Variables panel stays a flex sibling: an open overlay doesn't free space (the flex-1 request row stretches underneath it — `frontend/CLAUDE.md`, UI-07). The sidebar overlay works because it defaults to closed.
- **Sidebar drawer form** (`sidebarOverlay` true): `absolute` drawer over a `bg-black/25` backdrop (same language as `DialogOverlay`), dismissed by backdrop click or Escape; a slim edge tab (`aria-label="Open sidebar"`) reopens it. Inline and drawer forms reuse the same `sidebarBody` JSX in `WorkspacePage.tsx` — never duplicate panel content.
- Any new flex-sibling panel of the center column routes through `computeShellCollapse` (or an analogous check) rather than assuming its width fits.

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