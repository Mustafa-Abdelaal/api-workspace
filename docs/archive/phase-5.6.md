# Phase 5.6 — Post-Launch UX Hardening

## Milestone Goal

Postboy is live. Phase 5.6 closes the gap between "functional tool" and "tool people want to use every day." Every item here was identified through a live Playwright walkthrough of all core user journeys conducted after Phase 5.5 shipped. The deliverables are grouped by impact: workflow gaps that block real work come first, then feedback & state signals, then onboarding polish, then micro-bug fixes, then quality-of-life additions that elevate the experience beyond the competition.

This is not a feature phase. It is a UX correctness and workflow completeness phase. When Phase 5.6 closes, every core journey — first-time onboarding, project setup, API execution, contract definition, resource creation, example documentation — is smooth end to end with no dead ends or silent failures.

---

## 🛑 Critical Phase Gate Rule

Phase 5.5 must be fully completed and deployed before Phase 5.6 work begins.

---

## 🎯 Phase 5.6 Deliverables

---

### 1. Workflow Gaps — Core Journey Blockers

These are the five flows that are technically reachable but require too many steps, create dead ends, or lose data the user expects to persist.

---

#### 1a. Extract Resource from Response

**Current state:** Creating a resource opens a blank `New Resource` modal with only Name, Description, and Parent fields. After getting a `200 OK` with a full JSON response body, the user must manually add every field one by one in the fields manager. For any real-world endpoint (5–15 fields), this is enough friction to make users skip contract definition entirely.

**Target state:** After any `2xx` response lands in the Run tab, the response section shows two CTAs side by side: `Save as Example` (existing) and `→ Extract as Resource` (new). Clicking it opens an `ExtractResourceDialog`:

- Title: "Extract Response Resource"
- Resource name input (pre-filled from endpoint name, e.g. `UserResource`)
- A checklist of every top-level key detected in the JSON response body, each row showing: `☑ key_name · detected_type` (e.g. `☑ email · string`, `☑ is_admin · boolean`)
- Nested objects shown as `☑ user → expand` (child checkboxes revealed on expand)
- A "Parent resource" optional dropdown (existing resource list)
- Cancel + Create buttons

On Create: resource is created with the selected fields as its field set. The endpoint's response resource is immediately linked to the newly created resource — without opening the endpoint edit modal. The Contract tab reflects the link on next view.

**Type detection rules:**
- JSON string → `string`
- JSON number (integer check via `Number.isInteger`) → `integer` or `number`
- JSON boolean → `boolean`
- JSON null → `string` (nullable flag auto-checked)
- ISO 8601 string → `string` (but column label shows `date-time` hint)
- JSON array → skipped from top-level checklist; show a `[…]` count badge

- `[x]` **`ExtractResourceDialog` component** — Parses `lastResponse.body` JSON and renders the key checklist. Located at `frontend/src/features/resources/components/ExtractResourceDialog.tsx`.
- `[x]` **Type inference utility** — `src/lib/inferJsonTypes.ts`: pure function `inferFields(obj: unknown): { key: string; type: FieldType; nullable: boolean }[]`. Handles top-level keys only by default; nested objects are expandable.
- `[x]` **"Extract as Resource" button in ResponseDisplay** — Appears next to `Save as Example` once `response.status >= 200 && response.status < 300`. Button is disabled and shows a tooltip "Send a request first" when no response is present.
- `[x]` **`useCreateResourceWithFields` mutation** — Combines the `POST /api/projects/{project}/resources` call with a batch `POST /api/resources/{resource}/fields` call, then links the resource to the endpoint via `PATCH /api/projects/{project}/endpoints/{endpoint}`. All three fire sequentially in one mutation function; on success the endpoint cache is invalidated.
- `[x]` **Nested object expand** — Optional for first pass; ship with a "Nested objects are not expanded automatically. Add them manually in the Contract tab." note for `v1`.

---

#### 1b. Link Resource Directly from Contract Tab

**Current state:** The Contract tab's RESPONSE RESOURCE section shows a static paragraph: *"No resource linked to this endpoint. Edit the endpoint to link a resource."* To link a resource, the user must leave the Contract tab, open the endpoint edit modal (click the Edit button in the detail view or hover the sidebar row), select the resource, save, and return. Four actions to do something conceptually single.

**Target state:** The RESPONSE RESOURCE section renders a `ResourceLinker` component:
- If no resource linked: shows a `Select or create resource…` combobox dropdown. Options are the project's existing resources + a `+ Create new…` option at the bottom. Selecting an existing resource links it immediately (PATCH endpoint). Selecting `+ Create new…` opens the `New Resource` modal.
- If a resource is linked: shows the resource name + a `Unlink` ghost button and a `→ View` link that navigates to the resource fields manager (same Contract tab section, expanded).
- No modal round-trip for linking an existing resource.

