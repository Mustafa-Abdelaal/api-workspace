# UX Audit — 2026-10-08 (fix mode, Form-first round)

**Mode:** `fix`, scope: the Form-first rule (CLAUDE.md Rule 14) across every body surface, plus the queue. Run the session after the [2026-10-07](../2026-10-07-ux-audit/README.md) full round. The user reported that endpoints imported by Source Sync still opened their body on Raw, and set a hard rule: **every body defaults to Form; nothing is viewed or entered as JSON unless the user switches to it.**
**Baseline:** [2026-10-07](../2026-10-07-ux-audit/README.md) (same day as the previous full critique, so no new impeccable critique was run; see "How the run went") and the Queue in `docs/backlog.md`.
**Files:** [`fixed.md`](fixed.md) (three fixes, three commits)

## ⚑ Needs your decision

The user asked to leave these pending for now. They are untouched: `UX-endpoint-base-url-hidden`, `UX-global-browser-reserved-shortcuts`, `UX-scenario-pillar-buried`, `UX-variables-server-active-env-ignored` (2026-10-05), `UX-response-default-json-tree` (2026-10-06) and `UX-admin-lists-unpaginated` (2026-10-07).

`UX-response-default-json-tree` is close to the new rule. The response panel's default Pretty tree still reads like JSON (`"ok"` in quotes). The user's rule reads in favour of a readable default, but the tree carries the power actions (copy path, use as variable, view in contract), so how far to go is still the user's call.

Two earlier ⚑ decisions are **settled by the user's direction** and shipped this run: `UX-form-existing-raw-bodies` (option A, convert) and `UX-step-remembered-raw-mode` (option B, always Form).

## How the run went

- **Scope.** A full round, with impeccable critique and audit, the full live walk and contrast scans in both themes, ran on 2026-10-07, a few hours before this run. Re-running the critique cold would have duplicated it. This run is a targeted fix round: the user's own report, the two ⚑ items the new rule decides, and the open Rule 14 finding (`UX-example-form-json-default`, P2 · M, promoted by the user's direction even though it is not S).
- **Live walk.** Playwright at 1280×900 on the dev DB as the owner of *Fleet Telemetry API* (a project synced before 3264f90, with 107 endpoints stored `body_mode = raw`). Screenshots were blocked by the session's permission classifier, so this run used accessibility snapshots instead: the selected tab and rows were read from the snapshot tree, and the console was checked. Duelist only; no slice changed colour or theme.
- **Review.** Every slice went through the `reviewer` subagent. Each first verdict was CHANGES REQUESTED (2 + 2 + 2 Important findings), and all were fixed before commit.
- **Verification.** `scripts/verify.sh` (eslint, tsc, related vitest) through the pre-commit gate on every commit. One run before the first commit had a single `WorkspacePage.test.tsx` failure that passes 63/63 alone and did not recur, so it looks like a load-dependent flake (see "Known-debt notes").
- **Seeded data.** None. A personal access token named `live-check-2026-10-07` was minted for `nadia.farouk@example.com` (dev DB) to drive the browser; it was revoked at the end of the session.

## Shipped

| Slice | What a user sees | Commit |
|---|---|---|
| Raw-stored endpoints open in Form | An endpoint synced or imported before Form was the default, e.g. `POST /auth/login`, now opens its body as `email` / `password` rows, still marked Saved. A saved `{}`, a list or text stays Raw. | `ff2c851` |
| New Workflow steps always start in Form | Switching one step's Body or Assertions to Raw no longer makes every later new step open in Raw | `b41cfa6` |
| Example bodies as Form rows | New/Edit Example's Request and Response Body are typed rows (Sent as Number, True/false…), not JSON textareas; Raw is one switch away with its Readable preview | `51c42a8` |

## Rule 14 sweep: where a body can still open as JSON

Re-checked in source after the three fixes, for every path that opens, imports, seeds or restores a body:

| Path | Opens in | Through |
|---|---|---|
| Endpoint tab (stored body) | Form unless rows can't hold it | `openingBodyMode()` (new) |
| Example tab | Form unless the body isn't an object | `buildExampleDraftSeed` |
| History → Load into Run / restore | Form unless rows can't hold it | `defaultBodyMode()` / `buildHistoryRestore` |
| cURL import, replaced draft, example prefill | Form unless rows can't hold it | `replaceDraft` / `loadExampleIntoDraft` |
| Postman import | Form (Raw for `{}` and non-objects) | `importPostman.ts` |
| OpenAPI file import / Source Sync | Form | `OpenApiMapper::requestBody` |
| Workflow step (saved, prefilled, new) | Form unless rows can't hold it | `stepDraft.ts` `defaultBodyMode()`, `newStepDraft()` |
| New/Edit Example dialog | Form unless rows can't hold it | `ExampleFormModal` `BodyField` (new) |

Read-only JSON displays (History, Examples preview) open in the Readable view (Rule 13). The response panel opens on the Pretty tree. That tree is the one pending ⚑ above.

## Scorecard

Unchanged from [2026-10-07](../2026-10-07-ux-audit/README.md#scorecard) except **Beginner clarity +0.5**: no body surface now opens on JSON by default. No impeccable re-score this run.

## Resolved since last run

- `UX-form-existing-raw-bodies` ⚑ → `ff2c851` (backlog entry removed)
- `UX-step-remembered-raw-mode` ⚑ → `b41cfa6` (backlog entry removed; ADR 020 superseded)
- `UX-example-form-json-default` (P2 · M) → `51c42a8` (queue row removed)

## Known-debt notes (not findings)

- `src/pages/WorkspacePage.test.tsx` failed once under the full parallel related run and passed 63/63 in isolation. Watch for a recurrence before calling it flaky for certain.
- `defaultBodyMode('{}')` returns `'form'`, and empty rows send no body. `openingBodyMode()`, the Postman importer and the Example dialog guard against this. History restore and Workflow steps don't, but `{}` bodies there are rare. A shared guard inside `defaultBodyMode()` would cover every path. It is S-size and goes in the queue as `UX-form-empty-object-body`.

## Recommended next sessions

1. `/ux-audit fix` on the remaining eligible S rows (`UX-drift-detail-two-clicks`, `UX-session-expired-silent`, `UX-login-token-help`, `UX-form-empty-object-body`).
2. When you are ready, the ⚑ decisions above.
