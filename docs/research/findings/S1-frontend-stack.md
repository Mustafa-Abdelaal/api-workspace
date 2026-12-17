# S1 Should any piece of the frontend stack change

Second pass, researched 2026-12-17; repo read at `5f1a302` (2026-12-17). It replaces the first pass of 2026-12-16, which is still in git history. Labels: **verified** (I read the primary source or ran it), **reported** (a source says so; not reproduced), **guess** (my judgment). The lab is in `S1-lab/`: scripts and raw results from headless Chromium 158, and from Oxlint 1.98 and Biome 2.6 over `frontend/src`. Real timings of this frontend (tsc, ESLint, Vitest, bundle) are still missing, because they need the packages in `frontend/package.json` installed. That needs the owner's yes, which I asked for on 2026-12-17.

**Corrections to the first pass:**
- TypeScript 7 rejects only `baseUrl`. `ignoreDeprecations: "6.0"` is accepted, though it no longer does anything.
- The framework table now uses the official Chrome 158 run.
- `content-visibility` can drop off-screen rows from the accessibility tree.
- Per-row `content-visibility` has a measured 250x slowdown.
- The React Compiler flags React Hook Form's `watch()`, not `useForm`.
- The compiler has a stable Babel path, besides the experimental Rust one.

## Answer in five lines

1. Keep the app's stack: React, TanStack Query, Zustand, shadcn on Base UI, Tailwind, lucide and Vite all stay. No framework or library swap pays for itself at 92k lines of app code and 111k lines of tests (verified count).
2. Change the tooling. TypeScript 7 for `tsc -b` is still the biggest cheap win (reported 9x to 12x). Oxlint now has native versions of every rule the repo's ESLint config uses, and it linted all 983 files in under a second (verified, my run). It could run before ESLint to fail fast, not replace it.
3. Vitest 5.1 gives the agents' loop a disk cache on by default. It also records which modules each test really loaded, so `--changed` catches dynamic imports such as the Sakuga engine, which `vitest related` misses today.
4. Try the React Compiler on the run screen first, through the documented Babel path, because the Rust path's pinned version has a known crash. Measure with React Performance Tracks.
5. If a big JSON body is slow to open, put `content-visibility: auto` on each node's children block, never on each row. That cut a 20,000-row tree from 1.0 s to 0.08 s (verified, plain DOM), but off-screen rows leave the accessibility tree.

## What I found

### 1. React Compiler and 19.x

- **Gains.** Compiler 1.0 shipped on 2025-10-07 and is still the latest stable (verified, npm).
  - Meta's numbers come from the Quest Store: loads up to 12% faster, some interactions over 2.5x faster (reported, [R1]).
  - Sanity compiled 1,231 of 1,411 components and saw 20 to 30% less render time (reported, [R30]).
  - An independent test on a real app found initial load "pretty much identical". It fixed 2 of 9 re-render problems fully and 5 partly (reported, [R31]).
  - Expect gains on busy interactive screens, not on load.
- **Two ways to turn it on with Vite 8:**
  - Stable and documented: `@vitejs/plugin-react` 6 or later with `reactCompilerPreset` through `@rolldown/plugin-babel` (verified, React docs [R27]). The repo locks plugin-react 6.0.2 (verified), so this path works today.
  - Experimental: `react({ compiler: … })` in plugin-react 6.1 or later uses the Rust port `oxc-transform-react`. Version 6.3.1 accepts only `>=0.152.0 <0.157.0` (verified, npm [R2]). Version 0.156 still reads `account.id` during render when `account` is null; 0.157 fixed it, and a PR to widen the range is open (reported, [R29]). Oxc says the port is over 10x faster than Babel and matches its output on more than 100 repos, measured against an experimental compiler build (reported, [R3]).
