# UX Audit — 2026-10-17 (deep, scope `postman-switch`)

**Mode:** `deep` (read-only; no product code changed). **Scope:** a Postman user's first week with Postboy: import fidelity (collection + environment, new and existing project, cURL, OpenAPI file), the export round trip, the daily loop against Postman muscle memory (tabs, Send/Save, history, environments, search at 137 endpoints, duplicate, copy as cURL, response tools), and terminology/onboarding.
**Out of scope (audited the same day):** Source Sync ([report](../2026-10-17-ux-audit-sync/README.md)) and Workflows internals ([report](../2026-10-17-ux-audit-workflows/README.md)). Their IDs are referenced, never re-filed.
**Baseline:** the [2026-10-11 full round](../2026-10-11-ux-audit/README.md), which walked only the OpenAPI import preview and skipped the Postman export.
**Files:** [`findings.md`](findings.md) (every finding in full) · `screenshots/` (12 cited images; `*.png` is gitignored, so they live in the working copy only, like earlier audits)

## ⚑ Needs your decision

| ID | Sev · Size | What | Decision needed (recommendation) |
|---|---|---|---|
| [UX-postman-env-base-url](findings.md#ux-postman-env-base-url) | P1 · M | A Postman environment's `baseUrl` is stored but ignored; with *Bookstore Production* selected, Send still went to the staging host ([06](screenshots/06-production-env-staging-host.png)). | **B:** the import writes per-environment hosts into a normal variable and sets the project Base URL to `{{apiHost}}` (works today, keeps the 2026-09-12 one-Base-URL decision). **A:** let an environment override the Base URL. The same call decides `UX-sync-no-base-url`. |
| [UX-postman-env-import](findings.md#ux-postman-env-import) | P1 · L | One environment file per import (last one wins silently), an environment file alone is refused, a globals file becomes an environment, re-import duplicates environments by name, a later environment gets blank copies of existing keys, and `secret` values become plain shared values. | **A:** environment-aware import (any number of files, env-only allowed, merge by name, secrets → the importer's personal overrides, globals → Global variables, pre-select). Amends ADR 032. |
| [UX-import-silent-changes](findings.md#ux-import-silent-changes) | P1 · M | The preview warns only about auth and flattening. Scripts, file fields, GraphQL/binary bodies, HEAD/OPTIONS → GET and disabled rows → enabled all change silently. | **A:** a kept / changed / dropped report in the preview and on the done screen. |
| [UX-import-multipart-binary-methods](findings.md#ux-import-multipart-binary-methods) | P1 · L | No multipart/file or binary body and no HEAD/OPTIONS. A form-data upload is sent as `application/json` with the file empty ([05](screenshots/05-file-field-became-json.png)). | **B now:** text-only form-data → urlencoded, file rows warned. **A** (new body modes and methods) is a scope call. |
| [UX-import-token-script](findings.md#ux-import-token-script) | P1 · M | The `pm.environment.set('accessToken', pm.response.json().token)` test script is dropped; every bearer request then sends an empty token. | **A:** turn that one pattern into a saved extraction rule (ADR 034); list the other scripts as not imported. |
| [UX-export-roundtrip](findings.md#ux-export-roundtrip) | P1 · M | The exported collection doesn't run in Postman: `apiVersion=v2` goes out empty, no environment file, form-data → raw JSON. | **A:** also export one environment file per environment. Amends ADR 032's export rule. |
| [UX-import-api-strip-host](findings.md#ux-import-api-strip-host) | P1 · S | `https://legacy…/v1/reports/api/summary` imported as `/summary`, so it is sent to the project's host. | Promote to the next `/ux-audit fix` (no direction call). |
| [UX-import-error-contrast-light](findings.md#ux-import-error-contrast-light) | P1 · S | Import error text 3.02:1 and amber warnings 4.25:1 in light ([02](screenshots/02-env-file-alone-refused.png), [12](screenshots/12-import-warning-contrast-light.png)). | Promote (red-700 / amber-800). |
| [UX-postman-history-global](findings.md#ux-postman-history-global) | P2 · L | History is per endpoint only (50 rows, shared, no sender or environment). There's no "what did I send on Tuesday". | **B first:** a local "my recent sends" list; **A:** a project history API. |
| [UX-examples-text-headers](findings.md#ux-examples-text-headers) | P2 · L | Examples can't store a text body or response headers ([10](screenshots/10-example-text-body-dropped.png)). | **A:** additive fields. |

## Executive summary

A Postman user gets a fast, honest-looking import: a preview with counts and a selectable tree, then a done screen with numbers. The project then mostly works: request auth, `{{variables}}` mid-URL, path variables, disabled params and headers, raw JSON bodies (as Form rows), nested folders and duplicate names all survive.

The trouble is what changes without a word:

- **Environments don't map.** Postman puts the host in each environment; Postboy has one project Base URL and ignores an environment's `baseUrl`, so switching to *Production* kept sending to staging. Only one environment file can come in per import, an environment file alone is refused, and a globals file becomes an environment. An environment imported later starts with blank copies of earlier keys. Those resolve to empty strings behind a **green** chip, and the request went out as `/api//books`.
- **Requests change meaning silently.** Form-data uploads are sent as JSON with the file empty, GraphQL and binary bodies vanish, HEAD/OPTIONS become GET, disabled body rows come back enabled, and one absolute URL lost its host. None of this is in the preview or on the done screen.
- **The login habit breaks.** The test script that stores the token is dropped, and every bearer request then sends an empty token. Nothing points at Extractions.
- **The round trip doesn't come back.** The export writes environment-held values empty and has no environment file.
- **Daily loop:**
  - Ctrl+Enter, Ctrl+S, Ctrl+K, Shift Shift, Copy as cURL, Duplicate and the per-endpoint history all work.
  - Missing: preview tabs, tab reorder, middle-click close, reopening a closed tab, drafts surviving reload, a cross-endpoint history, saving a response to a file, cookies and a timing breakdown.
  - The active tab can open off-screen.

32 findings: 9 P1 (all ⚑), 13 P2 (2 ⚑), 10 P3. 10 are ⚑; 19 are S.

## How the run went

- **Engine: partial dual-agent.** Assessment A (design review) and Assessment B (detector) ran as two isolated sub-agents, plus a separate impeccable `audit` sub-agent. Because the Playwright MCP session was shared with the parent's live walk, Assessment A worked from source and the parent's screenshots instead of its own browser tab. Assessment B's browser overlay was skipped for the same reason; its CLI detector ran: 0 findings on all three targets. Every sub-agent claim was re-checked in source. One was rejected and two were downgraded (see findings.md § Rejected or adjusted). Snapshot persisted: `.impeccable/critique/2026-10-17T16-35-13Z__d-src-components-workspace-importpreviewdialog-tsx.md`.
- **Browser:** Playwright MCP Chromium, 1280×900, Wanderer and Duelist, `contrast-scan.js` on the import dialog (refusal, preview), the Run view with a response, and the response headers.
- **Target API:** a throwaway Bookstore mock on `127.0.0.1:5199` (login, books CRUD, cover upload echo, CORS), so every Send was real.
- **Environment:** Docker was already up and was left running. Vite on 5174 and the mock on 5199 were started and stopped; the browser was closed.

**Journeys covered:**
1. Import fidelity: a hand-built v2.1 collection hitting every listed feature, plus a staging environment file, into a new project; a 120-request collection plus a production environment file into the same project (existing, no integration) with Ignore duplicates; a re-import of the first collection (duplicate handling); the environment-file-alone and four-files-at-once cases; a cURL paste (`--form` file); an OpenAPI file preview.
2. Export round trip: downloaded and diffed against the original.
3. Daily loop: Send/Save keys, tabs (open, overflow, reload restore, drafts), environment switching and variable visibility, sidebar filter and Search everywhere at 137 endpoints, duplicate (code), Copy as cURL, the response viewer (search, headers, copy), history, examples.
4. Terminology and onboarding: first-run screen, handbook, import copy.

**Skipped:** the Electron desktop app live (Ctrl+W checked in `electron/main.js`); a keyboard-only Tab walk through the import dialog; 1100px width; importing as a read-only member (code only); OAuth2 import (unchanged since C3).

### Seeded data (left in the dev DB)

- User **priya.shah@example.com** (password `Postboy-Switch-2026`, `firstOrCreate`) and one web session token from her sign-in.
- Project **Postman Switch Check** (owner Priya), created by the UI import:
  - 137 endpoints, 17 folders, 4 examples, 52 auto-created DTOs, a few history rows;
  - environments `development`, `production`, `Bookstore Staging` (×2, from the re-import) and `Bookstore Production`; Priya's active environment is *Bookstore Staging*.

  Delete the project before re-running this scope; an import can't be `firstOrCreate`d.
- Fixtures (collection, environments, globals, OpenAPI, the exported collection) live in the session scratchpad only.

## Scorecard (first run of this scope)

| Dimension | Score | Why |
|---|---|---|
| Beginner clarity | 2 | Send-block messages are excellent; but silent drops, "DTOs created" and "Request DTO" on imported endpoints, and no Postman ↔ Postboy map. |
| Beginner discoverability | 2 | Import is an icon-only button that isn't on the first-run screen or in the palette; Export sits at the bottom of Settings → Overview. |
| Power-user efficiency | 2 | Core keys work; no preview tabs, reorder, reopen or global history; one environment per import. |
| Keyboard & a11y | 2.5 | Filter → Enter collapses the match's folder; active tab off-screen; tree roles without treeitems. |
| Feedback & states | 1.5 | Nothing tells you what was dropped; an empty variable shows green; Production sends to staging. |
| Import / export fidelity | 1.5 | See the [fidelity table](#fidelity-what-a-postman-collection-becomes). |
| Look & feel (Wanderer) | 3 | Two contrast misses in the import dialog; Run view clean. |
| Look & feel (Duelist) | 3.5 | 0 failures on every scanned screen. |
| Consistency | 2 | Import and export aren't symmetric; the environment model differs from Postman without saying so. |

**impeccable critique (Assessment A):** Import 22/40 · Tab bar 24/40 · Response viewer 25/40. Weakest: Error prevention (import 1), Flexibility (tab bar 1).
**impeccable audit:** 13/20: Accessibility 2 · Performance 3 · Responsive 3 · Theming 3 · Integrity 2.
**Detector:** 0 findings on the import dialogs, the tab bar and the response components (CLI only).

## Fidelity: what a Postman collection becomes

| Postman feature | Result | User told? |
|---|---|---|
| Collection / folder / request auth: Bearer, Basic, API key from a `{{var}}`, OAuth2 Client Credentials / Authorization Code | Kept; collection auth becomes a new project's Default Auth; folder auth is copied onto each request | Partly (handbook only) |
| Explicit `noauth` | Kept as No Auth | n/a |
| Inherit (no auth block) | Kept as Inherit | n/a |
| Digest, Hawk, AWS, NTLM, OAuth1, literal API key | Become Inherit | **Yes**, preview warning |
| Collection variables | Changed: written into every environment; `baseUrl` becomes the project Base URL | Yes, done screen |
| Disabled collection / environment variables | Dropped | No |
| One environment file | Kept as a new environment, not selected; new projects also get empty `development`/`production` | No |
| Several environment files | Only the last one parsed | No |
| Environment file on its own | Refused ("No Postman Collection v2.1…") | Misleading |
| Environment `baseUrl` | Stored, hidden, never used | No |
| `secret`-type values | Plain, shared with every member | No |
| Globals file | Imported as an environment | No |
| Pre-request / test scripts (collection, folder, request) | Dropped | No |
| Saved examples | JSON body and originalRequest kept; response headers and text bodies dropped; order lost | No |
| Request description | Kept (markdown shown as raw text) | n/a |
| Collection, folder, param, header, path-variable descriptions | Dropped | No |
| Disabled params and headers | Kept, disabled | n/a |
| Disabled form-data / urlencoded rows | Imported **enabled** | No |
| Raw JSON body | Kept (opens in Form, Rule 14) | n/a |
| Form-data (text) | Changed: sent as `application/json` | No |
| Form-data file field | Empty text value | No |
| Urlencoded | Kept | n/a |
| GraphQL body | Dropped (non-goal) | No |
| Binary / file body | Dropped | No |
| HEAD / OPTIONS | Become GET | No |
| Path variables (`:bookId` + value) | Kept | n/a |
| Nested folders | Kept; sibling order lost | n/a |
| `{{var}}` mid-URL | Kept | n/a |
| Absolute URL on another host with an `/api/` segment | Host and prefix stripped (`/summary`) | No |
| Duplicate request names | Both kept; sidebar tells them apart by path, preview doesn't | n/a |

**Export round trip:** the collection name becomes the project name; the collection description is dropped on import, so it never comes back; collection-origin variable values are written empty; no environment file; form-data becomes raw JSON; folder auth is flattened onto every request; folders are listed before requests; text examples come back with empty bodies; HEAD/OPTIONS come back as GET.

## Beginner experience

The first screen offers "Create your first project" and a quick request, but not Import ([01](screenshots/01-first-run-no-import.png)); the import entry is an unlabelled upload icon in the top bar. The import dialog is calm and the preview reassures ("nothing is flattened", "never overwrites"). After import, though, **No Environment** is selected ([04](screenshots/04-after-import-no-environment.png)). The first Send explains itself perfectly ("Send blocked — 2 unresolved variables… Select an environment that defines them"). Picking *development* instead makes every imported placeholder resolve to an empty string, behind a green chip.

## Power-user experience (Postman lens)

**What works like Postman:**
- Ctrl+Enter, Ctrl+S, Ctrl+K, Shift Shift (multi-word, ranked), Ctrl+1–9;
- Copy as cURL with resolved values, and Duplicate from the row and context menu;
- per-endpoint History with Load into Run, and examples opening in their own tab;
- the request description in the header, and the PROD tag on *Bookstore Production*.

**What breaks the habit:**
- every single sidebar click opens a permanent tab (7 clicks, 7 tabs, and the active one off-screen ([09](screenshots/09-active-tab-offscreen.png)));
- no drag to reorder, middle-click close, reopen closed tab or duplicate tab;
- unsaved drafts and last responses vanish on reload;
- no global history;
- environments that don't switch hosts;
- `Ctrl+Shift+S` opens Workflows where Postman saves-as, and Ctrl+W on desktop is swallowed silently;
- the response viewer has no save to file, no cookies (the browser can't read `Set-Cookie`) and no timing breakdown, and its body is capped at 288px.

## Look & feel

| Theme | Screen | Checked | Real failures |
|---|---|---|---|
| Wanderer | Import refusal | 6 | 1: error text `#fb2c36` on `#f9dfde`, **3.02:1** |
| Wanderer | Import preview (auth warning) | 71 | 1: warning `#bb4d00` on `#f8ead8`, **4.25:1** |
| Wanderer | Run view + response | 131 | 0 (URL overlay 1:1 is the known false positive) |
| Duelist | Import preview | 71 | 0 |
| Duelist | Run view + response | 131 | 0 |
| Duelist | Response headers | 120 | 0 |

Both themes read as one instrument. The import dialog is the one surface still using `red-500` and amber-700 on a tint in light. Unselected tree rows fade to `opacity-60`; the audit sub-agent estimates about 2:1, not measured.

## What's working

- **Beginner:**
  - Send-block copy that names the variable and the fix;
  - the preview's "nothing is flattened / never overwrites" reassurance;
  - "Variables to fill in" on the done screen;
  - the OpenAPI preview's plain-language "What the import will do" (still true from the baseline).
- **Power:**
  - auth inheritance mapped faithfully, including explicit No Auth;
  - path variables with values;
  - disabled params and headers preserved;
  - Search everywhere across 137 endpoints, telling duplicate names apart by path;
  - Copy as cURL;
  - History → Load into Run;
  - the PROD guard on a production-named environment.
- **Look:** 0 Duelist failures; method colours and the unsaved dot read instantly; the import progress log is announced.

## Resolved since last run

None of the baseline's open items were in this scope. Re-checked: the OpenAPI import preview still holds up live, and the import tree search's missing focus ring (part of the baseline's `UX-a11y-weak-input-focus` list) is fixed (706871b, `PostmanImportTree.tsx:114`).

## Recommended next sessions

1. **`/ux-audit fix`:** `UX-import-api-strip-host`, `UX-import-error-contrast-light`, then `UX-variable-empty-resolves-green`, `UX-tabs-active-offscreen`, `UX-sidebar-filter-enter-collapses`, `UX-import-folder-order`, `UX-import-env-not-selected`.
2. **Your calls:** the environment base URL (B, shared with `UX-sync-no-base-url`), then the environment-aware import (A, with the ADR 032 amendment), which unlocks the export environment file (`UX-export-roundtrip`).
3. **An import-fidelity slice:** the kept/changed/dropped report, the token-script → extraction rule, text-only form-data → urlencoded, and names in the preview tree.
4. **A tab/response pass for Postman parity:** preview tabs, reorder, reopen, drafts across reload; save response, timing, a taller body.
5. **Docs:** a "Coming from Postman" handbook page.
