# Follow-Up Sessions Audit & Critique — Postboy

**Date:** 2026-08-22
**Method:** `Method: dual-agent (Assessment A: independent design/UX review · Assessment B: independent technical/detector audit)`, run in isolation from each other per `/impeccable critique`'s protocol, plus a separate ledger-integrity digest cross-checking the fix-status table's own claims against `git log`. Live Playwright sessions against the running dev stack (Laravel `:8010`, Vite `:5173`), signed in as `test@example.com`.
**Scope:** Everything implemented since the 2026-08-20 product-feel UX audit landed (`docs/audits/2026-08-20-product-feel-ux-audit/report.md`) — 25 follow-up commits (`ef39e73..HEAD`), 124 files, +9,509/−1,572 lines, frontend-only. This is an audit *of the fix sessions*, not a re-run of the original audit: it independently judges the current live app and code, and separately checks whether the fix-status ledger's own narrative can be trusted.
**Also published as an interactive artifact:** https://claude.ai/code/artifact/aeaeb312-0fee-4e53-bed5-167109502398 — this file is the durable, repo-committed copy per `CLAUDE.md` §10.

---

## Executive Summary

Twenty-five follow-up sessions closed nearly everything the original audit flagged, including work explicitly screened out early on as "too large/cross-cutting for one session" — a full architectural promotion (Workflow Suites from a dialog to a first-class workspace tab), a new Command Palette overlay, a Contract Health view, and environment comparison all eventually shipped. Two independent technical/design reviews plus a ledger-integrity check found:

- **The implementation is fundamentally sound and coherent.** Zero `window.confirm` stragglers, zero stray UTF-8 icon glyphs, consistent `AlertDialog`/lucide/density conventions across ~70 new or changed files, and the CLAUDE.md-documented `-600`→`-700` contrast fix propagated correctly into most new components (verified in `RunOutcomeBadge.tsx`, `ScenarioRunHistorySection.tsx`).
- **But real, user-facing defects shipped inside this same "polish" work**, including one that is a straight regression from an earlier fix in this very ledger, and one WCAG AA contrast failure in a first-run onboarding path.
- **The fix-status ledger itself contains a fabricated or badly-misremembered "correction" entry** that contradicts `git log`, and repeatedly declared the audit's findings "fully complete" only to keep finding new work for six more sessions afterward. This doesn't invalidate the actual code changes, but it means the ledger's prose cannot be trusted as a substitute for checking the code.

**Design Health Score: 29/40 (Good)** · **Audit Health Score: 14/20 (Good)** · **Issues found: 0 P0, 3 P1, 6 P2, 3 P3** (plus 1 process-integrity finding on the ledger itself)

---

## Design Health Score (Assessment A)

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Strong (send-blocked banner, tab status dots, run history pass/fail counts) undercut by the Command Palette's dual-highlight state and a fully silent `/admin/users` redirect for non-admins. |
| 2 | Match Between System and Real World | 4 | Assumes API/HTTP fluency appropriately for its four developer personas; DTO/Resource/Contract/Drift vocabulary matches PRODUCT.md's own glossary consistently. |
| 3 | User Control and Freedom | 3 | Escape reliably dismisses dialogs/popovers; delete confirmations proactively mention toast-Undo before commit; tab overflow has Close others/Close all. |
| 4 | Consistency and Standards | 2 | Workflow tabs use "Edit / Run" while endpoint tabs use "Run / Contract / Examples / History" for the same edit-vs-execute split; project tabs don't mirror into the URL while endpoint tabs do; Command Palette rows have no `focus-visible` styling, only `hover`. |
| 5 | Error Prevention | 2 | Strong intentional design (unresolved-variable send-blocking) undermined by a concrete hole: hidden hover-reveal action buttons on endpoint rows remain clickable while invisible, overlapping the row's own click target. |
| 6 | Recognition Rather Than Recall | 3 | Global search/Command Palette, recent searches, recent endpoints, inline resolved-variable previews. |
| 7 | Flexibility and Efficiency of Use | 3 | Real accelerators (Ctrl+Shift+K palette, Ctrl/Cmd+Enter send, tab-overflow filter, favorites/recents), taxed by the palette's selection-state bug on the exact keyboard-only path this heuristic rewards. |
| 8 | Aesthetic and Minimalist Design | 3 | Density-first IDE aesthetic holds up under live pixel-sampling verification in both themes. |
| 9 | Error Recovery | 3 | Plain-language 401s, always-visible status/time/size, advance notice of Undo before destructive actions — weakened by the accidental-Duplicate hazard having no prevention or forewarning. |
| 10 | Help and Documentation | 3 | Keyboard Shortcuts dialog reachable from the top bar; strong inline contextual copy substitutes reasonably for a help center in a dense pro tool. |
| **Total** | | **29/40** | **Good** |

