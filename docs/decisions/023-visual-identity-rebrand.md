# ADR-023 — Visual Identity Rebrand: The Duelist / Wanderer Dual-World System

**Date:** 2026-08-30
**Phase:** N/A — cross-cutting design initiative, not phase-6-scoped work
**Status:** Ready for implementation — all open questions resolved (§7), nothing in this doc is merged yet

**Live reference artifact (canonical for exact visual/interaction behavior):**
https://claude.ai/code/artifact/0e32752d-0ee3-4616-91e7-49f08933154f
*(A static HTML/CSS/JS mockup, hand-tuned across 13 rounds of live user feedback. Where this doc and the artifact ever disagree, the artifact's actual source — view-source it — wins; this doc can drift, the artifact is the thing that was actually clicked through and approved.)*

---

## 0. Read this first — guardrails

Whoever implements this: these constraints are non-negotiable and independent of anything else in this doc.

1. **HTTP method colors are frozen.** `docs/rules/postman-ui.md`: GET→blue, POST→green, PUT→yellow, DELETE→red. Nothing in this rebrand touches those Tailwind classes or the concept of method-color semantics. The new brand accent (cyan/orange) is a *different* color system that happens to share the canvas with method badges — they must never compete for the same hue, which is exactly why orange (not blue) was chosen for the light theme's brand color.
2. **The theme mechanism already exists — reuse it, don't reinvent it.** See `docs/decisions/003-theme-system-implementation.md`: `useUIStore().theme: 'dark' | 'light'` (Zustand), applied as a `.dark` class on `document.documentElement`, Tailwind `@custom-variant dark`, oklch tokens in `frontend/src/index.css`, `localStorage` key `theme`. This ADR replaces token *values* (and adds a few new ones for the login page specifically). It does not add a new state store, a new class strategy, or a new persistence key.
3. **Tailwind + shadcn/ui exclusively, lucide-react for icons** (CLAUDE.md rule 6). The reference artifact is vanilla CSS/canvas/inline SVG because it's a throwaway mockup tool — none of that is meant to be copy-pasted as-is. Production code translates every value here into Tailwind utilities / `index.css` tokens / small React components.
4. **Docs-sync rule 11 applies.** This changes user-visible behavior (new login experience, a theme toggle that's now a big clickable disc instead of just a top-bar icon). Update README/handbook in the same PR that ships it.
5. **This is a big, unscoped task.** Section 4 is explicit about what's actually been designed (the login page — fully) versus what's only a recommendation (the rest of the app). Don't let "full app theme overhaul" quietly become "reskin every component" without the open questions in §7 being answered first.

---

## 1. Origin

Built across 13 rounds in a single Claude Code chat session, each round a real design artifact the user reacted to (approved, rejected, or redirected) before the next was built. Section 5 lists what was explicitly tried and rejected — read it before proposing anything that sounds like those ideas; it's already settled.

---

## 2. Brand identity

### 2.1 Name & positioning
**Postboy** — "Contract-first API workspace" (existing tagline, unchanged; currently lives in `frontend/src/components/auth/AuthLayout.tsx`).

### 2.2 The mark: "Bolt Dart"

A single glyph, no letters, no ring/frame around it:

```
<svg viewBox="0 0 64 64"><polygon points="40,2 14,30 27,30 18,62 50,26 33,26" fill="currentColor"/></svg>
```

- **Two colorways only** (no half-and-half, no gradient blend — confirmed explicitly by the user): Duelist cyan `#63E6FF`; Wanderer orange `#C2410C`.
- **Favicon:** the bare glyph alone, no badge/frame, theme-appropriate color — replaces the current `frontend/public/favicon.svg` (an envelope + send-arrow, which is the whole reason the app currently reads as a mail client rather than an API tool). A static SVG favicon can't watch the app's own theme state, only the OS `prefers-color-scheme` — decide in implementation whether that's good enough or whether the favicon just picks one colorway permanently.
- **Where it must NOT appear:** as a letter/monogram, as a mascot/character, as a "target/beacon" ringed badge. All three were tried and rejected — see §5.

### 2.3 Wordmark: the Bolt standing in for the "T"

**POS[bolt]BOY** — the Bolt Dart glyph, enlarged, sits where the letter T goes.

Confirmed variation: **D — "Interlocking Strike"**. At the login page's title-card scale (52px Rajdhani 700 letters):

```css
.tc-bolt.interlock{ width: 42px; height: 70px; margin: 0 -9px -10px; position: relative; z-index: 1; }
```

At the smaller in-stage wordmark scale (30px letters), the same ratio scaled down:

```css
.brand-wordmark .bolt{ width: 26px; height: 42px; margin: 0 -2px -6px; }
```

Two type-design rules produced these numbers — apply them if this needs re-tuning at any other scale:

1. **Overshoot.** A pointed diagonal shape has to extend slightly past the surrounding letters' cap-height *and* dip slightly below the baseline to read as the same visual size — the identical optical correction a capital A or O gets in almost every typeface (flat-topped shapes look bigger than pointed ones at equal height, so pointed ones get built taller to compensate).
2. **Tight kerning.** The gap on both sides has to be pulled in (negative margin) so the glyph reads as filling one letter's slot, not floating in dead space next to the word.

**Precedent, for confidence this isn't a gimmick:** KISS's logo renders the two "S"s as lightning bolts that don't literally resemble an S at all — positional context (a person's brain filling in "this word is KISS") does the reading, not literal glyph resemblance. Same principle here: the bolt doesn't need to look like a T.

### 2.4 Typography

| Role | Face | Notes |
|:--|:--|:--|
| App UI (unchanged) | Geist Variable (`--font-sans`), JetBrains Mono (`--font-mono`) | Current `frontend/src/index.css` fonts. **Do not swap these** for the dense in-app UI (endpoint lists, JSON trees, forms) — none of this rebrand's testing touched that surface, and Geist's small-size legibility is load-bearing there. |
| Login page only | Rajdhani 700 (headings/wordmark), Space Mono (HUD labels/timestamps/eyebrows — same mono family as the rest of the app, reused deliberately for continuity), Manrope (descriptive body copy) | Google Fonts: `family=Rajdhani:wght@500;600;700&family=Space+Mono:wght@400;700&family=Manrope:wght@400;500;600;700` |

**Cinzel was loaded during early exploration** (an "epic desert" idea for Wanderer) **but never actually used in any final `font-family` declaration.** Don't port it in — it's dead weight from an abandoned direction.

### 2.5 Palette — the two worlds

**Duelist (dark theme)** — Master Duel / Blue-Eyes-White-Dragon inspired: ice, chrome, void-black, gold trim.

| Token | Value | Role |
|:--|:--|:--|
| `--d-bg0` | `#04060D` | void black, canvas base |
| `--d-bg1` | `#0A1130` | deep blue-black, gradient inner stop |
| `--d-panel` | `rgba(12,18,38,0.9)` | card surface (glassy, `backdrop-filter: blur(3px)`) |
| `--d-line` | `#2B3E66` | borders/dividers |
| `--d-cyan` | `#63E6FF` | **brand accent** — buttons, glyph, glow, focus |
| `--d-gold` | `#E8C468` | secondary accent — HUD corner brackets, tagline text, rare-card trim |
| `--d-text` / `--d-text-dim` | `#EAF6FF` / `#8FA3C7` | text |

**Wanderer (light theme)** — Dune-inspired desert: warm sand, terracotta, parchment.

| Token | Value | Role |
|:--|:--|:--|
| `--w-accent` | `#C2410C` | **brand accent** — buttons, glyph, links. Chosen specifically at "-700" depth, not a stock "-600" shade — this repo already has a documented finding (CLAUDE.md §9) that Tailwind's default `-600` status colors fail WCAG AA as button/text color on light backgrounds and `-700` clears it comfortably; same logic applied here. |
| `--w-panel` | `rgba(255,251,240,0.92)` | card surface, parchment |
| `--w-line` | `#C98A4A` | borders |
| `--w-text` / `--w-text-dim` | `#3A2313` / `#7A5636` | text |
| `--w-dune-far/mid/near` | `#E3A467` / `#CE8A50` / `#A85F33` | login-page decorative only |

**These hex values do not map 1:1 onto ADR-003's existing oklch tokens** (`--primary`, `--accent`, `--ring`, `--sidebar*`, etc). Converting hex→oklch and deciding which semantic token gets which new value is real implementation work, not pre-solved here — see §4 and §6.

---

## 3. The login page — full behavioral spec

*(The most implementation-ready section — this was built, clicked, and iterated on live, not just described.)*

### 3.1 Structure
`AuthLayout.tsx` becomes a full-bleed animated stage (previously: centered card on a near-empty background). **`LoginPage.tsx`'s actual form — copy, fields, both tabs, footer link logic — is unchanged.** Only the chrome around it changes: same "Email / Password" / "Token" tabs, same placeholders (`you@example.com`, `••••••••`, `Paste your Bearer token here…`), same "Forgot password? Contact your admin." hint, same `config?.registration_enabled` footer branching.

### 3.2 The disc — one element, two jobs

A single circular element, ~118px, fixed top-center. It is simultaneously:
- **The app's icon/brand mark**, and
- **The dark/light theme toggle** — clicking it fires the *existing* `useUIStore` theme-toggle action (the same one `TopBar.tsx`'s Sun/Moon button already calls). Do not add new state for this.

**The theme switch is a circle out of the disc** (LOGIN-STAGE-MOTION slice c, 2026-11-15; the owner *"really LOVE[s] the circle from disk"*). Changed 2026-12-24 (UX-animation-freeze-theme; the View Transitions version froze the page): a solid circle in the new world's sky colour grows by `transform: scale` from the disc's centre to the farthest corner in 0.5s (`cubic-bezier(.65,0,.35,1)`), the theme is swapped under it, and it fades out in 0.2s (`lib/themeCircle.ts`). Only one backdrop is ever mounted. With reduced motion, or without the Web Animations API, the theme swaps instantly. This replaces the earlier plan to mount both scenes and cross-fade them.

**Duelist (dark) state — fixed, never moves:**
```css
background: radial-gradient(circle at 36% 34%, rgba(185,243,255,0.9), rgba(10,17,48,0.97) 46%);
box-shadow: 0 0 0 2px rgba(99,230,255,.55), 0 0 46px 8px rgba(99,230,255,.5);
/* + a thin outer ring: border 1px solid rgba(99,230,255,.32) at inset -7px */
```
A stylized **portal**, not a literal moon — deliberately abstract/sci-fi. This was tried as a literal cratered moon (round 5) and reverted after explicit feedback ("looked better as portal... don't like the craters/imperfections," round 6). **Do not make Duelist's disc lunar.**

**Wanderer (light) state — drifts in a real arc, driven by the actual local clock, independent of which theme is chosen:**

This is Wanderer's *own* internal day/night cycle — separate from the light/dark theme choice. Even while the user has Wanderer selected, the disc shows sun during the day and an actual **lunar** moon at night (craters, phase shadow — the opposite treatment from Duelist, and correct: a real moon belongs in a grounded desert-night scene, a portal belongs in a sci-fi one):

```css
/* sun */
background: radial-gradient(circle at 45% 38%, #FFD27A, #F4A93B 65%, transparent);
box-shadow: 0 0 60px 12px rgba(244,169,59,.5);

/* moon (Wanderer's night — genuinely lunar) */
background:
  radial-gradient(circle at 30% 62%, rgba(70,80,100,.4) 0 6%, transparent 7%),
  radial-gradient(circle at 55% 30%, rgba(70,80,100,.35) 0 5%, transparent 6%),
  radial-gradient(circle at 68% 60%, rgba(70,80,100,.32) 0 8%, transparent 9%),
  radial-gradient(circle at 40% 78%, rgba(70,80,100,.3) 0 4%, transparent 5%),
  radial-gradient(circle at 42% 45%, #EDF1F7 0%, #C7D2E2 40%, #8E99B2 75%, #4E5670 100%);
box-shadow: 0 0 24px 6px rgba(200,210,225,.4);
/* + ::after phase-shadow overlay: radial-gradient(circle at 80% 42%, transparent 0%, rgba(4,6,13,.5) 55%, rgba(4,6,13,.82) 100%) */
```

**Arc math** (sunrise=6, sunset=18 on a 24h clock):
- Day: `t = (hour-6)/12`; night: same formula remapped across the remaining 12h.
- `angle = t·π`; `x = 8% + 84%·t`; `y = 480 - 446·sin(angle)` px, clamped to `Y_MIN=34 / Y_MAX=480` so it never sinks below the dune silhouette or off-stage — this clamp fixed a real bug (the disc "disappearing," per explicit feedback).
- Real local time = `new Date()` at load, continuously advanced. A dev scrub-slider (0–24h + Play loop) was built for previewing the whole day on demand — **this does not ship** (resolved, §7.1). In its place:

**Debug clock override (resolved mechanism, replaces the slider for real users):** expose a global `window.postboyClock = { set(hour: number): void, clear(): void }` in **every** build, including production — not gated behind a dev flag or env check. `set(hour)` immediately pins Wanderer's disc position/coloring and the sky gradient to that hour, bypassing the real clock, until `clear()` is called or the page reloads (real time resumes automatically on reload — no persistence, in-memory only). This is deliberately "weakly protected," not hidden: no visible UI control, nothing documented in-app, reachable only by a user who opens devtools and calls it from the console. Purpose: let the app's owner demo any time of day live (e.g. show the night sky at 2pm) without waiting for it to actually be that hour, without adding a discoverable UI affordance for end users to stumble onto.

**Sky gradient** (canvas fill, top→bottom), interpolated across 7 keyframe stops over 24h:

```js
[{h:0,top:'#141C42',bottom:'#080B1E'}, {h:5,top:'#3A3B66',bottom:'#7A5A78'},
 {h:6.5,top:'#D9C4EC',bottom:'#F3A6B4'}, {h:12,top:'#BFE2FF',bottom:'#F4F8FF'},
 {h:17.5,top:'#E77A5A',bottom:'#7A3A78'}, {h:19,top:'#2A2A55',bottom:'#0E1230'},
 {h:24,top:'#141C42',bottom:'#080B1E'}]
```

This is the **"Celestial, untethered"** direction (full hue travel — lavender dawn, white-gold noon, magenta-orange dusk, true indigo night) that the user picked explicitly over an "orange-anchored" alternative (sky never leaves warm hues). **The rest of the app's chrome (buttons, top bar) stays anchored to `--w-accent` regardless of this cycle — only the login stage's sky and disc read the clock.** This split was the user's own reconciliation and must hold: the brand color never wobbles day-to-day; only a few seconds of login-screen atmosphere does.

### 3.3 The two card shells

Both wrap the *same* form markup/copy.

**Duelist card** — angular, chamfered, glassy:
```css
clip-path: polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px);
background: var(--d-panel); border: 1px solid var(--d-line); backdrop-filter: blur(3px);
/* submit button: linear-gradient(90deg, var(--d-cyan), #3AA9C9), same chamfer at smaller radius, dark text */
```

**Wanderer card** — soft, parchment:
```css
border-radius: 10px; background: var(--w-panel); border: 1px solid var(--w-line);
box-shadow: 0 20px 50px rgba(80,40,10,.28);
/* submit button: solid var(--w-accent), white text, border-radius: 6px */
```

Both: identical tab-switcher behavior (active tab = 2px bottom border in the theme's accent color), identical field pattern (label → input → hint), identical footer link.

### 3.4 Title card (Duelist only)

Appears above the card, Duelist state only:
- The Bolt-as-T wordmark (§2.3, variation D).
- A one-time-per-loop shine sweep across the whole wordmark: `linear-gradient(115deg, transparent, rgba(255,255,255,.75), transparent)` translating left→right over ~5s, clipped by `overflow:hidden` on the word container.
- A thin `40px` gold underline slash beneath it.
- "Contract-first API workspace" in Space Mono, gold, uppercase, letter-tracked.

Wanderer shows the same wordmark, same copy — **no shine sweep, no slash.** The drama is Duelist's personality, not the wordmark's.

### 3.5 Background motion — Duelist ("space")

*Changed 2026-12-24 (UX-animation-freeze-idle): the deepest layers below (hex grid, nebulae, summoning rings, starfield) are now drawn only for the reduced-motion still, without drift, spin or twinkle. The running warp canvas painted over them within a second while they cost about 40% of the stage's CPU.*

Layered back-to-front (order was tuned, keep it):

| Layer | What | Detail |
|:--|:--|:--|
| Deepest | Hex-grid texture | `repeating-linear-gradient` at 60°/-60°/0°, cyan lines @ 46px pitch, whole layer at 14% opacity — gives the scene a "field" texture instead of empty gradient (this fixed the explicit "it's really bare!!" complaint) |
| | 3 nebula blobs | `filter: blur(46px)`, `mix-blend-mode: screen`, cyan/violet/cyan, each on its own slow drift keyframe (70s/85s/95s) |
| | 2 "summoning rings" | dashed circle + solid circle + inscribed hexagon SVGs, 400px/260px, 24%/16% opacity, slow-rotating 100s/140s (one reversed) — the Master Duel HUD reference the user asked for |
| | Deep starfield | 190 twinkling divs, 0.9–2.5s twinkle duration, staggered delays — deliberately dense and fast per explicit request ("greatly increase number and speed") |
| Main | Warp tunnel | canvas, 260 particles radiating from a vanishing point at 50%/30% of the stage, speed 3–10px/frame, motion-blur trail via `rgba(4,6,13,.30)` fill-not-clear each frame |
| | Comets | same canvas; spawn every 6–11s at a random edge, cross at a random diagonal angle — **deliberately not radiating from the center**, so they read as a distinct event from the tunnel particles |
| | Holographic sweep | soft diagonal band, `mix-blend-mode: screen`, passes through every ~13s |
| Front | Gold HUD corner brackets | angular viewfinder-style corners, all 4 corners of the stage, 2px gold, Duelist-only |

**Explicitly removed — do not re-add:**
- A constellation-line overlay (traced polylines cross-fading between two "patterns"). User: *"what are these random lines in space??? they don't make any sense and I don't like them."*
- Ripple/shockwave pulses expanding from the tunnel's vanishing point. User: *"remove ripple pulses, they're distracting and don't fit."*

### 3.6 Background motion — Wanderer ("desert")

Three-layer parallax dune silhouette (SVG wave paths, warm gradient tones lightening far→near), a small ruins silhouette + a pair of birds low in the frame — **deliberately subtle**, this is the actual answer to "Genshin-like, takes a while to appreciate," not a literal UI copy of that game — a sandstorm canvas (80 short angled streak-line particles, wind angle -0.16rad, full clear each frame, no motion-blur trail since the streaks are already line-shaped), the sky-gradient canvas, and the disc (§3.2) drifting behind/through the whole scene, including passing behind the card itself.

### 3.7 Sign-in motion — the stage reacts to you (LOGIN-STAGE-MOTION slices a and b, 2026-11-15)

Designed with the owner against a clickable mock (branch `prototype/login-stage-motion`, never merged; the owner's words are in `docs/product/feedback.md`, 2026-11-14 rows). The login form's behaviour and copy are unchanged; only the chrome reacts.

- **On load** the card rises 12px and fades in (0.5s), once. The rise sits on a wrapper whose classes never change, so nothing re-runs it (in the mock it re-ran on a wrong password and the owner read it as the card glitching).
- **While signing in** the disc's face pulses slowly by **scale only**. Not a brightness filter: a filter lights up a square around the disc's large soft shadow. The button's "Signing in…" is the progress state; there is no loading bar on the card.
- **With the Rinne Sharingan on** the sign-in reaction is a blink beside the pulse: two lids close over the eye from its top and bottom edges, meet in the middle at 45% of the same 0.9s and open again, so the dive still starts on an open eye (`LOGIN-STAGE-MOTION-blink`). The pulse and the blink both start when the request does and run to their own end, so a wrong password that returns early doesn't snap the eye back (`LOGIN-STAGE-MOTION-pulse-finish`).
- **A failed attempt** (either tab) shakes the whole card with the owner's reference shake: sideways only, 0.4s, `cubic-bezier(0.36, 0.07, 0.19, 0.97)`, offsets −1px, +2px, −4px, +4px. No rotation, size, opacity or colour change; the card carries `will-change: transform` so it isn't re-rasterised. The disc dims (opacity, not a filter) for 1.5s; the error text stays as it was. A failure that arrives while the shake or dim is still running restarts it (the classes alternate between two identical keyframes per attempt).
- **Success: the disc is an eyelid.** One lid: the disc's face rolls up from its bottom edge like a garage door (0.55s, ease in and out) with a thin lid-edge line, uncovering the light inside (white in Wanderer, a cyan-white glow in Duelist). Not two lids parting: that blink is kept for the Sharingan. The light then swells from the disc over the whole screen (0.5s, ease-in; Duelist's warp tunnel speeds up meanwhile), the session is set and the route changes underneath, and the light fades onto the workspace (0.45s). The animation starts when the server has accepted the sign-in, so a slow login never loops it; the sign-in request stays pending (the button keeps "Signing in…") until the screen is covered.
- The light is plain DOM on `document.body` (`lib/loginLight.ts`), not part of the login page, because it must outlive the page. Without the Web Animations API nothing animates and sign-in goes straight through; if nothing fades the light within 1.5s it fades itself.
- **Reduced motion:** no rise, shake, pulse or blink; the success light is a plain fade over the screen and back.

### 3.8 Scenery — more objects in both worlds (LOGIN-STAGE-MOTION slice d, 2026-11-15)

The owner asked for *"more details to the scenery and more objects"*, not more particles (the mock's extra comets and stars were dropped), and kept every object the mock offered. All are inline SVG drawn in code (`WandererScenery.tsx`, `DuelistScenery.tsx`); nothing is downloaded.

- **Wanderer (desert):** a ranch windmill with turning blades on the far dune; a Pony Express rider (the first postboy, orange mail bag) galloping along the far ridge every 9–16s; a telegraph line on the mid dune with a glowing "request" running along the wire every 6s; two saguaro cacti that flower while the sun is up; a dust devil crossing the mid dune every 10–18s; a signpost ("200 OK", "404 mi", "localhost:8000"); a longhorn skull; a campfire lit only at night (flames, glow, smoke); two vultures circling. Objects sit between the dune layers, so each stands in front of its own dune and behind the next. The dunes' shapes live in `lib/loginDunes.ts`, which the backdrop draws from and which gives the height of the sand at any point (`duneTop`), so the standing objects' positions and the rider's and dust devil's paths follow the dunes; a test fails if a dune changes and an object would float.
- **Duelist (space):** a ringed planet in the bottom-left corner whose bands drift by, carrying a few storms (solid bands alone would look still); a black hole with a flowing accretion disk; a space station drifting across the top with blinking lights; four turning duel cards; a translucent space whale crossing every 15–30s (an outline and dots only: no constellation lines, §5); small ships shooting out of the warp tunnel every 6–12s; three tumbling asteroids; a request log scrolling in the bottom-right HUD corner, failed requests in red. Everything sits above the warp canvas, whose trail fill paints over anything below it.
- **Parallax:** the layers move a few pixels against the pointer by depth (desert: sky 4px, far dune 8, mid 14, near 22 across the screen width; space: the scenery 16, while the grid, rings and stars stay put, since the warp canvas's trail fill above them hides them after a few frames). They move sideways and down, never up, so the dunes never lift off the bottom. The desert's sand is also blown away from the pointer.
- **One loop per scene:** the sandstorm's and the warp tunnel's `requestAnimationFrame` loops (`lib/sceneLoop.ts`) also run the parallax, and stop while the tab is hidden. Everything else loops in CSS keyframes (`scenery-*` in `index.css`); runs whose path is computed (along a dune, or out of the tunnel at a random angle) use the Web Animations API, and a run due while the tab is hidden is skipped. The wire's request uses SVG's own path motion, because it follows a path inside a stretched drawing, which CSS can't.
- **Reduced motion:** the objects stand still, nothing roams (no rider, dust devil, whale, ships or request on the wire), the station stays put, the request log stops scrolling, and there is no parallax. Fixed-width travellers start and end fully off screen at any width (their paths add a pixel margin to the percentage), and the request log is hidden below the `md` breakpoint, where it would scroll behind the translucent card.

### 3.9 Tumbleweeds and the whistle (LOGIN-STAGE-MOTION slice e, 2026-11-15)

- **`window.postboyTumbleweed()`** (Wanderer) spawns one tumbleweed, a bramble ball of 32 twigs drawn in code at a random size, that rolls left to right with the wind along the mid or near dune, bouncing in hops that get lower and turning as far as its size rolls; thirty quick calls fill the screen. On the mid dune it can pass behind the near one. Installed like `postboyClock` (§7): `lib/tumbleweeds.ts`, a `declare global` on `Window`, in every build, no visible control. With no desert showing (the Duelist theme, or any other page) it returns quietly with a one-line `console.info` that tumbleweeds live in the desert.
- **Strays** roll in on their own every 10 to 20 seconds and **play the whistle too** (owner, round 3), but not while the tab is hidden.
- **One whistle, never overlapping:** one shared audio element; each new tumbleweed restarts it (`currentTime = 0`, then `play()`). The clip is the film whistle's first phrase, 4.57s (`public/sounds/tumbleweed.mp3`, from `docs/product/assets/tumbleweed-whistle.mp3`), read through Vite's base URL so the desktop build finds it too. Browsers block sound until the visitor's first click: a whistle before then is silent, with one `console.info` saying why. If the clip fails to load or play, a short synthesized gust and gliding whistle (Web Audio, 1.6s) plays instead, also restarted rather than layered; its audio context is woken on each whistle, since one made before the first click starts suspended. Leaving the desert (switching theme or signing in) stops the whistle and suspends that context; a play cut short by that stop is not taken for a broken clip.
- **Reduced motion:** no strays; the console call still works, without moving the scene: the tumbleweed rests still on the dune for five seconds and goes, and the whistle plays.

---

## 4. Extending this to the rest of the app ("full app theme overhaul")

**Resolved: "Full atmosphere carry-over."** The user confirmed the maximum scope offered, despite the risk flagged below — implement it, but read the caution paragraph before touching real panels.

**Confirmed scope, in full:**
- Reuse ADR-003's mechanism as-is. Convert §2.5's hex values to oklch and fold them into the *existing* `:root` / `.dark` variable names in `frontend/src/index.css` (`--primary`, `--accent`, `--ring`, `--sidebar*`, etc.) rather than inventing new ones — every component that already consumes those tokens re-themes for free, which is the Minimal-Diff principle at work.
- Primary buttons (Send, Save, New Request, Sign in), focus rings, active-tab underlines, and links switch to cyan (dark) / orange (light).
- The sidebar's active-item indicator and the app's icon/logo everywhere it currently shows one switch to the Bolt Dart, themed per mode.
- Chamfered-corner styling appears as an accent on one or two high-emphasis dark-mode surfaces (e.g. the Send button, a run-result banner) — not a redesign of every card's geometry. *Amended 2026-09-27 (user direction): the Send button's chamfer is the signature primary-button shape, so it now applies to every primary (`default`-variant) button in dark mode; cards, inputs, modals and secondary buttons stay rounded — see `DESIGN.md` Shapes.*
- Duelist's hex-grid/nebula ambient texture (§3.5) extends faintly into major dark-mode panel backgrounds, and the desert/space visual language extends into empty states and onboarding screens. *Amended 2026-10-10 (2026-10-05 UX audit `UX-sidebar-lattice-texture`): the texture stays on chrome (the sidebar folder tree) but no longer sits behind the response JSON tree — `DESIGN.md` keeps identity off the JSON a user is reading, and the lattice cost string-value contrast there.*
- **Do not touch `--destructive`**, and do not touch any hardcoded method-color Tailwind class (`text-blue-600` etc., per `docs/rules/postman-ui.md`) — separate, protected system, unaffected by any of the above.
- `TopBar.tsx`'s existing Sun/Moon icon-button toggle (`lucide-react` `Sun`/`Moon`, currently at `TopBar.tsx:282-283`) **stays** as the small, ordinary in-app toggle — it does not get the animated-disc treatment; the disc is the login page's one-time "arrival" moment, not a pattern for dense day-to-day chrome.
- The warp-tunnel/sandstorm canvases and comets stay login-only — "full atmosphere carry-over" means the *texture* (hex-grid, nebula glow), not the *particle systems*. Canvases with hundreds of animated particles have no business running behind a screen full of JSON for hours at a stretch.

**Implementation caution (still applies despite the decision):** this is the option most likely to fight a data-dense tool used for hours at a stretch — none of this was tested against a real busy screen. Before rolling the hex-grid/nebula texture out broadly: prototype it against the actual busiest real screens first (e.g. `ContractView`, a populated endpoint list, `JsonTreeNode` with a large response) and sanity-check it reads as atmosphere, not noise, before it ships everywhere. Keep the texture's opacity/values as an easy single-point dial (a CSS variable, not hand-tuned per component) so it can be turned down without a re-implementation if it turns out too loud in practice.

**Still open (smaller, decide during implementation, not blocking the start):**
1. Does any chrome *around* method badges (the row/card containing them) get a visual refresh, given the badges themselves are frozen?

---

## 5. Explicitly rejected — do not re-propose

| Idea | Why it was rejected | Round |
|:--|:--|:--|
| Envelope + paper-plane (current `favicon.svg`) | "Doesn't look like anything API related" — reads as a mail app | pre-existing, being replaced |
| "P" letter monogram / crest | "I don't want my logo as a letter" | 6 |
| Loop Dart (arc + arrowhead trail) / Twin Arrows Exchange | Both read as a generic refresh/sync icon | 7 |
| Running mascot / "eye" disc | "Feels weird" | 4 |
| Thin double-ring "Beacon" (original version) | "Wasted space," confusing shape at small size | 6–7 |
| Constellation-line overlay | "Random lines... don't make any sense" | 12 |
| Ripple/shockwave pulses | "Distracting and don't fit" | 12 |
| Cratered/lunar moon **in Duelist** | Reverted — portal stays in dark mode. Lunar only belongs to Wanderer's night phase | 5, 6, 12 |
| "Orange-anchored" day/night (sky never leaves warm hues) | Superseded by "Celestial" (full hue travel) | 5 |
| Literal half-and-half split logo | "Dark/light depending on chosen theme, not half and half" | 4 |

---

## 6. Implementation checklist

1. Read this doc, then view-source the live artifact — it's the exact tuned CSS/JS, more reliable than re-deriving values from prose.
2. Replace `frontend/public/favicon.svg` with the Bolt Dart glyph.
3. Extend `frontend/src/index.css`'s `:root`/`.dark` oklch tokens per §2.5/§4. Add Rajdhani + Space Mono + Manrope as login-page-only font imports (§2.4/§7.2, confirmed) — do not touch the app's existing Geist/JetBrains Mono fonts.
4. Rebuild `frontend/src/components/auth/AuthLayout.tsx` + `frontend/src/pages/LoginPage.tsx` per §3. Keep all existing form logic/copy intact — this is a skin change around unchanged behavior, so `LoginPage.test.tsx` should need chrome-related updates at most, not behavioral ones.
5. Extract the animated backgrounds as isolated components (e.g. `DuelistBackdrop.tsx`, `WandererBackdrop.tsx`), each owning its own canvas + `requestAnimationFrame` loop + cleanup on unmount. The artifact's inline `<script>` doesn't map 1:1 to React — mind cleanup for the rAF loops and the comet `setTimeout` scheduler so nothing leaks across route changes or remounts.
6. Wire the disc's click handler to the theme store's *existing* toggle action — find what `TopBar.tsx`'s Sun/Moon button already calls and reuse it exactly.
7. Update README / `docs/handbook` per CLAUDE.md rule 11 for the new login experience and any app-wide token changes, in the same PR.
8. Frontend-only change: run the frontend test suite and `npx tsc -b --force` (not the composite-root `tsc --noEmit`, per CLAUDE.md §9).

---

## 7. Open questions — resolved

1. **Scrub slider: does not ship.** Replaced by the `window.postboyClock` debug hook — see §3.2's "Debug clock override" paragraph for the exact mechanism.
2. **Font consolidation: Option A confirmed — keep the distinct login voice.** Rajdhani + Space Mono + Manrope stay login-page-only, exactly as specified in §2.4. Do not reuse Geist/JetBrains Mono on the login page, and do not drop these three fonts in favor of app-wide consolidation.
3. **Accent scope: "Full atmosphere carry-over" — confirmed.** See the fully rewritten §4 above for exact scope and the implementation caution that comes with it.
4. **Reduced-motion: no manual in-app toggle.** The automatic OS-level `prefers-reduced-motion` handling (already built into every animated layer in the reference artifact) is the only mechanism — implement that, add nothing else. Do not build a separate in-app "reduce motion"/"reduced spectacle" setting.

---

## 8. Reference

- Live artifact (interactive, canonical for exact behavior): https://claude.ai/code/artifact/0e32752d-0ee3-4616-91e7-49f08933154f
- `docs/decisions/003-theme-system-implementation.md` — existing theme mechanism, must be reused, not replaced
- `docs/rules/postman-ui.md` — method-color contract (frozen) and general UI density/style rules
- `CLAUDE.md` §6, §9, §10 — Tailwind/shadcn rule, the `-600`-fails-contrast tooling-quirk finding this ADR's `--w-accent` choice is grounded in, and the audit/artifact cross-linking convention this doc follows
