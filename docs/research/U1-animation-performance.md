# U1 What animates in Postboy and how to make it cheap

> **Read first:** `00-context.md`. **Goal:** a measured, ranked plan for making every animation smooth in Chrome, Brave, Firefox and Safari, on laptops without a strong graphics card, without losing the look the owner likes.

## Why it matters

The owner said twice (Firefox, then his own Brave) that animations lag. One fix shipped on 2026-12-08 (no blur, blend or filter on moving layers) but nobody measured frame times before or after, and the owner has not confirmed the result. The owner's rule: *smoothness beats a costly detail*, but effects must stay **obvious** and may sit on everyday actions.

## What animates today (code inventory, 2026-12-15)

| Area | Mechanism | Risk noted |
|:--|:--|:--|
| Sakuga anime effects (optional, off by default) | One full-window canvas, `requestAnimationFrame`, up to 520 particles, pixel ratio capped at 1.25 | Medium. Also a screen shake on the whole app root and a flash and edge overlay (CSS keyframes). No `visibilitychange` check of its own. |
| Sign-in stage, dark (Duelist) | Canvas warp tunnel with 260 stars, drawn every 2nd frame at 1x; three drifting nebula layers, two spinning rings, a sweep; about 14 scenery animations | Medium. A full-stage trail fill each frame. |
| Sign-in stage, light (Wanderer) | Canvas sandstorm, 80 grains, every 3rd frame at half scale; scenery with `steps()` SVG loops | Low. SVG step loops are redrawn, not composited. |
| Theme switch on the sign-in disc | View Transition plus an animated `clip-path` over a snapshot of the whole page | **High** |
| Sign-in success (light, eyelid, warp) | Web Animations on full-screen layers | Medium |
| RGB gamer theme (easter egg) | A moving rainbow strip; static glow shadows on every bordered panel; button hover animating shadow and filter | Medium |
| Dialogs and overlays | `tw-animate-css` fade and zoom, 100 ms | Low |
| Row action reveal in the sidebar | `transition-[width]` on three components | Medium: animates `width`, so the page re-lays out each frame |
| Environment picker pulse | Keyframes on `box-shadow` | Low to medium |
| Spinners, skeletons, tab dots | `animate-spin` (about 17 places), `animate-pulse` | Low |

Counts: 52 `@keyframes` in `index.css`, 3 canvas scenes, 3 animation loops. Hidden tab: the sign-in loops stop, the effect canvas relies on the browser; CSS infinite animations never pause. Reduced motion: honoured by the effects and sign-in; most in-app spinners and pulses ignore it.

**Contradictions with our own motion budget** (`DESIGN.md`: never animate `box-shadow`, `filter`, `clip-path`, `width`; no blur or blend on moving layers): the environment pulse (`box-shadow`), the three `transition-[width]` rows, the theme circle (`clip-path`), gamer-theme hover (`box-shadow` and `filter`), `transition-all` on buttons.

## Questions

1. **How to measure honestly.** A repeatable method with numbers anyone can reproduce: Chrome DevTools Performance and the Performance Monitor, the Long Animation Frames API and `PerformanceObserver`, Firefox Profiler, Safari timelines, Playwright with Chrome tracing (CDP) in CI, and CPU and GPU throttling. How do you count dropped frames and compositor time? What is a sensible budget (frame time in ms, percent of dropped frames) for a dense developer tool?
2. **Per mechanism, what is cheap and what is not in 2026**: compositor-only properties (`transform`, `opacity`), `will-change` and layer count, `content-visibility`, `contain`, canvas 2D versus OffscreenCanvas in a worker versus WebGL/WebGPU for particles, Web Animations versus CSS, scroll-driven animations, View Transitions (what is actually expensive in them), SVG animation. Evidence from browser engineers' posts and measurements.
3. **For each risky item above**: the cheapest replacement that keeps the look (for example, a `clip-path` reveal replaced by a scaled, transformed overlay).
4. **Canvas particle engine**: the standard tricks (object pooling, avoiding garbage collection, batching draw calls, sprite sheets, skipping offscreen work, adaptive quality that drops particles when frames slip, pausing on `visibilitychange`). Is an automatic "frame-time governor" that lowers effect quality when the machine struggles a good idea, and how do other apps do it?
5. **Hardware acceleration off or weak machines**: how to detect a software-rendered browser (WebGL renderer string, frame-time probes) and fall back automatically, and what do Brave and Firefox do differently from Chrome?
6. **Battery and heat**: infinite CSS animations on an idle sign-in page. What is the cost, and how do apps pause them when the window is unfocused?
7. **What good effects feel like**: how do apps with celebrated "juice" (game-like UIs, Linear, Raycast, Arc) keep effects obvious yet cheap? Duration, easing and frequency findings from published motion guidance, applied to developer tools.

## Already known

- The owner wants effects to be obvious, even on mundane actions, but never to reward sending more requests.
- Hand-drawn look ("on twos", 40 ms holds) in the light world, shards and HUD in the dark world.

## Hand back

A ranked fix list (biggest frame saving per hour of work first), a measuring recipe the team can add to its end-to-end tests, a proposed frame budget, and a verdict on an adaptive quality governor.