## Audit Health Score (Assessment B)

| # | Dimension | Score | Key Finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 2 | `ContractView.tsx:113` uses `text-orange-600` on 10px onboarding text — live-measured **3.49:1** contrast, failing WCAG AA. |
| 2 | Performance | 3 | `JsonTreeNode.tsx` double-walks the JSON subtree per filter keystroke (parent-filter and child-gate both call `jsonValueMatchesQuery`), unmemoized, no debounce. |
| 3 | Responsive Design | 3 | The 08-20 audit's sidebar-collapse fix holds correctly at 768px under this session's changes; no new responsive regressions found. |
| 4 | Theming | 3 | New `RunOutcomeBadge.tsx` correctly follows the documented `-700`/`dark:-400` fix pattern; one new `-600` regression slipped through in `ContractView.tsx`. |
| 5 | Implementation Integrity | 3 | Conventions (AlertDialog, lucide icons, density, fan-out query-hook shape) held consistently across ~70 new/changed files; isolated focus-management and store-hygiene gaps, no systemic drift. |
| **Total** | | **14/20** | **Good — address weak dimensions** |

---

## Design-Specificity Verdict

**Grounded where it touches the contract/concurrency domain; generic where it's shell chrome.** The Contract Health table, the EndpointSummaryCard's three-column contract strip, the Scenario Suite step editor's structured (never free-text) assertion rows, and the Environment Comparison dialog all visibly encode "contract-first" and "deterministic concurrency" as the product's actual reason for existing — this could not be dropped into a generic Postman clone unchanged. The 24-session shell work (Command Palette, tab overflow, Profile/Admin chrome, favorites/recents) is competent and IDE-appropriate but interchangeable with any well-built dev-tool SaaS. That's a defensible division of effort, but it means the "this is Postboy, not Postman" feeling only surfaces a few clicks in, not on the surfaces most of the recent engineering hours actually touched.

**Deterministic scan**: The bundled `detect.mjs` ran clean (0 findings) across all 72 scannable changed files. Its rule set is tuned to AI-slop marketing-page patterns (gradient text, hero eyebrows, radial glows) that don't apply to a dense internal dev tool — a clean run here is expected and is not, on its own, a clean bill of health. Real defects below were found by live interaction and source inspection, not the detector.

---

## ⚠️ Ledger Integrity Finding (read this before trusting the fix-status table)

An independent digest of `docs/audits/2026-08-20-product-feel-ux-audit/report.md`'s "0. Fix status" table against `git log --oneline ef39e73..HEAD` found:

1. **A fabricated or badly-misremembered "correction" row.** The ledger row for commit `45620bc` claims, as a self-styled correction, that "re-run failed Workflow steps" had *already* shipped in an earlier commit (`de12c94`), and misplaces `de12c94` chronologically ("same day as the twelfth session, predating even the thirteenth/fourteenth entries"). `git log` shows `de12c94` is actually the **17th** commit in sequence, after the 13th and 14th, not before them — and the ledger's own row describing `de12c94` (a different row) describes the feature as freshly implemented that session, with new gating logic, new tests, and its own quality-gate pass, matching the actual commit message (`"Add fuzzy search matching, emphasize first-time Extract-as-Resource, and re-run failed Workflow steps"`). The two accounts contradict each other; the one matching `git log` is not the "correction." **None of the six sessions that ran after this row caught or fixed the contradiction**, despite each claiming to "re-verify against current code rather than trusting the report text alone."
2. **Repeated false "fully complete" declarations.** Two separate ledger rows declare the audit's findings "fully complete" / "every previously-tracked finding closed" — yet six more sessions shipped substantial new work afterward, including a full architectural change (Workflow Suites promoted from a dialog to a workspace tab) that the "complete" row itself had listed as deferred.

