# S1 Should any piece of the frontend stack change

Researched 2026-12-16. Repo read at commit `796172a` (2026-12-15). Labels: **verified** (I read the primary source or ran it myself), **reported** (a source says so; I did not reproduce it), **guess** (my judgment). Measurements on the Postboy frontend itself were **not** taken: installing its lockfile needs the owner's yes, which was still pending. My own scratch tests used only packages installed by exact name.

## Answer in five lines

1. Keep the stack. No framework, state library, component library or icon change pays for its cost at 92k lines of app code and 111k lines of tests.
2. Change the tooling, not the app: TypeScript 7 for `tsc -b` (reported ~10x faster) is the biggest, cheapest win for the agents' feedback loop.
3. Speed Vitest with config, not rewrites: `pool: 'threads'` for the shared project, Vitest 5, and CI sharding; measure before touching jsdom.
4. Try the React Compiler through `react({ compiler: true })` on one screen, measured with React's Performance Tracks, before turning it on everywhere.
5. Do not add a virtual list or Web Workers yet: neither has a measured problem to fix, and a worker that returns a parsed object costs the main thread more than parsing there.

## What I found

### 1. React Compiler and 19.x

- Compiler 1.0 shipped 2025-10-07; Meta reports up to 12% faster loads and navigations and some interactions over 2.5x faster (reported, [R1]).
- `@vitejs/plugin-react` 6.3.1 has `react({ compiler: true })`, using the Rust port `oxc-transform-react`, marked experimental; it also has `compilationMode: 'annotation'` for opt-in per component. Its peer range is `>=0.152.0 <0.157.0`, so the latest `oxc-transform-react` (0.163.0) does not fit; pin 0.156.0 (verified, npm registry [R2]).
- Oxc says the port is over 10x faster than the Babel plugin and matched Babel's output across 100+ repos (reported, [R3]).
- Repo (verified): `eslint-plugin-react-hooks` 7.1.1 `recommended`, which carries the compiler's rules, is already on, so code the compiler would refuse is already flagged. The 329 manual `useMemo`/`useCallback`/`memo` uses can stay.
- What breaks: it skips components that use libraries it marks incompatible, such as TanStack Virtual's `useVirtualizer` (verified, compiler source [R4]); none are in the repo.
- 19.3 (2026-09-09) renders Transitions independently and fixes `useSyncExternalStore` (which Zustand uses) inside a hidden `<Activity>` (reported, [R5]). 19.2's Performance Tracks in Chrome DevTools are the right tool to measure a live run (reported, [R6]).

### 2. Big lists and trees

- No virtualisation exists; a 2026-08-20 audit chose not to, and the backlog says Rule 9 forbids a speculative virtual list (verified, `ResponseBodyView.tsx`, `docs/backlog.md`).
- The JSON tree (`JsonTreeNode.tsx`) and folder tree (`FolderTreePanel.tsx`) do keyboard moves by querying rendered `[role="treeitem"]` rows, and the folder tree uses dnd-kit. A virtual list removes off-screen rows, so it would break both and break find-in-page (verified code; find-in-page loss reported [R7]).
- `content-visibility: auto` is Baseline since 2025-09-15, keeps content in the accessibility tree and find-in-page, and cut one demo's render from 232 ms to 30 ms (reported, [R7][R8]). Nolan Lawson measured ~45% faster on an emoji picker and notes a virtual list still wins at very large sizes (reported, [R9]). In Tailwind it is an arbitrary class, so no CSS file is needed (guess).

### 3. State

- 618 selector-style Zustand reads, 0 whole-store reads (verified grep), so the usual Zustand pain (whole-store re-renders) is absent. The v5 trap is a selector returning a new object each time, which can loop (reported, [R11]).
- Jotai or signals would break the "UI state only in Zustand" rule. `@preact/signals-react` needs a Babel transform or a `useSignals()` call per component (reported, [R12]); native signals are a Stage 1 proposal (reported, [R13]). Not a step up worth the rule break.
- The run screen already redraws a step card only on its own data (verified, backlog `UX-workflow-run-render-cost`, shipped 2026-11-22).

