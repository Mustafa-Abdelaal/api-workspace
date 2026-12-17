# U1 What animates in Postboy and how to make it cheap

Research for [../U1-animation-performance.md](../U1-animation-performance.md), done 2026-12-17. Lab, raw numbers and run commands: [U1-lab/](U1-lab/README.md).

Labels: **verified** means I measured it in the lab or read it in the source myself on 2026-12-17. **Reported** means a source says it and I did not test it. **Guess** means my judgement. Source numbers like [S3] point to the list at the end. Every lab number comes from one machine: Chromium 158 headless with SwiftShader software rendering (no graphics card), 4 cores, 1440×900. "4x" means the main thread slowed four times. Use the numbers to compare A with B, not as what the owner's laptop does [S37].

## Answer in five lines

1. The worst item is the theme circle on the sign-in disc: at 4x it froze the page for up to 1.34 s. A disc grown with `transform` keeps the look at 58 fps, with its longest frame at 53 ms (verified).
2. Next by saving per hour: delete the dark stage's hidden field, which costs about 40% of the stage's CPU and is covered by the canvas within 1 s. Run the screen shake through `element.animate`, which cuts style work from 54 to 8 ms/s. Swap the `width` row reveal for an overlay, which halves main-thread time (all verified).
3. "Crazy mode" in the RGB theme, which the inventory misses, drops the page to 1 fps for 6 s. Fix it or remove it (verified).
4. No always-on quality governor. In my tests one stepped down only when the CPU was slowed 20 times. The jank I found comes from single long frames, and a governor reacts only after they happen. Choose quality once at startup instead, from the renderer string and a two-second probe (verified result, guess as policy).
5. Budget for every effect, checked at 4x in CI: no Long Animation Frame over 50 ms, 95th-percentile frame gap at or under 20 ms, and main thread under 400 ms/s. Ignore Chrome's "dropped frames" percentage, which misreported steady 60 fps as dropped in this setup (verified).

## What I found

### 1. How to measure honestly, and what budget to use

**What works (verified in the lab).** I ran three measures together:

- a Chrome trace through CDP, summing the time each thread spends busy
- a `requestAnimationFrame` loop in the page, reporting the 95th-percentile gap between frames
- a `PerformanceObserver` for Long Animation Frames (LoAF), which flags any frame over 50 ms with its scripts attached [S1][S2]

On a busy dense screen the three agree. The `width` reveal at 4x showed 795 ms/s of main-thread time, a 33 ms p95 gap (every other frame missed) and 47 layouts per second. The overlay version showed 395 ms/s and a 16.8 ms gap.

**What misleads (verified).** The trace's frame states reported every frame as dropped for a composited spinner on a page taller than the window, while the page ran at a steady 60 fps. The same spinner on a short page read as fully presented. A canvas drawn every second frame read as about 17% dropped. So "percent dropped frames" [S3][S4] is not a safe pass or fail signal in headless CI. Main-thread ms/s, LoAF and frame gaps were stable from run to run.

**CPU slowdown.** `Emulation.setCPUThrottlingRate` slows only the renderer main thread (verified: the GPU and raster threads kept their pace). So 4x tests main-thread work such as script, style, layout and paint, not GPU fill rate. Playwright exposes Chromium tracing (`browser.startTracing`) and CDP sessions, but only for Chromium [S5]. Firefox and Safari can run only the in-page part (frame gaps and LoAF where supported). LoAF shipped in Chrome 123 [S2]. I could not confirm that Firefox or Safari support it (see "What I could not find out").

**Budgets elsewhere (reported).**

- Android counts frames over 16 ms as slow (at 60 Hz) and frames over 700 ms as frozen [S6].
- Apple calls under 5 ms of hitch time per second good, 5–10 ms worth investigating and over 10 ms critical [S7].
- Chrome's LoAF threshold is 50 ms [S2].

**Proposed budget (guess, set from the lab numbers).** Check each effect at 4x CPU in Chromium CI:

| Check | Limit | Why |
|:--|:--|:--|
| Long Animation Frames during the effect | 0 over 50 ms | The theme circle (9 LoAFs, max 1,340 ms) and the shake (8, max 89 ms) fail. Every fixed version passes or nearly passes: the disc had 1 at 53 ms, the WAAPI shake 2 at 55 ms. |
| p95 frame gap | ≤ 20 ms | One missed frame now and then is fine. The `width` reveal (33 ms) fails. |
| Main thread | ≤ 400 ms/s | Leaves more than half the thread for input. The `width` reveal (795) fails and the overlay (395) passes. |
| Idle screen, no effect running | main ≤ 60 ms/s at 1x | An empty workspace sat at 24 and one spinner at 48. This catches a forgotten infinite animation. |

The recipe is [U1-lab/recipe/frameBudget.ts](U1-lab/recipe/frameBudget.ts): `startFrameProbe(page, { cpuSlowdown: 4 })`, do the action, then `stop()` returns `longFrames`, `p95GapMs` and `mainBusyMsPerSec`. I checked its CDP calls through puppeteer (`results/recipe-check.txt`). The width reveal read 779 ms/s and 33 ms, the overlay 403 ms/s and 17 ms, and the theme circle 4 long frames with the longest at 1,195 ms. It has not run under Playwright, because Playwright is not installed in this lab.

**Correction to the brief.** The brief says nobody measured the 2026-12-08 fix. Commit `ee9d43b` records before and after frame times on the same kind of headless setup: dark sign-in 82.3 → 31.8 ms per frame, RGB theme 136.4 → 16.7, anime level 158.5 → 34.3 [S35]. Its harness was not committed, and the owner has still not confirmed the result in Brave on real hardware.

### 2. What is cheap for each mechanism in 2026

All rows below are verified in the lab unless marked. "Composited" in Chrome's sense [S8] did not mean free.

