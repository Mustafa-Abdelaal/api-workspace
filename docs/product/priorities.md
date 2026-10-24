# Priorities

The product owner's ranking of open work. `batch-run` and `project-planning` take work in this order when the user asks for "high priority first". Ranking an item does not promote it: backlog items still wait for the owner (CLAUDE.md §1, `docs/backlog.md`). Full item text lives in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-10-22, after the first cold task test (23/47 jobs done unaided, [report](../audits/2026-10-22-ux-audit-tasks-core/README.md)). IDs are the backlog's own. **Status:** `promoted` = decided (⚑), or promoted by the user's 2026-10-17 "our entire backlog" (see the UX Audit Queue intro in `docs/backlog.md`) or 2026-10-22 "sure do 1-2"; `audit queue` = an audit row from a later run, promoted only by `/ux-audit fix` (S rows) or the owner; `proposed` = waits for the owner.

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| 1 | HIST-MASK (A) | P0 | S | done 2026-10-22 | Login responses (access tokens) and `Set-Cookie` / refreshed `Authorization` headers are saved in clear in History, and Save as Example keeps a login response's token in its body: every member reads them, and the Postman export carries example bodies out. |
| 2 | UX-variable-empty-resolves-green | P0 | S | done 2026-10-22 | An empty variable shows green and sends `/api//books`: the wrong request goes out with no warning. |
| 3 | VAR-OVERRIDE-ADD | P1 | S–M | done 2026-10-24 | The owner couldn't find how to use their own credentials on dev (2026-10-22); overrides are the personal-vs-shared answer (theme 4) and the only way a member without edit rights uses their own values. AUTH-PROFILES leans on it. |
| 4 | UX-settings-entry-hidden (A) | P1 | S | promoted (2026-10-22, in batch) | Project auth, headers, members and Contract Health sit behind a hover gear; same hidden-entry pattern as VAR-OVERRIDE-ADD (owner preference 17). |
| 5 | UX-scratchpad-save-flow (A) | P1 | M | SHIPPED 2026-10-24 | The first loop (send, then save) breaks: the saved request loses project auth and fails at the next Send; two of four testers fell into it. |
| 6 | HIST-MASK-REQ | P1 | S–M | SHIPPED 2026-10-24 | Found by the HIST-MASK product review: History and Examples store the sent request body as sent, so a login's password is readable by every member and goes out in the Postman export. |
| 7 | AUTH-PROFILES | P1 | L | proposed (design pending) | The owner's daily pain on two real systems (tenant/landlord, seller/buyer/admin). Builds on Login Token Automation and VAR-OVERRIDE-ADD; unlocks multi-actor Workflows. Next: a `grill` session, then an ADR. |
| 8 | UX-env-unselected-first-run, UX-extract-template-path, UX-settings-save-feedback, UX-auth-strip-shows-saved, UX-phantom-unsaved | P2 | S | audit queue | First-loop traps from the task test: a new member's first Send fails on No Environment, the token template stores nothing, settings save silently, the summary contradicts the Auth tab, a clean body reads Unsaved. Small and cheap; next `/ux-audit fix`. |
| 9 | UX-sync-sample-values | P1 | M | promoted | Synced bodies open as `""` / `0`; plausible samples make a synced endpoint usable at first send. |
| 10 | UX-sync-endpoint-descriptions, UX-sync-missing-response-contracts | P1 | M | promoted (Postboy side) | 3 of 120 synced endpoints have a description and 46 have no Resource: the contract-first promise is thin on the owner's main project. |
| 11 | UX-sync-postman-enrich-import | P1 | XL | promoted (⚑ A) | Brings Postman's examples and values onto synced endpoints; closes the main Postman-to-sync gap. Ranked under the M items only for size. |
| 12 | UX-token-refresh-readonly, UX-workflow-shared-literal-token, UX-viewonly-contract-nudge | P2–P3 | S | audit queue (refresh-readonly needs promotion: a new write path) | QA without edit rights: no "log in now", a race without login fails 5×401 and invites a shared pasted token, and an edit nudge they can't act on (owner preference 9). |
| 13 | UX-workflow-run-view-scan, UX-workflow-expected-status-red | P2 | M | promoted | QA can't see a run's verdict at a glance; expected 409s show red. Core to the concurrency pillar. |
| 14 | UX-workflow-dryrun-chain, UX-workflow-step-required-markers | P2 | M | promoted | Building a chain needs guesswork today. |
| 15 | UX-workflow-rerun-failed-chains, UX-workflow-compare-shallow | P2 | M | promoted | Extracting workflows can't re-run a failed step. |
| 16 | UX-response-tree-wrapped-list, UX-contract-save-wrapped-list | P2 | S–M | audit queue | Laravel's `{data:[…]}` lists, the owner's normal response shape, open collapsed and save as a broken Resource. |
| 17 | UX-postman-history-global (B) | P2 | M | promoted (⚑ B) | Postman's "what did I send" habit; findability across endpoints. |
| 18 | UX-import-preview-names, UX-import-folder-order, UX-import-existing-project-defaults, UX-import-feedback-gaps, UX-import-descriptions, UX-openapi-import-preview-paths, UX-curl-import-form-file, UX-import-dto-field-writes | P2 | S–M | promoted | The import flow is the first thing a Postman switcher meets. |
| 19 | UX-postman-first-run-import, UX-export-findability, UX-postman-terminology-map | P2 | S | promoted | First-week Postman switchers. |
| 20 | UX-scratchpad-no-curl-copy, UX-palette-focus, UX-url-enter-no-send, UX-env-switch-stale-response | P2–P3 | S | audit queue (UX-scratchpad-no-curl-copy SHIPPED 2026-10-24) | Power-user habits from the task test (cURL copy, palette focus, Enter to send, stale response after a switch). |
| 21 | UX-workflow-delay-copy-wrong, UX-workflow-custom-url-baseurl, UX-workflow-helper-prose-repeated, UX-workflow-editor-scale, UX-workflow-step-duplicate, UX-workflow-picker-search, UX-workflow-synced-generic-labels, UX-workflow-divergence-no-action, UX-workflow-add-to-existing, UX-workflow-no-deep-link, UX-workflow-blank-copy | P2–P3 | S–M | promoted (blank-copy: audit queue) | Workflow authoring friction: copy, scale, picker, reuse, links. |
| 22 | UX-sidebar-filter-enter-collapses, UX-tabs-active-offscreen, UX-tabs-postman-gestures, UX-response-tools-gap | P2 | S–M | promoted | Power-user parity with Postman. |
| 23 | UX-workflow-a11y-focus-names, UX-workflow-flaky-banner, UX-workflow-run-render-cost, UX-workflow-history-step-count, UX-workflow-delete-history-undo, UX-workflow-sidebar-meta, UX-workflow-sidebar-reach, UX-workflow-polish-nits | P2–P3 | S–M | promoted | Accessibility, performance and polish debts in Workflows. |
| 24 | UX-move-dialog-extra-step, UX-token-pointer-when-configured, UX-sidebar-same-name-projects, UX-export-help-wall, UX-scratchpad-no-base-url-chip, UX-project-create-side-effects, UX-member-role-default | P3 | S | audit queue | Small fixes from the 2026-10-22 runs. |
| 25 | UX-sync-docs-ownership-contradiction, UX-urlbar-no-base-url-contrast, UX-summary-resource-zero-fields-flash, UX-search-word-order, UX-postman-shortcut-map, UX-postman-code-snippets, UX-postman-polish-nits | P3 | S | promoted | Small fixes and nits. |
| 26 | UX-restricted-notice-what-you-can-do | P2 | S | proposed | Found by the VAR-OVERRIDE-ADD product review: the view-only notice in every module only says "ask the owner for edit access", so members without edit rights don't learn they can still run, extract and use their own values (owner preference 9). |
| 27 | VAR-SECRET-FLAG | P2 | M | proposed (needs owner go-ahead: variable storage change) | Found by the HIST-MASK-REQ product review: which variables are masked is guessed from their names, so `authorId` or `keyword` are treated as secrets and a secret with an ordinary name is not; a real "secret" switch on a variable would replace the guess. |
| 28 | UX-send-redacted-placeholder | P3 | S | proposed | Found by the HIST-MASK-REQ product review: a field that still holds `[redacted]` after Load into Run or Open is sent as that text; flag it before Send like an unresolved variable. |

## Waiting on the owner

- **AUTH-PROFILES design**: switcher placement, profiles per project or per environment (see backlog entry). Recommended next: `/product-owner grill auth-profiles` once VAR-OVERRIDE-ADD ships.
- **UX-row-actions-hover-only**: A ("…" on the active row and on focus, plus Rename; recommended) or B (faint "…" on every row).
- **UX-project-variable-copies**: A (real project-scope variables; recommended) or B (keep copies, show as one row).
- **UX-history-no-sender**: A (sender on new rows + Mine/Everyone filter, L; recommended) or B (browser-local "mine" marker, S).
- **HIST-MASK B / UX-workflow-secrets-in-run-history backfill**: old History rows, examples and Workflow runs still hold tokens in clear (mask them in a one-off migration, recommended).
- **ENUM-INPUT strictness**: shipped warn-not-block; confirm or ask for pick-only.
- **UX-sync-folder-fragmentation**: collapse single-endpoint folders on sync (A, recommended) or keep.
