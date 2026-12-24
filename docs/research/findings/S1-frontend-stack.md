# S1 Should any piece of the frontend stack change

Second pass, researched 2026-12-17; repo read at `5f1a302` (2026-12-17). It replaces the first pass of 2026-12-16, which is still in git history. Labels: **verified** (I read the primary source or ran it), **reported** (a source says so; not reproduced), **guess** (my judgment). The lab is in `S1-lab/`: scripts and raw results from headless Chromium 158, from Oxlint 1.98 and Biome 2.6 over `frontend/src`, and, in `S1-lab/repo/`, timings of this frontend's own tsc, ESLint, Vitest and build, and a React Compiler trial. Those ran on 2026-12-17 against `frontend/` at `9ace387`, on 4 cores with Node 22, after the owner said yes to installing its packages.

**Third pass, 2026-12-20.** The owner said yes again, so I filled the gaps the second pass left, on the same code (`frontend/` unchanged since `05b7bb0`, 2026-12-11), 4 cores, Node 22. New numbers are marked *(3rd pass)*; raw results are in `S1-lab/repo3/`. What changed:
- Lazy-loading the sign-in pages takes 20.4 kB gzip off the main chunk, about 8.5% (measured; it was unknown).
- At 2 Vitest workers, a lane's setting, the full run takes 315 s with forks and 360 s with threads. On the same machine at 4 workers, forks took 258 s and threads 266 s. The second pass's "threads 15% faster" did not reproduce, and threads used 2 to 3 times the memory.
- Splitting `WorkspacePage.test.tsx` into four files does not speed up a lane's runs, and it exposed 4 tests that fail when another file shares their worker. So splitting moves out of the top three; `--sinceLastRun` stays.
- The one threads failure did not come back in two more runs.

**Corrections to the first pass:**
- TypeScript 7 rejects only `baseUrl`. `ignoreDeprecations: "6.0"` is accepted, though it no longer does anything.
- The framework table now uses the official Chrome 158 run.
- `content-visibility` can drop off-screen rows from the accessibility tree.
- Per-row `content-visibility` has a measured 250x slowdown.
- The React Compiler flags React Hook Form's `watch()`, not `useForm`.
- The compiler has a stable Babel path, besides the experimental Rust one.
- The React Compiler leaves the top three: compiling the whole app failed 30 tests (my run).
- First load is about 478 kB of gzip JS now, not 348 kB.

## Answer in five lines