### 4. A different framework

Krausest benchmark; CPU is my geomean relative to the fastest (verified from raw results [R14]):

| Framework | CPU (lower better) | Compressed size | First paint |
|:--|:--|:--|:--|
| Solid 1.9 | 1.17 | 4.5 kB | 48 ms |
| Svelte 5 | 1.24 | 9.7 kB | 62 ms |
| Vue 3.5 | 1.31 | 23.3 kB | 95 ms |
| Preact (hooks) | 1.83 | 5.9 kB | 60 ms |
| React 19 (hooks) | 1.86 | 51.4 kB | 229 ms |
| Qwik 1.20 | 3.37 | 30.5 kB | 104 ms |

React is ~1.6x slower than Solid on synthetic tables (guess: users feel that only in very large updates). Base UI, shadcn, dnd-kit and 426 component test files are React-bound, so a port rewrites ~200k lines (guess: 30 to 60 team-weeks). **Not worth it.**

### 5. Heavy work off the main thread

My test (verified, Node 22.23.5 `worker_threads`, 4-core 2.1 GHz Xeon; V8 structured clone stands in for `postMessage`, a guess for Chrome):

| JSON body | `JSON.parse` on main | clone of the parsed object back | worker round trip, object back |
|:--|:--|:--|:--|
| 74 KB | 0.4 ms | 0.8 ms | 1.5 ms |
| 761 KB | 3.8 ms | 7.7 ms | 14.8 ms |
| 7.8 MB | 58.8 ms | 105.8 ms | 161.0 ms |

Receiving a parsed object costs the main thread about twice the parse itself, so "parse in a worker" alone is a loss. A worker pays only when it sends back something small or a string (a drift verdict, a diff, a pretty-printed body). Surma's numbers agree: cost grows with payload, ≤100 KiB fits a 100 ms budget on slow phones (reported, [R15]). Comlink (~1.2 kB) has had no release since 2024-11-07 (verified, npm). VS Code runs extensions in a separate host so a bad one cannot freeze the editor; Figma runs plugin code in a main-thread sandbox and its UI in an iframe, talking by messages (reported, [R16][R17]).

### 6. Build and bundle

- Already on Vite 8 / Rolldown (verified), so its build gains are already banked [R18].
- The Sakuga engine and sound are already dynamic imports (verified, `lib/sakuga/index.ts`). The sign-in stage is ~107 KB of source in `components/auth/` plus helpers and is loaded eagerly (verified size; its gzip cost unknown). A past route split of Admin/Profile saved 2% and was reverted (verified, backlog 2026-10-05).
- Analysis method that works: `rollup-plugin-visualizer` 7.3.0 with `template: 'raw-data'` runs under Vite 8 (verified in scratch). Its per-module gzip numbers overstate chunk cost (lucide showed 31.9 kB per-module versus 8.2 kB real), so compare built chunk sizes before and after.
- First load is 348 kB gzip (verified, backlog 2026-10-16). Russell's 2026 budget for a JS-heavy page to load in 3 s is 0.62 MiB of JS (reported, [R19]). Target (guess): hold first load at or under 350 kB gzip and add a size check to CI.

### 7. Styling and components

- Base UI 1.0 shipped 2025-12-11, built by Radix, Floating UI and MUI people, with an API close to Radix (reported, [R20]). Measured by Untitled UI (a React Aria user): 14 components cost 100 KB (Base UI) versus 92 KB (React Aria) gzip; React Aria has stronger i18n and published screen-reader testing (reported, [R21]). No keyboard or size gain big enough to swap.
- lucide-react tree-shakes (verified, my build): 3 icons add 0.85 kB gzip; all 119 icons the repo uses add 8.2 kB gzip, out of ~3,900 available.

### 8. Testing speed

