---
name: Postboy
description: Contract-first API workspace — a precision developer instrument shaped by two lighting conditions of one world, Wanderer (desert day) and Duelist (desert night).
colors:
  wanderer-accent: "oklch(0.5534 0.1739 38.4)"
  wanderer-accent-hex: "#C2410C"
  wanderer-highlight: "oklch(0.90 0.05 45)"
  wanderer-background: "oklch(0.99 0.004 55)"
  wanderer-surface: "oklch(1 0 0)"
  wanderer-surface-elevated: "oklch(0.97 0.006 55)"
  wanderer-shell: "oklch(0.92 0.025 55)"
  wanderer-foreground: "oklch(0.11 0.02 50)"
  wanderer-foreground-muted: "oklch(0.38 0.025 55)"
  wanderer-border: "oklch(0.78 0.030 55)"
  duelist-accent: "oklch(0.8614 0.1189 212.25)"
  duelist-accent-hex: "#63E6FF"
  duelist-gold: "#E8C468"
  duelist-background: "oklch(0.145 0.012 247)"
  duelist-surface: "oklch(0.205 0.014 247)"
  duelist-surface-elevated: "oklch(0.24 0.016 247)"
  duelist-shell: "oklch(0.205 0.018 247)"
  duelist-highlight: "oklch(0.32 0.045 212)"
  duelist-foreground: "oklch(0.985 0 0)"
  duelist-foreground-muted: "oklch(0.708 0.012 230)"
  duelist-border: "oklch(0.78 0.045 212 / 14%)"
  destructive: "oklch(0.577 0.245 27.325)"
typography:
  body:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: "Geist Variable, sans-serif"
    fontSize: "0.625rem"
    fontWeight: 500
    letterSpacing: "0.02em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
rounded:
  sm: "0.375rem"
  md: "0.5rem"
  lg: "0.625rem"
  xl: "0.875rem"
spacing:
  row-compact: "1.5rem"
  row-md: "1.75rem"
  row-lg: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.wanderer-accent}"
    textColor: "oklch(0.985 0 0)"
    rounded: "{rounded.md}"
    padding: "0 0.75rem"
    height: "1.75rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "oklch(0.38 0.025 55)"
    rounded: "{rounded.md}"
  input:
    backgroundColor: "oklch(0.93 0.020 55 / 30%)"
    textColor: "{colors.wanderer-foreground}"
    rounded: "{rounded.lg}"
    border: "1px solid oklch(0.78 0.030 55)"
---

# Design System: Postboy

## Overview

**Creative North Star: "The Duelist / Wanderer System"** — a courier's instrument that exists inside a desert world, read under two lighting conditions rather than reskinned into two unrelated themes.

Postboy is a contract-first API workspace, not a generic REST client — a dense, professional instrument used for hours at a stretch (PRODUCT.md). Its visual identity is documented in full in `docs/decisions/023-visual-identity-rebrand.md` (ADR-023), which this file formalizes and extends from the login page — where it was originally built and hand-tuned across 13 rounds of live feedback — into the rest of the application. Two worlds, one grammar: **Wanderer** (light) is a sunlit desert of warm sand, parchment, and burnt terracotta; **Duelist** (dark) is a Master-Duel-inspired void of ice, chrome, and gold trim. Both are read at the same layout, the same components, the same information density — only the material and light source change, the way a real place looks different at noon and at night.

The workspace itself stays quiet and precise (Operate mode: scanability and native affordances outrank expression). Identity is spent deliberately and sparingly — on the brand accent, on the one moment a result lands, on the selected object glowing rather than merely being filled — never on decorating the JSON a user is trying to read. Two things are explicitly frozen and outside this system's authority: **HTTP method colors** (GET=blue, POST=green, PUT=yellow, PATCH=orange, DELETE=red, as plain mono text — `docs/rules/postman-ui.md`) and the **login page's own richer voice** (Rajdhani/Space Mono/Manrope, animated backdrops, the Bolt Dart wordmark) — a deliberate one-time "arrival" moment, not a pattern for dense day-to-day chrome.