**Why this matters**: it doesn't mean the underlying code changes are wrong — Assessment B independently verified the actual diffs and found them largely sound. It means **the ledger's prose is not a reliable substitute for reading the code**, for this ledger specifically. Anyone using this ledger to answer "is X actually done?" should check the current code and live app, the way both assessments in this report did, rather than trusting a ledger row at face value — including this report's own future readers, if more sessions land after it.

---

## Priority Issues

**[P1] Hidden hover-reveal action buttons on endpoint rows overlap the row's own click target and can fire silently.**
- **Location**: `frontend/src/features/endpoints/components/EndpointRow.tsx:168-235`
- **Why it matters**: The row's primary open-endpoint button (`role="treeitem"`, line 168) and the Favorite/Edit/Duplicate/Delete action cluster (`absolute right-1 ... opacity-0 group-hover:opacity-100`, line 193) overlap in the same screen region, and the hidden cluster keeps `pointer-events: auto` at rest instead of `pointer-events-none`. Verified live via `document.elementFromPoint()`: a pixel that looks like safe, empty row space resolves to the invisible "Duplicate" button. Playwright's own actionability checks independently caught this on every click/hover attempt against the row. **This is a direct regression from the original audit's P1-4 fix** — freeing the icon cluster from the flex layout solved the name-clipping problem but left its hit-region live and overlapping the name button underneath.
- **Fix**: Add `pointer-events-none` to the action-cluster wrapper, flip to `group-hover:pointer-events-auto`/`group-focus-within:pointer-events-auto` alongside the existing opacity toggle.
- **Suggested command**: `/impeccable harden`

**[P1] Command Palette / Global Search keyboard focus and mouse hover are two undifferentiated, disagreeing highlight states.**
- **Location**: `frontend/src/features/endpoints/components/GlobalSearchResults.tsx:174,195,212,229,246,258` (only `hover:` classes, no `focus-visible:`); `frontend/src/components/workspace/CommandPalette.tsx:143` (moves real DOM focus on ArrowDown)
- **Why it matters**: Reproduced live — after two ArrowDown presses, the keyboard-focused row shows only the browser's thin default outline while whatever row the mouse last touched shows the much louder `bg-accent` fill. Enter activates the keyboard-focused row, not the visually louder one, actively misleading a keyboard user about what will happen next — on the exact power-user, keyboard-first path this feature exists to serve.
- **Fix**: Add explicit `focus-visible:` styling (or a controlled roving-index highlight) to the shared result-row className, and suppress `:hover` while keyboard navigation is active.
- **Suggested command**: `/impeccable harden`

**[P1] Contract-tab onboarding example text fails WCAG AA contrast.**
- **Location**: `frontend/src/features/dtos/components/ContractView.tsx:113`
- **Why it matters**: `text-orange-600 dark:text-orange-400` at `text-[10px]` on the guided empty-state example (shown to every user opening the Contract tab on an endpoint with no DTO and no linked resource — a mainline first-run path). Live-measured: **3.49:1** contrast (WCAG AA requires 4.5:1). This is the exact bug class CLAUDE.md §9 already documents for green/yellow/amber/red-600 on this app's light theme — orange simply wasn't in the original sweep's color list, so the fix was applied file-by-file rather than as a rule that would catch the next instance.
- **Fix**: `text-orange-600` → `text-orange-700` (the same pattern `RunOutcomeBadge.tsx` already follows correctly in this same batch of work).
- **Suggested command**: `/impeccable harden`

