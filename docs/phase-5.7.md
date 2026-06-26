# Phase 5.7 — Request Power Tools & UX Correctness

## Milestone Goal

Phase 5.7 resolves every critical and high-friction issue surfaced by a live Playwright audit of all core user journeys (June 2026) and adds cURL as a first-class citizen of the request workflow. The phase has two tracks that run in parallel:

**Track A — Correctness:** Four workflow-breaking bugs (no Params tab, no Auth tab, broken example capture, environment selection resets) that currently block real API work. These are not polish — they are missing table-stakes functionality.

**Track B — cURL Integration:** Three complementary features that treat cURL as a universal import/export format. Paste a cURL command to instantly populate and fire a request. View the cURL equivalent of any endpoint at any time. Edit the cURL command directly and have the form sync back. Together these three make Postboy speak the same language as every terminal, blog post, and API documentation page on the internet.

When Phase 5.7 closes: every real-world REST API workflow (query params, Bearer auth, cURL import from docs, multi-environment base URLs) is supported without workarounds. No dead ends, no mislabeled tabs, no data that lies.

---

## 🛑 Critical Phase Gate Rule

Phase 5.6 must be fully completed and verified before Phase 5.7 work begins.

---

## 🎯 Phase 5.7 Deliverables

---

### 1. Track A — Critical Workflow Fixes

These four items are genuine blockers surfaced in the Phase 5.6 post-launch audit. They are not cosmetic. Each one causes a specific class of API work to fail or produce incorrect results.

---

#### 1a. Params Tab

**Current state:** The request panel tabs are Headers / Body / Scripts. There is no Params tab. Adding query parameters requires manually appending `?key=value` to the URL string. This bypasses variable substitution, is error-prone, and makes batch-editing params impossible.

**Target state:** A **Params** tab appears between the URL bar and the Headers tab as the leftmost request section tab. Its content is a key/value/description grid identical to the Headers editor pattern already in place. Checking or unchecking a param row includes or excludes it from the request. Typed params are reflected in the URL bar in real-time (appended as `?key=value&key2=value2` after the path). Editing the URL bar directly (manually typing `?k=v`) parses the query string and populates the Params tab rows.

- `[x]` **`ParamsEditor` component** — `frontend/src/features/request/components/ParamsEditor.tsx`. Same three-column pattern as `HeadersEditor`: checkbox · key input · value input. Value field supports `{{variable}}` chips via the existing `VariableChipInput` component.
- `[x]` **URL ↔ Params sync** — Bidirectional: typing in URL bar parses `?` portion into rows; editing rows serializes back into the URL bar. Use a `useParamsSync` hook that holds a single source of truth and derives both representations.
- `[x]` **Params count badge** — Tab label shows `Params (3)` when active rows > 0, same pattern as `Headers (2)` in the response section.
- `[x]` **Persistence** — Param rows are part of endpoint state persisted to the backend via the existing `PATCH /api/projects/{project}/endpoints/{endpoint}` mechanism (stored in `query_params` JSON column). Frontend-only ephemeral state is fine for the first pass if backend column doesn't exist yet; document the gap.

---

#### 1b. Auth Tab in Run View

**Current state:** Authentication is configured only through the New/Edit Endpoint modal. The info bar at the top of the Run view shows "AUTHENTICATION: None / Public" as static read-only text. There is no way to quickly set a Bearer token or switch auth method without leaving the Run view. This makes testing authenticated APIs across environments (different tokens per env) require constant modal round-trips.

**Target state:** An **Auth** tab is added to the request section, after Scripts. Its content adapts based on the selected auth type:

- **None** — one-liner: "No authentication. Requests are sent without credentials."
- **Inherit** — shows the inherited auth type resolved from the project and explains where it comes from.
- **Bearer Token** — a single full-width text input labeled "Token". Supports `{{variable}}` chips (e.g. `{{access_token}}`). Automatically appends `Authorization: Bearer <value>` to the request headers (visible in the Headers tab as a read-only inherited row).
- **Basic Auth** — Username + Password inputs. Automatically encodes and appends `Authorization: Basic <base64>`.
- **API Key** — Key name input + Value input + Location toggle (Header / Query). Appends accordingly.

