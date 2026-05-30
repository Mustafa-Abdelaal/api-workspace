# ADR-003 — Theme System Implementation

**Date:** 2026-05-30
**Phase:** 4 — UX/UI Hardening & Developer Experience
**Status:** Accepted

---

## Context

Phase 4 requires a user-accessible dark/light mode toggle. The app shipped with dark mode as the only supported theme. The CSS already defined both a `:root` (light) and a `.dark` block; `index.html` hardcoded `class="dark"` on `<html>`.

---

## Decision

### Class strategy
Theme is controlled by the presence of the `.dark` class on `document.documentElement`. Tailwind's `@custom-variant dark (&:is(.dark *))` wiring in `index.css` handles all color switching; no per-component CSS files are written.

### State ownership
Theme preference lives in Zustand `useUIStore` as `theme: 'dark' | 'light'`. It is **not** React context, not a `useState` in `App`, and not derived from the DOM. Zustand was chosen because theme must survive panel unmounts and is already the designated store for global UI state.

### Persistence
`localStorage` key `theme` (`"dark"` | `"light"`). Default: `"dark"`. Pattern mirrors the existing `activeEnvironmentId` persistence in the same store.

### Flash prevention
A module-level initializer at the top of `store.ts` reads `localStorage.getItem('theme')` and calls `document.documentElement.classList.toggle('dark', …)` synchronously at import time — before the React tree renders. Because `store.ts` is imported transitively from `main.tsx`, the class is applied in the same microtask as module evaluation, before the first paint. No inline script in `index.html` is needed.

### Light mode color palette
The default shadcn/ui light palette (`oklch(1 0 0)` background, identical card/background) was replaced with a cool slate scheme (hue 247, low chroma) that provides three levels of visual hierarchy:

| Surface | Token | Value |
|:--------|:------|:------|
| Sidebar | `--sidebar` | `oklch(0.928 0.008 247)` — structural chrome |
| Background | `--background` | `oklch(0.953 0.006 247)` — base canvas |
| Card / popover | `--card` | `oklch(1 0 0)` — elevated surface |

Borders (`oklch(0.82 0.011 247)`) are clearly visible against all three surfaces. Muted foreground (`oklch(0.47 0.013 247)`) meets contrast requirements for secondary text.

### TopBar button
`Sun` icon displayed in dark mode (clicking switches to light); `Moon` icon displayed in light mode (clicking switches to dark). `h-6 w-6 p-0` sizing matches the existing `Braces` variables button.

---

## Alternatives Rejected

| Alternative                                            | Reason rejected                                                                                                    |
|:-------------------------------------------------------|:-------------------------------------------------------------------------------------------------------------------|
| React context for theme                                | Would require wrapping the entire tree; Zustand is already the designated global UI store                          |
| Inline `<script>` in `index.html` for flash prevention | Module-level initializer in `store.ts` achieves the same effect without adding a separate script execution context |
| CSS `prefers-color-scheme` media query                 | Ignores explicit user preference stored in localStorage; user toggle would have no effect                          |

---

## Consequences

- All new components must include `dark:` variants for any color that would break contrast in the opposite theme.
- `resetUIStore()` must reset `theme` to `'dark'` and re-apply the class to `document.documentElement` to prevent cross-test contamination.
- The light palette departs from the default shadcn/ui neutral theme; future shadcn component upgrades should be checked against the custom `:root` variables.