**Key Characteristics:**
- One world, two lighting conditions — not two independent themes that happen to ship together.
- Selection and "current item" states are illuminated (tint + soft glow), never a flat, generic fill.
- Borders are structural (they separate real regions); depth and hierarchy come from surface layering and quiet backgrounds first.
- The accent color is spent on the one thing that matters per screen (a primary action, an active top-level tab) — never scattered across every control.
- Density is a feature, not a defect: the type scale tops out at `text-sm font-semibold` in-app; there is no larger "headline" tier.

## Colors

Two palettes sharing one role structure — Primary (brand accent), Highlight (rare, "this is illuminated" signal), Neutral (surfaces/text/borders), and the frozen Destructive/method-color systems that neither palette touches.

### Wanderer (light) — Primary
- **Burnt Terracotta** (`#C2410C` / `oklch(0.5534 0.1739 38.4)`): the one brand accent — primary buttons, links, active states, focus rings. Chosen at "-700" depth deliberately, not Tailwind's default "-600," which measured under WCAG AA on this background (`frontend/CLAUDE.md`, review rule A11Y-01).
- **Warm Sand Highlight** (`oklch(0.90 0.05 45)`): the sidebar/list "current item" tint — real chroma, not a hue-shifted gray, so a selected row reads as warm brand color, not generic gray.

### Wanderer — Neutral
- **Sunlit Parchment** (`oklch(0.99 0.004 55)`, background) / **Ivory Surface** (`oklch(1 0 0)`, card): barely-tinted warm neutrals — the app's grays belong to the orange brand family (~50–55° hue) instead of fighting it.
- **Sandstone Shell** (`oklch(0.92 0.025 55)`): the sidebar and top bar's own chrome, one step down from the workspace surface.
- **Umber Text** (`oklch(0.11 0.02 50)`, primary) / **Muted Umber** (`oklch(0.38 0.025 55)`, secondary).
- **Weathered-Line Border** (`oklch(0.78 0.030 55)`): structural dividers only.

### Duelist (dark) — Primary
- **Ice Cyan** (`#63E6FF` / `oklch(0.8614 0.1189 212.25)`): the brand accent — mirrors Wanderer's terracotta role exactly (buttons, links, active states, focus rings, glow).
- **Antique Gold** (`#E8C468`): the rare, second accent — reserved for a genuine "this is special" moment (a chamfered corner, rare trim), never a everyday interactive color. Spend it like a rare card, not a highlight pen.
- **Ice Highlight** (`oklch(0.32 0.045 212)`): the sidebar/list "current item" tint, cyan-real-chroma — the dark-mode sibling of Wanderer's Warm Sand Highlight, added 2026-09-13 to close the gap where dark mode had stayed neutral gray while light mode had already been retinted.

### Duelist — Neutral
- **Void Black** (`oklch(0.145 0.012 247)`, background) / **Obsidian Surface** (`oklch(0.205 0.014 247)`, card) / **Elevated Obsidian** (`oklch(0.24 0.016 247)`, popover/menu/dialog — a deliberate lift above card, not a hue mismatch).
- **Deep Blue-Black Shell** (`oklch(0.205 0.018 247)`): sidebar/top bar chrome.
- **Ice-Tinted Border** (`oklch(0.78 0.045 212 / 14%)`): structural dividers, tinted toward the brand hue instead of pure white-alpha.

### Frozen systems (outside this palette's authority)
- **HTTP method colors** — GET/POST/PUT/PATCH/DELETE map to blue/green/yellow/orange/red as plain bold mono text (`docs/rules/postman-ui.md`, `MethodBadge.tsx`). Never chip-ify, never retint, never let the brand accent compete with this hue set.
- **Destructive** (`oklch(0.577 0.245 27.325)` light / `oklch(0.704 0.191 22.216)` dark): untouched by either world's retint pass, by design.

### Named Rules
**The Rarity Rule.** The brand accent (terracotta/cyan) does the "primary action + active state + focus ring" job everywhere, and only that job. Gold is rarer still — one or two dark-mode surfaces, never a default. A screen where more than one hue is fighting to mean "this matters" has violated this rule.

