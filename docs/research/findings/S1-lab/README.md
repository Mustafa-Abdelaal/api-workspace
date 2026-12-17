# S1 lab

Scratch tests behind `../S1-frontend-stack.md`, run on 2026-12-17 on a 4-core 2.3 GHz Xeon cloud machine (15 GB RAM, Node 22.23.5). Nothing here touches the app; nothing from `frontend/package.json` was installed.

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
