# UX Audit — 2026-10-22 (tasks, scope `core`): the first cold task test

**Mode:** `tasks` (read-only; no product code changed), the mode built in this session for ⚑ UX-AUDIT-TASKS.
**Scope:** `core`: the 25 Core jobs of the [task bank](../../../.claude/skills/ux-audit/tasks/task-bank.md) (requests,
contracts, variables and environments, project auth and settings, organizing, history, workflows), which the owner
approved before the run. **Baseline:** none; this is the first tasks run. The screen-by-screen audits since August
are the context ([2026-10-17 workflows](../2026-10-17-ux-audit-workflows/README.md) and siblings).
**Files:** [`tasks.md`](tasks.md) (every job × tester) · [`findings.md`](findings.md) · [`inventory.md`](inventory.md)
(hidden-only entry points) · `screenshots/` (12 images; `*.png` is gitignored, so they live in the working copy only).

## ⚑ Needs your decision

| ID | Sev · Size | What | Decision needed (recommendation) |
|---|---|---|---|
| [UX-endpoint-move-no-visible](findings.md#ux-endpoint-move-no-visible--a-request-cant-be-moved-into-a-group-without-dragging-) | P1 · S | The only job **every** tester failed: no way to move a request into a folder except drag or a 5-step Edit dialog. | Promote: **Move to…** on the endpoint menu now; multi-select later. **Shipped ba8f98a** ([fix run](../2026-10-22-ux-audit-fix/README.md)). |
| [UX-settings-entry-hidden](findings.md#ux-settings-entry-hidden--project-settings-has-no-visible-way-in-) | P1 · S | Project Settings (auth, headers, members, Contract Health) opens only from a hover gear. | Promote: gear always visible on the selected project; link "inherited from the project" to it. |
| [UX-scratchpad-save-flow](findings.md#ux-scratchpad-save-flow--saving-a-quick-request-goes-through-import-from-curl-and-breaks-it-) | P1 · M | Saving a quick request opens "Import from cURL", names it "books", opts it out of project auth, and leaves it unsendable. | Promote the M: a real save dialog. |
| [UX-variable-chip-secret-shown](findings.md#ux-variable-chip-secret-shown--hovering-password-shows-the-teams-password-) | P1 · S | Hovering `{{password}}` shows the shared password in clear. | Promote (owner preference 10). **Shipped 61fe817** ([fix run](../2026-10-22-ux-audit-fix/README.md)). |
| [UX-token-automation-silent](findings.md#ux-token-automation-silent--login-token-automation-never-says-what-it-does-or-that-it-worked-) | P1 · S | Login Token Automation never says it runs on its own or that a refresh worked. | Promote (copy + toast). **Shipped e03cf2c** ([fix run](../2026-10-22-ux-audit-fix/README.md)). |
| [UX-history-no-sender](findings.md#ux-history-no-sender--history-doesnt-say-who-sent-each-request-) | P2 · L | Shared History doesn't say who sent what. | **A** sender column + name (additive) or **B** local "mine" marker. Recommend A. |
| [UX-row-actions-hover-only](findings.md#ux-row-actions-hover-only--rename-favorite-duplicate-and-delete-appear-only-on-hover-) | P2 · S | Rename, favorite, duplicate, delete only on hover; no endpoint Rename item. Preference 17 vs preference 5. | **A** "…" visible on the active row and on focus + Rename (recommended) or **B** faint "…" on every row. |
| [UX-project-variable-copies](findings.md#ux-project-variable-copies--project-variables-are-copies-in-each-environment-then-vanish-from-view) | P2 · M | "Project" variables are copied into each environment and then can't be seen as project values. | **A** real project-scope variables (recommended) or **B** keep copies, show them as one row. |

## Executive summary

Fresh testers who had never seen Postboy did **23 of 47** job runs (49%) cleanly. They needed a detour for **20**
(43%, four of them only because the path ran through a hover-only control) and failed **4** (9%). None believed they had done something the app hadn't done (no false done). The
contract core is the strongest part: drift on Get book was found and explained in 3–5 actions by a first-time
developer and by QA ("Very clear"), and Save as Example, switching environment, members and default headers all
went cleanly for everyone.

What the screen audits couldn't see shows up in jobs:

- **Organizing is slow without a mouse drag.** Every tester failed T-FLD-01 (put the book requests in a folder): with
  no *Move to…* for requests, S and N moved the four seeded requests one by one through the Edit dialog (~5 actions
  each) and ran out of budget before the fifth; K moved one (~16 keys).
- **The first loop has three traps.** Send in the Scratchpad works; *Save as Endpoint…* then opens "Import from cURL",
  names the request "books", opts it out of project auth, and swaps the host for `{{apiHost}}`, so it fails at the
  next Send (S and N).
- **Automation works but never says so.** Extraction templates match nothing silently; Login Token Automation and
  Refresh Token give no success signal; 4 of 20 detours were jobs that worked but the tester couldn't confirm it.
- **Project configuration hides behind a hover.** Testers who hovered found Settings; a strict
  [inventory](inventory.md) shows 11 capabilities with no visible entry point at all (owner preference 17), the
  hidden-only override path among them (VAR-OVERRIDE-ADD).
- **One secret leak:** the `{{variable}}` popover shows secret-like values unmasked.

25 open findings: 0 P0 · 5 P1 · 13 P2 · 7 P3; 8 are ⚑; 21 are S. Three existing IDs get new evidence.

## Score (first run, so no delta)

| Measure | Result |
|---|---|
| Job runs done unaided | **23 / 47 (49%)** |
| Done with a detour (4 unconfirmed, 4 hover-only path) | 20 / 47 (43%) |
| False done | 0 |
| Failed | 4 / 47 (9%): T-FLD-01 ×3, T-REQ-05 (K) |
| Postman switcher (S) | 10 unaided · 8 detour · 1 failed (19) |
| First-time developer (N) | 7 · 7 · 1 (15) |
| QA without edit rights (Q) | 4 · 4 · 0 (8) |
| Keyboard only (K) | 2 · 1 · 2 (5) |
| Capabilities with no visible entry point | 11 ([inventory](inventory.md)) |

The next `/ux-audit tasks core` compares against this row (the bank's **Run results**).

## By tester

**Postman switcher (S).** Fast wherever Postman's places map: environments, Save as Example, cURL preview, the race
template. Looked in Postman's spots first and found ours second: the environment quick-look for personal values,
collection Authorization for project auth. Lost time on the Scratchpad save, the extraction template's path and the
silent token automation; failed only the folder move.

**First-time developer (N).** Read everything and was rewarded by the good copy: the drift report, the
unresolved-variable error ("Select an environment that defines it…"), the overrides empty state, the Global tab's
"Teammates never see these". Tripped where words promised more than the UI did: *inherited from the project* with no
link, "0 fields" with a disabled Create, a placeholder carrying the only explanation, workflows that read as
race-only.

**QA without edit rights (Q).** No role walls hit: QA saved examples, set personal overrides, ran and created
workflows (WF-ANY-01 holds). Wanted evidence and got most of it from History and run chips; missing were a
pass/fail verdict on a run without assertions, who sent a History entry, and a warning when a race step has no
login. Saw the team password in a hover popover.

**Keyboard only (K).** The palette (Ctrl+Shift+K, from the `?` shortcut list) and environment cycling are excellent.
Failed copy-as-cURL (not wired in the Scratchpad) and the folder move (16 keys each, focus thrown out of the tree);
the palette doesn't preselect its result or return focus to what it opened.

## How the run went

- **Built and run in one session.** The `tasks` mode, the bank, the tester brief, fixtures (`seed-fixtures.php`,
  `bookshop-mock.mjs`), the success-check script and the `blind-tester` subagent were written first; the owner
  approved the bank; the `reviewer` checked the workflow change (CHANGES REQUESTED, 7 Important and 6 Suggestions,
  all applied: a mock reset route and stateless tokens, clearing the browser profile's storage between testers,
  a standalone T-HIS-02, the not-ready non-core jobs marked, reset of testers' other projects, clean-up before the
  commit, run-results columns with false done).
- **Blindness.** Session S1 ran on the `general-purpose` fallback (the new agent type loaded a few minutes later), told
  to use browser tools only: degraded blindness for 8 of 47 runs. S2 onward ran on `blind-tester` with browser
  tools only. Testers marked controls found only in the page structure; there was one (a placeholder's full text,
  read as an explanation).
- **Interruption.** The machine rebooted during S2 (~12:19 local). Its three finished jobs were recovered from the
  saved agent by message and checked in the DB; the rest re-ran as S2b. `/tmp` was wiped (the first mock log and
  scratchpad notes), so S1's mock-log lines were reconstructed from the coordinator's earlier read. The run ledger
  then moved into the repo's gitignored `.playwright-mcp/ux-tasks/`.
- **Checks.** Every result was verified by `check-results.php` and the mock's request log, not taken from the
  tester. Causes were confirmed in source; the false "Unsaved" was diagnosed live and turned out mostly to be a
  fixture artifact (finding downgraded to P2, seed fixed).
- **Environment.** Docker was down at the start and was started; Vite ran on **5175** (5174 belongs to another local
  project's container); the mock ran on 5199. The mock, Vite and the browser were stopped before the commit and the
  containers after it.

### Seeded data (left in the dev DB; the next run's seed resets it)

Accounts `tb.owner`, `tb.switcher`, `tb.newdev`, `tb.qa`, `tb.keys`, `tb.bob` (@example.com); one **Bookshop** project
per tester (environments Local and Staging, folder Misc, five endpoints, Resource Book, one failed history entry, the
Smoke test workflow) plus what the testers made (List books, Books folders, overrides, workflows, the Payments
project). Testers' `agent-live-check` and sign-in tokens were revoked.

## What's working

**Beginner**
- The drift report: "Drift detected: 1 field" → "Type Mismatch data.published_year expected integer · got string".
- The unresolved-variable error says exactly what to do.
- The overrides empty state led two testers to the hover path the owner couldn't find.
- Member roles are explained in the picker ("Frontend views everything, sends requests and runs workflows; read-only by default").

**Power**
- Search everywhere (Ctrl+Shift+K) and the `?` shortcut list: K found both without help.
- Ctrl+Shift+E environment cycling and Ctrl+Enter send.
- URL ⇄ Params sync and the JSON-path suggestions ("FROM LAST RESPONSE: data.token").
- The race template and run chips ("5 × this response (threads 1–5)") answered the concurrency job in 8 actions.

## Resolved since last run

First tasks run; nothing to compare.

## Recommended next sessions

1. `/ux-audit fix` on the S rows this run added (Move to…, Settings gear, the secret popover, token automation copy,
   extraction feedback, Scratchpad cURL, palette focus); several are one-component changes.
2. A design pass on UX-scratchpad-save-flow (M) with VAR-OVERRIDE-ADD, both first-hour jobs.
3. The owner's decisions on the three ⚑ options (History sender, row actions, project variables).
4. Then re-run `/ux-audit tasks core` and compare against 23/47.
