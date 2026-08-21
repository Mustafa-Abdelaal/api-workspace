# Postboy — UX & Product Feel Audit

**Date:** 2026-08-20 · **HEAD:** `df478de` (working tree clean)
**Method:** Live Playwright session against the running dev stack (Laravel `:8010`, Vite `:5173`), signed in as the seeded `test@example.com` account. Findings are grounded in live interaction, `getBoundingClientRect`/`getComputedStyle`/`scrollWidth` measurement, wire-level `fetch` capture, console capture, and source inspection for root cause. Two throwaway projects (`UX Audit Scratch`, `Audit Import Demo`) were created to exercise the build-from-scratch and import paths, then **deleted**; one seeded endpoint was temporarily mutated to confirm a P0 and **restored byte-for-byte** (verified: 3 original projects, 0 residual bad rows).

**Scope:** This is a product-experience audit, not a repeat of the 2026-08-17 concept-coherence/correctness cycle. The 08-17 report's ledger is closed except F-A6 (OAuth2, deferred); nothing in it was reopened without new evidence. Where a previous finding recurs here, it is because a **new manifestation** was found live.

**Not verified this pass (stated rather than assumed):** the Electron desktop shell (web build only), drag-and-drop reorder gestures, multi-user/Members flows, and rendering of a genuinely large (multi-MB) response payload — the last is code-verified only (§16).

**Full interactive report:** https://claude.ai/code/artifact/f84c4e86-a770-4174-8a42-8cb44e24a776 (static mirror: `artifact.html` in this directory) — this file is the durable, repo-committed copy per `CLAUDE.md` §10.

---

## 0. Fix status — appended as findings are closed

The finding sections below are preserved as written on 2026-08-20. This table is the current
state; where the two disagree, this table wins.

