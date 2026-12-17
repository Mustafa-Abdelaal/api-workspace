# U5 lab: what each accessibility check catches

Scratch lab behind [`../U5-accessibility-baseline.md`](../U5-accessibility-baseline.md). Run on 2026-12-17 in a throwaway folder; nothing here is part of the Postboy build, and none of Postboy's own dependencies were installed.

## What is here

| File | What it does |
|---|---|
| `fixture.jsx` | One page with 31 planted defects (`D01`–`D31`, each section has `data-case`), three Postboy patterns (`P1` closable tabs as `TabBar.tsx` builds them, `P2` status dot with `role="img"`, `P3` one-tab-stop tree as `FolderTreePanel.tsx`), and a clean block of Base UI 1.9.0 components (Tabs, Menu, Dialog, Select, Checkbox, Combobox, Tooltip, a live region, a drag list with move buttons). |
| `build.mjs`, `serve.mjs`, `launch.mjs` | Bundle the page with esbuild, serve it on `127.0.0.1:4317`, launch Chromium. |
| `contrast.mjs` | WCAG contrast of every method and status colour on every Postboy surface in both themes (oklch values copied from `frontend/src/index.css` and Tailwind 4.3.5's `theme.css`), plus colour-blind separation (Machado 2009 matrices, CIEDE2000). Writes `results-contrast.json`. |
| `run-axe.mjs` | axe-core 4.14.1 through `@axe-core/playwright` with three tag sets, then again with each Base UI popup open. |
| `run-eslint.mjs`, `run-eslint-postboy.mjs` | eslint-plugin-jsx-a11y 6.10.2 (recommended and strict, on ESLint 9) on the fixture, and on a read-only checkout of `frontend/src` to count what adopting it would raise. |
| `run-pa11y.mjs` | Pa11y 10 with its default HTML_CodeSniffer runner and with its axe runner (axe 4.13.0 bundled). |
| `run-lighthouse.mjs` | Lighthouse 13.9.0, accessibility category only. |
| `run-custom.mjs` | Two checks axe does not make: animations still running under `prefers-reduced-motion: reduce`, and a Tab walk that finds traps and focus indicators that are missing or under 3:1. |
| `run-baseui-probe.mjs` | Keyboard and ARIA probe of the Base UI components: what the library does with no extra code. |
| `summarize.mjs` → `results-matrix.md` | The catch matrix: planted case × tool. |
| `proposed-a11y-smoke.spec.ts` | The minimal e2e set the report recommends, as a sketch. Not wired in and not run against Postboy. |

## How to run

```bash
npm install            # in a copy of this folder, outside the repo build
node build.mjs
node contrast.mjs && node run-axe.mjs && node run-eslint.mjs && node run-custom.mjs && node run-baseui-probe.mjs
CHROME_PATH=/path/to/chrome node run-pa11y.mjs && CHROME_PATH=/path/to/chrome node run-lighthouse.mjs
node summarize.mjs
node run-eslint-postboy.mjs /path/to/api-workspace/frontend/src   # optional
```

The sandbox could not download Playwright's browsers, so `launch.mjs` uses `@sparticuz/chromium` (Chromium 158). Set `CHROME_PATH` to use any other Chrome.

## Results in one table

| Tool | Planted defects caught (of 31) | Wrong hits on clean code |
|---|---|---|
| axe, WCAG 2.0–2.2 A/AA tags | 14 | 0 (it flags the Postboy closable-tab pattern `P1`, which is a real ARIA structure problem) |
| axe + best-practice tags | 16 | 0 |
| Custom reduced-motion and Tab-walk checks | 6 (none overlap axe) | 0 |
| axe AA + custom checks | **20** | 0 |
| Pa11y (HTML_CodeSniffer) | 8 | 0 |
| Pa11y (axe runner) | 13 | 3 contrast hits on default-styled controls measured at 18:1 |
| Lighthouse | 14 | 0, but it reports a score, and it disables `nested-interactive` |
| jsx-a11y recommended / strict | 6 / 7 | strict flags the valid `ul role="tree"` (`P3`) |
| Everything together | 26 | |

Caught by nothing: `D04` (status shown only by colour), `D13` (status message with no live region), `D20` (information only in `title`), `D23` (error message not tied to its field), `D28` (text shown on hover only). Those need a person.

Base UI 1.9.0 probe (`results-baseui.json`): Tabs give one tab stop, arrow keys, Home/End, wrap-around and manual activation; Menu focuses the first item, has typeahead, sets `aria-expanded` and returns focus on Escape; Dialog moves focus in, keeps it in, labels itself and returns focus; Select is fully keyboard operable and returns focus; Combobox keeps focus in the input and uses `aria-activedescendant`; Tooltip opens on keyboard focus and closes on Escape but adds no `aria-describedby`, so the trigger's own label must carry the text. Hidden native inputs are `tabIndex=-1` and `aria-hidden` but not `inert` (Postboy's `suppressHiddenNativeInput()` still matters).
