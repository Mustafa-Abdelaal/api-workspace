# U2 Reading a big JSON response at a glance

Researched and tested 2026-12-17. Labels: **verified** (I opened the primary source, read the code, or measured it in [`U2-lab/`](U2-lab/README.md)), **reported** (secondary source, or a primary I could not open), **guess**. Source ages are counted back from 2026-12-17. The detailed per-tool survey is in [`U2-lab/viewers.md`](U2-lab/viewers.md); this report keeps the conclusions.

## Answer in five lines

1. **The owner's problem is "where am I", not "what colour is this".** Removing indentation slows reading by 113–179% in controlled studies [S15, S16], but no study shows that guide colour, indent width or syntax colour change comprehension [S18, S19]. The evidence that does exist favours keeping the parents in view while you read [S21]. So the fix is: **sticky parent lines, a path bar with Copy path, and Fold to level 1/2/3**. Firefox, Yaak, Hoppscotch and VS Code all added a path display between 2024 and 2026 [S5, S7, S8, S9].
2. **Build it on a flat row list in a virtual window.** In the lab, today's tree builds 202,526 DOM elements and freezes for 1.0 s on "Expand all" at 385 KB, and 805,436 elements and 4.2 s at 1.5 MB. A flat list stays at 650 elements and 33 ms at every size. That is the measurement the backlog asks for before a virtual list, under CLAUDE.md Rule 9. Verified [S1, lab].
3. **No tool marks contract problems inside the response tree.** I checked API clients, editors and contract testers and found only lists of problems or squiggles in text [S31–S33]. Postboy can be first, but its drift check would need to report extra fields, which it does not today. Verified [S4].
4. **A table for a list of records is rare and worth it later.** Only Postman's Preview and Datasette show an array of objects as a table [S11, S14]. It suits Laravel `data` lists best, and it is the largest build.
5. **Recommendation: ship design A (conservative), then the contract overlay from design B; hold design C.** Cheapest test: one hour with the owner and the clickable sketches below, using three timed tasks that kill A if he still reaches for the mouse to find his place.

## What I found

### 1. How others show a big response

Full table and sources: [`U2-lab/viewers.md`](U2-lab/viewers.md). The short version:

| Need | Who has it (Dec 2026) | Verified? |
|:--|:--|:--|
| See the current path while scrolling | Firefox 154 (bottom breadcrumb, 2026-08-18) [S5], Yaak 2026.8.0 (top-right breadcrumb, 2026-09-17) [S7], Hoppscotch (bottom outline bar) [S8], VS Code (breadcrumbs, and sticky scroll on by default since 1.87, 2024-02-28) [S9] | Firefox and Hoppscotch verified; Yaak reported |
| Copy a node's path | Chrome "Copy property path" [S10], jless, fx [S13], JSON Crack, VS Code 1.108 [S9]. **None of the five API clients** | Verified, except VS Code 1.108 reported |
| Fold to a level | VS Code "Fold Level 1–7" [S9], fx keys 1–9 [S13] | Verified |
| Count on a folded node | Firefox `(N)`, Hoppscotch `(N fields)`, jless `(3)`, JSON Crack `{N keys}` | Verified |
| Table for an array of objects | Postman Preview ("display as tables") [S11], Datasette [S14] | Verified |
| Filter | JSONPath in Postman, Insomnia, Bruno, Yaak; jq in Hoppscotch since 2026.1.0 [S8]; substring in Firefox [S6]; full JavaScript in fx [S13] | Verified |
| Contract overlay in the tree | **Nobody** (question 7) | Verified as far as I could look |