**The Illumination Rule.** A selected/current object is never communicated by a flat background-color fill alone. It gets a tinted surface plus (dark mode) a soft glow — `dark:shadow-[inset_0_0_0_1px_rgba(99,230,255,0.18),0_0_12px_-2px_rgba(99,230,255,0.35)]` is the reference recipe (`EndpointRow.tsx`). Never a colored left/right border on a row or card — that specific shape is the most recognizable "AI-generated UI" tell and is banned outright, independent of hue.

## Typography

**UI Font:** Geist Variable (`--font-sans`), with JetBrains Mono (`--font-mono`) for anything technical — URLs and paths, HTTP methods, status codes, header keys/values, JSON, field and DTO/Resource names, code, IDs. Prose labels, section headers, button text and messages stay sans.
**Login-only voice (do not reuse elsewhere):** Rajdhani (display/wordmark), Space Mono (HUD labels), Manrope (body) — ADR-023 §2.4, a deliberately separate "arrival" register.

**Character:** Small, precise, and technical — a professional instrument's UI, not a marketing voice. Geist carries the interface; JetBrains Mono carries anything the user is reading as data rather than as prose.

### Hierarchy
This app has no in-app "Display" or "Headline" tier — density is the point, and the ceiling is deliberately low:
- **Title** (`text-sm font-semibold`, e.g. a project's name in Project Settings): the single largest text weight/size used inside the workspace shell.
- **Body / Values** (`text-xs`, mono for anything technical): request/response content, form field values, table cells.
- **Label** (`text-[10px]` or `text-xs`, `font-medium`, often `uppercase tracking-wide`): section/column headers — "REQUEST SCHEMA," "KEY," "VALUE."
- **Metadata** (`text-[10px]`–`text-[11px]`, `text-muted-foreground`): timestamps, counts, secondary hints, tooltips.

### Named Rules
**The Low-Ceiling Rule.** Don't introduce a size above `text-sm` inside the workspace shell to "fix" a hierarchy problem. If two elements need to be told apart, reach for weight (`font-medium` → `font-semibold`), color (`foreground` vs `muted-foreground`), or the accent (sparingly, per the Rarity Rule) before reaching for a bigger size.

## Layout

Density-first, IDE-style: a fixed sidebar (Projects → Folders → Endpoints, resizable), a center request/response workspace, and a right-side variables panel — never a marketing-style generous grid.

Row heights follow one compact scale, not ad hoc values: `h-6` (24px, a tab-strip pill, inline button or smallest icon action), `h-7` (28px, most row-level inputs and buttons — the default control height), `h-8` (32px, the endpoint view strip and secondary header rows), `h-9` (36px, the top bar, tab bar and the composer's Base URL chip). Per-element assignments: `docs/rules/postman-ui.md` Sizing Conventions. Pick from this scale; don't invent a fifth height for a new control without a reason.

The Run view's header collapses to the fewest bands the content allows: the endpoint's open-tabs strip, then one Run/Contract/Examples/History row that also carries the endpoint's description and save status/action (merged 2026-09-14 — this used to be two separate rows), then the always-visible Request Schema/Response Resource/Authentication metadata strip (per PRODUCT.md Principle 5, this one can never be hidden or collapsed, only visually quieted), then the request composer, then the Params/Headers/Body/Auth/Extractions sub-tabs. Don't add a new full-width row to this stack without first asking whether it can join an existing one.

## Elevation & Depth

Tonal layering, not shadows, is the primary depth mechanism — surfaces step through a small ladder of lightness/tint (background → shell → surface → elevated surface) rather than casting drop shadows at rest. The one deliberate exception is the request composer bar and the illuminated-selection glow below, both of which use a real shadow/glow because they're marking a genuinely elevated, "this is the important thing" surface, not decorating a routine panel.

### Shadow Vocabulary
- **Composer emphasis** (`shadow-sm`, dark: `shadow-[0_0_0_1px_rgba(99,230,255,0.08),0_4px_16px_-6px_rgba(99,230,255,0.3)]`): the request composer bar only — the one control this whole app exists to let you edit gets more visual weight than its neighbors.
- **Illuminated selection** (dark: `shadow-[inset_0_0_0_1px_rgba(99,230,255,0.18),0_0_12px_-2px_rgba(99,230,255,0.35)]`): a selected sidebar row or active object. Light mode carries the same state through tint alone — a parchment surface has no headroom for a cyan-family glow.
- **Result banner** (dark-mode only, per-status tint at 10% opacity + the same chamfer geometry as the primary button): the response status badge once a request completes — a result landing is a "this matters" moment, not routine chrome.

### Named Rules
**The Flat-By-Default Rule.** A panel, card, or table at rest is flat. Elevation is earned by one of exactly three things: being the primary action surface (composer), being the currently-selected object, or marking a result that just happened. Anything else asking for a shadow should use a tonal surface step instead.

### Anime effects (optional)
The Sakuga hit effects (`frontend/src/lib/sakuga/`) are the one animated flourish the app allows, and only when the user turns the setting on. At the **Subtle** level each plays once, in **≤ 400 ms** (louder levels run longer, see Levels below), from the world's own tokens, so it marks "the result landed" (the Rarity Rule's moment) without delaying the next action. **Wanderer** draws sand puffs, terracotta brush flicks and ink lettering on twos (40 ms holds) for the hand-drawn feel; **Duelist** draws cyan shards, gold trim sparks and glowing HUD lettering, with glitch scan lines on a failure. A Workflow run passing or failing plays a larger burst or crack (the crack shakes its target), a step finishing gathers a small charge inward, a toast lands with a sideways dust puff (Wanderer) or a scan flicker (Duelist), a tick is a tiny flick, and switching theme sweeps the new world in; only the run results and the theme switch carry lettering. The lettering sits above the target, never over its label; when that would leave the window (the account menu at the top) it drops below the target, and it always keeps clear of the window's sides. Dust puffs draw at half strength at most, so a label under them still reads, and a toast's dust kicks up at its lower edge (Duelist's two scan lines frame the toast) instead of over its text. A failure is visibly heavier than the matching success: more particles and longer strokes (Wanderer) or bigger shards (Duelist), plus the shake. With reduced motion no visual effect plays (sound has its own switch, see Sound below). The setting is **Anime effects** (Beta) under **Toggle theme** in the avatar menu, a group of five levels (Off, Subtle, Bold, Go crazy, Anime opening) with a separate **Anime sound** switch under it, also in the Profile page's Anime effects section and as **Anime effects: next level** and **Toggle anime sound** in Search everywhere: off by default, remembered per browser, and the level picker is disabled under reduced motion.

The effect list lives in `lib/sakuga/registry.ts`; each user ticks single effects and sounds on or off, and sets an effect's strength, in **Tune it** on the Profile page.

#### Levels

| Level | What plays | Length |
|---|---|---|
| Off (default) | no visuals | none |
| Subtle | the nine result effects described above, and nothing else | ≤ 400 ms |
| Bold | the nine made bigger (rings, frames, brackets), plus the effects on everyday actions that are ticked in Tune it; a failed Send or Workflow run shakes the screen | about 700 ms ceiling |
| Go crazy | Bold turned up: speed lines, flashes, lettering on more effects, impact frame, ink splashes (Wanderer), chromatic split (Duelist) | about 700 ms ceiling |
| Anime opening | Go crazy, plus full-frame art, Japanese title cards with an English subtitle and freeze frames, on rare big moments only | title card 1.1 s, freeze frame ≤ 600 ms |

A few lettering and ring pieces above Subtle run to about 1 s with their start delay, and so does the power-up, which gathers for 300 ms before it bursts. Don't add a longer one outside Anime opening.

The constant visuals are unticked in Tune it until the user ticks them: typing, search typing, search highlight move, field focus, tree hover, Send hover, loading skeleton, scroll bump and token refresh.

#### Sound

- A switch of its own, off by default, with a volume (25 by default). Sounds are synthesized in the browser (WebAudio); there are no audio files.
- A sound starts the instant its action happens. Replaying the same effect cuts the earlier sound (6 ms fade); visual rate limits never apply to sound.
- The only pitched sound is the short keyboard tick (typing, search typing, tree hover); the others are filtered noise.
- Sound follows the level gate (an effect that starts at Bold is silent at Subtle; with the level Off, only the Subtle effects sound), still plays under reduced motion, and has its own tick per effect, so unticking a visual does not mute it.
- Louder levels play louder, except the typing and tree-hover ticks, which never change.

#### Safety limits

- **Reduced motion** stops every visual: particles, class animations, screen shake, impact frame, chromatic split, title cards and freeze frames.
- **Flashes (WCAG 2.3.1):** at most **3 flash events in any rolling 1000 ms**, counted across all effects. A flash event is a flash over 25 % of the window, an impact frame, a chromatic split or a title card. One over budget is skipped and the rest of the effect plays. The impact frame is one 80 ms inversion, at most once per 1200 ms; a full-window flash is translucent and lasts at most 150 ms; the chromatic split offsets stay within 6 px.
- **Protected areas:** over an open dialog or the response body (`data-sakuga-protected`), particles draw at half strength at most. A title card never opens while a dialog is open, sits in a band near the top of the window, does not dim the page, and comes at most once per 1.5 s. The freeze frame's letterbox bars cover only the top and bottom 10 %.
- **Never in the way:** callers never await an effect, so none delays a state change. The canvas is `pointer-events-none` and `aria-hidden`; no effect moves focus or blocks input. Motion on real elements is a Tailwind animation class with keyframes in `index.css`, never an inline style.
- **No reward for volume:** the only counters are the step combo (inside one Workflow run) and the green streak (fully passing runs, kept in memory). Neither appears on Send or counts Sends, and breaking one never shakes the screen.

#### Motion budget (the do-not-animate list)

Every animation in the app, the Sakuga effects, the sign-in stage and the RGB gamer theme included, runs well in Firefox as well as Chrome. Firefox repaints on the main thread what Chrome hands to the graphics card, so a keyframe or a loop that only looks cheap in Chrome stutters there. The rules, which later effects (`SAKUGA-FX-2-import-scroll` and anything after it) follow:

- **Animate `transform` and `opacity` only.** They run on the compositor, off the main thread.
- **Never animate** `left`, `top`, `width`, `height`, `margin` (they re-lay the page out every frame; move with `translate` instead, as `holo-sweep` and `wordmark-shine` do), `box-shadow`, `filter` (`blur`, `drop-shadow`, `invert`), `backdrop-filter`, `clip-path`, `background-position` on a large element, or an SVG filter's inputs. A one-shot of 100 ms or less (the impact frame's single inversion) is the only allowed exception.
- **Don't put a blur, blend or SVG filter on, or under, something that keeps moving.** A `blur-*` or `mix-blend-*` on a layer that drifts, a `backdrop-blur-*` on a card over a moving backdrop, and an SVG `filter` on an element whose stroke or transform animates are all re-run every frame in Firefox.
- **Firefox gets the lighter path when the look needs one.** Add the marker class from `index.css` (`fx-lite-blend` drops a blur and a blend, `fx-lite-backdrop` drops a backdrop blur, `fx-lite-filter` drops an SVG or CSS filter) inside its `@supports (-moz-appearance: none)` block, which only Firefox reads, so Chrome and Safari keep the full look. The chromatic split uses the same block to swap its whole-app filter for a fixed overlay that moves by transform and fades by opacity.
- **Known exceptions, not precedents.** The RGB theme's `fun-mode-drift` keyframes animate `background-position` on the dialog and toast halo layers (also in its Firefox path), and the panels' glow animates `box-shadow` in Chrome. They predate this list and stay as they are; a new effect doesn't copy them and uses `transform` or `opacity` instead.
- **One loop per scene, many layers only when they are composited.** Canvas drawing runs from one `requestAnimationFrame` loop (`lib/sceneLoop.ts`), paused while the tab is hidden; any effect that moves many elements at once animates opacity or transform on each, never layout.

## Shapes

Corners follow the shadcn radius scale rooted at `--radius: 0.625rem` (10px): `sm` (6px) for tight controls, `md` (8px) for badges and the `xs`/`sm` button sizes, `lg` (10px, the base) for default buttons, inputs and panels, up through `xl`–`4xl` for larger surfaces that need it (rare in this dense a UI).

**Chamfer as the signature, not a corner style.** A cut/chamfered corner (`clip-path: polygon(...)`) marks a high-emphasis, dark-mode-only surface — the Duelist world's one recurring geometric signature. It lives in exactly two places: an 8px cut on **every primary button** (the `default` variant of `components/ui/button.tsx` — Send, New Endpoint, every dialog's confirm action; widened from the Send button alone on 2026-09-27) and a 6px cut on the response status banner. It is not a replacement for the rounded-corner system used everywhere else: secondary/ghost/outline buttons, cards, inputs and modals stay rounded. Because `clip-path` clips the outer focus ring, a chamfered button shows its focus as an inset `ring-primary-foreground` ring instead.

