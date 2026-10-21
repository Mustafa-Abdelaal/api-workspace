# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `images/workflows/09-run-result-passed.png` | `visual-guide-workflows.md` | `authToken` now shows masked (`••••••••` + eye); thread chips are buttons opening a request/response detail (UX-workflow-secrets-in-run-history, UX-workflow-failed-step-no-response) | UX-workflow-failed-step-no-response, UX-workflow-secrets-in-run-history (2026-10-21) |
| `images/workflows/12-run-genuine-parallelism.png` | `visual-guide-workflows.md` | `authToken` masked in Shared Thread Variables | UX-workflow-failed-step-no-response, UX-workflow-secrets-in-run-history (2026-10-21) |
| `images/workflows/17-history-rerun-disabled.png` | `visual-guide-workflows.md` | History run variables: `authToken` masked (new runs store `[redacted]`) | UX-workflow-failed-step-no-response, UX-workflow-secrets-in-run-history (2026-10-21) |
