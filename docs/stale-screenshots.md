# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `user-guide/images/project-management/18-members-owner-only.png`, `20-members-invite-role-selected.png`, `21-members-added.png`, `22-members-role-dropdown.png` | visual-guide-project-management §6 | Member rows gained a **Can edit** checkbox; the tab's caption now mentions edit rights | B3 (this commit) |
| `user-guide/images/getting-started/08-members-tab-empty.png`, `11-members-existing-added.png`, `14-pending-member-masked.png`, `16-members-full-overview.png` | visual-guide-getting-started §3 | Member rows gained a **Can edit** checkbox; the tab's caption now mentions edit rights | B3 (this commit) |