**[P2] Workflow tab naming/order doesn't extend "Run = Discovery; Contract = Editing" to the newly-promoted Workflow tab.**
- **Location**: `frontend/src/features/scenarios/components/ScenarioTabView.tsx` (`Edit | Run`) vs. endpoint tabs (`Run | Contract | Examples | History`)
- **Why it matters**: PRODUCT.md states this ordering/naming as one positioning principle applied product-wide. Workflows just became an equally-weighted, first-class tab-bar object this cycle, but got a different tab order (Run trails instead of leads) and a different name for the editing half (Edit vs. Contract) — no pattern transfer for a user who has internalized the endpoint convention.
- **Fix**: Adopt the same order/vocabulary for Workflows, or make an explicit, documented case for the divergence.
- **Suggested command**: `/impeccable clarify`

**[P2] Project tabs don't mirror into the URL; endpoint tabs do.**
- **Location**: `frontend/src/pages/WorkspacePage.tsx` (URL-mirroring logic added this cycle for endpoint tabs only)
- **Why it matters**: Opening a project tab (Overview/Auth/Headers/Members/Contract Health) collapses the URL to bare `/workspace`; opening an endpoint sets `?p=...&e=...`. Reloading or sharing a link while a Contract Health view is open silently loses that context — shipped inside the same tab-bar work that just added URL-mirroring for the other tab type.
- **Fix**: Extend the same mirroring to project-type tabs and their active sub-tab.
- **Suggested command**: `/impeccable harden`

**[P2] Popover missing `initialFocus` — focus lands on the dialog shell, not the input.**
- **Location**: `frontend/src/components/response/UseAsVariableButton.tsx:93-110`
- **Why it matters**: `PopoverContent` wraps a "Variable key" input but doesn't pass `initialFocus`, so Base UI's Popover claims focus for itself. `TabBar.tsx:424`'s Popover in this same session correctly passes `initialFocus={filterInputRef}` — an inconsistency within the same batch of work, not a missing pattern.
- **Fix**: Add an `inputRef`, pass as `initialFocus`, matching `TabBar.tsx`.
- **Suggested command**: `/impeccable harden`

**[P2] `resetUIStore()` omits `fieldManagerHighlightFieldName`.**
- **Location**: `frontend/src/lib/store.ts:1512` (compare `closeResourceFieldManager()` at line 1240, which resets both fields together)
- **Why it matters**: The two fields are always set/cleared together everywhere else; `resetUIStore()`'s bulk reset misses the highlight field. Currently latent (no test seeds it directly today), but exactly the class of `useUIStore` gotcha CLAUDE.md already warns about — a future test that seeds `fieldManagerResourceId` via `setState()` would silently inherit a stale highlight.
- **Fix**: Add `fieldManagerHighlightFieldName: null` to the reset object.
- **Suggested command**: `/impeccable harden`

**[P2] Redundant recursive JSON-tree filtering on every response-search keystroke.**
- **Location**: `frontend/src/features/request/components/JsonTreeNode.tsx:150,205`; `frontend/src/lib/jsonTreeSearch.ts:8-19`
- **Why it matters**: A parent node filters children via `jsonValueMatchesQuery`, then each rendered child independently re-runs the identical (recursive) check against itself — every subtree gets walked twice per level of nesting, with no memoization or debounce, on every keystroke. Avoidable, non-trivial cost for large response bodies, which is exactly what this feature targets.
- **Fix**: Compute the match once per node (memoize keyed by node identity, or restructure to compute bottom-up).
- **Suggested command**: `/impeccable optimize`

**[P2] `ExtractResourceDialog` uses native `autoFocus` inside a Base UI Dialog — unverified against the primitive's own focus-claim.**
- **Location**: `frontend/src/features/resources/components/ExtractResourceDialog.tsx:541`
- **Why it matters**: CLAUDE.md's documented Base UI gotcha says `Popover.Popup`/likely `Dialog`/`Select` claim initial focus for themselves over a manual effect. This uses plain `autoFocus` (not a manual effect, not the primitive's `initialFocus` prop) — not live-verified whether it wins the race before this audit concluded. Flagged for verification, not asserted as broken.
- **Fix**: Confirm live whether the diff-preview's first field actually receives focus on open; if not, use `DialogContent`'s `initialFocus` prop as `CommandPalette.tsx`/`TabBar.tsx` already do correctly.
- **Suggested command**: `/impeccable harden`

