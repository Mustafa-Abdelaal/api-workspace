# U2 lab: how 15 JSON viewers show a big response

Survey done 2026-12-17 for [U2](../U2-json-response-readability.md). Most rows come from reading each tool's source on its default branch that day, because docs lag. "Source" below means the default branch on 2026-12-17; a shipped build may be older. Labels: **verified** (read in source, docs or a release note), **reported** (secondary source, or a primary I could not open), **not found** (looked and did not see it, which is weaker than "absent").

## At a glance

| Tool | Tree or text | Current path shown | Copy path | Fold to a level | Count on folded node | Table for arrays of objects | Filter language | Size guard |
|:--|:--|:--|:--|:--|:--|:--|:--|:--|
| Postman | Text editor | Not found | Not found | Not found | Not found | Preview "display as tables" (verified) | JSONPath | "Max response size" setting, 50 MB default (reported, 2024) |
| Insomnia | CodeMirror 5 text | Not found | Not found | Not found | Fold marker `↤N↦` (verified; whether N counts items or lines not checked) | Not found (CSV viewer only) | JSONPath (jsonpath-plus) | 5 MB hidden, 100 MB hard (verified) |
| Bruno | CodeMirror 5 text, plus a tree "Preview" (react-json-view) | Not found | Not found (copy value only) | Not found | Not checked | Not found | JSONPath (jsonpath-plus) | 10 MB preference, max 500 MB (verified) |
| Hoppscotch | CodeMirror 6 text | Bottom outline bar, with a sibling list per segment (verified) | Not found | Not found | "(N fields)" / "(N items)" (verified) | Not found | jq (WASM) since 2026.1.0, replacing JSONPath (verified) | None found |
| Yaak | CodeMirror 6 text | Top-right breadcrumb since 2026.8.0, click filters to that node (reported) | Not found | Not found | Not found | Not found (CSV/TSV viewer only) | JSONPath (Rust port of jsonpath-plus with step and depth caps) | 2 MB banner (verified) |
| Chrome DevTools Preview | Object tree | Not found | "Copy property path" (verified) | "Expand recursively" only | Inside the inline preview | Not found | Find, regex, up to 10,000 nodes (verified) | Arrays over 100 bucketed, strings over 10,000 chars collapsed (verified) |
| Firefox JSON viewer | Tree | Bottom breadcrumb with type icons, Firefox 154 (verified) | Not found | Collapse All / Expand All | Length bubble `(N)` (verified) | Not found | Substring on key + value, ancestors kept (verified) | Auto-open to level 7 only under 100 KB; Expand All capped at 100,000 nodes; arrays over 100 bucketed since 146 (verified) |
| jless (CLI) | Tree | Status bar | `yp`, `yb`, `yq` copy path in three styles (verified) | Collapse siblings | `(3)` plus inline preview (verified) | Not found | Regex, linear time (verified) | Flat row array in memory (verified) |
| fx (CLI) | Tree | Status bar | `y`+`p` (verified) | Keys `1`–`9` (verified) | First key preview (verified) | Not found | Full JavaScript (goja) with a 2 s preview watchdog (verified) | — |
| gron (CLI) | `path = value` lines | Every line is its own path | Implicit | — | — | — | grep | Exact numbers via UseNumber (verified) |
| VS Code JSON | Text | Breadcrumbs, sticky scroll on by default since 1.87 (verified) | "Copy Breadcrumbs Path" in 1.108 (reported) | "Fold Level 1–7" (verified) | Not found | Not found | Find, regex | 20 MB / 300K-line large-file mode; folding capped at 5,000 regions; outline at 5,000 items (verified) |
| Gitpod (now Ona) | Same as VS Code: runs OpenVSCode Server unmodified (verified) | — | — | — | — | — | — | — |
| JSON Crack | Graph (ELK layout) | In a node dialog | Copies `$["a"][0]` from the node dialog (verified) | Not found | `{N keys}` / `[N items]` (verified) | Not found | Search visible nodes | 1,200-node cap on the site (verified), then an upsell |
| Datasette | Table | Database → table → row only | — | — | — | Yes, the whole product is tables (verified) | SQL, facets on JSON arrays (verified) | Cells cut at 2,048 chars (verified) |
| GitHub code view | Text | Sticky first line (reported, 2023) | — | — | — | — | — | JSON is not a code-navigation language (verified); previews under about 2 MB (reported) |

## What stands out

- **Showing where you are** is new and spreading. Firefox (Aug 2026), Yaak (Sep 2026) and Hoppscotch all added a path display. VS Code has had sticky scroll on by default since Feb 2024. Postman, Insomnia, Bruno and Chrome have none.
- **Copy path** exists in Chrome, jless, fx, JSON Crack and VS Code, but not in Firefox and not in any of the five API clients. Bruno's tree copies a node's value, not its path.
- **Fold to a level** exists only in VS Code and fx. Every other tool has "collapse all" or nothing.
- **A table for a list of records** exists only in Postman's Preview and in Datasette.
- **A contract overlay on the response tree** exists nowhere. Apidog lists problems as JSONPath sentences, Postman shows an orange dot and a list, and editors put squiggles in text. See the main report, question 7.
- **Size guards are thresholds plus a button.** Nobody except jless keeps a flat row model, and none of the React JSON viewer libraries I checked (react-json-view-lite 2.5.0, @uiw/react-json-view 2.0.0-alpha.46, @textea/json-viewer 4.0.1) mention virtualization in their README.