- **What it skips.** The compiler skips React Hook Form's `useForm().watch`, TanStack Table's `useReactTable` and TanStack Virtual's `useVirtualizer` (verified, source [R4]). The repo uses none of them.
- **Zustand risk.** An open issue shows list items going stale when a store function reads `get()` during render (reported, [R28]). My grep of the 10 stores found `get()` only inside actions, so the risk looks low (verified grep; that it covers every case is a guess).
- **The compiler's rules are already on.** `eslint-plugin-react-hooks` 7.1.1 `recommended` includes them (`purity`, `refs`, `immutability`, `set-state-in-effect`, `incompatible-library` and others), and the repo uses it (verified). One trap: an `eslint-disable` line can hide `incompatible-library` while the compiler silently skips that component (reported, [R28b]).
- **React 19.3** (2026-09-09) renders Transitions independently. It also fixes `useSyncExternalStore`, which Zustand uses, missing updates while an `<Activity>` tree is hidden (verified, changelog [R5]). The latest is 19.3.1 (2026-10-14); the repo is on 19.2.6. Performance Tracks (19.2) are the tool to measure a live run (reported, [R6]).

### 2. Big lists and trees

- **Today.** The app has no virtualisation, by decision (verified, `ResponseBodyView.tsx`, from the 2026-08-20 audit).
  - Bodies up to 100 KB open every level of the tree. Bodies over 300 KB need a click to render (verified, `OPEN_ALL_LIMIT_BYTES`, `LARGE_BODY_THRESHOLD_BYTES`).
  - With about 14 rows per list item, 100 KB opens about 7,000 rows and 300 KB about 21,000 (guess, from my test body).
- **Measured in Chromium 158 on plain DOM** (verified, `S1-lab/browser/results-cv-ax.jsonl`). Rows are shaped like JSON tree rows. Each cell shows insert and layout, then the time to the second frame. React's own work per row comes on top.

| Rows | No `content-visibility` | Per block of 50 rows | Per row |
|:--|:--|:--|:--|
| 5,000 | 172 / 216 ms | 11 / 32 ms | 29 / 70 ms |
| 20,000 | 898 / 1,037 ms | 54 / 81 ms | 155 / 479 ms |
| 20,000 after a text selection (simpler rows) | n/a | 18 ms | **20,662 ms** |
| Off-screen rows in the accessibility tree | all, with text | **none** (100 of 20,000 present) | all, **without text** (75 named) |
| `window.find()` reaches the last row | yes | yes | yes |

- **The per-row cliff.** Any live text selection or find match makes the next per-row render of 20,000 rows take about 20 s instead of 75 to 150 ms. Clearing the selection removes it, and per-block is unaffected (verified, `results-cv-find.jsonl`, `results-cv-select-block.jsonl`). Copying a value out of a response is routine, so per-row is unsafe.
- **Sources disagree on accessibility.**
  - The Chrome guide (updated 2026-11-02) warns that off-screen `auto` content "may be excluded from the accessibility tree", and it requires `contain-intrinsic-size` [R7].
  - web.dev says the opposite [R8]. My run agrees with Chrome.
  - Nolan Lawson's 45% gain was mostly from other changes; `content-visibility` alone gave about 15% in Chrome [R9].
  - Baseline since 2025-09-15 (Safari 26) [R10]. Electron 45 ships Chromium 156 [R37].
- **Fit in the repo** (code verified; the fit itself is a guess):
  - `JsonTreeNode.tsx` already wraps each node's children in one `div` (line 430). The arbitrary Tailwind class `[content-visibility:auto] [contain-intrinsic-size:auto_…]` there needs no CSS file.
  - Arrow keys query DOM rows, which still exist.
  - The body search uses the app's own `<mark>`s, not find-in-page.
  - The cost: a screen reader's browse mode cannot reach off-screen rows until they scroll in.
- **Virtual lists.**
  - TanStack Virtual 3.15.3 publishes no accessibility guidance (verified, docs).
  - react-window 2.x sets `aria-setsize` and `aria-posinset` itself (reported, [R38b]).
  - A virtual list removes rows from the DOM. That breaks the tree's arrow-key code and dnd-kit in the folder tree, and it still meets Rule 9.
  - No source gives a row count where virtualisation starts to pay. web.dev calls a DOM over 1,400 nodes "excessive" (reported).