Screenshots of others: [Yaak breadcrumbs](https://assets.yaak.app/uploads/yaak-breadcrumbs-pink-arrow-FdPqJ_1360x1157.png), [Postman filter](https://assets.postman.com/postman-docs/v11/response-pane-filter-v11-35-4.jpg), [Chrome Preview](https://developer.chrome.com/static/docs/devtools/network/reference/image/the-preview-tab.png), [Datasette table](https://latest.datasette.io/fixtures/facetable?_facet_array=tags).

### 2. Techniques: which have evidence, and my verdict

"Evidence" means a controlled study or a clear signal from users. Most of these have neither. Value is for Postboy's users reading a 50-order Laravel list.

| Technique | Evidence | Verdict |
|:--|:--|:--|
| Sticky header with the parent lines | Fisheye code view that keeps enclosing lines visible: 18% faster on one navigation task and 51% faster on another, and preferred by users (N=16) [S21]. On by default in VS Code since Feb 2024 [S9] | **High** |
| Path bar (breadcrumb) with Copy path | Breadcrumbs alone saved no time in web studies and helped mainly users told about them (N=45, N=39) [S23, S24]. Four tools added one in 2024–2026; copy path also feeds "Use as variable" | **High**, as a pair with the sticky header |
| Collapse-by-depth buttons (1, 2, 3, All) | No study. VS Code and fx have it; Firefox only collapses all | **High**: cheap, and lets the owner see the shape before the detail |
| Highlight the node's parent chain | No study. VS Code lights only the innermost guide [S9] | **Medium**: works only while pointing or with keyboard focus; the sticky header does the main job |
| Table view for arrays of objects | No study for JSON. An indented tree was as good as or better than every other hierarchy view tested (N=47) [S22], so the table adds a new reading, not a better tree | **Medium now, high for list endpoints later** (question 3) |
| Count on folded nodes (`{…} 11`) | No study; most tools show one | **Medium**: helpful, but the owner asked on 2026-11-09 to "omit keywords like (items)" [S2]. A bare muted number, no word, needs his yes |
| Mini-outline of the array's items | No study. Hoppscotch's bar lists siblings per segment [S8] | **Medium** as a list of `data` items (design B); **low** as a pixel minimap |
| Indent guides with depth colours | None for comprehension. VS Code's bracket-colour extension had 6M+ installs before it went native in 2021 [S25]; Zed called rainbow brackets its most requested feature in 2025 [S26]. Demand, not proof | **Low**: and it spends extra hues against DESIGN.md's Rarity Rule [S3] |
| Peek of a folded value | No study. Only JSON Crack's node dialog is close | **Low**: it is hover-driven, the very mouse habit the owner wants to drop |
| Bracket matching | No study. Insomnia turns it off in its response pane [S12] | **Low** in the tree (brackets are folded and guided); **medium** in Raw |
| Row banding | No study found | **Low**: fights the guides and the hover highlight (guess) |
| Key-column alignment | No study found; none of the 15 viewers does it | **Low**: long keys push every value right (guess) |

### 3. Arrays of objects: table or tree

- **Who switches, and how.** Postman shows JSON "as tables" in its Preview tab, a separate tab from Pretty (verified [S11]). Datasette is tables by design (verified [S14]). No other surveyed tool has a table for JSON. Insomnia and Yaak have table viewers only for CSV bodies (verified [S12, S7]).
- **What a good table needs** (my sketch, design C): columns in contract order, extra fields last and marked; nested objects and arrays as `{4}` / `[3]` chips with a short preview; a row expands in place to show its nested parts, with arrays as sub-tables; the header shows the contract type (`total number`); a sticky header row and row numbers.
- **When to switch.** Offer the table on an array where at least two objects share most of their keys (guess at the threshold), behind a Tree | Table switch next to Pretty | Raw, remembered per tab the way folds already are. Never switch automatically for mixed arrays.
- **Rule 13** ("JSON is never the only view") is met by both: the tree is already a readable view, and the table is a second one [S3].

### 4. Search and filter without a scripting engine

- Today Postboy has search with a match count and an "Only matches" toggle (verified [S1]). That is already the Firefox model: substring on key and value, ancestors kept (verified [S6]).
- **A view filter is not an assertion**, so 00-context's "no programmable assertion language" does not forbid one [S3]. It does forbid anything that becomes a script.
- **How others keep it safe:**
  - JSONPath as RFC 9535 defines it bans `eval` and tells implementers to watch for exponential work and stack overflow with `..` (reported [S30]).
  - Insomnia and Bruno run jsonpath-plus with its "safe" evaluator (verified [S12]).
  - Yaak moved filtering into its own Rust interpreter, capped at 20,000,000 steps and depth 180 (verified [S7]).
  - Hoppscotch runs real jq compiled to WASM (verified [S8]). jq is a full programming language, so I count it as breaking our rule (guess on how the owner would read it).
  - fx runs full JavaScript with a 2-second watchdog (verified [S13]). That is the model to avoid.
- **Fit for Postboy:**
  1. First, make the path bar a filter: clicking a segment shows only that subtree (Yaak's click-to-filter).
  2. Later, if asked, add a JSONPath subset: names, indexes, `[*]`, `..` and simple comparisons. Give it a node budget, and no functions or regex.

### 5. Colour and type cues

- **Today's colours pass.** I measured contrast on the card surface (verified, [`contrast.mjs`](U2-lab/contrast.mjs)):
  - Wanderer: string 7.1:1, number 6.7:1, boolean 4.9:1, null 10.1:1.
  - Duelist: string 10.3:1, number 7.0:1, boolean 11.7:1, null 6.9:1.
  - All pass WCAG 2.2 AA at 4.5:1 [S29].
- **The weak pair is string green against boolean yellow.** Under simulated protanopia their OKLab distance drops from 0.19 to 0.06–0.07, which is nearly the same colour. This is my calculation with the Machado 2009 matrices (reported). It does not break WCAG 1.4.1 (colour must not be the only cue), because types are already marked by syntax: quotes, `true`/`false`, `null`, digits.
- **Type badges on rows add noise for little gain** (guess). No surveyed tool puts them on rows. Firefox shows type icons in its breadcrumb (verified [S6]), so the path bar is the place for a type word (sketch A shows `number`).
- **Contract marks must carry a glyph and words**, never colour alone: ✕ missing, ≠ wrong type, ∉ not allowed, ∅ null, + extra.
- **If depth colours are ever wanted**, use Okabe–Ito: `#0072B2 #D55E00 #009E73 #CC79A7 #E69F00 #56B4E9` (verified [S28]). In dark mode, swap the darkest blue for `#56B4E9` and add `#F0E442`, which is what the sketch does.

### 6. Large responses

Measured in headless Chromium 158 on the fixtures in the lab (verified; tables in [`U2-lab/README.md`](U2-lab/README.md)):

| Body | Today's tree, expand all | Flat list, expand all | Today's tree, DOM after | Flat list, DOM |
|:--|--:|--:|--:|--:|
| 41 KB | 41 ms | 33 ms | 21,480 | 650 |
| 385 KB | 1,023 ms | 33 ms | 202,526 | 650 |
| 1.5 MB | 4,181 ms | 33 ms | 805,436 | 650 |
| 15 MB | not run | 82 ms | — | 650 |

- **Parsing is cheap; painting is not.** `JSON.parse` takes 3.4 ms at 1.5 MB and 38 ms at 15 MB on the main thread (verified, lab). Today's 300 KB "Show full response anyway" gate exists because of rows, not parsing [S1].
- **Worker:** at 15 MB a worker that decodes, parses and flattens into typed arrays takes 116 ms, and the main thread never stalls more than 6.5 ms. Sending the parsed object back instead costs 743 ms of structured clone (verified, lab; matches Surma's 2019 advice to transfer buffers [S36]). Worth it only above about 5 MB (guess at the line).
- **Libraries:** TanStack Virtual 3.15.3 was enough in the lab. None of the React JSON viewer packages I checked mention virtualization (verified, [`viewers.md`](U2-lab/viewers.md)). Postboy keeps its own tree and puts a virtual list under it.
- **Big integers:** Laravel IDs above 2^53 are probably rare in this stack (guess), but plain `JSON.parse` silently changes `9007199254740993` to `9007199254740992` (verified, lab). A reviver reading `context.source` returns the exact text, in Chromium since 114 and so in Electron 45 (verified in Chromium 158; Electron reported [S34, S35]). The reviver costs about 7× the plain parse, so run it only when the body has a digit run of 16 or more (guess). Show the exact text, and keep it when copying a value.

### 7. The contract overlay

- **Nobody does it in the tree** (verified as far as I could look):
  - Apidog lists problems as sentences like `$.data.id should be integer` [S31].
  - Postman shows a warning icon and a list [S32].
  - Prism, Schemathesis and Dredd print text [S37].
  - Only text editors mark inline, as squiggles: VS Code, Monaco, Oxygen [S33].
- **Postboy's pieces:** `driftValidator.ts` already reports `missing_required`, `type_mismatch`, `nullable_violation` and `enum_breach` with keys like `data[3].total`, which match the tree's paths (verified [S4]). Two gaps:
  - It has **no "extra field" case**.
  - A root array is keyed `(root)[0]` while the tree uses `[0]`.
  - JSON Schema itself reports a missing field at the parent and an extra one only under `additionalProperties: false`, so the tree has to compare keys itself (reported).
- **Sketch** (design B and C screenshots):
  - A missing field is a muted ghost row in contract order, with "✕ missing, contract says required string".
  - A wrong type gets a wavy underline and "≠ string, contract says number".
  - An extra field gets a dashed underline and "+ not in contract", kept quieter because extra fields are allowed.
  - A folded node says "1 contract problem inside", and the response header counts all of them.
- **Rule tension:** DESIGN.md spends expression "never on decorating the JSON a user is trying to read" [S3]. The overlay decorates only rows that disagree with the contract, so it is arguable. It is the owner's call.

### 8. Evidence on reading

- **Indentation matters a lot.**
  - Without indentation, readers took 113% longer and made errors on 17% of tasks against 3%, and the gap grew with nesting (N=27, 2024) [S15].
  - An earlier study measured 179% longer (N=20, 2023) [S16].
  - The 1983 study found 2–4 spaces best for comprehension (N=86) [S17].
- **Indent width does not matter** within normal ranges in eye tracking (N=22, 2019) [S18]. Today's 17 px step is fine.
- **Syntax colour** showed no measurable effect in a 390-person study (2018) [S19]. A small study saw a speed gain that shrank with experience (N=10, 2015) [S20].
- **Rainbow brackets and coloured guides** have no controlled study I could find, only demand [S25, S26].
- **Context-keeping** has the best evidence:
  - The fisheye code view above [S21] and Furnas's degree-of-interest work [S39].
  - Code is read less linearly than prose, and experts read it least linearly of all, so readers jump around and need their place kept (2015) [S27].
- **Plain indented trees hold up:** Windows-Explorer-style trees matched or beat every other hierarchy visualization tested (N=47, 2004) [S22].
- **Monospace choice and line spacing for JSON:** nothing credible found.

## The three designs

Clickable sketches: open [`U2-lab/prototypes/index.html`](U2-lab/prototypes/index.html) from disk, and add `?design=A`, `B`, `C` or `NOW` and `&theme=dark`. All use the same 50 orders with six planted contract problems.

**Today, for comparison** ([light](U2-lab/shots/now-light.png), [dark](U2-lab/shots/now-dark.png)): fully open under 100 KB. Midway down there is no way to tell which order a `tax` row belongs to.

**A. Conservative** ([light](U2-lab/shots/a-conservative-light.png), [dark](U2-lab/shots/a-conservative-dark.png)). Today's tree, plus:
- Up to five **sticky parent lines** at the top, which show array indexes (`[17] {`) and jump when clicked.
- A **path bar** at the bottom: `$ › data › [17] › items › [1] › tax › rate`, the type, and **Copy path**.
- **Fold to 1 / 2 / 3 / All**.
- The guides of the focused row's parents in the accent colour.
- A bare muted count after a folded `{…}` (needs the owner's yes).

Rows stay raw JSON as he asked on 2026-11-09. Indexes appear only in the sticky lines and the path.

**B. Bold** ([light](U2-lab/shots/b-bold-light.png), [dark](U2-lab/shots/b-bold-dark.png)). A, plus:
- A left **rail listing every order** by its number and status, with problem counts, which jumps on click.
- **Depth-coloured guides** in Okabe–Ito.
- The **contract overlay** in the tree.
- A **peek** of a folded node on hover.

**C. Table-first** ([light](U2-lab/shots/c-table-first-light.png), [dark](U2-lab/shots/c-table-first-dark.png)):
- `data` opens as a **table**, one row per order, with columns in contract order and the contract type in each header.
- Nested objects are chips; a row expands to show customer, address and an items sub-table.
- The contract overlay works on cells: `≠ string` on `total`, `✕ missing` on `currency`.
- Tree | Table switch. `links` and `meta` stay as tree rows.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| A. Conservative | Place always visible, copy path, shape-first folding; works at any size on the flat list | About a week: flat model and virtual list, sticky lines, path bar, fold buttons (guess) | Low. The keyboard model must be re-done on the flat list | None. The virtual list is backed by the measurement the backlog asks for under Rule 9 |
| B. Bold | A, plus jump between orders, contract problems where they are | A plus about a week; validator needs extra-field detection (guess) | Medium: busier screen; the overlay needs the contract linked | Strains DESIGN.md "never decorating the JSON" and the Rarity Rule (depth colours) |
| C. Table-first | Scan 50 orders like a spreadsheet; spot odd values down a column | Largest: table, chips, row expansion, overlay on cells (guess: two weeks) | Medium: wide tables scroll sideways; mixed arrays fall back to the tree | None (Rule 13 met) |
| Do nothing more | — | — | The owner's third complaint | — |
| Adopt a JSON viewer library | Saves the tree work | Low to medium | None I checked mentions virtualization; @textea/json-viewer 4.0.1 declares React 17 and 18 only | Owner taste rules (raw rows, own look); likely a new dependency to justify |
| jq-style filter (Hoppscotch) | Powerful querying | Low (WASM) | A query language inside a dev tool | **00-context: no scripting engine** (it is a programming language) |

## Recommendation and the cheapest test to prove it

**Ship A. Add B's contract overlay as the next step. Leave B's depth colours, rail and peek, and all of C, until A is in use.**
- A answers the owner's words directly: structure at a glance and no mouse ruler.
- It has the only evidence-backed mechanism: keeping context visible.
- It also fixes the large-body freezes.

The contract overlay is where Postboy can be first, and it reuses the drift check.

**Cheapest test (1 hour, no product code).** Give the owner the sketch page, with `NOW` first, then `A`, `B` and `C`. Ask him to do three tasks in each and time them:
1. "Which order is the highlighted `tax.rate` in?"
2. "Find the order with the missing currency."
3. "Copy the path of the second item's tax rate."

Kill A if he still scrolls up or traces with the mouse to answer task 1. Keep B's overlay if task 2 takes under 10 seconds with it and much longer without it. Pick between B and C by which he chooses for task 2.

**Next test (1 day, behind a flag).**
- Swap `JsonTreeNode`'s rendering for a flat row array plus TanStack Virtual for bodies over 100 KB only.
- Add Fold to 1/2/3 and the path bar on top.
- Re-run [`bench/run-bench.mjs`](U2-lab/bench/run-bench.mjs) inside Electron 45.

It passes if "Expand all" at 1.5 MB stays under 100 ms and arrow-key navigation still works. It fails if keyboard focus or fold memory per tab cannot be kept.

## What I could not find out

- **No study measures sticky headers, breadcrumbs or folding for JSON specifically.** The evidence comes from code and web navigation. The one-hour test above is the closest thing to proof for our users.
- **Electron 45 was not run.** All timings come from headless Chromium 158 on a 4-core Linux container. Absolute numbers on the owner's laptop will differ.
- **Yaak's breadcrumb release date** comes from its changelog as read by a helper (reported). VS Code 1.108 "Copy Breadcrumbs Path" is also reported.
- **Whether GitHub shows sticky lines for JSON** is unknown. GitHub staff described a sticky first line in its code view in 2023 [S38], but no source says whether it applies to JSON files.
- **Paul Tol's palette hex values** were not verified, so I used only Okabe–Ito.
- **How often Laravel responses carry integers above 2^53** in the owner's APIs is unknown. I did not check his databases.

## Sources

| ID | Source | Date (age) | Used for |
|:--|:--|:--|:--|
| S1 | Postboy `frontend/src/features/request/components/JsonTreeNode.tsx`, `ResponseBodyView.tsx` (this repo) | read 2026-12-17 | Current tree, 100 KB / 300 KB gates, search |
| S2 | `docs/product/feedback.md`, `owner-preferences.md` #38, `backlog.md` UX-response-structure-readability | 2026-11-09, 2026-12-07 | Owner's words |
| S3 | `CLAUDE.md` Rules 9 and 13, `DESIGN.md`, `docs/research/00-context.md` | read 2026-12-17 | Rules each option is checked against |
| S4 | `frontend/src/lib/driftValidator.ts`, `hooks/useDriftValidation.ts` | read 2026-12-17 | Drift kinds, no extra-field case, path format |
| S5 | [Firefox 154 for developers](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/154), bug 1850288 | 2026-08-18 (4 mo) | JSON viewer breadcrumb |
| S6 | [Firefox JSON viewer docs](https://firefox-source-docs.mozilla.org/devtools-user/json_viewer/index.html) and `devtools/client/jsonview` source | source 2026-12-17 | Filter, length bubble, 100 KB auto-open, type icons |
| S7 | [Yaak changelog 2026.8.0](https://yaak.app/changelog/2026.8.0) and [source](https://github.com/mountain-loop/yaak) (`crates/yaak-filter`) | 2026-09-17 (3 mo); source 2026-12-17 | Breadcrumbs, filter caps, 2 MB gate |
| S8 | [Hoppscotch changelog](https://docs.hoppscotch.io/documentation/changelog.md) and [source](https://github.com/hoppscotch/hoppscotch) | 2026-01-20 (11 mo) | jq replaces JSONPath; outline bar; fold counts |
| S9 | [VS Code JSON](https://code.visualstudio.com/docs/languages/json), [breadcrumbs](https://code.visualstudio.com/docs/editing/editingevolved#_breadcrumbs), source `folding`, `stickyScroll` | 1.87 2024-02-28 (34 mo); 1.108 2026-01-08 (11 mo) | Sticky scroll default, Fold Level, Copy Breadcrumbs Path |
| S10 | [Chrome DevTools Network reference](https://developer.chrome.com/docs/devtools/network/reference) and `ObjectPropertiesSection.ts` | docs 2024-07-16; source 2026-12-17 | Copy property path, buckets, 10,000 limits |
| S11 | [Postman responses docs](https://learning.postman.com/v11/docs/use/send-requests/response-data/responses.md) | undated, v11/v12 | Preview as tables, JSONPath filter |
| S12 | [Insomnia](https://github.com/Kong/insomnia) and [Bruno](https://github.com/usebruno/bruno) source | 2026-12-17 | jsonpath-plus, size gates, no bracket matching in response |
| S13 | [jless](https://jless.io/user-guide), [fx releases](https://github.com/antonmedv/fx/releases) and source | 2023-07-16; 2026-11-20 | Copy path keys, fold to level, JS filter watchdog |
| S14 | [Datasette demo](https://latest.datasette.io/fixtures/facetable?_facet_array=tags), [datasette-pretty-json](https://datasette.io/plugins/datasette-pretty-json) | 1.0a49, 2026-12-15 | Table of records |
| S15 | Hanenberg, Morzeck, Gruhn, [EMSE 29(5):134](https://link.springer.com/article/10.1007/s10664-024-10531-y) | 2024 (2 yr) | Indentation +113% time, 17% vs 3% errors |
| S16 | Morzeck et al., [ICSOFT 2023](https://scitepress.org/publishedPapers/2023/120875/pdf/index.html) | 2023 (3 yr) | Indentation +179% time |
| S17 | Miara et al., [CACM](https://www.cs.umd.edu/~ben/papers/Miara1983Program.pdf) | 1983 | 2–4 spaces best |
| S18 | Bauer et al., [ICPC 2019](https://www.infosun.fim.uni-passau.de/publications/docs/Bauer19.pdf) | 2019 (7 yr) | Width has no effect (eye tracking) |
| S19 | Hannebauer et al., [EMSE 2018](https://unpaywall.org/10.1007%2FS10664-017-9579-0) | 2018 (8 yr) | Syntax colour: no evidence of effect |
| S20 | Sarkar, [PPIG 2015](https://www.ppig.org/papers/2015-ppig-26th-sarkar1/) | 2015 | Small colour gain, shrinks with experience |
| S21 | Jakobsen & Hornbæk, [CHI 2006](https://hjemmesider.diku.dk/~kash/papers/CHI2006_jakobsen.pdf) | 2006 | Fisheye context: faster, preferred |
| S22 | Kobsa, [InfoVis 2004](https://ics.uci.edu/~kobsa/papers/2004-InfoVis-kobsa.pdf) | 2004 | Indented tree as good as or better than other views |
| S23 | Rogers & Chaparro, [breadcrumb usage](https://www.researchgate.net/publication/241762295_Breadcrumb_Navigation_Further_Investigation_of_Usage) | 2003 | Breadcrumbs: no time gain |
| S24 | Hull, [training and breadcrumbs](https://researchinuserexperience.wordpress.com/2004/02/12/influence-of-training-and-exposure-on-the-usage-of-breadcrumb-navigation/) | 2004 (reported) | Only trained users benefit |
| S25 | [VS Code: bracket pair colorization](https://code.visualstudio.com/blogs/2021/09/29/bracket-pair-colorization) | 2021-09-29 (5 yr) | Install counts, no usability data |
| S26 | [Zed: rainbow brackets](https://zed.dev/blog/rainbow-brackets) | 2025-12-03 (1 yr) | Most requested feature |
| S27 | Busjahn et al., [ICPC 2015](https://huang.isis.vanderbilt.edu/cs8395-f23/paper/linear-order-eye.pdf) | 2015 | Experts read code non-linearly |
| S28 | Wong, [Nature Methods 8:441](https://nature.berkeley.edu/garbelottoat/wp-content/uploads/nmeth.1618.pdf-WT.pdf) | 2011 | Okabe–Ito palette |
| S29 | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | 2023, updated 2024 | 1.4.1, 1.4.3, 1.4.11 |
| S30 | [JSONPath draft (RFC 9535 text)](https://raw.githubusercontent.com/ietf-wg-jsonpath/draft-ietf-jsonpath-base/main/draft-ietf-jsonpath-base.md) | RFC Feb 2024 (reported) | No eval, security notes |
| S31 | [Apidog: validating responses](https://docs.apidog.com/validating-responses-541768m0) | undated | Problems as JSONPath sentences |
| S32 | [Postman: request and response validation](https://blog.postman.com/request-and-response-validation-in-postman/) | undated (reported) | Warning icon and list |
| S33 | [Oxygen JSON validation marks](https://www.oxygenxml.com/doc/ug-editor/topics/json-marking-validation-errors.html), [Monaco diagnostics](https://microsoft.github.io/monaco-editor/typedoc/interfaces/json.DiagnosticsOptions.html) | undated | Inline marks exist only in text editors |
| S34 | [MDN compatibility data for JSON](https://raw.githubusercontent.com/mdn/browser-compat-data/main/javascript/builtins/JSON.json), [TC39 finished proposals](https://raw.githubusercontent.com/tc39/proposals/main/finished-proposals.md) | read 2026-12-17 | `context.source`, `JSON.rawJSON` since Chrome 114 |
| S35 | [Electron release schedule](https://releases.electronjs.org/schedule) | Electron 45, 2026-10-20 (2 mo) | Chromium 156 in Electron 45 |
| S36 | Surma, [Is postMessage slow?](https://surma.dev/things/is-postmessage-slow/) | 2019-07-15 | Transfer buffers, don't clone |
| S37 | [Prism validation proxy](https://github.com/stoplightio/prism/blob/main/docs/guides/03-validation-proxy.md), [Schemathesis conformance](https://schemathesis.readthedocs.io/en/stable/guides/schema-conformance/), [Dredd](https://dredd.org/en/latest/how-it-works.html) | read 2026-12-17 | Contract testers print text |
| S38 | [GitHub community discussion #48301](https://github.com/orgs/community/discussions/48301) | 2023-02-26 | Sticky first line in code view |
| S39 | Furnas, [Generalized fisheye views](https://pages.cpsc.ucalgary.ca/~saul/581/exer.eps/4furnas86.pdf) | 1986 | Degree-of-interest context |
| Lab | [`U2-lab/`](U2-lab/README.md): fixtures, benchmarks, contrast script, sketches | 2026-12-17 | Every "verified, lab" claim |
