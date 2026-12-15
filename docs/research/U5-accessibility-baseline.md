# U5 A realistic accessibility target for a developer tool

> **Read first:** `00-context.md`. **Goal:** pick a target and a short checklist that fits a dense, animated, two-theme developer tool, and find the cheapest way to hold it.

## Why it matters

The project has no accessibility standard set. The owner said in 2026-10: *"I don't think our product is accessible/intuitive enough"*. Much accessibility work has been done piecemeal (focus handling, labelled controls, reduced-motion), but without a stated target nobody can say if the app is done. The animated sign-in stage and the effects need a clear position.

## Questions

1. **Which standard.** WCAG 2.2 AA versus 2.1 AA; what the European Accessibility Act and similar laws (as of 2026) require of internal tools or of software sold or used by companies; which criteria matter most for a dense developer tool (focus visible, target size, contrast, keyboard operation, status messages, drag alternatives for dnd-kit lists).
2. **Developer-tool specifics**: how do VS Code, GitHub, Linear and Postman handle keyboard-only use, screen-reader support, high-contrast mode, and zoom to 200 to 400 percent in an IDE-style layout? Documented gaps people complain about.
3. **Motion and effects**: `prefers-reduced-motion`, the WCAG rules on moving content and flashing (2.2.2 and 2.3.1), the effect of screen shake and flash overlays, and how to offer a switch that beats the OS setting. Is a screen shake on error a risk for vestibular users, and what do other apps do?
4. **Colour**: the method colours (GET blue, POST green and so on, fixed by the owner) and status colours: contrast in the light and dark themes, colour-only signals (green/red pass/fail), colour-blind safe alternatives (icons, patterns).
5. **Cheap automated checks**: axe-core in Playwright, `eslint-plugin-jsx-a11y`, Lighthouse CI, Pa11y; what each catches and the false-positive rate; a recommended minimal set for the end-to-end suite we already run. Which checks need a human (screen-reader walks) and how long is a one-hour manual routine?
6. **Component-library facts**: our UI is shadcn on Base UI. What does Base UI guarantee for keyboard and ARIA, and where do teams still need to add work (combobox, tree, tabs with close buttons, drag and drop)?
7. **Right-to-left and language** (only if evidence suggests iSupply's users need it; do not assume): what changes for Arabic in a dense developer tool, if relevant. If not, say "not needed".

## Already known

- Keyboard shortcuts are identical on web and desktop; icons are `lucide-react` with labels; tooltips carry long explanations and are also exposed to screen readers; focus is kept on removal and undo in several editors.
- The sign-in stage and the effects honour reduced motion; most in-app spinners do not.

## Hand back

A recommended target in one sentence, a 12-item checklist ranked by user impact, the smallest automated set to add to the end-to-end tests, and a verdict on screen shake and flash.