- `[x]` **`ResourceLinker` component** — Replaces the static paragraph in `ContractView.tsx`. Uses a `Combobox` (shadcn) populated by `useResourceList(projectId)`. On selection fires `useLinkResource(endpointId, resourceId)` mutation.
- `[x]` **`useLinkResource` mutation** — `PATCH /api/projects/{project}/endpoints/{endpoint}` with `{ resource_id }`. Invalidates endpoint cache. No new backend endpoint required — `EndpointController::update` already accepts `resource_id`.
- `[x]` **`useUnlinkResource` mutation** — Same PATCH with `{ resource_id: null }`. Triggers `AlertDialog` confirmation: "Unlink resource? Drift detection will be disabled for this endpoint."
- `[x]` **Remove the static paragraph** — Delete the "Edit the endpoint to link a resource." text from `ContractView.tsx` once the linker is in place.

---

#### 1c. Request DTO Field in New Endpoint Modal

**Current state:** The `New Endpoint` modal lets you assign a Response Resource (`resource_id`) at creation time, but there is no field for the Request Schema (DTO). To add a request schema you must create the endpoint first, switch to its Contract tab, and use the DTO section there. The asymmetry is confusing — why can you set one contract half at creation but not the other?

**Target state:** The `New Endpoint` modal gains a second contract field: `Request Schema (DTO) (optional)` with a `Select or create…` combobox that lists existing DTOs for the project + a `+ Create new…` option. The modal already scrolls, so adding one more field does not require a layout change.

**Naming note:** The existing `Resource schema` label in the modal is misleading — it sounds like a request schema. Rename it to `Response Resource` to match the Contract tab label and eliminate the ambiguity.

- `[x]` **Rename "Resource schema" → "Response Resource"** in `EndpointFormModal.tsx` and any associated i18n or aria labels.
- `[x]` **Add `request_schema_id` field** to the `New Endpoint` modal — same `Select or create…` combobox pattern. Populated by a `useDTOList(projectId)` query. `+ Create new…` opens `New DTO` modal inline.
- `[x]` **Backend `endpoints.request_schema_id`** — Verify `EndpointController::store` already accepts and persists `request_schema_id` from the request body. If not, add it to the validation rules and update `EndpointService::create`.
- `[x]` **`useDTOList(projectId)` query** — If this query does not already exist as a standalone hook, extract it from the Contract tab's data loading.

---

#### 1d. "Load into Run" from History

**Current state:** The History tab expands each row to show the full saved request (method, URL, headers, body) and the full response. But there is no action to replay it — the history is read-only. To resend a historical request the user must manually re-type or re-paste values into the Run tab.

**Target state:** Expanded history rows show a `↑ Load into Run` ghost button (top-right of the REQUEST section). Clicking it:
1. Sets the Run tab's URL field to the historical URL.
2. Restores the body mode (form vs raw) and body content.
3. Restores any headers that were set on that request (excluding inherited project headers to avoid duplication).
4. Switches the view to the Run tab.
5. Does **not** auto-send — the user reviews and sends manually.

- `[x]` **`↑ Load into Run` button** in `HistoryEntry` expanded view. Ghost style, `ArrowUpFromLine` lucide icon.
- `[x]` **`useRequestStore` setter** — A `loadFromHistory(entry: HistoryEntry)` action that populates the endpoint's in-memory request state (URL override, body mode, body content, extra headers) without persisting to the backend.
- `[x]` **Switch to Run tab** after load — Call the tab view setter to switch the active view mode to `run`.
- `[x]` **Scope:** Load only works for the endpoint whose History tab is open. Cross-endpoint loads are out of scope.

---

#### 1e. "Save as Example" from History + Example Request Preview

Two related fixes addressed together because they share the same data shape.

**Current state (history):** Expanded history rows show full request + response but have no "Save as Example" action. The user must re-run the request and use the Run tab's CTA.

**Current state (examples):** Expanding an example in the Examples tab shows "RESPONSE PREVIEW" only. The saved request body, headers, and URL are not displayed. This makes examples useless as documentation of *what was sent*.

**Target state (history):** Expanded history rows gain a `Save as Example` ghost button in the RESPONSE section header (same position as in the Run tab). Opens the existing `SaveAsExampleModal` pre-populated with the history entry's request and response.

**Target state (examples):** Example detail view gets two sections, not one:
```
REQUEST
  POST  http://localhost:8010/api/auth/login
  Content-Type: application/json
  { "email": "...", "password": "...", "device_name": "..." }

RESPONSE PREVIEW  ·  200 OK
  { "user": { ... }, "token": "..." }
```
The REQUEST section is collapsible. Response section remains as-is.