### 3. State

- **Zustand.** The latest is 5.1.0 (2026-11-06); the repo is on 5.0.13. About 620 selector reads and 0 whole-store `useXStore()` reads (verified grep) mean the usual pain is absent. The v5 trap, a selector that returns a new object each time, is documented, with `useShallow` as the fix [R11].
- **TanStack Query.** There is no React v6; 5.108.7 is the latest (verified, npm).
- **Jotai and signals.**
  - Jotai 3.0 shipped on 2026-09-08.
  - `@preact/signals-react` still needs a Babel transform or `useSignals()` in each component (verified, [R12]).
  - TC39 Signals is Stage 1 [R13].
  - Both break "UI state only in Zustand". The live-run screen already redraws a step card only on its own data (verified, backlog). Not worth the rule break.

### 4. A different framework

Official js-framework-benchmark, Chrome 158, released 2026-11-22, MacBook Pro M4 (verified, [R14]). Lower is better.

| Framework | CPU geomean | Memory geomean | Brotli kB | First paint |
|:--|:--|:--|:--|:--|
| Solid 1.9.3 | 1.13 | 1.28 | 4.5 | 48 ms |
| Svelte 5.42 | 1.18 | 1.47 | 9.7 | 62 ms |
| Vue 3.5 | 1.28 | 1.91 | 23.3 | 95 ms |
| React 19.2 hooks | 1.55 | 2.58 | 51.4 | 229 ms |
| React 19.0 + compiler | 1.60 | 2.58 | 50.0 | 219 ms |
| Preact 11 hooks | 1.61 | 1.41 | 5.9 | 60 ms |
| Qwik 1.20 | 3.28 | 5.11 | 30.5 | 104 ms |

- **The gap.** React costs about 1.4x Solid's CPU on synthetic tables; its worst case is swapping rows (87 ms). Users feel that only on very large updates (guess).
- **The cost of a port.** It means rewriting about 200k lines: Base UI, shadcn, dnd-kit and 426 component test files are tied to React. shadcn now offers Base UI, Radix and React Aria bases, and all three are React (verified, [R40]). Estimate: 30 to 60 team-weeks (guess).
- **Verdict: not worth it.**

### 5. Heavy work off the main thread

Measured in Chromium 158 (verified, `results-worker.jsonl`, medians). "Stall" is the longest gap a main-thread heartbeat saw, i.e. how long the page could not respond.

| Body | `JSON.parse` on main | Worker sends object back: stall | Pretty string back: stall | Small verdict back: stall |
|:--|:--|:--|:--|:--|
| 594 KB | 2.0 ms | 2.8 ms | 0.8 ms | 0.6 ms |
| 6.1 MB | 18.8 ms | 22.7 ms | 5.4 ms | 3.7 ms |
| 24.5 MB | 67.8 ms | 154.9 ms | 22.6 ms | 14.6 ms |

- **What it shows.** Receiving a parsed object blocks longer than parsing on the main thread. A worker pays only when it returns a string or a small result: a drift verdict, a diff, a pretty-printed body.
- **Sources agree.** Surma: up to about 100 KiB fits a 100 ms budget, and an `ArrayBuffer` transfer is "independent of the size" (reported, [R15]).
- **Where a worker could help here.** Bodies over 300 KB need a click, so 2 ms parses are the norm. The candidates are drift and schema checks of big bodies (guess).
- **Libraries.** Comlink has had no release since 2024-11-07. `comctx` 2.0.2 (2026-12-15, about 2 KB) is the maintained option (verified, npm [R39]).
- **How others split work.**
  - VS Code isolates extensions in a separate host so they cannot slow the UI [R16].
  - Figma runs plugin logic on the main thread in a sandbox, with its UI in an iframe [R17].

### 6. Build and bundle

