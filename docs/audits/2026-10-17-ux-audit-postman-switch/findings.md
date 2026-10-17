# Findings — UX Audit 2026-10-17 (deep, `postman-switch`)

Every finding was confirmed in source at the cited `file:line` (paths under `frontend/src/` unless stated) and, where marked, live against a mock API. Repros start signed in as `priya.shah@example.com` with the fixtures described in the README. Ordered P1 → P3.

---

## P1

### UX-postman-env-base-url
**A Postman environment's `baseUrl` is stored but never used, so switching environment doesn't switch host. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 (misleading state: Production selected, staging hit) |
| **Persona** | Power (Postman), Both |
| **Lens** | Feedback/state · Consistency |
| **Evidence** | Live: imported *Bookstore Production* (`baseUrl=http://localhost:5199/api`), selected it (PROD tag), sent *List books*: it went to `127.0.0.1:5199`, the staging host from the collection ([06](screenshots/06-production-env-staging-host.png)). `baseUrl` is a reserved key (`lib/interpolation.ts:133`), filtered from every list (`features/variables/queries/useEnvironments.ts:110`), but the importer still writes it (`lib/importPostman.ts:1554-1560`), so it sits invisible in the DB. Product decision recorded at `lib/interpolation.ts:35-47` (2026-09-12: one Base URL). Related: `UX-sync-no-base-url` (sync ⚑), whose option A seeds an environment `baseUrl` that this same rule would ignore. |
| **Repro** | 1. Import the collection with the staging environment. 2. Import the production environment file into the same project. 3. Select *Bookstore Production*. 4. Send any request: the Base URL chip and the request still use the staging host. |
| **Why it matters** | `{{baseUrl}}` per environment is *the* Postman pattern. A user who switches to Production and sees a PROD tag believes they hit production; they didn't, and nothing says so. Reversed, it's worse: a team that sets the project Base URL to prod then "switches to staging". |
| **Direction** | **B (recommended):** keep the one-Base-URL model; on import, when environment files carry `baseUrl` (or the collection's `baseUrl` differs from an environment's), write each value into a normal variable (e.g. `apiHost`) per environment and set the project Base URL to `{{apiHost}}`. The Base URL field already accepts `{{variable}}` segments, so this needs no model change. Show "Base URL now follows the environment" on the done screen. **A:** let an environment carry its own Base URL override (reverses the 2026-09-12 decision; the chip shows its source). Either answer also settles `UX-sync-no-base-url`. |
| **Size** | M (B: frontend importer + copy) · L (A) |
| **Fix-now?** | No: needs your call between A and B. |