- Already done (verified): `isolate: false` in a shared project, mocking files split into an isolated project, `vitest related` for changed files in `verify.sh`.
- Not set: `pool` (default `forks`). The Vitest guide says `threads` with `isolate: false` is the fastest setup, jsdom costs ~200 to 500 ms per file versus happy-dom ~90 to 200 ms, and `--shard` with blob reports splits CI (reported, [R22]). Vitest 5 (2026-09-03) adds a file-system module cache by default and `vitest doctor` (reported, [R23]).
- happy-dom differs from jsdom in places, so only per-file opt-in is safe (guess).

### 9. Tooling for AI-built code

- TypeScript 7.0 (2026-07-08) is the Go compiler: VS Code's check 125.7 s to 10.6 s, Playwright 12.8 s to 1.5 s (reported, [R24]). It has no programmatic API until 7.1, so `typescript-eslint` keeps TS 6 through an npm alias (reported, [R24]). Repo blockers (verified): `baseUrl` and `ignoreDeprecations: "6.0"` in `tsconfig.app.json` are hard errors in 7.0; `paths` already starts with `./`, so removing both is enough.
- Oxlint runs react, react-hooks, react-refresh, jsx-a11y and TypeScript rules natively; React Compiler rules exist but are experimental and off by default; `eslint-plugin-react-hooks` passes all its tests as an Oxlint JS plugin (reported, [R25][R26]). ESLint time in this repo is unknown, so the gain is unmeasured. Biome was not researched in depth.

## Options compared

| Piece | Verdict | What it gives (evidence) | Cost (team-weeks, guess) | Risk, and rule broken |
|:--|:--|:--|:--|:--|
| React 19.2 | Keep, bump to 19.3.1 | 19.3 Activity and Transition fixes [R5] | 0.1 | Low |
| React Compiler | Change: trial on one screen | Meta gains [R1]; plugin option [R2] | 0.5 to 1 | Medium: native port experimental |
| TypeScript 6 | Change to 7 for `tsc -b` | ~10x [R24]; two config lines | 0.2 | Low to medium |
| Vite 8 | Keep, add bundle size check | Already Rolldown | 0.2 | Low |
| TanStack Query + Zustand | Keep | 618 selectors, 0 whole-store reads | 0 | None |
| Virtual lists | Keep none; try `content-visibility` where measured slow | a11y and keyboard code depend on rendered rows | 0.2 per list | Low |
| Web Workers | Keep none for now | Object return costs 2x parse (my test) | 1 when needed | Medium |
| Framework (Solid, Svelte, Vue, Preact, Qwik) | Keep React | ~1.6x CPU gap; React-bound ecosystem | 30 to 60 | Very high |
| Base UI | Keep | No clear keyboard or size win [R21] | 0 | None |
| lucide-react | Keep | Tree-shaken, 8.2 kB gzip (my test) | 0 | None |
| Vitest 4 | Change config, then 5 | Threads pool, cache, sharding [R22][R23] | 0.5 | Low to medium |
| ESLint 10 | Keep as the gate; maybe Oxlint first pass | Coverage claims [R25] | 0.3 | Low |
| Signals or Jotai | Reject | Finer updates, not needed (0 whole-store reads) | n/a | Breaks "UI state only in Zustand" |

## Recommendation and the cheapest test to prove it

1. **TypeScript 7 for type-checking.** Cheapest proof (an hour): on a branch, drop `baseUrl` and `ignoreDeprecations`, add `"typescript": "npm:@typescript/typescript6@6.0.2"` and `"@typescript/native": "npm:typescript@7.0.2"`, then time `tsc -b` both ways in the frontend-check container. Ship if the errors match and the time drops by over half.
2. **Vitest: threads pool, then Vitest 5, then CI shards.** Cheapest proof (a morning): three full runs in the container at the same worker count, `forks` versus `threads` on the shared project, then Vitest 5 with `vitest doctor`. Keep a change only if the same tests pass.
3. **React Compiler on the Workflow run screen.** Cheapest proof (a day): `react({ compiler: { compilationMode: 'annotation' } })` with `oxc-transform-react@0.156.0`, add `"use memo"` to the run screen, record a 50-thread run with React Performance Tracks before and after, and run the full test suite.