An auth type selector (dropdown or segmented control) sits at the top of the Auth tab panel.

**Persistence semantics:** Changes made in the Auth tab modify the *endpoint's saved auth configuration* (same as the modal). This is not ephemeral — it saves to the backend. A "Save" button appears when the auth config has changed, matching the existing endpoint dirty-state pattern.

- `[x]` **Auth tab** added to `tablist "Request sections"` in `RequestPanel.tsx`. Positioned after Scripts.
- `[x]` **`AuthPanel` component** — `frontend/src/features/request/components/AuthPanel.tsx`. Renders based on `endpoint.auth_type`. Dispatches `useUpdateEndpointAuth` mutation on Save.
- `[x]` **Auth type selector** — Dropdown options: None, Inherit, Bearer Token, Basic Auth, API Key. Changing type immediately switches the panel content.
- `[x]` **Inherited header row** — When Bearer or Basic auth is active, the resolved `Authorization` header appears in the Headers tab as a locked, read-only row labeled "auth" (same pattern as the existing "project" rows). Cannot be deleted from the Headers tab — only from the Auth tab.
- `[x]` **`useUpdateEndpointAuth` mutation** — `PATCH /api/projects/{project}/endpoints/{endpoint}` with `{ auth_type, auth_config }`. `auth_config` is a JSON blob: `{ token: "..." }` for Bearer, `{ username, password }` for Basic, `{ key, value, location }` for API Key.
- `[x]` **Auth type clickable in info bar** — The "AUTHENTICATION: None / Public" info bar chip is made clickable and navigates to the Auth tab. This closes the discoverability gap identified in the audit.

---

#### 1c. Fix Example Capture — Record Actual Executed State

**Current state:** Saving an example captures the endpoint's *last-saved definition* as the REQUEST section (method, URL template, body template), not the actual request that was fired. If you modify a request at runtime before sending (different URL, different body, different method) and then save an example, the example documents the wrong request while correctly recording the actual response. The example lies.

**Target state:** The `Save as Example` action captures a snapshot of the **executed request** from the last send: the resolved URL (variables substituted), the actual HTTP method used, the actual headers sent (including auth), and the actual request body sent. This snapshot is stored separately from the endpoint definition and is what the Example detail view shows in its REQUEST section.

- `[x]` **`lastExecutedRequest` state** in the endpoint run store — Set on every successful send (including errors). Shape: `{ method, resolvedUrl, headers: Record<string,string>, body: string | null, sentAt: ISO8601 }`.
- `[x]` **`SaveExampleDialog` reads from `lastExecutedRequest`** — Not from the endpoint definition. The preview in the dialog (if added) and the stored example both use this snapshot.
- `[x]` **Backend schema** — The `examples` table gains `request_method`, `request_url`, `request_headers` (JSON), `request_body` (text, nullable) columns if not already present. Migration required. Document in the example resource.
- `[x]` **Example detail view** — The REQUEST section displays the stored snapshot: resolved URL (no `{{}}` placeholders), actual method badge, actual headers list, actual body. Makes examples accurate documentation.
- `[x]` **History records already use executed state** — No change needed. Verify that History data is not regressed.

---

#### 1d. Persist Active Environment Across Navigation

**Current state:** Selecting "Environment 1" from the top-bar dropdown and then navigating to `/profile` and back to `/workspace` resets the active environment to "No Environment". The `activeEnvironmentId` is not surviving the navigation cycle despite being declared for `localStorage` persistence.

**Target state:** The active environment selection survives all navigation events within the app, page refreshes, and cross-tab opens of the same app. `{{variable}}` chips in the URL bar never silently lose their resolved value due to a navigation event.