- **Already in place.** The repo uses Vite 8.4.1 with Rolldown 1.3.4 and splits React and vendor code into long-cached chunks (verified, `vite.config.ts`). Vite reports Rolldown builds 10 to 30x faster [R18].
- **Analysis.**
  - `rollup-plugin-visualizer` 7.3.0 works with Vite 8.4 [R36b].
  - Vite 8.3 and later add an experimental built-in `devtools` build analysis [R36].
  - Compare built chunk sizes, because per-module gzip overstates cost (first pass: lucide 31.9 kB per module versus 8.2 kB real).
- **Lazy loading.** Sakuga is a dynamic import. The sign-in stage (91 KB of non-test source in `components/auth/`) loads eagerly, and its built cost is unmeasured (verified).
- **Budget.** First load is 348 kB gzip (verified, backlog 2026-10-16). Russell's 2026 budget for a JS-heavy page to load in 3 s is 0.62 MiB of JS (verified, [R19]). Target (guess): stay at or under 350 kB gzip, with a size check in CI.

### 7. Styling and components

- **Base UI.** The latest is 1.9.0; the repo is on 1.5.0.
  - shadcn made Base UI its default in July 2026, and added React Aria as a supported base the same month (verified, [R40]). So React Aria would no longer break "shadcn only".
  - Untitled UI measured 14 components at 100 KB for Base UI versus 92 KB for React Aria (gzip). React Aria is stronger on i18n (reported, [R21]).
  - An 8 KB gap is not worth swapping every primitive: keep Base UI.
- **lucide-react** is at 1.94.0; the repo is on 1.16.0.
  - It tree-shakes: 119 icons cost 8.2 kB gzip (verified, first pass).
  - Its docs advise against `lucide-react/dynamic` for static icons [R41].

### 8. Testing speed

- **Today** (verified):
  - `verify.sh` runs ESLint, then `tsc -b`, then Vitest, one after another, in an 8 GB container.
  - For changed code it runs `vitest related`.
  - CI runs one `vitest run` job (`cicd/azure/pipeline-templates/test.yml`).
  - The shared project uses `isolate: false`. The 85 files that call `vi.mock` are isolated.
  - `pool` is unset, so it defaults to `forks`.
- **What the Vitest docs say (5.1.2):**
  - `forks` can be "slightly slower" than `threads`.
  - jsdom costs about 200 to 500 ms per import, happy-dom about 90 to 200 ms.
  - Sharding uses `--reporter=blob` and `--merge-reports` [R22].
  - `vitest doctor` measures alternative configurations instead of guessing them [R23].
- **Vitest 5** (2026-09-03):
  - It turns on a disk module cache by default [R23].
  - It needs Vite 6.4 or later and Node 22.12 or later.
  - It makes `clearMocks` the default and fails unawaited `resolves`, which can surface hidden test bugs (reported).
- **Vitest 5.1 for the agents' loop:**
  - `--experimental.recordDependencies` feeds `--changed` and `related` with what each test really loaded, dynamic imports included.
  - `--since-last-run` and `--last-failed` need no git (verified, [R35]).
- **Other environments.**
  - happy-dom was about 1.25x faster than jsdom across 13 suites, but it changed results in 12 of them (reported, [R42]). Opting in per file is the only safe way (guess).
  - Browser mode was about 1.9x slower than jsdom in Vitest's own fixture (reported, [R23]).

### 9. Tooling for AI-built code

- **TypeScript 7.0** (2026-07-08): VS Code's check went from 125.7 s to 10.6 s, Playwright's from 12.8 s to 1.47 s (verified, [R24]).
  - `tsc -b` works in 7.0.2 and adds `--builders` (verified, scratch test and [R24]).
  - 7.0 has no API. 7.1, which adds one, has been at RC since 2026-12-04 [R33].
  - `typescript@latest` is now 7.0.2, but `typescript-eslint` 8.76.0 accepts only `<6.1.0`. A plain `npm i typescript` would break ESLint, so the alias pattern is required (verified, npm [R34]).
  - The repo's only blocker is `baseUrl` (error TS5102), and its `paths` already start with `./` (verified, scratch test).
