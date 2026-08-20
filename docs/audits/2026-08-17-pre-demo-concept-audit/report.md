# Postboy — Pre-Demo Combined Critique + Audit + Concept Coherence

**Date:** 2026-08-17 · **HEAD:** `ca3179e` (working tree clean)
**Full interactive report:** https://claude.ai/code/artifact/109aea89-1e25-4c0a-bcd4-1318805cfe16 (static mirror: `artifact.html` in this directory) — this file is the durable, repo-committed copy per `CLAUDE.md` §10.

`Method: quad-agent (A: design-review · B: detector+evidence · C: 5-dimension technical · D: concept coherence)` — no degradation. All four ran as isolated Task-tool sub-agents against the live dev stack (Vite `:5175` / Laravel `:8010`), logged in as the seeded `test@example.com` account. No lane saw another lane's output before synthesis; Lane D was additionally barred from reading the prior audit reports until after its own findings were written.

| Lane | Brief |
|---|---|
| **A** — Design Review | Nielsen heuristics, cognitive load, personas, design specificity. No deterministic tooling. |
| **B** — Detector + Evidence | `detect.mjs` + live overlay + measured WCAG math + literal wire capture. Evidence only, no judgment. |
| **C** — Technical Audit | 5 dimensions (a11y, perf, theming, responsive, implementation integrity) + backend integrity + re-verification of the 08-13 P1s. |
| **D** — Concept Coherence | **New lane.** Traces the *concept*, not the screen: duplicated ownership, hardcoded assumptions, silent branches. |

**Verification note.** The Playwright MCP browser can only host one session, so Lanes A, B and C each fell back to driving an independent Chromium via the repo's own `@playwright/test` install — the same CDP-backed engine `e2e/release-gate/*.spec.ts` runs on, which per `CLAUDE.md` §9 is the trustworthy one. This was an improvement, not a degradation: it gave real `getComputedStyle`, real canvas-based sRGB math, and real `request.headersArray()` on the wire.

**Scope note.** Every recommendation in this report stays inside `docs/phase-6.md` § Guardrails and `PRODUCT.md` Capabilities & Constraints: the client remains the sole request dispatcher, no backend request orchestration, no assertion DSL or scripting engine, no realtime/WebSocket, no plugin system, single-level Resource inheritance.

---

## 0. Fix status — appended as findings are closed

The finding sections below are preserved as written on 2026-08-17. This table is the current
state; where the two disagree, this table wins.

