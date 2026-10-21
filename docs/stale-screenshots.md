# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `images/endpoints-and-contract/08-import-dropzone.png` | `visual-guide-endpoints-and-contract.md` | the description now names environment and globals files: "Supports Postman Collection v2.0 and v2.1 with any environment and globals files, which never overwrite existing endpoints or values, …" (UX-postman-env-import) | UX-postman-env-import (2026-10-21) |
| `images/workflows/09-run-result-passed.png` | `visual-guide-workflows.md` | `authToken` now shows masked (`••••••••` + eye); thread chips are buttons opening a request/response detail (UX-workflow-secrets-in-run-history, UX-workflow-failed-step-no-response) | UX-workflow-failed-step-no-response, UX-workflow-secrets-in-run-history (2026-10-21) |
| `images/workflows/12-run-genuine-parallelism.png` | `visual-guide-workflows.md` | `authToken` masked in Shared Thread Variables | UX-workflow-failed-step-no-response, UX-workflow-secrets-in-run-history (2026-10-21) |
| `images/workflows/17-history-rerun-disabled.png` | `visual-guide-workflows.md` | History run variables: `authToken` masked (new runs store `[redacted]`) | UX-workflow-failed-step-no-response, UX-workflow-secrets-in-run-history (2026-10-21) |
| `images/workflows/04-step-login-filled.png` | `visual-guide-workflows.md` | step card has a **Skip in runs** checkbox under Continue on failure (UX-workflow-postman-runner-parity) | UX-workflow-postman-runner-parity, UX-workflow-login-automation-ignored (2026-10-21) |
| `images/workflows/05-step-create-fixture-filled.png` | `visual-guide-workflows.md` | step card has a **Skip in runs** checkbox under Continue on failure (UX-workflow-postman-runner-parity) | UX-workflow-postman-runner-parity, UX-workflow-login-automation-ignored (2026-10-21) |
| `images/workflows/06-step-race-filled.png` | `visual-guide-workflows.md` | step card has a **Skip in runs** checkbox under Continue on failure (UX-workflow-postman-runner-parity) | UX-workflow-postman-runner-parity, UX-workflow-login-automation-ignored (2026-10-21) |
| `images/workflows/11-step-custom-url-mode.png` | `visual-guide-workflows.md` | step card has a **Skip in runs** checkbox under Continue on failure (UX-workflow-postman-runner-parity) | UX-workflow-postman-runner-parity, UX-workflow-login-automation-ignored (2026-10-21) |
| `images/workflows/17-history-rerun-disabled.png` | `visual-guide-workflows.md` | expanded History run has **Export JSON** and **Export JUnit** beside Re-run failed step (UX-workflow-postman-runner-parity) | UX-workflow-postman-runner-parity, UX-workflow-login-automation-ignored (2026-10-21) |
| `images/endpoints-and-contract/09-import-preview-detected.png` | `visual-guide-endpoints-and-contract.md` | the amber Digest auth banner is replaced by the **What changes** box (Dropped · Changed · Kept with a caveat, Copy list) (UX-import-silent-changes) | UX-import-silent-changes, UX-import-multipart-binary-methods (2026-10-21) |
| `images/endpoints-and-contract/11-import-done.png` | `visual-guide-endpoints-and-contract.md` | the done screen adds a **What changed** list (UX-import-silent-changes) | UX-import-silent-changes, UX-import-multipart-binary-methods (2026-10-21) |