| Mechanism | Measured cost (1x unless noted) | Verdict |
|:--|:--|:--|
| `transform` or `opacity` on a div | No paints. ALL 80 against 36 ms/s with nothing running. | Cheap. Still a per-frame main-thread tick, below. |
| The first infinite animation on a page | Main 24 → 48 ms/s at 1x and 63 → 195 at 4x for one spinner. 16 spinners: 57 and 208. | The first one costs most. My guess at why: while any animation runs, Chromium runs its style and paint steps every frame. |
| `transform` on an SVG `<g>` with `linear` timing | 60 layouts/s. Main 152 ms/s at 4x. | Not free: SVG transforms go through layout. Chrome says SVG transform animations are accelerated from Chromium 89 [S8], but the layouts still happen. |
| The same with `steps(42)` | 6 layouts/s, main 92 at 4x | Cheap. Most of the sign-in scenery already steps. |
| SVG `stroke-dashoffset`, `linear` | 120 paints/s and 64 rasters/s. ALL 136. | Costly. With `steps(26)`: 20 paints/s, ALL 69. |
| `box-shadow` keyframes | Main 175 (1x) and 465 (4x), 107 paints/s | Costly. An opacity and scale pseudo-element gives the same glow at main 55 and 204, 2.7 paints/s [S11]. |
| Animating `width` | Main 201 (1x) and 795 (4x), 47 layouts/s, p95 33 ms at 4x | Most costly per element. A transformed overlay costs 100 and 395. |
| `clip-path` reveal | Main 61, but raster 44 ms/s and about 59 rasters/s | Moves the cost to raster. In this build it was not composited. A Chrome engineer posted on 2026-08-26 that clip-path animations "are now composited", with no version given [S9]. My Chromium 158 build did not show it, neither for an element nor for a view-transition pseudo-element. |
| View Transition with a fade | ALL 410 against 302, LoAF max 71 ms at 4x | Acceptable. View transitions work in every major engine since Firefox 144 [S15]. My guess is that most of the cost is capturing snapshots of the whole page. |
| View Transition with an animated `clip-path` circle (today's theme switch) | ALL 451, 82 rasters/s, 41.8 fps at 4x, LoAF max 1,340 ms | The worst item measured. |
| Canvas 2D, idle but mounted | 39 ms/s against 44 for an empty page | Free when not drawing. The brief's worry that the canvas is never removed costs nothing in Chromium. |
| `will-change: transform` on a shaking app root | No change | Did not help here. |
| `content-visibility`, `contain` | Not measured | These skip layout and paint for offscreen content [S14]. They help long lists, not the effects here (guess). |
| OffscreenCanvas in a worker | Not measured | Moves canvas drawing off the main thread. Available in all major browsers since March 2023 [S13] (reported). The Sakuga engine's script time is 41–93 ms/s at 4x after the cheap patches, so a worker is not worth it yet (guess). |
| WebGL or WebGPU particles | Not measured | Their cost is not drawing but losing a fallback: Chrome now fails WebGL creation on machines without a GPU instead of running SwiftShader [S21] (reported). Canvas 2D is the safer choice for Postboy (guess). |
| Scroll-driven animations | Not used in Postboy | Not tested. |

### 3. The cheapest replacement for each risky item

| Item (brief's inventory) | Replacement | Measured effect | Label |
|:--|:--|:--|:--|
| Theme circle (`AuthLayout.tsx`, view transition plus `clip-path`, 700 ms) | A circle element at the disc that grows by `transform: scale(0→1)` over 500 ms. Switch the theme under it, then fade it out over 200 ms. Or keep the view transition with its default fade. | Disc: 58 fps at 4x, 1 LoAF of 53 ms, ALL 315 against 451. Fade: 56.9 fps, 3 LoAFs, max 71 ms. | verified (replica) |
| Dark stage field (`DuelistBackdrop.tsx`: grid, three nebula blobs, two rings, 190 stars) | Do not render it while the warp canvas runs. The code's own comment says the canvas trail "hides it after a few frames". | Canvas alpha reached 255 at every sampled point after 25 draws (about 0.9 s). Removing the field: ALL 276 → 167 at 1x, main 450 → 283 at 4x, LoAFs 3 → 0. | verified (replica) |
| Screen shake (`engine.ts`: class toggle, `void el.offsetWidth`, CSS keyframes on `#root > div`) | `root.animate(keyframes, { duration: 400 })` with literal pixel values, cancelling any shake still running (`patches/engine-after.mjs`). `element.animate` works in every major browser [S16]. | Bold at 4x: style 54 → 8 ms/s, script 113 → 44, LoAFs 8 (max 89 ms) → 2 (max 55). Anime: style 95 → 14, LoAFs 10 → 4. | verified (real engine) |
| The same shake, tried other ways | `@property` with `inherits: false` for `--shake-amp`, literal keyframes, `will-change` | No gain from any of them. | verified |
| Row reveal (`transition-[width]`, three components) | An absolutely positioned action overlay that fades and slides in (`opacity` plus `transform`), with the row text masked under it. Chrome's own advice is to use scale, not width or clip [S10]. | Main 201 → 100 at 1x and 795 → 395 at 4x. p95 33 → 17 ms. | verified (replica) |
| Environment picker pulse (`box-shadow`, 0.9 s, runs twice) | A `::after` ring animating `opacity` and `scale` | Main 175 → 55 while it runs. It runs only 1.8 s per trigger, so the total saving is small. | verified (replica) |
| RGB hover (brief: animates shadow and filter) | No change needed | The brief is wrong here. The theme's CSS sets `transition: transform .15s ease`, and the computed `transitionProperty` is `transform`, so the glow jumps rather than animates. Hovering still repaints the glow: ALL 183 against 39, at 60 fps. | verified |
| `transition-all` on buttons (`button.tsx`) | `transition-[color,background-color,border-color,translate]` | Not measured. It runs only on hover, focus and press, so the gain is small, but it stops the focus ring (a `box-shadow`) from animating. | guess |
| SVG loops with `linear` timing (gallop, eye turn, card spin, tumble) | `steps(n)` as the rest of the scenery already uses, or move the rotation to an HTML wrapper | SVG `<g>`: layouts 60 → 6 per second | verified (general case); the scenery items themselves not measured |
| Spinners (16 places) and pulses (4) ignoring reduced motion | `motion-reduce:animate-none`, as U5 also recommends [S36] | One spinner adds about 24 ms/s of main at 1x | verified |

### 4. Canvas engine tricks, and whether a governor is a good idea

**The engine is already cheap (verified).** On the real `frontend/src/lib/sakuga` code, every level held 60 fps with a 16.7 ms p95 gap, even at 4x. Script time at 4x for a burst of sends:

| Level | Today | With patches 1–3 |
|:--|--:|--:|
| subtle | 63 ms/s | 41 |
| bold | 90 | 65 |
| crazy | 113 | 68 |
| anime | 118 | 93 |
| typing at anime | 102 | 64 |

The three patches:

1. Cache the protected-area rectangles for 250 ms instead of querying the DOM and calling `getBoundingClientRect` every frame.
2. Compact the particle array in place instead of `filter`, which allocated a new array every frame.
3. Hide the canvas with `display: none` while idle.

MDN's canvas advice [S12] (batch draw calls, avoid state changes and `shadowBlur`) matches what the 2026-12-08 commit already did. Its `alpha: false` tip gave no reliable gain on the dark stage: 156 against 167 ms/s at 1x, but worse at 4x (328 against 283). Lowering the canvas scale cap from 1.25 to 1 at devicePixelRatio 2 made no clear difference.

**The dark stage's warp tunnel** sets `strokeStyle` and `lineWidth` once per star. Grouping the 260 stars into 8 distance bands with one `Path2D` each cut script from 28 to 12 ms/s at 1x and from 107 to 45 at 4x (verified, replica). Particle pooling and sprite sheets were not needed: allocation was not visible in the traces after patch 2 (guess).

**The jank sits outside the canvas.** It comes from the screen shake's forced reflow and from the class toggles on the app root, which restyle the whole app (`impactFrame`, `chromaSplit`, `shakeScreen`). The shake comparison above shows this. My guess at the mechanism is the `offsetWidth` read plus full-app style recalculation. One thing I could not explain: a viewport-sized element that shakes, even by `transform`, still records about 18–23 paints per second.

**Governor (verified test, guess as policy).** I built one modelled on drei's `PerformanceMonitor` [S17]: one-second windows, a window counts as bad when over 25% of frames take more than 20 ms, two bad windows in a row step down one level, and it never steps back up. On the real engine at anime level:

- At 1x, 4x, 6x and 10x it never stepped down.
- At 20x it stepped anime → crazy at 6.3 s, → bold at 8.5 s and → subtle at 10.8 s.

The frames that hurt are single 55–117 ms spikes. They happen at the moment of the effect, and a governor can only react a second or two later. So the verdict is **no continuous governor**. Instead:

- Pick quality once at startup. If the renderer is software (section 5), or a two-second probe of the sign-in stage shows p95 over 25 ms, default the effects to *subtle* and freeze the stage scenery.
- Remember the choice in settings so the user can override it.
- Fix the spikes with the patches above.

This keeps drei's own safety valve, which stops adjusting after a set number of flip-flops and then calls `onFallback` [S17], as a one-way fallback.

### 5. Detecting software rendering, and how Brave and Firefox differ

**Chrome (verified in the lab).** `WEBGL_debug_renderer_info` gave `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) …), SwiftShader driver)`. The check in `U1-lab/pages/renderer.js` matches `/swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen/i` and reported software correctly. Chrome is removing its automatic SwiftShader fallback: WebGL creation fails instead, and Windows moved to WARP, which reports itself as "Microsoft Basic Render Driver" [S21] (reported). So in a current Chrome, `getContext('webgl')` returning `null` is itself a strong sign of no GPU (guess).

**Firefox (reported).** It hides the debug extension under `resistFingerprinting` [S18]. Since Firefox 92 a sanitised renderer string appears under plain `RENDERER` [S19]. I could not confirm whether that sanitised string still says llvmpipe or software.

**Brave (reported).** Since 2026-08-13 Brave replaces the WebGL vendor and renderer with one generic string by default, rolled out in phases [S20]. In the owner's own browser the string check will therefore find nothing, and only a frame probe can tell.

**Electron (guess).** Postboy's desktop app runs Chromium, so the Chrome behaviour above should apply there, but I did not test the packaged app.

**Recommendation (guess).** Check the renderer string first. If it is missing or generic, run a short startup probe: about 120 frames of the sign-in stage, judged by the 95th-percentile gap. Then apply the startup choice from section 4. The `ee9d43b` commit already removed the earlier Firefox-only code path, and one look for every browser is the right call (guess).

### 6. Battery and heat from idle infinite animations

**Cost when idle (verified, CPU only; I could not measure watts).**

| Screen | ALL ms/s at 1x |
|:--|--:|
| Dark sign-in stage today | 276 (about a quarter of one core) |
| Without the hidden field | 167 |
| Without the field and with batched stars | 152 |
| Empty page | 44 |
| RGB theme idle | 84 |
| Plain dark theme idle | 32 |

On a real GPU some of the GPU-process share moves to the graphics chip (guess).

**What already pauses (verified in code).** `sceneLoop.ts` stops the sign-in canvases when `document.hidden`. Browsers pause `requestAnimationFrame` in background tabs [S22]. Chromium on Windows stops rendering a fully covered window [S23] (reported). Electron's `backgroundThrottling` defaults to true [S24], and `electron/main.js` does not change it. WebKit also throttles rAF and CSS animations in views it thinks are not visible [S25]. So the brief's "CSS infinite animations never pause" holds only while the window is visible.

**What still runs (guess).** A window that is visible but not focused keeps every infinite animation going. Raycast is the extreme case: it keeps its window technically visible and turns off WebKit's occlusion detection so its animations start instantly [S25]. Postboy does not need that.

**Cheap rule (guess).** On window `blur` in Electron, or `visibilitychange`, pause the sign-in stage and the RGB strip. Resume on focus. Also honour `prefers-reduced-motion` [S28] for spinners and pulses.

**Low-power modes (reported).** Chrome's Energy Saver lowers the frame rate [S26], and iOS Low Power Mode caps rAF at 30 fps by design [S27]. Effects should be timed by elapsed time, not by frame count. The Sakuga engine already does: it scales by elapsed time, capped at 50 ms a frame (verified in `engine.ts`).

**Crazy mode (verified).** It sets a new inline background colour on every element with a class (2,598 in my replica workspace), every 150 ms, for 6 s. The page ran at 1.3 fps at 1x, with frames up to 595–816 ms. This is a freeze, not just a battery cost.

### 7. What good effects feel like: duration, easing and frequency

**Durations (reported).** Published systems agree on short durations for frequent actions:

- IBM Carbon: 70–110 ms for micro-interactions, 150–240 ms for small moves, 400 ms only for large expansions. Its "productive" easing is `cubic-bezier(0.2, 0, 0.38, 0.9)` [S31].
- Material (Android): 50–200 ms short and 250–400 ms medium [S32].
- Apple's HIG: "In apps, generally avoid adding motion to UI interactions that occur frequently", "Aim for brevity and precision in feedback animations", and "Let people cancel motion" [S30].

**Juice (reported).** Game designers give juice on purpose and sparingly. Vlambeer's "Art of Screenshake" talk sells small shakes in the opposite direction to the action [S33]. Folmer Kelly's "Don't Juice It or Lose It" warns that heavy juice costs immersion [S34].

**What this means for Postboy (guess).**

- Keep everyday actions (send, row hover, tab switch) to 70–240 ms, on `transform` and `opacity` only.
- Save the 400–700 ms moments for rare events: theme switch, sign-in success, a failed send at bold or above.
- Effects stay obvious through contrast and timing, not long duration. A 120 ms flash with a 400 ms horizontal shake reads clearly.
- Keep the shake horizontal-only, as U5 suggests [S36].
- Crazy mode's colour changes at about 6.7 per second over the whole window may fail WCAG 2.3.1, whose limit is 3 flashes per second [S29]. U5 did not cover crazy mode. I did not check it against the luminance and red-flash rules, so this needs a check before anything else is done with it.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| A. Fix the measured hot spots: ranked list below | Removes every long frame I found. Idle sign-in CPU drops about 40%. | About 8–11 h (guess) | Low. Each fix is local and has a lab before-and-after. | None. It removes the brief's five breaches of the motion budget. |
| B. Continuous frame-time governor | Auto step-down on very weak machines | About 4 h plus tuning (guess) | Acts only at 20x slowdown in tests. Can flip-flop. Hides bugs. | None |
| C. Startup quality choice (renderer string plus 2 s probe) | Weak and software-rendered machines start on *subtle* and a still stage | About 2–3 h (guess) | Brave's generic string forces the probe path. The probe adds work at startup. | None |
| D. Move particles to OffscreenCanvas in a worker | Canvas script off the main thread | About 1–2 days (guess) | Two code paths. The shake and flash still run on the main thread. | None |
| E. Move particles to WebGL | Cheaper fill rate on real GPUs | About 3–5 days (guess) | WebGL fails outright without a GPU [S21], so a fallback is needed | None |
| F. Turn effects off by default on every machine | Zero cost | 0 h | Loses the look the owner wants | Breaks the owner's rule that effects stay obvious |

## Recommendation and the cheapest test to prove it

Do A and C, add the budget to CI, and skip B, D and E for now. Ranked by frame saving per hour (hours are guesses):

1. **Theme circle → transform disc or VT fade** (1 h). Longest frame 1,340 → 53 ms at 4x.
2. **Do not render the hidden Duelist field while the warp runs** (0.5 h). Stage CPU −40%.
3. **Crazy mode**: cycle one full-window overlay's opacity through a few coloured layers instead of 2,598 elements, or remove it. Check WCAG 2.3.1 first (1 h). 1 fps → 60 fps (guess for the overlay version).
4. **Shake via `element.animate`**, horizontal-only (1–2 h). Style −85%, LoAFs 8 → 2.
5. **Row reveal → overlay** (2 h, three components). Main −50%, p95 33 → 17 ms.
6. **Engine patches 1–3** (1 h). Script −25 to −40% at 4x.
7. **Batch the warp tunnel** (1 h). Script −58%.
8. **`steps()` on the remaining `linear` SVG loops**, and reduced motion on spinners and pulses (1 h).
9. **Environment pulse → `::after` opacity** (0.5 h). Small total saving, but it clears a budget breach.
10. **`transition-all` → listed properties** on buttons (0.25 h). Hygiene.
11. **Startup quality choice** (option C, 2–3 h).
12. **Pause the stage and the RGB strip on window blur** (0.5 h).

**Cheapest test that would change our minds.** Open the sign-in page in the owner's own Brave on his laptop. In DevTools Performance, set CPU to 4x and switch the theme three times, first today and then with fix 1. If the longest frame today is already under 100 ms on his GPU, the circle is a lab artefact of software rendering: drop it to the bottom of the list and look at what his trace shows instead. This takes ten minutes. Running `frameBudget.ts` in CI on the real app is the next step. It needs the frontend's packages installed, which I did not do.

## What I could not find out

- **Firefox, Safari, WebKit and Brave**: not measured. The proxy blocked their downloads, and Chrome for Testing too.
- **Real hardware and GPUs**: not measured. All numbers are software-rendered headless Chromium 158.
- **The real screens**: not measured. I did not install the frontend's packages, so every number except the Sakuga engine comes from replica pages built to match the code. The Wanderer stage, the light sign-in success animation and the eyelid and warp success layers were not measured at all.
- **The shake's leftover repaints**: why a shaking viewport-sized element repaints 18–23 times a second.
- **Clip-path compositing**: whether the composited clip-path work reported on 2026-08-26 [S9] covers view-transition pseudo-elements, and in which Chrome version.
- **Firefox's renderer string**: whether its sanitised `RENDERER` still names llvmpipe or software.
- **LoAF outside Chrome**: whether Firefox or Safari support it.
- **Crazy mode and WCAG 2.3.1**: whether it actually fails. I did not run the luminance and red-flash calculation.
- **Watts and heat**: only CPU time stands in for them.
- **Linear and Arc**: no published motion guidance from either that I could read. Raycast's post covers throttling, not motion design [S25].

## Sources (link, date, what it was used for)

Ages are counted to 2026-12-17. "Checked" means I opened the page on that date or on 2026-12-14 to 2026-12-17 through a stored copy.

| # | Source | Source date (age) | Used for |
|:--|:--|:--|:--|
| S1 | [MDN: Long animation frame timing](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API/Long_animation_frame_timing) | modified 2026-10-22 (2 months) | LoAF fields and use |
| S2 | [Chrome: Long Animation Frames API](https://developer.chrome.com/docs/web-platform/long-animation-frames) | updated 2024-10-14 (2 years) | 50 ms threshold, Chrome 123 |
| S3 | [web.dev: Towards an animation smoothness metric](https://web.dev/articles/smoothness) | 2021-11-03 (5 years, **old**) | "Average percent dropped" definition |
| S4 | [Chrome DevTools: Performance features reference](https://developer.chrome.com/docs/devtools/performance/reference) | 2025-04-03 (20 months) | Dropped and partially presented frames |
| S5 | [Playwright: Browser class](https://playwright.dev/docs/api/class-browser) | undated, current docs | `startTracing` is Chromium only, since v1.11 |
| S6 | [Android: Slow rendering](https://developer.android.com/topic/performance/vitals/render#frozen-frames) | updated 2026-12-03 (2 weeks) | 16 ms slow and 700 ms frozen frames |
| S7 | [Apple WWDC20 10077: Eliminate animation hitches](https://developer.apple.com/videos/play/wwdc2020/10077/) | June 2020 (6 years, **old**) | Hitch ratio thresholds |
| S8 | [Chrome: Updates in hardware-accelerated animation](https://developer.chrome.com/blog/hardware-accelerated-animations) | 2021-02-22 (5 years, **old**) | Composited properties, SVG from Chromium 89 |
| S9 | [paint-dev: Moving clip-path to the compositor](https://groups.google.com/a/chromium.org/g/paint-dev/c/3bXUo0X3C5I) | post 2026-08-26 (4 months) | "clip-path animations are now composited" |
| S10 | [Chrome: Performant expand and collapse](https://developer.chrome.com/blog/performant-expand-and-collapse) | updated 2017-03-23 (9 years, **old**) | Scale instead of width or clip, for the reveal |
| S11 | [Tobias Ahlin: How to animate box-shadow](https://tobiasahlin.com/blog/how-to-animate-box-shadow/) | 2015 (11 years, **old**; confirmed by my own measurement) | Pseudo-element opacity trick |
| S12 | [MDN: Optimizing canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas) | modified 2026-12-13 (days) | Batching, state changes, `alpha: false` |
| S13 | [MDN: OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas) | modified 2024-10-26 (2 years) | Worker rendering, available since March 2023 |
| S14 | [MDN: content-visibility](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/content-visibility) | modified 2026-11-10 (5 weeks) | Skips offscreen rendering, Baseline 2024 |
| S15 | [web.dev: Same-document view transitions are Baseline](https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available) | 2025-10-16 (14 months) | View transitions in all engines from Firefox 144 |
| S16 | [MDN: Element.animate()](https://developer.mozilla.org/en-US/docs/Web/API/Element/animate) | Baseline since March 2020 | The WAAPI shake works everywhere |
| S17 | [drei: PerformanceMonitor](https://drei.docs.pmnd.rs/performances/performance-monitor) | undated | Governor design: windows, flip-flops, `onFallback` |
| S18 | [MDN: WEBGL_debug_renderer_info](https://developer.mozilla.org/en-US/docs/Web/API/WEBGL_debug_renderer_info) | modified 2026-10-30 (7 weeks) | Disabled under Firefox's `resistFingerprinting` |
| S19 | [Bugzilla 1722113](https://bugzilla.mozilla.org/show_bug.cgi?id=1722113) | 2021 (5 years, **old**) | Firefox 92 sanitised `RENDERER` |
| S20 | [Brave: protections against GPU fingerprinting](https://brave.com/privacy-updates/38-webgl-webgpu-fingerprinting-protections) | 2026-08-13 (4 months) | Generic WebGL renderer string by default |
| S21 | [blink-dev: Intent to Remove SwiftShader fallback](https://groups.google.com/a/chromium.org/g/blink-dev/c/yhFguWS_3pM) | 2025-02-13, update 2025-07-09 (17 months) | WebGL fails without a GPU; Windows uses WARP |
| S22 | [MDN: requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) | modified 2026-08-21 (4 months) | Paused in background tabs |
| S23 | [Chromium: Windows native window occlusion](https://chromium.googlesource.com/chromium/src/+/master/docs/windows_native_window_occlusion_tracking.md) | undated | Covered windows stop rendering |
| S24 | [Electron: WebPreferences](https://www.electronjs.org/docs/latest/api/structures/web-preferences) | undated, current docs | `backgroundThrottling` defaults to true |
| S25 | [Raycast: A technical deep dive into the new Raycast](https://www.raycast.com/blog/a-technical-deep-dive-into-the-new-raycast.md) | 2026-05-14 (7 months) | WebKit throttles rAF and CSS when not visible |
| S26 | [Chrome: Memory and Energy Saver modes](https://developer.chrome.com/blog/memory-and-energy-saver-mode?hl=en) | updated 2022-12-08 (4 years, **old**) | Energy Saver lowers the frame rate |
| S27 | [WebKit bug 215745](https://bugs.webkit.org/show_bug.cgi?id=215745) | 2020-08-21 (6 years, **old**) | iOS Low Power Mode caps rAF at 30 fps |
| S28 | [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion) | modified 2026-12-10 (1 week) | Reduced motion |
| S29 | [W3C: Understanding SC 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) | updated 2025-09-17 (15 months) | Three flashes per second |
| S30 | [Apple HIG: Motion](https://developer.apple.com/design/human-interface-guidelines/motion.md) | change log 2025-09-09 (15 months) | Frequent actions, brevity, cancel |
| S31 | [IBM Carbon: Motion](https://carbondesignsystem.com/elements/motion/overview/) | updated 2026-08-12 (4 months) | Duration tokens and easing curves |
| S32 | [Material Components Android: Motion.md](https://raw.githubusercontent.com/material-components/material-components-android/master/docs/theming/Motion.md) | undated | Short 50–200 ms, medium 250–400 ms |
| S33 | [Game Developer: Vlambeer co-founder on better action games](https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games) | 2014-01-02 (12 years, **old**) | Art of Screenshake |
| S34 | [Game Developer: Indies, resist the urge to juice it](https://gamedeveloper.com/design/video-indies-resist-the-urge-to-juice-it-or-lose-it-) | 2014-10-17 (12 years, **old**) | The case against heavy juice |
| S35 | Postboy repo at `88e2787`: commit `ee9d43b` (2026-12-08); `frontend/src/lib/sakuga/engine.ts`, `registry.ts`; `components/auth/DuelistBackdrop.tsx`, `AuthLayout.tsx`, `DuelistScenery.tsx`, `WandererScenery.tsx`; `lib/funMode.ts`, `lib/sceneLoop.ts`; `components/workspace/TopBar.tsx`; `components/ui/button.tsx`; `electron/main.js` | read 2026-12-17 | Inventory, code facts, the earlier measurement |
| S36 | [U5 accessibility baseline](U5-accessibility-baseline.md) | 2026-12 (peer research) | Horizontal shake, reduced-motion counts |
| S37 | [U1-lab results](U1-lab/results/SUMMARY.md) | measured 2026-12-17 | Every lab number in this report |