### UX-postman-env-import
**Postman environments don't come across: one file per import, environment-only files refused, globals mis-filed, duplicates, blank copies, secrets made shared. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 |
| **Persona** | Power (Postman), Both |
| **Lens** | Feedback/state · Efficiency |
| **Evidence** | (1) Only the last environment file parsed is kept: `components/workspace/ImportPreviewDialog.tsx:95-99` (four files at once gave "3 Variables", the globals file's count; [03](screenshots/03-preview-paths-not-names.png)). (2) An environment file alone is refused with "No Postman Collection v2.1 or OpenAPI 3.x file found" (`:101-103`, [02](screenshots/02-env-file-alone-refused.png)). (3) A globals export (`values` array) is detected as an environment (`lib/importPostman.ts:289`). (4) Re-importing created a second *Bookstore Staging*; `importEnvironmentFileStep` always creates (`importPostman.ts:1543`). (5) *Bookstore Production*, imported second, got `apiVersion=null`, `pageSize=null` (keys copied empty by the server, ADR 032 amendment), which resolve to `""` (see `UX-variable-empty-resolves-green`). (6) Postman `type: "secret"` values (`userPassword`, `apiKey`) are stored as plain environment values every member can read; no variable has a secret flag (ADR 032). (7) A new project also gets empty `development`/`production` and none is selected (see `UX-import-env-not-selected`). |
| **Repro** | 1. Import → choose the collection plus both environment files plus the globals file → the preview counts only the globals file's variable. 2. Import → choose only *Bookstore Staging.postman_environment.json* → refused. 3. Import the collection with the staging file twice into one project → two *Bookstore Staging* in the picker. |
| **Why it matters** | A Postman team has dev/staging/prod environment files and a globals file. Today they come in one per collection import, can't come in alone, and land with blanks, duplicates and secrets shared with QA. |
| **Direction** | **A (recommended):** an environment-aware import. Any number of environment files, alone or with a collection, into a new or existing project. Match by name and update (fill blanks, never overwrite a set value). Collection-origin keys take the collection's value in every new environment. `secret` values go to the importer's personal per-environment override (VAR-01 / ADR 036) instead of the shared value, with a line saying so. A globals file goes to the user's Global variables. The preview lists each environment with its variable count; the first one is selected after import. Amend ADR 032. **B:** keep one environment per import; only warn when files are ignored and pre-select the imported environment. |
| **Size** | L (frontend importer + ADR 032 amendment + credential handling through overrides) |
| **Fix-now?** | No: L, and it touches credential storage semantics. |

### UX-import-silent-changes
**The import never says what it changed or dropped. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 (misleading state at the moment of trust) |
| **Persona** | Both |
| **Lens** | Feedback/state · Clarity |
| **Evidence** | Only two warnings exist: unsupported auth and flattening (`ImportPreviewDialog.tsx:279-299`). Silent: `event` (scripts) is never read (`lib/importPostman.ts` has no `event` handling); HEAD/OPTIONS → GET (`normalizeMethod`, `:295-299`); form-data file rows → empty text (`:604-606`); disabled form/urlencoded rows → enabled (`:606`, by design per its comment); GraphQL/binary bodies → null (`:621`); folder and param/header descriptions dropped; example response headers and text bodies dropped (`:777-788`); folder auth copied per request (`:834`); `/api` and base stripping (`:950-982`). The done screen lists counts only ([04](screenshots/04-after-import-no-environment.png)). Live: *Upload cover*, *Update book*, *Health (HEAD)*, *CORS preflight*, *Search books (GraphQL)* and *Import catalog (binary)* all imported without a word. |
| **Repro** | Import the test collection → preview → only the Digest warning shows → Import → the done screen shows counts. Open *Health (HEAD)*: it is a GET. |
| **Why it matters** | A Postman user can't trust the copy until they've diffed it by hand, and they find the changes one failed request at a time. |
| **Direction** | **A (recommended):** collect plan warnings like `authWarnings` and show a "What changes" section in the preview (grouped: Dropped · Changed · Kept with a caveat, each with request names, collapsed past 5) and the same summary on the done screen, with a "Copy list" button. Name scripts per request: "Test script on *Login* not imported. Postboy has no scripts; use Extractions" (link). **B:** a static "What doesn't import" note linking to a handbook page. |
| **Size** | M (frontend: plan warnings + preview/done sections) |
| **Fix-now?** | No: P1 that needs the shape agreed (A vs B); M. |

### UX-import-multipart-binary-methods
**Postboy can't represent multipart/file uploads, binary bodies or HEAD/OPTIONS, so imports change what is sent. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 (the request's meaning changes) |
| **Persona** | Power |
| **Lens** | Consistency · Feedback/state |
| **Evidence** | `types/endpoint.ts:4` (`HttpMethod` = GET/POST/PUT/PATCH/DELETE), `:8` (`EndpointBodyMode` = form/urlencoded/raw). Live: *Upload cover* (form-data: file `cover`, text `caption`, disabled `alt`) sent `{"cover":"","caption":"First edition","alt":"Desert planet"}` as `application/json` ([05](screenshots/05-file-field-became-json.png)). `importPostman.ts:602-610` maps form-data to `form`, which `useExecuteRequest.ts` sends as JSON. The export then writes it back as raw JSON (`lib/exportPostman.ts:244-251`). GraphQL is a PRODUCT.md non-goal; multipart, binary and HEAD/OPTIONS are not listed as non-goals. |
| **Repro** | Import the collection → open *Books → Upload cover* → Send → the mock echoes `contentType: application/json`. |
| **Why it matters** | File uploads are common in real APIs; a silently JSON-ified upload fails on the server with a confusing 422 or 415. |
| **Direction** | **B (recommended now, S, inside UX-import-silent-changes):** import text-only form-data as **urlencoded** (closest wire format today), keep file rows as disabled rows named "(file) cover", and warn. HEAD/OPTIONS keep importing as GET, with a warning. **A (scope call):** add a `multipart` body mode (text + file rows; a file picker per send), a binary body, and HEAD/OPTIONS methods: additive enum values on endpoints, history and export. |
| **Size** | L (A) · S (B) |
| **Fix-now?** | No: A is new capability (§1a item 1); B is ready once UX-import-silent-changes is decided. |