| Landed | Findings closed | Commit |
|---|---|---|
| 2026-08-18 | §10 quick wins #3–#10: F-A1 (P0 `auth_config` wipe), folders P0 cycle hang, folders P0 keyboard re-parenting, folder/drag-handle a11y attributes, F-V1 + F-B3 session tier, the last two `ring-ring/50`, F-O1 `not_an_object`, and the six stale doc lines | `a361008` |
| 2026-08-18 | **F-V5** `resolveJsonPath` returns `null` for a non-primitive leaf · **F-O2** string `expected` round-trips its type (incl. `eq ""`) · **F-A2** `api_key` accepts the `{{var}}` form its own autocomplete inserts, preview no longer double-wraps · **F-A7** `'inherit'` previews the project's resolved auth header, and the preview is suppressed when an explicit `Authorization` header makes it a lie · **F-A5** the Login-Token-Automation default variable is now `token`, matching the bearer fallback and the importer, and a `{{token}}`-form key is unwrapped before the write | `7dede36` |
| 2026-08-18 | **F-B1** the Postman importer templates a detected `baseUrl` collection variable into `project.base_url` as `{{baseUrl}}` instead of duplicating it as a plain literal, so editing Project Settings → Base URL after import is no longer permanently inert · **F-A9** "Edit as cURL" now carries a `-u user:pass` flag through as a literal `Authorization: Basic …` header on Apply, matching what curl would actually send, instead of silently dropping it · **F-V2** `URLBar`/`HeadersEditor`/`ParamsEditor`/`AuthPanel`/`FormBodyEditor` now resolve variable chips against the open tab's own `projectId`, not the sidebar's `selectedProjectId`, so a chip can no longer render resolved/green against a different project than Send actually dispatches to | `2e1962b` |
| 2026-08-18 | **F-A8** single-request Send now shares `resolveRequestAuthHeaders` with both Workflow dispatch paths instead of inlining its own resolver, so an `auth_config` missing its own `type` (e.g. every Postman-imported bearer endpoint) resolves auth instead of silently sending none · **F-H4** the Workflow step dry-run header preview now dedupes project default headers before merging, matching the real-run builder · **F-A3** `bearer` gained an optional `scheme` override (default `Bearer`, for `Token`/`ApiKey`-style APIs) and `api_key` gained a `keyLocation: 'header' \| 'query'` toggle, wired into all three request builders (Send, Workflow real run, Workflow dry run) and both auth editors (`AuthPanel`, `StepAuthFields`) | `d445e80` |
| 2026-08-18 | **F-V4** the top-bar environment selector now also calls the server-side `activate` mutation (mirrors `GlobalVariablesPanel`), instead of only writing the client-local store · **F-V3** `useExecuteRequest`, the Workflow dry-run builder, Login Token Automation, chip resolved/unresolved state, and the Base URL chip now all resolve the active environment through `useGoverningEnvironment(projectId)` instead of the raw global `activeEnvironmentId`, so none of them can resolve a foreign project's environment · **F-A10** the `Authorization` header value is now redacted (`[redacted]`) before a request is persisted to shared, per-endpoint request history — the real value still goes out on the wire and into the client-only journal · Folders P0 (second half) — `FolderService::update` now locks the folder plus every ancestor row walked during cycle detection inside a transaction, closing the race (not just the hang) that let two concurrent re-parents create a cycle · Folders P0 a11y (second half) — `FolderTreePicker` is now a real ARIA listbox with full keyboard operability (Arrow keys navigate/expand/collapse, Enter/Space selects), closing the "Move to…" picker's keyboard dead end left after `KeyboardSensor` registration | `6389daa` |
| 2026-08-18 | **F-B2** `BaseUrlSource` now names the actual winning scope (`session`/`environment`/`project-variable`/`global`/`project`/`none`) instead of collapsing every variable win into one `'environment-override'` label, and the chip's "edit this" CTA opens the Variables panel's Global tab only when a global variable is actually winning (previously always Project) · **F-B4** "Copy/Preview/Edit as cURL" before the first Send now reuses `useExecuteRequest`'s own request builder (`buildRequestPreview`, newly extracted) instead of a separate naive fallback, so it interpolates `{{baseUrl}}`, includes project default headers and resolved auth, and reflects the live form body — matching exactly what Send would fire · **F-H1** every header write in all three request builders now goes through a case-safe setter (`headerDedupe.ts`'s new `setHeader`), so a key differing only by case from an earlier write replaces it instead of surviving as a second key that `fetch`'s `Headers` constructor merges into one comma-joined wire value · **F-H2** the Workflow real-run and dry-run builders now set the Content-Type default *before* the step's own headers are applied (matching `useExecuteRequest.ts`), so an explicit step `Content-Type` header is no longer silently overwritten by the auto-default · Folders — the sidebar tree now names each row's nesting depth in its accessible name and exposes an expanded folder's contents as a named ARIA group, closing the worst of "no tree semantics anywhere in the sidebar" without the higher-risk full `role="tree"`/`"treeitem"` conversion (which would require a roving-tabindex keyboard model this pass didn't build) | `5f42ed6` |
| 2026-08-18 | **F-H3** `endpoints.headers` is now a persisted, nullable JSON column (additive, mirrors the already-shipped `query_params` field exactly) — headers configured on an endpoint's Headers tab now survive a refresh/reopen instead of living only in the ephemeral per-tab draft; edits debounce-autosave via the same `useUpdateEndpoint` mutation `ParamsEditor` already uses · Folders — `FolderService` now enforces a server-side max nesting depth of 20 levels on both create and re-parent (`assertWithinDepthLimit`, reusing the existing cycle-safe ancestor walk), closing "32+ levels accepted server-side"; the sidebar tree also stops adding further visual indentation past depth 3 so a deep tree stays legible instead of collapsing to an unreadable sliver · `ROLE_COLORS`/`TYPE_COLORS` light-theme contrast/consistency fixes (`-500`→`-700`, `-600`→`-700`), same class of fix as the already-shipped `MethodBadge` `-600`→`-700` sweep | `b3222e7` |
| 2026-08-18 | New P1 (§4, "validated against white") — `MethodBadge.tsx`'s `-700` fix passed only against `background` (white, 4.81:1) and measurably failed (3.76–4.30:1) against the `--sidebar`/`--sidebar-accent` tokens rows actually composite onto; POST/PUT/PATCH bumped to `-800` (verified ≥4.30:1 minimum across sidebar-row/sidebar-accent/tab-strip, up to 6.37:1), GET/DELETE left at `-700` (already passing) · **F-O3** the Postman importer now walks collection→folder→request `auth` inheritance (a request's own auth always wins; an explicit `noauth` opts out without inheriting) instead of only reading `item.request.auth`, extracts the real bearer token value out of Postman's `auth.bearer` array into the endpoint's `auth_config` (previously `auth_type` was set with no `auth_config` at all — the exact F-A8 reachability gap for every imported bearer endpoint), and maps a request's own headers onto the endpoint's now-persisted `headers` field (F-H3) instead of only onto its examples | `1406a5e` |
| 2026-08-18 | Folders backlog "Toast + Undo on every folder mutation" — a folder re-parent (drag or the "Move to…" picker) and an endpoint move that changes its folder now capture the item's pre-move `parent_id`/`order` and offer an Undo action on success · **F-A6** (partial) `useRefreshAuthToken` now attaches project default headers to the Login Token Automation request, matching every other dispatch path (non-JSON bodies and header/`Set-Cookie` token sources remain open) | `1406a5e` |
| 2026-08-18 | §5 P1 "a folder drag can only re-parent" — a folder row is now split into three drop bands while dragging (`lib/folderTree.ts`'s `resolveDropPosition`/`computeFolderMoveTarget`, unit-tested): the outer thirds insert the dragged folder as a sibling before/after the target (shown as an insertion line), the middle third keeps the existing re-parent-as-child behavior (shown as the existing ring highlight) — closing the false `README.md` reordering promise this same finding named. Also fixed the one remaining `order: length`-vs-`max(order)+1` scheme straggler (`FolderTreePanel.tsx`'s root-folder creation) | `8dea9a3` |
| 2026-08-18 | **F-O4** a Workflow step body can now be a JSON array, not just a flat object — `types/scenario.ts`'s new `ScenarioStepBody` union, `stepDraft.ts`'s `parseJsonField` accepting arrays, `defaultForm` forcing `bodyMode: 'raw'` when a loaded step's body is an array (the Form row-editor is flat-object-only and would otherwise silently drop it on save); no backend change needed — `HasScenarioStepRules`'s existing `array` validation rule already accepted a JSON array, confirmed by a new regression test — closing the "no concurrency test can be written against a bulk endpoint" gap. Also closed the small "Space on a row does not preventDefault" P3 (`FolderRow.tsx`, `EndpointRow.tsx`) — Space no longer also scrolls the sidebar when toggling a folder or opening an endpoint via keyboard | `a539de6` |
| 2026-08-18 | §2.7 suspected finding — a `field neq` assertion (`scenarioAssertions.ts`) now requires the field to exist, instead of passing unconditionally whenever it's absent; a typo'd `path` used to silently green a `neq` assertion that never inspected any real value. **F-H6** — `project_default_headers.key` is now trimmed in both `Store`/`UpdateProjectDefaultHeaderRequest::prepareForValidation()` before the uniqueness check runs; previously a leading/trailing-space variant of an existing key passed the DB's case-insensitive-but-PAD-SPACE unique check and created a second row the frontend's own `normalizeHeaderKey()` silently collapsed back into one, dropping it from what was actually sent. A broad re-verification pass against this session found the remaining §10/§11 backlog items (bare `-400` sweep, `muted-foreground` ladder, `ring-ring/50`, `TYPE_COLORS` divergence, folder empty-state void, cycle-safe descendant helpers, folder delete-dialog endpoint count) already closed by prior commits beyond what this table tracked; `buildExecutionRequest()` consolidation, full ARIA tree semantics, and F-A6's remaining OAuth2-shaped gaps (non-JSON login bodies, header/`Set-Cookie` token sources) remain open and out of scope for a single session (OAuth2 is deferred to backlog per `CLAUDE.md`) | `6a6031f` |
| 2026-08-18 | §5 P2 "the tree is O(n²) by construction" — `FolderTreePanel.tsx`'s `childrenOf`/`endpointsInFolder` no longer re-filter the full `folders`/`endpoints` arrays on every call; both are now `useMemo`-built `Map<parentId, Folder[]>`/`Map<folderId, Endpoint[]>` lookups, built once per data change instead of per row per render. Also closed the "one query subscription per row" half of the same finding — `FolderRow.tsx` no longer calls `useFolderList(projectId)` itself; it receives the project's full folder list as an `allFolders` prop threaded down from `FolderTreePanel`'s single read, used only by the "Move to…" picker. A re-check of the report's other §5 P2 item ("three parallel cycle/descendant implementations") found `lib/folderTree.ts`'s `collectDescendantFolders` already cycle-safe (visited-set guarded) and `FolderTreePicker.tsx`'s `subtreeContains` no longer present — both already consolidated by prior commits beyond what this table tracked. Frontend-only, no contract/behavior change. | `22a84b8` |
| 2026-08-19 | Full re-verification pass (this session) against current HEAD found the overwhelming majority of §0/§0.1/§10/§11 already closed beyond what this table tracked: the entire bare `-400` sweep, the `muted-foreground/{30,50,60}` ladder, both remaining `ring-ring/50` sites, `ROLE_COLORS`, all four `TYPE_COLORS` copies (all now `-700`, no divergence), `KeyboardSensor` registration, `aria-expanded`/`role="group"` on folder rows, the endpoint drag handle's `aria-label`, and §2.5 F-P1 (Send/Workflow now block on an unresolved URL) are all already fixed in the working tree, none of it reflected in this table. **F-H5** — a header name the browser refuses to let script code set (`Cookie`, `Host`, `Origin`, `Referer`, `Connection`, etc., plus `Proxy-`/`Sec-`-prefixed names) is silently dropped by `dispatchDirect`'s `fetch()` call with no error anywhere; the Headers tab now shows a warning icon next to any explicit or project-default header row using one of these names (new `lib/forbiddenHeaders.ts`, wired into `HeadersEditor.tsx`) instead of leaving the drop silent. UI-only — dispatch behavior is unchanged, since no proxy route exists for a private-host target that could carry these through instead. Genuinely still open and out of scope for a single session: full ARIA tree semantics (`role="tree"`/`"treeitem"` + roving tabindex — a deliberately deferred, separate keyboard-model project per `FolderRow.tsx`'s own comment), the nested-interactive-controls a11y issue (`EndpointRow.tsx`'s real `<button>`s inside its `role="button"` row), `buildExecutionRequest()` consolidation, and F-A6's remaining OAuth2-shaped gaps (deferred to backlog per `CLAUDE.md`). | `33f5adb` |
| 2026-08-19 | Follow-up session (`/project-planning` picking remaining low-effort/low-blast-radius items). **Nested-interactive-controls (WCAG 4.1.2)** — `EndpointRow.tsx`/`FolderRow.tsx` converted from `role="button"` row divs to real `<button>` primary-action elements (closing the gap the prior row explicitly left open), then the same pattern was found and fixed in three more rows the original report never named: `ProjectNavItem.tsx`, `ScenarioSuitePanel.tsx`, `ResourcePanel.tsx` (`GlobalVariablesPanel.tsx`'s environment row has the same defect but embeds an editable `<input>`, making the fix materially riskier — left open). **24×24 target size (WCAG 2.2 SC 2.5.8)** — a full-codebase survey (not just the files the original report sampled) found 38 more icon-only buttons under 24×24 beyond the ones already fixed in `EndpointRow`/`FolderRow`/`TabBar`; all bumped to `w-6 h-6`, including the shared `CopyValueButton` (fixes 5 call sites from one edit) and two buttons that also violated the lucide-react-only icon rule (`JsonTreeNode.tsx`'s `▼`/`▶` glyphs → `ChevronDown`/`ChevronRight`, `EndpointPanel.tsx`'s literal `+` → `Plus`). Deliberately left alone: `WorkspacePage.tsx`'s narrow sidebar-reopen edge tab (`CLAUDE.md` §9 documents this exact area as tuned to avoid an occlusion regression — widening it risks reintroducing that bug). **No app-defined focus style** — `TabBar.tsx`'s three `role="tab"` divs (`tabIndex` on a bare `div`, not a native button, so zero default browser focus indicator existed) gained a `focus-visible:ring` matching the pattern used elsewhere. Five `text-[9px]` UI-text labels (the "9px origin tags" the original report measured in `HeadersEditor`, plus the same pattern in `ScenarioStepCard`/`RequestPanel`/`ScratchpadPanel`) bumped to `text-[10px]`. 2298 frontend tests pass (one pre-existing flake in `ScenarioSuiteFormModal.test.tsx`, confirmed unrelated — passes in isolation); `npx tsc -b --force` clean. | `42c9e53` |
| 2026-08-19 | Second follow-up session (`/project-planning`, same criteria). Closed the one item the prior row explicitly left open: **`GlobalVariablesPanel.tsx`'s environment-row nested-interactive-controls gap.** The row's `role="button"` div wrapped a rename `<Input>` plus activate/expand/delete `<button>`s — real interactive descendants nested inside another interactive element (WCAG 4.1.2), the same defect class as `EndpointRow`/`FolderRow` but riskier because of the live rename `Input`. Fix: the expand/collapse chevron button is now the real, keyboard-operable toggle (`aria-expanded` moved onto it, its `tabIndex={-1}` removed so it's natively tab-reachable); the row `div` keeps its `onClick` only as a mouse convenience for clicking empty row space, with no ARIA role/label of its own, so nothing claims an accessibility affordance it can't back up. One test updated to target the toggle button instead of the removed row role. 2298 frontend tests pass (same pre-existing, unrelated `ScenarioSuiteFormModal.test.tsx` flake, confirmed passing in isolation); `npx tsc -b --force` clean. Remaining genuinely open per the last full sweep: full ARIA tree semantics (deliberately deferred, separate keyboard-model project), `buildExecutionRequest()` consolidation (touches all 4 request builders — too high blast radius for a single low-risk session), and F-A6's OAuth2-shaped gaps (deferred to backlog per `CLAUDE.md`). | `cb11335` |
| 2026-08-19 | Third follow-up session (`/project-planning`, same criteria) — a fresh verification pass found the report effectively fully closed except the three items already flagged as deliberately deferred, so this session took on the largest of them: **full ARIA tree semantics for the sidebar** (`role="tree"`/`"treeitem"` + `aria-level` + roving tabindex + Arrow/Home/End navigation), closing §5 P1 "No tree semantics anywhere in the sidebar" for real instead of the partial `aria-expanded`-only fix two rows up. `FolderTreePanel.tsx`'s row container is now `role="tree"`; each `FolderRow`/`EndpointRow` toggle/open button doubles as that item's `role="treeitem"` (`aria-level` computed from depth, `aria-expanded` on folders); exactly one treeitem in the whole tree is a Tab stop at a time (roving `activeTreeitemId` state in `FolderTreePanel`, updated via each treeitem's `onFocus`), with ArrowUp/Down/Left/Right/Home/End handled by one delegated `keydown` handler on the tree root — it queries `[role="treeitem"]` in DOM order (collapsed subtrees simply aren't rendered, so this is already "visible items in tree order" with no separate expansion bookkeeping) rather than one handler per row. Scope was deliberately narrowed to keep blast radius low: the drag handle and row action buttons (edit/duplicate/delete) are untouched, still always tabbable, so the already-audited DnD keyboard model isn't touched in the same pass — only the primary toggle/open control is roved. `EndpointRow`'s new tree props (`treeLevel`, roving id/callback) are optional and unused by the dead, unreferenced `EndpointPanel.tsx`, which keeps its old plain-button behavior unchanged. ~51 `FolderRow.test.tsx`/`FolderTreePanel.test.tsx` assertions that queried the toggle by its old `role="button"`/`"Toggle folder X, level N"` label were migrated to `role="treeitem"` + `aria-level`, and 9 new tests cover the tree semantics and every arrow-key path. 2307 frontend tests pass (1 pre-existing, unrelated `ScenarioSuiteFormModal.test.tsx` flake, confirmed passing in isolation); `npx tsc -b --force` clean. Still open: `buildExecutionRequest()` consolidation and F-A6's OAuth2-shaped gaps (both unchanged from the prior row). | `9780c7d` |
| 2026-08-19 | Fourth follow-up session (`/project-planning`, same criteria). A fresh verification pass re-checked every item in §11 Backlog not yet named in this table as closed — the empty-folder-void and delete-dialog-endpoint-count items were both already fixed (confirmed live in `FolderRow.tsx`, not previously tracked here), and the `DriftReport.tsx`/`ResponseViewer.tsx`/P0-5-banner color findings were likewise already fixed (all now `-700`/`dark:-400`, and `button.test.tsx`/`LoginPage.test.tsx` already carry regression tests naming the audit finding directly) — none of that needed new work. The one genuinely still-open, low-risk item found: **§5 P3 "Postman import recurses unboundedly over untrusted JSON... creates folders one sequential await at a time."** The unbounded-recursion half is now fixed — `importPostman.ts`'s `traverseItems` flattens any folder nested at or beyond the backend's own enforced cap (`FolderService::MAX_DEPTH` = 20) into its deepest allowed ancestor instead of creating it, so a deeply-nested collection can no longer 422 partway through the sequential folder-creation loop in `executeImport` and abort with a half-created project. `ImportPlan` gained an additive `flattenedFolderCount`; `ImportPreviewDialog.tsx` shows a warning banner when it's nonzero and its previously-unconditional "the full folder structure is preserved, nothing is flattened" line is now suppressed in that case (would otherwise have become a false claim). The "one sequential await per folder" performance half of the same finding was left alone — parallelizing it would require batching by depth level to preserve the parent-before-child ordering guarantee, higher-risk than this session's remaining budget justified. 2 new `importPostman.test.ts` cases (`flattenedFolderCount` reporting, a 25-level-deep fixture confirming folders 20-24 flatten onto the depth-19 folder) and 3 new `ImportPreviewDialog.test.tsx` cases (warning banner shown/hidden, "nothing is flattened" line suppressed). 2312/2312 frontend tests pass (1 pre-existing, unrelated `ScenarioSuiteFormModal.test.tsx` flake, confirmed passing in isolation); `npx tsc -b --force` clean. Still open: `buildExecutionRequest()` consolidation, F-A6's OAuth2-shaped gaps, and the import's sequential-folder-creation performance (all deliberately deferred as higher-risk/lower-value than this session's pick). | `45086dd` |
| 2026-08-19 | Fifth follow-up session (`/project-planning`, same criteria). Fresh re-verification found the bare `-400`/`ring-ring/50`/`muted-foreground` ladder/9px-text sweeps still clean (no new residue), and confirmed the six findings `buildExecutionRequest()` consolidation was named to close (F-A4, F-A8, F-B4, F-H1, F-H2, F-H4) are now **all** already closed by the targeted point-fixes landed across the prior four sessions — the refactor's remaining value is pure DRY-ness with zero outstanding bug payoff, so it stays correctly deferred (still touches all 3 active builders, still the highest blast-radius item in the report). F-A6's OAuth2-shaped gaps remain out of Phase 6 scope per `CLAUDE.md`. That left the one item explicitly scoped-but-deferred by the row above as this session's pick: **the "one sequential await per folder" performance half of the Postman import finding.** `importPostman.ts`'s `executeImport` Step 2 now groups `plan.folders` by `depth` and creates each depth level's siblings concurrently via `Promise.all` (a `Map<number, ImportPlanFolder[]>`, iterated in ascending depth order) instead of a single flat `for` loop awaiting `createFolder` one row at a time — depth levels stay sequential (each depth's folders reference only already-created parent ids from strictly lower depths, so the parent-before-child ordering guarantee is preserved exactly), but same-depth siblings — the common case for any reasonably wide collection — now round-trip in parallel instead of serially. 2 new `importPostman.test.ts` cases: one proving actual concurrency (a `createFolder` mock tracking in-flight call count confirms 3 concurrent calls for 3 same-depth siblings, not 3 sequential ones), one proving per-sibling parent resolution stays correct when same-depth siblings have different parents. All 84 `importPostman.test.ts` cases and the 2 pre-existing depth/ordering tests pass unchanged. 2312/2314 frontend tests pass (the same pre-existing, unrelated `ScenarioSuiteFormModal.test.tsx` flake as every prior session, confirmed passing in isolation — 60/60 alone); `npx tsc -b --force` clean. Still open: `buildExecutionRequest()` consolidation (now bug-payoff-free, pure architecture cleanup — lowest remaining priority) and F-A6's OAuth2-shaped gaps (deferred to backlog per `CLAUDE.md`). The report's §10/§11 lists are now, to the best of two independent verification passes, fully closed except these two. | `06e5131` |
| 2026-08-19 | Sixth follow-up session (`/project-planning`, same criteria). A fresh re-verification pass targeted the four §5 "Additional folder-feature items" (P3 list) never individually named as closed in this table: (1) "Move dialog can be a dead end" (single-root-tree topology, `FolderTreePicker` shows one already-current-parent option with no explanatory message) — confirmed **still open**, genuine but very low-value edge case, deferred; (2) "blocked-drop warning shows the wrong reason" — confirmed **already fixed** as a side effect of the drop-position-bands refactor (`8dea9a3`): `FolderTreePanel.tsx`'s `handleDragOver` now correctly clears the invalid-target ring the instant the pointer leaves a droppable, `overId` being `undefined` short-circuits the check; (3) "contradictory comments in the same feature" — confirmed **still open** and fixed this session (see below); (4) `FolderTreePicker`'s own nested-interactive-elements case (a real `<button>` inside a `role="option"` div, distinct from the already-fixed `FolderRow`/`EndpointRow`/`GlobalVariablesPanel` cases) — confirmed **present but functionally inert**, the nested button is `tabIndex={-1}` and never tab-reachable (keyboard users operate expand/collapse via the row's own arrow-key handler instead), so it's a paper WCAG 4.1.2 violation with no real user impact; fixing it would require restructuring the row similarly to the `GlobalVariablesPanel` fix, moderate effort for near-zero payoff — deferred. **Fix landed:** `FolderTreePanel.tsx`'s drag-drop-target guard comment (~line 462) claimed the self/descendant reparent check was "defense in depth... should be unreachable" because "the target row's `useDroppable` is already disabled for self/descendant" — but `FolderRow.tsx`'s own comment (~line 133) states the opposite and correctly: the droppable is *deliberately not* disabled (so an invalid target still gets `isOver` visual feedback instead of looking like "no target"), making `FolderTreePanel`'s check the actual, load-bearing guard against a self/descendant drop, not dead code. Corrected the stale comment to match `FolderRow`'s accurate description — a future reader trusting the wrong one could have deleted the only real safeguard. Comment-only change, no behavior change; `npx tsc -b --force` clean. Re-confirmed the two previously-identified deferred items (`buildExecutionRequest()` consolidation, F-A6 OAuth2 gaps) remain the only structural items left, plus now three low-value P3 edge cases (items 1 and 4 above, plus §11's still-open "24 px hit areas"-adjacent picker nesting). The report is, to the best of three independent verification passes, fully closed for anything meeting this session series' effort/impact bar. | `a33bc0a` |
| 2026-08-19 | Seventh follow-up session (`/project-planning`, same criteria). A fresh verification pass found no new item meeting the series' low-effort/low-blast-radius bar (spot-checked §2.5 path-param blocking in Workflow steps, the folder `order`-scheme unification, remaining bare `tabIndex` sites, and `FolderTreePicker`'s a11y — all already closed); offered the user a choice between stopping, the deferred structural refactor, or the low-value Move-dialog edge case, and the user chose the refactor. **Closed: `buildExecutionRequest()` consolidation** (§9 Q1, §11 Structural, the report's own top-named structural item). New `frontend/src/lib/buildExecutionRequest.ts` is the single, pure implementation of auth-vs-header precedence, Content-Type defaulting, project-default-header suppression/merge, case-safe header de-duplication, base-URL combination, and unresolved-`{{var}}`/bare-`{pathParam}` collection, with 15 new unit tests. All three remaining divergent builders now route through it — `useExecuteRequest.ts`'s `buildRequest` (Send), `useRunScenarioSuite.ts`'s `buildStepRequest` (Workflow real run + its pre-flight simulation), and `ScenarioSuiteFormModal.tsx`'s `handleDryRun` (Workflow dry run); Copy/Preview as cURL was already routed through `useExecuteRequest`'s `buildRequestPreview` by a prior session's F-B4 fix, so only these three needed touching. Pure refactor, no intended behavior change — each caller's own scope-building/body-derivation logic (form-row-to-JSON, `step.body` stringification, disabled-project-header ids, endpoint query params) stayed in place; only the shared precedence/dedup/URL logic moved. Net −216 lines across the three call sites. `npx tsc -b --force` clean; 2328/2329 frontend tests pass — the one failure (`ScenarioSuiteFormModal.test.tsx`'s "rapid, concurrent selections across 3 steps") is a pre-existing timing-sensitive flake in a test that exercises `handleEndpointSelect`, a code path this refactor never touched, confirmed via a `git stash` A/B comparison (3/3 clean on pre-refactor code) and 10/10 clean reruns on the refactored code. The six findings this refactor was originally named to close (F-A4, F-A8, F-B4, F-H1, F-H2, F-H4) were already independently point-fixed by prior sessions, so this session's payoff is structural — preventing a *fifth* divergent request builder from ever being written — not a live bug fix. Still open: F-A6's OAuth2-shaped gaps (deferred to backlog per `CLAUDE.md`) and the three low-value P3 edge cases named in the row above (Move-dialog dead end, `FolderTreePicker` nested-interactive-elements, picker sub-24px nesting) — the report is now closed except for those three and F-A6. | `df129c1` |
| 2026-08-19 | Eighth follow-up session (`/project-planning`, same criteria). A fresh skeptical re-verification (full 831-line report, every finding ID cross-referenced against the ledger, spot-checks of the riskiest "closed" claims including a direct read of `buildExecutionRequest.ts`'s three call sites) found the ledger's "closed except F-A6 + three P3s" claim accurate — nothing new or reopened survived scrutiny. The user asked to close out the remaining report findings entirely, so this session took both of the two in-scope P3 edge cases (F-A6 stays correctly out of scope, OAuth2 deferred to backlog per `CLAUDE.md`). **"Move dialog can be a dead end"** — `FolderRow.tsx`'s "Move to…" dialog now renders an explanatory `DialogDescription` ("No other folders exist to move this into — it's already at the root.") instead of a `FolderTreePicker` whose only row ("None (root)") is already the current selection, gated on `moveTargetFolders.length === 0 && folder.parent_id === null`. **`FolderTreePicker`'s nested-interactive-elements case** — the expand/collapse toggle nested inside each `role="option"` row is no longer a real `<button>` (previously `tabIndex={-1}`, confirmed functionally inert but a paper WCAG 4.1.2 violation); it's now a plain `aria-hidden` `<span>` with the same onClick, since ArrowRight/ArrowLeft on the highlighted row already provide the real keyboard path (`handleKeyDown`) — removing the nested interactive element entirely rather than making it reachable, since a second focusable target inside the listbox would conflict with the picker's single-tab-stop `aria-activedescendant` roving model. Tests updated: `FolderTreePicker.test.tsx`'s five expand-toggle click sites now use a `data-testid` instead of `getByRole('button', {name: /expand/i})` (no longer a real button); one new `FolderRow.test.tsx` case covers the dead-end message and confirms no picker trigger renders in that state. `npx tsc -b --force` clean; 2329/2330 frontend tests pass — the one failure (`ScenarioSuiteFormModal.test.tsx`'s "rapid, concurrent selections across 3 steps") is the same pre-existing, unrelated flake named in every prior session's row above, confirmed via a clean full-suite run untouched by this change. **The report is now closed in full**, except F-A6's OAuth2-shaped gaps (deliberately deferred to backlog per `CLAUDE.md`). | `84b5354` |
| 2026-08-20 | Ninth follow-up session (`/impeccable audit`). A fresh adversarial re-verification pass, split by cluster (Base URL & Variables, Auth, Headers & Assertions/Import, Folders backend + accessibility, Color/Contrast + Docs) and read directly against current source rather than trusting prior commit messages — every finding ID in §2 and §5 cross-checked, plus every named site in F-V3's "5 remaining sites" individually (not just the first one found). All confirmed genuinely fixed as the ledger claims; nothing reopened. One previously-unnamed gap surfaced, of the exact same class §8 Pattern #5 already names ("the display layer is a different, more optimistic answer than the transport layer"): **`HeadersEditor.tsx`'s bearer-auth preview hardcoded the literal word "Bearer"** instead of reading the `scheme` override F-A3 added (`authInjector.ts`'s `buildAuthHeaders` already honored a custom scheme like `Token`/`ApiKey` on the wire) — so a custom-scheme endpoint's Headers tab both showed a preview that lied about what was actually sent, and failed to mask the credential at all (the reveal-toggle's mask regex only matched a literal `Bearer`/`Basic` prefix). Fixed both `getAuthHeaderRow`'s bearer case and the masking regex to key off the configured scheme; 2 new regression tests added to `HeadersEditor.test.tsx` (43/43 passing). Verified no regressions: `npx tsc -b --force` clean; a clean, isolated full frontend run (nothing else competing for CPU) — **2331/2332 passing**, the one failure being the same pre-existing, unrelated `ScenarioSuiteFormModal.test.tsx` "rapid, concurrent selections across 3 steps" flake named in every session since `84b5354`; targeted backend suites (`FolderControllerTest` 35/35, `EndpointControllerTest`/`ProjectDefaultHeaderControllerTest`/`ScenarioSuiteControllerTest` 201/201) pass in full. Noted but not changed, as optional defense-in-depth rather than a live bug (the frontend-side fix already closes the actual failure scenario): `UpdateEndpointRequest.php` still has no `Rule::in` cross-check between `auth_config.type` and `auth_type`, which F-A1's original fix suggestion mentioned as a belt-and-suspenders addition alongside the `ownsAuthConfig` guard that was actually built. Still open: F-A6's OAuth2-shaped gaps (deferred to backlog per `CLAUDE.md`). | `e462f28` |
| 2026-08-20 | Tenth follow-up session, same `/impeccable audit` pass continued. The §5 Folders re-verification cluster found one residual the ninth session's HeadersEditor fix didn't cover, of the report's own named P2 finding ("`FolderTreePicker` re-introduces `ring-ring/50` and hard-codes DnD feedback colors") — the `ring-ring/50` half was already fixed, but the "hard-codes DnD feedback colors... where a `destructive` token and button variant already exist" half was not: `FolderRow.tsx:261-262` still used raw `ring-blue-500`/`ring-red-500` with no `dark:` pairing, and its delete-confirm `AlertDialogAction` (`:443`) was still `bg-red-600 hover:bg-red-700 text-white` instead of the `bg-destructive text-destructive-foreground hover:bg-destructive/90` pattern every other destructive confirm dialog in the codebase uses (`DTOManager.tsx`, `MembersTab.tsx`). Fixed both, plus the identical unthemed `bg-blue-500/20 ring-2 ring-inset ring-blue-500` pattern in `FolderTreePanel.tsx`'s `RootDropZone` — a second, previously-unnamed site with the same defect the report's own §8 Pattern #3 warns about ("sweeps stop at the named files"). The invalid-drop ring now uses the `destructive` token (theme-adaptive by construction); the valid-drop-inside ring and sibling-insertion line gained explicit `dark:` pairs since no existing semantic token maps to that blue accent. Separately, the color/a11y re-verification cluster found three more real, previously-unnamed 24×24/9px residue items from the report's §11 backlog sweeps: **`GlobalVariablesPanel.tsx:544`**'s environment activate/deactivate toggle was a bare 12×12px `<button>` (the visual dot *was* the entire hit target) — restructured so the `<button>` is a 24×24px hit area with the small green/gray dot as a decorative `aria-hidden` child span, matching the `CopyValueButton.tsx` pattern already established elsewhere in this codebase; **`TabBar.tsx:105`**'s unsaved-changes indicator had the same defect at 6×6px, fixed the same way; **`ProjectNavItem.tsx:144`**'s project-initial avatar badge still had the bare `text-[9px]` the prior 9px→10px sweep missed, bumped to `text-[10px]`. All five fixes verified: the specific test files they touch pass in full (191/191: `FolderRow`, `FolderTreePanel`, `GlobalVariablesPanel`, `TabBar`, `ProjectNavItem`), `npx tsc -b --force` clean, and a full isolated frontend run (`--maxWorkers=2 --testTimeout=15000`, avoiding the machine-contention false-timeouts an unconstrained parallel run produced) shows **2332/2332 passing** — the previously-noted `ScenarioSuiteFormModal.test.tsx` flake didn't reproduce in this run either. Backend: `php artisan test` 591/591, migrations current. Every other cluster's re-verification (Auth F-A1–F-A10, Base URL/Variables F-B1–F-B5/F-V1–F-V5, Headers/Path-params/Other-concepts F-H1–F-H6/§2.5/F-O1–F-O5, and 10 of 11 Folders §5 items) confirmed cleanly fixed with no residue, matching the ninth session's row above. **The report is now closed in full** except F-A6's OAuth2-shaped gaps (deliberately deferred to backlog per `CLAUDE.md`). | `908af87` |
| 2026-08-20 | Eleventh follow-up session (`/impeccable polish`, live dev stack — no prior-report re-verification, a fresh craft pass over surfaces the report already named closed). Three previously-unnamed, real defects surfaced live in the browser: **`ScenarioRunResultsPanel.tsx`**'s "No runs yet. Click Run to fire this workflow's steps in order." rendered unconditionally whenever the *current dialog session* hadn't run yet — directly above a `ScenarioRunHistorySection` that can show real persisted prior runs, so a suite with real run history could show a literally false "No runs yet" claim one paragraph above the history proving otherwise (the report's own §8 Pattern #5, "the display layer is a different, more optimistic answer than the transport layer," recurring in a status message instead of a data value); fixed by dropping the false claim and keeping only the instruction. **`components/ui/dialog.tsx`**, the shared `Dialog` primitive used by every `maximizable`/`resizable` dialog in the app: `display:grid` with no `align-content` let CSS Grid's default `normal`→`stretch` row behavior blow up every auto-sized row to fill a maximized dialog's full height — maximizing the Scenario Suite results dialog stretched its one-line header row to 401px (measured via `getComputedStyle`/`gridTemplateRows`), leaving a dead ~350px gap before the actual content; fixed with one utility class (`content-start`), verified live (`gridTemplateRows` went from `401.359px 518.641px` to content-sized `20px 137.281px`). **`lib/store.ts`**'s default `requestResponseSplit` (300px, the fresh-install default for every user, persisted to `localStorage` on first change) left only 138px for the Auth sub-tab's scrollable fields area — Basic Auth needs 229px for Username + Password + caption, so the Password field was silently scrolled out of view (`scrollHeight: 229` vs `clientHeight: 138`, confirmed via `elementsFromPoint`) with no visible scrollbar affordance in the dense dark theme; a first-time Basic Auth setup would silently omit the password. Reproduced on a fully fresh login (`impeccable-audit@example.com`, a different seeded account, ruling out session-local state) before fixing by bumping the default to 400px. All three fixed in `166a230`; mechanical detector clean, `npx tsc -b --force` clean, and a full isolated frontend run — **2332/2332 passing** (the historically-flaky `ScenarioSuiteFormModal.test.tsx` case named in every session since `84b5354` did not reproduce this run either). Also surveyed without finding further defects: Params/Body/Contract/Examples/History tabs, the Folders context menu, the Global/Project Variables panel (environment expand/activate/delete), the Postman import dialog, the New Endpoint modal, the Scenario Suite concurrency timeline, the login page, the keyboard-shortcuts dialog, and a 390px mobile viewport. Still open: F-A6's OAuth2-shaped gaps (deferred to backlog per `CLAUDE.md`). | `166a230` |

**2026-08-18 (data, no commit):** §10 quick wins **#1 and #2** closed. **#1** — re-inspected live: both demo
projects' `base_url` was already `http://localhost:8010...` (not `https://`), and every one of their own
environments already keys the variable `baseUrl` (not `base_url`) — apparently fixed outside this report's
own tracking between 08-17 and today. No `base_url`-keyed row exists under either demo project any more.
(Four unrelated `base_url` rows do still exist, but they belong to a different account's own projects
entirely — out of scope, left untouched.) **#2** — deleted `Audit Live Test`, `Detector Evidence Scratch`,
and `Lane A Depth Probe` via `ProjectService::delete` (the same path `DELETE /projects/{id}` uses, cascades
included) after confirming each held only the throwaway audit content described in §12.
`LaneB Header Wire Probe` no longer existed — Lane B's "reported deleting this" claim is now confirmed correct.
**Residual, not part of this report's list:** a `Race Verification` project (created 2026-08-04, empty
`base_url`, 1 endpoint, 0 folders) also sits on the demo account from the Concurrency Fixture live-verification
work — left alone since it was never named as cleanup here; flag for a future pass if it should go too.

Everything in §11 not named above is still open. F-A4 (auth-vs-project-default header precedence) turned out to
already be resolved as a side effect of F-H1/F-H2: both `useExecuteRequest.ts` and `useRunScenarioSuite.ts` now
apply the identical order (auth → project defaults → explicit headers) — verified by inspection, not just by the
commit message.

---

## 0.1 Independent re-verification of §0 (2026-08-18, this session)

**Method:** 5 parallel read-only agents, each re-auditing a cluster of §0's claims against current HEAD plus the
working tree (the O(n²) folder fix was still uncommitted at review time — inspected as a diff), independent of
the prose in §0 itself. Every read-site table the original report drew (§2.1–§2.4) was re-checked in full, not
just the file named in the fix's commit message — this report's own §8 Pattern #3 ("sweeps stop at the named
files") is exactly the failure mode this pass was designed to catch. Targeted backend/frontend test suites were
actually executed, not assumed green, including one this session ran directly rather than trusting a sub-agent's
report of it.

**Result: of the ~40 claims in §0, all but five are CONFIRMED FIXED as described**, including every Folders,
Headers, and color/contrast claim, and 7 of 9 Base-URL/variable claims. The five exceptions:

| Finding | Verdict | What's actually wrong |
|---|---|---|
| **F-A4** | **OVERSTATED** | §0 claims this "already resolved as a side effect of F-H1/F-H2." Ordering *consistency* between Send and Workflow run is genuinely fixed — but the actual collision is not: a project default header literally named `Authorization` still silently overwrites the endpoint/step's Bearer/Basic credential on the wire in **both** dispatch paths now (previously just one), because the suppression set that decides whether a project default gets applied is built only from the endpoint's *own* header rows, never from the auth-derived header. `HeadersEditor.tsx` still renders both rows stacked with no conflict indicator. No regression test exists for the collision itself in either `useExecuteRequest.test.ts` or `useRunScenarioSuite.test.ts`. |
| **F-A3 (new issue)** | **Fix introduces a new instance of the exact bug class F-A7 just closed** | The new `keyLocation: 'header' \| 'query'` toggle is correctly wired into all three request builders, but `HeadersEditor.tsx`'s `getAuthHeaderRow` never checks it — when `keyLocation === 'query'`, the credential goes out in the URL, not a header, yet the Headers tab still renders a phantom `X-API-Key`-style row as if it were being sent. Same "preview lies about the wire" failure mode as F-A2/F-A7, reintroduced by the finding fixed one commit later in the same table. |
| **F-V3** | **Shipped a real, reproducible regression** | The architecture change (routing all 7 sites through `useGoverningEnvironment`) is correct and complete — genuinely closes the finding as described. But `RequestPanel.test.tsx`'s pre-existing test *"sends using the raw templated project.base_url... not the pre-resolved display value"* now fails: it sets `activeEnvironmentId` directly without registering that environment in the project's env list, which the new membership check correctly rejects, so the test times out waiting for a request that (correctly) never fires. Re-run directly this session: **1 failed, 25 passed** (`npx vitest run src/features/request/components/RequestPanel.test.tsx`). This has been failing since `6389daa` landed and was not caught before being marked closed in §0. |
| **F-O1** | **OVERSTATED — trades one false-positive for another** | The `not_an_object` violation is real and tested. But the fix's own stated scope — "for `type: 'array'`-rooted contracts validate each element" — was not built. A root array is *unconditionally* flagged `not_an_object` regardless of whether its elements actually match the schema, so `GET /users` returning a genuinely correct `[{...},{...}]` will now always report a schema violation. The original failure mode (green on a broken response) is closed by trading it for a new one (red on a correct response) — for the exact "single most common list-endpoint shape" the finding named. |
| **doc sync (`phase-6.2.md`)** | **Partially overstated** | §0 lists this alongside four other files as "fixed." It was actually annotated ("Superseded 2026-08-17" note added below the stale "2 levels" DOD line) rather than corrected in place — a defensible choice for a historical DOD record, but not the same action taken on the other four files, and §0's phrasing doesn't distinguish it. |

**One finding in the original report turns out to be a false positive, not a gap:** `.claude/skills/api-contract-design/SKILL.md:46`'s "nesting ≤ 2 levels" line is about JSON Resource self-referential inheritance depth (a real, separate, still-correctly-enforced constraint — see `docs/rules/architecture.md`'s "single-level only" rule), not folder tree depth. The 2026-08-17 report conflated two unrelated "2 levels" constants; this line was never a doc-sync bug and needs no change.

**Everything else** — F-A1, F-A2, F-A5, F-A6, F-A7, F-A8, F-A9, F-A10, F-B1–F-B5, F-V1, F-V2, F-V4, F-V5, F-H1–F-H4, F-H6, F-O2, F-O3, F-O4, the §2.7 `neq` fix, the cycle-hang guard+transaction, keyboard re-parenting, depth cap, toast+undo, drop-position bands, the (at-review-time uncommitted) O(n²) memoization, `MethodBadge`'s `-800` fix, `ROLE_COLORS`, and `TYPE_COLORS` — held up under adversarial re-inspection exactly as §0 describes, several with passing test runs executed live during this pass (`ProjectDefaultHeader`: 28/28; `FolderControllerTest`: 34/34; `ScenarioSuiteControllerTest`'s new array-body test: pass; `FolderRow`+`FolderTreePanel`: 85/85; `importPostman.test.ts`: 80/80).

**Reading this as a pattern, not five isolated misses:** three of the five (F-A4, F-A3, F-V3) are the same shape this report already named in §8 — a fix that is correct exactly where it was aimed and wrong on an adjacent surface the aim didn't cover (the collision's *suppression logic*, the *preview* for a config shape added in the same commit, and the *test suite* for an architectural change). None of these are new classes of failure; they're the existing "consolidation started and stopped" and "validated against the wrong surface" patterns recurring one level down, inside fixes instead of inside the original features.

## 0.2 Fixes for §0.1's four substantive gaps (2026-08-18, this session)

The four code-level gaps found in §0.1 (F-A4, F-A3/new, F-V3, F-O1) are now closed. The doc-sync nuance and the
`api-contract-design/SKILL.md` false positive needed no code change and are left as-is.

- **F-A4** — `useExecuteRequest.ts`, `useRunScenarioSuite.ts`'s `buildStepRequest`, and `ScenarioSuiteFormModal.tsx`'s
  dry-run builder now all collect the normalized keys the injected auth header(s) claimed and exclude them from the
  project-defaults merge, so a project default sharing the auth-derived header's key (e.g. a literal `Authorization`
  default) can no longer silently overwrite endpoint/step auth on the wire, in any of the three builders. `HeadersEditor.tsx`
  now renders a colliding project-default row struck-through with a tooltip naming what actually overrides it
  ("overridden by auth"), instead of stacking two live-looking rows with no indication either wins. New regression
  tests added to `useExecuteRequest.test.ts`, `useRunScenarioSuite.test.ts`, and `HeadersEditor.test.tsx`.
