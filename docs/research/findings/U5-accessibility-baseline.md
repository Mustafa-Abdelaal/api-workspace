# U5 Accessibility baseline

Researched 2026-12-17. Lab: [`U5-lab/`](U5-lab/README.md). Labels: **verified** (I read or ran it), **reported** (a source says so), **guess**.

## Answer in five lines

1. **Target:** WCAG 2.2 Level AA for the signed-in app, in both themes, with the 2D-layout exception to Reflow (1.4.10), held by an axe scan plus two small Playwright checks in the release gate.
2. No law requires it for a three-person internal tool; 2.2 AA is the current standard and costs little more than 2.1 here.
3. Gaps: dark DELETE red on the active endpoint row (4.35:1), light-theme run bars and dots under 3:1 and colour-only, spinners that ignore reduced motion, close buttons that break the `tablist`.
4. axe caught 14 of 31 planted defects with no false alarms; a reduced-motion check and a Tab walk raise that to 20. jsx-a11y can't run on ESLint 10.
5. **Flash passes WCAG 2.3.1. Screen shake is a real vestibular risk, acceptable only because it is opt-in and OS-gated; make it horizontal-only and name it in the picker.**

## What I found

### 1. Which standard

| Fact | Label |
|---|---|
| WCAG 2.2 has been a W3C Recommendation since 5 Oct 2023; it adds 9 criteria and drops 4.1.1 Parsing. | verified |
| EN 301 549 V4.1.1 (published 2 Sep 2026) adopts WCAG 2.2 AA; it is not yet cited in the EU Official Journal (target moved to 22 Jan 2027). | reported (Deque) |
| The EAA covers listed consumer products and services, not internal business tools. | reported |
| Internal tools fall under employment law: reasonable accommodation when a colleague needs it (EU 2000/78 Art. 5, ADA Title I, UK Equality Act s.20). Egypt's Law 10/2018 has no ICT rule. | reported |
| US Title II deadlines moved to 26 Apr 2027/2028 and use WCAG 2.1 AA (public bodies only). | verified (Federal Register) |

The new 2.2 AA criteria that matter here: 2.4.11 Focus Not Obscured, 2.5.7 Dragging Movements, 2.5.8 Target Size (24×24). 3.3.8 Accessible Authentication already passes: the sign-in fields use `autocomplete` and nothing blocks paste (verified in `LoginPage.tsx`).

### 2. Developer tools