- **Oxlint** (verified, my run in `S1-lab/lint/`):
  - Coverage: the repo's ESLint config uses no type-aware rules (`tseslint.configs.recommended`, react-hooks, react-refresh). Oxlint 1.98 has native versions of all of them; react-hooks and react-refresh live in its `react` plugin [R25].
  - Speed: it linted 983 files in 0.55 to 0.98 s on 4 cores.
  - Differences: it reported 26 problems where ESLint passes. That ESLint passes is inferred from the commit hook. Examples are 11 `no-unsafe-optional-chaining` on `(x?.y as T).f()` in tests, 3 more `exhaustive-deps` and 2 `jsx-key`. These rule differences need triage before Oxlint gates anything.
  - `eslint-plugin-react-hooks` also runs as an Oxlint JS plugin, which is still alpha (reported, [R26][R43]).
  - Type-aware Oxlint (tsgolint, stable since 2026-07-22) covers 59 of typescript-eslint's 61 type-aware rules [R32]. The repo doesn't use those rules today.
- **Biome 2.6.11** linted the same files in 0.63 s, but its recommended set raised 985 diagnostics. Most are accessibility and style, such as 114 `useButtonType` and 88 `useSemanticElements` (verified, `biome-summary.txt`). Adopting it would change the rules, not just the tool.

## Options compared

| Piece | Verdict | What it gives (evidence) | Cost (team-weeks, guess) | Risk, and rule broken |
|:--|:--|:--|:--|:--|
| React 19.2.6 | Keep; bump to 19.3.1 | Activity and Transition fixes [R5] | 0.1 | Low |
| React Compiler | Change: trial on one screen | Interaction gains [R1][R30]; stable Babel path [R27] | 0.5 to 1 | Medium: stale renders; Rust path bug [R29] |
| TypeScript 6 | Change `tsc -b` to 7 | 9 to 12x [R24]; one config line | 0.2 | Low; alias needed for typescript-eslint |
| ESLint 10 | Keep as the gate; Oxlint first | Under 1 s for all files (my run) | 0.3 | Low; 26 differences to triage |
| Biome | Reject for now | 985 new diagnostics (my run) | 1+ | Rule churn |
| Vite 8 | Keep; bump; add a size check | Already Rolldown | 0.2 | Low |
| TanStack Query + Zustand | Keep | 0 whole-store reads | 0 | None |
| Virtual lists | Keep none | Breaks DOM-row keyboard code, dnd-kit | 1 to 2 per list | High; Rule 9 |
| `content-visibility` per block | Change only where measured slow | 7 to 13x to second frame, 5k to 20k rows (my run) | 0.2 | Medium: off-screen rows leave the a11y tree |
| `content-visibility` per row | Reject | 20 s render after any selection (my run) | n/a | High |
| Web Workers | Keep none; later for drift checks | Object return stalls more than parse (my run) | 1 when needed | Medium |
| Framework swap | Keep React | About 1.4x CPU gap [R14] | 30 to 60 | Very high |
| Base UI | Keep; bump to 1.9 | 8 KB gap to React Aria [R21] | 0 | None |
| lucide-react | Keep | Tree-shaken, 8.2 kB | 0 | None |
| Vitest 4 | Change: `doctor`, then 5.1 | Disk cache, real dependency tracking [R23][R35] | 0.5 | Low to medium: new defaults |
| Signals or Jotai | Reject | Finer updates, not needed | n/a | Breaks "UI state only in Zustand" |
| Electron 45 | Keep; plan 46 | 45 supported until about 2027-04-27 [R37] | 0.2 per bump | Low |

## Recommendation and the cheapest test to prove it

1. **TypeScript 7 for type-checking.** Cheapest proof, about an hour:
   - On a branch, delete `baseUrl` from `tsconfig.app.json`.
   - Add `"typescript": "npm:@typescript/typescript6@^6.0.2"` and `"@typescript/native": "npm:typescript@^7.0.2"`.
   - Time the 7.0 `tsc -b` against today's in `frontend-check`.
   - Ship if the errors are identical and the time drops by over half.
   - Changing `verify.sh` is a gate change, so it needs the owner (CLAUDE.md §1a.7).