- **F-A3 (new issue)** — `HeadersEditor.tsx`'s `getAuthHeaderRow` now returns `null` for an `api_key` config with
  `keyLocation: 'query'` instead of rendering a phantom header row for a credential that actually goes out as a URL
  query param. New regression tests added.
- **F-V3** — `RequestPanel.test.tsx`'s previously-failing test now registers `env-1` in the project's environment
  list via `GET /projects/:projectId/environments`, matching the membership check `useGoverningEnvironment` performs
  — re-run confirmed **26/26 passing** (was 1 failed / 25 passed).
- **F-O1** — `driftValidator.ts`'s `validateDrift` now validates a JSON array root element-wise against the same
  field list (new shared `validateArrayItems` helper, also used by the pre-existing nested array-of-resource-field
  case), instead of unconditionally flagging every array root as `not_an_object`. A genuinely correct list response
  (`GET /users` → `[{...},{...}]`) now passes; a list containing a malformed element, or a non-object element, still
  reports a bracket-indexed violation; a non-JSON/non-array body still reports `not_an_object`. Test suite updated:
  the now-incorrect "reports not_an_object for an array body" case was replaced with four tests covering the
  matching, mismatching, non-object-element, and empty-array cases.

Verified: `npx tsc -b --force` clean; the six touched test files (`useExecuteRequest.test.ts`,
`useRunScenarioSuite.test.ts`, `ScenarioSuiteFormModal.test.tsx`, `HeadersEditor.test.tsx`, `RequestPanel.test.tsx`,
`driftValidator.test.ts`) pass in full — **260/260**.

