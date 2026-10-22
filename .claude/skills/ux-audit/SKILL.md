---
name: ux-audit
description: Repeatable project-level UI/UX audit of Postboy through two lenses — a first-time beginner and a Postman power user — plus look-and-feel (Wanderer/Duelist themes, contrast, density, states), driven by the impeccable skill and a live Playwright walk. Two modes — `deep` (read-only, populates docs/backlog.md with sized findings) and `fix` (finds the findings, ships a few easy wins this session, backlogs the rest and flags big refactors for the user). Invoke with /ux-audit [deep|fix] [scope], or when the user asks for a UX audit, UX pass, usability review or "find and fix UX pain points".
argument-hint: "[deep|fix] [scope: all | <module> | <flow>] [--fixes=N]"
---

# UX Audit — Beginner & Power-User Pass

A repeatable audit of the whole product (or one scope) as two people use it, plus how it looks and feels. It
produces sized, evidenced findings; nothing found is dropped. Small things become easy wins, and big
ones are flagged for the user to decide on.

| Mode | Changes code? | Output |
|---|---|---|
| `deep` (default) | No | Audit report + `docs/backlog.md` entries. One docs-only commit. |
| `fix` | Yes, up to `--fixes=N` easy wins (default 3) | Audit report + the fixes (one commit each, via `feature-development`) + backlog entries for everything else. |
| `tasks` | No | Cold task test: blind testers try the jobs in `tasks/task-bank.md`; report of tasks done unaided vs the last run, a hidden-only inventory, diagnosed findings and backlog entries. One docs-only commit. See §9. |

The user owns UX direction (CLAUDE.md §1a). This skill **finds and sizes** issues. It only **implements**
fixes small enough that the direction is obvious from `DESIGN.md`, `docs/rules/` and existing patterns.

## 0. Parse the invocation

- Mode: first argument `deep`, `fix` or `tasks`. No mode means `deep`. Never infer `fix` from vague wording.
- In `tasks` mode the scope is `core` (the bank's Core tasks), `all`, or one of the bank's sections by its heading
  (Requests, Contracts, Variables and environments, Project auth and settings, Organizing, History, Workflows,
  Accounts…). "core modules" means `core`. Then go to §9; §1–§4 apply
  only where §9 says so.
- Scope: `all` (default), a module from `docs/handbook/README.md`'s module table (auth, projects, variables,
  folders, endpoints, history, workflows, admin…), or a named flow ("first request", "contract drift", "import").
- `--fixes=N` (fix mode): the cap on shipped slices. Default 3, to keep the session short (CLAUDE.md §1a).

## 1. Baseline. Don't re-audit cold.

1. **Previous runs.** `ls -d docs/audits/*ux*/ docs/audits/*product*/ docs/audits/*refinement*/` and read the
   README/summary of the most recent two, plus the `## UX Audit Queue` section of `docs/backlog.md`.
2. **What changed since.** `git log --oneline --since=<last audit date> -- frontend/` tells you which surfaces
   are new or reworked. Weight them up, because they're the least audited.
3. **Re-verify carried items in code and live**, never from the doc alone (unticked boxes go stale). Each
   open queue row ends up **still open** (keep it, refresh the evidence), **resolved** (remove the row and list
   it under "Resolved since last run" with the commit that fixed it), or **changed** (rewrite it).
4. Read `.impeccable/critique/ignore.md` if it exists. Matching findings are dropped silently.
5. Load the context: `PRODUCT.md`, `DESIGN.md`, `docs/rules/postman-ui.md`, `docs/rules/frontend.md` (JSON-is-never-
   the-only-view, state tiers), `docs/rules/review-checklist.md` (UI-/A11Y- IDs to cite), `frontend/CLAUDE.md`
   (a11y and Playwright gotchas), and `docs/handbook/user-guide/` for the scope (what users are told).

## 2. The two lenses (apply both to every surface)

**Beginner (Persona A).** A developer who knows HTTP but has never used Postboy or Postman. They don't know
the words Contract, DTO, Resource, Drift, Scenario Suite, Extraction or Environment yet.
- Can they reach a first successful request, and then a first contract, without the docs?
- Is every non-obvious term explained where it appears (help text, tooltip, empty-state copy)?
- Does every empty state say what this is, why you'd want it, and offer one obvious next action?
- After each action, is it clear what happened (success, failure, saved or unsaved)? Do errors say what to do next?
- Are destructive and irreversible actions confirmed, with the blast radius stated?
- Is the primary action on each screen visually primary, with no more than ~4 competing options at a decision point?
- Can they read every response, body and config without parsing JSON (Rule 13)?