2. **Vitest: measure, then upgrade.** Cheapest proof, about a morning:
   - On a branch with Vitest 5.1, run `npx vitest doctor` once.
   - Then make three full runs at the same worker count: 4.1 `forks` against 5.1 `threads` with `recordDependencies`.
   - Keep a change only if every test passes.
   - Then check that `--changed` picks up a Sakuga test after a Sakuga-only edit.
3. **React Compiler on the Workflow run screen.** Cheapest proof, about a day:
   - Add `babel({ presets: [reactCompilerPreset({ compilationMode: 'annotation' })] })` via `@rolldown/plugin-babel`, and `"use memo"` on the run screen.
   - Record a 50-thread run with Performance Tracks before and after, and run the full suite.
   - Keep it if commits or interaction times drop over 20% with no failures.

Next, only if a body over 100 KB is reported slow: add the per-block class to `JsonTreeNode`'s children `div`. Time opening a 300 KB body, with a text selection present, before and after. Ship it only if the owner accepts the screen-reader cost.

## What I could not find out

- This repo's real tsc, ESLint, Vitest and bundle timings. They wait on the owner's yes to install its packages.
- The gzip cost of the sign-in stage, and whether splitting it beats the 2% saved by the route split that was reverted.
- How React's per-row work changes the `content-visibility` numbers. The lab used plain DOM.
- Whether Chrome's real find bar, as opposed to `window.find()`, triggers the per-row cliff. A plain selection does.
- What a screen reader announces in a per-block tree. Headless Chrome has none.
- A primary source for Oxlint's "50 to 100x faster than ESLint". ESLint's time on this repo is also unknown.

## Sources

Checked 2026-12-16 to 2026-12-17. Dates in the table are the source's own.