---

## 1. Scores

| Score | Value | Band | Δ vs. 2026-08-13 |
|---|---|---|---|
| **Design Health** (Nielsen ×10, Lane A) | **24 / 40** | Fair (top of band) | −4 |
| **Audit Health** (5-dimension technical, Lane C) | **12 / 20** | Acceptable — significant work needed | −2 |

Both scores fell, and the cause is a single one: **an unbounded folder hierarchy shipped without upgrading the affordances that were only ever adequate for a bounded one.** The commit that removed the 2-level cap (`ca3179e`) is genuinely good work in its backend design and its destructive-action disclosure — and it inherited six affordances (right-click-only actions, no `aria-expanded`, no truncation tooltip, a 4px root drop target, an unbounded delete, no undo) that the removed cap had been silently paying for.

### Design Health — Nielsen's 10 Heuristics (Lane A)

| # | Heuristic | Score | Δ | Key issue (verified live) |
|---|---|---|---|---|
| 1 | Visibility of System Status | 2 | −1 | Expanding an empty folder renders a measured **189 × 0 px** void. After a drag-reparent the moved subtree collapses and vanishes with zero toast/undo (`undoButtons: 0`). Folder rows expose no `aria-expanded` at all. |
| 2 | Match System / Real World | 3 | 0 | File-explorer nesting now matches how developers think. The 08-13 `{id}` vs `{{id}}` mismatch is untouched. |
| 3 | User Control and Freedom | 2 | −1 | A folder drag can **only** re-parent — dragging `Level 4` onto `Level 1` nested it (x 76 → 42) rather than reordering. No sibling reorder exists anywhere. No undo. The only "back to root" target measures **4 px** tall. |
| 4 | Consistency and Standards | 2 | 0 | The same commit gave `EndpointRow.tsx:83,85` a `title=` for truncated names and `FolderRow.tsx:233` none. `FolderTreePicker.tsx:128` re-introduces `ring-ring/50` after the shared primitives were swept clean of it. `role="option"` divs outside any `role="listbox"`. Two comments in the same feature contradict each other. |
| 5 | Error Prevention | **3** | **+1** | Genuine improvement: `FolderService::assertNoCycle` rejects self-parent *and* descendant-parent with two distinct human messages — both verified `422` live, server-side, not UI-only. Held back from 4 by the unbounded delete cascade and a blocked-drop warning that shows the wrong reason. |
| 6 | Recognition Rather Than Recall | 2 | −1 | All four folder actions live **only** behind right-click (`FolderRow.tsx:238-251`), with no visible affordance on the row. At depth 6–8 names truncate to **65 / 48 / 40 px** with no `title` tooltip. |
| 7 | Flexibility and Efficiency | 3 | −1 | The 18 shortcuts, drag-reorder and duplicate that earned the 08-13 "4" all still hold — but the newest feature's primary operation (re-parent a folder) is mouse-only. That is a capability gap, not an accelerator gap. |
| 8 | Aesthetic and Minimalist | 3 | 0 | The folder row is correctly minimal and density-consistent (28 px row, 11–12 px glyphs, 12 px label). No new clutter. |
| 9 | Error Recovery | 2 | 0 | The 08-13 pattern ("names the problem, offers no way out") extends verbatim: a mis-drag has no undo, no toast, and no re-open of the collapsed subtree. |
| 10 | Help and Documentation | 2 | −1 | Documentation now actively contradicts the product in six files, and `README.md:275` promises folder reordering that does not exist. |
| | **Total** | **24/40** | **−4** | Bottom of "Good" → top of "Fair" |

**Cognitive load: 4 of 8 items fail** — chunking (every folder at depth ≥1 renders identical `oklch(0.708 0 0)` / 400 / 12px at depths 1 through 7), visual hierarchy (`FolderRow.tsx:233` hard-codes differentiation for depth 0 only, in an explicitly unlimited tree), working memory (labels truncate with `title: null`), progressive disclosure (empty folders disclose a 0 px void; collapsed folders show no item count).

### Audit Health — 5 Dimensions (Lane C)

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | **2** | Drag-and-drop has no `KeyboardSensor`, and its advertised keyboard alternative is itself not keyboard-operable; 43% of focusables below 24×24; no `aria-expanded`, no tree semantics, zero headings on the workspace page |
| 2 | Performance | **3** | No N+1 on the API (single flat folder fetch — genuinely well-designed); typecheck clean under `npx tsc -b --force`; but O(n²) tree-render structure and one unbounded per-ancestor DB query loop |
| 3 | Theming | **3** | Live theme-swap sweep found **0** colors that fail to update; `METHOD_COLORS` properly tokenized; but 26 bare `-400` sites remain and the newest file re-introduced two swept patterns |
| 4 | Responsive | **2** | No horizontal page overflow at any width on the resize path (the 08-13 regression is fixed); but the folder tree is unreadable from depth 6 and structurally broken from depth 11 |
| 5 | Implementation Integrity | **2** | Three parallel implementations of the descendant/cycle rule; a second, weaker folder tree; a design-system regression inside the newest file; two now-false doc claims |
| | **Total** | **12/20** | **Acceptable — significant work needed** |

---

## 2. Concept Coherence Findings

> **Lane D.** This section is the new lane, and it is the reason this audit exists. Its unit of analysis is the *concept*, not the screen: mechanisms that silently duplicate, contradict, or hardcode an assumption that breaks under realistic API variation. **28 findings (24 verified, 4 suspected).** Classification: **(a)** ownership collision · **(b)** hardcoded assumption · **(c)** silent conditional branch with no UI indicator.

### 2.0 The structural headline

**There are four independent implementations of "build the outbound request."**

| Builder | File | Purpose |
|---|---|---|
| 1 | `hooks/useExecuteRequest.ts:93-152` | Single-request Send |
| 2 | `hooks/useRunScenarioSuite.ts:69-116` (`buildStepRequest`) | Workflow real run |
| 3 | `features/scenarios/components/ScenarioSuiteFormModal.tsx:338-380` (`handleDryRun`) | Workflow dry run |
| 4 | `features/request/components/RequestPanel.tsx:152-159` (`draftAsCurlRequest`) | Copy/Preview as cURL |

They disagree on **auth-vs-header precedence**, **Content-Type precedence**, **the variable scope chain**, and **header de-duplication**. Separately, `endpoints.auth_config` has **two editors writing two incompatible schemas**, and `baseUrl` has **a fourth owner nobody documented**.

`lib/authInjector.ts:104-107` carries a docblock stating it was extracted from `useExecuteRequest` "so scenario step dispatch can reuse it instead of reimplementing it." The single-request path was never migrated onto it. That is the shape of the whole section: the consolidation was started and stopped.

### 2.1 Auth — the four surfaces do **not** compose predictably

**Precedence table, derived from code:**

| Dispatch path | File:line | Explicit `Authorization` header suppresses auth? | Checks *project default* headers for `Authorization`? | Who wins on the wire | `config.type` authority | Session overrides in scope? |
|---|---|---|---|---|---|---|
| Single request (Send) | `useExecuteRequest.ts:104-149` | Yes — draft headers only | **No** | **Project default wins** (`:137-143` runs after `:110-114`) | `effectiveConfig.type` (persisted) | Yes |
| Workflow real run | `useRunScenarioSuite.ts:86-101` | Yes — step headers only | **No** | **Injected auth wins** (`:101` after `:69-76`) | forced to `effectiveType` | **No** |
| Workflow dry run | `ScenarioSuiteFormModal.tsx:370-380` | Yes — step headers only | **No** | **Injected auth wins** | forced to `effectiveType` | **No** |
| Login Token Automation | `useRefreshAuthToken.ts:69-78` | n/a — sends **no** auth | **No — ignores project defaults entirely** | n/a | n/a | Yes |
| Copy/Preview as cURL (pre-Send) | `RequestPanel.tsx:152-159` | n/a — **injects no auth at all** | n/a | n/a | n/a | **No** |

`'inherit'` resolves to `project.default_auth_type`; if *that* is itself `none`/`inherit`/null it produces `{}`. The DB default for `endpoints.auth_type` **is** `inherit` (verified: `DESCRIBE endpoints`), so this is the default path, not an edge case.

---

#### [P0] F-A1 — `auth_config` has two editors writing two incompatible schemas; the older one silently deletes the newer one's data
**Found by:** D · independently re-verified by the synthesis pass. **Class:** (a)

**Proof.** `AuthPanel.tsx:37-53` (the endpoint Auth tab) writes the **current** model — `{type, token, username, password, keyVariable, keyHeader}` with literal-or-`{{var}}` values. `EndpointFormModal.tsx:68-74` (`buildAuthConfig`, used by the New/Edit Endpoint dialog) writes the **legacy** model only — `{type:'bearer', tokenVariable}` — and **returns `null` when its single "Credential variable name" input is empty** (`:69-72`). `getCredentialVariable` (`:59-66`) reads only the legacy keys, so an Auth-tab-configured endpoint seeds that field as `''`. `handleSubmit` (`:172-181`) then always sends `auth_config: authConfig`, never merging. The backend does not defend: `UpdateEndpointRequest.php:25` validates `auth_config` as `['sometimes','nullable','array']` — no shape check, no `type` cross-check.

**Failure scenario.** A backend dev sets Bearer → `{{access_token}}` on an endpoint's Auth tab and saves. A week later they right-click that endpoint in the sidebar → **Edit**, just to rename it or move it into a folder, and press Save. `auth_config` is silently overwritten to `null`. `auth_type` is still `bearer` and the Auth tab still shows "Bearer Token" selected — but `buildAuthHeaders` now falls through to the legacy branch (`authInjector.ts:65-68`), looks for a variable literally named `token`, finds none, and returns `{}`. **Every subsequent Send goes out unauthenticated and 401s while the UI claims Bearer auth is configured.** Nothing warns.

**Fix (in scope).** Make `EndpointFormModal` stop owning `auth_config` — either omit it from the payload entirely (Auth tab becomes sole owner) or merge `{...endpoint.auth_config, ...buildAuthConfig(...)}`. Add a backend `Rule::in` cross-checking `auth_config.type` against `auth_type` so a mismatch is a 422 rather than a silent no-op.

---

#### [P1] F-A4 — Endpoint auth and a project default header with the same key collide, and the two dispatch paths resolve it in **opposite** directions; when the case differs, neither wins and the values **merge**
**Found by:** D (static trace + Node-verified runtime semantics) **and** B (literal wire capture, independently). **This is the strongest-evidence finding in the report** — two lanes reached it from opposite ends. **Class:** (a) + (c)

**Proof — code.** `useExecuteRequest.ts:104` computes `hasAuthHeader` from `draft.headers` **only**; project defaults are never consulted. Auth is injected at `:113`, then project defaults are written at `:141`, gated only on `draftHeaderKeys` (`:134-140`). ⇒ a project default `Authorization` silently overwrites the endpoint's Bearer token. `useRunScenarioSuite.ts:86` does the **opposite** — step auth overwrites the project default.

**Proof — wire (Lane B, `request.headersArray()` on a real send):**

```
Authorization: Bearer ENDPOINTBEARER, Basic PROJECTDEFAULT
```

and the app's own persisted history record proves the internal object literally held two distinct keys:

```json
"request_headers": {
  "Authorization": "Bearer ENDPOINTBEARER",
  "authorization": "Basic PROJECTDEFAULT",
  ...
}
```

The Headers tab rendered **both** rows, stacked, with no conflict indication.

**Failure scenario.** A backend dev adds a project default header `authorization: Bearer {{service_token}}` (lowercase, as copied from DevTools "Copy as fetch") and leaves an endpoint on Bearer auth. From the Run view the wire header becomes a malformed comma-joined credential that every server rejects as 401. Run the *same* request as a Workflow step and it silently sends only the endpoint token and passes. Same config, two answers, no indicator in either UI.

**Fix (in scope).** Route every header write through a case-normalizing setter in `headerDedupe.ts` (which already owns `normalizeHeaderKey`); make `hasExplicitAuthHeader` consider project defaults; pick one precedence (endpoint/step auth over project default is least surprising) and render the losing row struck-through in `HeadersEditor`, which already has a suppression concept.

---

#### [P1] F-A8 / 5b — `useExecuteRequest` inlines its own copy of the auth resolver and drops `type`, silently sending no auth
**Found by:** D (static) **and** B (wire capture). **Class:** (a)

`authInjector.ts:124` builds `{...(effectiveConfig ?? {}), type: effectiveType}` — `auth_type` wins. `useExecuteRequest.ts:111` builds `effectiveConfig ?? {type: effectiveType}` — when a config object exists it is used **as-is**, so a config lacking `type` leaves `config.type === undefined` and `buildAuthHeaders`'s switch falls to `default: return {}`.

**Verified on the wire:** with `auth_config: {"token":"ENDPOINTBEARER"}` (no `type`), **no `Authorization` header was sent at all**, while the EndpointSummaryCard displayed `AUTHENTICATION: Bearer Token` and the Headers tab rendered a `Bearer ••••` preview row. **Reachability:** the Postman importer (`importPostman.ts:644-649`) sets `auth_type: 'bearer'` but **never sets `auth_config`** — so every imported bearer endpoint takes the legacy fallback path.

**Fix.** Delete the inline block; call `resolveRequestAuthHeaders`.

---

#### [P1] F-A2 — API Key's "Key Variable" is a bare key *name*, but its own autocomplete inserts `{{key}}` and its own preview renders `{{key}}`
**Found by:** D. **Class:** (b) + (c)

`authInjector.ts:87-93` does `variables[config.keyVariable ?? 'api_key']` — a **direct map lookup, no `interpolate()`** — unlike `bearer`/`basic` at `:60-85`, which do interpolate. But `AuthPanel.tsx:137-144` and `StepAuthFields.tsx:152-159` render that field as a `VariableInput` **with `suggestions` attached**, and `VariableInput.tsx:38-49` inserts `` `{{${varKey}}}` `` on pick. `HeadersEditor.tsx:38-42` then previews the header as `` `{{${config?.keyVariable ?? 'api_key'}}}` `` — the read-only preview teaches the exact syntax the input must not contain.