### UX-import-token-script
**The Postman login script that stores the token is dropped; every bearer request then sends an empty token. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 |
| **Persona** | Power (Postman), Beginner |
| **Lens** | Feedback/state · Discoverability |
| **Evidence** | Collection: *Login* has a test script `pm.environment.set('accessToken', pm.response.json().token);` and the collection auth is Bearer `{{accessToken}}`. After import, *Login* sends fine (200, token in the body), but `accessToken` stays empty in every environment and nothing points to Extractions (`features/request/components/ScriptsEditor.tsx` holds Templates; no import hook). The imported description even says "The test script stores it in `accessToken`". Scripts are a "won't do" (`docs/backlog.md` § Won't do), which explicitly names chain rules as covering the real need. |
| **Repro** | Import → select *Bookstore Staging* → send *Login* (200) → open *Ping* (inherits Bearer) → Send: `Authorization: Bearer ` goes out empty. |
| **Why it matters** | "Log in once, everything else works" is the first thing a Postman user does. It silently stops working, and the fix lives under a tab name (Extractions) they don't know. |
| **Direction** | **A (recommended):** recognise the narrow pattern `pm.(environment\|collectionVariables\|globals\|variables).set('<name>', pm.response.json().<path>)` (and the `var jsonData = pm.response.json()` form) and import it as a saved extraction rule (ADR 034) on that endpoint, scoped like the script. No code runs, no DSL. Everything else goes to the UX-import-silent-changes "Dropped scripts" list. **B:** list scripts only and link Extractions. |
| **Size** | M (frontend importer + saved chain-rule writes) |
| **Fix-now?** | No: P1 needing A/B; M. |

### UX-export-roundtrip
**An exported project doesn't run in Postman. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 |
| **Persona** | Both (whoever hands a collection to a Postman teammate) |
| **Lens** | Consistency |
| **Evidence** | Exported *Postman Switch Check* and diffed it against the original. The `variable` array has `apiVersion: ""`, `pageSize: ""` (they live in environments after import and are always exported empty, ADR 032 export rule; `lib/exportPostman.ts:323-334`). No environment file. *Upload cover* becomes `mode: raw` JSON (`:244-251`). Folder auth is flattened onto requests (folders carry no `auth`). The collection description was never imported, so it can't come back (`importPostman.ts:995-1007` reads `info.name` only). Text examples come back with `body: ""`, and headers only as Content-Type (`:253-278`). "Include variable values" covers project variables only, which an import never creates. |
| **Repro** | Project Settings → Overview → Export Postman collection → open in Postman → *List books* goes to `{{baseUrl}}//books?limit=`. |
| **Why it matters** | Postboy users still share with Postman users; a broken export reflects on Postboy, not on Postman. |
| **Direction** | **A (recommended):** export a collection plus one `.postman_environment.json` per environment (a zip, or a second download). Values are opt-in, keys that look like credentials are blanked by default, and the user's personal overrides are never included. Keys with the same non-secret value in every environment go out as collection variables with that value. Import the collection description as the project description. Amend ADR 032's export paragraph. **B:** keep collection-only, and add "What doesn't round-trip" under the button. |
| **Size** | M |
| **Fix-now?** | No: changes an ADR rule. |

### UX-import-api-strip-host
**`/api` stripping turns an absolute URL on another host into a relative path. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 (requests go to the wrong host) |
| **Persona** | Both |
| **Lens** | Feedback/state |
| **Evidence** | Live: *Legacy summary* `https://legacy.bookstore.example.test/v1/reports/api/summary` imported as path `/summary` with the project's Base URL ([03](screenshots/03-preview-paths-not-names.png), tree row `GET /summary`). `stripApiSegment` (`lib/importPostman.ts:502-507`) runs on every path not prefixed by the base-URL variable (`:978-982`), absolute URLs included. `/docs/api` becomes `/`. When the detected base is a bare host, `/api/users` becomes `/users` and the Base URL never regains `/api` (`:1402`). |
| **Repro** | Import a collection with that request → open it → its URL is Base URL + `/summary`. |
| **Why it matters** | A request can silently hit a different server, possibly with credentials meant for another host. |
| **Direction** | Only strip a prefix that equals (or becomes) the project's Base URL; never touch an absolute URL whose origin differs from the detected base; never strip an `api` segment that isn't the first segment after the base. Add a test with the three cases above. |
| **Size** | S |
| **Fix-now?** | Yes (frontend only, no direction call). |

### UX-import-error-contrast-light
**Import errors and warnings fail AA in light. ⚑**

| Field | Content |
|---|---|
| **Severity** | P1 (AA failure on the only content of the error state) |
| **Persona** | Both |
| **Lens** | Accessibility · Look & feel |
| **Evidence** | Measured: refusal text `#fb2c36` on `#f9dfde` **3.02:1** ([02](screenshots/02-env-file-alone-refused.png); `ImportPreviewDialog.tsx:235-237`); error phase `:521-525` (`text-red-500`, and `/80` at `:525`); amber warning `#bb4d00` on `#f8ead8` **4.25:1** ([12](screenshots/12-import-warning-contrast-light.png); `:281-282`, `:292-293`, `:507-508`; same pattern in `OpenApiImportDialog.tsx:356-357` and `CurlImportDialog.tsx:382-383`). Unselected tree rows at `opacity-60` (`PostmanImportTree.tsx:308`; estimated ~2:1, not measured). Neither error box has `role="alert"`. Rules A11Y-01, A11Y-02. Duelist: 0 failures. |
| **Repro** | Light theme → Import → choose an environment file alone (red), or the test collection (amber Digest warning). |
| **Why it matters** | The one sentence that explains the failure is the hardest text on screen to read. |
| **Direction** | Reuse `OpenApiImportDialog`'s `ErrorBox` (red-700 / red-400, `:410-418`); amber-800 on tinted backgrounds; drop `/80` and `opacity-60` (the checkbox carries the state); add `role="alert"` to the error boxes. |
| **Size** | S |
| **Fix-now?** | Yes (existing tokens, no direction call). |

---

## P2

### UX-postman-history-global
**No cross-endpoint history: you can't find "the request I sent on Tuesday". ⚑**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Power |
| **Lens** | Efficiency · Discoverability |
| **Evidence** | History exists only per endpoint (`backend/routes/api.php:119-121`, 50 rows, shared with the project); entries carry no sender or environment (`backend/app/Http/Resources/RequestHistoryEntryResource.php:17-28`). Search everywhere has "Recently opened", not "recently sent". Postman's History sidebar is personal, grouped by day and searchable. A malformed `/api//books` send sits in the shared list unattributed. |
| **Repro** | Send three different endpoints → try to find the second one without remembering which endpoint it was. |
| **Why it matters** | Re-opening yesterday's exact request is a daily Postman habit. |
| **Direction** | **B (recommended first, M):** a client-side "My recent sends" list (the Scratchpad journal pattern, extended to endpoint sends) in Search everywhere and a sidebar section, opening Load into Run. **A (L):** an additive project history endpoint filtered to the viewer, with `user_id` and an environment name on new rows. |
| **Size** | L (A) · M (B) |
| **Fix-now?** | No: L option, and a direction call. |

### UX-examples-text-headers
**Saved examples can't hold a text body or response headers. ⚑**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Consistency |
| **Evidence** | The imported 429 example shows "No response body saved" ([10](screenshots/10-example-text-body-dropped.png)); `Retry-After`, `Location`, `X-Total-Count` and `Set-Cookie` headers are gone. `backend/app/Http/Requests/StoreEndpointExampleRequest.php:29` requires `response_body` to be an array; there is no headers column (`database/migrations/2026_05_29_000003_create_endpoint_examples_table.php`). All imported examples get `order` 0. |
| **Repro** | Import → *List books* → Examples → *Rate limited (text)*. |
| **Why it matters** | Error examples (429, 404, CSV) are often text, and headers are half of what an example documents. |
| **Direction** | **A (recommended):** additive `response_headers` (json) and a text body field (`response_body_text`) on examples, shown in the preview and written by import, export and Save as Example; keep import order. **B:** list them in the UX-import-silent-changes report only. |
| **Size** | L (schema + Resource, additive) |
| **Fix-now?** | No: L. |

### UX-import-preview-names
**The import preview lists paths, not request names.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Power (Postman) |
| **Lens** | Clarity · Accessibility |
| **Evidence** | `PostmanImportTree.tsx:318-325` renders `endpoint.path \|\| endpoint.name` ([03](screenshots/03-preview-paths-not-names.png)); the sidebar and the OpenAPI preview (`OpenApiImportDialog.tsx:402`) show names. `role="tree"`/`role="group"` with no `treeitem` children (`:167`, `:270`); the folder chevron is 16×16 with no `aria-expanded` (`:246-252`). Rules UI-09, A11Y-06, A11Y-08. |
| **Repro** | Import the test collection → the tree shows `POST /auth/login`, not *Login*; the two *Sales report* rows look unrelated to their names. |
| **Why it matters** | Postman users know requests by name; selecting what to import becomes a path-decoding exercise. |
| **Direction** | Name first, path muted after it (with `title`); plain list semantics or proper treeitems; 24px chevron with `aria-expanded`. |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-import-env-not-selected
**After an import with an environment file, no environment is selected.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Beginner, Power |
| **Lens** | Feedback/state |
| **Evidence** | Live: the top bar shows **No Environment** after import ([04](screenshots/04-after-import-no-environment.png)); the new project also gets empty `development` and `production` from project creation, so the picker shows three environments, two of them blank. |
| **Repro** | Import the collection plus *Bookstore Staging* into a new project → Open first endpoint → Send. |
| **Why it matters** | The first Send after import is blocked, or goes out with blanks if the user guesses `development`. |
| **Direction** | Select the imported environment for the importer when the import created one (per-user selection after ENV-01 F18); say "Selected: Bookstore Staging" on the done screen. |
| **Size** | S |
| **Fix-now?** | Yes. Dropping the default environments belongs to UX-postman-env-import. |

### UX-import-folder-order
**Imported root folders lose their Postman order.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Consistency |
| **Evidence** | All 15 root folders were saved with `order` 0 (DB check), so the sidebar showed Payments, Suppliers, Warehouses… Auth ([08](screenshots/08-folder-order-and-reload.png)). Cause: siblings are created concurrently (`lib/importPostman.ts:1432-1449`, `Promise.all`) against `max(order)+1` (`backend/app/Services/FolderService.php:95-97`); a failed create also lets the others keep writing after "Import failed". Endpoints inside a folder keep their order (sequential). |
| **Repro** | Import any collection with several root folders → compare the sidebar to Postman. |
| **Why it matters** | Teams order folders deliberately (Auth first); a scrambled tree is the first impression. |
| **Direction** | Create siblings in plan order (sequentially, or pass an explicit `order`). |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-import-existing-project-defaults
**Importing into an existing project duplicates by default, and offers projects you can't edit.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both (+ read-only roles) |
| **Lens** | Error prevention |
| **Evidence** | "Ignore duplicate endpoints" starts off (`ImportPreviewDialog.tsx:65`), so re-importing 120 requests adds 120 copies; the footer only says "everything is created new". The project list is unfiltered (`:345`), while the OpenAPI dialog filters on `my_can_edit` (`OpenApiImportDialog.tsx:70`); a viewer learns at the first 403/404, after a partial write. Rule UI-09. |
| **Repro** | Import → Add to existing project → leave the box unchecked → Import the same collection again. |
| **Why it matters** | A re-import is usually a refresh, not a clone. |
| **Direction** | Default the checkbox on for existing projects; state the duplicate count in the footer when off; filter to editable projects. |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-import-feedback-gaps
**The import's error and counting copy misleads.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Clarity · Feedback/state |
| **Evidence** | An environment-only file gets "No Postman Collection v2.1 or OpenAPI 3.x file found" with Import disabled and no "Choose another file" ([02](screenshots/02-env-file-alone-refused.png)). Files not ending in `.json` (e.g. `.JSON`, YAML OpenAPI) are dropped with no message (`ImportEntrypointDialog.tsx:28`, `:51`). A JSON syntax error shows the browser's raw `SyntaxError` (`ImportPreviewDialog.tsx:112`). The entry says "v2.0 and v2.1" (`ImportEntrypointDialog.tsx:63`), the error "v2.1" (`ImportPreviewDialog.tsx:102`). The re-import's "Variables 7" counted environment rows created in an already-existing project. Import has no count ("Import 17 requests"). Rule UI-04. |
| **Repro** | Import → choose an environment file alone; or drop a `.yaml` file. |
| **Why it matters** | Each of these sends a Postman user to the docs or to a retry loop. |
| **Direction** | Client-written messages naming the file and what it is ("Bookstore Staging is a Postman environment. Add the collection too, or…"); a Choose another file button; accept `.json` case-insensitively and say why others were skipped; consistent version copy; a count on Import. |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-variable-empty-resolves-green
**An empty variable counts as resolved: green chip, empty value sent.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Both |
| **Lens** | Feedback/state |
| **Evidence** | Live: with *Bookstore Production* (`apiVersion=null`), `{{apiVersion}}` and `{{pageSize}}` showed green chips and the request went to `/api//books?page=1&limit=` ([07](screenshots/07-empty-variable-green-chip.png)). `buildVariableMap` maps `null` to `''` (`pages/WorkspacePage.tsx:522`), and `lookupVariable` treats any present key as resolved (`lib/interpolation.ts:26-31`). Imports create many such empty keys (ADR 032 placeholders and propagation). Distinct from the chip-contrast row `UX-variable-chip-contrast-light`. |
| **Repro** | Select an environment where a used variable has no value → open a request using it → Send. |
| **Why it matters** | "Green = fine" is the chip's promise; here it hides the cause of a broken URL. |
| **Direction** | A third chip state, "empty", in amber with a "has no value in <env>" tooltip, and a non-blocking line under Send ("2 variables are empty: apiVersion, pageSize"). Postman also sends empty values, so don't block. |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-sidebar-filter-enter-collapses
**Filter → ↓ → Enter collapses the folder that holds the match.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Power |
| **Lens** | Efficiency · Accessibility |
| **Evidence** | Live: Ctrl+K, "upload", ↓ lands on the *Books* folder, Enter collapses it, and the match is hidden; typing a new query keeps it collapsed (`features/folders/components/FolderRow.tsx:113-123`: `isCollapsedInSearch` resets only when filtering starts or stops, not when the query changes). Follows 02e3341, which made results reachable from the keyboard. |
| **Repro** | Ctrl+K → type `upload` → ↓ → Enter → change the query to `cover`. |
| **Why it matters** | Filter-then-Enter is the Postman/VS Code loop; here it hides the result. |
| **Direction** | With a filter active, ↓ goes to the first matching **endpoint**; reset `isCollapsedInSearch` when the query changes. |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-tabs-active-offscreen
**The active tab can open out of view.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Power |
| **Lens** | Feedback/state |
| **Evidence** | Live: the 7th opened tab (*Update book*) was active but scrolled off the strip ([09](screenshots/09-active-tab-offscreen.png)); the strip is `overflow-x-auto` (`components/workspace/TabBar.tsx:901`) with no scroll-into-view for the active tab. |
| **Repro** | Open 7 endpoints from the sidebar at 1280px. |
| **Why it matters** | You lose track of which request you're editing and sending. |
| **Direction** | `scrollIntoView({ inline: 'nearest' })` on the active tab when it changes. |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-tabs-postman-gestures
**Tabs lack Postman's exploration gestures, and drafts don't survive reload.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Power |
| **Lens** | Efficiency |
| **Evidence** | Every sidebar click opens a permanent tab (`lib/store.ts` `openTab` appends; 3 clicks → 3 tabs, live). No drag to reorder, middle-click close or duplicate tab; the context menu offers only close variants (`TabBar.tsx:495-518`). No reopen-closed-tab. On reload, tabs come back but unsaved drafts and last responses are gone ([08](screenshots/08-folder-order-and-reload.png): *Upload cover* lost its unsaved dot), and Workflow/Example/Scratchpad tabs aren't persisted (`store.ts:244`). Same-named tabs (two *Ping*) look identical. |
| **Repro** | Click through 10 endpoints; try to reorder, middle-click or reopen; edit a request and reload. |
| **Why it matters** | Browsing a 137-endpoint project fills the strip in a minute. |
| **Direction** | Preview tabs (single click replaces an italic preview tab, double click or an edit pins it); drag reorder; middle-click close; "Reopen closed tab" in the context menu and palette (a non-reserved chord such as Alt+Shift+T, identical on web and desktop); persist drafts per tab; path hint on same-named tabs. |
| **Size** | M |
| **Fix-now?** | No: M. |

### UX-response-tools-gap
**The response viewer lacks save to file, cookies and timing, and caps its height.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Power |
| **Lens** | Efficiency |
| **Evidence** | No save to file or cookies view in `components/response/` (grep). The web build can't read `Set-Cookie` (a forbidden response header; the mock's cookie never appeared in Headers (10)); the desktop build could. Timing is a single total. Body and headers are capped at `max-h-72` (`ResponseBodyView.tsx:120`, `:160`, `:187`; `ResponseHeadersView.tsx:17`), a nested scroll inside a resizable pane. Search exists only in Pretty and filters rather than stepping through matches. |
| **Repro** | Send *Login* → look for Cookies, Save, or the Timing breakdown. |
| **Why it matters** | Saving a CSV export and checking a session cookie are routine Postman moves. |
| **Direction** | Save response (Blob download, filename from Content-Disposition or the endpoint name); a Cookies tab in desktop, and a "the browser hides Set-Cookie" note on the web; let the body fill the pane; Raw search. |
| **Size** | M |
| **Fix-now?** | No: M. |