## Components

### Buttons
- **Shape:** `rounded-lg` (10px; the `xs`/`sm` sizes use `md`, 8px), except the primary button's dark-mode chamfer (see Shapes) — it comes from the variant, so never re-add chamfer classes on an individual button.
- **Focus:** the outer `focus-visible:ring-3 focus-visible:ring-ring`, except a dark-mode primary button, whose chamfer clips that ring — it gets an inset `ring-2 ring-primary-foreground` instead (see Shapes).
- **Primary:** brand accent background (terracotta/cyan), high-contrast foreground text, used for exactly one action per view — Send, Save, the primary CTA in a dialog.
- **Ghost/ Ghost-icon:** transparent background, `text-muted-foreground` → `text-foreground` on hover — the default for every secondary/utility action (the icon-only toolbar buttons in `TopBar.tsx` are the canonical example).
- **Active tab-row state:** for a top-level navigational choice (Run/Contract/Examples/History), the active option gets `bg-{accent}/6 dark:bg-{accent}/10 text-{accent}` (the lighter tint in Wanderer keeps the accent text at ≥4.5:1; `/10` measures 4.35:1 there) — brand-colored, not a neutral gray pill, because this is the one row-of-four choice that reframes the whole screen underneath it. A secondary/nested tab strip (Body/Headers inside the response viewer) stays neutral (`border-b-2 border-foreground`) — spending the accent at every tab level would dilute the signal the top-level row needs.
- **Accent-tint recipe (any `text-{accent}` on a `bg-{accent}/N` tint):** in Wanderer (light) the tint never goes above `/6` — measured on the parchment background, accent text keeps 4.62:1 at `/6` and drops below AA from `/8` up (`/8` 4.49, `/10` 4.36, `/15` 4.05, `/20` 3.76). Duelist (dark) keeps its own, deeper values through `dark:`. A translucent tint stacks on whatever sits under it, so accent text inside an already-filled surface (the Params count badge inside the active `bg-muted` sub-tab measured 3.66:1 even at `/6`) gets an opaque chip instead: `bg-background dark:bg-primary/20 text-primary` (5.03:1 in Wanderer). Hover follows the same cap: an element with no resting tint hovers to `hover:bg-primary/6 dark:hover:bg-primary/15`; an element already resting at `/6` (the accent-tinted Save, Save as Resource and Get new token buttons) shows hover with an inset ring instead of a deeper tint — `hover:ring-1 hover:ring-inset hover:ring-primary/40 dark:hover:bg-primary/15` — so the text contrast never changes under the pointer.

