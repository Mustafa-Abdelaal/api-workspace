# Priorities

The product owner's ranking of open work. `batch-run`, `night` and `project-planning` take work in this order, top to bottom. Ranking an item does not promote it (CLAUDE.md §1, `docs/backlog.md`); Full item text, design and Brief live in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-12-07. Every shipped row was dropped (shipped work is in `features.md`; older rankings and their row numbers are in `git log -p docs/product/priorities.md`).

**Before building any row:** confirm it still applies in the code, because an open row can already be done.

**🎨 The owner sees it first.** A row marked 🎨 changes what users see in a way the owner has not approved yet (owner preference 29). It is not built until the owner has seen a sketch or demo and said yes. No row is marked today.

## Top of the queue (owner, 2026-12-08)

Promoted. Built right after the work already started (Login with iSupply and the legacy Example credentials cleanup).

| Order | Item | Level | Size | Why this rank |
|--:|:--|:--|:--|:--|
| 0 | UX-effects-performance | P1 | M | *"Animations are still really heavy even on my own brave browser, they lag a lot"*. |

## Build queue (owner interview, 2026-12-07)

All promoted. Full text and Briefs: `docs/backlog.md`, *⚑ DECIDED 2026-12-07*.

| Order | Item | Level | Size | Why this rank |
|--:|:--|:--|:--|:--|
| 1 | UX-legacy-example-credentials-cleanup | P0 | S | Real tokens readable by every member, and coworkers now use the app. |
| 🎨 2 | UX-tree-readability | P1 | M | The owner's daily pain; waits for a design pick. |
| 🎨 3 | UX-response-structure-readability | P1 | M | Second complaint about reading responses; waits for a design pick. |
| 4 | UX-compare-environments | P2 | L | Approved idea; PMS deploys each environment separately. |
| 5 | UX-folder-check | P2 | M | Approved idea; the check after a deploy. |
| 6 | UX-copy-bug-report | P2 | S | Approved idea. |
| 7 | UX-workflow-file-upload | P2 | M–L | Approved idea; finishes file support. |
| 8 | DYNAMIC-VARIABLES | P2 | M | A Postman habit that is missing. |
| 9 | REQUEST-WAIT-TIME | P2 | M | Slow exports time out. |
| 10 | UX-shipped-features-discoverability | P3 | S–M | The owner could not find shipped features. |
| 11 | Small ones: UX-restore-workflow-view, UX-sidebar-double-click-keeps-tab, OFFICIAL-WORKFLOW-DEMO-CLEANUP, SYNC-READINESS-FILTER-TREE | P3 | S each | Owner ticked all four. |
| 12 | The 16 ready review follow-ups (listed in the backlog) | P3 | S–M each | Ready, no decision needed. |

**Tasks** (audits and checks the owner calls by name, never in a night queue) are listed in the same backlog section; `UX-fullscreen-layout-audit` goes first.

## Open and promoted

| # | Item | Level | Size | What is left |
|:--|:--|:--|:--|:--|
| ▲3 | IAM-SSO-LOGIN | P1 | L, 3 slices | **In the 2026-12-07 night run.** Login with iSupply on web and desktop, access removed when IAM removes it (ADR 040, `docs/iam-sso.md`). Live sign-in needs the IAM setup under *Waiting on the owner*. |

## Waiting on the owner

- **Design picks** for the sidebar tree and response readability (🎨 rows above).
- **IAM registration** for Login with iSupply, and **the teammate session**: both are tasks in the backlog.
- UX-history-mine-server-side: parked by the owner.
