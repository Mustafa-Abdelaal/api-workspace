# U2 lab

Scratch work behind [U2 JSON response readability](../U2-json-response-readability.md), done 2026-12-17. None of this is product code. It ignores Postboy's code rules on purpose (plain DOM, inline styles) so each piece stays one small file.

## What is here

| Path | What it is |
|:--|:--|
| [`viewers.md`](viewers.md) | The 15-viewer survey behind question 1, with sources |
| [`shots/`](shots/) | Screenshots of the sketches, light (Wanderer) and dark (Duelist) |
| [`prototypes/index.html`](prototypes/index.html) | The sketches. Opens straight from disk. Add `?design=NOW`, `A`, `B` or `C` and `&theme=dark` |
| `prototypes/src/` | Source of the sketches; `build.mjs` inlines the fixture, `shoot.mjs` takes the screenshots |
| `prototypes/fonts/` | JetBrains Mono and Geist (both OFL-1.1, from Fontsource) |
| `fixtures/make-fixtures.mjs` | Makes a Laravel-style paginated order list (`data`, `links`, `meta`) with 50, 500, 2,000 and 20,000 orders, plus `orders-50-drift.json` with six planted contract problems, `bigint.json` and `contract.json` |
| `bench/app.jsx`, `bench/run-bench.mjs` | Today's tree replicated in React 19, against a flat row model in a virtual list (TanStack Virtual 3.15.3) |
| `bench/parse.html`, `bench/run-parse.mjs` | Parsing on the main thread vs in a worker, and the cost of keeping big integers exact |
| `bench/results-*.jsonl` | Raw results, medians of 3 runs |
| `contrast.mjs`, `bench/results-contrast.txt` | Contrast of today's type colours, and how far apart they stay under simulated red-green colour blindness |

The planted problems in `orders-50-drift.json`: `data[3].total` is the string `"129.50"`, `data[7].currency` is missing, `data[12].status` is `"on_hold"` (not in the enum), `data[20].customer.phone` is `null`, `data[31].legacy_ref` and `data[31].items[0].discount` are extra fields.

## Run it

```
npm install --ignore-scripts
npm run fixtures
npm run bench:tree
npm run bench:parse
npm run sketch:shots
```

Machine: 4-core Xeon container, 15 GB, Linux, no GPU. Browser: headless Chromium 158.0.8127.0 from `@sparticuz/chromium` with puppeteer-core 24.43.1. Postboy's desktop shell is Electron 45 with Chromium 156, which I did not run. Expect a laptop to be faster in absolute terms; the ratios are the point.

## Results: today's tree vs a flat virtual list

"Nested" is a replica of `JsonTreeNode.tsx`: a component per node with three `useState` and a focus-store subscription, nested `<div>`s with a left border as the guide, `content-visibility: auto` on leaf rows. "Flat" walks the parsed value once into a row array and renders only the rows in view. Body size is the minified JSON, as Laravel sends it. Panel 800 × 600.

| Body | Opened | Mode | First frame | DOM elements | Expand all | DOM after expand all | Worst scroll step | JS heap |
|:--|:--|:--|--:|--:|--:|--:|--:|--:|
| 41 KB (50 orders) | all | nested | 157 ms | 21,480 | 41 ms | 21,480 | 67 ms | 18 MB |
| 41 KB | all | flat | 33 ms | 650 | 33 ms | 650 | 66 ms | 8 MB |
| 385 KB (500) | depth 2 | nested | 50 ms | 2,136 | **1,023 ms** | **202,526** | **436 ms** | 188 MB |
| 385 KB | depth 2 | flat | 33 ms | 650 | 33 ms | 650 | 70 ms | 7 MB |
| 1.5 MB (2,000) | depth 2 | nested | 114 ms | 8,136 | **4,181 ms** | **805,436** | **2,127 ms** | 751 MB |
| 1.5 MB | depth 2 | flat | 67 ms | 650 | 33 ms | 650 | 65 ms | 41 MB |
| 15 MB (20,000) | depth 2 | nested | 851 ms | 80,136 | not run | — | 199 ms | 156 MB |
| 15 MB | depth 2 | flat | 418 ms | 650 | 82 ms | 650 | 72 ms | 229 MB |

Read with care:
- A "scroll step" is one scroll then two animation frames, so about 65 ms is the floor of the method in headless Chromium, not a measured stutter.
- The flat first frame at 15 MB includes flattening on the main thread. In a worker that part leaves the main thread (next table).
- Today the app only lets a body over 300 KB render after "Show full response anyway", and opens bodies over 100 KB to depth 2. The nested rows over 300 KB show what happens after that click, and what "expand all" costs then.

## Results: parsing and big integers

| Body | `JSON.parse` on main | Same with a lossless reviver | Worker: decode + parse + flatten | Longest main-thread stall meanwhile | Sending the parsed object back instead |
|:--|--:|--:|--:|--:|--:|
| 41 KB | 0.1 ms | 1.8 ms | 0.7 ms | 0.2 ms | 23 ms |
| 385 KB | 1.3 ms | 8 ms | 3.7 ms | 0.1 ms | 40 ms |
| 1.5 MB | 3.4 ms | 25 ms | 10.6 ms | 4.1 ms | 91 ms |
| 15 MB | 38 ms | 261 ms | 116 ms | 6.5 ms | 743 ms |

- Parsing is not the problem below about 10 MB. Painting rows is.
- A worker helps only if it sends back typed arrays (transferred, free), not the parsed object (structured clone, 743 ms at 15 MB).
- The lossless reviver costs about 7×, so run it only when the body has a long digit run, or keep the numbers' source text from the flatten step.

Big integers in Chromium 158: plain `JSON.parse` turns `1234567890123456789` into `1234567890123456800` and `9007199254740993` into `9007199254740992`. A reviver reading `context.source` gets the exact text back, and `JSON.rawJSON` can write it out again unchanged. Both are in Chromium since 114, so Electron 45 has them (reported from MDN compatibility data; I ran Chromium 158, not Electron).

## The sketches

All four use the same 50-order body with the six problems planted.

| Design | Light | Dark |
|:--|:--|:--|
| Today's tree (fully open, as today under 100 KB) | [now-light](shots/now-light.png) | [now-dark](shots/now-dark.png) |
| A, conservative | [a-conservative-light](shots/a-conservative-light.png) | [a-conservative-dark](shots/a-conservative-dark.png) |
| B, bold | [b-bold-light](shots/b-bold-light.png) | [b-bold-dark](shots/b-bold-dark.png) |
| C, table-first | [c-table-first-light](shots/c-table-first-light.png) | [c-table-first-dark](shots/c-table-first-dark.png) |

The sketches respond to clicks: chevrons fold, the "Fold to" buttons work, the sticky lines and the path bar follow the scroll, the rail in B jumps, hovering a folded node in B opens the peek, and table rows in C expand. Keyboard use is not built. The real tree's keyboard model (roving tabindex, arrow keys) should carry over unchanged.

The PNGs in `shots/` are committed with `git add -f`, because the repo's root `.gitignore` ignores `*.png` (as for the audit screenshots in `docs/audits/`).
