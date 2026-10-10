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
| `images/endpoints-and-contract/15-real-nested-response.png` | endpoints-and-contract | While the "Save this response shape as your contract?" banner shows, the response header has no second button; the action reads **Save as Resource** everywhere | Save as Resource CTA (UX-response-duplicate-extract-cta) |
| `images/endpoints-and-contract/16-extract-resource-dialog.png` | endpoints-and-contract | The dialog title reads "Save Response as Resource" and each nested branch's button reads "Save as its own Resource →" | Save as Resource CTA (UX-response-duplicate-extract-cta) |
| `images/endpoints-and-contract/17-extract-resource-nested-extracted.png` | endpoints-and-contract | Same dialog title change | Save as Resource CTA (UX-response-duplicate-extract-cta) |
| `images/history/02-response-after-send.png` | history | No "Extract as Resource" header button beside the banner; a GET tab opens on **Params**, not Headers | Save as Resource CTA + opening sub-tab (UX-response-duplicate-extract-cta, UX-request-default-subtab) |
| `images/history/01-run-view-before-send.png` and other Run-view shots of a freshly opened tab | history, endpoints-and-contract, getting-started | A freshly opened tab shows **Params** (GET, DELETE…) or **Body** (POST, PUT, PATCH) selected, not Headers | Opening sub-tab (UX-request-default-subtab) |
| Light-theme Run-view shots with a Params count badge or an unsaved tab | endpoints-and-contract, history, getting-started | The Params count sits on a parchment chip, not a terracotta tint; an unsaved tab's dot sits in its close-button spot, not after the title | Tab unsaved dot + light accent tints (UX-tabs-unsaved-vs-4xx-dot, A11Y-02) |
| `images/history/02-response-after-send.png`, `images/endpoints-and-contract/15-real-nested-response.png` and other dark-theme shots of the Pretty response tree | history, endpoints-and-contract | The response tree has no hex-grid texture behind it; the sidebar keeps it | Response tree texture removed (UX-sidebar-lattice-texture) |
