# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `images/getting-started/08-members-tab-empty.png` | getting-started | Members caption is sentence-case prose with one line per role; light-theme avatar initials are one step darker | Members prose (UX-settings-members-prose) |
| `images/getting-started/16-members-full-overview.png` | getting-started | Same Members caption and initials change | Members prose (UX-settings-members-prose) |
| `images/project-management/18-members-owner-only.png` | project-management | Same Members caption and initials change | Members prose (UX-settings-members-prose) |
| `images/endpoints-and-contract/29-curl-import.png` | endpoints-and-contract | The preview shows the body under a **Body** label in the Readable view with a Readable \| JSON toggle, not as one line of JSON | cURL preview readable (UX-curl-import-preview-json) |
| `images/getting-started/03-login-token-tab.png` | getting-started | The Token tab's placeholder reads "Paste your access token here…" and a help line under the field says where a token comes from | Login token help (UX-login-token-help) |
| `images/endpoints-and-contract/03-workspace-with-project.png` | endpoints-and-contract | The project empty state's cards are New Endpoint (a button), Import and Workflows (a button) with muted icons; the separate New Endpoint button is gone | Empty-state cards (UX-workspace-empty-state-cards) |
| `images/getting-started/06-workspace-first-landing.png` | getting-started | The three first-run cards' icons are muted grey, not blue/green/purple | Empty-state cards (UX-workspace-empty-state-cards) |
| `images/endpoints-and-contract/01-workspace-empty.png` | endpoints-and-contract | The three first-run cards' icons are muted grey, not blue/green/purple | Empty-state cards (UX-workspace-empty-state-cards) |
