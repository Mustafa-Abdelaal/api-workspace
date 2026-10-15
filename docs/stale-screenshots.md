# Stale Visual-Guide Screenshots

Screenshots in `docs/handbook/user-guide/visual-guide-*.md` that a shipped change made out of date. Slices log them here instead of retaking each one inline; they are recaptured together in one batch (`visual-guide` skill), before cutting a release tag and at phase close (`phase-complete`). Fix the caption or alt text in the slice itself if it has become false — only the image waits.

Remove a row once its image is recaptured and committed.

| Image | Guide | What changed | Commit |
|:------|:------|:-------------|:-------|
| `images/getting-started/06-workspace-first-landing.png` | getting-started | The first-run screen reads "Create a project to get started"; the cards are Request Schemas, Drift Detection and Workflows (Examples is gone) | First-run copy (UX-workspace-first-run-copy) |
| `images/endpoints-and-contract/01-workspace-empty.png` | endpoints-and-contract | Same first-run subtitle and Workflows card | First-run copy (UX-workspace-first-run-copy) |
| `images/project-management/05-settings-tabs-full.png` | project-management | Overview shows a line under Save: "Environments and their variables live in the Variables panel" with a link | Environments pointer (UX-settings-no-environments-entry) |
| `images/project-management/06-overview-filled.png` | project-management | Same Environments pointer line under Save | Environments pointer (UX-settings-no-environments-entry) |
| `images/endpoints-and-contract/13-imported-dto-and-resource.png` | endpoints-and-contract | The wrap checkbox reads "Response is inside a data key"; the Response header shows "Used by this endpoint only" / "Used by N endpoints" in place of "shared Resource" | Contract wording (UX-contract-wrapped-jargon, UX-contract-shared-resource-blast-radius) |
| `images/workflows/08-run-view-initial.png` | workflows | The Run tab lists every step in a Step plan; a step's own thread count/delay reads "50 threads (own)" / "delay 0ms (own)", inherited ones "1 thread" / "delay 0ms" | Step override words (UX-workflow-step-meta-hover-only) |
| `images/endpoints-and-contract/11-import-done.png` | endpoints-and-contract | A collection with variables now adds a line under the stats: "The collection's variables were added to every environment with their values — find them on the Variables panel's Project tab." | Collection variables to environments (J1b) |
| `images/project-management/05-settings-tabs-full.png` | project-management | The Export section reads "…auth and variables. Environment variables go in by name only, never with their values." and its checkbox hint adds "Environment variables are always empty." | Collection variables to environments (J1b) |
| `images/workflows/04-step-login-filled.png` | workflows | Every step card shows a "Query Params (optional)" section with **Add Param** under the URL row | Step query params (WF-01) |
| `images/workflows/05-step-create-fixture-filled.png` | workflows | Same "Query Params (optional)" section under the URL row | Step query params (WF-01) |
| `images/workflows/06-step-race-filled.png` | workflows | Same "Query Params (optional)" section under the URL row | Step query params (WF-01) |
| `images/workflows/07-step-race-assertions.png` | workflows | The assertion sections read "Each thread must…" / "Whole batch must…" with a one-line hint each, and a worked 5-thread coupon example sits under them | Rule names and summary (WF-05) |
| `images/workflows/08-run-view-initial.png` | workflows | The Workflow's description sits under its name; every step in the plan has an "Each thread must: … · Whole batch must: …" line, plus the amber "Nothing checks how many…" warning on a multi-thread step without a batch rule | Run view rule summary (WF-05, UX-workflow-run-intent-hidden) |
| `images/workflows/09-run-result-passed.png` | workflows | Each step's results start with its "Each thread must: … · Whole batch must: …" line; the description shows under the name | Run view rule summary (WF-05, UX-workflow-run-intent-hidden) |
| `images/workflows/12-run-genuine-parallelism.png` | workflows | Same rule-summary line above each step's results | Run view rule summary (WF-05, UX-workflow-run-intent-hidden) |
| `images/workflows/17-history-rerun-disabled.png` | workflows | The History header shows a compare hint ("Select 2 runs to compare") and an always-visible, disabled **Compare selected** button | History compare hint (WF-04) |
| `images/endpoints-and-contract/15-real-nested-response.png` | endpoints-and-contract | The request pane now takes 40% of the Run view (was a fixed 400px), so the response starts higher and gets more room | 40/60 default split (UX-request-response-split) |
| `images/history/01-run-view-before-send.png` | history | The request pane now takes 40% of the Run view (was a fixed 400px), so the response starts higher and gets more room | 40/60 default split (UX-request-response-split) |
| `images/history/02-response-after-send.png` | history | The request pane now takes 40% of the Run view (was a fixed 400px), so the response starts higher and gets more room | 40/60 default split (UX-request-response-split) |
| `images/history/08-load-into-run-result.png` | history | The request pane now takes 40% of the Run view (was a fixed 400px), so the response starts higher and gets more room | 40/60 default split (UX-request-response-split) |
| `images/endpoints-and-contract/03-workspace-with-project.png` | endpoints-and-contract | The sidebar's **Resources** header is a collapse toggle with a chevron (and a count once the project has Resources) | Resources filter and collapse (UX-sidebar-resources-unfiltered) |
| `images/workflows/04-step-login-filled.png` | workflows | The Extract rule has no scope dropdown: the variable name is a select-or-type field, and a typed name like `authToken` shows no scope badge (it stays in the workflow) | Workflow-scoped variables (WF-06) |
| `images/workflows/05-step-create-fixture-filled.png` | workflows | Same: no scope dropdown beside the Extract rule's variable name | Workflow-scoped variables (WF-06) |
