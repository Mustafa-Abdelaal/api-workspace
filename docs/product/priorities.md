# Priorities

The product owner's ranking of open work. `batch-run` and `project-planning` take work in this order when the user asks for "high priority first". Ranking an item does not promote it: backlog items still wait for the owner (CLAUDE.md §1, `docs/backlog.md`). Full item text lives in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-10-22. IDs are the backlog's own. **Status:** `promoted` = decided (⚑), or promoted by the user's 2026-10-17 "our entire backlog" (see the UX Audit Queue intro in `docs/backlog.md`); `audit queue` = an audit row from a later run, promoted only by `/ux-audit fix` (S rows) or the owner; `proposed` = waits for the owner.

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| 1 | HIST-MASK | P0 | S | proposed | Login responses (access tokens) and `Set-Cookie` / refreshed `Authorization` headers are saved in clear in History, and Save as Example keeps a login response's token in its body: every member reads them, and the Postman export carries example bodies out. |
| 2 | UX-variable-empty-resolves-green | P0 | S | promoted | An empty variable shows green and sends `/api//books`: the wrong request goes out with no warning. |
| 3 | VAR-OVERRIDE-ADD | P1 | S–M | proposed | The owner couldn't find how to use their own credentials on dev (2026-10-22); overrides are the personal-vs-shared answer (theme 4) and the only way a member without edit rights uses their own values. Small, frontend only; AUTH-PROFILES leans on it. |
| 4 | AUTH-PROFILES | P1 | L | proposed (design pending) | The owner's daily pain on two real systems (tenant/landlord, seller/buyer/admin). Builds on Login Token Automation and per-person selection; unlocks multi-actor Workflows. Needs a design pass and an ADR. |
| 5 | UX-sync-postman-enrich-import | P1 | M | promoted (⚑ A) | Brings Postman's examples and values onto synced endpoints; closes the main Postman-to-sync gap. |
| 6 | UX-sync-sample-values | P1 | M | promoted | Synced bodies open as `""` / `0`; plausible samples make a synced endpoint usable at first send. |
| 7 | UX-sync-endpoint-descriptions, UX-sync-missing-response-contracts | P1 | M | promoted (Postboy side) | 3 of 120 synced endpoints have a description and 46 have no Resource: the contract-first promise is thin on the owner's main project. |
| 8 | UX-workflow-run-view-scan, UX-workflow-expected-status-red | P2 | M | promoted | QA can't see a run's verdict at a glance; expected 409s show red. Core to the concurrency pillar. |
| 9 | UX-workflow-dryrun-chain, UX-workflow-step-required-markers | P2 | M | promoted | Building a chain needs guesswork today. |
| 10 | UX-workflow-rerun-failed-chains, UX-workflow-compare-shallow | P2 | M | promoted | Extracting workflows can't re-run a failed step. |
| 11 | UX-postman-history-global (B) | P2 | M | promoted (⚑ B) | Postman's "what did I send" habit; findability across endpoints. |
| 12 | UX-import-preview-names, UX-import-folder-order, UX-import-existing-project-defaults, UX-import-feedback-gaps, UX-import-descriptions, UX-openapi-import-preview-paths, UX-curl-import-form-file, UX-import-dto-field-writes | P2 | S–M | promoted | The import flow is the first thing a Postman switcher meets. |
| 13 | UX-postman-first-run-import, UX-export-findability, UX-postman-terminology-map | P2 | S | promoted | First-week Postman switchers. |
| 14 | UX-workflow-delay-copy-wrong, UX-workflow-custom-url-baseurl, UX-workflow-helper-prose-repeated, UX-workflow-editor-scale, UX-workflow-step-duplicate, UX-workflow-picker-search, UX-workflow-synced-generic-labels, UX-workflow-divergence-no-action, UX-workflow-add-to-existing, UX-workflow-no-deep-link | P2 | S–M | promoted | Workflow authoring friction: copy, scale, picker, reuse, links. |
| 15 | UX-sidebar-filter-enter-collapses, UX-tabs-active-offscreen, UX-tabs-postman-gestures, UX-response-tools-gap | P2 | S–M | promoted | Power-user parity with Postman. |
| 16 | UX-workflow-a11y-focus-names, UX-workflow-flaky-banner, UX-workflow-run-render-cost, UX-workflow-history-step-count, UX-workflow-delete-history-undo, UX-workflow-sidebar-meta, UX-workflow-sidebar-reach, UX-workflow-polish-nits | P2–P3 | S–M | promoted | Accessibility, performance and polish debts in Workflows. |
| 17 | UX-sync-docs-ownership-contradiction, UX-urlbar-no-base-url-contrast, UX-summary-resource-zero-fields-flash, UX-search-word-order, UX-postman-shortcut-map, UX-postman-code-snippets, UX-postman-polish-nits | P3 | S | promoted | Small fixes and nits. |

## Waiting on the owner

- **AUTH-PROFILES design**: switcher placement, profiles per project or per environment (see backlog entry).
- **ENUM-INPUT strictness**: shipped warn-not-block; confirm or ask for pick-only.
- **UX-workflow-secrets-in-run-history backfill**: old Workflow runs still hold tokens in clear (A: mask them in a one-off migration, recommended).
- **UX-sync-folder-fragmentation**: collapse single-endpoint folders on sync (A, recommended) or keep.