### UX-postman-first-run-import
**The first-run screen doesn't offer Import.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Beginner, Power (Postman) |
| **Lens** | Discoverability |
| **Evidence** | The empty workspace offers "Create your first project" and "send a quick request" ([01](screenshots/01-first-run-no-import.png)); Import is an icon-only upload button in the top bar (`components/workspace/TopBar.tsx`). The command palette has no Import or Export command (`components/workspace/CommandPalette.tsx`, no match). |
| **Repro** | Sign in as a new user. |
| **Why it matters** | A Postman user's first act is to bring their collection. |
| **Direction** | A third first-run action, "Import from Postman or OpenAPI"; a visible "Import" label on the top-bar button; palette commands "Import…" and "Export project to Postman". |
| **Size** | S |
| **Fix-now?** | Yes. |

### UX-postman-terminology-map
**Nothing maps Postman's words onto Postboy's.**

| Field | Content |
|---|---|
| **Severity** | P2 |
| **Persona** | Beginner, Power (Postman) |
| **Lens** | Clarity |
| **Evidence** | No glossary or "Coming from Postman" page in `docs/handbook/` (grep). The UI never says a collection becomes a project, a request an endpoint, the Collection Runner a Workflow, or test scripts Extractions; the done screen says "DTOs created"; imported endpoints show "Request DTO · N fields". The Variables panel's "Project" tab holds environments, where Postman users look for collection variables. |
| **Repro** | Import, then look for "collection", "runner" or "tests". |
| **Why it matters** | Vocabulary is the first week's tax. |
| **Direction** | A handbook page, `user-guide/coming-from-postman.md` (collection → project, request → endpoint, folder → folder, environment → environment (with the Base URL rule), collection variables → environment variables, globals → Global variables, examples → examples, Collection Runner → Workflows (plus concurrency), test scripts → Extractions plus Workflow assertions, Contract = new), linked from the import done screen and the Shortcuts dialog. One line on the done screen: "Your collection is now the project *X*". |
| **Size** | S (docs + copy) |
| **Fix-now?** | Yes. |