## What I could not find out

- Real timings for this repo (`tsc -b`, ESLint, Vitest, bundle chunks): waiting for the owner's yes to install the frontend's packages.
- Gzip cost of the sign-in stage, and whether splitting it saves more than the 2% the last route split did.
- Whether a JSON body in practice reaches the sizes where a worker would help.
- Browser mode speed, Biome's coverage of the repo's rules, and the Chrome version behind the Krausest run.

## Sources

All checked 2026-12-16 unless noted. Dates in brackets are the source's own.

| Id | Link | Used for |
|:--|:--|:--|
| R1 | https://react.dev/blog/2025/10/07/react-compiler-1 (2025-10-07) | Compiler 1.0, Meta gains |
| R2 | https://www.npmjs.com/package/@vitejs/plugin-react (6.3.1, 2026-12-02) and https://registry.npmjs.org/oxc-transform-react | `compiler` option, peer range |
| R3 | https://oxc.rs/blog/2026-08-18-react-compiler-support (2026-08-18) | Rust compiler speed and parity |
| R4 | https://github.com/facebook/react/tree/main/compiler (DefaultModuleTypeProvider) | Known-incompatible libraries |
| R5 | https://react.dev/blog/2026/09/09/react-19-3 (2026-09-09) | 19.3 changes |
| R6 | https://react.dev/blog/2025/10/01/react-19-2 (2025-10-01) | Activity, Performance Tracks |
| R7 | https://developer.chrome.com/docs/modern-web-guidance/guides/performance/defer-rendering-heavy-content (updated 2026-11-02) | content-visibility, a11y, find-in-page |
| R8 | https://web.dev/articles/content-visibility | 232 ms to 30 ms demo |
| R9 | https://nolanlawson.com/2024/09/18/improving-rendering-performance-with-css-content-visibility/ (2024-09-18) | 45% gain, limits |
| R11 | https://zustand.docs.pmnd.rs/migrations/migrating-to-v5 | Selector loop risk |
| R12 | https://www.npmjs.com/package/@preact/signals-react (3.13.0) | Transform or `useSignals` needed |
| R13 | https://github.com/tc39/proposal-signals | Stage 1 |
| R14 | https://github.com/krausest/js-framework-benchmark (raw `results.ts` on master) | Framework runtime and size |
| R15 | https://surma.dev/things/is-postmessage-slow/ (2019-07-15, old but still the best measurement) | postMessage cost |
| R16 | https://code.visualstudio.com/api/advanced-topics/extension-host (2026-12-15) | VS Code split |
| R17 | https://developers.figma.com/docs/plugins/how-plugins-run/ | Figma split |
| R18 | https://vite.dev/blog/announcing-vite8 (2026-03-12) | Rolldown build gains |
| R19 | https://infrequently.org/2025/11/performance-inequality-gap-2026/ (2025-11) | First-load budget |
| R20 | https://www.infoq.com/news/2026/02/baseui-v1-accessible/ (2026-02-06) | Base UI 1.0 |
| R21 | https://www.untitledui.com/blog/base-ui-vs-react-aria (2026-09-17, corrected 2026-10-16) | Bundle and i18n comparison |
| R22 | https://vitest.dev/guide/improving-performance | Pools, environments, sharding |
| R23 | https://vitest.dev/blog/vitest-5 (2026-09-03) | Vitest 5 changes |
| R24 | https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ (2026-07-08) | TS 7 speed, API, breaking options |
| R25 | https://oxc.rs/docs/guide/usage/linter/plugins.html | Oxlint built-in plugins, compiler rules off by default |
| R26 | https://github.com/oxc-project/oxc/discussions/20245 (2026-03-11 to 2026-10-28) | react-hooks as JS plugin |
| npm | https://registry.npmjs.org (2026-12-16) | All version numbers and release dates |
| Repo | `frontend/` and `docs/backlog.md` at `796172a` | Counts, config, past measurements |