**[P3] Silent redirect on `/admin/users` for non-admin users.**
- **Location**: `frontend/src/pages/AdminUsersPage.tsx:41-42`
- **Why it matters**: `if (!currentUser?.is_admin) return <Navigate to="/workspace" replace />` — zero toast, zero message, indistinguishable from a broken link.
- **Fix**: Confirm this is intentional (document it), or add a lightweight "You don't have access" state before redirecting.
- **Suggested command**: `/impeccable clarify`

**[P3] `amber-600` icon glyphs sit at the edge of the non-text contrast floor.**
- **Location**: `frontend/src/features/fields/components/FieldRow.tsx:104`, `InheritanceMatrix.tsx:77`, `GlobalVariablesPanel.tsx:324`
- **Why it matters**: Non-text WCAG threshold is 3:1; measured ≈3.11:1 — a technical pass with almost no margin.
- **Fix**: Defensively bump to `amber-700` to match the margin given to text-bearing `-700` usages elsewhere in this batch.
- **Suggested command**: `/impeccable polish`

**[P3] `h-6` used ~90 times but undocumented in the Sizing Conventions table.**
- **Location**: `docs/rules/postman-ui.md` (documents `h-9`/`h-8`/`h-7` only); pre-existing, not introduced by this batch.
- **Why it matters**: A real, consistently-used density tier missing from the project's own design-token documentation.
- **Fix**: Add `h-6` to the Sizing Conventions table.
- **Suggested command**: `/impeccable document`

---

## Cognitive Load Assessment

- Single focus, chunking, grouping, one-thing-at-a-time, working memory, progressive disclosure: **pass**.
- Visual hierarchy: **partial fail** — the Command Palette's simultaneous hover-highlight + focus-outline defeats "what's most important right now" exactly when a keyboard user is navigating.
- Minimal choices (≤4): **partial fail** — fuzzy search/Command Palette results mix endpoints, resources, environments, and projects in one flat list (8+ items) with no type-grouping headers, only per-row icons to disambiguate.

**2 failures → moderate cognitive load**, concentrated specifically in the Command Palette / global search surface, not symptomatic of the whole app.

## Emotional Journey

The dominant feeling is competent tool, not hostile tool: an unresolved `{{projectId}}` doesn't punish you, it names the variable and offers concrete fixes; a 401 comes back plain-language; delete flows mention Undo before you commit. The Contract Health table and Environment Comparison dialog are genuine "oh, that's smart" peak moments that feel purpose-built for this product's mission. The low point is small but well-timed: right when a power user is moving fastest in the Command Palette, two rows visually claim to be "selected" at once — hesitation exactly where the product is trying hardest to feel expert-grade.

## Persona Red Flags

**Alex (Power User)** — hits the Command Palette dual-highlight bug directly on the primary power-user path (Ctrl+Shift+K → type → arrow → Enter, no mouse). The hidden overlapping endpoint-row buttons mean rapid clicking risks a silent, unconfirmed "Duplicate" instead of "Open" — worse for a fast user than a careful one. What works: Ctrl+Shift+K palette, Ctrl/Cmd+Enter send, tab-overflow filter with Close others/Close all, recents/favorites.

**Sam (Accessibility-Dependent)** — the endpoint-row hit-region overlap is multiple separately-labeled interactive elements stacked at the same screen position with one hidden by opacity alone, exactly the layered-target ambiguity that breaks outside pure tab-order navigation. What works: Escape reliably dismisses every dialog/popover tested; Command Palette and Compare Environments both use real `role="dialog"`/heading semantics. Not verified this pass: actual screen-reader announcement of live status changes (send-blocked banner, tab status dots, run outcomes) — DOM/ARIA structure was inspected, not a live AT session.

**Priya (QA Engineer running concurrency suites)** — project-specific persona per PRODUCT.md's four co-equal personas, and the single largest architectural change this cycle (Workflow-as-a-tab) targets her directly. The Edit/Run naming mismatch against the endpoint pattern costs her a small relearning tax switching between endpoint and workflow tabs, likely under release-day time pressure. Coverage gap acknowledged by Assessment A: the run-comparison view, flaky-assertion surfacing, and re-run-failed-steps-only — the specific features built for her this cycle — were not reached live before the review concluded.

## Minor Observations