| Tool | Keyboard | Screen reader | Contrast / colour | Motion | Gaps (count date 2026-12-17) |
|---|---|---|---|---|---|
| VS Code | F6 between parts, Ctrl+M to stop Tab trapping | Accessible View (Alt+F2), Help (Alt+F1), sound signals | High-contrast themes, `window.zoomLevel` | `workbench.reduceMotion` auto/on/off | 291 open accessibility issues (reported) |
| GitHub | Shortcuts can be turned off (2.1.4) | Partial | Colour-blind themes since 2022 | Follows the OS | Conformance report: every criterion "Partially supports" (reported) |
| Linear | Keyboard-first | Not documented | Theme generator with a contrast slider (reported) | Not documented | No statement found |
| Postman | Not documented | Response pane unreadable with NVDA (issue #13992, Feb 2026) | – | – | No statement or VPAT found; #3121 open since 2017 |

The pattern to copy: one key between panes and a way out of Tab-capturing editors.

### 3. Motion, shake and flash

- **Flash (2.3.1): passes.** Full-window flashes share a budget of 3 per rolling second (`engine.ts flashEvent`); WCAG allows exactly three (verified). Glitch bars flicker at about 20 Hz but are 1.5–5 px tall, so their area stays far under WCAG's 341×256 px limit (guess, from the code), and their red scores 0.62 on WCAG's saturated-red test, under 0.8 (verified). Latent gap: `isFlashEvent` counts a partial flash only above 25 % of the window, about six times WCAG's area on a 1920×1080 screen; no partial flash exists today.
- **Screen shake: real risk.** It moves the whole app on two axes, 4–16 px, five changes of direction in 0.4 s (verified). Apple lists multi-axis motion as a trigger, and Val Head names motion large relative to the screen (reported). It is opt-in and stopped by the OS setting, which meets WCAG 2.3.3 (AAA) by technique C39.
- **Spinners:** 16 `animate-spin` and 4 `animate-pulse` keep running under reduced motion (verified). WCAG 2.2.2 exempts a loader only while nothing else can be done (verified). Fix: `motion-reduce:animate-none`.
- **Sign-in stage:** every layer honours reduced motion (verified), but has no pause control; whether the OS setting satisfies 2.2.2 is unclear (guess).
- **In-app switch:** ADR-023 §7.4 rules out a global one; the Sakuga level picker already is the switch for in-app effects.

### 4. Colour

Measured with Tailwind 4.3.5 values on every Postboy surface (`results-contrast.json`, verified):

| Item | Light | Dark | Verdict |
|---|---|---|---|
| Method text (GET/POST/PUT/PATCH) | 4.54 minimum | 4.78 minimum | pass |
| DELETE `red-700` / `red-400` | 4.37 on sidebar-accent | **4.35 on accent** (active endpoint row) | fail; `red-800` 5.57, `red-300` 6.56 |
| Status text (`-700` light, `-400` dark) | 4.80–4.99 on background; 3.3–3.9 on sidebar/muted | passes on background | passes where used today (journal rows sit on background); light `-800` passes everywhere |
| Run bars, tab status dots (`-500`) | **1.5–3.7** | 3.3–5.5 | light fails 3:1 (1.4.11) |
| Focus ring (terracotta / cyan) | 3.45 minimum | 8.5 | pass |

Colour-blind simulation: PUT/PATCH/DELETE merge under deuteranopia/protanopia (ΔE 0.2–0.9), harmless because the word carries meaning. Run bars drop to ΔE 7–8 and carry no text or shape, so they fail 1.4.1 for sighted users.

### 5. Automated checks

Planted 31 defects on one page and ran every tool (`results-matrix.md`, verified):

| Tool | Caught | False alarms | Notes |
|---|---|---|---|
| axe 4.14.1 via `@axe-core/playwright` (A/AA + `wcag22aa`) | 14 | 0 | `target-size` only runs with the `wcag22aa` tag |
| Reduced-motion + Tab-walk checks | 6 | 0 | Find flashing, endless motion, traps, missing or faint focus rings |
| Lighthouse 13.9 | 14 | 0 | Same axe rules minus `nested-interactive`; gives a score |
| Pa11y 10 (htmlcs / axe) | 8 / 13 | 0 / 3 | Its bundled axe 4.13 flagged 18:1 controls |
| eslint-plugin-jsx-a11y 6.10.2 | 6–7 | 1 (strict) | Peer range stops at ESLint 9; Postboy uses ESLint ^10.3 |

On Postboy's `frontend/src`, jsx-a11y raised 88 messages; about 3 of a sample of 10 were real (`href="#"` terms link, `role="listitem"` on a button), the rest composite widgets or deliberate `autoFocus` (verified). Studies agree scanners find a minority: Deque 57 % by volume, GDS 29 % for axe, Equal Entry 3.8–10.6 % (reported). No tool caught colour-only status, missing live regions, `title`-only text, unlinked errors or hover-only text.

**axe already finds one Postboy problem:** close buttons inside `role="tablist"` trigger `aria-required-children` (critical) and add a Tab stop per open tab.

### 6. Base UI

The lab probe (verified on 1.9.0) confirms Tabs, Menu, Dialog, Select and Combobox handle keys, focus and ARIA per the APG. Teams still own focus styles, contrast, names, Tooltip text (no `aria-describedby`), hidden native inputs (not `inert`, so `suppressHiddenNativeInput()` stays) and what Base UI lacks: tree, drag and drop, closable tabs. Postboy already covers the tree, drag (`KeyboardSensor`, Move Left/Right) and focus return (A11Y-09).

### 7. RTL and Arabic

**Not needed.** The UI is English-only and its users read English; inputs already use `dir="auto"`, so Arabic API data renders correctly (verified).

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|---|---|---|---|---|
| A. axe + 2 custom checks in release gate | 20/31 planted defects, zero noise | ½ day + one devDependency | Misses five human-only classes | none |
| B. A + jsx-a11y | 3 more | Blocked by ESLint 10 | Mostly noise | none |
| C. Lighthouse CI | Same as axe, as a score | ½ day | Score hides regressions | none |
| D. Pa11y CI | 8–13 | ½ day | Older axe, false alarms | none |
| E. Global in-app reduce-motion switch | Covers 2.2.2 for users without the OS setting | 1 day | Contradicts owner decision | ADR-023 §7.4 |

## Recommendation and the cheapest test to prove it

Adopt option A. Checklist, ranked by user impact:

| # | Item (WCAG) | Cheapest test |
|---|---|---|
| 1 | Everything works by keyboard; no trap (2.1.1, 2.1.2) | Tab walk in e2e (hour) |
| 2 | Visible focus ≥3:1, not hidden under sticky panels (2.4.7, 2.4.11) | Tab walk checks ring (hour) |
| 3 | Every control has a name matching its visible label (4.1.2, 2.5.3) | axe (hour) |
| 4 | Text 4.5:1 on the surface it sits on, both themes; fix dark DELETE to `red-300` | axe with a DELETE endpoint active (hour) |
| 5 | No colour-only status: shape or icon on run bars and tab dots; `-600` or darker in light (1.4.1, 1.4.11) | Chrome vision emulation (hour) |
| 6 | Status messages announced: Send result, save, errors (4.1.3) | NVDA + Firefox pass (hour) |
| 7 | Errors tied to their fields (3.3.1) | Same NVDA pass |
| 8 | Nothing endless moves under reduced motion; spinners `motion-reduce` | reduced-motion e2e check (hour) |
| 9 | Shake opt-in, horizontal-only, ≤6 px; picker says "Bold and up shake the screen" | Unit test on `SCREEN_SHAKES` (hour) |
| 10 | Drag has a keyboard and single-click way (2.5.7) | Already there; keep in A11Y-07 |
| 11 | Composite widgets have one Tab stop: close buttons `tabIndex={-1}` (Alt+W closes) | axe + NVDA check (day) |
| 12 | Usable at 200 % zoom on a 1280 px window (1.4.4) | Manual, 10 minutes |

Proof in an hour: add `proposed-a11y-smoke.spec.ts` to the release gate. It should fail today on the tab strip and the dark DELETE row (with a DELETE endpoint open) and on spinners; fixing those should turn it green.

One-hour manual routine per release: keyboard-only Send, save and workflow run (15 min); NVDA + Firefox over the same (20 min); 200 % zoom (10 min); OS reduced motion on (5 min); Chrome deuteranopia emulation on a run timeline (10 min).

Not recommended, rule broken: a global reduce-motion setting (ADR-023 §7.4).

## What I could not find out

- Whether `prefers-reduced-motion` counts as the 2.2.2 "mechanism" (no W3C statement).
- Any study measuring UI screen shake on vestibular users.
- Base UI open accessibility issue counts (API quota) and EAA Annex I text (not read).
- Egypt Law 10/2018 full text; any Egyptian digital-accessibility rule.
- How the real Postboy app scores: the lab used a planted page, not the running app.
- Electron zoom: no app menu is set, so Electron's default menu should give Ctrl+= (guess; test in 5 min).

## Sources

| Link | Date read | Used for |
|---|---|---|
| https://www.w3.org/TR/WCAG22/ | 2026-12-17 | Criteria, levels, 4.1.1 removed |
| https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html | 2026-12-17 | Flash rules, 341×256 px, red test |
| https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html | 2026-12-17 | Spinner and loop exemption |
| https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html | 2026-12-17 | 2.3.3, technique C39 |
| https://www.w3.org/WAI/WCAG22/Understanding/reflow.html | 2026-12-17 | 2D-layout exception |
| https://www.deque.com/blog/en-301-549-v4-1-1-is-final-what-changed-what-it-means-and-what-you-should-do/ | 2026-12-17 | EN 301 549 V4.1.1 status |
| https://eur-lex.europa.eu/eli/dir/2019/882/oj | 2026-12-17 | EAA scope |
| https://www.federalregister.gov/documents/2026/04/20/2026-07663/extension-of-compliance-dates-for-nondiscrimination-on-the-basis-of-disability-accessibility-of-web | 2026-12-17 | Title II dates |
| https://code.visualstudio.com/docs/configure/accessibility/accessibility | 2026-12-17 | VS Code features |
| https://accessibility.github.com/conformance/github-com/ | 2026-12-17 | GitHub conformance |
| https://github.com/postmanlabs/postman-app-support/issues/13992 | 2026-12-17 | Postman screen-reader gap |
| https://developer.apple.com/help/app-store-connect/manage-app-accessibility/reduced-motion-evaluation-criteria | 2026-12-16 | Motion triggers |
| https://alistapart.com/article/designing-safer-web-animation-for-motion-sensitivity | 2026-12-17 | Relative-size factor |
| https://www.deque.com/automated-accessibility-testing-coverage/ | 2026-12-17 | 57 % coverage |
| https://accessibility.blog.gov.uk/2017/02/24/what-we-found-when-we-tested-tools-on-the-worlds-least-accessible-webpage/ | 2026-12-17 | GDS tool audit |
| https://equalentry.com/digital-accessibility-automated-testing-tools-comparison/ | 2026-12-17 | 3.8–10.6 %, false positives |
| https://playwright.dev/docs/accessibility-testing | 2026-12-17 | axe tags in Playwright |
| https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/issues/1075 | 2026-12-17 | ESLint 10 support |
| https://base-ui.com/react/overview/accessibility | 2026-12-17 | What Base UI guarantees |
| https://docs.dndkit.com/guides/accessibility | 2026-12-17 | KeyboardSensor, announcements |
| https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html | 2026-12-17 | CVD matrices |
| `frontend/src`, `DESIGN.md`, `docs/decisions/023-visual-identity-rebrand.md`, `docs/rules/review-checklist.md` at `5f1a302` | 2026-12-17 | Postboy's current state |