| Id | Link | Used for |
|:--|:--|:--|
| R1 | https://react.dev/blog/2025/10/07/react-compiler-1 (2025-10-07) | Compiler 1.0, Quest Store gains |
| R2 | https://www.npmjs.com/package/@vitejs/plugin-react (6.3.1, 2026-12-02), README and CHANGELOG | `compiler` option, peer range |
| R3 | https://oxc.rs/blog/2026-08-18-react-compiler-support (2026-08-18) | Rust compiler speed, parity, caveats |
| R4 | https://github.com/facebook/react/blob/main/compiler/packages/babel-plugin-react-compiler/src/HIR/DefaultModuleTypeProvider.ts | Incompatible libraries |
| R5 | https://react.dev/blog/2026/09/09/react-19-3 (2026-09-09); npm `react` 19.3.1 (2026-10-14) | 19.3 changes |
| R6 | https://react.dev/blog/2025/10/01/react-19-2 (2025-10-01) | Activity, Performance Tracks |
| R7 | https://developer.chrome.com/docs/modern-web-guidance/guides/performance/defer-rendering-heavy-content (updated 2026-11-02) | Accessibility warning |
| R8 | https://web.dev/articles/content-visibility (updated 2025-09-23) | Opposite accessibility claim |
| R9 | https://nolanlawson.com/2024/09/18/improving-rendering-performance-with-css-content-visibility/ (2024-09-18) | 15% alone, 45% combined |
| R10 | https://web-platform-dx.github.io/web-features-explorer/features/content-visibility | Baseline 2025-09-15 |
| R11 | https://zustand.docs.pmnd.rs/reference/migrations/migrating-to-v5 | Stable selector outputs |
| R12 | https://www.npmjs.com/package/@preact/signals-react (3.13.0, 2026-12-10) | Transform or `useSignals` |
| R13 | https://github.com/tc39/proposal-signals | Stage 1 |
| R14 | https://krausest.github.io/js-framework-benchmark/2026/chrome158.html (2026-11-22) | Framework table |
| R15 | https://surma.dev/things/is-postmessage-slow/ (2019-07-15, old but still the best measurement) | postMessage cost |
| R16 | https://code.visualstudio.com/api/advanced-topics/extension-host (2026-11-04) | VS Code split |
| R17 | https://developers.figma.com/docs/plugins/how-plugins-run/ | Figma split |
| R18 | https://vite.dev/blog/announcing-vite8 (2026-03-12) | Rolldown gains |
| R19 | https://infrequently.org/2025/11/performance-inequality-gap-2026/ (2025-11-24) | 0.62 MiB JS budget |
| R21 | https://www.untitledui.com/blog/base-ui-vs-react-aria (2026-09-17, updated 2026-10-16) | Bundle and i18n comparison |
| R22 | https://vitest.dev/guide/improving-performance (v5.1.2) | Pools, environments, sharding |
| R23 | https://main.vitest.dev/blog/vitest-5 (2026-09-03) | Vitest 5, doctor, cache, browser-mode fixture |
| R24 | https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ (2026-07-08) | TS 7 speed, removed options, alias pattern |
| R25 | https://oxc.rs/docs/guide/usage/linter/plugins.html | Oxlint plugins |
| R26 | https://github.com/oxc-project/oxc/discussions/20245 (2026-03-11) | react-hooks as a JS plugin |
| R27 | https://react.dev/learn/react-compiler/installation | `reactCompilerPreset` with `@rolldown/plugin-babel` |
| R28 | https://github.com/react/react/issues/33302 (2025-05-18, open); R28b https://github.com/react/react/issues/35105 (open) | Zustand `get()` pitfall; `eslint-disable` hides the warning |
| R29 | https://github.com/vitejs/vite-plugin-react/issues/1548 (2026-11-04), PR #1639 (2026-12-12, open) | 0.156 bug, range PR |
| R30 | https://www.sanity.io/changelog/839f4b18-788b-4e83-b5d9-8cb838a5be9e (2024-11-26) | Sanity results |
| R31 | https://calendar.perfplanet.com/2024/how-does-the-react-compiler-perform-on-real-code/ (2024-12-04) | Independent compiler test |
| R32 | https://oxc.rs/blog/2026-07-22-type-aware-linting-stable (2026-07-22) | tsgolint coverage |
| R33 | https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/ (2026-10-20); npm `typescript` 7.1.1-rc (2026-12-04) | 7.1 API status |
| R34 | npm `typescript-eslint` 8.76.0 (2026-12-14); https://github.com/typescript-eslint/typescript-eslint/issues/12518 | No TS 7 support |
| R35 | https://main.vitest.dev/blog/vitest-5-1 (2026-11-02), https://vitest.dev/guide/cli.html | `recordDependencies`, `--since-last-run` |
| R36 | https://vite.dev/config/shared-options; R36b npm `rollup-plugin-visualizer` 7.3.0 (2026-11-24) | Build analysis |
| R37 | https://www.electronjs.org/blog/electron-45-0 (2026-10-21), https://releases.electronjs.org/schedule | Chromium 156, end of support |
| R38 | https://github.com/TanStack/virtual/issues/743; R38b npm `react-window` 2.5.6 (2026-12-12) | Compiler fix, ARIA attributes |
| R39 | https://www.npmjs.com/package/comctx (2.0.2, 2026-12-15); npm `comlink` 4.4.2 (2024-11-07) | Worker RPC |
| R40 | https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default, https://ui.shadcn.com/docs/changelog/2026-07-react-aria (July 2026) | shadcn bases |
| R41 | https://www.npmjs.com/package/lucide-react (1.94.0, 2026-12-17) | Dynamic import advice |
| R42 | https://www.infoworld.com/article/4251136/your-unit-tests-are-paying-an-unnecessary-dom-tax.html (2026-11-23) | happy-dom versus jsdom |
| R43 | https://oxc.rs/docs/guide/usage/linter/js-plugins | JS plugins alpha |
| npm | https://registry.npmjs.org (2026-12-17) | Every other version and release date |
| Repo | `frontend/`, `scripts/verify.sh`, `cicd/`, `docs/backlog.md` at `5f1a302` | Counts, config, past measurements |
| Lab | `S1-lab/` (2026-12-17) | Every "my run" number |