**Power user (Persona B).** Lives in Postman/Insomnia all day, keyboard first, works with dozens of endpoints
and several environments.
- Can the core loops (switch endpoint → edit → send → compare; env switch; run a suite) be done without the mouse?
- Do shortcuts exist where they should, match `ShortcutsDialog`, and match Postman's muscle memory where sensible?
- Do the Command Palette, sidebar search and filters scale to 200+ endpoints? Do bulk actions exist where they're expected?
- Is density right (`postman-ui.md` h-6…h-9), or is space wasted? Does it avoid extra clicks, modals or
  confirmations on safe, frequent actions?
- Is state preserved: tabs, scroll, last environment, panel sizes, drafts across navigation?
- Are pro features (chaining, extractions, auth inheritance, import/export, source sync) findable, not buried?
- Does it stay fast with large responses, long histories and many tabs?

Also probe both personas through the **four roles** in PRODUCT.md (backend, frontend, mobile, QA) wherever
a surface is role-gated (read-only vs can-edit member). A role that hits a hard wall is a finding.

**Look and feel (both themes, Wanderer light and Duelist dark).**
- **Contrast, measured.** Run `contrast-scan.js` (this folder) through Playwright `browser_evaluate`: Read the
  file and pass its whole function as `function`. Run it on every audited screen in **both** themes. It returns
  WCAG failures with exact hex pairs. A disabled control or a gradient background needs an eyeball check. Also
  check non-text contrast (3:1) for focus rings, input borders and icon-only buttons in screenshots.
- **Theme coherence** against `DESIGN.md`: one world under two lights, no off-palette hard-coded colors, method
  colors per `postman-ui.md`, no dark-only or light-only breakage, and status colors still distinguishable.
- **States:** hover, focus-visible, active, disabled, loading (skeleton vs spinner), empty, error and overflow
  (long names, long URLs, 50-key bodies), at 1280×900 and ≈1100px wide.
- **Feel:** hierarchy, rhythm and alignment, typography scale, motion (purposeful, honours reduced-motion),
  and whether the screen feels like the same instrument as its neighbours.

## 3. Coverage

`all` scope walks these journeys, as both personas, and records which ones it actually covered:

1. Login → empty workspace → first project → first request sent (and the Scratchpad path).
2. Endpoint builder: params, headers, body modes, auth (incl. inheritance, OAuth2), send, response viewer.
3. Contract: define Request DTO / Response Resource → drift report → Contract Health → examples.
4. Variables & environments: create, switch, resolve/unresolved inline state, extractions/chaining.
5. Folders & sidebar: nesting, DnD, search, bulk/large trees, Command Palette.
6. Scenario Suites: build steps, threads/delay, assertions, run view, timeline, history.
7. History, import/export (Postman, cURL, OpenAPI), Source Sync / Integrations.
8. Project settings & members (role-gated paths), Profile, Admin (users, projects).
9. Global: shortcuts dialog, theme toggle, error boundary, 404, session expiry, unsaved-changes guard.

A narrower scope walks only the matching journeys, deeper. In `all` scope with limited budget, prioritize:
surfaces changed since the last audit → journeys 1–3 → surfaces whose last audit is oldest. Say in the
report which journeys you skipped. Don't silently imply full coverage.

## 4. Run the audit

1. **App up.** Follow `visual-guide` §2: check `docker compose ps` and `curl` `:8010/api/health` and `:5174`. If
   Vite isn't on 5174, start it there in the background (port 5173 may be taken by another local service, so
   don't trust a 404 on it). Stop only servers you started. Seed realistic data via tinker per `visual-guide`
   §2, enough to test scale (≈3 projects, nested folders, 50+ endpoints, 2 environments, a suite with history)
   plus a read-only member (roles are owner/backend/frontend/qa, and edit rights are the role default unless
   `edit_override` is set, per ADR 025, so use `qa` or `edit_override=false`). Use `firstOrCreate` with stable names
   so repeat runs reuse the same fixtures instead of piling up cruft. Note anything you seeded in the report.