- `[x]` **`Save as Example` in history rows** — `SaveAsExampleModal` call from `HistoryEntry` component. Pass `{ request: entry.request, response: entry.response }` directly — no re-execution needed.
- `[x]` **Verify `examples` table stores request body + headers** — Check the `Example` model and `ExampleService::create`. If `request_body` and `request_headers` are already persisted (they should be from Phase 4), no backend change is needed.
- `[x]` **REQUEST section in `ExampleManager`** — Add a collapsible REQUEST block above the existing RESPONSE PREVIEW. Shows method + resolved URL + headers (excluding inherited project headers) + body. Uses the same `JsonTreeNode` component as the response tree for JSON bodies, plain `<pre>` for raw text.
- `[x]` **Fix the "0" icon rendering bug** — In the Examples tab list, each row begins with the text "0" instead of an icon. Debug `ExampleManager.tsx` — likely a `{count}` or icon component that is rendering its fallback text node. Fix the icon reference.

---

### 2. Feedback & State Signals

Silent operations destroy user confidence. These items ensure every action the user takes is acknowledged.

---

#### 2a. Success Toasts — System-Wide Rollout

**Current state:** Zero toast notifications exist for mutating actions. Saving an example, creating a resource, linking a resource, adding a variable, saving a DTO description, renaming an environment — all are silent. Users cannot tell success from a silent network failure.

**Implementation:** Use the shadcn `Sonner` toast (or the existing `useToast` if already wired in Phase 4/5). Every mutation's `onSuccess` callback fires a toast. Keep them terse: `"Example saved"`, `"Resource created"`, `"Variable saved"`, `"Environment added"`.

Toasts that should exist:

| Action | Toast text |
|:--|:--|
| Save as Example (success) | `Example saved` |
| Create Resource | `Resource created` |
| Link Resource to endpoint | `Resource linked` |
| Unlink Resource | `Resource unlinked` |
| Create/Update DTO description | `Schema saved` |
| Add DTO field | `Field added` |
| Delete DTO field | `Field deleted` |
| Add environment variable | `Variable saved` |
| Delete environment variable | `Variable removed` |
| Add environment | `Environment added` |
| Delete environment | `Environment deleted` |
| Rename environment | `Environment renamed` |
| Regenerate token (profile) | `New token generated — save it now` |
| Update profile name | `Profile updated` |
| Change password | `Password changed` |
| Import collection (success) | `Imported {n} endpoints into "{project}"` |

- `[x]` **Wire `Sonner` (or existing toast) to all mutations listed above** — Audit every `useMutation` call in `frontend/src/features/*/queries/` and `frontend/src/features/auth/`. Add `onSuccess` toast calls where missing.
- `[x]` **Regenerate token toast** — Special case: use a `sonner.info()` with a longer duration (6s) because losing the old token is irreversible.
- `[x]` **Error toasts** — Any mutation `onError` with a network-level failure (not a 422 — those show inline) fires a toast showing the actual HTTP status code and the full `payload.message` from the API response (e.g. `"500 — Server error"`). Field-level `errors` appear as the toast description. Non-ApiError failures show the raw JS error message.

---

#### 2b. Clarify and Fix the Tab "Unsaved" Dot

**Current state:** A blue dot `●` appears on an endpoint tab after you execute a request and fill in body values. It persists indefinitely and has no tooltip. Users cannot tell what it means, how to resolve it, or whether it matters.

**Investigation first:** Read `useWorkspaceStore` / `WorkspacePage.tsx` to determine exactly what condition sets the dirty flag. The dot likely fires when the in-memory request state (body, headers) diverges from what was last persisted to the backend — but endpoint request bodies are *not* persisted to the backend (they are ephemeral per-tab state). If so, the dot is semantically wrong.