## Pictures

- Postman filter: https://assets.postman.com/postman-docs/v11/response-pane-filter-v11-35-4.jpg
- Postman search: https://assets.postman.com/postman-docs/v12/response-pane-search-v12-10.png
- Bruno JSONPath filter: https://raw.githubusercontent.com/usebruno/bruno-docs/main/images/screenshots/v4/chores/filter-with-jsonpath.webp
- Yaak breadcrumbs (2026.8.0 changelog): https://assets.yaak.app/uploads/yaak-breadcrumbs-pink-arrow-FdPqJ_1360x1157.png
- Insomnia main window: https://raw.githubusercontent.com/Kong/insomnia/develop/screenshots/main.png
- Chrome Preview tab: https://developer.chrome.com/static/docs/devtools/network/reference/image/the-preview-tab.png
- VS Code JSON go-to-symbol: https://code.visualstudio.com/assets/docs/languages/json/gotosymbol.png
- Datasette facets on a JSON array: https://latest.datasette.io/fixtures/facetable?_facet_array=tags

## Where each row came from

| Tool | Source read | Date of source |
|:--|:--|:--|
| Postman | [Responses docs v11/v12](https://learning.postman.com/v11/docs/use/send-requests/response-data/responses.md), [settings](https://learning.postman.com/docs/getting-started/installation/settings/general-settings), [forum: large responses](https://community.postman.com/t/postman-crashes-when-handling-large-responses/62014) | Docs undated; forum June 2024 |
| Insomnia | [Kong/insomnia](https://github.com/Kong/insomnia) source: `code-editor.tsx`, `common/constants.ts` | Default branch, 2026-12-17 |
| Bruno | [usebruno/bruno](https://github.com/usebruno/bruno) source and [bruno-docs](https://github.com/usebruno/bruno-docs) | Default branch, 2026-12-17 |
| Hoppscotch | [hoppscotch/hoppscotch](https://github.com/hoppscotch/hoppscotch) source; [changelog](https://docs.hoppscotch.io/documentation/changelog.md) (jq in 2026.1.0, opened by me) | Jan–Feb 2026 release |
| Yaak | [mountain-loop/yaak](https://github.com/mountain-loop/yaak) source (`ResponseBreadcrumbBar.tsx`, `crates/yaak-filter`); [changelog 2026.8.0](https://yaak.app/changelog/2026.8.0) | 2026-09-17 |
| Chrome | [devtools-frontend](https://github.com/ChromeDevTools/devtools-frontend) `ObjectPropertiesSection.ts`, `JSONView.ts`; [Network reference](https://developer.chrome.com/docs/devtools/network/reference) | Source 2026-12-17; docs 2024-07-16 |
| Firefox | [firefox source, devtools/client/jsonview](https://github.com/mozilla-firefox/firefox); [Firefox 154 notes](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/154) (bug 1850288, opened by me); [bug 1901215](https://bugzilla.mozilla.org/show_bug.cgi?id=1901215) | 2026-08-18 |
| jless | [PaulJuliusMartinez/jless](https://github.com/PaulJuliusMartinez/jless), [user guide](https://jless.io/user-guide) | v0.9.0, 2023-07-16 |
| fx | [antonmedv/fx releases](https://github.com/antonmedv/fx/releases) and source | 40.0.2, 2026-11-20 |
| gron | [tomnomnom/gron releases](https://github.com/tomnomnom/gron/releases) | v0.7.1, 2022 |
| VS Code | [JSON docs](https://code.visualstudio.com/docs/languages/json), [breadcrumbs](https://code.visualstudio.com/docs/editing/editingevolved#_breadcrumbs), source `folding`, `stickyScroll` | 1.87 Feb 2024; 1.108 Jan 2026 |
| Gitpod / Ona | [openvscode-server README](https://raw.githubusercontent.com/gitpod-io/openvscode-server/main/README.md) | 2026-12-17 |
| JSON Crack | [jsoncrack.com/editor](https://jsoncrack.com/editor) and source | 2026-12-17 |
| Datasette | [datasette-pretty-json](https://datasette.io/plugins/datasette-pretty-json), [live demo](https://latest.datasette.io/fixtures/facetable?_facet_array=tags) | 1.0a49, 2026-12-15 |
| GitHub | [Navigating code on GitHub](https://docs.github.com/en/repositories/working-with-files/using-files/navigating-code-on-github), [code view blog](https://blog.github.com/engineering/architecture-optimization/crafting-a-better-faster-code-view/), [discussion #48301](https://github.com/orgs/community/discussions/48301) | 2023 |
