# U1 lab

Scratch work behind [../U1-animation-performance.md](../U1-animation-performance.md). Nothing here is wired into the app. The pages are stand-ins built to match the app's markup and CSS, except the Sakuga pages, which load the real `frontend/src/lib/sakuga` code (types stripped on the fly by `server.mjs`).

Environment of every result here (2026-12-17): `@sparticuz/chromium` 158.0.1 (HeadlessChrome 158.0.8127.0, headless shell), SwiftShader software GL, 4-core Linux VM, viewport 1440×900, devicePixelRatio 1 unless the variant says `dsf2`. No real GPU, so treat the numbers as relative (A against B on the same machine), not as what the owner's laptop does.

## Run

```sh
npm install                       # puppeteer-core, @puppeteer/browsers, @sparticuz/chromium only
node server.mjs ../../../../frontend/src 8090 &   # serves pages/ and the real Sakuga engine
node run.mjs reveal --cpu=1,4                     # built-ins: reveal, pulse, svg, idle
node run.mjs sakuga --cpu=1,4                     # or any file in scenarios/
node gov.mjs > results/governor.txt               # governor step-down test
node alpha.mjs > results/duelist-alpha.txt         # proof that the Duelist field is hidden
node recipe/check-recipe.mjs 'http://127.0.0.1:8090/reveal.html?mode=width'  # the e2e recipe's CDP calls, through puppeteer
node summarise.mjs                                # rebuilds results/SUMMARY.md from results/*.jsonl
pkill -f "node server.mjs"
```

Each run appends one JSON line per variant and CPU rate to `results/<scenario>.jsonl`.

## What is measured

`lib/measure.mjs` records a Chrome trace and a page probe for a fixed window (default 4 s after a 1.5 s warm-up; some scenarios set their own):

- **main ms/s**: time per second of wall time the renderer main thread spends in tasks, split into script, style, layout and paint. 1000 means the thread is never free.
- **raster, GPU, compositor, viz**: the same for the other threads. In this build raster runs on the GPU process thread (`RendererRasterWorker` on `Chrome_InProcGpuThread`). **ALL** is their sum.
- **layouts/s, paints/s**: count of Layout and Paint events.
- **rAF fps, p95 gap**: from a `requestAnimationFrame` loop in the page.
- **LoAF n / max**: Long Animation Frames (over 50 ms) seen by a `PerformanceObserver`.
- CPU slowdown uses `Emulation.setCPUThrottlingRate`, which slows only the renderer main thread.

Do not trust the trace's dropped-frame percentage here: composited animations on a page taller than the viewport were reported as dropped every frame even at a steady 60 fps (`pages/spin-bare.html` against `pages/spin-x.html`).

## Files

- `pages/`: test pages. `sakuga.html` takes `level`, `engine` (before, after, scale1, waapi), `pattern` (send, fail, type), `dark`, `shake=off`, `shakefix` and `governor=1`. `duelist.html` takes `mode` (today, still, nofield, opaque), `batch=1` and `switch` (none, fade, circle, disc). `renderer.js` is the software-renderer check.
- `patches/engine-after.mjs`: the engine changes tested (guard rects cached 250 ms, particles compacted in place, canvas hidden when idle, shake through `element.animate`). `server.mjs` refuses to serve if a patch no longer applies to the current engine.
- `recipe/frameBudget.ts`: the Playwright helper proposed for `e2e/`. Not run under Playwright here (Playwright is not installed in this lab); `check-recipe.mjs` runs the same CDP calls.
- `results/`: raw lines, `SUMMARY.md` tables, and the text outputs named above.
