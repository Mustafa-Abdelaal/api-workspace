# Priorities

The product owner's ranking of open work. `batch-run`, `night` and `project-planning` take work in this order, top to bottom. Ranking an item does not promote it (CLAUDE.md §1, `docs/backlog.md`); Full item text, design and Brief live in the backlog; this file holds only the rank and the reason.

**Levels.** **P0** unsafe or wrong: a secret leaks, data is lost, or the wrong request is sent. **P1** the owner's daily pain, a core persona's main job blocked, or a Postman switcher's dealbreaker. **P2** real friction with a workaround. **P3** polish. Within a level: how many users hit it × how often ÷ size, and items that build on recent work first.

Last ranked: 2026-12-07. Every shipped row was dropped (shipped work is in `features.md`; older rankings and their row numbers are in `git log -p docs/product/priorities.md`).

**Before building any row:** confirm it still applies in the code, because an open row can already be done.

**🎨 The owner sees it first.** A row marked 🎨 changes what users see in a way the owner has not approved yet (owner preference 29). It is not built until the owner has seen a sketch or demo and said yes. No row is marked today.

## Tonight (2026-12-17, promoted for 24 hours)

Resumed work first, then the backlog items, then the ten new ideas. The list and outcomes are in [temporary-promotions-2026-12-17](temporary-promotions-2026-12-17.md).

## Build queue (owner interview, 2026-12-07)

All promoted. Full text and Briefs: `docs/backlog.md`, *⚑ DECIDED 2026-12-07*.

| Order | Item | Level | Size | Why this rank |
|--:|:--|:--|:--|:--|
| 🎨 2 | UX-tree-readability | P1 | M | ✅ Shipped 2026-12-22 (`2b4a2d28`). |
| 🎨 3 | UX-response-structure-readability | P1 | M | ✅ Shipped 2026-12-22 (`2757929b`). |
| 4 | UX-compare-environments | P2 | L | Approved idea; PMS deploys each environment separately. ✅ Shipped (`61e2167f`). |
| 5 | UX-folder-check | P2 | M | ✅ Shipped 2026-12-08 (`fa24b632`). |
| 6 | UX-copy-bug-report | P2 | S | ✅ Shipped 2026-12-08 (`6d8b9618`). |
| 7 | UX-workflow-file-upload | P2 | M–L | Approved idea; finishes file support. ✅ Shipped (`7e8eed78`). |
| 8 | DYNAMIC-VARIABLES | P2 | M | A Postman habit that is missing. ✅ Shipped (`3ac70e92`). |
| 9 | REQUEST-WAIT-TIME | P2 | M | Slow exports time out. ✅ Shipped (`33244901`). |
| 10 | UX-shipped-features-discoverability | P3 | S–M | ✅ Shipped 2026-12-24 (`94c06137`). |
| 11 | Small ones: UX-restore-workflow-view, UX-sidebar-double-click-keeps-tab, OFFICIAL-WORKFLOW-DEMO-CLEANUP, SYNC-READINESS-FILTER-TREE | P3 | S each | Owner ticked all four. ✅ UX-restore-workflow-view shipped 2026-12-17 (`454eb39c`). ✅ OFFICIAL-WORKFLOW-DEMO-CLEANUP (`08a05808`) and SYNC-READINESS-FILTER-TREE (`fc05e2b3`) shipped 2026-12-09. ✅ UX-sidebar-double-click-keeps-tab shipped (`e3f2df66`). |
| 12 | The 16 ready review follow-ups (listed in the backlog) | P3 | S–M each | Ready, no decision needed. |

**Tasks** (audits and checks the owner calls by name, never in a night queue) are listed in the same backlog section; `UX-fullscreen-layout-audit` goes first.

## Open and promoted

| # | Item | Level | Size | What is left |
|:--|:--|:--|:--|:--|
| ▲3 | IAM-SSO-LOGIN | P1 | L, 3 slices | ✅ **All 3 slices shipped 2026-12-08** (`ac45da5b` sign-in, `cc2463ac` revocation, `91d44d5f` other ways in closed), off by default. Left: the IAM setup under *Waiting on the owner* (including IAM's `/oauth/logout`, isupply-iam PR 16961), then a live check, among them whether desktop Log out leaves a "Sign in" window open. |

## Proposed, not promoted (2026-12-15)

Out of scope until the owner promotes them (CLAUDE.md §1). In the order I would take them.

| Item | Level | Size | Note |
|:--|:--|:--|:--|
| CONCURRENCY-DESKTOP-SENDER | P2 | L | The owner said the desktop app *must* send past 6 at once. Needs an ADR first (load testing is out of Phase 8). Research briefs C1, C3 and C5 in `docs/research/` come first. |
| CONCURRENCY-SERVER-RELAY | P3 | L | Needs an ADR. Research briefs C1 and C2: the relay already exists for single requests, so the cap may be only the browser-to-Postboy hop. |
| CONCURRENCY-LOCAL-HELPER | P3 | L | After the desktop sender. Research brief C4. |
| IAM-SSO-revoke-idle | P2 | S | ✅ Shipped 2026-12-17 (`c37c821c`), built under the one-night temporary promotion. |
| UX-bug-report-size-cap | P3 | S | ✅ Shipped 2026-12-22 (`893a04f1`). |
| UX-folder-check-send-body | P3 | S | ✅ Shipped 2026-12-22 (`a3b96d97`). |
| UX-postman-query-param-masking | P3 | S | ✅ Shipped 2026-12-22 (`ebbd6f57`). |
| UX-use-as-variable-existing-rule | P3 | S | Proposed 2026-12-22 by the review of **Update on every send**: say when a matching Extractions rule already exists, and allow changing its scope. |
| UX-typed-query-saved | P1 | S | Proposed 2026-12-22: a query typed into the address is saved even if Params was never opened. |
| UX-curl-apply-keeps-query | P2 | S | Proposed 2026-12-22: **Edit as cURL** → **Apply** keeps the query string. |

## Waiting on the owner

- **Design picks** for the sidebar tree and response readability (🎨 rows above).
- **IAM registration** for Login with iSupply, and **the teammate session**: both are tasks in the backlog. The session's script is written: [kit](../audits/2026-12-07-teammate-session/kit.md).
- UX-history-mine-server-side: parked by the owner.
- **Which research briefs to run first** (`docs/research/README.md` suggests C1, C5, P1, P2, U1, U2).