### Inputs
- **Style:** `rounded-lg`, `border border-input`, `bg-input/30` — a visible but quiet boundary; inputs should look like inputs, containers should not.
- **Focus:** `focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring` — the brand accent, not a generic blue browser ring.
- **Key/Value tables** (Headers editor and similar): column labels (`text-[10px] uppercase text-muted-foreground`) render once a row exists; a disabled/unchecked row dims to `opacity-50` rather than looking identical to an enabled one.

### Cards / Panels
- **Corner:** `rounded-lg`.
- **Border:** structural only — a panel that merely groups content relies on background/spacing, not an outline, to read as a group. Reserve `border` for an actual boundary between functionally distinct regions.
- **Metadata strips** (e.g. the Request Schema/Response Resource/Authentication row): quiet by default — soft dividers (`bg-border/30`, not `/60`), tight padding — since their job is always-visible context, not competing for attention with the composer below them.

### Field Rows (contract)
- One row and one column grid for every field list — request body, extra response keys, the Resource tree, inherited fields: mono name, quiet mono type, presence word tags, a details cell (default · allowed values · example · description), hover/focus row actions as `h-6` icon buttons. Rows are `min-h-7`; nesting indents inside the name cell with hairline guides so columns never drift. The grid answers to its table's own `@container`, not the window: below 48rem the details cell drops to a second line under its row (indented under the name) rather than collapsing to a sliver — contract content wraps or stacks, it is never silently clipped. Enter saves and Escape cancels any field editor.
- Names wrap at their word boundaries (`_`, `.`, `-`, camelCase) rather than truncating. The Field and Type columns are user-resizable from the header row (`FieldColumnHeaders`): a 1px `bg-border` hairline centred in the column gap turns to a 2px accent on hover, focus and drag. Double-click or Enter fits the column, the arrow keys step it, and Home resets it. Widths are kept per side (request / response) in `fieldColumnWidths` and reach the grid as `--field-name-col` / `--field-type-col`. Each saved width is capped at 40% (Field) or 18% (Type) of the table's own width (`cqw`), so a width saved in a wide window never squeezes the details column away in a narrow one. The header row is `sticky top-0` and filled with `--field-header-bg`, which falls back to `--background`; a host on another surface sets it, as the Resource dialog does with `--popover`. In the stacked (<48rem) layout the handles hide.
- Presence is words (`required` / `optional` / `nullable`) in a neutral bordered tag — not a colored dot. Hue in a field list belongs to states only (drift, environment differences), per the Rarity Rule.