2. **Impeccable engine.** Invoke the `impeccable` skill and run its `node ~/.claude/skills/impeccable/scripts/context.mjs`
   once (that's the skill's own `scripts/`, not the repo's). Then:
   - `critique` on each in-scope **primary surface** (WorkspacePage/endpoint builder, ContractView, ScenarioRunView,
     sidebar, project settings). Follow its protocol (Assessment A and B as isolated sub-agents). Pass the
     persona lens and journey list above to Assessment A as additions to its brief. Run it **only through Synthesis
     and Persist the Snapshot**. Skip its *Ask the User* and *Recommended Actions* steps, because this skill's §5–§7
     replace them. Don't stop for questions between surfaces.
   - `audit` once over `frontend/src` for the technical dimensions (a11y, perf, theming, responsive, integrity).
     Ignore its closing hand-back to the user too.
   - Never let impeccable edit tracked files (its gitignored `.impeccable/` snapshots are fine). Its refine commands
     are only used in §6, as slices.
3. **Live walk.** Playwright MCP, viewport 1280×900, journeys from §3. For each: as Persona A, act on what the
   screen tells you only. As Persona B, try the keyboard path first (`frontend/CLAUDE.md` / CLAUDE.md §9: wait
   ~150ms between Tab presses, upper-case letters in Ctrl+Shift chords, Base UI `Select` clicks are flaky,
   so set its state via tinker after 2–3 tries). On every screen: screenshot (scratchpad), `contrast-scan.js`,
   `browser_console_messages`. Toggle to the other theme and repeat the screenshot and scan for primary surfaces.
4. **Confirm in source** before recording anything: file:line of the cause, and whether it's a one-off or a
   pattern (grep for siblings). A pattern across several components is one finding, sized accordingly.

## 5. Record findings

One finding per root cause. Every finding has:

| Field | Content |
|---|---|
| **ID** | `UX-<area>-<slug>` (e.g. `UX-contract-dto-jargon`). Stable across runs, so reuse an existing ID when re-verifying. |
| **Severity** | **P0** blocks a persona from a core journey or fails WCAG A, or data-loss risk without warning · **P1** major friction, misleading state, AA contrast failure on primary text, keyboard dead end · **P2** noticeable friction or inconsistency with a workaround · **P3** polish. |
| **Persona** | Beginner · Power · Both (+ role if role-specific) |
| **Lens** | Clarity · Discoverability · Feedback/state · Efficiency · Accessibility · Look & feel · Consistency · Performance |
| **Evidence** | Screenshot name, file:line, contrast numbers, exact copy. Rule IDs from `review-checklist.md` if one applies. |
| **Repro** | Numbered steps from login. |
| **Why it matters** | One or two sentences in user terms. |
| **Direction** | The proposed fix. When it's a UX direction call, give 2 options and a recommendation. |
| **Size** | **S**: frontend-only, ≤ ~3 files, no new state model or API, existing pattern to copy. **M**: frontend-only but several components, new UI state, or a new reusable pattern. **L**: backend/API/schema change, cross-cutting refactor, IA/navigation restructure, design-token or palette change. **XL**: new entity or flow, or permission-model change. |
| **Fix-now?** | Yes only if all of §6's eligibility rules pass. Otherwise state which rule fails. |

**⚑ BIG flag (mandatory, never skipped):** every **L/XL** finding, every finding that needs a §1a escalation
(out of phase, contract break, auth semantics, destructive migration) and every **P0/P1** that isn't fixed this
session gets `⚑ Needs your decision`. Each one goes at the top of the final reply, gets its own entry in
`docs/backlog.md` (§7), and states what decision you need (scope, option A/B, phase placement). A big real
issue is reported even when it's out of scope, inconvenient or outside the requested area. Finding it is the
point of the audit.

Also record **What's working** (2–5 items per persona). It stops later runs from "fixing" good decisions.

## 6. Fix mode only: ship the easy wins

**Candidates:** findings new this session, plus re-verified **S** rows from the `UX Audit Queue`. The user invoking
`/ux-audit fix` is what promotes those rows, as recorded in `docs/backlog.md`'s header. That exception covers only
S-size queue rows. Every other backlog entry still needs explicit promotion.

**Eligibility (all must hold):** size **S**; inside CLAUDE.md §1's scope boundary (the queue exception above aside);
frontend-only, or copy/docs; no public API
or DTO/Resource change; no auth or permission semantics change; no `DESIGN.md` token or palette change (contrast
fixes use an *existing* token or a darker existing step, e.g. `-700` instead of `-600`); no new dependency; testable
under `docs/rules/testing.md`; the direction is unambiguous from existing patterns. If you'd need to pick between
two plausible UX directions, it's not eligible. Backlog it with the options.

**Selection:** rank the eligible findings by severity, then persona reach (Both > one), then lowest effort. Take the top
`N`, and prefer at least one beginner-clarity fix and one power-user efficiency or a11y fix when available. Related
findings in the same component can share one slice.

**Each slice** goes through the `feature-development` skill end to end: plan, implement, `scripts/verify.sh`,
a live re-check of the exact repro in both themes when the slice touched color/contrast, the `reviewer` subagent
under its §6 rules (contrast, focus, aria and icon-only changes are never review-exempt), docs-sync, and one
commit with the §4a.10 report. Add `Audit: <ID>` to the commit body. If a slice turns out bigger than S partway
through, stop it: revert *only your own* changes (`git restore <files>` only for files that were clean before
the slice started; otherwise undo your hunks by hand and never touch the user's in-progress edits), resize the
finding, backlog it, and move to the next candidate. Don't let one fix eat the session.

A finding fixed this session is still recorded in the report (under Fixed, with the commit hash). It doesn't get a backlog row.

## 7. Write the outputs

**Report:** `docs/audits/<YYYY-MM-DD>-ux-audit[-<scope>]/`, matching the 2026-09-16 precedent:
- `README.md`: mode, scope, journeys covered or skipped, seeded data, how the run went (sub-agents or a degraded
  banner from impeccable). Then: ⚑ decisions needed (top), executive summary, scorecard, Beginner experience,
  Power-user experience, Look & feel (Wanderer vs Duelist, with the contrast scan summary per theme), What's
  working, Resolved since last run, Recommended next sessions.
- `findings.md`: every open finding in §5 format, P0→P3.
- `fixed.md` (fix mode): per fixed finding, the root cause, the change and the commit hash.
- `screenshots/`: only images a finding or fix cites (≤ ~12, PNG at 1280 wide). The rest stay in the scratchpad.

**Scorecard** (0–4 each, with the delta vs the last run when one exists): Beginner clarity · Beginner
discoverability · Power-user efficiency · Keyboard & a11y · Feedback & states · Look & feel (Wanderer) ·
Look & feel (Duelist) · Consistency. Include impeccable's audit total and critique heuristic scores as reported.

**Backlog:** `docs/backlog.md`
- Every open **S/M** finding is one row in the `## UX Audit Queue` table, sorted by severity:
  `| ID | Sev | Size | Persona | Summary | Report |`. The report link points at the finding in `findings.md`.
  Update existing rows by ID. Never duplicate them.
- Every **⚑ BIG** finding gets its own `##` entry above the queue, titled `⚑ <title> (UX-…)`, with **Found:**
  `<YYYY-MM-DD>` by `/ux-audit` (link to the report), **Problem**, **Options** (A/B + recommendation), **Size**,
  **Decision needed**, so it can be promoted without re-auditing.
- If the `## UX Audit Queue` section doesn't exist yet, create it at the end with this intro line: *"Open UX
  findings from `/ux-audit` runs. S-size rows count as promoted when the user runs `/ux-audit fix`. Everything else
  waits for explicit promotion like any backlog item."*

**Commit** the report and backlog together as one docs-only commit (`review: n/a — audit report and backlog, no
behavioral change`; `Docs: docs/audits/…, docs/backlog.md`). In fix mode it's the last commit, so it can cite the fix
hashes. If the user asks for a shareable page, publish it as an Artifact and cross-link it per CLAUDE.md §10. Otherwise
offer the page in one line.

## 8. Final reply

Per CLAUDE.md §4a.10, in this order:
1. **⚑ Needs your decision.** Each BIG finding in one line: what, size, the decision, the recommended option.
2. **Shipped** (fix mode): per slice, the user-visible change, finding ID, commit hash, verification and review outcome.
3. **Scorecard** with deltas, and the top 3 open pain points per persona.
4. **Backlog:** N rows added, M updated, K resolved since last run. The audit-report commit hash.
5. Decisions made without asking, journeys skipped, seeded data left in the dev DB, servers you stopped.
6. Suggest `/clear` and either `/ux-audit fix` (if eligible S items remain) or a dedicated session for a ⚑ item.

## 9. Tasks mode: the cold task test

Audits that judge screens miss what an auditor who has read the handbook and the source can't un-know: a
capability reachable only by hovering or typing syntax looks fine to them. This mode tests **jobs** with testers
who know nothing, then diagnoses each failure with the lenses above. Files: `tasks/task-bank.md` (jobs, success
checks, run results), `tasks/tester-brief.md` (protocol and personas), `tasks/seed-fixtures.php`,
`tasks/check-results.php` (the DB facts each success check reads),
`tasks/bookshop-mock.mjs`, and the `blind-tester` subagent (browser tools only).

1. **Bank review.** If `task-bank.md` changed since the last run row (or has none), show the owner the in-scope
   jobs and success checks and wait for their OK or edits before any tester runs. This is the owner's call
   (UX-AUDIT-TASKS, 2026-10-22). An unchanged bank needs no review.
2. **Baseline.** Read the bank's last run row and that run's `tasks.md`. Note commits since then
   (`git log --oneline --since=<date> -- frontend/`) so a changed result can be tied to a change.
3. **App and fixtures.** App up as in §4.1 (stop only what you started). Start the mock in the background:
   `node .claude/skills/ux-audit/tasks/bookshop-mock.mjs 5199 <scratchpad>/bookshop-mock.log`. Seed with the
   command in `seed-fixtures.php`'s header, which resets every tester's project. Mint each tester's sign-in with
   `scripts/dev-login.sh <email>`.
4. **Plan sessions.** Give each persona its in-scope jobs in bank order, at most ~8 jobs per tester session; split a
   longer list into sessions run back to back by fresh testers (the second starts where the first left the state).
   The keyboard pass (K) is its own session.
5. **Run testers, one at a time** (one Playwright browser is shared, so never in parallel). Each is a fresh
   `blind-tester` subagent whose prompt is assembled from `tester-brief.md` only. If that agent type isn't available
   (a just-added or just-changed definition can take a while to load), use `general-purpose`
   with the brief plus *"Use only these browser tools (load them with ToolSearch first): <the `tools:` list of
   `.claude/agents/blind-tester.md`>. Don't read files, search, run commands or open any URL outside the app."*,
   and record the degraded blindness in the report. **Before each session**, reset what the last one left: call
   the mock's `POST /__reset` (books and reservations), and on the app's origin clear `localStorage` and
   `sessionStorage` (`browser_evaluate`) so the tester starts signed out with no open tabs or dismissed hints,
   since the Playwright profile persists across `browser_close`; check that the sign-in screen shows, then close the
   browser. Screenshots go to the gitignored `.playwright-mcp/ux-tasks/` (the Playwright MCP writes only inside
   the repo).
6. **Check success yourself** for every job: `check-results.php` (same tinker command as the seed), the mock log
   and known answers, as the bank states. Note the time each session starts, to tell its requests apart in the log.
   The result is **unaided** (checked done, no detour), **detour** (checked done after a dead end or a hidden-only
   control), **false done** (the tester said DONE but the check fails; the worst outcome, since the app made them
   believe it worked) or **failed** (gave up, or unsure and the check fails).
7. **Hidden-only inventory.** For each capability in `docs/product/features.md` within scope, list its entry points
   from source and mark each as visible (a labelled control on the screen where the job starts), hover-only,
   typed syntax, double-click, right-click, shortcut-only or palette-only. A capability with no visible entry point
   is a finding (owner preference 17), whether or not a tester needed it.
8. **Diagnose.** For each failed, false-done or detour job, find the cause in source (file:line) and record a §5
   finding, reusing existing IDs where a queue row or earlier finding already covers it (then cite this run as new
   evidence). Group jobs that fail for one root cause. Taste calls go to the owner as options with a recommendation;
   a genuinely subjective one gets a demo offer (owner preference 15).
9. **Outputs** (instead of §7's report layout): `docs/audits/<date>-ux-audit-tasks[-<scope>]/` with `README.md`
   (⚑ decisions, the score as jobs done unaided out of jobs run with the delta vs the last run, per-persona summary,
   how the run went, degraded blindness if any), `tasks.md` (one row per job × persona: result, actions, looked
   first, stuck point, finding ID), `inventory.md` (step 7), `findings.md` (§5 format), and only the screenshots a
   finding cites. Append a row to the bank's **Run results**. Backlog per §7.
10. **Clean up, then commit.** Before the commit (CLAUDE.md §1a): clear the app's storage, close the browser, stop
   the mock and any dev server you started, revoke the testers' `agent-live-check` tokens. Then one docs-only
   commit. `docker compose stop` comes last, and only if the containers were down when you began. The fixtures
   stay (the next run's seed resets them); say so in the report.

The final reply follows §8, with the jobs-done score in place of the scorecard.
