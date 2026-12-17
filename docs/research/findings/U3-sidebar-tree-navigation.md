# U3 Making folder nesting obvious in the sidebar

Researched 2026-12-17 against `main` at 5f1a302 (the tree files are unchanged at 61f06a5). Labels: **verified** (I read the code, spec or paper, or measured it in the lab), **reported** (a source says so, not checked), **guess**. Lab: `U3-lab/` (plain-DOM copy of today's tree plus three candidates, measured in headless Chromium 158). Open `U3-lab/demo.html` in a browser to click through all four.

## Answer in five lines

1. Today a child endpoint does not start right of its folder: its method badge starts 29 to 39 px left of the folder's name, within 4 to 8 px of the folder's chevron, because the chevron and folder icon sit before the name while endpoints have neither, and a level adds only 12 px (verified, lab).
2. Three more things flatten it: indentation stops after depth 3 (2 px per level after that), the method badge is content width so sibling names jag by up to 21 px, which is more than one indent step, and in dark the guide line is 1.13:1, effectively invisible (verified).
3. Every mature tree I read fixes the first one the same way: a chevron-width gutter on every row, so a child's first glyph starts under the parent's name. 16 px per level is the common step, and API clients put the method in a fixed-width slot (verified, source of 12 trees).
4. Guides help but are not enough alone: the response JSON tree got guide lines after his 2026-11-09 feedback (the log marks it shipped), and on 2026-12-07 the owner raised the same problem for responses again (verified, feedback log). Geometry first, then a faint always-on guide with a stronger "active" guide.
5. Pick design A (gutter, 16 px step, fixed method column, guides with active guide), first as an off-by-default switch; add C's pinned parent rows later if long folders still lose their place. Cheapest proof: five minutes with `demo.html`.

![Today, A, B, C in Wanderer (light), 256 px sidebar, editor](U3-lab/results/compare-light.png)

*Left to right: today, A, B, C. Same data, same selected row. Dark: `U3-lab/results/compare-dark.png`.*

## What I found

### 1. Survey: what makes a row read as "inside"

| Tree | Step per level | Leaf keeps chevron gutter | Guides | Method label |
|---|---|---|---|---|
| VS Code | 8 px + 16 px twistie on every row | yes | on hover by default; parent of focus always shown | n/a |
| IntelliJ | 18 px | yes | off by default | n/a |
| GitHub (Primer) | 8 px (12 touch) | yes | on tree hover or focus | n/a |
| Chrome DevTools | 12 px | yes | one, under the selected node | n/a |
| Bruno | 16 px | **no** | always on | DEL, OPT; min 34 px |
| Insomnia | 16 px | yes (16 px spacer "to keep the content column aligned") | on tree hover | fixed 40 px; DEL, OPT, PTCH |
| Hoppscotch | about 24 px | own 12 px slot | 2 px bar, always; click collapses | fixed 32 px, full name |
| Yaak | about 16.5 px | **no** | always at 30%, hovered parent at 100% | mono, 4 chars: PTCH, DELE |
| Fluent 2 | 24 px (12 small); leaf +24 | yes | none | n/a |
| Spectrum, Carbon, WinUI | 16 px | yes | none | n/a |

All verified in source at pinned commits or official docs (Sources). None of these draws `├──` connectors. Notion allows unlimited page nesting, Linear caps sub-teams at 5 levels, and Apple's HIG says no more than two levels in a sidebar (verified docs). The common rule: **the child's first glyph sits at or right of the parent's label**, and indentation does it, with lines as support.

### 2. Techniques and their evidence

- **Indent width.** Miara et al. (1983, n=86) found indentation affected comprehension (p=0.013) and suggested 2 to 4 spaces; a 2019 replication (n=22, eye tracking) found no effect, so this is weak evidence (verified, papers). At our 7.2 px mono that is 14 to 29 px (guess, conversion only). Peers sit at 16 to 24 px. Ours is 12 px, then 2 px.
- **Guides and the active guide.** Shown by default only in Bruno, Yaak and Hoppscotch; VS Code shows them on hover, but always draws the guide of the focused item's parent (verified). Our JSON tree's guides measure 1.57:1 (light); the feedback log marks them shipped before the owner's 2026-12-07 complaint. In the same tree he had called a large offset "a bit too much" (2026-11-09), so the step should stay moderate (verified, `feedback.md:11,83`).
- **Shared background (common region).** Perceptual grouping research: elements inside one region group strongly (Palmer 1992), and connected elements even more (Palmer & Rock 1994) (verified, abstracts). No tree I read tints children; B tests it.
- **Sticky parent rows.** VS Code has them on by default, up to 7 rows and 40% of the view (verified).
- **Coloured left rail per folder.** No tree found; `DESIGN.md` line 239 forbids "a colored side-border" on tree rows (verified).
- **Connectors.** Microsoft's own old guidance calls tree lines "visual clutter" (opinion, page from the Windows 7 era, updated 2021). Not used by any modern tree above.
- **Row height, chevron, folder icon.** Our 28 px row is roomier than VS Code's 22 and IntelliJ's 24; the open/closed folder icon already exists. Neither is the problem (verified).
- **Comparisons.** No published study compares guides, tints and rails for UI trees. Kobsa (2004) found Explorer's plain indented tree did well against five other tree views (verified, paper). NN/g notes that deep tiers end up "stuck at almost the same level of indentation" (verified, 2021).

### 3. Dense names and method badges

Today `MethodBadge` is given `w-auto`, so GET and DELETE differ by about 3 characters and names start 21 px apart between siblings (verified, lab). Insomnia, Hoppscotch and Yaak give the method a fixed slot; Bruno and Insomnia shorten DELETE and OPTIONS to 3 letters (verified). The candidates use a 4.6-character mono column with GET, POST, PUT, PTCH, DEL, and the full name in a tooltip; sibling names then line up exactly (lab, 0 px jag).

### 4. Deep nesting (20 levels)

![Deep chain: today, A, B, C](U3-lab/results/compare-deep.png)

Today's guides pile into a hatched block 2 px apart after level 4 (lab). VS Code never caps the indent and turns horizontal scroll off by default; Primer says to rethink the tree if more than 10 levels are common, and to start it from a deeper node before resorting to horizontal scroll; Figma users asked for a smaller indent in a 2021 forum thread with 108 likes (reported). The candidates use a tiered step: full step for levels 1 to 4, half for 5 to 8, a quarter after. At level 21 the name starts at x = 206 px in A, leaving 40 px of name at 256 px wide and 104 px at 320 (lab). So 20 levels needs C's "Focus" (hoist) or a wider sidebar; indent alone cannot do it.

### 5. Keyboard and ARIA

Today (verified, code): `role="tree"`, treeitem buttons with explicit `aria-level` and `aria-expanded`, one tab stop, arrows, Home, End, Escape. Gaps against the APG tree pattern: no type-ahead (recommended) and no `*` to expand siblings (optional; none of the 12 trees implements it). A folder's `role="group"` is a sibling of its row, not inside the treeitem. In Chromium the computed levels still match the APG shape because `aria-level` is explicit (verified, `results-ax.json`); CDP does not expose position-in-set, so I could not check "3 of 5". GitHub found it had to set the level explicitly, and VoiceOver on Mac does not announce the level of leaf rows (WebKit bug 218311) (reported). Each endpoint's name is announced as "Open GET /api/orders", so the endpoint's own name ("List") is never read (verified, `EndpointRow.tsx:459`).

### 6. Filter, focus, collapse, pinned

Filter and favourites exist already (verified, code). VS Code marks folders that contain matches while filtering (verified, docs). "Focus this folder": a VS Code request has 112 👍 and was closed as out of scope (2017); Dynalist and Workflowy zoom into a node with a breadcrumb back (verified). No public usage numbers exist for any of these (not found). With 120 endpoints grouped by tag, focus matters only for deep or long trees (guess).

### 7. Light and dark contrast

WCAG 1.4.11 asks 3:1 only for graphics "required to understand" the content, so a faint guide is fine when indentation already carries the meaning (verified, 2026-11 page). Measured against our sidebar (lab):

| Mark | Wanderer | Duelist |
|---|---|---|
| Today's guide (`border` at 50%) | 1.25:1 | 1.13:1 |
| Proposed faint guide | 1.34:1 | 1.50:1 |
| Proposed active guide | 3.12:1 | 3.12:1 |
| B's band | 1.08:1 | 1.06:1 |
| VS Code's guide colour on our sidebar | 1.85:1 (#a9a9a9) | 2.51:1 (#585858) |

VS Code's hex values do not carry over, so tokens should be relative to ours: light `--guide` foreground at 13%, `--guide-active` muted foreground at 62%; dark `--guide` border hue at 20%, `--guide-active` primary at 42%. A neutral dark active guide (foreground at 35%) also reaches 3.14:1 if a cyan line feels like a "colored side-border" (computed).

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|---|---|---|---|---|
| **A** Gutter, 16 px tiered step, fixed method column, faint guides, active guide | Child starts 25 to 33 px right of the parent's chevron, at or up to 8 px left of its name; no jag | about 1 day: `FolderRow`, `EndpointRow`, `MethodBadge`, 2 tokens (guess) | Less name width at depth 5+; abbreviated methods | none; active guide must stay neutral or tint-like (DESIGN.md) |
| **B** A's geometry, band behind top-level folder contents, hairline edges, active edge | Strong grouping at the first level | A + half a day (guess) | Band at 1.06:1 barely shows in dark; edge reads as a side-border | active edge conflicts with "never a colored side-border" |
| **C** A + pinned parent rows + Focus with breadcrumb | Keeps the path visible while scrolling; handles 20 levels | A + 1 to 2 days (guess) | Pinned rows cover rows; one more hover control | Focus button is hover-revealed, against "no hover-icon clutter" unless moved to the context menu |
| Coloured rail per folder | Colour per group | small | Colours mean nothing; noisy | DESIGN.md line 239 |
| Darker guides only | Cheapest | an hour | Guides alone did not settle the JSON tree complaint | none |

## Recommendation and the cheapest test to prove it

Build **A** (verdict per technique: gutter, 16 px step without the depth-3 cap, fixed method column: **high**; faint always-on guides plus active guide: **high**; pinned parents, focus with breadcrumb: **medium**; band: **medium-low**; folder icon, row height, chevron size, connectors, coloured rail: **low**). Ship it behind an off-by-default "New tree layout" switch first, per the owner's rule for new looks. Also remove the 24 px invisible drag handle from the row's width (make it an overlay), which frees width at depth (verified that it is invisible until hover and editor-only; guess that dragging still works from an overlay).

1. **Five minutes, no code:** the owner opens `U3-lab/demo.html`, switches between today, A, B and C, light and dark. Kill A if he still needs the cursor as a ruler to tell inside from outside.
2. **One day:** A behind the switch, used on his real synced project for a day. Guard it with one Playwright check that cannot flake: for every open folder, its first child's first glyph x ≥ the folder name's x − 2 px.
3. Only if long folders still lose their place: add C's pinned rows.

## What I could not find out

- Indent pixels for Postman, Notion, Linear, Figma, Finder, Windows 11, Apidog; Postman's method badge width (no docs, closed source).
- Any usage data for focus, pinned or collapse-others.
- What NVDA, JAWS or VoiceOver actually say for today's tree (no screen reader here); position-in-set from Chromium.
- The real depth of the owner's projects, and React render cost of sticky rows at 1,000 rows (lab is plain DOM).

## Sources (link, date, what it was used for)

All read 2026-12-17. GitHub sources are pinned to the commit read that day.

| Source | Date | Used for |
|---|---|---|
| Repo: `FolderRow.tsx:363,387-389,563-564`, `EndpointRow.tsx:341,354,459`, `MethodBadge.tsx:28`, `FolderTreePanel.tsx:302-361,745-771`, `JsonTreeNode.tsx:430`, `DESIGN.md:239,247`, `docs/product/feedback.md:11,83`, `priorities.md:19` | main 61f06a5 | today's tree, rules, owner quote |
| [VS Code listService.ts](https://github.com/microsoft/vscode/blob/3891537b021d5c6a59756f56890455883d341398/src/vs/platform/list/browser/listService.ts#L1408-L1430), [abstractTree.ts](https://github.com/microsoft/vscode/blob/3891537b021d5c6a59756f56890455883d341398/src/vs/base/browser/ui/tree/abstractTree.ts#L392-L451), [tree.css](https://github.com/microsoft/vscode/blob/3891537b021d5c6a59756f56890455883d341398/src/vs/base/browser/ui/tree/media/tree.css#L16-L68), [listColors.ts](https://github.com/microsoft/vscode/blob/3891537b021d5c6a59756f56890455883d341398/src/vs/platform/theme/common/colors/listColors.ts#L130-L136) | HEAD 2026-12 | indent, guides, active guide, sticky, colours |
| [VS Code UI docs](https://code.visualstudio.com/docs/getstarted/userinterface), [v1.85 notes](https://code.visualstudio.com/updates/v1_85) | 2023-11, current | sticky, filter badges |
| [Primer TreeView.module.css](https://github.com/primer/react/blob/4520264f893c9d533dfab531908af7347c55c642/packages/react/src/TreeView/TreeView.module.css#L44-L81), [guidelines](https://primer.style/product/components/tree-view/guidelines) | current | 8 px, hover guides, 10-level advice |
| [DevTools treeoutline.css](https://github.com/ChromeDevTools/devtools-frontend/blob/aa1a45eac6d0ee7d4d013fa65972103c21fd5bbd/front_end/ui/legacy/treeoutline.css#L80-L163) | current | 12 px, single guide |
| [Bruno row](https://github.com/usebruno/bruno/blob/9eb68fe66b48219cd62e53f55a3f98015cb211a4/packages/bruno-app/src/components/Sidebar/Collections/Collection/CollectionItem/CollectionItemRow/index.jsx#L805-L857), [RequestMethod](https://github.com/usebruno/bruno/blob/9eb68fe66b48219cd62e53f55a3f98015cb211a4/packages/bruno-app/src/components/Sidebar/Collections/Collection/CollectionItem/RequestMethod/index.js#L11-L17) | current | indent, guides, method |
| [Insomnia request-node](https://github.com/Kong/insomnia/blob/eeaded6f41cbdc6456367e3d3b2e20263ddc1371/packages/insomnia/src/ui/components/sidebar/project-navigation-sidebar/request-node.tsx#L194-L314), [method-tag](https://github.com/Kong/insomnia/blob/eeaded6f41cbdc6456367e3d3b2e20263ddc1371/packages/insomnia/src/ui/components/tags/method-tag.tsx#L38-L60) | current | spacer, fixed badge |
| [Hoppscotch TreeBranch](https://github.com/hoppscotch/ui/blob/3a8a2c1183c22692decc7d07c051e75dec376309/src/components/smart/TreeBranch.vue#L16-L27), [Request.vue](https://github.com/hoppscotch/hoppscotch/blob/f690151d3f262c97305f87ddf141c6c39699b21e/packages/hoppscotch-common/src/components/collections/Request.vue#L25-L66) | current | bar guide, method slot |
| [Yaak TreeIndentGuide](https://github.com/mountain-loop/yaak/blob/68523ada7f5529f2b8bc5d70ea8c9d831cb3e9a1/packages/ui/src/components/tree/TreeIndentGuide.tsx#L15-L30), [HttpMethodTag](https://github.com/mountain-loop/yaak/blob/68523ada7f5529f2b8bc5d70ea8c9d831cb3e9a1/packages/ui/src/components/tags/HttpMethodTag.tsx#L13-L86) | current | guides, 4-char method |
| [IntelliJ ClassicPainter](https://github.com/JetBrains/intellij-community/blob/b39994600452054b00cdb79f76e4ffc8969d8186/platform/ui.tree/src/com/intellij/ui/tree/ui/ClassicPainter.java#L36-L117), [UISettingsState](https://github.com/JetBrains/intellij-community/blob/b39994600452054b00cdb79f76e4ffc8969d8186/platform/editor-ui-api/src/com/intellij/ide/ui/UISettingsState.kt#L139-L140) | current | 18 px, guides off |
| [Fluent 2 tree](https://fluent2.microsoft.design/components/web/react/core/tree/usage), [Spectrum S2 TreeView](https://github.com/adobe/react-spectrum/blob/1f14b1aa861b0450fb4b8cba40021249d18d1e0f/packages/@react-spectrum/s2/src/TreeView.tsx#L215-L218), [Carbon](https://github.com/carbon-design-system/carbon/blob/86f0d23392d6f9fc635f9d99ec4d82ed65e66805/packages/styles/scss/components/treeview/_treeview.scss#L129-L135), [WinUI](https://github.com/microsoft/microsoft-ui-xaml/blob/32788e80db681b12c12727128afaf9a9f3be588b/controls/dev/TreeView/TreeViewItem.cpp#L541-L551) | current | indent, gutter |
| [Apple HIG sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars), [Win32 tree guidance](https://learn.microsoft.com/en-ie/Windows/Win32/uxguide/ctrl-tree-views), [Linear sub-teams](https://linear.app/changelog/2026-04-09-multi-level-sub-teams), [Notion sidebar](https://www.notion.com/help/navigate-with-the-sidebar) | current; 2021-06-04 (Windows 7 era); 2026-04-09; current | depth limits, "clutter" |
| [Miara 1983](https://www.cs.umd.edu/~ben/papers/Miara1983Program.pdf), [Bauer 2019](https://www.infosun.fim.uni-passau.de/publications/docs/Bauer19.pdf), [Palmer 1992](https://pubmed.ncbi.nlm.nih.gov/1516361/), [Palmer & Rock 1994](https://link.springer.com/content/pdf/10.3758/BF03200760.pdf), [Kobsa 2004](https://ics.uci.edu/~kobsa/papers/2004-InfoVis-kobsa.pdf) | 1983 to 2019 (old) | indent research, grouping |
| [NN/g local navigation](https://www.nngroup.com/articles/local-navigation/), [Figma forum](https://forum.figma.com/suggest-a-feature-11/launched-horizontal-scroll-the-layers-panel-31277/index2.html), [Figma blog](https://www.figma.com/blog/version-control-three-ways-figma-explored-horizontal-scrolling/) | 2021-07-04; 2021-02-05; undated | deep nesting |
| [APG tree](https://w3.org/WAI/ARIA/apg/patterns/treeview), [MDN aria-level](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Attributes/aria-level), [GitHub blog](https://github.blog/engineering/user-experience/considerations-for-making-a-tree-view-component-accessible/), [WebKit 218311](https://bugs.webkit.org/show_bug.cgi?id=218311), [WCAG 1.4.11](https://w3.org/WAI/WCAG22/Understanding/non-text-contrast) | current; 2025-05-12; 2025-01-28; 2023-04-11; 2026-11-16 | keyboard, ARIA, contrast |
| [VS Code #28905](https://github.com/microsoft/vscode/issues/28905), [#119746](https://github.com/microsoft/vscode/issues/119746), [Dynalist zoom](https://help.dynalist.io/article/56-zoom-in-a-list) | 2017; 2021; 2020-12-12 | focus/hoist demand |
| `U3-lab/results/*.json`, `*.png` | 2026-12-17 | all measured numbers |