**Decision tree:**
- If the dot tracks unsaved endpoint *definition* changes (name, method, path, auth) → keep it, add a tooltip `"Unsaved changes to endpoint definition"` and a keyboard shortcut to save.
- If the dot tracks ephemeral in-memory request state (body values, header values) → **remove the dot**. These are transient and should never imply "you have unsaved work".
- If the dot is ambiguous (tracks both) → split into two signals: a definition-level save button (like VS Code's dot) and no indicator for body state.

- `[x]` **Investigate the dirty flag** — Read the store logic and determine what sets it.
- `[x]` **Implement the decision** — Either add a descriptive tooltip + clear action, or remove the dot for ephemeral state.
- `[x]` **If kept:** add `title="Unsaved changes — click to save"` to the dot itself or the tab. Add a keyboard shortcut `⌘S` / `Ctrl+S` that saves the endpoint definition.

---

#### 2c. Variable Resolved State — Real-Time Chip Rendering

**Current state:** When a variable like `{{base_url}}` is defined in the active environment, the URL bar chip loses its amber highlight after the user edits and escapes the field. The chip only restores correctly after a new request is sent. The chip rendering is tied to request execution state instead of variable resolution state.

**Target state:** The chip color is reactive to the variable store. `{{base_url}}` renders amber when unresolved (no matching variable in the active environment or global/project scope) and renders with a neutral or green tint when resolved. This re-evaluates on: environment change, variable add/edit/delete, tab change, and URL field blur.

- `[x]` **`VariableInput` / URL chip renderer** — `ChipSpan` in `URLBar.tsx` derives `isResolved` from existing `suggestions` + `sessionOverrides`; applies amber classes when unresolved, emerald when resolved.
- `[x]` **`useIsVariableResolved(key, projectId)` selector** — No separate hook needed: `useAllVariableSuggestions()` is already reactive across all scopes. `isResolved = hasOverride || suggestion !== undefined`.
- `[x]` **Test:** add a variable → chip goes green. No variable → chip is amber. No request needed.

---

#### 2d. Suppress "No resource linked" Banner from Run Tab

**Current state:** The amber warning `⚠ No resource linked — contract validation unavailable` appears as a persistent banner in the Run tab for every endpoint that lacks a response resource. During early-stage development when most endpoints have no resource, this banner is constant noise and crowds the metadata bar.

**Target state:** The banner is only shown on the **Contract tab** (where it is actionable — the user is already in the right place to link a resource). On the Run tab, drift detection status is shown only *after* a request is sent, as part of the response display — not as a preemptive warning before the user has done anything.

- `[x]` **Remove the banner from `RequestPanel` / Run tab JSX.**
- `[x]` **Add drift status to response display** — After a response arrives and a resource IS linked, show a one-line `✓ Response matches contract` or `⚠ Drift detected: {n} field(s)` below the status bar. When no resource is linked, show nothing (the Contract tab handles it).
- `[x]` **Keep the banner on the Contract tab** — The RESPONSE RESOURCE section already shows a message; that is the correct location.

---

#### 2e. Backend Health Status Indicator

**Current state:** There is no visual signal in the app that the backend (Render free tier) or database (Aiven) is reachable. Cold starts can take up to 60 seconds with no feedback — the app just hangs silently.

**Target state:** A small `w-1.5 h-1.5 rounded-full` colored dot lives in TopBar Zone 2, after the Variables panel toggle. It starts red on page load. A single `GET /api/health` request fires immediately on mount with a 90-second timeout. Once the backend responds `200`, the dot turns green and polling stops. If the request fails or times out, the dot stays red and retries every 15 seconds automatically. Clicking the red dot triggers an immediate manual retry. A `title` tooltip shows one of: `"Backend online"`, `"Checking backend…"`, or `"Backend offline — click to retry"`.

The health endpoint (`GET /api/health`) is already implemented and requires no auth. No backend changes needed.

- `[x]` **`useServerHealth` hook** — `src/hooks/useServerHealth.ts`. TanStack Query, `queryKey: ['server-health']`, plain `fetch` with 90s `AbortController` timeout. `retry: false`. `refetchInterval` returns `15_000` while status ≠ `success`, `false` once green.
- `[x]` **Health dot in `TopBar.tsx`** — Zone 2, after Variables button. `bg-green-400` on success, `bg-red-500` on pending/error. Click calls `refetch()`.

---

#### 2f. Cold-Start Status Panel

**Context:** The app is hosted on Render free tier (backend cold start ~60 s) and Aiven free tier (MySQL cold start ~5 min). All users are developers on a closed testing team — verbose internal status is acceptable and preferred over silent loading. The existing health dot (2e) turns green once the backend responds, but gives no feedback about the two-stage wake-up sequence or how long to expect to wait.

**Target state:** When the health dot is red (backend not yet up) or amber (backend up, DB not yet up), clicking it — or having it auto-open on first load if not healthy — shows a `ColdStartPanel` popover attached to the TopBar dot. The panel:

- Shows two rows, one per service:
  - **Backend** (Render) — spinner → green check once `/api/health` responds
  - **Database** (Aiven MySQL) — spinner → green check once health response includes `"db": "ok"`
- Shows elapsed time since page load (ticks every second via `setInterval`)
- Shows a fixed expected-wait hint per service: `~60 s` for backend, `~5 min` for database
- Includes a scrollable `<pre>` log area (max 8 lines, monospace, muted) that appends timestamped internal probe entries: e.g. `[00:03] Probing backend…`, `[01:02] Backend online`, `[01:02] Probing database…`, `[04:55] Database online`
- Auto-closes (and collapses back to the green dot) once both services are confirmed online
- Has a manual `×` close button so it can be dismissed early

**Dot colour semantics (extends 2e):**
- `bg-red-500` — backend not yet responding
- `bg-amber-400` — backend up, DB not yet up
- `bg-green-400` — both online

**Backend change (minimal):** Enhance `GET /api/health` response to include a `db` field:
```json
{ "status": "ok", "db": "ok", "timestamp": "…" }
```
If the DB connection fails, respond `200` with `"db": "error"` (not `500` — the backend is up, only the DB is lagging). This avoids masking the backend-online event behind a DB failure.

- `[x]` **Enhance `GET /api/health`** — add a `DB::connection()->getPdo()` check wrapped in try/catch. Return `{ status, db: "ok"|"error", timestamp }`. Still always `200`.
- `[x]` **Update `useServerHealth` hook** — parse `db` field from response. Expose `backendOnline: boolean` and `dbOnline: boolean` separately. `staleTime: Infinity` once both are true; `refetchInterval: 8_000` while either is false.
- `[x]` **Amber dot state in `TopBar.tsx`** — `bg-amber-400` when `backendOnline && !dbOnline`.
- `[x]` **`ColdStartPanel` component** — `frontend/src/components/ColdStartPanel.tsx`. Popover anchored to the health dot. Two service rows, elapsed timer, log area. Auto-open when health is not fully green on mount. Auto-close when both are green (500 ms delay for UX). Manual `×` dismiss.
- `[x]` **Log accumulation** — pure `useState<string[]>` in the hook or panel. Append entries as state transitions occur: probe sent, backend online, db online. Format: `[MM:SS] message`.

---

### 3. Onboarding & Access Polish

---

#### 3a. Gate the Register Route — Add Onboarding Copy to Login

**Current state:** The `/register` route is publicly accessible. A user who discovers or is sent the URL fills in all four fields (Name, Email, Password, Confirm) and clicks "Create account" — only then does the form return "Registration is closed." The wasted effort damages trust.

**Target state:**
1. Add a single line below the Sign In button on the login page: *"Don't have an account? Contact your admin."* — plain muted text, no link. This is visible to all users and sets expectations without exposing `/register`.
2. In `RegisterPage.tsx`, show the "Registration is closed." message **immediately on page load** (before any form interaction) when `VITE_REGISTRATION_ENABLED !== 'true'`. The form fields are rendered but disabled, and a banner at the top explains: `"Account registration is by invitation only. Ask your admin to create your account at /admin/users."` Alternatively, redirect immediately to `/login?notice=registration-closed` and show the message as a banner there.

- `[x]` **Login page copy** — Add `<p class="text-xs text-muted-foreground/60 text-center mt-3">Don't have an account? Contact your admin.</p>` below the Sign In button in `LoginPage.tsx`.
- `[x]` **Register page early gate** — Check `import.meta.env.VITE_REGISTRATION_ENABLED` in `RegisterPage.tsx` on mount. If false (or absent), redirect to `/login` with a query param or show a locked state immediately. Do not wait for form submission.

---

#### 3b. Profile Page — Add Copy Token Button

**Current state:** The ACCESS TOKEN section of `/profile` shows a masked token, a reveal (eye) button, and a Regenerate button. There is no copy button. To copy the token a user must: click reveal → manually select the text → Ctrl+C.

**Target state:** A `Copy` icon button (`lucide-react: Copy`) sits between the masked input and the eye button. Clicking it copies the full token value to the clipboard (without revealing it visually). Shows a `Check` icon for 1.5s as confirmation.

- `[x]` **Copy button in `ProfilePage.tsx`** — `navigator.clipboard.writeText(token)`. Transient `copied` state via `useState<boolean>`. Use `Copy` / `Check` icons from lucide-react. Add `title="Copy token"` for accessibility.

---

#### 3c. Import — Pre-Dialog with Format Guidance

**Current state:** Clicking "Import Collection" in the TopBar immediately triggers the native OS file picker. Users don't know what format is expected, what versions are supported, or what will happen to their existing data.

**Target state:** Clicking "Import Collection" opens a small `ImportEntrypointDialog` first:
- Title: "Import a Postman Collection"
- A drag-and-drop zone (dashed border, `Upload` icon, "Drop a .json file here")
- A "Browse files" button that triggers the file picker
- One-line note: "Supports Postman Collection v2.0 and v2.1. Existing endpoints are never overwritten."
- A `Cancel` button

After file selection, the existing `ImportPreviewDialog` opens as-is. The entrypoint dialog is dismissed.

- `[x]` **`ImportEntrypointDialog` component** at `frontend/src/features/request/components/ImportEntrypointDialog.tsx`. Uses native HTML5 drag events + plain `<input type="file" accept=".json">` with a styled drop zone.
- `[x]` **Replace direct `<input type="file">` trigger** in `TopBar.tsx` with a button that opens `ImportEntrypointDialog`.
- `[x]` **Drag-and-drop:** `onDrop` handler accepts `.json` files only, calls `onFileSelected` which feeds the existing `ImportPreviewDialog` flow.

---

### 4. UI Micro-Bug Fixes

Small bugs that look unprofessional and erode trust.

---

#### 4a. Variable Value Field — Overflow Fix

**Current state:** Long variable values (e.g. `http://localhost:8010/api/`) wrap across 3 visual lines inside the narrow environment variable panel input, making it look broken.

**Fix:** The variable value `<input>` should have `overflow: hidden; text-overflow: ellipsis; white-space: nowrap` when not focused. On focus, expand to show the full value (either via `overflow: visible` or by rendering a wider popover input). This is purely CSS — no logic change.

- `[x]` **Add `truncate` class (Tailwind) to the variable value input in `EnvironmentVariableRow.tsx`** when the input is not focused. Remove truncation on focus via `onFocus`/`onBlur` class toggle or a `data-focused` attribute.

---

#### 4b. Headers Tab — "proj" Badge Truncation

**Current state:** Inherited project headers in the Headers tab show a truncated `proj` label on the right side, cut off by the panel width. The full label is unreadable.

**Fix:** The badge should read `project` (full word) but use `text-[10px]` and `truncate` to handle narrow widths gracefully, or use an abbreviated `P` with a tooltip. Confirm the badge width is constrained by a parent flex container and give it `shrink-0` so it doesn't collapse.

- `[x]` **Investigate the `proj` badge in `HeadersEditor.tsx`** — find the element, confirm its max-width, add `shrink-0` and a `title="Inherited from project"` tooltip. Change label text to `project` if space allows, or `P` with tooltip if not.

---

#### 4c. Response History — Add Copy Button to Expanded Row

**Current state:** Expanded history rows show the full response body as raw text, but there is no copy button. Users cannot copy a historical response body without manually selecting it.

**Fix:** Add a `Copy` icon button to the RESPONSE section header of the expanded history row — same pattern as the copy button in the Run tab's response display.

- `[x]` **Copy button in `HistoryEntry` expanded view** — Mirror the existing `CopyResponseButton` component (or inline a `navigator.clipboard.writeText` call). Positioned top-right of the RESPONSE section.

---

### 5. Quality-of-Life Additions

Improvements beyond bug-fixes that meaningfully raise the tool's daily-use value. Ordered by implementation cost vs user impact.

---

#### 5a. Endpoint Search / Filter in Sidebar

**Current state:** Finding a specific endpoint requires manually scanning folders. With 20+ endpoints across multiple folders this becomes slow.

**Target state:** A small search input appears below the ENDPOINTS section header (toggle via a `Search` icon button next to the `+` buttons, or always visible). Typing filters the visible endpoint rows in real-time across all folders (folders auto-expand to show matching children). Clearing the input restores the original tree.

- `[x]` **Search toggle button** (`Search` lucide icon) in the `EndpointPanel` header row.
- `[x]` **`endpointFilter` state** in `useWorkspaceStore` or local `useState` in `EndpointPanel`.
- `[x]` **Filter logic** — case-insensitive match on `endpoint.name` and `endpoint.path`. Folders with no matching children are hidden. Folders with matching children auto-expand.
- `[x]` **Clear on Escape** when the search input is focused.

---

#### 5b. "Save as Request Schema" from Form Body

**Current state:** The Form body editor lets you type keys and values. But the DTO schema must be defined separately in the Contract tab. If you've already typed all the keys in the body form, you have to re-enter them in the Contract tab.

**Target state:** When the Body tab is in Form mode and has at least one key-value row, show a `Save as Request Schema` ghost button below the row list (next to `+ Add Row`). Clicking it:
1. Opens a simple dialog: "Create Request Schema" with a name pre-filled (`{EndpointName}DTO`) and a preview list of the keys that will become fields.
2. On confirm: creates the DTO with those fields and links it to the endpoint. Switches to the Contract tab.

- `[x]` **`Save as Request Schema` button** in `FormBodyEditor.tsx` — shown only when `rows.length > 0` and `endpoint.request_schema_id === null`.
- `[x]` **`CreateDTOFromBodyDialog`** — name input + field preview list. On confirm: calls `useCreateDTO` mutation with the inferred fields, then links it via PATCH endpoint. Invalidate endpoint cache. Navigate to Contract tab.
- `[x]` **Type inference** — Reuse the `inferJsonTypes` utility from §1a but applied to form row values instead of a parsed JSON body.

---

#### 5c. "Duplicate Endpoint" Action

**Current state:** Creating variations of an endpoint (e.g. a GET and a POST to the same path, or the same endpoint in two folders) requires going through the full creation modal from scratch.

**Target state:** The endpoint row's hover-reveal actions gain a `Duplicate` button (stacked icon, between Edit and Delete). Clicking it creates a copy of the endpoint — same method, path, name (suffixed ` (copy)`), DTO, resource, and folder. No confirmation dialog. Opens the copy in a new tab immediately.

- `[x]` **`Duplicate` button in `EndpointRow.tsx`** — `Copy` lucide icon. Confirm aria-label: `"Duplicate {name}"`.
- `[x]` **`POST /api/projects/{project}/endpoints/{endpoint}/duplicate` endpoint** — or handle client-side by POSTing to `endpoints` with the source endpoint's data. Backend: `EndpointService::duplicate(Endpoint $source): Endpoint` — copies all fields, appends ` (copy)` to the name.
- `[x]` **Open the duplicate in a new tab** on success — call `useWorkspaceStore.openTab(newEndpointId)`.

---

#### 5d. Keyboard Shortcut Reference Dialog

Phase 5.5 documented `Cmd/Ctrl+Enter` to send. As more shortcuts accumulate they become undiscoverable.

**Target state:** A `?` keyboard shortcut (or a `Keyboard` icon button in the TopBar Zone 2) opens a `ShortcutsDialog`. It shows a two-column table: Action → Shortcut. Only shortcuts that are actually implemented appear. No aspirational entries.

| Action | Mac | Windows / Linux |
|:--|:--|:--|
| Send request | ⌘↵ | Ctrl+↵ |
| Copy response body | ⌘⇧C | Ctrl+Shift+C |
| Save endpoint definition | ⌘S | Ctrl+S |
| Close active tab | ⌘W | Ctrl+W |
| Search endpoints | ⌘K | Ctrl+K |
| Toggle variables panel | ⌘⇧V | Ctrl+Shift+V |
| Toggle theme | — | — |

- `[x]` **`ShortcutsDialog` component** at `frontend/src/components/ShortcutsDialog.tsx`.
- `[x]` **Global `?` keydown listener** — fires only when focus is not inside an input, textarea, or contenteditable.
- `[x]` **`Keyboard` icon button** in TopBar Zone 2 (rightmost before the separator). Same style as Import, Theme, Variables buttons.
- `[x]` **Only list shortcuts that are wired at time of shipping.** Update this table as shortcuts are added.

---

#### 5e. Ctrl+W / Cmd+W to Close Active Tab

**Current state:** Closing a tab requires clicking the `×` button with the mouse. Developer reflex is `Cmd+W`.

- `[x]` **Global keydown listener** for `(e.metaKey || e.ctrlKey) && e.key === 'w'` — `e.preventDefault()` (to block browser tab close in web mode) and close the currently active workspace tab.
- `[x]` **Guard:** if only one tab is open, do nothing (or close and show the empty workspace home state).
- `[x]` **Note for Electron:** `Cmd+W` closes the window in Electron by default. Override this in `electron/main.js` to instead send an IPC message `close-active-tab` to the renderer, which the React layer handles.

---

#### 5f. Endpoint Tab: Persist State Across Page Reload

**Current state:** Open tabs are lost on page refresh. The user must re-open every endpoint they were working on.

**Target state:** The list of open tab IDs (and the active tab ID) is persisted to `localStorage` via the existing Zustand `persist` middleware. On startup, the workspace reopens these tabs (fetching endpoint data from the API). The active tab is restored.

- `[x]` **Persist `openTabs` and `activeTabId`** — uses the same manual `localStorage` pattern as `theme`/`sidebarWidth`/`activeEnvironmentId` (keys `postboy:open-tabs`, `postboy:active-tab-id`). Zustand `persist` middleware was not used — the store does not use it.
- `[x]` **Stale tab recovery** — If a persisted tab's endpoint ID no longer exists (was deleted), silently remove it from the restored list instead of crashing.
- `[x]` **Per-project scope** — Tabs belong to a project. Only restore tabs whose project is still accessible to the user. On project delete, clear that project's tabs from persisted state.

---

#### 5g. Response Body: Collapsible Section and Minimum Height

**Current state:** When the request body form has many rows (3+ variables), the response area is pushed almost off screen, requiring the user to scroll down just to see `200 OK`. The response section has no minimum height guarantee.

**Target state:** The request/response pane uses a vertical splitter. The response section has a `min-height` of `200px` so it is always partially visible. The splitter is draggable (similar to the existing sidebar resize separator). The split position is persisted to `localStorage`.

- `[x]` **Vertical splitter between request and response sections** in `RequestPanel.tsx` — use the same resizable separator pattern already used for the sidebar.
- `[x]` **`min-height: 200px`** on the response pane regardless of splitter position.
- `[x]` **Persist split position** to `localStorage` under key `postboy:request-response-split`.

---

## 🚧 Scope Boundaries

**In Scope:**
- All items in §1–§5 above
- Frontend-only changes unless a backend change is explicitly called out (§1a, §1c, §1d, §5c)
- Backend changes are limited to: `useCreateResourceWithFields`, `useLinkResource`, `EndpointService::duplicate`, DTO creation from body schema

**Out of Scope (Phase 6+):**
- QA & Concurrency Tooling (scenario suites, batch dispatchers, assertion engine)
- Realtime collaboration / multi-user presence
- Offline-first / local database sync
- OAuth2 / SSO
- Full-text search across all projects (§5a is sidebar-scoped only)
- Webhooks or API integrations
- Plugin system

---

## 🎯 Phase 5.6 Definition of Done

**Workflow Gaps**
- `[x]` After a `200 OK` response, "→ Extract as Resource" appears and creates a resource with selected fields in one flow; resource is immediately linked to the endpoint
- `[x]` Contract tab RESPONSE RESOURCE section has a live resource-selector combobox; selecting an existing resource links it without opening the endpoint edit modal
- `[x]` New Endpoint modal has a "Response Resource" dropdown (renamed from "Resource schema") and a "Request Schema (DTO)" dropdown
- `[x]` History rows have a `↑ Load into Run` button that restores request state and switches to the Run tab
- `[x]` History rows have a `Save as Example` button
- `[x]` Example detail view shows REQUEST section (method, URL, headers, body) above the existing RESPONSE PREVIEW
- `[x]` The "0" prefix bug on example list rows is fixed

**Feedback & State**
- `[x]` Every mutation in the system fires a success toast; every network-error mutation fires an error toast
- `[x]` TopBar shows a red/green health dot; red on load, turns green once `GET /api/health` returns 200; stops polling on success; click retries when red
- `[x]` Health dot has three states (red / amber / green) mapping to backend-down / db-down / all-online; clicking while unhealthy opens `ColdStartPanel` with per-service status rows, elapsed timer, and a timestamped probe log; panel auto-closes when fully online
- `[x]` The tab dirty dot has a clear definition with a tooltip, or is removed for ephemeral state — decision documented in this section
- `[x]` `{{variable}}` chips in the URL bar re-evaluate color in real-time on variable add/edit/delete/environment-switch without requiring a request send
- `[x]` "No resource linked" banner does not appear on the Run tab; appears only on the Contract tab

**Onboarding & Access**
- `[x]` Login page shows "Don't have an account? Contact your admin." below the Sign In button
- `[x]` Navigating to `/register` when `VITE_REGISTRATION_ENABLED` is false shows a locked state or redirect immediately — no form-then-reject flow
- `[x]` Profile page ACCESS TOKEN section has a copy button; clicking it copies without revealing; Check icon confirms for 1.5s
- `[x]` Import Collection button opens a pre-dialog with a drag-and-drop zone and format note before triggering the file picker

**Micro-Bugs**
- `[x]` Variable value inputs do not visually wrap long URLs; they truncate with ellipsis and expand on focus
- `[x]` "proj" / "project" badge in Headers tab is readable and has a tooltip
- `[x]` Expanded history rows have a copy button for the response body

**Quality-of-Life**
- `[x]` Endpoint search in sidebar filters across all folders in real-time; Escape clears
- `[x]` "Save as Request Schema" button appears in Form body mode; creates DTO from typed keys
- `[x]` "Duplicate Endpoint" action available on hover; opens copy in new tab
- `[x]` `?` key or TopBar button opens ShortcutsDialog with current implemented shortcuts only
- `[x]` `Cmd/Ctrl+W` closes active tab (Electron: overrides window close)
- `[x]` Open tabs survive page refresh; deleted endpoints are silently pruned from restored state
- `[x]` Request/response pane has a draggable vertical splitter with `min-height: 200px` on the response area; position persists to localStorage

**Code quality**
- `[x]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit`
- `[x]` Backend test suite: no regressions; new endpoints covered at 4-tier coverage
- `[x]` `ExtractResourceDialog`, `ResourceLinker`, `ImportEntrypointDialog`, `ShortcutsDialog` each have at least a smoke test (renders, closes)