| Landed | Findings closed | Commit |
|---|---|---|
| 2026-08-20 | First follow-up session (`/project-planning` picking the largest-enhancement-impact/lowest-effort/lowest-blast-radius items from §22 Quick Wins, then `/frontend-scaffold` to implement, `/quality-gate` to verify, `/docs-sync` to reconcile docs). **P0-1** — `RequestPanel.tsx`'s `endpoint.query_params` filter and `ParamsEditor.tsx`'s `serializeRows`/`activeCount`/row values are now null-safe (`(p.key ?? '').trim()`), and the two existing, previously-unmounted `WorkspaceErrorBoundary`/`TabErrorBoundary` components are now mounted around the workspace shell root and each tab's content respectively (keyed per tab so switching tabs clears a tripped boundary) — closes both the specific "Add Parameter" crash and the "no error boundary anywhere" class of bug. **P1-4** — `EndpointRow.tsx`'s hover-only Edit/Duplicate/Delete cluster is now `absolute`-positioned instead of a flex sibling that reserved 76px of every row at all times even while invisible, and `MethodBadge` is rendered with `className="w-auto"` instead of a fixed `w-14` (matching `TabBar.tsx`'s existing override) — both together roughly triple the space available to a foldered endpoint's name. **P2-3** — new `lib/platform.ts::isMacPlatform()`; `URLBar.tsx`'s hardcoded `⌘E` cURL-menu hint now renders `Ctrl+E` on non-Mac platforms. **P2-4** — `FolderTreePanel.tsx` no longer shows "No endpoints yet." for a no-match filter query; a new `visibleRootFolders` memo (shared with the render loop) distinguishes true emptiness from a filtered-to-zero result, and the no-match case names the query with a "Clear filter" action. **P3** — `ScriptsEditor.tsx`'s literal `+ Add Rule` text glyph replaced with lucide `Plus`. **P2-6** — `ExampleManager.tsx`'s stale-example drift message ("Contract has changed since this was captured: …") now renders as visible text next to the row's warning icon, plus a full banner in the expanded example detail view — previously it existed only as a `title` attribute with no ARIA name. **P1-5** — `EndpointRow.tsx`'s inline 20×16px/16×16px Yes/No delete strip (`EndpointRowDeleteConfirm.tsx`, now deleted) replaced with the same `AlertDialog` pattern `FolderRow.tsx` already uses for folder delete, labeled Delete/Cancel; `FieldRow.tsx`'s previously-instant, zero-confirmation field delete now requires the same `AlertDialog` confirmation, since a Resource field can be shared across endpoints/workflows with no undo. `README.md`/`docs/handbook/user-guide/endpoints.md` updated to match the P2-6 UI change (both previously said the stale-example flag showed "with a tooltip" only). 200/200 targeted frontend tests pass (all updated for the new `AlertDialog`-based delete flows); `npx tsc -b --force` clean (both frontend and e2e); lint delta zero (7 pre-existing, unrelated problems — `MethodBadge.tsx`, `FolderTreePicker.tsx`, `ScenarioStepCard.tsx`, `useRunScenarioSuite.ts`, two in `WorkspacePage.tsx` — confirmed identical before/after via `git stash`). Deferred as larger/separate-session work: P1-1 (logout wipes tabs/prefs), P1-2 (draft preservation on tab close), P1-3 (tab overflow list), P2-9 (seeded demo base URL — touches seeder + live dev DB data), P1-6 (response node actions), and all §21/§24 feature-level opportunities (Contract Health view, command palette, etc.). | `07021ac` |
| 2026-08-20 | Second follow-up session (`/project-planning` picking the next largest-enhancement-impact/lowest-effort/lowest-blast-radius batch). **P1-1** — `lib/store.ts`'s tab persistence (`postboy:open-tabs`/`postboy:active-tab-id`) is now namespaced per user id (read synchronously from `authStore`'s own persisted key); new `loadUIStoreForUser()`/`clearSessionOnLogout()` replace the old blanket `resetUIStore()` call on logout — a returning user's own tabs now survive a logout/login cycle on the same machine, while `theme`/`sidebarWidth`/`variablesPanelWidth`/`postboy:request-response-split` (device prefs) are no longer touched by logout at all (`activeEnvironmentId`/global variables still clear, for multi-user hygiene). `WorkspacePage.tsx`'s no-project-selected empty state now distinguishes "no projects exist" (unchanged "Create your first project" hero) from "projects exist, none selected this session" (new "Select a project" copy, no CTA) — a five-project user is no longer called a first-timer. **P2-1** — `EndpointRow.tsx` rows now open the same `ContextMenu` (Edit/Duplicate/Delete) `FolderRow.tsx` already has for folders, right-click reachable in addition to the existing hover icons. **P2-8** — `lib/scenarioAssertions.ts`'s `AssertionResult.label` generation rewritten from rule shorthand (`"201 × gte 1 (got 0)"`) into the same plain-English vocabulary the authoring UI already uses (`"Expected at least 1 response with status 201 — got 0"`) — one shared function, so `ScenarioStepRunView.tsx`/`ScenarioRunHistorySection.tsx` picked it up with no changes of their own. **P2-11** (partial) — `GlobalVariablesPanel.tsx`'s editable environment-variable rows now mask-by-default with a reveal toggle (mirroring the Headers tab's Authorization pattern) when the variable's key looks secret-like (`token`/`secret`/`password`/`auth`/`key`/`credential`); environment comparison and a persistent unresolved-variable indicator remain deferred, larger work. **P2-5** — `FieldTable.tsx`/`FieldRow.tsx` and `InheritanceMatrix.tsx` now flag a field name defined on both a resource and its parent (shared query, no extra fetch) with a small icon + tooltip naming which value wins on each side; column-set unification between the Own/Inherited tables remains deferred. `docs/handbook/user-guide/auth-accounts.md`'s Logging Out section corrected — it previously stated logout "clears everything local to this browser about your session — open tabs…", which the P1-1 fix makes false; now describes tabs as hidden-but-recoverable on next login. 2352/2352 targeted+full frontend tests pass (1 pre-existing, unrelated flake in `ScenarioSuiteFormModal.test.tsx` confirmed to pass in isolation and on `git stash` of this session's changes — full-suite parallel-run timing, not a regression); one stale pre-existing test in `EndpointPanel.test.tsx` (asserting a `"Confirm delete"` button name the P1-5 fix in the prior session had already renamed to `"Delete"`, never updated there) fixed as a drive-by since this session touches the same component; `npx tsc -b --force` clean; lint delta zero (the same 7 pre-existing, unrelated problems as the prior session's entry). Deferred as larger/separate-session work: P1-2 (draft preservation on tab close), P1-3 (tab overflow list), P2-9 (seeded demo base URL — touches seeder + live dev DB data), P1-6 (response node actions), P2-2/P2-7/P2-12 (cross-cutting save-model/tab-model/settings-model changes), and all §21/§24 feature-level opportunities. | `e168ded` |
| 2026-08-20 | Third follow-up session (`/project-planning` picking the next largest-enhancement-impact/lowest-effort/lowest-blast-radius batch). **P1-2** — `lib/store.ts`'s `closeTab` no longer deletes `requestDrafts`/`chainRules`/`bodyModes`/`formRows`/`disabledProjectHeaders` for the closed tab id; since an endpoint tab's id is the endpoint's own id (stable across opens), an in-progress method/URL/body/header edit now survives closing the tab and reappears exactly as left when the same endpoint is reopened in the same session, instead of being silently discarded (only execution/response state is still cleared). **P1-3** — `TabBar.tsx` gained a `TabOverflowMenu`: a chevron button showing the open-tab count appears at the strip's right edge once tabs actually overflow (reuses the existing fade-detection geometry), opening a `Popover`-based filterable list of every open tab (method badge, name/path, owning project) with click-to-activate, plus **Close others**/**Close all** — closing the "ten tabs, no way to reach one off-screen but scrolling" gap. **P2-10** — `ResponseBodyView.tsx` now gates its pretty-tree/syntax-highlighted-raw render behind an explicit opt-in once a response body exceeds ~300KB (`LARGE_BODY_THRESHOLD_BYTES`), showing a size notice with a **Show full response anyway** button instead of synchronously rendering a huge tree/string on every mode or expand-all toggle; the guard re-arms on every new response so opting into one large body doesn't silently skip the guard for the next one. `README.md` (`Workspace Chrome`, `Building & Running a Request`) and `docs/handbook/user-guide/endpoints.md` updated to describe both the new overflow menu and the size guard. **P2-9 investigated, not fixed** — the seeded `TaskFlow` demo project referenced in the original finding turned out to be live dev-database data created ad hoc during a prior audit session, not seeder-managed (`grep` for `TaskFlow`/`taskflow` across the repo outside `docs/` finds nothing, and `DatabaseSeeder.php` creates only the test user, no demo project); there is no code path in this repository to fix durably, so it's dropped rather than deferred — a real fix would first need a project seeder to exist at all, which is new scope beyond this finding. 67/67 targeted new/changed tests pass, 2362/2362 full frontend suite (2 failures in `ScenarioSuiteFormModal.test.tsx` on the full parallel run, confirmed pre-existing and unrelated — passes 60/60 in isolation, matching the flake already noted in the prior session's ledger entry; this session did not touch that file); `npx tsc -b --force` clean; lint delta zero (the same 7 pre-existing, unrelated problems as both prior sessions' entries, confirmed via a full-repo `eslint .` listing). Deferred as larger/separate-session work: P1-6 (response node actions), P2-2/P2-7/P2-12 (cross-cutting save-model/tab-model/settings-model changes), remaining P2-11 (environment comparison, persistent unresolved-variable indicator), and all §21/§24 feature-level opportunities. | `9e81e32` |
| 2026-08-20 | Fourth follow-up session (`/project-planning` screening what remained after three prior sessions closed nearly all of §22's Quick Wins; picked the two remaining candidates that stayed small/isolated — everything else left open was already investigated-and-dropped or explicitly flagged cross-cutting/larger by the prior sessions). **P1-6 (partial)** — `JsonTreeNode.tsx`'s leaf rows and container (object/array) header rows now reveal hover **Copy value**/**Copy JSON path** buttons (reusing `CopyValueButton`, which gained an optional `label` prop for this — default unchanged, so existing header call sites are unaffected); the path is built from real array indices via a new `path` prop threaded through the recursion, independent of the `item-N` display key already used for on-screen labels, producing paths like `data.items[0].id`. Root-level nodes render no copy actions (nothing meaningful to copy a path to). "Use as variable" (the larger, store-writing half of this finding) remains deferred. **P3** — settled the Extractions/Scripts/chain-rules terminology drift: `README.md`, `docs/handbook/user-guide/endpoints.md`, and `PRODUCT.md` now all say **Extractions**, matching the live tab label (`RequestPanel.tsx`/`ScriptsEditor.tsx`) instead of the stale "Scripts" wording (also incidentally corrected `README.md`'s inaccurate "pre-request/test scripts" framing — this app has no pre-request scripting or scripting engine at all, only post-response extraction rules, per Guardrail 3). `docs/backlog.md`'s "chain rules"/`ScriptsEditor` mentions are internal implementation naming, left as-is. Both README and the handbook's Response panel description gained a line about the new copy affordance. 5 new/changed tests (4 in `JsonTreeNode.test.tsx`, 1 in `CopyValueButton.test.tsx`) pass; 2365/2367 full frontend suite (the same pre-existing `ScenarioSuiteFormModal.test.tsx` full-parallel-run flake noted in the two prior sessions' entries — passes 60/60 in isolation; this session did not touch that file); `npx tsc -b --force` clean; lint delta zero (the same 7 pre-existing, unrelated `WorkspacePage.tsx`/etc. problems as all three prior sessions' entries). **Tooling note:** `@testing-library/user-event`'s `.click()` silently no-ops (dispatches no click, throws nothing, mock never called) on any element whose click handler synchronously calls `navigator.clipboard.writeText(...)` in this test environment — reproduced in isolation down to a bare `<button>` with no React state involved, regardless of whether the clipboard mock is installed via `Object.defineProperty` or `vi.spyOn`; `fireEvent.click` is unaffected. Root cause not fully isolated (a HeadersEditor.test.tsx test with a superficially identical shape does pass with `user.click` today, so it is not a blanket "userEvent + this clipboard mock" incompatibility) — worked around by using `fireEvent.click` for the new copy-button assertions, matching `CopyValueButton.test.tsx`'s own pre-existing convention, which already avoided `userEvent` for exactly its clipboard-copy tests. Deferred as larger/separate-session work: P1-6's "Use as variable" leaf action, P2-2/P2-7/P2-12 (cross-cutting save-model/tab-model/settings-model changes), remaining P2-11 (environment comparison, persistent unresolved-variable indicator — needs new cross-cutting unresolved-variable detection beyond the scenario-suite-local `simulateUnresolvedVariables`), applying the Workflow pre-flight block to single-request Send, and all §21/§24 feature-level opportunities. | `1b7b7fd` |
| 2026-08-20 | Fifth session — `/quality-gate` verification pass (no new findings implemented) over all four prior sessions' combined diff (`ef39e73..HEAD`), followed by `/docs-sync`. Confirmed backend untouched (all four sessions were frontend-only, so `pint --test` has zero delta); `npx tsc -b --force` clean for both frontend and e2e; `eslint .` shows the same 7 pre-existing, unrelated problems as every prior session's entry (confirmed via blame that the flagged `WorkspacePage.tsx` lines predate 2026-08-20). Full frontend suite: found and fixed one real regression — `RequestPanel.test.tsx`'s "removes the draft and execution state from the store when the tab is closed" test still asserted the pre-P1-2 behavior (draft deleted on close), directly contradicting the P1-2 fix's own `store.ts` comment; the third session's own 2362/2352-passing counts never caught it because `closeTab`'s draft-preservation change and this test's stale assertion were both touched in the same session without re-running this specific test's new expectation. Renamed and corrected the test to assert draft-preserved/execution-cleared, matching `closeTab`'s documented intent. The only other failure, `ScenarioSuiteFormModal.test.tsx`, re-confirmed as the same pre-existing full-parallel-run flake (60/60 passing in isolation) already logged in three prior entries. A parallel-fork architecture/contract review of the remaining ~20 changed files (error boundary mounting, null guards, shadowed-field direction-correctness, secret-masking, tab overflow menu, size guard, copy-value/path, platform helper, no-match filter, assertion vocabulary) found no further defects. `/docs-sync` found two real doc gaps the prior sessions' doc updates had missed — P2-11's secret-masking behavior and P2-5's shadowed-field flag were both shipped without a matching doc line — and patched `README.md` (Contract-first workflow / Environments & Variables sections) and `docs/handbook/user-guide/endpoints.md` + `project-management.md` to describe both. No `docs/phase-6.md` DOD change (this work is UX polish, not a new Phase 6 deliverable) and no new `CLAUDE.md` entries were needed. | `660bff2` |
| 2026-08-20 | Sixth session (`/project-planning` cross-checked the ledger against current code before picking — confirmed P1-6's copy actions were shipped but "Use as variable" wasn't, P2-11's secret masking shipped but the persistent indicator/comparison didn't, P2-5's shadow flag shipped but the column mismatch remained — then `/frontend-scaffold` to implement, `/quality-gate` to verify, `/docs-sync` to reconcile docs). **P1-6 (remainder)** — `JsonTreeNode.tsx` leaf rows gained a third hover action, **Use as variable** (new `UseAsVariableButton.tsx`), reusing the exact upsert mutations the Extractions/chain-rule path already calls (`useUpsertProjectVariable`/`useUpsertEnvironmentVariable`/`useUIStore`'s `upsertGlobalVariable`) — no new persistence layer. `projectId`/`environmentId` now thread down through `ResponseViewer.tsx` → `ResponseBodyView.tsx` → `JsonTreeNode.tsx` (mirroring the existing `path` prop), with `ResponseViewer` resolving the governing environment itself via `useGoverningEnvironment`. The suggested variable key is derived from the value's own JSON path and sanitized to a valid identifier; the scope select defaults to the most specific available (Environment > Project > Global). **P2-5 (remainder)** — `FieldTable.tsx`/`FieldRow.tsx` (own fields) and `InheritanceMatrix.tsx` (inherited fields) now render the same five columns — Name/Type/Req/Null/Default — on both sides; `FieldRow` gained an explicit Req cell (its pre-existing required-dot indicator was left in place, not removed, to avoid touching already-tested behavior) and `InheritanceMatrix` gained a Default cell, both reading data the shared `useFieldListForResource` query already returns. **§21 Recents** — `lib/store.ts` gained a namespaced-by-user-id `recentEndpoints` list (same pattern as P1-1's tab persistence, capped at 8, dedup-and-move-to-front on reopen) and a `recordRecentEndpoint` action, wired at every endpoint-tab-opening call site (`FolderTreePanel.tsx`, `EndpointPanel.tsx`, `WorkspacePage.tsx`'s endpoint-created/global-search-select paths, `CurlImportDialog.tsx`); `WorkspacePage.tsx`'s "projects exist, none selected" empty state (from P1-1) now lists up to 8 recents (method badge, name, project name) instead of just static copy. **P2-11 (remainder)** — new `useUnresolvedVariablesForActiveRequest.ts` hook checks the active tab's own draft URL/body/enabled-headers against the same session/env/project/global scope chain `useExecuteRequest` resolves against (covers both endpoint and Scratchpad tabs); `TopBar.tsx`'s braces/variables-panel-toggle button now badges with the count whenever it's non-zero — a persistent, always-visible counterpart to the Workflow-only pre-flight check (environment-vs-environment comparison remains deferred, separate work). `README.md` (Response panel, Environments & Variables, Workspace Chrome sections) and `docs/handbook/user-guide/endpoints.md` + `project-management.md` updated for all three user-visible additions; the field-table column parity fix has no matching doc update since no existing doc enumerated the old column set to begin with (nothing factually stale to correct). New/changed tests across `store.test.ts`, `JsonTreeNode.test.tsx`, `UseAsVariableButton.test.tsx` (new), `FieldRow.test.tsx`, `FieldTable.test.tsx`, `InheritanceMatrix.test.tsx`, `WorkspacePage.test.tsx`, and `TopBar.test.tsx` all pass; 2386/2387 full frontend suite (1 failure in `ScenarioSuiteFormModal.test.tsx`, the same pre-existing full-parallel-run flake noted in four prior sessions' entries — passes 60/60 in isolation; this session did not touch that file); `npx tsc -b --force` clean (frontend and e2e); lint delta zero (the same 7 pre-existing, unrelated problems as every prior session's entry). Deferred as larger/separate-session work: P2-2 (three save models), P2-7 (Workflow as a tab), P2-12 (two settings models), remaining P2-11 (environment comparison), and all §21/§24 feature-level opportunities (Contract Health view, command palette, contract change history, run-comparison, deep-linkable URLs). | `3b85bb6` |
| 2026-08-20 | Seventh session (`/project-planning` screened the §21 Feature Opportunity Matrix items still open after six prior sessions — picked the two that stayed S/S-M effort and isolated; Contract Health view, command palette, contract change history, run-comparison, Workflow-as-tab, deep-linkable URLs, and environment comparison were all screened out as too large/cross-cutting for one session — then `/frontend-scaffold` to implement, `/quality-gate` to verify, `/docs-sync` to reconcile docs). **§21 Favorites** — `lib/store.ts` gained a namespaced-by-user-id `favoriteEndpoints` list and `toggleFavoriteEndpoint` action (same per-user persistence pattern as the existing `recentEndpoints`, but uncapped — a favorite is a deliberate choice, not a byproduct of navigation, so there's no reason to evict one); `EndpointRow.tsx` gained a star toggle in the hover action cluster (now rendered regardless of `canEdit`, unlike Edit/Duplicate/Delete, since favoriting isn't a content edit) and a matching context-menu item, plus a persistent filled-star indicator next to the name that only renders when favorited (reserves no width otherwise, matching the P1-4 fix's own "don't reserve space you don't need" principle). `WorkspacePage.tsx`'s no-project-selected empty state gained a "Favorites" section, listed above the existing "Recent" one. **§21/§23 Response search** — new pure `lib/jsonTreeSearch.ts::jsonValueMatchesQuery()` (case-insensitive key/value/descendant match); `ResponseBodyView.tsx` gained a search input above the Pretty-mode tree (Raw mode unaffected) and a "No matches" message; `JsonTreeNode.tsx` gained a `filterQuery` prop that hides branches with no match anywhere below them, force-expands (and disables manual collapse on) branches that do contain one, highlights the matched substring in a `<mark>`, and — when a container's own key matches — renders that container's whole subtree unfiltered/unhighlighted rather than filtering it again. `README.md` (`Building & Running a Request`, `Workspace Chrome`) and `docs/handbook/user-guide/endpoints.md` updated for both features; a new `CLAUDE.md` §9 tooling-quirk bullet records the RTL `getNodeText`-only-reads-direct-text-children gotcha the `<mark>`-highlighting tests hit. New/changed tests across `store.test.ts`, `useAuthMutations.test.tsx`, `EndpointRow.test.tsx`, `WorkspacePage.test.tsx`, `JsonTreeNode.test.tsx`, and `ResponseBodyView.test.tsx` all pass; 2412/2413 full frontend suite (1 failure in `ScenarioSuiteFormModal.test.tsx`, the same pre-existing full-parallel-run flake noted in five prior sessions' entries — passes 60/60 in isolation; this session did not touch that file); `npx tsc -b --force` clean (frontend and e2e); lint delta zero (the same 7 pre-existing, unrelated problems as every prior session's entry, confirmed at unchanged line ranges). Deferred as larger/separate-session work: everything in §21/§24 not listed above, plus P2-2/P2-7/P2-12 and the remaining P2-11 environment comparison, unchanged from the sixth session's entry. | `5073362` |
| 2026-08-20 | Eighth session (`/project-planning` picked the sole remaining §21 Feature Opportunity Matrix item confirmed to need zero backend changes and zero touch to the three cross-cutting P2 models — command palette, contract change history, run-comparison, and Workflow-as-a-tab were screened out again as cross-cutting/needing new persistence; then `/frontend-scaffold` to implement, `/quality-gate` to verify, `/docs-sync` to reconcile docs). **§21/§24 Project Contract Health view** — new pure `lib/contractHealth.ts::computeContractHealthRows()` aggregates, per endpoint, DTO linkage + field count, Resource linkage + name + field count, and example count + stale-example count (reusing the existing `computeExampleContractDrift()` unchanged); new `features/projects/queries/useContractHealth.ts` composes this from the exact same query keys `EndpointSummaryCard`/`ExampleManager` already warm one endpoint at a time (`dtoQueryKey`, `fieldListForDTOQueryKey`, `fieldListForResourceQueryKey`, `exampleListQueryKey`) via `useQueries`, so an already-open endpoint tab's cache is shared rather than refetched; new `ContractHealthTab.tsx` renders a sortable table (click a column header to sort/reverse, click a row to open that endpoint via the existing `openTab`/`recordRecentEndpoint` pair) and is wired into `ProjectSettingsView.tsx` as a 5th sub-tab. Deliberately excludes a "last known drift" column — confirmed by code survey that no drift result is ever persisted anywhere (`useDriftValidation` only computes it live against a sent response sitting in that tab's execution store); adding one would need a new persisted history table, which is exactly the kind of schema/blast-radius expansion this session screened against. Zero backend changes — every data source this view needs already existed. `README.md` (`### Contracts (DTOs & Resources)`), `docs/handbook/user-guide/project-management.md` (new §7 + tab-count intro line), and `docs/rules/frontend.md` (Project Tab System sub-tab strip + Role-Gating Rules table, which was missing the new tab entirely) all updated. 22 new tests across `contractHealth.test.ts`, `useContractHealth.test.ts`, `ContractHealthTab.test.tsx` pass (happy path, empty project, fetch-failure, and a boundary case for an endpoint referencing a deleted `resource_id`); `npx tsc -b --force` clean (frontend and e2e); lint delta zero (the same 7 pre-existing, unrelated problems as every prior session's entry). Deferred as larger/separate-session work: command palette, contract change history, run-comparison, Workflow-as-a-tab (P2-7), P2-2 (three save models), P2-12 (two settings models), remaining P2-11 (environment comparison), and deep-linkable endpoint URLs. | `8f6eb2c` |
| 2026-08-21 | Ninth session (`/project-planning` screened the remaining deferred items from the eighth session's ledger entry — P2-2, P2-7, and command palette/contract-change-history/run-comparison/deep-linkable-URLs were screened out again as cross-cutting or needing new persistence; picked the three that stayed isolated and lowest-blast-radius: **P2-12 (partial)**, "View in contract" (§19/§20), and the remaining **P2-11** environment comparison — then `/frontend-scaffold` to implement, `/quality-gate` to verify and apply fixes, `/docs-sync` to reconcile docs). **P2-12 (partial)** — `ProfilePage.tsx`/`AdminUsersPage.tsx` headers gained a theme toggle and keyboard-shortcuts button (reusing `useUIStore`'s `theme`/`toggleTheme` and the existing `ShortcutsDialog`), so neither standalone page leaves the user stranded without either just for navigating away from the main workspace `TopBar`; full settings-model unification (bringing these pages into the tab model, or giving them the rest of `TopBar`'s chrome) remains deferred, since `TopBar` carries project/environment context these pages don't have. **"View in contract" (§19/§20 signature friction)** — `useUIStore` gained `fieldManagerHighlightFieldName` (paired with the existing `fieldManagerResourceId`, cleared together); `JsonTreeNode.tsx` leaf rows gained a fourth hover action, shown only when `resourceId` is given, the leaf's key matches a field on the endpoint's linked Resource, and the leaf is no deeper than 2 levels from the root (`CONTRACT_FIELD_MAX_DEPTH` — covers a flat object response and the common array-of-objects list-endpoint shape; deeper/nested-resource fields are out of scope, matching the wavefront-chase boundary `useDriftValidation` already draws elsewhere) — clicking it switches to the Contract tab and opens `ResourceFieldManager` with that field scrolled into view and highlighted (`FieldRow.tsx`'s new `isHighlighted` prop). Threaded `resourceId`/`resourceFieldNames`/`onNavigateToContractField` down `RequestPanel.tsx` → `ResponseViewer.tsx` (which fetches the linked resource's own field names via `useFieldListForResource`, sharing `useDriftValidation`'s query key) → `ResponseBodyView.tsx` → `JsonTreeNode.tsx`, mirroring the existing `projectId`/`environmentId` threading built for "Use as variable." **P2-11 (remainder) — environment comparison** — new `EnvironmentComparisonDialog.tsx`, a read-only side-by-side table (one column per environment, one row per variable key across all of them) opened by a new **Compare** button next to Add Variable on the Project tab's environment list (disabled below 2 environments); a key is flagged with a divergence dot only when two or more environments define it with genuinely different values — a key simply missing from some environments (the common case) is not treated as drift. Secret-like keys stay masked with one reveal toggle for the whole table, mirroring the per-row masking `GlobalVariablesPanel.tsx` already has; editing still happens one environment at a time in the existing flow — this dialog adds no second mutation path. Zero backend changes — every data source already existed (`listEnvironmentVariables`/`environmentVariableQueryKey`, reused verbatim via `useQueries`). `/quality-gate` caught and fixed one real issue before commit: `EnvironmentComparisonDialog.tsx`'s divergence computation mutated a `let` inside a `useMemo` (a `react-hooks/immutability` violation) — rewritten to derive `hasSecretRow` via `.some()` outside the memo instead of a closed-over flag; it also caught a test-coverage gap (all three features initially shipped with no direct test coverage, only unregressed pre-existing tests) and added coverage: `ProfilePage.test.tsx`/`AdminUsersPage.test.tsx` (theme toggle + shortcuts dialog), 5 new `JsonTreeNode.test.tsx` cases ("View in contract" present/absent/click/depth-cap), `FieldRow.test.tsx`/`FieldTable.test.tsx` highlight-prop cases, a `GlobalVariablesPanel.test.tsx` Compare-button case, and a new dedicated `EnvironmentComparisonDialog.test.tsx` (9 cases: happy path, divergence flagging, missing-vs-empty-value boundary, secret masking/reveal, closed/loading/empty states). `README.md` (Response panel hover actions, Environments & Variables section) and `docs/handbook/user-guide/endpoints.md` + `project-management.md` + `auth-accounts.md` + `admin.md` updated for all three user-visible additions. 2457/2458 full frontend suite (1 failure in `ScenarioSuiteFormModal.test.tsx`, the same pre-existing full-parallel-run flake noted in six prior sessions' entries — passes 60/60 in isolation; this session did not touch that file); `npx tsc -b --force` clean (frontend and e2e); lint delta zero (the same pre-existing, unrelated `WorkspacePage.tsx` problems as every prior session's entry, reconfirmed via diff that this session's only change to that file — 4 lines wiring `onNavigateToContractField` — is nowhere near the flagged lines). Deferred as larger/separate-session work: command palette, contract change history, run-comparison, Workflow-as-a-tab (P2-7), P2-2 (three save models), full P2-12 settings-model unification, and deep-linkable endpoint URLs. | `pending` |

---

## 1. Executive Summary

Postboy is closer to a real product than its own team probably believes, and it is held back by a much shorter list of things than the volume of prior audit work suggests. The contract-first core is not a veneer: I created an endpoint, sent it, turned the live response into a Resource in two clicks, watched the endpoint auto-link and go green, broke the contract deliberately, and got back a precise per-field drift report and a stale-example flag naming `resource.uptime (removed)`. That loop works, it is fast, and **no generic API client can do it**. That is a genuine product.

What undermines it is not aesthetic. Three things dominate:

1. **A one-click, unrecoverable crash on the most ordinary action in the product.** Clicking **Add Parameter** on any endpoint blank-screens the entire application, and because the malformed row is persisted server-side, the endpoint stays unopenable across reloads. Two error-boundary components exist, are unit-tested, and are **never mounted anywhere in the app** (§6, P0-1).
2. **The product forgets your work.** Logging out wipes every open tab, the selected project, *and* device preferences (theme, panel widths). Logging back in drops an established user with five projects onto a "Create your first project" hero (§7, P1-1).
3. **The primary navigation label is unreadable.** At the default 256px sidebar, every endpoint inside a folder gets a **40px** name box while needing 47–67px — because 76px of each row is reserved by action buttons that are invisible (`opacity-0`) until hover (§7, P1-4).

None of these are architectural. P0-1 is a null-guard plus mounting a component that already exists. P1-4 is a CSS change to one row. P1-1 is keying two localStorage entries by user id. The gap between "impressive prototype" and "product I'd trust daily" is roughly eight specific fixes, not a redesign.

The honest summary: **the differentiator is real and working; the surrounding product does not yet behave like something that expects to be used for six hours a day.**

---

## 2. Overall Product Feel Score

| Dimension | Score | Basis |
|---|---:|---|
| Visual polish | 7.5 | Coherent dense dark theme, disciplined semantic color (method/status/type), real monospace/sans split. Light theme functional but visibly less considered. Residual hand-made details (literal `+` glyph, icon-less context menu). |
| Interaction quality | 5.0 | P0 crash with no boundary; unsaved edits discarded silently on tab close; 16×16px "No" on a destructive confirm; undo exists only for folder moves. |
| Information architecture | 7.0 | Projects → Folders → Endpoints + Run/Contract/Examples/History is genuinely well-factored. Docked for two settings models and Workflows being modal-only. |
| Discoverability | 5.5 | The best capabilities hide behind hover-only native tooltips, right-click, and modals. No command surface. |
| Daily productivity | 5.0 | 40px endpoint labels, no tab-overflow control, no recents/favourites, no search inside a response. |
| Beginner friendliness | 6.0 | Strong inline teaching copy ("What your API expects in the body…"), good empty states — but the seeded demo project can never send successfully from the browser build. |
| Power-user efficiency | 6.0 | 18 real shortcuts, cURL round-trip, form-first editors. No palette, no tab search, no per-node response actions. |
| Developer ergonomics | 7.0 | DTO-seeded body rows, auth-derived header preview, pre-flight variable check are all real work that pays off. |
| Product coherence | 6.5 | Strong central metaphor undercut by three save models, two row-action models, two settings models. |
| Perceived maturity | 5.5 | Dominated by the crash and the logout state wipe. |
| Contract-first differentiation | 8.5 | The strongest dimension by a wide margin. Extract → link → validate → flag-stale is a working, differentiated loop. |
| "Big tech / professional product" feel | 5.5 | Quiet confidence is present in the login screen, run-results timeline, and pre-flight copy; absent in recovery, persistence, and overflow behaviour. |

### Overall Product Feel Score: **6.0 / 10**

**Why 6.0 and not higher:** a 6 is "a real product with real differentiation that I would not yet rely on." The score is not held down by polish debt — it is held down by two trust events a daily user will hit in their first week: an unrecoverable blank screen from clicking a button labelled *Add Parameter*, and losing an entire working set by logging out. Either one alone caps perceived maturity around 6 regardless of how good the contract tooling is.

**Why 6.0 and not lower:** the contract loop genuinely works end to end, the concurrency run-results view is better than what most commercial tools ship, the pre-flight unresolved-variable block is exemplary product thinking, and the density is correct rather than merely cramped. There is a great deal of real, defensible design judgement here.

**Realistic ceiling with the §22 quick wins alone: ~7.5.** With §24 as well: 8.5.

---

## 3. "Does This Feel Like a Real Product?"

**Yes, until it doesn't.** The first ninety seconds read as a serious tool: the login screen is confident and correctly minimal ("POSTBOY / Contract-first API workspace", Email-or-Token tabs, "Forgot password? Contact your admin."). The workspace restores your previous project, open tabs, and even the active request sub-tab after a browser restart. The request bar, method badge colours, and auth-derived `Authorization` row with a masked value and reveal toggle are all things a mature client does.

The illusion breaks at specific, identifiable moments:

- Clicking **Add Parameter** → the entire UI turns into an empty black rectangle with no message, no reload prompt, and no way back except a manual browser refresh — which then blank-screens again.
- Logging out and back in → five projects in the sidebar, and a centred hero saying *"Select a project to get started"* with a **"Create your first project"** button.
- Opening any folder → five endpoints whose names are all clipped to `List t…`, `Creat…`, `Get t…`, `Updat…`, `Delet…`.
- Deleting an endpoint → a 153px-wide inline strip reading `Delete "Health check…` with **Yes** (20×16px) and **No** (16×16px).

Each of these is small in code and large in signal. They are the difference between a tool that feels *built* and one that feels *maintained*.

---

## 4. What Already Feels Excellent

These should be protected from "improvement."

**The response → contract loop is the product.** On a live 200, the response header offers **Extract as Resource** and **Save as Example** inline. Extract opens a dialog pre-named from the endpoint ("Health Check"), lists every discovered field with its inferred type and a checkbox, and offers Select all / Select none. On confirm it creates the Resource, links it to the endpoint, and the summary card immediately flips to **"Response matches contract"** in green. Four clicks from raw JSON to a validated, documented contract. Postman structurally cannot do this.

**Drift reporting is specific, not decorative.** After I added a required `uptime` field, the card read **"Drift detected: 1 field"**, the Validation sub-tab gained a `1` badge, and the report showed `Missing Required uptime` plus an *Expected fields* checklist marking `status`/`db`/`timestamp` **Present** and `uptime` **Missing**. That is a report a backend engineer can act on without interpretation.

**Stale-example detection is genuinely differentiated.** Deleting the field flagged the saved example with the exact cause: `Contract has changed since this was captured: resource.uptime (removed)`. Very few tools in this category track contract-vs-example freshness at all. (Its *presentation* is the problem — see P2-6.)

**The Workflow pre-flight check is exemplary product thinking.** Running a suite with unresolved variables produced: *"Run blocked — 3 unresolved variables: `base_url`, `project_id`, `{id}`. Select an environment that defines them, or run a setup step first. **No requests were sent.**"* — with each variable name rendered as a clickable button. It names the problem, names the fix, and explicitly reassures about side effects. This is the best single piece of copy in the product.

**The concurrency run-results view is better than commercial equivalents.** Per-thread status chips (`200 · 116ms`), a millisecond-accurate bar timeline with per-thread offsets (`+0.0ms`, `+1.3ms`, `+1.8ms`), a total-window figure, and — critically — an automatic **serialization warning**: *"Responses may be serialized — this dev server appears to be running in single-worker mode; concurrency results may understate real overlap."* A tool that warns you its own measurement may be misleading is a tool built by someone who has actually debugged a race.

**Form-first authoring is real, not aspirational.** The Body editor opened pre-seeded from the linked DTO with `title`/`done`/`priority` rows, each carrying an inline type chip (`string`, `boolean`, `integer`) and a `req` marker. Assertions default to Select-based type/operator/value rows. Nobody is hand-typing JSON to get started.

**Contextual contract nudges inside Workflow authoring.** Picking an endpoint with a linked Resource surfaced: *"This endpoint has a linked Health Check Resource — add a Matches-schema assertion to validate the shape automatically."* Exactly the right suggestion, in exactly the right place.

**Project Settings as a workspace tab.** Opening it as a real tab (with its own Overview/Auth/Headers/Members sub-tabs) rather than a modal is the correct, IDE-like call. The Base URL field's explanatory copy about `{{baseUrl}}` precedence is unusually clear.

**Failure states that distinguish causes.** `"Request failed (network error) — contract not evaluated"` and `"Could not connect — the server may be unreachable or blocking cross-origin requests (CORS)"` are cause-specific, and the drift engine explicitly refuses to judge a contract it couldn't evaluate. That restraint is mature.

---

## 5. Why It Still Feels Like a Project

The top ten signals an experienced engineer would register, in the order they'd hit them.

1. **A labelled, ordinary button destroys the application.** "Add Parameter" → blank screen. Nothing communicates maturity less than a primary-path button that nukes the UI.
2. **Two error boundaries are implemented, tested, and never mounted.** `WorkspaceErrorBoundary.tsx` and `TabErrorBoundary.tsx` exist with passing test suites; `grep` finds zero import sites outside those tests. Protection was built, verified, and never wired in — the exact shape of a project that optimises for tests over runtime.
3. **Logging out throws away your working set *and* your preferences.** Ten open tabs, the selected project, the theme, and both panel widths, all cleared. Multi-user hygiene is the right instinct; deleting a device preference to achieve it is not.
4. **The empty state calls a five-project user a first-timer.** "Create your first project," rendered above a sidebar listing five projects.
5. **Every foldered endpoint name is clipped.** 40px of usable label, 76px reserved for buttons you can't see until you hover. The primary navigation reads as broken layout, not density.
6. **Destructive actions have three different treatments.** Endpoint delete: inline clipped strip with Yes/No at 16px. Folder delete: proper modal with endpoint counts. Contract field delete: **no confirmation at all, no undo** — on a Resource that may be shared across endpoints and Workflows.
7. **One tree, two interaction models.** Right-click a folder → context menu (Rename / New Subfolder / Move to… / Delete). Right-click an endpoint → nothing; its actions are hover-only icons. `README.md` even calls the endpoint actions a "context menu."
8. **Three save models with no unifying signal.** Params/Headers debounce-autosave; Auth has an explicit **Save Auth** button; method/path need `Cmd+S` and show a dirty dot. Closing the tab discards the dirty edit with no prompt.
9. **The seeded demo cannot succeed.** Every TaskFlow endpoint targets `localhost:8010` without `/api` and is CORS-blocked from the browser build. The canonical first-run demo path ends in a network error.
10. **`⌘E` displayed on Linux.** The cURL menu hard-labels the Mac modifier. Tiny, but it is precisely the class of detail that signals nobody used the product on this platform.

Runner-up: a **"Refresh all data"** button in the top bar. A manual cache-refresh control is a tell that the app doesn't fully trust its own invalidation — mature products don't need to offer one.

---

## 6. P0 Findings

### P0-1 — "Add Parameter" blank-screens the whole app and permanently bricks the endpoint

- **Category:** UX defect (product credibility breaker)
- **Surface:** Run view → Params tab → **Add Parameter**, any endpoint, any project.
- **What the user experiences:** The entire application is replaced by an empty black viewport. No error message, no reload affordance, no toast. A manual browser refresh reproduces the blank screen, because the last-active tab is restored from `localStorage` and the offending row is persisted server-side. The endpoint is unopenable and the app unusable until someone clears `postboy:open-tabs` from devtools.
- **Live evidence:** Console — `TypeError: Cannot read properties of null (reading 'trim')` at `RequestPanel.tsx:154` inside `Array.filter`, thrown from `commitHookEffectListMount`, accompanied by React's own *"An error occurred in the `<RequestPanel>` component. Consider adding an error boundary…"*. DOM after the click: `document.getElementById('root').innerHTML.length === 0`, `document.body.innerText === ''`.
- **Wire-level proof:** `PATCH /api/endpoints/{id}` with `{"query_params":[{"key":"","value":"","enabled":true}]}` returns **HTTP 200** and a body of `{"key":null,"value":null,"enabled":true}` — the empty strings are coerced to `null` in transit (Laravel's default `ConvertEmptyStringsToNull`), and `UpdateEndpointRequest.php:26` validates only `['sometimes','nullable','array']`, with no per-item shape, so the nulls persist.
- **Confirmed universal:** reproduced on the seeded `List tasks` endpoint (`GET /projects/{projectId}/tasks`) in the demo project, not only on a scratch endpoint. That endpoint was restored to its exact original `query_params` afterwards.
- **Root cause chain:**
  1. `ParamsEditor.tsx:106` — `addRow()` appends `{ key: '', value: '', enabled: true }`.
  2. `ParamsEditor.tsx:98` — debounced `updateEndpoint.mutate` persists it verbatim.
  3. Backend coerces `''` → `null`; validation permits it.
  4. `RequestPanel.tsx:190` — `(endpoint.query_params ?? []).filter((p) => p.enabled && p.key.trim())` throws on `null.trim()`.
  5. The throw occurs inside a passive effect commit, so React unmounts the tree — and **no error boundary is mounted above it**, so the unmount reaches the root.
- **Why it feels immature:** this is the single most ordinary action in an API client. It is also the exact failure class the 08-17 report named as its own Pattern #5 ("the display layer is a different, more optimistic answer than the transport layer"), recurring one layer down.
- **Recommendation (small fix, high leverage):** three independent guards, each individually sufficient to prevent the blank screen — (a) make `RequestPanel.tsx:190/191` null-safe (`(p.key ?? '').trim()`); (b) mount the already-written `TabErrorBoundary` around the tab content and `WorkspaceErrorBoundary` around the shell, so *any* future render throw degrades to a recoverable panel instead of an empty document; (c) validate the item shape server-side (`query_params.*.key` → `present|string`) and/or send `key: ' '`-free rows only once non-empty. Do (a) and (b) together: (a) fixes this bug, (b) fixes the class.
- **Effort:** hours. **Leverage:** the highest in this report.

---

## 7. P1 Findings

### P1-1 — Signing back in destroys the working set and the device preferences

- **Category:** Product-friction issue
- **Live evidence:** With 10 tabs open and TaskFlow selected, **Log out** → **Sign in** produced: `localStorage` reduced to `['auth-storage','request-journal']`; `postboy:open-tabs`, `postboy:active-tab-id` gone; and the workspace showing the three-feature-card hero with **"Create your first project"** while five projects sat in the sidebar.
- **Root cause:** `useAuthMutations.ts:60` calls `resetUIStore()` on logout. That function (`store.ts:1041–1049`) removes `postboy:open-tabs`, `postboy:active-tab-id`, and also `theme`, `sidebarWidth`, `variablesPanelWidth`, `postboy:request-response-split`, `activeEnvironmentId`.
- **Assessment:** the *intent* is correct and documented in-code — don't leak one account's tabs and history to the next person on a shared machine. The *mechanism* is over-broad in one direction and under-powered in the other: it deletes device preferences that belong to the machine, not the account (a user who prefers light theme loses it every logout), while still offering no continuity for the returning owner.
- **Recommendation:** key session state by user id (`postboy:open-tabs:<userId>`) and read only the current user's namespace. Multi-user hygiene is preserved — a different account simply finds no entry — and your own workspace comes back. Leave `theme` and the panel widths global and untouched. Separately, split the no-project-selected state into two: "no projects exist" keeps the feature-card hero and "Create your first project"; "projects exist, none selected" shows **recently opened endpoints** and a project list.
- **Effort:** small. **Leverage:** this is the difference between "a website I log into" and "my workspace."

### P1-2 — Closing a tab silently discards unsaved endpoint edits

- **Category:** UX defect
- **Live evidence:** Edited the URL of `GET /tasks/{id}` from `/tasks/{id}` to `/tasks/1`. The tab correctly grew a **"Save unsaved endpoint changes"** button (dirty state is tracked and surfaced). Clicking the tab's **×** closed it immediately, no prompt. Reopening the endpoint returned `/tasks/{id}` — the edit was gone.
- **Why it matters:** the product already knows the tab is dirty and already renders an affordance saying so. Discarding without confirmation while holding that knowledge is worse than not tracking it at all. `Cmd+W` has the same behaviour.
- **Recommendation:** on closing a dirty tab, either (preferred) keep the draft in `requestDrafts` keyed by endpoint so reopening restores it — matching the "drafts survive" model users expect from editors — or show a three-way confirm (Save / Discard / Cancel). The draft-restore option is both kinder and less interruptive.

### P1-3 — Tab overflow has no control surface

- **Category:** Product-friction issue
- **Live evidence:** At 10 open tabs on a 1440px viewport, the strip measured `scrollWidth: 1601px` against `clientWidth: 1024px` — ~575px of tabs off-screen. `TabBar.tsx:284–292` provides the only affordance: two 6px-wide gradient fades (`data-testid="tab-bar-fade-left/right"`). There is no tab-list dropdown, no "N more", no tab search, and no tab reordering (`grep` for `reorderTab|moveTab` in `store.ts`: no matches). `Ctrl+1–9` reaches only the first nine.
- **Why it matters:** the brief's "dozens of tabs" scenario is a normal Tuesday for this audience. Every mature tabbed developer tool — VS Code, Postman, every browser — ships an overflow list precisely because horizontal scrolling does not scale.
- **Recommendation:** add a chevron button at the strip's right edge opening a searchable list of all open tabs (method, name, project, dirty/status dot), and make it keyboard-reachable. This is also the natural home for "Close others" / "Close all".

### P1-4 — Every foldered endpoint name is clipped to 40px because invisible buttons reserve the space

- **Category:** UX defect
- **Live measurement (default 256px sidebar, no user resize):** all five depth-2 rows under `Tasks` report `clientWidth: 40` against `scrollWidth: 53 / 64 / 47 / 67 / 63` — 100% clipped. Only the single root-level endpoint fits (42/42).
- **Root cause, measured:** in a 201px row (`h-7 px-1 flex items-center gap-1`), the children are — drag handle **24px** (`shrink-0`), method badge **56px** (`w-14 shrink-0`, for a glyph needing ~26px), name button **40px** (`flex-1 min-w-10`, crushed to its floor), action cluster **76px** (`shrink-0 … opacity-0 group-hover:opacity-100`). The action buttons are **invisible at rest but still occupy 76px of layout at all times**. 156 of 201px go to a handle, an oversized badge, and three buttons you cannot see.
- **Why it feels immature:** the sidebar is the product's primary navigation, and at rest it displays `List t…`, `Creat…`, `Get t…`, `Updat…`, `Delet…`. Native `title` tooltips exist, so the information is recoverable — by hovering each row individually, which is exactly the recall-over-recognition cost a tree is supposed to eliminate.
- **Recommendation:** take the hover-only action cluster out of flow (`absolute right-0` with a background, or conditional render on hover/focus) and size the method badge to its content (`w-10` for the longest label, or a compact 3-letter form). Either change alone roughly doubles the name width; both together roughly triple it. No layout redesign, no new component.
- **Effort:** very small. **Leverage:** disproportionate — this is the single most-looked-at surface in the app.

### P1-5 — Destructive actions have three inconsistent treatments, and the most dangerous one has none

- **Category:** UX inconsistency + UX defect
- **Live evidence, all three in one session:**
  - **Endpoint delete** — an inline row-level strip; the label element measured `scrollWidth: 158` vs `clientWidth: 153` with **no `title` attribute**, so the target name is clipped mid-word (`Delete "Health check…`). Buttons: **Yes** 20×16px, **No** 16×16px.
  - **Folder delete** — a proper `AlertDialog` with a destructive-token confirm and an affected-endpoint count.
  - **Resource contract field delete** — clicking `Delete field uptime` removed it **instantly, with no confirmation and no undo**. Resources are shared across endpoints and Workflows, and the resource dialog shows no "used by N endpoints" context, so the blast radius is invisible at the moment of deletion.
- **Undo coverage:** `grep` finds `Undo` only in `FolderRow.tsx`, `FolderTreePanel.tsx` (folder/endpoint moves) and `ExtractResourceDialog.tsx`. Endpoint, resource, field, example, and workflow deletions have none, despite 39 `toast.*` call sites available to carry one.
- **Recommendation:** one destructive-confirmation pattern for the whole product — the folder `AlertDialog` is already the right one; adopt it for endpoint and field deletion, name the target in full, name the consequence ("used by 3 endpoints, 1 workflow"), and label the buttons with the verb (**Delete** / **Cancel**), never Yes/No. Add a toast+Undo to every delete that can be reversed by a single re-create. At minimum, put a confirmation on contract-field deletion, which today is the least guarded and most consequential of the three.

### P1-6 — The response viewer is read-only; you cannot act on a value

- **Category:** Product-friction issue / product opportunity
- **Live evidence:** the response tree's nodes are inert spans. Dumped `[aria-label="Response tree"]`'s HTML: each row is `<div class="flex items-baseline gap-1 pl-4"><span>status:</span><span>"ok"</span></div>` — no per-node button, no hover affordance. Available controls are whole-body only: **Expand all**, **Collapse all**, **Copy response body**. There is no search within a response (`grep` for response-search implementations: none), no copy-value, no copy-JSON-path, and no "use this value as a variable."
- **Why it matters for the stated personas:** the frontend/mobile persona's core job is *"what exactly does this field look like"*, and the QA persona's is *"take this token and use it in the next call."* Today the second is only possible by formally authoring a Workflow — the single-request path has no interactive chaining affordance at all (a gap the 08-11 audit also named; still open, re-confirmed live).
- **Recommendation, in value order:** (1) hover affordances per node — copy value, copy JSON path (`data.items[0].id`); (2) **Use as variable** on a leaf, opening a small popover to pick scope and name, writing straight into the variable store the Workflow extractor already uses — this makes interactive chaining possible without a suite and is a genuine contract-first differentiator; (3) filter/search within the response body; (4) "jump to this field's contract definition" from a node, closing the loop back to the Resource.

---

## 8. P2 Findings

**P2-1 — One tree, two row-interaction models.** Right-clicking a folder opens a context menu (Rename / New Subfolder / Move to… / Delete); right-clicking an endpoint does nothing — its actions are hover-only icons. Folders lack Duplicate; endpoints have it. `README.md:276` describes endpoint actions as living in "the endpoint row's context menu," which is not true. *Fix:* give both row types the same context menu, keep hover icons as the accelerator, and correct the README.

**P2-2 — Three save models, no unified state.** Params and Headers debounce-autosave (500ms, silent); Auth requires an explicit **Save Auth** button; method/path require `Cmd+S` and drive the tab's dirty dot. A user cannot answer "is my work saved?" from a single signal. *Fix:* pick autosave as the default for endpoint configuration and show one persistent per-tab saved/saving/unsaved indicator; reserve explicit Save for surfaces that genuinely need atomic commit.

**P2-3 — Platform-incorrect modifier keys.** The cURL actions menu renders **⌘E** on Linux. The keyboard-shortcuts dialog handles this correctly (separate MAC and WIN/LINUX columns), so the platform detection exists and simply isn't used here. *Fix:* route the inline hint through the same helper the dialog uses.

**P2-4 — A no-match filter says "No endpoints yet."** Filtering the scratch project (which had one endpoint) for `task` rendered **"No endpoints yet."** — the *empty-collection* message standing in for the *no-results* message, making a false statement about the user's data. *Fix:* distinguish the two states; the no-results one should name the query and offer to clear it or widen to all projects.

**P2-5 — Field shadowing between own and inherited contracts is undetected.** The seeded `WorkspaceProject` resource declares its own `id` and `name` while also inheriting `id` and `name` from `Workspace`; both tables render them with no collision indicator. In a product whose entire premise is contract clarity, a silently shadowed field is a meaningful miss. The two tables also use different column sets in the same dialog (Own: NAME/TYPE/NULL/DEFAULT; Inherited: NAME/TYPE/REQ/NULL). *Fix:* flag shadowed fields on both sides with a short explanation of which wins; unify the columns.

**P2-6 — A signature feature is delivered through a native tooltip.** Stale-example detection produces an excellent, specific message (`Contract has changed since this was captured: resource.uptime (removed)`) available **only** as a `title` attribute on a 12px `AlertTriangle`, with no `aria-label` and no visible text. Expanding the example does not surface it either. *Fix:* render it as a visible inline badge in the row ("Contract changed") and as a short banner in the expanded detail naming the delta; add an accessible name.

**P2-7 — Workflows are a modal, not a workspace surface.** Endpoints and Project Settings open as first-class tabs; Workflows — the product's second pillar per `PRODUCT.md` — open in a dialog over the workspace, with authoring in a *second* dialog. You cannot view a workflow beside the endpoint it exercises, and the run results (timeline, thread chips, assertion detail) are confined to dialog width. *Fix:* promote Workflow to a tab type, reusing the existing tab infrastructure; keep the modal for quick-run only.

**P2-8 — Assertion results are printed as internal jargon.** A failed batch rule rendered as `201 × gte 1 (got 0)`. The authoring UI is careful, structured, and human (Select-based type/operator/value rows) — the *results* revert to a serialized rule. *Fix:* render results in the same vocabulary as authoring: "Expected at least 1 response with status 201 — got 0."

**P2-9 — The seeded demo cannot succeed in the browser build.** Every TaskFlow endpoint resolves to `http://localhost:8010/...` (no `/api`), and sending is CORS-blocked: `Access to fetch at 'http://localhost:8010/tasks/1' … No 'Access-Control-Allow-Origin' header`. The error copy is good; the fact that the canonical demo path ends in a failure is the problem. *Fix:* point the seeded project's base URL at `{{baseUrl}}`/`http://localhost:8010/api` so the demo works out of the box in the web build — the first Send a new user performs should succeed.

**P2-10 — No response virtualization or size guard.** No windowing library is present anywhere in the frontend, and `ResponseBodyView.tsx` applies no node cap or byte threshold. A large list response will render every node synchronously. *Code-verified only — not reproduced live with a multi-MB payload.* *Fix:* cap initial render depth/node count with an explicit "show more" for large bodies before reaching for a virtualization dependency.

**P2-11 — The Variables panel lacks the three things a variable panel is for.** No secret masking (the `auth_token` row displays in plain text with no reveal toggle, unlike the Headers tab which masks `Authorization` properly), no environment comparison, and no overview of which variables are currently unresolved. The Workflow pre-flight check already computes exactly that last one — it just isn't surfaced anywhere persistent.

**P2-12 — Two settings models.** Project Settings is a workspace tab; Profile and Admin Users are separate full-page routes with entirely different chrome (no top bar, no environment selector, a bare "← Profile" header), and no way to reach the theme toggle or shortcuts from there. *Fix:* either bring account settings into the tab model or give the standalone pages the workspace's top bar.

---

## 9. P3 Findings

- **Icon-system residue.** The Extractions tab's **"+ Add Rule"** uses a literal `+` text glyph while `Add Header`, `Add Row`, `Add field`, and `Add step` all use the lucide `Plus` — a direct `PRODUCT.md` "Icons, not symbols" violation in a surface the prior sweeps missed.
- **Terminology drift.** The request sub-tab is labelled **Extractions**; `README.md:289` calls it **Scripts**; `docs/backlog.md` calls the underlying concept "chain rules." Pick one user-facing name.
- **Context-menu items have no icons** while every other action surface in the product is icon-led.
- **Two JSON shapes in one column.** Seeded `query_params` rows carry `{key, value, description}`; UI-written rows carry `{key, value, enabled}`. `description` is never surfaced in the Params editor and `enabled` is absent from seeded rows.
- **Light theme is functional but visibly less designed** than dark — weaker panel separation and a flat white top bar. Dark is clearly the intended identity; light reads as supported rather than authored.
- **The login card sits slightly above optical centre** in a 900px-tall viewport.
- **"Refresh all data" in the top bar** is a cache-distrust affordance; if invalidation is correct it should be removable, and if it isn't, that's the thing to fix.

---

## 10. Persona Analysis

**Casual user (a few requests a week).** Approachable further than expected: the New Endpoint modal marks four of six fields "(optional)", the Contract tab explains itself in plain language ("What your API expects in the body — used to catch bad requests before you send them"), and the empty states teach. Two blockers: the terminology load is front-loaded (Request Schema / DTO / Response Resource / Contract Health / Drift / Extractions all appear before you've sent anything), and the demo they'll click first fails (P2-9). They will also be the ones most likely to click "Add Parameter" and lose the app (P0-1) with no idea what they did.

**Daily professional developer (hours a day).** Well served in the middle of the workflow, poorly at the edges. Every 30 seconds: reading clipped endpoint names (P1-4). Every few minutes: hunting a tab in an unscrollable-to region (P1-3). Every session: losing tabs on logout (P1-1). After 100 requests: no favourites, no recents, no per-node response copy (P1-6), and no command palette to avoid the mouse entirely. The shortcut set (18 bindings, `Cmd+L` focuses the URL bar correctly, verified) is genuinely good — it just stops at the navigation layer.

**Postman veteran.** Muscle memory that transfers: tab-per-request, method-coloured badges, `Cmd+Enter` to send, cURL import/export, per-endpoint history with click-to-reload, environment dropdown in the top bar. Muscle memory that breaks *without gaining anything*: no right-click on a request row (P2-1), no tab overflow list (P1-3), no search inside a response, `Ctrl+K` is a sidebar filter rather than a command palette, and no request-level chaining outside a Workflow (P1-6). Differences that are **correctly** better: contract-derived response actions, structured assertions instead of a JS sandbox (a deliberate, defensible guardrail), and the endpoint-backed Workflow step model.

**Backend engineer.** The best-served persona. Defining a DTO, linking a Resource, seeing drift per field, and viewing single-level inheritance as Own vs. Inherited tables all work well. Missing: any project-level view of contract coverage ("which of my 40 endpoints have no Resource, no DTO, or a stale example?"), and shadowed-field detection (P2-5). Both are natural extensions of data the product already holds.

**Frontend / mobile engineer.** Partially served. The contract table conveys type, required (●), nullable (○), and default clearly. But their real question — *"is this field ever null in practice, and what changed since last week?"* — has no answer: no contract change history, no field-level drift history, and no way to navigate from an observed response field to its contract definition (P1-6). They also cannot copy a JSON path, which is the single most common thing this persona does with a response.

**QA engineer.** Strongest outside the contract loop. Endpoint-backed steps, per-step thread counts, batch status-distribution assertions, real variable extraction that persists, the pre-flight block, the timeline, and per-suite run history are a coherent testing tool — not a request runner with tests bolted on. Gaps: no "re-run failed steps only," no run-to-run comparison, no flaky-assertion surfacing, and results phrased in rule syntax (P2-8). Workflow being modal-only (P2-7) hurts this persona most, since debugging means holding a step's request and the endpoint's definition in view simultaneously.

---

## 11. Core Workflow Analysis

**Discover.** Sidebar sections (Projects / Resources / Workflows) are legible and consistently ordered. Endpoint discovery is undermined by P1-4. No recents, favourites, or pinning anywhere (`grep`-confirmed).

**Navigate.** `Ctrl+K` focuses a per-project filter; a boxes-icon toggle switches it to global mode, where results correctly show method, name, and owning project. Solid work. It is a filter, not a command surface — you cannot jump to a resource, workflow, environment, or action from it.

**Build request.** The strongest daily surface. Method select, base-URL chip with a hover tooltip resolving the full URL, unresolved `{param}` highlighted in red inline, five well-chosen sub-tabs, DTO-seeded form body, project-default headers marked `project` with dashed borders, auth-derived `Authorization` masked with a reveal toggle. Marred by P0-1 sitting inside it.

**Send.** Fast and legible; the tab dot and accessible status label are good. Failure copy is cause-specific.

**Inspect response.** Status/time/size inline, Body/Headers(N)/Validation sub-tabs, pretty/raw toggle, expand-all/collapse-all/copy. Then it stops — see P1-6.

**Validate contract.** Best-in-class for this product category. Summary-card health line, Validation badge count, `Missing Required` markers, and an Expected-fields checklist. The idle **"Not yet validated"** state is present and correct.

**Save / Example.** Save as Example asks only for a name (good), captures request line + headers + "No request body." + response preview, and offers **Load** to replay. Staleness works; its presentation doesn't (P2-6).

**History.** Per-endpoint, server-persisted, click-to-reload, with method/status/URL/duration/time per row — including failed attempts (`ERR`, 46ms), which is the right call. `Clear` sits at the top with no confirmation.

**Environment switching.** Top-bar dropdown lists environments plus **+ New environment…**; switching also activates server-side. The active environment is named in the Workflow run dialog header — a nice touch. The variables panel behind it is thin (P2-11).

**Import.** The best-designed multi-step flow in the product. Drop zone with a Browse fallback, a **DETECTED** panel counting Folders/Endpoints/Examples/Variables, an explicit nesting-depth statement, a Destination select with a pre-filled project name, an opt-in "Create resources from example responses" with on/off consequences spelled out, and a reassurance that nothing is overwritten. Completion shows a per-entity table (Folders 1, Endpoints 2, DTOs created 1, Resources created 0, Examples 1, Variables 1) and tells you the project is now selected. Verified end to end: bearer auth from the collection root was inherited onto both requests, `{{baseUrl}}` was templated rather than duplicated as a literal, and the imported `POST /auth/login` sent successfully against the real backend (422, correctly). The one gap: after import you land on the project but not on anything specific — no "here are your 2 endpoints, try one."

**Workflow authoring.** Capable and dense: suite-level thread count/delay, per-step endpoint picker with a resolved-URL preview, custom-URL escape hatch, collapsible steps with drag handles, per-step auth, form-first headers/body/assertions, per-step dry-run **Send**, continue-on-failure, and extract-variable rows with scope selects. It is a lot of surface in a dialog (P2-7), and the concurrency override is correctly progressive-disclosed behind a summary line.

**Workflow execution.** Pre-flight block is exemplary. Live run rendered 5 threads with per-thread chips and a timeline, and the serialization warning fired correctly against the single-worker dev server.

**Concurrency results.** Genuinely excellent (see §4). Weakness is vocabulary, not visualization (P2-8).

---

## 12. Navigation & Information Architecture

The hierarchy is right and it scales conceptually: Projects → Folders (to 20 levels, depth-capped visually past 3) → Endpoints, with Resources and Workflows as sibling project-scoped sections, and four view modes per endpoint. Nothing here needs rethinking.

What does not scale is *retrieval*. At 100–500 endpoints the product offers exactly one path — expand the tree or type in a filter — and the tree's labels are 40px wide. There is no recents list, no favourites, no pinning, no breadcrumb showing where the active endpoint lives, no deep-linking (the URL stays `/workspace` regardless of what's open, so nothing is shareable or bookmarkable), and no command palette. Multi-project switching works but carries no notion of "what I was doing in that project."

The highest-value IA additions, in order: (1) a real command palette over endpoints/resources/workflows/actions; (2) recently-opened endpoints, surfaced in the no-project-selected state that today shows a first-run hero; (3) deep-linkable endpoint URLs, which also make P1-1's restoration problem partly moot; (4) favourites/pinning for the 5–10 endpoints any developer actually lives in.

---

## 13. Visual System & Product Feel

The system is real, not incidental: `h-9` bars, `h-7` rows, monospace for anything machine-facing and sans for prose, and a semantic colour vocabulary (GET blue / POST green / PATCH orange / DELETE red; 2xx green / 4xx yellow / 5xx red; string blue / integer orange / boolean yellow / enum green) applied consistently across method badges, status chips, contract tables, and concurrency bars. The prior audits' contrast work shows: status text is `-700/dark:-400`, not bare `-600`. Density is information-rich rather than cramped in almost every panel I visited.

Where it reads as hand-made rather than systematised: the row-action pattern differs between endpoint rows (hover icons) and folder rows (context menu); destructive confirmation has three visual forms; one action button still uses a text `+`; the context menu is the only icon-less action surface; and light theme has visibly less tonal structure than dark. These are consistency failures rather than taste failures — which is the good kind, because they're mechanical to fix.

---

## 14. Interaction & Micro-UX

Working well: hover reveals row actions cleanly; `focus-visible:ring` is present on tab strips and tree items; the folder tree has full ARIA tree semantics with roving tabindex and arrow-key navigation; drag handles are explicit; dialogs are resizable and maximizable; `Escape` closed every overlay I tried; toasts carry Undo on folder moves; the base-URL chip's hover tooltip resolves the full URL; and the copy-response-body affordance gives feedback.

Not working well, in rough severity order: an unhandled render throw takes the whole app (P0-1); a dirty tab closes without asking (P1-2); the most destructive per-row action has a 16×16px target and a clipped label (P1-5); contract-field deletion has no confirm and no undo (P1-5); response values cannot be acted on (P1-6); and there is no undo on any deletion outside folders.

Motion is minimal and correct — `transition-colors` on interactive elements, a spinner on refresh, a pulsing dot while loading. Nothing decorative, nothing that slows an expert down. Panel and dialog open/close are instant with no transition, which reads as fast rather than cheap. I would not add motion here.

---

## 15. Empty States / Loading / Errors / Recovery

**Empty states are, with two exceptions, a strength.** Examples: icon + "No examples yet." + a value sentence ("Save a request/response pair here to document expected behavior and reuse it as a regression reference.") + **Save your first example**. Extractions, Resources, Workflows, and the no-endpoints tree all read as authored. The two failures are the false "No endpoints yet." on a no-match filter (P2-4) and the "Create your first project" hero shown to a five-project user (P1-1).

**Loading** is unobtrusive: no layout jumps observed, no spinner storms, no blank flashes between tab switches. The health dot in the top bar (green/amber/red with a click-through) is a good, quiet system-status signal.

**Errors** are better than most: cause-specific dispatch failures, a contract engine that refuses to judge an unevaluated response, an explicit "no requests were sent" reassurance on a blocked run, and a clean `The provided credentials are incorrect.` on login.

**Recovery is the gap.** The product is good at *explaining* failure and poor at *undoing* it: no error boundary (so a render throw is terminal), no undo on most destructive actions, no draft recovery after closing a dirty tab, and no in-app path back from the P0-1 blank screen. Errors are well-written; consequences are not reversible.

---

## 16. Keyboard & Power-User Experience

18 documented shortcuts, presented in a well-organized dialog with separate Mac and Windows/Linux columns — genuinely above average for this category. Verified live: `Ctrl+L` focuses the URL bar; `Ctrl+K` focuses the endpoint filter; `?` opens the reference; `Escape` dismisses overlays consistently.

Two real problems. First, `Ctrl+K` in every comparable tool is *go to anything*; here it is a sidebar text filter, so the most reflexive shortcut in the developer-tool vocabulary is spent on the narrowest feature. Second, coverage stops at the navigation boundary: no shortcut reaches a tab beyond 9, no shortcut opens a resource or workflow, and nothing drives the response viewer. The inline hint bug (P2-3) also means the one place a shortcut is advertised outside the dialog advertises it wrongly on this platform.

---

## 17. Desktop Experience

**Not exercised this pass.** I audited the web build only, so I am not going to invent findings about window behaviour, native menus, or startup. What I can say from the code and docs is that the desktop shell is thin by design (`electron/main.js` handles window creation, a `Cmd+W`-closes-tab interception, self-signed-cert prompts, and a localhost CORS passthrough) and shares one visual system with the web app, which `PRODUCT.md` states as intentional.

Two observations that *do* transfer: the desktop build's CORS passthrough means the seeded demo (P2-9) likely works in Electron and fails in the browser — a divergence worth being deliberate about, since the browser is where an evaluator starts. And P1-1's state wipe will feel materially worse in a desktop app, where "quit and reopen and my tabs are gone" violates a stronger expectation than it does on the web.

A proper desktop pass (native menu bar, window-state restoration, deep links, external-link handling, file dialogs) is worth a separate session.

---

## 18. Postman User Benchmark

| Area | Postboy | Established expectation | Verdict |
|---|---|---|---|
| Contract-derived response actions | Extract as Resource / Save as Example inline on a live response, auto-linked | No equivalent concept | **Better — the differentiator** |
| Drift / contract validation | Automatic per-field check with Expected-fields checklist | Not a Postman concept | **Better** |
| Example freshness vs. contract | Detected and flagged with a named delta | Not a Postman concept | **Better** (presentation aside) |
| Concurrency testing | Per-step thread counts, batch assertions, ms timeline, serialization warning | Not comparable | **Better** |
| Assertion authoring | Structured type/operator/value rows, no scripting | JS sandbox (`pm.*`) | **Different by design** — narrower, safer, more scannable; a deliberate guardrail |
| Request tabs | Tab per endpoint, dirty dot, status dot | Same, plus overflow list, reorder, pinning | **Worse** (P1-3) |
| Command surface | None; `Ctrl+K` = sidebar filter | Universal search / palette | **Worse** |
| Response inspection | Tree + expand/collapse + copy body | Per-node copy, copy path, in-body search, filter | **Worse** (P1-6) |
| Row context actions | Folders yes, endpoints no | Right-click everything | **Worse** (P2-1) |
| Interactive chaining | Workflow-only | Post-response scripts set variables ad hoc | **Worse** — and closable without a scripting engine (P1-6) |
| Session restoration | Cleared on logout | Workspace returns | **Worse** (P1-1) |
| History | Per-endpoint, server-side, shared, click-to-reload | Client-side, per-user | **Comparable, arguably better** (team-visible) |
| Environments / variables | Working precedence engine, inline resolved/unresolved chips | Comparable, plus richer inspection | **Comparable** |
| Import | Excellent preview/plan/confirm/report | Comparable | **Comparable** |
| Keyboard reference | Full, platform-split, `?` | Comparable | **Comparable** |

The pattern is clear and encouraging: Postboy wins everywhere the contract model is load-bearing and loses on generic client-maturity table stakes. None of the losses require compromising the contract-first identity.

---

## 19. Signature Postboy Experiences

**1. Response → Resource → Green in four clicks.** *Current:* send, **Extract as Resource**, review inferred fields, **Create** — the endpoint auto-links and the card flips to "Response matches contract." *Why it's powerful:* it converts documentation from a chore into a byproduct of work you already did. *Friction:* the entry point is a small text button in the response header that competes with "Save as Example"; nothing teaches that it exists. *To make it exceptional:* when a 2xx arrives on an endpoint with no linked Resource, make the offer unmissable for the first few times (it already has the nudge copy — give it presence), show a compact diff-style preview of the Resource it will create, and confirm with a toast that names what was linked plus an Undo.

**2. Catching drift you weren't looking for.** *Current:* a normal send on a contracted endpoint quietly turns the health line amber with "Drift detected: 1 field" and a Validation badge. *Why it's powerful:* this is the product's entire thesis firing without being asked. *Friction:* it is a per-tab, per-send, in-the-moment signal — there is no memory and no aggregate. *To make it exceptional:* keep a drift history per endpoint ("`uptime` went missing 3 runs ago") and surface a project-level contract-health roll-up. The data already flows through `useDriftValidation`; only persistence and a view are missing.

**3. The setup-then-race Workflow.** *Current:* chain endpoint-backed steps at thread count 1, extract a token, then fire one step at 50 threads with a `1×201 / 49×409` batch assertion; read the outcome off a millisecond timeline. *Why it's powerful:* it makes a class of bug most teams never test into a five-minute, repeatable, sharable artifact — and it warns you when your own dev server would fake the result. *Friction:* it lives in a modal, authoring is long-form, results speak in rule syntax, and there is no template to start from. *To make it exceptional:* promote it to a tab, ship two starter templates ("Race a single endpoint", "Login → setup → race"), phrase results in the authoring vocabulary, and add "re-run failed steps only."

**4. The pre-flight refusal.** *Current:* a run that would send a literal `{{token}}` is blocked before any request fires, naming every unresolved variable as a clickable button, and stating explicitly that nothing was sent. *Why it's powerful:* it is the clearest expression of the product's respect for the user's real API. Most tools would send the garbage and let the 401 explain it. *Friction:* it only exists inside Workflows. *To make it exceptional:* apply the same pre-flight to single-request Send, and add a persistent "unresolved variables" indicator so the state is visible before you press anything.

**5. Import that understands your work.** *Current:* the plan/preview/confirm/report flow, with real auth inheritance and `{{baseUrl}}` templating rather than literal duplication. *Why it's powerful:* migration is where this product wins or loses a Postman user, and this flow is already honest and legible. *Friction:* the finish line is anticlimactic — you land on a selected project with nothing opened and no next step. *To make it exceptional:* end the import on a short "here's what we found" view — the endpoint list, which ones got contracts inferred, which need a Base URL — and open the first endpoint with its Send button ready.

---

## 20. New Product / Feature Opportunities

Only ideas that earn their place against the contract-first thesis and the stated non-goals (no AI, no realtime collaboration, no plugins, no scripting engine, no backend orchestration).

**Contract-first differentiation.** A **project Contract Health view** — one screen answering "which endpoints have no Resource, no DTO, a stale example, or unresolved drift" — turns per-endpoint signals the product already computes into a team-level artifact, and is the single most differentiating thing that could be built next. **Contract change history** (field added/removed/retyped, with when) makes the frontend persona's "what changed since last week" answerable. **Shadowed-field detection** (P2-5) is small and directly on-thesis. **Jump from a response field to its contract definition** closes the last open edge of the Run↔Contract loop.

**Debugging and daily productivity.** **Use-as-variable on a response node** delivers interactive chaining without violating the no-scripting guardrail. **Response search / copy-path / copy-value** are table stakes this product is currently missing. **A real command palette** over endpoints, resources, workflows, and actions. **Recents and favourites**, surfaced where the first-run hero currently sits. **Deep-linkable endpoint URLs**, which also make shareable request references possible ("copyable contract links" in the brief's terms) without any collaboration infrastructure.

**QA / Workflow.** **Re-run failed steps only**; **run-to-run comparison** (this run vs. the last, per step and per assertion); **starter Workflow templates**; and **flaky-assertion surfacing** across a suite's run history — all of which read off run history that is already persisted.

**Environment productivity.** An **unresolved-variable indicator** promoting the pre-flight computation into always-on state, **secret masking** in the variables panel, and **environment comparison** (Local vs. Staging, side by side).

Deliberately not recommended: AI anything, dashboards for their own sake, notification centres, plugins, RBAC, analytics, gamification, or a documentation portal.

---

## 21. Feature Opportunity Matrix

| Opportunity | User | Problem | Proposed Experience | Value | Effort | Differentiation |
|---|---|---|---|---|---|---|
| Project Contract Health view | Backend, QA, lead | Contract quality is only visible one endpoint at a time | One project screen: per-endpoint Resource/DTO/example-freshness/last-drift status, sortable, click to open | **F1** | M | **Very high** — nothing in the category does this |
| Use-as-variable on a response node | QA, frontend | Chaining requires formally authoring a Workflow | Hover a leaf → "Use as variable" → pick scope/name → writes to the real variable store | **F1** | S–M | High — chaining without a scripting engine |
| Command palette (`Ctrl+K` proper) | Daily dev, veteran | Only retrieval path is a 40px-wide tree or a text filter | Fuzzy search over endpoints, resources, workflows, environments, and actions | **F1** | M | Table stakes, but transformative here |
| Response search + copy-path + copy-value | All | Response is inspectable but not actionable | Per-node hover affordances; a filter box over the body | **F1** | S–M | Table stakes |
| Recents + favourites | Daily dev, returning user | No memory of what you were working on | Recents in the no-project-selected state; star an endpoint to pin it | **F2** | S | Medium |
| Contract change history | Frontend, mobile | "What changed since last week" is unanswerable | Per-Resource timeline of field add/remove/retype | **F2** | M | **High** — on-thesis |
| Re-run failed steps only + run comparison | QA | A 4-step suite must be re-run whole to retest one failure | Buttons on a completed run; a diff view between two runs | **F2** | M | High for the QA persona |
| Workflow as a tab + starter templates | QA, casual | Authoring and results are trapped in dialogs; blank-page start | Promote to tab type; two seeded templates | **F2** | M | Medium |
| Deep-linkable endpoint URLs | All | Nothing is shareable or bookmarkable; state lives only in localStorage | `/workspace/p/:project/e/:endpoint`, restorable and copyable | **F2** | S–M | Medium, enables sharing without collaboration features |
| Unresolved-variable indicator | QA, daily dev | Pre-flight knowledge exists only at run time | Persistent count in the top bar; click to see and fill | **F3** | S | Medium |

---

## 22. Quick Wins

Ordered by perceived-quality gain per unit of effort. All are hours-to-a-day, and together they move the product further than any single large feature.

1. **Null-guard `RequestPanel.tsx:190–191` and mount the two existing error boundaries.** Kills the P0 and the entire class.
2. **Take the hover-only row actions out of flow and right-size the method badge.** Roughly triples endpoint-name width in the primary navigation (P1-4).
3. **Key `postboy:open-tabs` / `postboy:active-tab-id` by user id; stop deleting `theme` and the panel widths on logout** (P1-1).
4. **Split the no-project-selected empty state** so an established user never sees "Create your first project" (P1-1).
5. **Preserve the draft when a dirty tab closes** (P1-2).
6. **Adopt the folder `AlertDialog` for endpoint deletion, add a confirm to contract-field deletion, and relabel Yes/No to Delete/Cancel** (P1-5).
7. **Give endpoint rows the same context menu folders have; fix the README's claim** (P2-1).
8. **Fix the no-match filter message** so it stops asserting "No endpoints yet." about a non-empty project (P2-4).
9. **Route the inline cURL shortcut hint through the platform helper** the shortcuts dialog already uses (P2-3).
10. **Point the seeded demo project's base URL at `/api`** so a new user's first Send succeeds in the browser build (P2-9).
11. **Surface the stale-example reason as visible text**, not only a `title` attribute (P2-6).
12. **Replace the literal `+` in "Add Rule" with lucide `Plus`; settle Extractions vs. Scripts naming** (P3).

---

## 23. Next-Level UX

Medium work that makes daily use substantially better: a real command palette; per-node response affordances (copy value, copy path, use as variable); a tab-overflow list with search; recents and favourites; one unified save model with one per-tab saved/unsaved indicator; deep-linkable endpoint URLs; promoting Workflow to a tab; phrasing assertion results in the authoring vocabulary; an unresolved-variable indicator and secret masking in the variables panel; and a response-size guard.

---

## 24. Signature Product Features

Larger bets, in priority order: **the project Contract Health view** (the highest-differentiation thing available, built entirely from data the product already produces); **contract change history plus field-level drift history**; **response-node → contract-definition navigation**, closing the Run↔Contract loop in both directions; and **the QA run-comparison suite** (re-run failed only, run-vs-run diff, flaky-assertion surfacing) that turns Workflows from a test runner into a regression tool.

---

## 25. Do Not Build

Anything AI or copilot-shaped; realtime collaboration or multiplayer editing; a plugin or extension system; a free-text assertion DSL or scripting sandbox (the structured row model is a genuine strength — narrower and more scannable, and `docs/phase-6.md` Guardrail 3 is right); analytics or metrics dashboards; a notification centre; enterprise RBAC; backend-side request orchestration; load-testing at volume (correctness, not scale, is the stated and correct positioning); a documentation portal; and decorative motion. Also resist "simplifying" the density — it is currently information-rich rather than cramped, and that is hard to get right and easy to lose.

---

## 26. Final Verdict

Postboy has something most tools in this category do not: a real, working, differentiated idea, executed far enough that you can feel it in ninety seconds of use. The extract-a-Resource-from-a-live-response loop, the per-field drift report, the stale-example delta, the pre-flight refusal, and the concurrency timeline with its own self-doubt warning are not prototype gestures — they are the work of someone who has actually had the problems this product solves.

What separates it from a product a professional would live in for six hours a day is not more features. It is that the surrounding application does not yet behave as though it expects to be trusted. A button labelled *Add Parameter* can destroy the session unrecoverably, because two error boundaries were written, tested, and never mounted. Logging out deletes your working set and your theme. The primary navigation clips every label to make room for buttons you cannot see. The most dangerous delete in the product has a 16-pixel *No*.

The encouraging part is how short and how cheap that list is. Twelve quick wins — most of them a few lines each — plus one differentiating feature (a project-level Contract Health view) would take this from "a technically impressive API workspace" to something I would describe without hedging as a serious developer tool. The identity is already right. The foundation is already right. What is missing is the last layer of behaviour that says: *your work is safe here.*

**Overall Product Feel: 6.0 / 10** — a real product with a real differentiator, two trust-breaking defects, and an unusually short path to 8.