**Failure scenario.** A dev whose API uses `X-API-Key` picks API Key, clicks into "Key Variable", types `api`, and selects `apiKey` from the dropdown **the field itself offers**. The field now holds `{{apiKey}}`; the lookup returns `undefined`; **no `X-API-Key` header is sent at all**. No error, no red chip, and the Headers tab still shows a preview row as if it were being sent.

---

#### [P1] F-A5 — Login Token Automation writes `access_token`; the bearer fallback and every Postman-imported endpoint read `token`
**Found by:** D. **Class:** (b) + (c)

`useRefreshAuthToken.ts:99` upserts into `authConfig.token_variable_key`, defaulted to `'access_token'` (`LoginTokenAutomationSection.tsx:99`). `authInjector.ts:66` — the no-`config.token` fallback — uses `config.tokenVariable ?? 'token'`. Two features that exist specifically to work together silently don't: a dev imports their Postman collection, configures Login Token Automation, clicks **Refresh Token**, sees the green "token saved" state and a populated `access_token` variable — and every imported endpoint sends no `Authorization` header, because it is looking for a variable named `token`.

---

#### [P1] F-A3 — No query-param API key, no custom auth scheme
**Found by:** D. **Class:** (b)

`authInjector.ts:59-98` is the complete auth vocabulary: `bearer` → hardcoded `` `Bearer ${token}` `` (`:63`), `basic` → hardcoded `Basic` (`:76,84`), `api_key` → header only (`:92`), `none` → `{}`. No query-parameter injection anywhere; no free-form scheme prefix.

**Failure scenario.** A dev whose staging API takes `?api_key=…` in the query string (very common for read-only APIs), or `Authorization: Token abc123` (DRF's default), or `Authorization: ApiKey …`, has no auth type that expresses it. The nearest workaround — an `Authorization` header row — is **not persisted** (F-H3) and suppresses the Auth tab entirely.

**Fix (in scope, additive per Rule 10).** Add an `in: 'header' | 'query'` discriminator to the existing `api_key` config, and let `bearer` carry an optional `scheme` defaulting to `'Bearer'`. ~10 lines in `authInjector.ts` plus two fields in the two auth editors. No new subsystem.

---

#### Remaining auth findings (P2)

| ID | Class | Finding |
|---|---|---|
| **F-A6** | (b) | The login request hardcodes exactly two headers and ignores project defaults entirely (`useRefreshAuthToken.ts:69-78`); it can only speak JSON in and JSON out (`:87-97`), so a token in a response **header** or `Set-Cookie` is unreachable, and an OAuth2 `application/x-www-form-urlencoded` `POST /token` cannot be used at all. |
| **F-A7** | (c) | `'inherit'` endpoints — **the DB default** — show **no** auth header preview even though one is sent (`HeadersEditor.tsx:26` early-returns `null`). "Inherits Bearer" and "inherits nothing" are visually indistinguishable. |
| **F-A9** | (c) | "Edit as cURL" silently discards `-u user:pass`: `parseCurl.ts:143-150` derives `authType`/`authConfig`, but `RequestPanel.tsx:130-141` maps only `method`/`url`/`headers`/`body`. The **other** cURL entry point (`CurlImportDialog.tsx:235-246`) handles it correctly, which is what makes the omission invisible. |
| **F-A10** | (a) | Resolved Bearer/Basic credentials are persisted **verbatim** to per-endpoint history (`useExecuteRequest.ts:189-198` → `RequestHistoryEntryResource.php:17`, returned to any project member) while `HeadersEditor.tsx:71-73` masks the same value behind an eye toggle. |

### 2.2 Base URL — the precedence chain, and who actually wins

| # | Condition | Result | Reported `BaseUrlSource` | Truthful? |
|---|---|---|---|---|
| 1 | a variable named exactly `baseUrl` exists in **any** scope (session/env/**project**/global) AND `project.base_url` does **not** contain `{{baseUrl}}` | that variable | `environment-override` | **No** — the winner may be project/global/session |
| 2 | `project.base_url` non-empty | `project.base_url`, with any `{{baseUrl}}` filled by rule 1 | `project` | yes |
| 3 | only a `baseUrl` variable exists | that variable | `environment-override` | partially |
| 4 | neither | `''` | `none` | yes |
| — | any near-miss key (`base_url`, `baseURL`) | **inert**, tooltip only (`interpolation.ts:91`) | n/a | *(known calibration case)* |

**Read sites, and whether they implement the same chain:**

| Read site | File:line | Scope list | Same as dispatch? |
|---|---|---|---|
| Send (dispatch) | `useExecuteRequest.ts:152` | `[session, env, project, global]` | — (reference) |
| Base URL chip (display) | `WorkspacePage.tsx:283-290` | `[env, project, global]` | **No — session tier missing** |
| Workflow run | `useRunScenarioSuite.ts:116` | `[thread, env, project, global]` | **No — session tier missing** |
| Workflow dry run | `ScenarioSuiteFormModal.tsx:145-150` | `[env, project, global]` | **No** |
| Login Token Automation | `useRefreshAuthToken.ts:66` | `[session, env, project, global]` | yes |
| **Copy as cURL (pre-Send)** | `RequestPanel.tsx:154` | none | **No — raw `project.base_url` string-concatenated, never interpolated** |

---

#### [P1] F-B1 — The Postman importer creates **both** `project.base_url` and a `baseUrl` project variable, after which editing Project Settings → Base URL is permanently inert
**Found by:** D. **Class:** (a)

`importPostman.ts:259-274` picks the collection variable named `baseUrl` as `plan.baseUrl`; `:616` writes it into `projects.base_url` as a **literal URL with no `{{baseUrl}}` placeholder**; `:698-704` *also* creates every collection variable — including that same `baseUrl` — as a project variable. Since the project's `base_url` contains no placeholder, `interpolation.ts:56-60` branch 1 fires and the **variable** wins.

**Failure scenario.** A dev imports their team's Postman collection (which, per Postman's own convention, defines a `baseUrl` collection variable). Everything works. Later they point the project at a new host by editing Project Settings → Base URL and pressing Save. **Nothing changes** — every request still goes to the old host. The Base URL chip even tells them the value is "Set by this environment's `baseUrl` variable," pointing at an environment that may not exist.

**Fix (one line, either way).** Have the importer write a `https://{{baseUrl}}`-style template into `base_url` so the variable *fills* rather than replaces it, or skip creating a project variable for the key already promoted to `project.base_url`.

---

#### [P1] F-B2 — `BaseUrlSource` has three values for a four-owner concept
**Found by:** D. **Class:** (c)

`interpolation.ts:56` searches every scope; `:34` declares only `'project' | 'environment-override' | 'none'`. `URLBar.tsx`'s `SOURCE_COPY['environment-override']` reads *"Set by this environment's `baseUrl` variable"* with the CTA *"Click to edit in the Variables panel"* — and `WorkspacePage.tsx:323-326` opens the panel on the **`project`** tab regardless. With no environment active at all, the tooltip still blames "this environment."

---

#### [P1] F-B3 — The Base URL chip resolves **without** the session tier that dispatch uses — and the chip is itself the UI that creates session overrides
**Found by:** D. **Class:** (c)

`WorkspacePage.tsx:268-270` carries a comment explicitly claiming *"same resolution `useExecuteRequest.ts` applies when it actually sends the request, so the chip never diverges from Send."* Falsified by the missing tier at `:277-282`. And `variableChips.tsx:75-83` renders a "Session override…" input inside the chip's own hover card.

**Failure scenario.** A dev hovers `{{baseUrl}}`, types a session override to hit a colleague's machine for one test. The request correctly goes to the override. The chip, the URL-bar preview (`URLBar.tsx:332`), and the "→ resolved URL" tooltip all keep showing the **old** host. They believe they are testing staging while hitting a laptop. **Fix: one line.**

---

#### [P1] F-B4 — "Copy as cURL" before the first Send emits a *different request* than Send would
**Found by:** D. **Class:** (a) + (c)

`RequestPanel.tsx:161-167` uses `lastExecutedRequest ?? draftAsCurlRequest`. The fallback (`:152-159`) does naive string concatenation of the **raw, un-interpolated** `project.base_url` template (so an embedded `{{baseUrl}}` survives into the copied command, and no `combineBaseAndPath` slash handling runs), passes **draft headers only** (no project defaults, no auth, no `Content-Type`), and passes the **raw** body — so a request authored in the default Form body mode copies with **no body at all**.

**Failure scenario.** A dev configures an endpoint (Bearer auth, form body) and — before ever pressing Send — clicks "Copy as cURL" to paste into a bug report. What they hand over is an unauthenticated command against `https://{{baseUrl}}/api/orders` with no body. It fails for the recipient, who reasonably concludes the API is broken. The **same button** produces a fully correct command one Send later, with nothing indicating which of the two you got.

---

#### [P1] F-B5 — Live demo data currently ships the inert key and an `https://localhost` base
**Found by:** D · **independently re-verified against the live DB during synthesis.** **Class:** data, not code — **fix before the demo**

```
environment_variables:  base_url → 10 rows (INERT)   baseUrl → 6 rows (working)
projects: E-Commerce Platform API  base_url = https://localhost:8010/api/
          TaskFlow Management API  base_url = https://localhost:8010
```

Per `interpolation.ts:56`, all ten `base_url` rows are inert — switching environments during the demo will appear to do nothing. And **`https://` to localhost** fails the TLS handshake, which is exactly the failure `describeConnectionFailure` (`requestDispatcher.ts:30-33`) exists to explain.

### 2.3 Variable precedence — claimed chain: session → environment → project → global

| Resolution site | File:line | session | thread | env | project | global | Environment chosen by |
|---|---|---|---|---|---|---|---|
| Single-request dispatch | `useExecuteRequest.ts:93-100` | ✅ | — | ✅ | ✅ | ✅ | raw global `activeEnvironmentId` |
| Chip resolved/unresolved state | `useAllVariableSuggestions.ts:17-59` | ✅ | ❌ | ✅ | ✅ | ✅ | raw global + **global `selectedProjectId`** |
| Workflow real run | `useRunScenarioSuite.ts:311` | **❌** | ✅ | ✅ | ✅ | ✅ | `useGoverningEnvironment(suite.project_id)` |
| Workflow pre-flight blocker | `useRunScenarioSuite.ts:147` | **❌** | declared-only | ✅ | ✅ | ✅ | same |
| Workflow dry run | `ScenarioSuiteFormModal.tsx:338` | **❌** | ❌ | ✅ | ✅ | ✅ | raw global |
| Login Token Automation | `useRefreshAuthToken.ts:62` | ✅ | — | ✅ | ✅ | ✅ | raw global |
| Base URL chip | `WorkspacePage.tsx:281` | **❌** | — | ✅ | ✅ | ✅ | raw global |

---

#### [P1] F-V1 — The Workflow runner silently drops the session tier — and its pre-flight blocker will **refuse to run** a suite whose variable exists only as a session override
**Found by:** D. **Class:** (a) + (c)

`useRunScenarioSuite.ts:311` builds `[threadScope, envScope, projectScope, globalScope]` — `sessionOverrides` is never read anywhere in the file. `simulateUnresolvedVariables` (`:135-158`) uses the same tier-less list, and `execute()` (`:264-267`) **hard-blocks the run** on anything it can't resolve.

**Failure scenario.** A dev debugging a race hovers `{{orderId}}`, sets a session override, confirms the single request works, then opens the Workflow that uses the same variable and clicks **Run**. The run is **blocked** with "unresolved variable: orderId" — for a variable the app is visibly resolving green one panel over. Conversely, a session override of an *already-defined* variable is silently ignored by the run, which quietly uses the environment value instead — **the run reports green against the wrong data.**

---

#### [P1] F-V2 — Chip resolved/unresolved state resolves against a **different project** than dispatch does
**Found by:** D. **Class:** (c)