- `[x]` **Diagnose hydration order** — The Zustand store likely initializes before the localStorage value is read, causing a race that defaults to `null`. Fix by ensuring `activeEnvironmentId` is read from `localStorage` synchronously before first render (use the same manual pattern as `theme` and `sidebarWidth`).
- `[x]` **Verify key** — Confirm `postboy:active-environment-id` is written on every `setActiveEnvironment` call and read on store init.
- `[x]` **Cross-project scoping** — If the active environment belongs to a project that is no longer accessible, silently fall back to "No Environment" rather than crashing.
- `[ ]` **Regression test** — E2E: select an environment, navigate to `/profile`, navigate back, assert the environment selector still shows the selected environment and `{{base_url}}` chips are green.

---

### 2. Track B — cURL Integration

cURL is the lingua franca of API documentation. Every API reference page, Stack Overflow answer, and backend log shows cURL. Postboy currently has no cURL relationship. Phase 5.7 adds three complementary surfaces that make cURL a first-class format.

---

#### 2a. Import / Run from cURL

**Current state:** There is no way to paste a cURL command into Postboy. Users must manually re-enter every header, body field, and auth value from a cURL they found in documentation or copied from their browser's DevTools.

**Target state:** A **"Paste cURL…"** entry point lives in two places:
1. The top-bar, as a `Terminal` icon button to the left of Import Collection.
2. The URL bar, as a small `>_` ghost button that appears when the URL field is empty.

Clicking either opens the **cURL Import Dialog**:

- A large monospace textarea (6 visible rows, auto-grows) with placeholder `curl -X POST 'https://...' -H '...' -d '...'`
- A **Parse** button (or auto-parse on paste with a 300ms debounce)
- A **preview panel** below the textarea that shows what was detected: Method, URL, headers list, body, auth type
- Two action buttons: **"Run Only"** (does not save; populates the current Run tab and fires immediately — or if no endpoint is open, fires as a one-off scratchpad) and **"Create Endpoint"** (opens the New Endpoint modal pre-populated with parsed values)
- A close / Cancel button

**Parser must handle:**

| cURL pattern | Extracted field |
|:--|:--|
| `-X POST` / `--request POST` | Method |
| `'https://...'` / `"https://..."` (first positional arg) | URL → split into base + path |
| `-H 'Authorization: Bearer xyz'` | Auth type: Bearer, token: xyz |
| `-H 'Authorization: Basic abc'` | Auth type: Basic, decoded username/password |
| `-H 'X-Api-Key: xyz'` | Header row |
| `-H 'Content-Type: application/json'` | Header row (informs body mode) |
| `-d '{"k":"v"}'` / `--data` / `--data-raw` / `--data-binary` | Body (Raw JSON if Content-Type is json; Form if urlencoded) |
| `--form 'key=value'` | Form body row (key/value) |
| `-u user:pass` / `--user user:pass` | Auth type: Basic |
| `?key=value` in URL | Params rows |
| `--compressed` / `-L` / `-v` / `-s` | Ignored silently |
| `-G --data-urlencode 'q=hello'` | Params row |

**"Run Only" flow:**
1. Parse the cURL.
2. If an endpoint tab is active: populate its Run tab ephemeral state (URL, method, headers, body, auth) — do not mutate the saved endpoint definition. Mark the tab dirty.
3. If no endpoint tab is active: open a **Scratchpad tab** (unnamed, unsaved, shows "Scratchpad" in the tab bar) and populate it.
4. Immediately fire the request (equivalent to clicking Send).
5. The response appears in the Run tab. The user can then "Save as Endpoint" from the Scratchpad tab if they want to persist it.

**"Create Endpoint" flow:**
1. Parse the cURL.
2. Open the New Endpoint modal with Method, Path, Description fields pre-filled.
3. After the endpoint is created, automatically open it in a tab and populate the Headers, Body, Params, and Auth tabs with the parsed values.
4. Fire the request.