### Empty States
- **Major destination** (the whole Response panel, the whole workspace with nothing selected): a ringed icon, a one-line heading, a one-line explanation — ceremony, not a bare icon-plus-caption.
- **Minor/nested** (an empty fields table, an empty folder): a single muted line of text is correct and sufficient — do not promote every empty list to the major-destination treatment; that dilutes the moments that deserve it.

### Navigation (sidebar)
- Tree rows (`EndpointRow`, `FolderRow`) at `h-7`, hover = accent tint, selected = accent tint + illumination (see Elevation & Depth) — never a colored side-border.
- The active project row and the active endpoint row share the exact same selection language (`bg-accent`/`bg-sidebar-accent` + glow) — one navigational grammar, not a per-level variant.

## Do's and Don'ts

### Do:
- **Do** treat Wanderer and Duelist as one system read under two lights — a new component's dark-mode value should be derivable from its light-mode value by the same rule every existing token followed (retarget hue toward the brand color, keep the same relative lightness step).
- **Do** spend the brand accent on exactly one thing per screen (per the Rarity Rule) and let everything else stay neutral.
- **Do** communicate "selected"/"current" with tint + glow (dark) or tint alone (light) — never a flat fill alone, never a colored side-border.
- **Do** keep borders structural — between real regions, on real inputs — and reach for a tonal surface step first when the goal is just "separate this visually."
- **Do** match the existing density scale (`h-6`/`h-7`/`h-8`/`h-9`, `text-[10px]`–`text-sm`) for any new control; this is a professional, high-density tool by explicit product principle, not a spacious consumer app.
- **Do** use lucide-react for every icon, one consistent stroke weight — no emoji, no mixed icon families.

### Don't:
- **Don't** touch HTTP method colors (GET/POST/PUT/PATCH/DELETE) or their plain-text treatment — frozen by `docs/rules/postman-ui.md` and ADR-023 guardrail 1, independent of anything in this file.
- **Don't** reuse the login page's Rajdhani/Space Mono/Manrope voice, animated backdrops, or Bolt Dart wordmark treatment anywhere in the dense in-app UI — that register is a one-time arrival moment, not a pattern.
- **Don't** widen the chamfer accent (Shapes) beyond the primary button and the response status banner without a deliberate decision — it is the signature because it is not on every card, input or secondary button.
- **Don't** introduce a text size above `text-sm` inside the workspace shell, or add vertical spacing/breathing room "for hierarchy" — density is a stated product principle, not an oversight (2026-09-14 decision: keep current density).
- **Don't** add a new full-width header/chrome row to the Run view without first checking whether it can fold into an existing one — the header is already at the fewest bands its content allows.
- **Don't** spend gold (Duelist's second accent) on anything routine — it marks rare, special moments only.