`useAllVariableSuggestions.ts:20-24` reads `useUIStore.selectedProjectId` (the *sidebar's* focused project); `RequestPanel.tsx:111` passes `tab.projectId` into `useExecuteRequest`. Tabs persist across project switches (`store.ts:42`), so the two diverge for as long as a tab stays open. `variableChips.tsx:36-38` decides green/red purely from the suggestion list.

**Failure scenario.** A dev has an endpoint from Project A open, clicks Project B in the sidebar, comes back to the tab. `{{tenantId}}` (a Project-B variable) renders **green/resolved**; pressing Send resolves against Project A, leaves `{{tenantId}}` literal in the URL, and 404s. The chip and the wire disagree with no indication.

---

#### [P1] F-V4 — "Which environment is active" has two owners; the main selector writes only one, and nothing ever reads the other
**Found by:** D. **Class:** (a) + (c)

Server: `environments.is_active`, set by `EnvironmentService.php:99-103` as a **project-wide** write affecting all members. Client: `store.ts` persists `activeEnvironmentId` to localStorage. **`TopBar.tsx:149`** — the primary Environment dropdown — calls `setActiveEnvironment(value)` **only**. `GlobalVariablesPanel.tsx:461-468` and `WorkspacePage.tsx:436-437` (Ctrl+Shift+E) call **both**. `grep is_active frontend/src` → three hits, all in `types/variable.ts:14`. **Nothing reads it.**

**Failure scenario.** A dev activates "Staging" from the Variables panel (server + client), then switches to "Production" from the top bar (client only). They demo from a second machine, or after clearing site data: localStorage is empty, so Postboy shows **"No Environment"** and every `{{baseUrl}}`/`{{token}}` goes unresolved — while the server has recorded an active environment the whole time. Meanwhile their harmless-looking activation silently mutated shared project state for every teammate.

---

#### Remaining variable findings (P2)

| ID | Class | Finding |
|---|---|---|
| **F-V3** | (a) | `useGoverningEnvironment` — which exists precisely because `activeEnvironmentId` may belong to another project — is applied at **2 of 7** sites. `useExecuteRequest.ts:64,69,74`, `ScenarioSuiteFormModal.tsx:99-108`, `useRefreshAuthToken`, `useAllVariableSuggestions.ts:21` and `WorkspacePage.tsx:275` all use the raw global. |
| **F-V5** | (b) | `jsonPath.ts:28-29` returns `String(current)` guarded only against `null`/`undefined`, so a path landing on an object writes the literal string **`"[object Object]"`**. Not `null`, so the "not found in response" guard passes, the green save path runs, and every subsequent request sends `Authorization: Bearer [object Object]`. Used by all three extraction paths. |

### 2.4 Headers

#### [P1] F-H1 — Case-mismatched header keys **merge** rather than override
**Found by:** D (Node-verified) **and** B (wire). *[overlaps prior: 2026-08-11 P0-2]*
**What's new:** P0-2 was about duplicate *rows in the data*; `headerDedupe.ts` plus the `(project_id, key)` unique index closed that. This is the **builder-side** collision dedupe cannot see — keys differing in case between two **different sources**. Verified: `new Headers({'Content-Type':'application/json','content-type':'application/xml'})` → `content-type: "application/json, application/xml"`. Guzzle's PSR-7 `setHeaders` merges identically, so the proxy path behaves the same.

**Failure scenario.** A dev sends XML to a legacy endpoint: Raw body, plus a header row `content-type: application/xml` (lowercase, as curl prints it). `useExecuteRequest.ts:128` has already set `Content-Type: application/json`; the wire becomes `application/json, application/xml` and the server 415s. The Headers tab shows exactly one, correct-looking row.

#### [P1] F-H2 — `Content-Type: application/json` is hardcoded, and the two Workflow builders apply it **after** the step's own headers, overwriting an explicit value
**Found by:** D. **Class:** (b) + (a)

`useExecuteRequest.ts:127-129` sets it **before** the draft loop (`:145-149`) ⇒ user override wins. `useRunScenarioSuite.ts:103-108` sets it **after** the step loop (`:78-82`) ⇒ user value destroyed. `ScenarioSuiteFormModal.tsx:353-357` — same. Three builders, two orderings.

**Failure scenario.** A dev targeting a JSON:API service sets `Content-Type: application/vnd.api+json` on a Workflow step (required by spec; 415 otherwise). Dry run and real run both silently rewrite it to `application/json`; the single-request Run view honours it. The step card shows the header the user typed.

#### [P1] F-H3 — Endpoint-level headers have **no server-side owner at all**
**Found by:** D. **Class:** (a)

Live schema: `DESCRIBE endpoints` has no headers column. `store.ts:570` initialises `requestDrafts: {}` with **no** localStorage rehydration. `RequestPanel.tsx:173-181` re-seeds a reopened tab from `endpoint.path` + `query_params` only. No update path sends headers.

**Failure scenario.** A dev adds `X-Tenant-Id: acme` and `Idempotency-Key: {{run_id}}` on an endpoint's Headers tab, gets a green 201, closes the laptop. Next morning — or after any page refresh, or on a teammate's machine — the rows are **gone** and the next Send 400s. Nothing was ever marked unsaved (`RequestPanel`'s `isDirty` at `:192` tracks only method and path). Postman-imported request headers land in the same void, with no warning.

#### Remaining header findings

| ID | Sev | Class | Finding |
|---|---|---|---|
| **F-H4** | P2 | (a) | The dry-run builder (`ScenarioSuiteFormModal.tsx:344`) is the one header path that never calls `dedupeProjectDefaultHeaders`. Latent — the DB constraint now prevents new duplicates (verified: `project_default_headers_project_id_key_unique` under `utf8mb4_unicode_ci`, genuinely case-insensitive) — but it is the one surface that would re-expose legacy bad data. |
| **F-H5** | P2 | (c) | Forbidden headers (`Cookie`, `Host`, `Origin`…) are silently dropped on the direct-fetch branch and honoured via the proxy — `requestDispatcher.ts:56` picks the branch by `isPrivateHost`. `parseCurl.ts:73-74` maps `-b/--cookie` straight into `headers['Cookie']`, so this is one paste away. Point the same setup at localhost and the cookie silently disappears. |
| **F-H6** | P3 | (b) | `headerDedupe.ts:6` normalizes with `.trim().toLowerCase()`; MySQL's `utf8mb4_unicode_ci` is PAD SPACE but does **not** ignore leading whitespace, so `' Content-Type'` and `'Content-Type'` are two valid DB rows the frontend collapses into one — the second silently disappears. |

### 2.5 Path params vs. `{{var}}` — P0-3 status: **PARTIALLY FIXED**

**Found by:** D. *[overlaps prior: 2026-08-11 P0-3]* **Class:** (c) · **Severity: P1**

**What shipped (verified).** `urlTokens.ts:12` recognises single-brace `{token}` as a distinct part type and `URLBar.tsx` renders it via `PathParamChipSpan` (red chip + "use `{{token}}`" tooltip) — measured at 5.39:1 by Lane B, ✅. `urlTokens.ts:58-73` (`describeUnresolvedUrl`) produces a token-specific message ✅ — *conditionally*.

**What is still open (verified).**

1. **The improved message is unreachable on the path the demo actually uses.** `describeUnresolvedUrl` is called at `requestDispatcher.ts:99` and `:129` — **both inside `catch` blocks**. Node-verified: `new URL('http://localhost:8010/api/users/{id}').href` → `…/users/%7Bid%7D`, and `fetch` does **not** throw. So on `dispatchDirect` — taken for every `localhost`/private host, i.e. **every endpoint in the seeded demo** — the request is really sent, the server returns a plain **404**, and `describeUnresolvedUrl` never runs. The better message only appears against a public host, because it comes from Laravel's URL validation failing in the proxy.
2. **Send is not blocked.** `URLBar.tsx:257-259` has no token check, while the Workflow runner *does* hard-block (`useRunScenarioSuite.ts:264-267`). Two answers to "may this fire with an unresolved token?"
3. **Workflow steps don't flag `{id}` at all.** `collectUnresolvedKeys` (`useRunScenarioSuite.ts:32-41`) matches `/\{\{([^}]+)}}/g` only. A step URL containing `{id}` passes pre-flight and fires N threads at `%7Bid%7D`.
4. **The concept is still two systems** — `urlTokens.ts` (URL-only, knows `{token}`) vs. `variableChipParsing.ts` vs. `interpolation.ts` (both `{{var}}`-only). `CLAUDE.md` §9's own note that the follow-up was made "at the message layer, not the routing layer" is accurate — and the message layer turns out to be the *less* reachable of the two on the primary dev target.

**Fix (in scope).** Either auto-normalize `{token}` → `{{token}}` on endpoint save/import (one regex; removes the second syntax permanently), or gate Send the way the Workflow runner already gates Run, which makes the existing message reachable on **both** branches. Also feed path params into `collectUnresolvedKeys`.

### 2.6 Other concepts

#### [P1] F-O1 — A `schema` assertion **passes** against a root array, an empty body, or an HTML error page
**Found by:** D · **independently re-verified during synthesis.** **Class:** (b)

`driftValidator.ts:47-49`: `if (typeof body !== 'object' || body === null || Array.isArray(body)) return []` — zero violations, indistinguishable from "fully valid." `scenarioAssertions.ts:71-75`: `const pass = !!fields && validateDrift(fields, body).length === 0`. `parseBody` returns `undefined` for non-JSON.

**Failure scenario.** A dev adds `matches schema (User)` to a Workflow step hitting `GET /users`, which returns a root array `[{…},{…}]` — the single most common list-endpoint shape. The assertion reports **green** without inspecting a single field. When that endpoint later starts returning a 500 HTML page, the assertion is **still green**. The same blind spot applies to the single-request drift panel. *In a QA-and-concurrency product, an assertion that is green when the response isn't even JSON is the worst possible failure mode.*

**Fix (in scope).** Return an explicit `not_an_object` violation instead of `[]` (additive to `DriftViolation`), and for `type: 'array'`-rooted contracts validate each element. No DSL needed — the Resource model already expresses both shapes.

#### [P1] F-O2 — Editing and re-saving a Workflow silently corrupts a string `expected` into a number
**Found by:** D. **Class:** (c)

`stepDraft.ts` — `coerceExpectedValue(text)` does `JSON.parse` with a raw-string fallback; `expectedValueToText(value)` emits a string **without quotes**. Round trip: stored `"42"` → text `42` → re-coerced to `42` (number). `evaluatePerThreadAssertions` (`scenarioAssertions.ts:57`) compares with strict `===`.

**Failure scenario.** A dev asserts `data.code eq "0"` against an API returning numeric-looking string codes (Stripe-style IDs, `"200"` envelopes, zero-padded refs). It passes. Later they open the suite to rename a step and press Save — untouched, the assertion is rewritten to `expected: 0` and now fails on every run. The failure label reads `data.code eq 0` and never prints the actual value.

#### [P1] F-O3 — Postman import drops all item-level headers and ignores collection-level auth, warning about neither
**Found by:** D. **Class:** (b)

`importPostman.ts:469-489` builds the endpoint from `method`/`url`/`auth`/`body` only; `req.header` is consumed exclusively for examples (`:421`). `PostmanCollection` (`:75-79`) has **no `auth` field at all** — collection- and folder-level auth are never parsed, so `req.auth?.type` is `undefined` for the very common collection where auth is defined once at the root. `authWarnings` (`:485-488`) only fires on an *item-level* auth type, so both downgrades are warning-free.

**Failure scenario.** A dev imports a 60-request collection whose auth is set once at the collection root as Bearer `{{token}}`, and whose requests carry `Accept: application/vnd.myapi.v2+json`. The import reports success with **0 warnings**; every endpoint arrives as **No Auth** with **no headers**, and all 60 fail on first Send. (Compounded by F-A5 and F-B1 — an imported collection currently fails for three independent reasons.)

#### Remaining

| ID | Sev | Class | Finding |
|---|---|---|---|
| **F-O4** | P2 | (b) | A Workflow step body can only be a flat JSON **object** (`types/scenario.ts`; `stepDraft.ts` throws for arrays). No concurrency test can be written against a bulk endpoint taking `[{…},{…}]`, nor an OAuth `POST /token` taking form-encoding — in a feature whose entire purpose is racing real endpoints. |
| **F-O5** | P2 | docs | `PRODUCT.md:39` ("up to 2 levels") and `README.md:275` ("one level deep") are both false, contradict the shipped unlimited nesting, **and contradict each other**. See §5. |

### 2.7 Suspected, unverified

- `neq` field assertion passes on a **missing** field (`scenarioAssertions.ts:58`: `pass = !exists || actual !== expected`) — reads as intentional-but-debatable.
- `buildStepRequest` ignores the per-tab `disabledProjectHeaders` toggle that `useExecuteRequest.ts:138` honours — arguably a design question, not a bug.
- Electron's forbidden-header behaviour (F-H5) is inferred from `dispatchDirect` using renderer `fetch`; the desktop build was not run.
- `urlTokens.ts` flags `{id}` but not Express/Rails-style `:id`; no import path was confirmed to produce `:id`.

---

## 3. Design Specificity Verdict — **6.5 / 10** (was 7/10)

**Found by:** A, called before any tooling.

The authored core is intact and still the best thing about the product: the 3-pillar contract strip above the URL bar, the concurrency timeline's per-thread offset bars, the Workflow step card's IDE-artifact density. Nothing in this pass disputes the 08-13 read on those. Density discipline is still real and measured (`h-7` rows, 11–12 px glyphs, 12 px labels) — that is why this is 6.5 and not 4.

What changed is that **the newest shipped surface is the least authored one in the product.** `FolderRow.tsx:226-235` renders a chevron, a folder glyph, and a name — byte-for-byte the generic file-explorer row — and the handbook copy shipped alongside it says so out loud: *"just like Postman or a regular file explorer."* That is a category-interchangeable answer delivered in the voice of the category `PRODUCT.md`'s Brand Commitments explicitly reject.

The miss is concrete, not stylistic. A contract-first workspace's tree is the one place a **contract-health roll-up** belongs — "this folder holds 11 endpoints, 3 have drifted" — and `PRODUCT.md` Principle 5 says the contract is never more than zero navigation away. Measured live, a folder row carries exactly four attributes (`class`, `role`, `tabindex`, `aria-label`) and zero product-specific signal. Unlimited nesting made this *more* generic, not less.

**Deterministic scan (Lane B).** `detect.mjs --json` across all 13 required directories returned **`[]`, exit 0** — genuine clean. This was proven not to be a no-op by a control probe against a deliberately-flawed scratch file (**exit 2, 6 findings**: gradient-text, ai-color-palette, bounce-easing ×2, overused-font). A widened scan of all of `frontend/src` returned exactly **one** finding — `lib/funMode.ts:174` bounce-easing — which is a false positive (the isolated easter-egg module; overshoot easing is its point).

**Visual overlay (Lane B).** Script injection succeeded (`{"titleOK":true,"scriptOK":true,"cspMeta":[]}`); `live-server.mjs` was started on `:8400`, `detect.js` injected into 3 views, and the server stopped. Console reported **7 / 15 / 16** anti-patterns: `undersized-ui-text` ×15 (including **9 px** "project" origin tags in `HeadersEditor`), `tiny-text` ×6, `clipped-overflow-container` ×6, `layout-transition` ×3 (`body` animating `height`), `radial-spotlight-glow` ×2, `cramped-padding`, `border-accent-on-rounded`. Note the delta vs. the static scan: the static pass on the same code is clean, and every overlay finding requires rendered geometry. `text-occlusion` ×11 is reported but **unconfirmed** — the selectors are positional and Lane B did not independently resolve them.

*(No overlay is currently visible in a browser tab — the live server was stopped as required.)*

---

## 4. Status of the 2026-08-13 findings — re-verified, not assumed

**Found by:** B and C independently, converging.

| 08-13 finding | Status | Proof from current code / live app |
|---|---|---|
| Fabricated wall-clock timestamps (`ConcurrencyTimeline`) | ✅ **Fixed** | `useRunScenarioSuite.ts:323` anchors `firedAtEpochMs = Date.parse(startedAt) + (firedAtMs − runOriginPerfMs)`; `performance.timeOrigin` no longer appears anywhere in `src/`; regression test at `useRunScenarioSuite.test.ts:236` states the invariant by name. **Residual:** runs persisted *before* the fix still render legacy values via the fallback, with no marker. |
| Hover-only row actions invisible on focus | ✅ **Fixed to zero** | 11/11 `group-hover:opacity` sites now paired (10 × `group-focus-within:opacity-100`, 1 × `focus-visible:opacity-100`). The one sweep that actually reached zero. |
| `EndpointPicker` incomplete combobox ARIA | ✅ **Fixed** | `EndpointPicker.tsx:82-91` now carries the complete set: `role="combobox"`, `aria-controls`, `aria-activedescendant`, `role="listbox"` on the popup. |
| `prefers-reduced-motion` (P3) | ✅ **Fixed as scoped** | Two media blocks apply under `reducedMotion: 'reduce'` — `index.css:163` pins dialog enter/exit scale to identity, plus a sonner block. Correctly scoped, not a blanket duration kill, exactly as the report recommended. |
| P0-1 sidebar-drawer resize regression | ✅ **Fixed** (partially verified) | `WorkspacePage.tsx:169` — `sidebarDrawerOpen` initialises `false` and is only set by explicit user action. Live resize 1440 → 1200 → 1024 → 900 → 768 with the Variables panel open: **no horizontal overflow at any width**, no backdrop element. *Partially verified* only because the Send button did not render in the headless session, so the original `elementFromPoint` occlusion assertion could not be repeated. |
| Un-swept `-600` field-type rows | ✅ **Fixed for the failing values** | `enum` is now `green-700`, `number`/`integer` `orange-700` in all four maps. Remaining `-600` are `blue-600` (5.10:1) and `purple-600` (5.39:1), both passing. **But see the new finding below.** |
| Bare `-400` semantic color layer | ⚠️ **Partially** | Highest-traffic instance fixed (`MethodBadge.tsx:5-11` is now `text-X-700 dark:text-X-400`), and a live theme-swap diff found **0** colors that fail to update. **26 unpaired occurrences in 11 files remain**, light ratios **1.34–2.81:1** — including `EndpointFormModal.tsx:412`, a `role="alert"` validation message in `text-red-400` (2.81:1). |
| `/50` ring + `/40–/70` muted-foreground ladder | ⚠️ **Partially** | Ring: `input.tsx` and `textarea.tsx` moved to full-opacity `ring-ring` — **2 instances survive**, and **one of them is new** (`FolderTreePicker.tsx:128`; the other is `VariableInput.tsx:285`, measured **1.94:1** live). Ladder: `/40` and `/70` gone; **`/50` ×21 (2.58:1), `/30` (1.70:1), `/60` (3.27:1) all still fail in both themes.** Two of the `/50` sites are the shared `input`/`textarea` **placeholder color** — every text field in the product. |
| `text-X` on `bg-X/10` tinted grounds | ⚠️ **Partially** | Fixed at the two safety-critical sites named (`pathParamChip.tsx:62`, `variableChips.tsx:114` → 5.39:1). **Still open** at `DriftReport.tsx:16-18` (`text-orange-400`/`yellow-400`/`purple-400` on tinted grounds — bare `-400` *and* a tint, the worst combination in the codebase, **1.43–2.40:1**), `ResponseViewer.tsx:191` (**1.34:1**), and the P0-5 trust banner itself (`text-destructive` on `bg-destructive/10` → **3.87:1**). |

**Summary: 5 fixed outright, 4 partially fixed with concrete residue, 0 regressed — but one pattern was re-introduced by new code.**

### New color findings

#### [P1] The `-700` fix was validated against **white**; the surfaces it renders on are not white
**Found by:** C **and** B independently, from different probes.

| Instance | Composited ground | Ratio | Need |
|---|---|---|---|
| `POST` badge, sidebar endpoint row | `#dae2eb` / `#dbe6f0` | **3.78 / 3.91:1** ✗ | 4.5 |
| `POST` badge, open tab strip | `#ebf0f5` | **4.30:1** ✗ | 4.5 |
| `PUT` (`yellow-700`), sidebar | `#dbe6f0` | **3.90:1** ✗ | 4.5 |
| `PATCH` (`orange-700`), sidebar | `#dbe6f0` | **4.18:1** ✗ | 4.5 |
| `GET` (`blue-700`), sidebar | `#dbe6f0` | 5.40:1 ✓ | 4.5 |

Same class, same file (`MethodBadge.tsx:7`). The fix holds on the page background (`green-700` 4.81:1) and fails on the row backgrounds it actually renders on. **This is the identical "measured against the wrong background" root cause the 08-13 report flagged for `bg-X/10` tints — recurring one level up, on an opaque surface token.**

#### [P2] `ROLE_COLORS` — a light-theme layer no sweep has reached
**Found by:** B. `features/projects/constants.ts:10-15` pairs correctly but chose `-500` for the light half: owner `yellow-500` **1.86:1**, qa `green-500` **2.16:1**, backend `blue-500` **3.66:1**, frontend `purple-500` **4.01:1**. All four fail, rendered at `text-xs font-medium` in `MembersTab.tsx:49,72,158`.

#### [P3] `TYPE_COLORS` has **diverged** across its four duplicate copies
**Found by:** B. `fieldFormUtils.ts:5` uses `-700`; `TokenPathPicker.tsx:11`, `InheritanceMatrix.tsx:7` and `ResourceContractTree.tsx:10` use `-600`. All four pass AA — the finding is that the same semantic token now renders **two different colors** depending on which duplicate a surface happened to import.

---

## 5. The Folders feature — first audit (`ca3179e`)

### [P0] `assertNoCycle`'s walk has no termination guard — one bad row wedges the entire backend
**Found by:** C (live fault injection) · **code independently re-verified during synthesis.**
**Location:** `backend/app/Services/FolderService.php:90-98`

```php
$current = $this->getQuery()->find($newParentId);
while ($current !== null) {                     // no visited-set, no depth cap, no iteration limit
    if ($current->id === $folder->id) { throw ...; }
    $current = $current->parent_id !== null ? $this->getQuery()->find($current->parent_id) : null;
}
```

**Verified live.** A two-node cycle was written directly into `folders` via tinker (A.parent = B, B.parent = A), then one ordinary `PATCH /api/folders/{C}` was issued:

- the request **never returned** — aborted at **20,002 ms**;
- an *unrelated* `GET /api/projects` issued afterwards took **12.19 s** (normal ~0.012 s), because the wedged request held the single PHP worker;
- after removing the cycle, the same request returned in **0.012 s**.

**How a cycle can arise (partially verified).** `update()` (`:49-56`) does read-then-write with **no transaction and no row lock**. Two concurrent `PATCH`es — A→B and B→A — each pass `assertNoCycle` against the pre-write state and both commit. Lane C could **not** reproduce this end-to-end (25 attempts, all serialized) because `docker compose up` runs `php artisan serve` single-worker — the exact trap `CLAUDE.md` §9 documents. **The consequence of a cycle is fully verified; the race that produces one is code-level reasoning plus a documented inability to test it on this server.** Note the irony: Phase 6 is the race-detection phase.

**Fix.** (a) Add a visited-set or hard iteration cap and fail closed with a 422 rather than spinning; (b) wrap `update()` in a transaction with `lockForUpdate()`; (c) replace the per-level `find()` with one recursive CTE or a single `whereIn` walk. All inside the service layer — no orchestration.

### [P0] Re-parenting a folder is mouse-only, and the product tells screen-reader users otherwise
**Found by:** A (filed P0) **and** C (filed P1), independently, with identical measurements. Filed here as **P0** because it prevents task completion entirely for an entire class of user.

Three independent blocks, each measured:

1. **`FolderTreePanel.tsx:123-125`** registers only `PointerSensor`. `grep -rn KeyboardSensor frontend/src` → **0 hits**. Live: focusing a drag handle and pressing `Space` produced **empty** `aria-live` regions and no drag session.
2. **dnd-kit's default instructions are still wired up and announced.** Every grip carries `aria-describedby="DndDescribedBy-0"`, whose text reads *"To pick up a draggable item, press the space bar. While dragging, use the arrow keys…"* **The product is actively instructing AT users to use a mechanism it did not build.**
3. **The documented fallback fails too.** `ca3179e`'s own commit message names "a keyboard-reachable *Move to…* action" as the alternative. In `FolderTreePicker` (`:60-70`) folder options are bare `<div role="option">` with no `tabIndex` and no key handler; `role="listbox"` ancestors = **0** (invalid ARIA on its own). Live on an 8-option picker: `ArrowDown` left `document.activeElement` unchanged across 8 presses, and `Tab` walked **straight out of the popover** into the parent dialog. **Only "None (root)" is reachable**, because `PopoverClose` happens to give it `tabIndex=0`.

The consequence is that both `announcements` (`FolderTreePanel.tsx:144-160`) and the `describeDragItem` helper — real, thoughtful, well-written work — are **unreachable**, because the one line that makes them fire was never added.

**Fix.** Add `useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })` (one line, and it activates the announcements already written); make `FolderTreePicker` a real listbox with roving `tabIndex` and `aria-activedescendant` — the exact pattern `EndpointPicker.tsx:82-91` already ships correctly in this codebase.

### [P1] No depth cap anywhere: 32+ levels accepted server-side; the tree is unreadable from depth 6
**Found by:** C (API + live measurement), corroborated by A.

Built via the API — **all 32 additional levels returned `201`**; the probe's note reads `stoppedAt: "never (32+ levels accepted)"`. Rendered at 1440 px with the sidebar at its 255 px default (tree container `clientWidth = 226`):

| Depth | Row width | Label width | Truncated |
|---|---|---|---|
| 1 | 218 | 150 | no |
| 3 | 184 | 116 | no |
| **6** | 133 | **65** | **yes** |
| 8 | 99 | 40 (floor) | yes |
| 11 | 48 | 40 | yes |
| 31 | **16** | 40 | yes |

`scrollWidth = 767` vs. `clientWidth = 226`; **27 of 40 rows truncated.** The `min-w-10` floor added by this commit applies to the *label span* only — the row `<div>` has no minimum, so from ~depth 11 the row collapses to a 16 px sliver with its 40 px label spilling outside it. The commit's claimed *"horizontal scroll fallback"* measurably never engages at realistic depths (Lane A: `clientWidth 226 === scrollWidth 226, canScrollX: false` with all 8 probe levels open). And the same commit gave `EndpointRow.tsx:83,85` a `title=` for truncated names while giving the identical `min-w-10 truncate` span at `FolderRow.tsx:233` **none**.

**Standard:** WCAG 1.4.10 Reflow, 1.4.4 Resize Text. **Fix:** cap indentation past ~depth 4 with a depth chip, give the row a `min-w`, add `title={folder.name}`, and add a server-side depth ceiling so the API cannot outrun the UI.

### [P1] A folder drag can **only** re-parent — a reorder attempt silently restructures the tree
**Found by:** A (live, twice).

`FolderTreePanel.tsx:285-308` maps every folder drop to `parent_id = overId` and always sets `newOrder = max(siblings.order) + 1`. There is no sibling-position insert, and no other folder-`order` mutation exists in the UI. After the mutation the moved row remounts, its component-local `isExpanded` (`FolderRow.tsx:74`) resets to `false`, and no toast, undo, or scroll-into-view fires.

**Repro (measured).** Dragging `Level 4 folder` (depth 3) onto `Level 1 folder`, intending to place it *beside* `Level 1`: `Level 4` moves to x = 42 (depth 1, now a **child** of `Level 1`) and `Level 5`–`Level 8` **disappear from the tree entirely** until manually re-expanded. `README.md:275` explicitly promises the other behaviour.

**Fix.** Add a drop-position band — top/bottom thirds insert as a sibling (writing a real `order`), middle third re-parents — with a distinct insertion-line vs. row-ring indicator so the outcome is visible before release. Lift expansion state into a keyed map so it survives the mutation. Add a toast with Undo.

### [P1] No tree semantics anywhere in the sidebar
**Found by:** A **and** C, identical measurements.

`role="tree"` = 0, `role="treeitem"` = 0, `role="group"` = 0, page-wide. A folder row's complete attribute set is `class`, `role="button"`, `tabindex="0"`, `aria-label="Toggle folder X"` — **no `aria-expanded`** (measured 0/2 rows) despite the row being a pure disclosure toggle, and **no `aria-level`**. Depth is conveyed exclusively by 17 px of indent.

Under the old 2-level cap this was survivable. At depth 8 the same announcement is "button, Toggle folder Level 1 folder" repeated eight times with no expanded state and no parent-child relation. **`aria-expanded={expanded}` is one line and closes the worst of it immediately.**

### [P1] All 7 endpoint drag handles have no accessible name
**Found by:** C. `FolderRow.tsx:221` has `aria-label={\`Drag folder ${folder.name}\`}`; `EndpointRow.tsx:72-79` has none. Of 10 handles sampled, all 7 endpoint handles reported `accessibleName: "(NONE)"` with `role="button" tabIndex=0`. With 17 endpoints in the test project that is 17 anonymous tab stops. **WCAG 4.1.2 (A). One attribute.**

### [P2] Three parallel implementations of the same descendant/cycle rule
**Found by:** C.

| Implementation | File | Algorithm |
|---|---|---|
| `assertNoCycle` | `FolderService.php:82-99` | ancestor walk, one query per level, **no termination guard** |
| `descendantIds` | `FolderTreePanel.tsx:63-76` | iterative fixed-point — cycle-safe |
| `collectDescendantFolders` | `lib/folderTree.ts:22-28` | naive recursion — **not** cycle-safe |

Two of the three are called from the *same component* to enforce the *same* rule. `folderTree.ts` was created by this commit specifically to be the shared module, then absorbed only two of four recursive helpers, leaving `subtreeContains` (`FolderTreePicker.tsx:34-38`) and `descendantIds` outside it. Separately, `FolderTreePicker` is a **second folder tree** with strictly worse semantics than the sidebar's, rather than a reuse of the one that already exists one file over.

### [P2] The tree is O(n²) by construction
**Found by:** C. `childrenOf` (`FolderTreePanel.tsx:129-133`) spreads and filters the **entire** folder array on every call, and `FolderRow` calls it 2–3× per row → O(folders²) per render. `endpointsInFolder` does the same against the endpoint array. The auto-expand effect (`FolderRow.tsx:117-122`) runs a full recursive subtree walk in **every** mounted row on every `activeTabId` change. `FolderRow.tsx:89` calls `useFolderList(projectId)` in every row, creating one query subscription per row. No `React.memo`, no `useMemo` in the file.

**Measured: not currently biting** (0.3 ms layout read at 40 rows / 966 DOM nodes). This is a structural finding that now grows with a depth limit that no longer exists.

### [P2] `FolderTreePicker` re-introduces `ring-ring/50` and hard-codes DnD feedback colors
**Found by:** C **and** B. `FolderTreePicker.tsx:128` is one of only **two** surviving `focus-visible:ring-ring/50` instances app-wide (measured **1.94:1**) — the newest file in the repo copied the pre-fix version of a pattern the 08-13 remediation removed from the shared primitives. Drag feedback uses raw palette values with no token and no dark variant (`ring-blue-500`/`ring-red-500`, `bg-red-600 hover:bg-red-700` on delete) where a `destructive` token and button variant already exist.

### [P3] Additional folder-feature items
- **Postman import recurses unboundedly over untrusted JSON** (`importPostman.ts:454-470`) with no depth guard, and creates folders one sequential `await` at a time (`:624-636`) — a 200-folder collection is 200 serial round-trips. (C)
- **Nested interactive elements** — 9 elements with `role="button"` contain a nested button (`FolderRow.tsx:195-236`, `EndpointRow.tsx:53-124`, `FolderTreePicker.tsx:71-78`). (C)
- **`Space` on a row does not `preventDefault`** (`FolderRow.tsx:213`, `EndpointRow.tsx:69`), so it also scrolls the container. *Partially verified* — confirmed in code, not observed live. (C)
- **New subfolders can land mid-list**: `FolderRow.tsx:153` uses `order: children.length` while drag/move use `max(order)+1` — after any re-parent the two schemes disagree. (A)
- **The Move dialog can be a dead end** — right-clicking a root folder that is everything's ancestor opens a picker whose only option is "None (root)", where it already is. No empty-state message. (A)
- **Expanding an empty folder emits a measured 189 × 0 px void** — `FolderRow.tsx:254-308` has no empty branch. (A)
- **The blocked-drop warning shows the wrong reason** — moving the pointer off a descendant onto a non-droppable section header leaves `ring-red-500` and the "Can't drop a folder into itself" caption on the *previous* target. Behaviour verified; mechanism (dnd-kit rect-collision retention) inferred. (A)
- **Contradictory comments in the same feature** — `FolderTreePanel.tsx:299-300` calls a guard "unreachable"; `FolderRow.tsx:111-113` documents (correctly) why it isn't. A future reader trusting the stale comment could delete the only client-side block. (A)

### [P2] Documentation contradicts the product in six files, and contradicts itself
**Found by:** A, C **and** D, independently.

`ca3179e` updated `docs/handbook/user-guide/folders.md` and `docs/handbook/technical/folders.md` correctly — and stopped. Still asserting the removed cap:

- `PRODUCT.md:39` — *"Projects → Folders (up to 2 levels) → Endpoints"* — the product-schema source of truth every future audit reads
- `README.md:275` — *"folders nest one level deep"*, **and** *"drag-and-drop endpoints/folders to reorder or nest them"* (folder reordering is not implemented at all)
- `docs/rules/architecture.md:12` — *"Folder (Owned by Project — max 2 levels deep)"* — **worse than user-facing: a canonical rule file agents are instructed to load, which will actively re-introduce the cap**
- `docs/product-vision.md:67`, `docs/phase-6.2.md:155`, `.claude/skills/api-contract-design/SKILL.md:46`

`PRODUCT.md` and `README.md` do not even agree with each other on what the removed cap was. This is `CLAUDE.md` Rule 11's named case — *"correcting a doc if the change falsifies something it currently claims."*

---

## 6. What's Working

1. **The folder list API is genuinely well-designed.** `FolderService::list()` is a single flat query; the tree is assembled entirely client-side. No N+1, no per-level fetch, no recursive query. Unlimited nesting was made possible *without* adding a query per level on the read path — the correct call. (C)
2. **Cycle prevention is real and server-enforced**, verified live with `422` and two distinct, human-readable messages for self-parent vs. descendant-parent. The client mirrors it and — with a well-reasoned comment at `FolderRow.tsx:111-113` — deliberately keeps the droppable *enabled* so a blocked target renders red rather than looking like "no target found." Server truth, client feedback, no client-only enforcement. **This is how the rest of the product should handle destructive constraints.** (A, C)
3. **The delete dialog names what it will destroy, not just how much.** `formatDescendantNames` lists up to 5 descendants then "and N more" — verified rendering all 7 live. Most tools show a bare count. (A, C)
4. **4-tier test coverage is fully met** across all five folder actions (26 tests passing), including role-based 404s applied correctly per the hide-existence pattern, plus a specific test for the cascade-deletes-folders-preserves-endpoints semantics. (C)
5. **The prior audit's most serious finding is properly fixed *with a regression test* whose name states the invariant.** The `firedAtEpochMs` anchor is correct and commented with its own rationale. This is not a codebase that files findings and ignores them — which is exactly why the two places new code re-introduced retired patterns are worth naming rather than shrugging at. (A, C)
6. **The `focus-within` sweep reached zero** — 11/11 sites, plus the one button that correctly needed `focus-visible` instead. The only sweep in this repo's history that actually completed. (B, C)
7. **`prefers-reduced-motion` was implemented with judgment, not reflex** — scoped to dialog transforms, deliberately preserving opacity/color feedback, with the reasoning committed as a comment. (C)
8. **The detector is clean and provably live.** Zero findings across 13 directories, proven not to be a no-op by a control probe. Typecheck clean under `npx tsc -b --force`; all 90 folder-related frontend tests pass. (B, C)
9. **The contract strip and the pre-flight block remain the product's best seconds.** Nothing in this pass diminishes them. (A)

---

## 7. Persona Red Flags

**Alex (Impatient Power User)**
- Cannot reorder sibling folders at all; his reorder attempt silently restructures the tree instead — verified twice.
- Returning a folder to the project root by drag requires hitting a **4 px** strip (`RootDropZone`, `FolderTreePanel.tsx:38-47`, measured `{h: 4}`).
- "Copy as cURL" hands his teammate a broken command unless he happens to have pressed Send first (F-B4).
- A session override he sets to debug a race will **block** the Workflow that needs it (F-V1).
- Carried from 08-13 and still open: the `muted-foreground/N` opacity ladder, unpaired `-400` shades.

**Sam (Accessibility-Dependent)**
- **Cannot move a folder into another folder by any means** — three independent blocks, and the app announces "press the space bar" for a sensor it never registered.
- 34 of 79 focusables (**43%**) fall below the 24×24 WCAG 2.2 floor; six measure **11 × 11**, one of those with **no accessible name at all**.
- An unlimited hierarchy is announced as a flat list of identical buttons — no `aria-expanded`, no `aria-level`, no tree semantics.
- 35 of 40 tab stops have **no app-defined focus style**, falling back to the browser default — a consistency gap, reported as such, not as a contrast failure.
- Every text field in the product renders its placeholder at **2.58:1**.
- **Credit where due:** Shift+F10 opens the folder context menu with all four items, and `FolderRow.tsx:217`'s drag handle correctly resolves the 08-13 invisible-on-focus P1 (measured `opacity: 0` at rest, `1` on focus).

**QA Engineer (`PRODUCT.md` persona 4)**
- **A `matches schema` assertion reports green against a root array, an empty body, or an HTML 500 page** (F-O1). This is the persona's primary tool reporting success on evidence it never examined.
- Editing a suite to rename a step silently corrupts her string assertions into numbers (F-O2).
- A folder delete now cascades to unlimited depth with a confirmation that counts sub-folders but never counts the **endpoints** it re-homes to root — including endpoints held six levels down, flattened by the `nullOnDelete` FK.
- Deep-import is her likeliest entry path and lands directly in the truncation zone; the preview's entire disclosure of that is one **10 px** sentence.
- Carried from 08-13: `detectSerializedExecution` needs ≥5 settled threads while the seeded demo suite runs 3 — she gets silently-serialized results with no warning on the demo most likely to be shown first.

---

## 8. Patterns & Systemic Issues

1. **The consolidation was started and stopped, four times.** `authInjector.ts` was extracted "so scenario step dispatch can reuse it instead of reimplementing it" — and the single-request path was never migrated. `headerDedupe.ts` covers three of four builders. `folderTree.ts` was created as the shared tree module and absorbed two of four helpers. `useGoverningEnvironment` was applied to two of seven sites. **Every one of these is a correct abstraction that was built and then not finished**, and each unfinished half is now a divergence.
2. **Fixes are validated against the wrong background, repeatedly.** The 08-13 report identified this for `bg-X/10` tints. The remediation fixed those two sites — then validated the `-600 → -700` sweep against **white**, and the same failure class reappeared on the opaque sidebar token (POST 3.91:1). Every color fix in this repo so far has been measured against an assumed ground rather than the composited one.
3. **Sweeps stop at the named files.** `-400`: the named file was fixed, 26 unnamed siblings were not. `ring-ring/50`: the two named primitives were fixed, two other sites were not — and one *new* file re-introduced it. The pattern is "fix the file cited in the finding" rather than "grep the pattern to zero," which is why every re-audit finds the same class again.
4. **Accessibility is built for the mouse path and then labelled.** Folders shipped genuinely thoughtful a11y *artifacts* — human-readable drag announcements, a `describeDragItem` resolver, `aria-label`s on folder handles, a "Move to…" alternative — and **none of them work**, because the one line that makes them reachable was never added and the picker's options were never made focusable. The intent is real; the keyboard path was never executed. This is precisely what `docs/phase-6.2.md`'s **V-4** (keyboard-only completion, still `[ ]`) exists to catch, and it has now gone unverified through three audit cycles.
5. **The UI is a second, divergent implementation of the wire.** The chip says resolved while dispatch sends the literal token (F-V2). The Base URL chip omits a tier dispatch uses (F-B3). The Headers tab previews an `api_key` header that is never sent (F-A2) and hides an `inherit` header that is (F-A7). "Copy as cURL" emits a request Send would not (F-B4). In a product whose thesis is *"prove it, don't trust it,"* the display layer is repeatedly a *different* answer from the transport layer, and it is always the more optimistic one.
6. **Trust guardrails name the problem and stop.** Unchanged from 08-13, and now with new instances: the pre-flight banner, the path-param error, and the blocked-drop warning are all precisely worded and all one click short of being actionable.
7. **Docs sync is partial by module.** `docs/handbook/` was updated correctly and thoroughly; `README.md`, `PRODUCT.md`, and `docs/rules/architecture.md` were not, and now carry mutually contradictory false claims — one of them in a file agents load as a constraint.

---

## 9. Questions to Consider

1. **If the same request can be built four different ways, which one is the product?** Send, Workflow run, dry run, and Copy-as-cURL disagree on auth precedence, Content-Type precedence, the variable scope chain, and de-duplication. Is `buildExecutionRequest()` a refactor, or is it the actual product boundary that was never drawn?
2. **The tree is the most-scanned surface in the product and the one surface with zero contract signal.** If `PRODUCT.md` Principle 5 says the contract is never a navigation away, why can't a collapsed folder show "11 endpoints · 3 drifted"? What is a contract-first workspace's folder row *supposed* to look like, if not a file explorer's?
3. **Removing the depth cap removed a constraint that was silently paying for six affordances.** Which of those was the cap actually load-bearing for — and should it come back as a *soft* cap (a warning past depth 4) rather than nothing at all?
4. **A `matches schema` assertion is green on an HTML 500 page.** In a product whose positioning is "proven, not trusted," what is the cheapest self-checking property that would make an assertion refuse to report success on evidence it never examined?
5. **`baseUrl` has four owners and the UI names one of them, incorrectly.** Is Base URL a project field that variables can fill, or a variable that a project field defaults? Both are defensible; shipping both is what produces the inert `base_url` key.
6. **dnd-kit tells every screen-reader user "press the space bar" and the app registers no `KeyboardSensor`.** How many other library defaults is this product announcing on behalf of behavior it never implemented?
7. **The Move picker builds a full ancestry breadcrumb ("Auth / OAuth / Providers / Google") — exactly what the tree needs and doesn't have.** Why does the *modal* know where a folder lives and the *tree* doesn't?
8. **Every mutation in the Folders feature is fire-and-forget** — no toast, no undo, no confirmation for moves. For a product whose thesis is "prove it," is optimistic silence the right default for structural change?
9. **`docs/rules/architecture.md` still specifies the cap the code removed, and agents are instructed to load it.** If the handbook is where truth lives now, what is that file for — and what stops the next implementation from re-introducing the constraint it still declares?

---

## 10. Quick Wins — safe to ship before tomorrow's demo

Each is well under an hour, low blast radius, and independently verifiable. Ordered by demo impact.

| # | Fix | Where | Why it matters tomorrow | Effort |
|---|---|---|---|---|
| **1** | **Rename the 10 `base_url` env keys to `baseUrl`; change both demo projects' `base_url` from `https://localhost:8010` to `http://`** | live DB (data only, no code) | **F-B5.** Today, switching environments during the demo appears to do nothing, and every request against TaskFlow / E-Commerce fails the TLS handshake. This is the single highest-risk item on the list and it is a data edit. | ~10 min |
| **2** | **Delete the four audit-scratch projects** from the demo account | live DB | The demo account owns 7 projects and **4 are scratch** (`Audit Live Test`, `Lane A Depth Probe`, `LaneB Header Wire Probe`, `Detector Evidence Scratch`). First thing on screen. | ~5 min |
| **3** | **Stop `EndpointFormModal` from owning `auth_config`** — omit it from the payload, or merge instead of replace | `EndpointFormModal.tsx:172-181` | **F-A1, the only P0 in the concept lane.** Today, right-clicking an endpoint → Edit → Save silently deletes its Bearer token while the UI keeps claiming it's configured. One-line payload change. | ~15 min |
| **4** | **Guard `assertNoCycle`'s walk** with a visited-set or iteration cap | `FolderService.php:90-98` | **P0.** One bad row wedges the whole API for every user — verified 12.19 s cross-request blast radius. The transaction/lock half can wait; the guard cannot. | ~15 min |
| **5** | **Add `sessionOverrides` to the Workflow runner and the Base URL chip scope lists** | `useRunScenarioSuite.ts:311` + `:147`, `WorkspacePage.tsx:277` | **F-V1, F-B3.** Two lines, two files. Removes a "Run is blocked on a variable that's visibly green" moment — a bad thing to hit live. | ~10 min |
| **6** | **Register `KeyboardSensor`** in `useSensors` | `FolderTreePanel.tsx:123-125` | **P0 for Sam.** One line, and it activates the drag announcements the feature already wrote. Doesn't fix the picker, but stops the product announcing a mechanism it lacks. | ~10 min |
| **7** | **`aria-expanded={isExpanded}` on the folder row; `aria-label` on the endpoint drag handle; `title={folder.name}` on the folder label** | `FolderRow.tsx:208-213`, `:233`; `EndpointRow.tsx:72-79` | Three attributes. Closes the worst of the tree-semantics P1, 17 anonymous tab stops, and the depth-6 truncation recovery. | ~10 min |
| **8** | **Fix the six stale doc lines** | `PRODUCT.md:39`, `README.md:275` (cap **and** the false reordering claim), `docs/rules/architecture.md:12`, `docs/product-vision.md:67`, `docs/phase-6.2.md:155`, `.claude/skills/api-contract-design/SKILL.md:46` | `CLAUDE.md` Rule 11. `docs/rules/architecture.md` is the urgent one — agents load it as a constraint and it will re-introduce the cap. | ~15 min |
| **9** | **Drop the two remaining `ring-ring/50`** to full-opacity `ring-ring` | `FolderTreePicker.tsx:128`, `VariableInput.tsx:285` | 1.94:1 → 4.58:1, measured. Two characters each. The URL input is the most-focused control in the product. | ~5 min |
| **10** | **Return a `not_an_object` violation instead of `[]`** for non-object bodies | `driftValidator.ts:47-49` | **F-O1.** If any demo step asserts `matches schema` against a list endpoint, it currently reports **green without looking**. Slightly riskier than the others (touches assertion truthfulness) — take it only if you have time to re-run the suite. | ~30 min |

**Total for items 1–9: roughly 1.5 hours, none of them structural.**

---

## 11. Backlog — everything else, ready to talk through

### Structural (the highest-leverage work, post-demo)

| Item | Closes | Note |
|---|---|---|
| **Extract `buildExecutionRequest()`** — one pure function shared by all four request builders | **F-A4, F-A8, F-B4, F-H1, F-H2, F-H4** | The single highest-value refactor in this report. Six findings, one function, and it structurally prevents a fifth builder. |
| Route every header write through a case-normalizing setter in `headerDedupe.ts` | F-H1, F-H2 | Prerequisite for the above; closes the auth↔project-default axis dedupe never covered. |
| Pick one owner for **"active environment"** (server `is_active` vs. localStorage) | F-V4 | Cheapest coherent option: seed from `is_active` on project load when localStorage is empty, and make `TopBar` call the same mutation the other two call. |
| Pick one owner for **endpoint headers** — persist them, or make the ephemerality visible | F-H3 | A nullable `headers` json column mirrors the already-shipped `query_params` exactly. If out of phase scope, an "unsaved, this session only" badge is the honest minimum. |
| Unify **path params** — auto-normalize `{token}` → `{{token}}` on save/import, or gate Send the way Run is gated | F-P1 | Either choice makes the already-shipped message reachable on both dispatch branches. |
| Wrap `FolderService::update` in a transaction with `lockForUpdate()` | Folders P0 (second half) | The cycle *guard* is the quick win; the *race* that creates cycles is this. |

### Auth model gaps

- Query-param API keys and custom auth schemes (`Token`, `ApiKey`) — additive `in` and `scheme` discriminators (**F-A3**)
- API Key "Key Variable" interpolation vs. its own autocomplete (**F-A2**)
- Align the Login Token Automation default (`access_token`) with the bearer fallback (`token`) and the importer (**F-A5**)
- Login request: apply project default headers; support non-JSON bodies and header/`Set-Cookie` token sources (**F-A6**)
- Render the resolved `inherit` auth header in the Headers tab (**F-A7**)
- Carry `parsed.authType`/`authConfig` through `handleApplyCurl` (**F-A9**)
- Redact credentials before persisting to shared request history (**F-A10**)

### Base URL & variables

- Import: stop creating both a `base_url` field and a `baseUrl` variable (**F-B1**)
- Extend `BaseUrlSource` to name the winning scope; fix the CTA's target tab (**F-B2**)
- Pass `tab.projectId` into `useAllVariableSuggestions` so chips and dispatch agree (**F-V2**)
- Route the five remaining sites through `useGoverningEnvironment` (**F-V3**)
- `resolveJsonPath`: return `null` for non-primitive leaves instead of `"[object Object]"` (**F-V5**)

### Assertion & import truthfulness

- Root-array / non-JSON schema validation (**F-O1**) · quote strings in `expectedValueToText` (**F-O2**) · parse collection- and folder-level Postman auth and map item headers, or warn (**F-O3**) · widen Workflow step body beyond a flat object (**F-O4**)

### Folders

- Drop-position bands so a drag can reorder *and* re-parent, with distinct indicators (P1)
- `FolderTreePicker` → real listbox with roving focus, mirroring `EndpointPicker` (P0 second half)
- Server-side depth ceiling + indentation cap + row `min-w` (P1)
- Full tree semantics: `role="tree"`/`treeitem"`/`group`, `aria-level` (P1)
- Toast + Undo on every folder mutation; preserve expansion state across a move (P1)
- Consolidate the three cycle/descendant implementations into `folderTree.ts` (P2)
- Memoize the tree (`Map<parentId, Folder[]>`, `React.memo`, hoist `useFolderList`) (P2)
- Empty-folder empty state; endpoint count in the delete dialog; unify the two `order` schemes; 24 px hit areas (P2/P3)

### Color & a11y (carried, with new residue)

- Re-measure the semantic palette against **every** surface token it renders on — `sidebar`, `accent`, `card`, `muted`, `popover` — not just `background` (**the new P1**)
- Finish the bare `-400` sweep to zero: 26 occurrences / 11 files, incl. a `role="alert"` at 2.81:1
- Retire the `muted-foreground/{30,50,60}` ladder — 23 occurrences, all failing both themes, including every input placeholder
- `ROLE_COLORS` light half (`-500` → `-700`), `DriftReport.tsx:16-18`, `ResponseViewer.tsx:191`, the P0-5 banner at 3.87:1
- Collapse the four diverged `TYPE_COLORS` copies into one
- 34 of 79 focusables under 24×24; 35 of 40 tab stops with no app-defined focus style
- `undersized-ui-text` ×15 from the live overlay, including 9 px origin tags

### Docs

- The six stale files (quick win #8), plus a note that `docs/handbook/` is now the authoritative source for folder behaviour

---

## 12. Cleanup created by this audit

Three scratch projects were created by the audit lanes and **have not been deleted** — they belong to the demo account and will be visible in the sidebar tomorrow:

- `Lane A Depth Probe` (`01m08gag3nyvtgwf59v4hykcms`) — an 8-level folder chain
- `Detector Evidence Scratch`
- `LaneB Header Wire Probe` — *(Lane B reported deleting this; it still resolves in the project list, so verify before assuming)*

Plus `Audit Live Test`, left over from the 2026-08-11 audit.

Lane B's live server (`:8400`) was started and stopped; no repo files were modified by any lane. No fixes had been applied *at the time of writing* — see §0 for what has landed since.