- `[x]` **`parseCurl(raw: string): ParsedCurl` utility** — `frontend/src/lib/parseCurl.ts`. Pure function, no side effects. Returns `{ method, url, headers, body, bodyMode, params, authType, authConfig }`. Handles all patterns in the table above. Throws a typed `CurlParseError` for completely unparseable input.
- `[x]` **`CurlImportDialog` component** — `frontend/src/features/request/components/CurlImportDialog.tsx`. Textarea + debounced parse + preview + Run Only / Create Endpoint buttons.
- `[x]` **`Terminal` icon button in TopBar** — Between the existing Import and Theme buttons. Aria-label: "Import from cURL".
- `[x]` **`>_` ghost button in URL bar** — Rendered when `resolvedUrl === ''`. Hidden once a URL is typed.
- `[x]` **Scratchpad tab** — A tab type that is not backed by a saved endpoint. Has a "Save as Endpoint…" button that opens the New Endpoint modal pre-populated. Displayed in the tab bar with an italic label "Scratchpad". Only one Scratchpad tab allowed at a time.
- `[x]` **ShortcutsDialog** — Add `Ctrl+Shift+U` / `⌘⇧U` → "Import from cURL" to the shortcuts table.

---

#### 2b. View cURL for Current Endpoint

**Current state:** There is no way to get the cURL equivalent of an endpoint. Users who want to share a request or run it in a terminal must reconstruct it manually from the form.

**Target state:** A **"Copy as cURL"** button appears in the Run tab, positioned in the URL bar row to the left of the Send button. Clicking it:
1. Resolves all `{{variable}}` chips using the active environment.
2. Assembles a valid cURL command string reflecting: method, resolved URL, all enabled headers (including auth-derived header), body (if present), `--compressed` flag for non-GET.
3. Copies it to the clipboard.
4. The button icon switches to a `Check` icon for 1.5s (same pattern as the token copy button on the Profile page).

An **optional expanded view** is available via a dropdown arrow next to the button: clicking it opens a `CurlPreviewPanel` — a small read-only monospace block that renders the cURL command in place below the URL bar, with a Copy icon in the top right. The panel is dismissed by clicking elsewhere or pressing Escape.

**Output format:**
```
curl -X POST 'https://api.example.com/api/auth/login' \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -H 'Authorization: Bearer eyJ...' \
  -d '{"email":"test@example.com","password":"password"}'
```

