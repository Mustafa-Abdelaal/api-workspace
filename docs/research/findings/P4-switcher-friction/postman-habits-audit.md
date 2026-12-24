# Postman habits a switcher brings without noticing: audit against Postboy (2026-12-17)

Postman column: Postman's own docs (v11 Learning Center, read 2026-12-17) unless marked. Postboy
column: read in this repo at `5f1a302` (`frontend/src/components/ShortcutsDialog.tsx`,
`electron/main.js`, `TabBar.tsx`, `docs/product/features.md`, `PostmanWordsDialog.tsx`).
Status: **same** (works as in Postman), **differs** (works, other key or place), **missing**.

## Keys

| Habit | Postman | Postboy today | Status |
|---|---|---|---|
| Send | Ctrl/⌘+Enter | Ctrl/⌘+Enter, and Enter in the address field | same |
| Save | Ctrl/⌘+S | Ctrl/⌘+S | same |
| Close tab | Ctrl/⌘+W | Alt+W. On desktop Ctrl/⌘+W is swallowed and does nothing (`electron/main.js:78-90`); in a browser it closes the browser tab | differs |
| New tab | Ctrl/⌘+T (Navigating Postman) | No key; "+" after the last tab opens a quick request | differs |
| Reopen closed tab | Ctrl/⌘+Shift+T (Postboy's own "In Postman" column) | Alt+Shift+W | differs |
| Next / previous tab | Ctrl+Tab / Ctrl+Shift+Tab (Postboy's "In Postman" column) | Alt+Shift+] / [ | differs |
| Tab 1–9 | Ctrl/⌘+1–8 | Ctrl/⌘+1–9 | same |
| Search | Ctrl/⌘+K | Ctrl/⌘+K (endpoints), Shift twice (everything) | same |
| Focus URL | Ctrl/⌘+L | Ctrl/⌘+L | same |
| Import | Ctrl/⌘+O | Ctrl/⌘+O | same |
| Beautify body | Ctrl/⌘+B (Postboy's "In Postman" column) | Ctrl/⌘+Shift+F | differs |
| Console | Ctrl+Alt+C | No console | missing |
| Shortcut list | Ctrl/⌘+/ | `?`, with an "In Postman" column | differs, helped |

## Tabs, variables, request and response

| Habit | Postman | Postboy today | Status |
|---|---|---|---|
| Single click opens an italic preview tab; double-click or an edit keeps it | Navigating Postman | Same gesture (UX-tabs-postman-gestures) | same |
| Unsaved dot on the tab; asked on close | Navigating Postman, settings | Dot in the close slot; asked on close | same |
| Tab right-click: duplicate, close others, close all | Navigating Postman | Right-click has Split Right / Split Down; the rest not checked | not checked |
| `{{name}}` variables, narrowest scope wins | Variables page | `{{name}}` chips; scopes session, your override, environment, project, Global | same idea, other names (word map covers it) |
| Unresolved or empty variable is visible before Send | Not confirmed on the Postman docs pages read | Amber chip when empty, a note after Send naming each empty variable | same |
| `{{$guid}}`, `{{$timestamp}}`, `{{$randomInt}}` | Dynamic variables list | Not supported; import declares them as empty variables | missing (backlog DYNAMIC-VARIABLES, P2) |
| Send button right of the URL, response below | Default two-pane layout | Same place; response below, full-screen and split views | same |
| Body types none, form-data, urlencoded, raw, binary, GraphQL | Parameters page | Fields, Urlencoded, Raw, Form-data, Binary; no GraphQL | differs ("Fields" is the JSON form) |
| Auth "Inherit from parent" | Auth docs | Inherit from Project; folders carry no auth | differs (word map says so) |
| Code snippets | Generate code snippets page (about 35 targets) | Copy as cURL, fetch, Python | differs |
| Save response as example | Responses page | Save as Example | same |
| History of every send | History tab, synced | Team History, last 50 per endpoint; My recent sends in this browser | differs |
| Console with raw request, redirects, script logs | Console page | None. History and Copy bug report show what was sent | missing |
| Cookies tab and cookie jar | Request basics | None (hard limit in `00-context.md`) | missing by rule |
