# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `images/project-management/05-settings-tabs-full.png` | `visual-guide-project-management.md` | The settings tab strip gained **Integrations** between Members and Contract Health (the caption lists six tabs now; the image still shows five). | F3 "Add the Integrations tab to Project Settings" |
| `images/endpoints-and-contract/09-import-preview-detected.png` | `visual-guide-endpoints-and-contract.md` | Its amber banner warns that a Basic-auth request imports as Inherit; Basic auth imports as Basic since B1. Recapture with a request whose auth still falls back (e.g. Digest). The dialog is also wider now (`max-w-3xl`). | 61a55f5 |
| `images/endpoints-and-contract/10-import-preview-final.png` | `visual-guide-endpoints-and-contract.md` | The import dialog is wider (`max-w-3xl`) and grows to fit its content, with resize/maximize controls in the header. | "Let the collection import dialog grow to fit and resize" |
| `images/endpoints-and-contract/11-import-done.png` | `visual-guide-endpoints-and-contract.md` | Same dialog: wider, with the maximize control beside Close. | "Let the collection import dialog grow to fit and resize" |
| `images/endpoints-and-contract/08-import-dropzone.png` | `visual-guide-endpoints-and-contract.md` | The drop-zone dialog is titled **Import a Collection or OpenAPI File** and its description mentions OpenAPI 3.x (F5); the image shows the old title. | F5 "Import OpenAPI files from the Import dialog" |
| `images/endpoints-and-contract/13-imported-dto-and-resource.png` | `visual-guide-endpoints-and-contract.md` | The field tables gained a **Description** column header after a fixed-width Default column (F6). | F6 "Edit field descriptions in the contract editors" |
| `images/endpoints-and-contract/13-imported-dto-and-resource.png` | `visual-guide-endpoints-and-contract.md` | The Contract view gained a **Response shape** section (shape, under-`data` box, outline, Additional response fields) between the Resource Linker and the Resource's own fields (F8). | F8 "Let endpoints state their response shape" |
