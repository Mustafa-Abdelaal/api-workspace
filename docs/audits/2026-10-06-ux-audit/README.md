# UX Audit — 2026-10-06 (fix mode, delta walk)

**Mode:** `fix`, scope all, no fix cap ("all you can handle"), plus one item the user brought: *imported/synced endpoints open their body as Raw — default everything to Form, JSON opt-in, make it a hard rule.*
**Baseline:** [2026-10-05 UX audit](../2026-10-05-ux-audit/README.md) and its backlog queue. The four ⚑ decisions from that run were **left pending at the user's request**; nothing in them was touched.
**Files:** [`fixed.md`](fixed.md) (the three slices)

## How the run went

- **A delta walk, not a full re-audit.** The user's item (Form default) took most of the session, so this run walked only the journeys the last run skipped and the surfaces the slices touched: the imported-endpoint Body editor, Send, Save as Example, the Examples and History tabs (incl. Clear), and the Workflow editor with a step body. The `impeccable` critique/audit and the Wanderer (light) contrast scan were **not re-run**; scores are carried from 2026-10-05. A fresh full round is queued as the next session.
- **Still unwalked:** suite execution and run history, drift report with a linked Resource, folder drag-and-drop, Source Sync push UI, OAuth2 sign-in, Admin pages, session expiry, the ≈1100px width check, the full Wanderer scan.
- **Review:** each behavioral slice went through the `reviewer` subagent (slice 1: two rounds, slice 2: one round). Slice 3 was a copy-only change and skipped review.
- **Seeded data left in the dev DB:** the 2026-10-05 users/projects, plus the project **Form Default Check** (one endpoint `POST /orders`, imported from an OpenAPI file with a JSON body), one saved Example and a few History rows on Storefront API's *Health check*, and one unsaved-then-discarded workflow step. Vite on `:5174` was started for this run.

## Shipped

| Slice | What a user sees | Commit |
|---|---|---|
| Form default, typed rows (user request) | Source Sync, OpenAPI file import, Postman import, History's Load into Run, Example tabs and replaced drafts open the body in **Form**. Each row has a **Sent as** menu so numbers, true/false, lists and objects are sent as themselves. Raw is something you switch to; it opens by itself only for a body rows can't hold exactly. CLAUDE.md Rule 14 + review rule UI-12 make this a hard rule. | `3264f90` |
| Workflow step bodies stay typed | A step prefilled from an Example or loaded from the server no longer turns `2` into `"2"` the moment a row is edited; step rows get the same **Sent as** menu. | `1f6b301` |
| Clear history says what it deletes | "Delete all 2 recorded requests for this endpoint? Everyone on the project loses them…" | `c9af7cd` |

## Decisions for you

| ID | Decision |
|---|---|
| [UX-form-existing-raw-bodies](../../backlog.md) | Endpoints an earlier import stored as `raw` still open on JSON. Convert the ones Form can hold exactly (A), or leave stored data alone (B, recommended)? |
| [UX-response-default-json-tree](../../backlog.md) | The response panel's default Pretty tree still reads like JSON (`"ok"` with quotes) while History shows the same data as Readable. Open the response in Readable (A), drop the quotes from the tree (B, recommended), or leave it? |

The four ⚑ items from 2026-10-05 stay pending, unchanged.

## New open findings

| ID | Sev | Size | Summary |
|---|---|---|---|
| UX-form-nested-values | P3 | M | A List or Object Form row (an imported nested field) is edited by typing its value as text in one box. A nested editor or add/remove-item rows would finish Rule 14 for nested bodies. |
| UX-step-rawform-reread | P3 | S | The Workflow step body keeps its old rows after you edit the Raw text and switch back to Form; the main builder re-reads since `3264f90`. |

## Scorecard

Carried from 2026-10-05 (no re-measure); deltas only where a shipped slice moved a dimension.

| Dimension | 2026-10-05 | Now | Why |
|---|---|---|---|
| Beginner clarity | 3 | 3 | A synced endpoint now opens on key/value rows, not JSON. Counted in the next full run. |
| Beginner discoverability | 2 | 2 | — |
| Power-user efficiency | 3 | 3 | — |
| Keyboard & a11y | 3 | 3 | — |
| Feedback & states | 2 | 2 | — |
| Look & feel (Wanderer) | 3 | 3 | Not re-scanned. |
| Look & feel (Duelist) | 4 | 4 | The new Sent-as column was walked in Duelist and fits. |
| Consistency | 2 | 2 | Response panel (Raw/Pretty) and History (Readable/JSON) still differ. |

## What's working

- The Form editor handled typed values with no layout rework: the "Sent as" column fits in the main builder and the half-width step column.
- History's Readable view, the Clear confirmation being an AlertDialog with a focus-returning Cancel, and Save as Example's one-field dialog.

## Resolved since last run

None of the 2026-10-05 queue rows changed state. `UX-response-extract-button-wrap` and friends stay fixed as recorded in that report.

## Docs sync

README, handbook (endpoints, project-management, scenario-suite, history), `docs/source-sync.md`, `docs/rules/frontend.md`, `postman-ui.md`, `review-checklist.md` (UI-12) and CLAUDE.md (Rule 14) were updated in the slice commits. `docs/sync-state.md` is not advanced (its bookmark still predates commits this session did not review). No visual-guide screenshot shows the Form body editor or the Clear dialog, so `docs/stale-screenshots.md` is unchanged.

## Recommended next sessions

1. A full `/ux-audit fix` round with the `impeccable` passes and a Wanderer scan, walking the still-unwalked journeys above.
2. When you're ready: the two ⚑ decisions above, then the four from 2026-10-05.