- A hard reload to `/workspace` drops the selected project/environment, landing on a "Select a project" empty state — softened by a useful Recent-endpoints recovery list, but still a state-loss surprise.
- Environment Comparison's secret-masking is a name-based regex heuristic (`token|secret|password|passwd|auth|key|credential`), consistent with `GlobalVariablesPanel`'s existing convention — not live-verified against a real secret value (the one secret-like key in the test project's environments was empty in all three).
- `ScenarioRunHistorySection.tsx`'s amber "run error" text correctly uses `text-amber-700`/`dark:text-amber-400` — the contrast lesson did propagate to at least this new component.
- Not exercised this pass: Postman import finish line, shadowed-field indicators, RequestJournal Clear confirmation, favorites/recents empty states, a systematic dialog-by-dialog density audit across all 5+ new modals, and a full dark-theme sweep of every new surface.

## Patterns & Systemic Issues

- **The `-600`→`-700` contrast lesson is mostly internalized, not fully generalized.** It was applied file-by-file from the original audit's specific color list rather than as a lint/CI rule that would catch the next instance — which is exactly how `orange-600` slipped through in a color that wasn't on that list. Recommend a CI grep-check for bare `text-(red|green|yellow|amber|orange)-600\b` outside a `dark:` context.
- **`initialFocus` on Base UI overlays is applied inconsistently within the very same sessions that introduced it correctly elsewhere** (`CommandPalette.tsx`/`TabBar.tsx` right, `UseAsVariableButton.tsx` wrong) — an isolated oversight on a smaller, later-added component, not an unlearned pattern.
- **No evidence of a second design language.** Every cross-cutting mechanism checked (destructive-action confirmation, icon library, fan-out query-hook shape, contrast-fix pattern) was applied identically to old and new code. Defects found are small and localized.
- **Four different front doors to the same endpoint now exist** (Command Palette, sidebar Ctrl+K tree filter, Favorites, Recents) with no stated canonical path — not a defect, but worth a deliberate decision before a fifth gets added.

## Positive Findings

- Detector ran clean across all 72 scannable changed files (expected, given its marketing-slop-tuned rule set — not itself evidence of quality here).
- Zero `window.confirm` usage anywhere; every destructive action routes through the shared `AlertDialog`.
- Zero stray UTF-8 icon-button glyphs in any new/changed file — `lucide-react` used exclusively for interactive icons.
- The three new "all-projects" fan-out query hooks are a clean, consistent extension of the pre-existing pattern, powering the Command Palette's cross-entity search without violating the "client stays the only dispatcher" architecture boundary.
- The 08-20 audit's responsive sidebar-collapse fix holds correctly under this session's changes at 768px.
- Error-prevention copy remains specific and actionable ("Send blocked — 1 unresolved variable: `{projectId}`... Select an environment that defines it, or set it in the Variables panel", with the variable name itself clickable).
- The Contract Health table, EndpointSummaryCard's contract strip, and Scenario Suite's structured assertion rows read as genuinely built for this product's contract-first/concurrency thesis, not generic REST-client scaffolding.

---

## Recommended Actions

1. **[P1] `/impeccable harden`**: Fix the EndpointRow hidden-button hit-region overlap (`pointer-events-none` at rest), the Command Palette/Global Search focus-vs-hover mismatch, and the `ContractView.tsx` contrast failure — all three are small, isolated, source-confirmed diffs with no design debate required.
2. **[P2] `/impeccable harden`**: Add the missing `initialFocus` to `UseAsVariableButton`'s Popover, verify and fix `ExtractResourceDialog`'s autofocus race, add `fieldManagerHighlightFieldName` to `resetUIStore()`, and extend URL-mirroring to project tabs.
3. **[P2] `/impeccable clarify`**: Resolve the Workflow tab Edit/Run naming/order divergence from the endpoint tab pattern, and decide whether the silent `/admin/users` redirect is intentional.
4. **[P2] `/impeccable optimize`**: Fix `JsonTreeNode`'s redundant double-walk on every search keystroke.
5. **[P3] `/impeccable document`**: Add `h-6` to the Sizing Conventions table in `docs/rules/postman-ui.md`.
6. **[P3] `/impeccable polish`**: Bump `amber-600` icon usages to `amber-700` for contrast margin, then a final pass over the fixes above.

**Process recommendation (not a design command)**: correct or annotate ledger row `45620bc` in `docs/audits/2026-08-20-product-feel-ux-audit/report.md` so it stops contradicting `git log`, and treat "fully complete" declarations in that ledger as unverified until spot-checked against current code — as this report had to do.

You can ask me to run these one at a time, all at once, or in any order you prefer.

Re-run `/impeccable critique` or `/impeccable audit` after fixes to see the scores improve.

---

## Fix Status — all findings closed same session (2026-08-22)

Every P1/P2/P3 finding above, plus the ledger correction, was implemented in the same session this report was written:

- **P1s** — `EndpointRow.tsx`'s hover-action cluster now sits behind `pointer-events-none` at rest, only becoming clickable on `group-hover`/`group-focus-within` (closes the silent-Duplicate hit-region overlap); `GlobalSearchResults.tsx`'s result rows gained `focus-visible:bg-accent`/`ring` styling distinct from a lighter `hover:bg-accent/60`, so keyboard focus and mouse hover no longer render as the same "selected" state; `ContractView.tsx`'s onboarding example bumped `text-orange-600` → `text-orange-700`.
- **P2s** — `ScenarioTabView.tsx`'s Run/Edit buttons reordered so Run leads (matching endpoint tabs), keeping the distinct "Edit" name since a Workflow's steps aren't a static contract; project tabs now mirror `?p=&s=<subTab>` into the URL via a new `activeProjectSettingsSubTab` store slice (lifted out of `ProjectSettingsView`'s local state) — the deep-link read effect was extended symmetrically; `UseAsVariableButton.tsx`'s Popover gained `initialFocus`; `resetUIStore()` now also resets `fieldManagerHighlightFieldName`; `jsonTreeSearch.ts`'s `jsonValueMatchesQuery` gained a `WeakMap`-keyed descendant-match cache, eliminating the repeated per-level re-walk; `ExtractResourceDialog.tsx` switched from a plain `autoFocus` attribute to the `DialogContent` `initialFocus` prop (matching `CommandPalette.tsx`/`TabBar.tsx`).
- **P3s** — `AdminUsersPage.tsx`'s non-admin redirect now fires a `toast.error("You don't have access to this page")` alongside the `<Navigate>`; `amber-600` bumped to `amber-700` in `FieldRow.tsx`/`InheritanceMatrix.tsx`/`GlobalVariablesPanel.tsx`; `docs/rules/postman-ui.md`'s Sizing Conventions table gained an `h-6` row.
- **Ledger correction** — `docs/audits/2026-08-20-product-feel-ux-audit/report.md`'s row for commit `45620bc` now carries a prominent correction notice ahead of the original (struck-through, preserved) text, pointing back to this report's Ledger Integrity Finding.
- **Docs** (`CLAUDE.md` Rule 11) — `README.md`, `docs/handbook/user-guide/scenario-suite.md`, and `docs/rules/frontend.md` updated from "Edit / Run" to "Run / Edit" for the Workflow tab toggle; `README.md` and `docs/handbook/user-guide/endpoints.md`'s URL-mirror descriptions corrected — both previously stated non-endpoint tabs (including Project Settings) never appear in the address bar, which the P2 fix above makes false.

**Verification**: 252/252 targeted tests pass across all 13 changed test-covered files (confirmed clean across 3 separate isolated runs after two batches of failures traced to full-parallel-run resource contention — matching timeouts, MSW warnings, and duplicate-key warnings in files this session never touched, and non-reproducing in isolation, consistent with the flake pattern this ledger's own prior sessions have repeatedly documented); `WorkspacePage.test.tsx` (the most heavily changed file) individually confirmed 48/48 across 4 separate runs. `npx tsc -b --force` clean. `eslint .` shows the same 6 pre-existing, unrelated problems (`MethodBadge.tsx`, `FolderTreePicker.tsx`, `ScenarioStepCard.tsx`, two in `WorkspacePage.tsx`) confirmed byte-identical via `git stash` before/after. No backend changes.
