# Priorities

The product owner's ranking of open work. `batch-run` and `project-planning` take work in this order when the user asks for "high priority first". Ranking an item does not promote it: backlog items still wait for the owner (CLAUDE.md §1, `docs/backlog.md`). Full item text lives in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-10-26, after the owner settled AUTH-PROFILES (ADR 039) and every open call on the *Waiting on the owner* list, and handed the queue to an overnight `/batch-run`: *"make sure you have everything listed in correct priority order in the backlog as I'll let the overnight run go through it one by one"*. Shipped rows were dropped (they live in `features.md` and the backlog). IDs are the backlog's own. **Status:** `promoted` = decided (⚑) or promoted by the user (2026-10-17 "our entire backlog", 2026-10-22 "sure do 1-2", 2026-10-26 § ⚑ DECIDED 2026-10-26 in `docs/backlog.md`); `proposed` = waits for the owner.

**For the batch run:** take rows top to bottom. Rows 3–8 are one feature in dependency order; each is its own batch. Rows that share a module say so in *Why*.

| # | Backlog ID(s) | Level | Size | Status | Why this rank |
|--:|:--|:--|:--|:--|:--|
| 1 | HIST-MASK B | P0 | S–M | SHIPPED 2026-10-26 | History rows, Examples and Workflow runs saved before 2026-10-22/24 still show tokens and passwords to every member, and the Postman export carries example bodies out. A one-off migration, approved by the owner. |
| 2 | UX-send-redacted-placeholder | P2 | S | SHIPPED 2026-10-26 | Ranked with row 1 because the backfill puts more `[redacted]` values into old rows people load and send. |
| 3 | AUTH-AREAS-1 (AUTH-PROFILES, ADR 039) backend and migration | P1 | L | SHIPPED 2026-10-27 | The owner's daily pain on two real systems (tenant/landlord, seller/buyer/admin), the top pain theme in `users.md`. Everything else in the feature builds on these tables. Run the dry-run command before `migrate`. |
| 4 | AUTH-AREAS-2 Project Settings → Auth | P1 | M–L | SHIPPED 2026-10-27 | Areas and logins have to be set up before anyone can switch. |
| 5 | AUTH-AREAS-3 sending through the active login | P1 | M | SHIPPED 2026-10-28 | `inherit` resolves through area and login; per-login tokens in the person's override. |
| 6 | AUTH-AREAS-4 top-bar switcher | P1 | M | SHIPPED 2026-10-28 | The one-action switch the owner asked for (*"immediately and freely switch"*). Also gives members without edit rights **Log in again** (replaces UX-token-refresh-readonly). |
| 7 | AUTH-AREAS-5 History login and Workflow **Run as** | P1 | M | SHIPPED 2026-10-28 | One run plays seller, buyer and admin: the QA follow-up the owner chose to build now. |
| 8 | UX-history-no-sender (A) | P2 | M | SHIPPED 2026-10-29 | Same History screens as row 7: who sent each request, beside which login, with a Mine / Everyone filter. |
| 9 | UX-sync-sample-values | P1 | M | SHIPPED 2026-10-29 | Synced bodies open as `""` / `0`; plausible samples make a synced endpoint usable at first send. |
| 10 | UX-sync-endpoint-descriptions, UX-sync-missing-response-contracts | P1 | M | SHIPPED 2026-10-29 (Postboy side; sender PHPDoc and Resource annotations remain the backend team's) | 3 of 120 synced endpoints have a description and 46 have no Resource: the contract-first promise is thin on the owner's main project. |
| 11 | UX-sync-postman-enrich-import | P1 | XL | promoted (⚑ A) | Brings Postman's examples and values onto synced endpoints; closes the main Postman-to-sync gap. Under the M items only for size. |
| 12 | UX-row-actions-hover-only (A) | P2 | S | promoted (2026-10-26) | Testers couldn't find Rename or Delete; endpoints had no Rename (owner preference 17, kept clean per preference 5). |
| 13 | UX-env-unselected-first-run, UX-extract-template-path, UX-auth-strip-shows-saved, UX-phantom-unsaved | P2 | S | promoted (2026-10-26) | First-hour traps from the task test (owner preference 18): a new member's first Send fails on No Environment, the token template stores nothing, the summary contradicts the Auth tab (after row 5, which changes that strip), a clean body reads Unsaved. |
| 14 | UX-project-variable-copies (A, with the owner's additions) | P2 | M | promoted (2026-10-26) | Project variables become one real value, every environment lists the project defaults it doesn't set, and Compare shows default vs custom per environment (owner's words in the backlog). |
| 15 | VAR-SECRET-FLAG | P2 | M | promoted (2026-10-26) | A real Secret switch instead of guessing from the name. After row 14: same Variables panel rows. |
| 16 | UX-restricted-notice-what-you-can-do | P2 | S | promoted (2026-10-26) | The view-only notice says only what members can't do (owner preference 9). |
| 17 | UX-workflow-shared-literal-token, UX-viewonly-contract-nudge | P2–P3 | S | promoted (2026-10-26) | QA without edit rights: a race without login fails 5×401 and invites a pasted shared token (the hint should point at **Run as** and the switcher), and an edit nudge they can't act on. |
| 18 | UX-sync-folder-fragmentation (A) | P2 | M | promoted (2026-10-26) | 18 of 39 synced folders hold one endpoint; one-endpoint tags go into the parent folder. |
| 19 | UX-workflow-run-view-scan, UX-workflow-expected-status-red | P2 | M | promoted | QA can't see a run's verdict at a glance; expected 409s show red. Core to the concurrency pillar. |
| 20 | UX-workflow-dryrun-chain, UX-workflow-step-required-markers | P2 | M | promoted | Building a chain needs guesswork today. |
| 21 | UX-workflow-rerun-failed-chains, UX-workflow-compare-shallow | P2 | M | promoted | Extracting workflows can't re-run a failed step. |
| 22 | UX-response-tree-wrapped-list | P2 | S | promoted (2026-10-26) | Laravel's `{data:[…]}` lists, the owner's normal response shape, open collapsed. (Its M sibling UX-contract-save-wrapped-list still waits, see below.) |
| 23 | UX-postman-history-global (B) | P2 | M | promoted (⚑ B) | Postman's "what did I send" habit. After row 8, so "My recent sends" can use the recorded sender. |
| 24 | UX-import-preview-names, UX-import-folder-order, UX-import-existing-project-defaults, UX-import-feedback-gaps, UX-import-descriptions, UX-openapi-import-preview-paths, UX-curl-import-form-file, UX-import-dto-field-writes | P2 | S–M | promoted | The import flow is the first thing a Postman switcher meets. |
| 25 | UX-postman-first-run-import, UX-export-findability, UX-postman-terminology-map | P2 | S | promoted | First-week Postman switchers. |
| 26 | UX-palette-focus, UX-url-enter-no-send, UX-env-switch-stale-response | P2–P3 | S | promoted (2026-10-26) | Power-user habits from the task test (palette focus, Enter to send, stale response after a switch). |
| 27 | UX-workflow-delay-copy-wrong, UX-workflow-custom-url-baseurl, UX-workflow-helper-prose-repeated, UX-workflow-editor-scale, UX-workflow-step-duplicate, UX-workflow-picker-search, UX-workflow-synced-generic-labels, UX-workflow-divergence-no-action, UX-workflow-add-to-existing, UX-workflow-no-deep-link, UX-workflow-blank-copy | P2–P3 | S–M | promoted | Workflow authoring friction: copy, scale, picker, reuse, links. |
| 28 | UX-sidebar-filter-enter-collapses, UX-tabs-active-offscreen, UX-tabs-postman-gestures, UX-response-tools-gap | P2 | S–M | promoted | Power-user parity with Postman. |
| 29 | UX-workflow-a11y-focus-names, UX-workflow-flaky-banner, UX-workflow-run-render-cost, UX-workflow-history-step-count, UX-workflow-delete-history-undo, UX-workflow-sidebar-meta, UX-workflow-sidebar-reach, UX-workflow-polish-nits | P2–P3 | S–M | promoted | Accessibility, performance and polish debts in Workflows. |
| 30 | UX-move-dialog-extra-step, UX-token-pointer-when-configured, UX-sidebar-same-name-projects, UX-export-help-wall, UX-scratchpad-no-base-url-chip, UX-project-create-side-effects | P3 | S | promoted (2026-10-26) | Small fixes from the 2026-10-22 runs. UX-token-pointer-when-configured should name the area's login after ADR 039, not Login Token Automation. |
| 31 | UX-sync-docs-ownership-contradiction, UX-urlbar-no-base-url-contrast, UX-summary-resource-zero-fields-flash, UX-search-word-order, UX-postman-shortcut-map, UX-postman-code-snippets, UX-postman-polish-nits | P3 | S–M | promoted | Small fixes and nits. |
| 32 | UX-workflow-redacted-placeholder | P3 | S | proposed | Found by the UX-send-redacted-placeholder product review: a Workflow step filled from an Example or History row can still hold `[redacted]`, and Run sends it silently; flag it on the step before Run, like the Send note. |
| 33 | UX-request-header-masking-gap | P2 | S | shipped 2026-10-29 | Found by the HIST-MASK B code review: new History rows and Examples store `Cookie` and credential-named request headers in clear, which the backfill masked in old rows; mask them with the same rule. |
| 34 | UX-area-picker-owner-labels | P3 | S | SHIPPED 2026-10-29 | Found by the AUTH-AREAS-2 product review: the area folder picker doesn't say which area already covers an unticked endpoint, so ticking it can quietly move it out of another area. |
| 35 | UX-auth-tab-switch-inline | P3 | S | SHIPPED 2026-10-29 | Found by the AUTH-AREAS-4 product review: switch an endpoint's login from its Auth tab's *Inherits Tenant API · Seller* line. |
| 36 | UX-workflow-run-as-for-one-run | P2 | S–M | proposed | Found by the AUTH-AREAS-5 product review: a **Run this Workflow as…** choice in the Run tab for one run, applied to steps without a pick, with the saved Workflow unchanged. |
| 37 | UX-login-delete-step-count | P3 | S | proposed | Found by the AUTH-AREAS-5 product review: count the Workflow steps that run as a login in its delete dialog (needs a backend count). |
| 38 | UX-history-mine-server-side | P3 | S | proposed | Found by the UX-history-no-sender review: Mine filters only the shared 50 rows; a server-side Mine would keep your own last 50 on busy endpoints. Only if users report it. |
| 39 | UX-import-example-masking | P2 | S | proposed | Found by the review of UX-request-header-masking-gap: examples imported from a Postman file keep their request headers, bodies and responses exactly as in the file, so a literal `Authorization`, `Cookie` or password becomes readable by every member and Export writes it out again; mask them with the rules Save as Example uses. |
| 40 | UX-masked-header-echo-in-body | P3 | S | proposed | Found by the review of UX-request-header-masking-gap: the value of a newly masked request header (a `Cookie`, `X-Session-Key`) that a response echoes in its body is not searched for, so it stays in clear in History and Examples. |
| 41 | UX-sample-id-from-variable | P2 | S–M | proposed | Found by the UX-sync-sample-values review: an `*_id` sample of `1` can make a first Send of an update or delete land on someone else's record; offer a `{{variable}}` or an earlier response's value instead. |
| 42 | UX-sync-query-param-samples | P2 | S | proposed | Found by the UX-sync-sample-values review: required query params still open empty; run the same sample generator over them (backlog row UX-sync-sample-values lists it as not done). |
| 43 | UX-contract-empty-state-synced | P3 | S | proposed | Found by the UX-sync-missing-response-contracts review: the Contract view of a synced endpoint with no response Resource says a passive "No Resource linked"; say the code defines no response shape yet and link to the saved examples. |

## Waiting on the owner

- **UX-contract-save-wrapped-list** (M): Save as Resource on a `{data:[…]}` response shows "0 fields" and makes duplicate Resources. Not covered by "small audit fixes"; promote it to add it after row 22.
- **ENUM-INPUT strictness**: shipped as warn-not-block on 2026-10-21; confirm, or ask for pick-only.
- **UX-endpoint-move-no-visible B**: tree multi-select with a bulk **Move to…** (M).
- **Old login endpoints cleanup** (after ADR 039 ships): remove the `environments/{environment}/auth-config` endpoints that now map to the *Default* login.
- **Owner actions, not code**: the teammate session of UX-AUDIT-TASKS; re-push the PMS dev copy with `--dry-run` (UX-sync-dev-copy-stale); run `postboy:migrate-auth-logins --dry-run` on production before deploying AUTH-AREAS-1.