---

## P3

### UX-search-word-order
**Search needs words in the stored order and ignores the method.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Power · **Lens** Efficiency |
| **Evidence** | Live in Search everywhere: "stats orders" → no results (the endpoint is *Orders stats*); "GET /orders" → no results; "order stat" works. `lib/endpointSearch.ts:9-12` uses an order-preserving fuzzy match on name or path, never method. Related to the Workflow picker row `UX-workflow-picker-search`. |
| **Direction** | Match space-separated tokens in any order across method, name and path. |
| **Size** | S · **Fix-now?** Yes. |

### UX-import-dto-field-writes
**The import writes DTO fields one request at a time, and announces every line.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Power · **Lens** Performance · Accessibility |
| **Evidence** | `lib/importPostman.ts:1477-1484` (sequential `createFieldForDTO`) vs `createBatchFieldsForResource` (`:1491`); the progress log is `aria-live` per line (`ImportPreviewDialog.tsx:419-427`). The 120-request import still finished in about a minute against the local stack. |
| **Direction** | A batch write for DTO fields (backend route if none exists); announce a throttled summary. |
| **Size** | M · **Fix-now?** No (M). |

### UX-postman-shortcut-map
**The shortcuts list doesn't help a Postman user re-map, and has a duplicate key.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Power · **Lens** Discoverability · Consistency |
| **Evidence** | `components/ShortcutsDialog.tsx:20-21` lists "Search everywhere" twice with `key={action}` (`:69`): a React duplicate-key error in the console, live. No "In Postman" column. Ctrl+Shift+S opens Workflows (Postman: Save As); Ctrl+W on desktop is swallowed with no feedback (`electron/main.js:78-90`; close is Alt+W, deliberately identical on web and desktop). |
| **Direction** | Unique keys; an "In Postman" column (Ctrl+W → Alt+W, Ctrl+T → New endpoint, Ctrl+Shift+S → —); on desktop, a one-time toast "Close tab is Alt+W" on Ctrl+W. Keys stay identical on web and desktop. |
| **Size** | S · **Fix-now?** Yes. |