1. Keep the app's stack: React, TanStack Query, Zustand, shadcn on Base UI, Tailwind, lucide and Vite all stay. No framework or library swap pays for itself at 92k lines of app code and 111k lines of tests (verified count).
2. Change the tooling. TypeScript 7 runs this repo's `tsc -b` in 3.8 s instead of 31 s, with the same result, once `baseUrl` goes (verified, my run). Oxlint lints the frontend in about 1 s against ESLint's 48 s. It can run first to fail fast, not replace ESLint.
3. Change how tests are picked. Vitest 5.1 passes all 7,570 tests unchanged, and after a one-component edit its `--sinceLastRun` ran 98 tests in 15 s, where today's `vitest related` ran 454 in 121 s (verified, my runs). At a lane's 2 workers, neither the threads pool nor splitting the slowest file made runs faster *(3rd pass)*.
4. Hold the React Compiler. Compiling the whole app failed 30 tab-bar tests, made the build 18x slower and the main chunk half again as big (verified, my run). The tab bar reads the TanStack cache during render, which the compiler caches. Fix that first, then try one screen.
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
- **Measured on this repo** (verified, `S1-lab/repo/compiler-summary.txt`). Setup: plugin-react 6.0.2, `@rolldown/plugin-babel` 0.2.4 (6.0.2 rejects 0.3), compiler 1.0.0, whole app.
  - It compiled 619 functions in 335 files and skipped 42. Of those, 19 have an `eslint-disable` that turns off a React rule (`WorkspacePage.tsx` is one), 15 use a `try` shape it can't compile, and 8 are other cases.
  - 30 of 7,570 tests failed: 29 in the tab bar's tests, 1 in `FolderRow.test.tsx`. Tab labels stayed "Loading…". `TabBar.tsx` reads `queryClient.getQueryData` during render (lines 909 to 925), and the compiler caches that read, so data that arrives later never shows. Non-test `.tsx` files make 7 such calls (verified grep; that each one breaks is a guess).
  - `vite build` went from 1.5 s to 27 s, and the main chunk from 240 to 363 kB gzip.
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
- **Lazy loading.** Sakuga's engine is a dynamic import (14.1 kB gzip, loaded only when effects are on). The sign-in stage loads eagerly inside the main chunk *(3rd pass, verified, `S1-lab/repo3/build-sizes.txt`)*:
  - Putting `LoginPage`, `RegisterPage` and `ActivatePasswordPage` behind `React.lazy` (`lazy-signin.diff`, 3 imports and a `Suspense`) shrinks the main chunk from 240.5 to 220.1 kB gzip, 8.5% of it and about 4% of first load.
  - The sign-in screen then fetches 4 more chunks, 23.4 kB gzip in all, one round trip after the main chunk. The top bar's `BoltDartIcon` stays in the main chunk.
  - That beats the 2% the reverted Admin and Profile split saved. Whether the extra round trip shows on the sign-in screen, and whether its animation needs a fallback other than `null`, is untested (guess: it needs one, so the stage doesn't pop in).
- **Measured** (verified, my run, Vite 8.4.1): `vite build` takes 1.5 s. The first page loads 7 scripts, about 478 kB gzip: the main chunk 240 kB, vendor 126 kB, React 73 kB and four small ones. CSS adds 62 kB. The backlog's 348 kB (2026-10-16) is out of date.
- **Budget.** Russell's 2026 budget for a JS-heavy page to load in 3 s is 0.62 MiB of JS (verified, [R19]). Target (guess): hold today's size with a check in CI, then split the main chunk.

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
  - `verify.sh` runs ESLint, then `tsc -b`, then Vitest, one after another, in a memory-capped container: 8 GB for the main checkout, 2 GB for a lane, which allows 2 Vitest workers.
  - For changed code it runs `vitest related`.
  - CI runs one `vitest run` job (`cicd/azure/pipeline-templates/test.yml`).
  - The shared project uses `isolate: false`. The 85 files that call `vi.mock` are isolated.
  - `pool` is unset, so it defaults to `forks`.
- **Measured on this repo** (verified, `S1-lab/repo/`; 4 cores, Node 22, no memory cap):
  - Full run, Vitest 4.1.12, forks: 264 s, then 252 s with the results cache warm. That's 7,570 tests in 426 files.
  - `WorkspacePage.test.tsx` alone takes 118 s for its 161 tests, and `WorkspacePage.historySettings.test.tsx` takes 61 s. The median file takes 0.16 s.
  - Run alone, the shared project takes 126 s and the isolated one 107 s. Their sum is close to the full run, so the two barely overlap.
  - `--pool=threads`: 223 s, 15% faster. But one process peaked at 3.6 GB, above a lane's cap, and one test failed in one of two runs. *3rd pass, same machine for both:* at 4 workers, forks 258 s and threads 266 s; at 2 workers, forks 315 s and threads 360 s. Peak memory: forks 1.3 to 1.6 GB, threads 3.0 to 3.6 GB. Both threads runs passed every test. So the 15% gain did not reproduce, and threads is slower at a lane's setting.
  - Vitest 5.1.2 with no config change: all tests pass, in 246 s cold and 236 s warm (7% faster).
  - A one-line edit to `ImportPreviewDialog.tsx`: `vitest related` ran 454 tests in 121 s. 5.1's `--sinceLastRun`, after one priming full run, ran 98 tests in 15 s. An edit to `lib/utils.ts` makes `related` run 4,013 tests in 236 s.
- **Splitting the slowest file** *(3rd pass, verified, `S1-lab/repo3/`)*:
  - At 2 workers, `WorkspacePage.test.tsx` takes 82 s inside the full run and 88 s alone. Its time is spread over 14 `describe` blocks, the largest being "History tab Send" at 26 s.
  - Split into four files along those blocks (`split-workspace-test.py`), the 161 tests take 64 s alone, but the `ImportPreviewDialog.tsx` edit's `vitest related` run went from 122 s to 133 s. At 2 workers the run is bound by total test time (240 s of CPU), not by one long file, so there is nothing to win in a lane.
  - With `isolate: false`, 4 "History tabs" tests failed when their file shared a worker with another split file. Each split file passes alone and with `VITEST_ISOLATE=1`. So those tests depend on state another file leaves behind, which the single file hides today. A real split needs that leak fixed first.
  - Also: each split file would need its unused imports removed, or `tsc -b` and ESLint fail (41 errors).
  - A trap: `verify.sh` mounts `node_modules` read-only and puts `.vite` on a throwaway tmpfs (lines 302 to 312). Vitest 5's module cache (`node_modules/.vitest-cache`, 28 MB here) and its recorded dependencies need a kept, writable path, or every run starts cold (verified config; the fix is a guess).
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
  - **Measured on this repo** (verified, my run). With `baseUrl` deleted, TypeScript 7.0.2 runs `tsc -b` in 3.8 to 4.0 s, against 6.0.3's 29 to 33 s, about 8x. Neither reports an error, both catch a planted one, and both peak near 1.2 GB.
  - Every run is a full check today. The configs lack `incremental`, and `verify.sh` throws the build info away on tmpfs anyway. With `incremental` added, an unchanged tree takes 0.4 s, but any edit is back to 27 to 29 s on 6.0.3 and 3.7 s on 7.0.2.
  - The alias target `@typescript/typescript6` is at 6.0.2, one patch behind the repo's 6.0.3 (verified, npm).
- **Oxlint** (verified, my run in `S1-lab/lint/`):
  - Coverage: the repo's ESLint config uses no type-aware rules (`tseslint.configs.recommended`, react-hooks, react-refresh). Oxlint 1.98 has native versions of all of them; react-hooks and react-refresh live in its `react` plugin [R25].
  - Speed: it linted the frontend in 0.7 to 1.3 s on 4 cores. `eslint .` took 46 to 49 s with the repo's config, about 45x slower. A repeat with `--cache` took 1 s (verified, my runs). `verify.sh` lints only changed files except in full mode.
  - Differences: ESLint ends with 0 errors and 9 warnings (verified). Oxlint reported 26 problems it doesn't. Examples are 11 `no-unsafe-optional-chaining` on `(x?.y as T).f()` in tests and 2 `jsx-key` in a test file. These rule differences need triage before Oxlint gates anything.
  - `eslint-plugin-react-hooks` also runs as an Oxlint JS plugin, which is still alpha (reported, [R26][R43]).
  - Type-aware Oxlint (tsgolint, stable since 2026-07-22) covers 59 of typescript-eslint's 61 type-aware rules [R32]. The repo doesn't use those rules today.
- **Biome 2.6.11** linted the same files in 0.63 s, but its recommended set raised 985 diagnostics. Most are accessibility and style, such as 114 `useButtonType` and 88 `useSemanticElements` (verified, `biome-summary.txt`). Adopting it would change the rules, not just the tool.

## Options compared

| Piece | Verdict | What it gives (evidence) | Cost (team-weeks, guess) | Risk, and rule broken |
|:--|:--|:--|:--|:--|
| React 19.2.6 | Keep; bump to 19.3.1 | Activity and Transition fixes [R5] | 0.1 | Low |
| React Compiler | Hold; fix render-time cache reads first | 30 failing tests, 18x slower build, main chunk +51% (my run) | 0.5 to 1 | High today: stale renders |
| TypeScript 6 | Change `tsc -b` to 7 | 31 s to 3.8 s here (my run); one config line | 0.2 | Low; alias needed for typescript-eslint |
| ESLint 10 | Keep as the gate; Oxlint first | 48 s against about 1 s (my run) | 0.3 | Low; 26 differences to triage |
| Biome | Reject for now | 985 new diagnostics (my run) | 1+ | Rule churn |
| Vite 8 | Keep; bump; add a size check | 1.5 s build; first load 478 kB gzip (my run) | 0.2 | Low |
| TanStack Query + Zustand | Keep | 0 whole-store reads | 0 | None |
| Virtual lists | Keep none | Breaks DOM-row keyboard code, dnd-kit | 1 to 2 per list | High; Rule 9 |
| `content-visibility` per block | Change only where measured slow | 7 to 13x to second frame, 5k to 20k rows (my run) | 0.2 | Medium: off-screen rows leave the a11y tree |
| `content-visibility` per row | Reject | 20 s render after any selection (my run) | n/a | High |
| Web Workers | Keep none; later for drift checks | Object return stalls more than parse (my run) | 1 when needed | Medium |
| Framework swap | Keep React | About 1.4x CPU gap [R14] | 30 to 60 | Very high |
| Base UI | Keep; bump to 1.9 | 8 KB gap to React Aria [R21] | 0 | None |
| lucide-react | Keep | Tree-shaken, 8.2 kB | 0 | None |
| Vitest 4 | Change: 5.1 with `--sinceLastRun`; keep forks | One-file edit 121 s to 15 s (my runs) [R35]; threads and splitting gave nothing at 2 workers *(3rd pass)* | 0.5 to 1 | Low to medium: experimental flag; cache path in `verify.sh` |
| Sign-in pages | Change: lazy-load | Main chunk 240.5 to 220.1 kB gzip *(3rd pass)* | 0.1 | Low: one more round trip on the sign-in screen |
| Signals or Jotai | Reject | Finer updates, not needed | n/a | Breaks "UI state only in Zustand" |
| Electron 45 | Keep; plan 46 | 45 supported until about 2027-04-27 [R37] | 0.2 per bump | Low |

## Recommendation and the cheapest test to prove it

1. **TypeScript 7 for type-checking.** I ran the core of the proof: 31 s down to 3.8 s on this repo, with the same result. What's left is about an hour:
   - On a branch, delete `baseUrl` from `tsconfig.app.json` (`S1-lab/repo/ts7-tsconfig.diff`).
   - Add `"typescript": "npm:@typescript/typescript6@^6.0.2"` and `"@typescript/native": "npm:typescript@^7.0.2"`.
   - Time both inside `frontend-check` (Node 26, capped), and check that both report the same errors.
   - Changing `verify.sh` is a gate change, so it needs the owner (CLAUDE.md §1a.7).
2. **Move to Vitest 5.1 and pick tests with `--sinceLastRun`.** Cheapest proof, about a day. *(3rd pass: splitting `WorkspacePage.test.tsx` came out of this step, because it gave no gain at 2 workers and exposed 4 order-dependent tests.)*
   - On a branch, upgrade to 5.1.2; no config change was needed here. Point its module cache and recorded dependencies at a kept, writable volume in `verify.sh`.
   - For a week, run `--sinceLastRun` beside `vitest related` on real edits. Count misses: a test the full run fails that `--sinceLastRun` didn't pick. Switch only if there are none.
3. **Oxlint before ESLint.** Cheapest proof, about two hours:
   - Triage the 26 findings: fix the real ones, turn off the rules that disagree with ESLint on purpose.
   - Run `oxlint` as the first step of `verify.sh --full` and of CI, and keep ESLint as the gate.

Not yet: the React Compiler. First replace the render-time `getQueryData` reads in the tab bar with `useQuery` selectors, then rerun the full suite with `S1-lab/repo/compiler-trial.diff`. If it passes, try `compilationMode: 'annotation'` with `"use memo"` on the Workflow run screen. Keep it if Performance Tracks show commits over 20% faster on a 50-thread run, and the build cost is acceptable.

Next, only if a body over 100 KB is reported slow: add the per-block class to `JsonTreeNode`'s children `div`. Time opening a 300 KB body, with a text selection present, before and after. Ship it only if the owner accepts the screen-reader cost.

## What I could not find out

- How these timings change inside `frontend-check` with Node 26 and a memory cap. The third pass ran a lane's 2 workers, but on Node 22 with no cap.
- Which test failed once under `--pool=threads`. Three later runs passed, so it stays unnamed.
- Whether `--sinceLastRun` ever skips a test that should run. One edit is not enough to tell.
- Whether lazy-loading the sign-in pages makes the sign-in screen visibly slower to appear. The size saving is measured; the screen was not opened in a browser.
- Which state the 4 order-dependent "History tabs" tests pick up from another file.
- How React's per-row work changes the `content-visibility` numbers. The lab used plain DOM.
- Whether Chrome's real find bar, as opposed to `window.find()`, triggers the per-row cliff. A plain selection does.
- What a screen reader announces in a per-block tree. Headless Chrome has none.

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
| Lab | `S1-lab/` (2026-12-17); `S1-lab/repo/` against `frontend/` at `9ace387` | Every "my run" number |
