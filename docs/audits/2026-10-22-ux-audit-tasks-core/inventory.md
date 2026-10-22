# Hidden-only inventory — 2026-10-22 (`/ux-audit tasks core`)

Every entry point of the core capabilities in `docs/product/features.md`, found in source (`frontend/src/`), classed
as **visible** (a labelled control always on the screen where the job starts), **conditional** (visible only in a
state), **inside-menu**, **hover-only**, **right-click**, **double-click**, **typed** (syntax or URL), **shortcut** or
**palette**. Owner preference 17: a capability with no visible way in is a finding. Key hiding classes were
re-checked by the coordinator (`ProjectNavItem.tsx:185`, `EndpointRow.tsx:300/373`, `CurlImportDialog.tsx:229-241`).

**Row actions, the pattern behind many rows below.** An endpoint row's action cluster (favorite, edit, duplicate,
delete) is `w-0 group-hover:w-[106px]` and exists only when the sidebar is ≥ 257px wide (`EndpointRow.tsx:300`);
between 150 and 256px it becomes a "…" trigger that is `opacity-0 group-hover:opacity-100` (`EndpointRow.tsx:373`).
The default sidebar is 256px and folder nesting narrows rows further, so by default the hover "…" is what you get.
Folder rows use the same pattern (`FolderRow.tsx:371/410`). Every row also has a right-click menu.

## No visible entry point (findings)

| Capability | Only ways in | Evidence |
|---|---|---|
| **Project Settings** and everything in it: Default Auth, Login Token Automation, Default Headers, Members, Contract Health, Integrations | Hover gear on the project row (`hidden group-hover:flex group-focus-within:flex`), the Base URL chip's popover, palette, deep link | `ProjectNavItem.tsx:185`; `URLBar.tsx:169`; `CommandPalette.tsx:206` |
| **Personal override** | Hover a `{{var}}` chip (mouse-only: `aria-hidden`, `tabIndex -1`, rendered only while the field is unfocused); type `{{` in a new Global variable's name | `variableChips.tsx:133/231/257`; `GlobalVariablesPanel.tsx:155/229/267` (VAR-OVERRIDE-ADD) |
| **Store a value from a response** ("Use as variable") | Hover a JSON tree leaf | `UseAsVariableButton.tsx:127`; `JsonTreeNode.tsx:177` (Extraction *rules* are visible via the Extractions tab) |
| **Move an endpoint into a folder** | Hover drag grip; the Folder picker in the Edit modal, which opens only from hover, "…" or right-click; no "Move to…" item for endpoints (folders have one) | `EndpointRow.tsx:200/320/386/416`; `EndpointFormModal.tsx:482` |
| **Rename an endpoint** | Edit modal via hover pencil, hover "…" or right-click; no double-click or inline rename | `EndpointRow.tsx:320/386/416` |
| **Rename a folder** | Double-click, hover pencil, hover "…", right-click | `FolderRow.tsx:343/375/417/444` |
| **Create a subfolder** | Hover tray, hover "…", right-click | `FolderRow.tsx:383/421/448` |
| **Favorite, duplicate, delete an endpoint** | Hover cluster, hover "…", right-click | `EndpointRow.tsx:306/328/350/380/390/395/405/420/425` |
| **Search everywhere / command palette** | Shift twice, Ctrl+Shift+K; no clickable opener (the sidebar magnifier is the endpoint filter only) | `useDoubleShift.ts:25`; `WorkspacePage.tsx:725/817`; `FolderTreePanel.tsx:666` |
| **Edit / duplicate / delete a workflow from the sidebar** | Hover tray (Edit is also reachable by opening the workflow) | `ScenarioSuitePanel.tsx:282` |
| **Edit or delete a contract field, a nested resource, an example; delete a resource** | Hover icons | `FieldRow.tsx:147`; `ResourceContractTree.tsx:220`; `ExampleManager.tsx:269`; `ResourcePanel.tsx:229` |

## Visible only inside a menu or after a state change

| Capability | Way in | Evidence |
|---|---|---|
| One-off request while any tab is open | Import ▾ → Import cURL → Run Only. "Or send a quick request" shows only in the empty state; the tab bar has no "+" | `WorkspacePage.tsx:184/226/269`; `CurlImportDialog.tsx:400`; `TabBar.tsx` |
| Copy as cURL | `>_` "cURL actions menu" in the URL bar (+ Ctrl+Shift+C) | `URLBar.tsx:404/415` |
| Import from cURL | Import ▾ in the top bar (+ Ctrl+Shift+U); the URL bar's `>_` only while the URL is empty | `TopBar.tsx:325/337`; `URLBar.tsx:392` |
| Create a workflow (once one exists) | Workflows "+" dropdown | `ScenarioSuitePanel.tsx:152` |
| Load a history entry into Run | Expand the row first | `JournalRow.tsx:61` |
| Add a variable to one environment | Behind the environment's expand chevron | `GlobalVariablesPanel.tsx:1047` |
| Create a Resource from the Contract view once anything is set | "Link a Resource…" select → Create new… ("Save as Resource" on a 2xx response is visible) | `ResourceLinker.tsx:112`; `RequestPanel.tsx:705` |
| Save from the Scratchpad | "Save as Endpoint…" (after a response) opens a dialog titled **Import from cURL** with no name, project or folder field; the name is the last path segment and auth is the cURL's (`none`), not inherited | `ScratchpadPanel.tsx:138`; `CurlImportDialog.tsx:229-241/301` |

## Visible (no finding)

Query params (Params tab, Bulk Edit; typing `?k=v` syncs), endpoint auth (Auth tab, summary card), Save as Example
(response header), switch environment (top bar select; also Ctrl+Shift+E and palette), Variables panel (top bar
braces icon), Project/All-environments variables (Project tab "Add Variable"), Add Environment, Extraction rules
(Extractions tab, Templates ▾), drift (summary card, Validation tab), History tab, create project (sidebar "+"),
root folder (sidebar icon), workflow steps, thread count and Run (inside the workflow).

Dead code noted: `EndpointDetailView.tsx` (has an Edit button, never rendered). `FolderRow` receives
`onAddEndpoint` but only passes it down: there is no per-folder "new endpoint" action.