### UX-curl-import-form-file
**cURL import turns `--form` files into literal text.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Power · **Lens** Feedback/state |
| **Evidence** | Live: Postman's own cURL (`--form 'cover=@"/home/priya/dune.png"' --form 'caption="First edition"'`) previewed as body `cover=@"/home/priya/dune.png"&caption="First edition"` with quotes and no warning. `lib/parseCurl.ts:69-70`, `:96-98`; `--data-urlencode` without `-G` becomes query params (`:80-82`, `:122-129`). |
| **Direction** | Parse `--form` into urlencoded rows (quotes stripped) with "file field `cover` skipped"; treat `--data-urlencode` as body unless `-G`. |
| **Size** | S · **Fix-now?** Yes. |

### UX-export-findability
**Export lives only at the bottom of Settings → Overview.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Both · **Lens** Discoverability |
| **Evidence** | [11](screenshots/11-export-buried.png); not in the Import menu, the project row menu or the palette. `ExportPostmanSection.tsx:21` revokes the object URL right after `click()` (it worked in Chromium; some engines cancel the download). |
| **Direction** | "Export to Postman" in the top-bar Import menu (rename to Import / Export) and the project row menu; revoke after a tick. |
| **Size** | S · **Fix-now?** Yes. |

### UX-postman-code-snippets
**Only cURL can be copied.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Power (frontend, mobile) · **Lens** Efficiency |
| **Evidence** | The cURL menu offers Copy, Show preview and Edit as cURL (live); no fetch, axios, Python or HTTPie. PRODUCT.md's non-goal is "client SDK codegen", which a per-request snippet is not. |
| **Direction** | A "Copy as…" submenu with fetch and Python requests, built from the same `buildCurl` inputs. |
| **Size** | M · **Fix-now?** No (M). |

