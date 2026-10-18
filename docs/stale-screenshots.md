# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `images/workflows/04-step-login-filled.png`, `05-step-create-fixture-filled.png`, `06-step-race-filled.png`, `11-step-custom-url-mode.png` | `visual-guide-workflows.md` | Each step's reorder grip is now a 24px button, which shifts the step header slightly (UX-workflow-reorder-keyboard) | UX-workflow-reorder-keyboard (2026-10-18) |
