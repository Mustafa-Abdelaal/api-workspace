# UX Audit — 2026-10-22 (fix, scope `all`): three easy wins from the cold task test

**Mode:** `fix` (`--fixes=3`). **Scope:** `all`, run as a **short** pass. The baseline is a few hours old: this
morning's [cold task test](../2026-10-22-ux-audit-tasks-core/README.md) (25 findings, 21 of them S) and the three
2026-10-17 screen audits ([sync](../2026-10-17-ux-audit-sync/README.md),
[workflows](../2026-10-17-ux-audit-workflows/README.md), [postman-switch](../2026-10-17-ux-audit-postman-switch/README.md)).
So this run ships the top eligible S findings and re-walks only what changed since 2026-10-17, instead of a full
re-audit. **Files:** [`fixed.md`](fixed.md) · [`findings.md`](findings.md) (5 new S findings: 2 from the walk, 3 from the
slices' product reviews) · no committed
screenshots (`*.png` is gitignored; the cited ones are in `.playwright-mcp/ux-fix/` in the working copy).

## ⚑ Needs your decision

Nothing new is big. Five of the eight ⚑ items from this morning's run are still open and still need you, with the same
recommendations ([backlog](../../backlog.md#-found-2026-10-22-by-ux-audit-tasks-core-report)); the other three are
fixed here.

| ID | Sev · Size | Decision (recommendation) |
|---|---|---|
| UX-settings-entry-hidden | P1 · S | Gear always visible on the selected project **(A)** vs a top-bar Settings entry (B). Not fixed here: two directions. |
| UX-scratchpad-save-flow | P1 · M | A real save dialog (A). |
| UX-history-no-sender | P2 · L | Sender column, additive (A) vs local "mine" marker (B). |
| UX-row-actions-hover-only | P2 · S | "…" on the active row and on focus + Rename (A) vs faint "…" everywhere (B). |
| UX-project-variable-copies | P2 · M | Real project-scope variables (A) vs one row per copy (B). |

## Shipped

| Finding | What a user sees now | Commit |
|---|---|---|
| UX-variable-chip-secret-shown (P1) | Hovering `{{password}}` shows dots with an eye to reveal; your own value is typed hidden; `{{` suggestions and a Workflow step's extract list show dots too. | 61fe817 |
| UX-endpoint-move-no-visible (P1) | **Move to…** in an endpoint's "…" and right-click menus (and a Move hover button in a wide sidebar); Undo; focus stays in the tree. | ba8f98a |
| UX-token-automation-silent (P1) | Login Token Automation says what it does, a Refresh confirms with a toast, the placeholders are examples, and the Extractions tab points to it. | e03cf2c |

## How the run went

- **Degraded, on purpose:** no impeccable `critique`/`audit` pass this time. Every primary surface had one on
  2026-10-11/17 and this morning's task run diagnosed the same screens; re-running it hours later would repeat that
  work (CLAUDE.md §1a, short sessions). Recorded here so the next full run knows.
- **Carried queue rows not re-verified.** The agent re-checking the 2026-10-17 rows in code hit a rate limit and
  stopped before reporting. Those rows are unchanged in the backlog; the next run re-verifies them first.
- **Live walk** (Playwright, 1280×900 then 1280×720, owner fixture of the Bookshop project): Log in request (Body,
  variable popover), Project Settings Overview and Auth, Examples, the Import dialog, the Extractions tab. Surfaces
  changed since 2026-10-17 that the walk covered: Examples, Import dialog, Export copy, Login Token Automation.
  Not walked: the Run view's body/query hints, enum picker, workflow failed-step view, the import change report (no
  file fed), sync surfaces.
- **Contrast** (`contrast-scan.js`): Log in request 0 real failures in Duelist (77 checked) and Wanderer (72); the
  only hits are the transparent input under the chip overlay, a known false positive. Settings → Auth 0/76 in both
  themes; Examples 0/45 Duelist; Import dialog 0/7 Duelist.
- **Environment:** Docker was down and was started; Vite ran on **5175** (5174 belongs to another project's
  container). Both are stopped at the end. No data seeded: the run used this morning's task fixtures (left in the dev
  DB; the next task-run seed resets them). The Move to… checks moved *List books* around and put it back at the
  root; nothing else was changed.
- **Reviews:** every slice had the `reviewer` (two CHANGES REQUESTED → APPROVE, see `fixed.md`) and the
  `product-owner` (SHIP each time).

## Scorecard

No scorecard delta this run: the scores belong to a full pass, and this one re-scored nothing. The task-test score
from this morning stands at 23/47 unaided; T-FLD-01 (failed by every tester) and T-AUTH-02 (unsure) are the jobs
these fixes target, so the next `/ux-audit tasks core` should show them move.

## What's working (seen again today)

- **Beginner:** the unresolved-variable and drift copy; the Auth tab's batch "Reassign endpoint auth…"; the empty
  Examples state with one primary action.
- **Power:** the folder picker is fully keyboard-driven (↓↓ Enter); the Undo toast pattern is consistent across
  delete, drag and Move.

## Backlog

5 queue rows added (UX-token-refresh-readonly P2, UX-move-dialog-extra-step, UX-token-pointer-when-configured,
UX-sidebar-same-name-projects, UX-export-help-wall, all S), 3 marked shipped (the fixes above, in the queue and in
their ⚑ entries), 0 resolved from earlier runs (not re-verified this run, see above).

## Recommended next sessions

1. Decide UX-settings-entry-hidden (A/B); it's S either way, so it ships in minutes after the call.
2. `/ux-audit fix` again: the eligible S rows include UX-palette-focus, UX-settings-save-feedback,
   UX-env-unselected-first-run, UX-extract-template-path, UX-auth-strip-shows-saved, UX-url-enter-no-send.
3. `/ux-audit tasks core` after those, to measure T-FLD-01 and T-AUTH-02.