### UX-import-descriptions
**The collection description isn't imported, and markdown descriptions show raw.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Both · **Lens** Consistency |
| **Evidence** | `info.description` is never read (`importPostman.ts:995-1007`), though the export writes the project description there (`exportPostman.ts:341-344`). *Create book*'s `**Public**` shows literally in the header. Folder, param and header descriptions have no storage (part of UX-import-silent-changes). |
| **Direction** | Import `info.description` into the project description; render a safe markdown subset (bold, code, links) in the description line. |
| **Size** | S · **Fix-now?** Yes. |

### UX-openapi-import-preview-paths
**The OpenAPI file preview shows normalised `{}` paths and ignores hand-written summaries.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Power · **Lens** Clarity |
| **Evidence** | Live: `/v2/books/{bookId}/cover` previewed as `/v2/books/{}/cover`, named "Book cover" though its summary is "Upload cover". Names come from method + path by design (`backend/app/Services/SourceSync/OpenApiMapper.php:819-829`, chosen for Scramble's boilerplate summaries). |
| **Direction** | Show the original path in the preview. Naming from summaries for hand-written files is a sync-mapper call: leave it to the sync owners, don't change it here. |
| **Size** | S (display) · **Fix-now?** Yes (display only). |

### UX-postman-polish-nits
**Small integrity and a11y nits on the same surfaces.**

| Field | Content |
|---|---|
| **Severity** | P3 · **Persona** Both · **Lens** Accessibility · Consistency |
| **Evidence** | Dead `features/request/components/ResponseDisplay.tsx` (only its test imports it; defaults to Raw). Tab `StatusDot` meaning is colour + `title` only, `bg-yellow-400` with no dark variant (`TabBar.tsx:191-223`, A11Y-07). The status, time and size `aria-label`s replace the visible text (`ResponseViewer.tsx:206-216`). |
| **Direction** | Delete the dead component; give the dot an sr-only label; keep the visible text in accessible names. |
| **Size** | S · **Fix-now?** Yes. |

---

## Rejected or adjusted on verification

| Claim (source) | Outcome |
|---|---|
| "Array items in the response tree need an index; P1" (Assessment A) | **Rejected:** a deliberate choice (a7733f8; `docs/handbook/user-guide/history.md` "lists as items in order (unnumbered, as in Postman)"), and Raw is one click away. |
| "Latency ≥800 ms in red is an arbitrary verdict" (Assessment A) | **Rejected:** `ResponseViewer.tsx:56-60` uses -700/-400 pairs; a common Postman-like convention. |
| "Preview tree shows paths: P1" (Assessment A) | **Downgraded to P2:** selection still works by path and search; filed as UX-import-preview-names. |
| "Ignore duplicates off by default: P1" (Assessment A) | **Downgraded to P2:** the footer states it, and nothing is overwritten; filed as UX-import-existing-project-defaults. |
| "Content-Type sent on a body-less GET" (parent, suspected) | **Rejected:** `lib/buildExecutionRequest.ts:135-138` adds it only with a body; the header seen came from project defaults. |
