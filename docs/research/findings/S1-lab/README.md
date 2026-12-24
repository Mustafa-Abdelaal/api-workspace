# S1 lab

Scratch tests behind `../S1-frontend-stack.md`, run on 2026-12-17 on a 4-core 2.3 GHz Xeon cloud machine (15 GB RAM, Node 22.23.5). Nothing here touches the app. `browser/` and `lint/` installed nothing from `frontend/package.json`. `repo/` did, in scratch copies, after the owner said yes on 2026-12-17.

## browser/: headless Chromium 158

Setup, in a scratch folder (not the app):

```bash
npm i puppeteer-core@26.3.0 @sparticuz/chromium@158.0.1
node lab.mjs site --worker     # results-worker.jsonl
node lab.mjs site --cv         # results-cv.jsonl
node cv-ax.mjs                 # results-cv-ax.jsonl (the clean content-visibility run: fresh page per case)
node cv-variant.mjs            # results-cv-variant.jsonl
node cv-repeat.mjs             # results-cv-repeat.jsonl
node cv-find.mjs plain,after-find,after-ax-snapshot,after-find-and-ax   # results-cv-find.jsonl
node cv-find.mjs after-select,after-find-clear                          # appended to results-cv-find.jsonl
node cv-select-block.mjs       # results-cv-select-block.jsonl
```

| Script | Question | Method |
|:--|:--|:--|
| `site/worker.html` + `worker.js` | Does parsing JSON in a Web Worker free the main thread? | Bodies of 58 KB to 24 MB. Times `JSON.parse` on the main thread, then four worker round trips (object back, pretty string back, small verdict back, transferred bytes in). A `MessageChannel` heartbeat on the main thread records the longest gap, i.e. the longest time the page could not respond. Medians of 5 to 15 runs. |
| `site/cv.html`, `cv-ax.mjs` | What does `content-visibility: auto` do to a long tree, per row or per block of 50 rows? | Inserts N rows shaped like a JSON tree row, forces layout, waits two frames. Reads Chrome's accessibility tree over CDP (`Accessibility.getFullAXTree`) and tries `window.find()` on the last row. |
| `cv-variant.mjs`, `cv-repeat.mjs`, `cv-find.mjs`, `cv-select-block.mjs` | Why one per-row run took 12.7 s | Isolates the cause: re-render, scroll, accessibility on, `window.find()`, a plain text selection. |

Notes on reading the results:

- `results-cv.jsonl` runs every case in one page and calls `window.find()` after each, which leaves a text selection behind. That is what made its 20,000-row per-row case take 12.7 s (see `results-cv-find.jsonl`). Use `results-cv-ax.jsonl` for the clean comparison.
- In `results-cv.jsonl`, `lastRowInAxTree` is true for block mode only because the view had been scrolled to the end; `treeitemsInAxTree` (200 of N) is the number that matters.
- `bytes-return-verdict` in the worker test includes `TextEncoder.encode` on the main thread before the transfer, which is why its stall is high. A real fetch can hand over an `ArrayBuffer` without that step.
- Headless Chromium has no GPU and no screen reader. "Accessibility on" means Chrome built its accessibility tree because DevTools asked for it, which is close to, but not the same as, a screen reader running.

## lint/: Oxlint and Biome over `frontend/src`

```bash
npm i oxlint@1.98.0 @biomejs/biome@2.6.11 --ignore-scripts
oxlint -c oxlintrc.json <repo>/frontend/src --format=unix            # oxlint-output.txt
biome lint --config-path=. --max-diagnostics=0 --reporter=summary <repo>/frontend/src   # biome-summary.txt
```

`oxlintrc.json` approximates the repo's `eslint.config.js` (ESLint recommended, typescript-eslint recommended without type information, react-hooks, react-refresh) with Oxlint's built-in rules. `biome.json` is Biome's own recommended set plus its React domain, to show how far Biome's defaults are from the repo's current rules. ESLint itself was not run, because it is listed in the frontend's `package.json`.

## repo/: this frontend's own tools, timed

Run on 2026-12-17 against `frontend/` at `9ace387`, in scratch copies outside the repo, same machine. Each copy ran `npm ci --ignore-scripts` (493 packages). Every row in `results.jsonl` came from `python3 -I t.py <label> <command>`: wall time, CPU time and peak memory of the command and its children.

| Labels | What ran |
|:--|:--|
| `tsc6-*` | `npx tsc -b` (TypeScript 6.0.3). `cold` removes `node_modules/.tmp` first. |
| `tsc7-*` | `tsc -b` from `typescript@7.0.2`, installed in its own folder. `asis` is the repo's config (fails on `baseUrl`); `nobaseurl` applies `ts7-tsconfig.diff`. |
| `*-incr-*` | Both tsconfigs with `"incremental": true` added, to see whether a second run can skip work. |
| `eslint-*`, `oxlint-*` | `npx eslint .` (the repo's config); `oxlint -c ../lint/oxlintrc.json .` (1.98.0). |
| `vitest4-*` | The repo's `vitest.config.ts`, Vitest 4.1.12, forks unless the label says threads, default worker count. `related-*` is `vitest related --run <file>`. |
| `vitest5-*` | A copy with `vitest@5.1.2` and `@vitest/coverage-v8@5.1.2`, no config change. `sincelastrun-*` uses `--sinceLastRun` after one priming run. |
| `vite-build-*` | `npx vite build`. `-compiler-` is a copy with `compiler-trial.diff` applied (`@rolldown/plugin-babel@0.2.4`, `@babel/core@7.29.7`, `babel-plugin-react-compiler@1.0.0`). |
| `vitest4-compiler-full` | The full suite with the same compiler preset added to `vitest.config.ts`. |

Files: `vitest-slowest-files.txt` (per-file times from a JSON-reporter run), `compiler-summary.txt` (what the compiler compiled, skipped and broke). The tests read `backend/tests/Fixtures`, so that folder was copied beside each scratch `frontend/`.

Limits: Node 22.23.5 on 4 cores with no memory cap. `verify.sh` runs Node 26 in a capped container (2 GB and 2 Vitest workers in a lane), so its times will be longer. One run per row unless the labels number them.

## repo3/: third pass, 2026-12-20

Same machine type (4 cores, 15 GB, Node 22.23.5), a fresh scratch copy of `frontend/` at `05b7bb0` (unchanged since 2026-12-11) after `npm ci --ignore-scripts`, with the owner's yes of 2026-12-20. Rows in `results.jsonl` come from `python3 -I t.py <label> <command>`.

| File or label | What ran |
|:--|:--|
| `vitest4-forks-w2`, `vitest4-threads-w2` | The full suite at `--maxWorkers=2`, a lane's worker count, forks and threads. |
| `vitest4-forks-w4`, `vitest4-threads-w4-run1` | The full suite at the default 4 workers, to compare both pools on one machine. |
| `related-importpreview-w2-before`, `-after` | `vitest related --run --maxWorkers=2 src/components/workspace/ImportPreviewDialog.tsx`, before and after the split. |
| `workspace-orig-only-w2`, `workspace-split-only-w2` | `WorkspacePage.test.tsx` alone, then its four split files alone. |
| `split-workspace-test.py`, `split-failure.txt` | The script that split the file, and the 4 failures the split run showed. |
| `lazy-signin.diff`, `build-sizes.txt` | The `React.lazy` change to `App.tsx` and `vite build` chunk sizes with and without it. |

`rollup-plugin-visualizer@7.3.0` was installed with `--no-save` for the per-folder size breakdown. Node 26 and the container's memory cap were not reproduced.
