# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `images/endpoints-and-contract/09-import-preview-detected.png` | `visual-guide-endpoints-and-contract.md` | Its amber banner warns that a Basic-auth request imports as Inherit; Basic auth imports as Basic since B1. Recapture with a request whose auth still falls back (e.g. Digest). | 61a55f5 |