Rules:
- GET requests omit `-X GET` (it is the default).
- Headers with `enabled = false` are omitted.
- `{{unresolved}}` variables that have no value in the active environment are left as `{{variable_name}}` literals with a comment `# WARNING: variable not resolved` appended.
- Body is omitted for GET/HEAD/OPTIONS.
- Multi-line format (with `\`) is used when header count ≥ 2.

- `[x]` **`buildCurl(endpoint, resolvedEnv): string` utility** — `frontend/src/lib/buildCurl.ts`. Pure function. Takes the endpoint definition + a flat `Record<string, string>` of resolved variable values. Returns the formatted cURL string.
- `[x]` **"Copy as cURL" button** — In `RequestPanel.tsx`, URL bar row, between the method selector group and the Send button. Uses `Terminal` icon. Tooltip: "Copy as cURL".
- `[x]` **`CurlPreviewPanel`** — Renders the cURL string in a `<pre>` block. Dismissible on click-outside or Escape. ChevronDown toggle button in URLBar opens/closes it below the execution row.
- `[x]` **ShortcutsDialog** — `Ctrl+Shift+C` / `⌘⇧C` → "Copy as cURL" already present in ShortcutsDialog.

---

#### 2c. Edit as cURL — Two-Way Sync

**Current state:** The URL bar and form fields are the only way to interact with a request. There is no raw-command editing mode.

**Target state:** The "Copy as cURL" button has a secondary action: **"Edit as cURL"** (accessible via the dropdown arrow next to the button, or via a keyboard shortcut `Ctrl+E` / `⌘E` when focus is in the URL bar). Activating it:

1. Collapses the URL bar + request tabs into a single large monospace textarea pre-populated with the current cURL command.
2. The textarea is fully editable. Changes are parsed in real-time (300ms debounce) and reflected back into the form state: URL bar updates, method dropdown updates, header rows update, body content updates, auth tab updates.
3. A green **"✓ Valid"** / red **"✗ Parse error: …"** indicator sits below the textarea in real-time.
4. Two buttons at the bottom: **"Apply & Exit"** (applies the current parsed state and returns to form view) and **"Cancel"** (discards changes and returns to form view with original state restored).
5. The request can be fired directly from this mode using `Ctrl+Enter` / `⌘↵` — the cURL is parsed and the request sent without requiring "Apply & Exit" first.

This mode is intentionally **not the default** — it is a power-user escape hatch, not the primary interaction model.

- `[x]` **`CurlEditMode` component** — `frontend/src/features/request/components/CurlEditMode.tsx`. Renders the textarea, parse indicator, and Apply/Cancel buttons. Takes current endpoint state as initial value; emits a `ParsedCurl` diff on Apply.
- `[x]` **Toggle button** — Dropdown arrow on the "Copy as cURL" button opens a menu: `Copy as cURL` (default click action) / `Edit as cURL`. Selecting "Edit as cURL" activates `CurlEditMode`.
- `[x]` **Real-time parse feedback** — Calls `parseCurl()` on every keystroke (debounced 300ms). Shows `✓ Valid — GET https://api.example.com` or `✗ Unexpected token at position 42`.
- `[x]` **Apply & Exit** — Merges the `ParsedCurl` result into the endpoint's ephemeral run state (marks dirty; does not auto-save to the backend).
- `[x]` **`Ctrl+E` / `⌘E` shortcut** — Global listener, fires only when focus is in the URL bar or request section. Added to ShortcutsDialog.

---

### 3. UX Friction Fixes

Identified directly from the audit. Lower scope than Track A — mostly renames, visual corrections, and small interaction fixes.

---

#### 3a. Rename "Scripts" Tab to "Extractions"

**Current state:** The tab labeled "Scripts" contains a POST-REQUEST EXTRACTIONS rule builder. "Scripts" implies JavaScript pre/post-request hooks (the Postman model), which is not what this tab does.

**Fix:** Rename the tab label from "Scripts" to **"Extractions"**. Update the section header inside the panel from "POST-REQUEST EXTRACTIONS" to "Post-Request Extractions" (sentence case, consistent with other section headers). No functional change.

- `[x]` Tab label: `"Scripts"` → `"Extractions"` in `RequestPanel.tsx`.
- `[x]` Section header inside panel: update in `ExtractionRulesPanel.tsx` (or wherever the section header is rendered).

---

#### 3b. Variable Chip Color — Resolved vs Unresolved

**Current state:** `{{variable}}` chips in the URL bar show the same color regardless of whether the variable has a value in the active environment. An unresolved variable looks identical to a resolved one. The Phase 5.6 DOD stated this should work — audit confirms it does not.

**Fix:** The chip component must read from the active environment's resolved variable map on every render. Apply distinct color classes:
- **Resolved** (value exists in active env): `text-emerald-400 bg-emerald-950 border-emerald-800`
- **Unresolved** (key not found or active env is "No Environment"): `text-red-400 bg-red-950 border-red-800`

Tooltip on hover:
- Resolved: `base_url = http://localhost:8010/api/`
- Unresolved: `base_url is not defined in Environment 1` (or "No environment selected" if none is active)

Chips re-color in real-time when: environment is switched, a variable is added/edited/deleted in the Variables panel, or the URL bar content changes.

- `[x]` **`VariableChip` component** — Accepts the variable key. Reads resolved value from `useActiveEnvironmentVariables()` hook. Applies color class based on resolution status.
- `[x]` **Tooltip** — Use the existing shadcn `Tooltip` component. Show resolved value or "not defined" message.
- `[x]` **Re-evaluation trigger** — The chip's color is reactive to `useActiveEnvironmentVariables`. When the variables store changes, all mounted chips re-render automatically via React's reactivity model.

---

#### 3c. "New Environment…" in Top-Bar Dropdown

**Current state:** The environment selector dropdown lists existing environments + "No Environment". Creating a new environment requires navigating to the Variables panel → Environments tab → Add Environment — three hidden steps.

**Fix:** Add a **`+ New environment…`** option as the last item in the environment dropdown, separated by a divider. Selecting it opens the Variables panel and navigates it to the Environments tab, pre-focused on the Add Environment button.

- `[x]` **Dropdown option** — Rendered below a `<Separator />` in the environment `<select>` or combobox. Label: `+ New environment…`. Selecting it does not change `activeEnvironmentId`.
- `[x]` **Side effect** — Opens Variables panel (sets `variablesPanelOpen = true`), navigates to Environments tab (`variablesPanelTab = 'environments'`), triggers focus on the Add Environment button after a 150ms delay (allows panel animation to complete).

---

#### 3d. Base URL — First-Class Concept in Variables Panel

**Current state:** `base_url` is just a regular environment variable. New users who encounter `{{base_url}}` in the URL bar have no explanation of what it is or how to set it. The Variables panel doesn't distinguish it from any other variable.

**Fix:** In the Variables panel's **Project** tab, add a dedicated **Base URL** row at the very top of the panel, above the general variables list. It shows the `base_url` variable value for the currently active environment (or a placeholder if not set). Label: "Base URL" with a globe icon. Clicking it opens an inline edit field.

A small info icon with tooltip explains: "Set this value in each environment to define the root URL for all requests in this project."

This is purely a UI affordance — under the hood it reads/writes the `base_url` key in the active environment's variables list, exactly like a normal variable. No new backend concept required.

- `[x]` **`BaseUrlRow` component** — In the Project tab of `VariablesPanel`. Reads `base_url` from the active environment's variable map. Shows globe icon + "Base URL" label + current value (truncated). Click to inline-edit (same pattern as other variable rows).
- `[x]` **Info tooltip** — Explains the convention. Uses native `title` attribute on `Info` icon.
- `[x]` **Empty state** — When no active environment is selected: shows "Select an environment" link that switches to the Environments tab.

---

#### 3e. Auth Info Bar — Clickable to Switch to Auth Tab

**Current state:** "AUTHENTICATION: None / Public" in the info bar is static text. Clicking it does nothing.

**Fix:** Make the AUTHENTICATION chip in the info bar a clickable button that activates the Auth tab in the request section and scrolls it into view. Visual treatment: underline on hover + `cursor-pointer`. No separate modal required.

- `[x]` **Auth chip as button** — `onClick` sets `activeRequestTab = 'auth'` in the endpoint run store.

---

#### 3f. "Save as Example" — Success Toast

**Current state:** After saving an example, the modal closes silently. No success toast fires. Phase 5.6 DOD states every mutation must fire a success toast.

**Fix:** On successful `POST /api/.../examples`, fire a success toast: `"Example saved"` with a `BookOpen` icon.

- `[x]` **Toast in `useSaveExample` mutation** — `onSuccess` callback fires `toast.success("Example saved")`. Matches the existing toast pattern.

---

#### 3g. Fix "1" Prefix Bug on Example List Rows

**Current state:** Every example in the Examples tab shows "1" before its name. The Phase 5.6 audit fixed a "0" prefix bug; it was replaced by "1". The number has no label or tooltip.

**Fix:** Identify the source of the "1" rendering — it is likely a `list-style` CSS value on an `<ol>` or a leftover index render. Remove it. Example rows should show: `[method badge?] [name] [status code]` with no numeric prefix.

- `[x]` **Root cause** — Inspect `ExampleList.tsx`. The number is likely from an `<ol>` list-item marker or an accidental `index + 1` render in the row. Remove whichever is the cause.

---

#### 3h. JSON Validation in Raw Body Editor

**Current state:** Typing invalid JSON in the Raw body textarea gives no feedback. The user can send malformed JSON.

**Fix:** When Body mode is Raw and `Content-Type` header is `application/json` (either explicitly set or inherited from project headers): validate the body as JSON on every keystroke (debounced 300ms). If invalid:
- Show a small `⚠ Invalid JSON` label below the textarea (amber text, same sizing as a form error).
- Add an amber border to the textarea.
- The Send button remains enabled (don't block sends — the user may intentionally send bad JSON to test error handling).

- `[x]` **Validation in `RawBodyEditor`** — Validates on every render (synchronous JSON.parse is fast enough). On failure renders the warning label and adds amber border to the textarea.
- `[x]` **Condition** — Only active when `bodyMode === 'raw'` and effective Content-Type includes `application/json` (checked against draft headers).

---

#### 3i. "Delete Schema" — Add Confirmation Dialog

**Current state:** The "Delete Schema" button in the Contract tab fires immediately with no confirmation. Deleting the DTO schema is irreversible.

**Fix:** Wrap the delete action in a shadcn `AlertDialog`. Title: "Delete Request Schema?" Body: "This will permanently delete the schema and all its fields. This cannot be undone." Buttons: Cancel + "Delete" (destructive variant).

- `[x]` **`AlertDialog` wrapper** in `DTOManager.tsx` around the Delete Schema trigger.

---

### 4. Quality-of-Life Additions

---

#### 4a. Wire Remaining Keyboard Shortcuts

Three shortcuts listed in the Phase 5.6 DOD table were not wired at ship time. Wire them now.

| Action | Shortcut | Implementation |
|:--|:--|:--|
| Toggle variables panel | `Ctrl+Shift+V` / `⌘⇧V` | Set `variablesPanelOpen = !variablesPanelOpen` in workspace store |
| Search endpoints | `Ctrl+K` / `⌘K` | Set `endpointFilterVisible = true`, focus the filter input |
| Toggle theme | `Ctrl+Shift+T` / `⌘⇧T` | Call `toggleTheme()` in theme store |

- `[x]` **Three global keydown listeners** in `WorkspacePage.tsx` — `Ctrl+K`, `Ctrl+Shift+V`, `Ctrl+Shift+T` all wired.
- `[x]` **ShortcutsDialog** updated with all wired shortcuts including the cURL shortcuts from §2.

---

#### 4b. Fix CORS for Non-Standard Vite Ports

**Current state:** When ports 5173–5176 are occupied and Vite starts on 5177 (or any other port), the backend returns CORS errors for all requests because `allowed_origins` is likely hardcoded to `http://localhost:5173`.

**Fix:** Update the Laravel CORS config to allow all `http://localhost:*` origins in non-production environments.

- `[x]` **`config/cors.php`** — Change `allowed_origins` from `['http://localhost:5173']` to a wildcard pattern. Safest approach: use `allowed_origins_patterns` with `['#^http://localhost:\d+$#']`. In production this entry must not exist.
- `[x]` **Environment guard** — Wrap the wildcard in `app()->environment('local', 'development')` check. Production keeps a strict explicit origin list from `.env`.

---

## 🚧 Scope Boundaries

**In Scope:**
- All items in §1–§4 above.
- `parseCurl()` handles the patterns listed in §2a. Edge cases not listed (multi-part form uploads, certificate flags, proxy settings, `--resolve`) are out of scope for v1 — the parser ignores unknown flags silently.
- `buildCurl()` outputs standard curl flags only. No `httpie` or other format output.
- The Scratchpad tab is a single-instance, session-only, non-persisted tab.
- Backend changes are limited to: `examples` table migration (§1c), `query_params` column on endpoints (§1a, if missing), CORS config (§4b), Auth config storage (§1b). No new controllers, no new domain models.

**Out of Scope (Phase 6+):**
- JavaScript pre/post-request scripting (the real "Scripts" feature — this is a Phase 6 candidate)
- OpenAPI / Swagger import (separate effort, significant parser complexity)
- cURL history / saved cURL library
- Multi-part form data in cURL parser (`--form` with file uploads)
- Postman collection export (Postboy → cURL → Postman round-trip)
- Response body copy shortcut rebinding

---

## 🎯 Phase 5.7 Definition of Done

**Track A — Critical Fixes**
- `[x]` Params tab is present in the request section; key/value rows sync bidirectionally with the URL bar; param count badge shows
- `[x]` Auth tab is present in the request section; Bearer, Basic, API Key, None, and Inherit modes all render correctly; auth-derived header appears in Headers tab as a locked row; info bar AUTHENTICATION chip navigates to Auth tab on click
- `[x]` Saving an example stores the actual executed request state (resolved URL, actual method, actual headers, actual body); example detail view REQUEST section displays this snapshot — not the endpoint definition
- `[x]` Active environment selection survives `/profile` navigation and page refresh; `{{variable}}` chips remain green after navigation

**Track B — cURL**
- `[x]` Pasting a valid cURL into the Import dialog populates method, URL, headers, body, params, and auth correctly for all patterns in the §2a table
- `[x]` "Run Only" fires the parsed request immediately and displays the response without creating an endpoint
- `[x]` "Create Endpoint" opens New Endpoint modal pre-filled and creates the endpoint with all parsed fields
- `[x]` "Copy as cURL" button assembles a valid cURL string with variables resolved, copies to clipboard, and shows a ✓ check icon for 1.5s
- `[x]` "Edit as cURL" mode opens a textarea pre-filled with the current cURL; edits sync back to form state in real-time; Apply & Exit returns to form view with changes applied; `Ctrl+Enter` fires the request from cURL edit mode
- `[x]` Scratchpad tab opens when "Run Only" is used with no active endpoint tab; shows a "Save as Endpoint…" CTA

**UX Fixes**
- `[x]` "Scripts" tab is renamed to "Extractions" everywhere
- `[x]` Unresolved variable chips are red; resolved chips are green; tooltips show the variable value or "not defined" message
- `[x]` Environment dropdown includes "New environment…" option that opens Variables panel to Environments tab
- `[x]` Variables panel Project tab shows a dedicated Base URL row above the general variables list
- `[x]` "Save as Example" fires a success toast
- `[x]` "1" prefix is gone from example list rows
- `[x]` Invalid JSON in Raw body shows an amber warning label and amber textarea border (non-blocking; only active when Content-Type is application/json)
- `[x]` Delete Schema requires confirmation via AlertDialog
- `[x]` Auth info bar chip navigates to Auth tab on click

**Quality-of-Life**
- `[x]` `Ctrl+Shift+V`, `Ctrl+K`, `Ctrl+Shift+T` are wired and listed in ShortcutsDialog
- `[x]` cURL import/edit/copy shortcuts (`⌘⇧U`, `⌘⇧C`) are listed in ShortcutsDialog (`⌘E` deferred until CurlEditMode is built)
- `[x]` CORS allows all `localhost:*` ports in development; production keeps explicit origin whitelist

**Code Quality**
- `[x]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit`
- `[x]` `parseCurl` has unit tests covering all patterns in the §2a table plus malformed input
- `[x]` `buildCurl` has unit tests: resolved vars, unresolved vars, GET (no `-X`), Bearer auth, multi-header format
- `[x]` `ParamsEditor`, `AuthPanel`, `CurlImportDialog`, `CurlPreviewPanel`, `CurlEditMode` each have a smoke test (renders, submits, closes)
- `[x]` Backend: new migration covered; `ExampleController` covered at 4-tier coverage for any new response fields
