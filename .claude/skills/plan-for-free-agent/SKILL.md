---
name: plan-for-free-agent
description: Turns the next backlog items (in docs/product/priorities.md order) into implementation plans in docs/plans/ that a free, weaker OpenCode model can carry out alone. One fresh planner agent per item, Opus by default. Invoke with /plan-for-free-agent <how many items | item ids>, or when the user wants work prepared for the free agent. The plans are run later by the free-agent-run skill.
argument-hint: "<N items | backlog ids> [--model=sonnet]"
---

# Skill: plan-for-free-agent

You are the **coordinator**. You decide which items to plan, start one planner per item, and check the plan files mechanically. You write no plan and read no full plan yourself, so your context stays small. The planners are the paid, stronger models; the plans are what let a free model succeed without judgment calls.

A plan is worth what it saves the free agent from guessing. It states decisions, names real files, and says when to stop. It does not spell out every line: line-level instructions go stale after the first commit and cost as much as doing the work.

## 0. Choose the items

1. Read `docs/product/priorities.md` and take rows top to bottom. Take only rows whose status is `promoted` (CLAUDE.md §1: a backlog item stays out until promoted, and ranking alone never promotes one). Skip every other status: SHIPPED in any casing, *proposed*, or blank. A row that bundles several backlog IDs is split into one plan per independently shippable slice.
2. **Keep these with the paid models** (don't plan them for the free agent; list each with its reason in `docs/plans/queue.md` as `keep`): anything touching auth or permissions, tenancy, the proxy or dispatch path, credentials or masking, a migration on shared data, a public Resource or DTO shape, the workflow itself (`.claude/`, `scripts/`, `.githooks/`, CI), or a constraint document. These are the slices CLAUDE.md already forces an independent review for, and a weak model's mistake there is the expensive kind. Also keep anything whose design the docs don't settle: plan it only after the owner has decided (`product-owner` skill, `grill` mode).
   **Also keep anything over the free-agent size cap (hard, measured):** a plan goes to the free agent only if all of these hold, otherwise the item goes straight to a Sonnet worker with no free attempt:
   - at most **8 code files** in `Touches:` (files under `frontend/`, `backend/`, `e2e/`; docs don't count);
   - at most **12 tasks** under `## Steps`;
   - about **400 added code lines** or fewer, tests included;
   - **no more than a ~10-line edit to any code file over 800 lines** (today e.g. `pages/WorkspacePage.tsx` and its page test, `lib/store.ts`, `workspace/TabBar.tsx`, `request/components/RequestPanel.tsx`; list them with `git ls-files frontend/src backend/app | xargs wc -l | awk '$1>800'`). A page-level test in such a file counts.

   Why (run of 2026-11-09/10): the two items the free agent finished alone touched 8 and 6 code files and added 100 and 310 code lines, all in files under 500 lines (or a 1-line class change in one over 800). The two it could not finish touched 12 and 14 code files, added about 900–1000 code lines and needed real edits in 2 and 5 files over 800 lines; one timed out at 14 of 18 boxes, the other stopped at 11 of 18. The planner checks the cap first (§1) and reports `FIT: sonnet` instead of writing a full plan.
3. If the user named a count (`10`), plan the first 10 items that survive steps 1–2, not the first 10 rows.
4. Order matters: an item that builds on another is planned after it and records `Depends on:`.

## 1. Plan each item

Start one fresh agent per item: `general-purpose`, `model: "opus"` (or `"sonnet"` for an item that is size S, UI-only and has an obvious existing feature to copy, or when the user passed `--model=sonnet`). Run planners one at a time. They share the working tree and read the same files, and one at a time keeps each plan consistent with the one before it. Tell each planner:

```text
You are writing an implementation plan for a weaker model in /home/mustafa/Projects/api-workspace.
Item: <id> — <statement in the user's words, plus its backlog entry location>.
Read first: CLAUDE.md, docs/plans/README.md, and the plan template section below. Then do the
feature-development skill's §0–§2 (scope, understand, plan) for this item: graphify query, find the
closest existing analogue, read the files that will change and their consumers, load the rule files
for this task type from CLAUDE.md §3, and read docs/product/owner-preferences.md for anything the
owner decided. Earlier plans in docs/plans/ that this item depends on: <ids> — read their
"Produces" and "Touches" sections, and plan against what they will leave behind.

Size check first, before writing anything: list the code files the change needs (frontend/,
backend/, e2e/), `wc -l` each one you would edit, and estimate the added code lines and the
Steps tasks. The free-agent cap: at most 8 code files, at most 12 tasks, about 400 added code
lines, and no more than a ~10-line edit to any code file over 800 lines (a page-level test in
such a file counts). Over the cap: write NO plan file. Reply with `FIT: sonnet`, the numbers,
and a brief of at most 15 lines (files to change, the feature to copy, settled decisions, traps,
the tests that prove it) that a Sonnet worker gets verbatim. A natural split into slices that
each fit is better: say so with the slices, and the coordinator re-plans them one by one.

Within the cap, write docs/plans/<id>.md using the template. Rules:
- Every file path you name must exist now (check with ls/grep) or be marked "new". Every "copy this"
  pointer must be a real file. No line numbers.
- Settled decisions go in "Settled decisions" as facts. Anything the docs and the owner left open:
  decide it yourself from precedent and write it there too. The implementer cannot ask anyone.
- Copy the 5–10 rules that matter for this item verbatim into "Rules that matter here" with their
  source file. Do not just point at CLAUDE.md: the implementer's attention is short.
- Steps are **small tasks**, because the runner turns every numbered line under `## Steps` into a tick box the
  free agent ticks as it goes (and a stalled run is resumed at the first unticked box). One task = one
  change in one file (or one test), small enough to finish and check in a few minutes, bottom-up, each on a
  line starting `N. `. Say where it is done: `N. <file> — <change> (done when: <the check that proves it>)`.
  Aim for 6–12 tasks; more means the item should be split. Tasks name the file and the change, not the code.
  Tests are their own tasks, named, with what each asserts (values and persistence, not only status codes or
  "renders"), and their "done when" is the exact command, e.g. `docker compose run --rm --no-deps -T
  frontend-check npx vitest run src/lib/x.test.ts` passes (frontend tests fail on the host and in the
  dev-server `frontend` container; never write `npx vitest` alone or `docker compose exec frontend`).
- Every new test must fail on the code before the change: the overnight run checks this by running the new
  tests on the starting commit, and a new test that passes there is sent back as a finding. The one exception
  is a test that guards behaviour the item must keep (a regression guard next to the change, which passes
  before and after by design): mark its line in "Tests" with `[keeps-existing-behaviour]`, and use the marker
  for nothing else.
- Text budget (owner rule, owner-preferences 23): the change adds no new sentence on screen. Every
  new visible string goes under "On-screen text" verbatim: an icon, a coloured marker or a 1–3 word
  label, with any explanation as tooltip text. No banner or note unless it blocks the user.
- "Acceptance" is a walk a reviewer can do in the live app: which role, which clicks, what must be
  visible, including the empty, loading and error states.
- "Docs to update" lists the exact files feature-development §7 requires: Rule 11 docs, the phase's done-checklist boxes, `docs/product/features.md` and the `feedback.md` outcome, `docs/stale-screenshots.md`. Every file listed there goes into `Touches:` too, so the runner doesn't flag it as outside the plan.
- Add stop conditions for this item's real traps ("if X, stop and report BLOCKED").
- 2 pages at most. If the item needs more, say so at the top: the coordinator splits it.
- Do not edit any file except docs/plans/<id>.md. Do not run test suites.
Reply in at most 5 lines: `FIT: free`, the plan path, size (S/M/L), whether users see a change
(UI: yes/no), code files / tasks / estimated added lines / biggest edited file and its length,
and anything else that makes it a poor fit for a weak model.
```

### Plan template

```markdown
# <ID> — <title>
Planned against: <git rev-parse --short HEAD at planning time>
Touches: <comma-separated paths or directories the change will edit or create>
Depends on: <plan ids, or none>
Size: S | M | L    UI: yes | no
Fit: <n> code files, <n> tasks, ~<n> added code lines, biggest edited file <path> (<lines> lines, ~<n> changed)

## Goal
<The user's words, quoted, then one sentence on what changes for them.>

## Settled decisions (do not revisit)
- <decision> — <why, one clause>

## Out of scope
- <what the implementer must not touch or add>

## Read first
- <path> — <why>   (include the rule files for this task type from CLAUDE.md §3)

## Rules that matter here
- "<rule, verbatim>" — <source file>

## Copy this
<path(s) of the closest existing feature and which parts to mirror: structure, hooks, test layout>

## Steps
1. <file> — <one change, in order, bottom-up> (done when: <the check>)
2. <test file> — <the tests of step 1, each with what it asserts> (done when: they pass)

## Tests
- <test file>: <test name> — <what it asserts>
- <test file>: <test name> — <the behaviour it keeps unchanged>  [keeps-existing-behaviour]   (only for such a guard)
Run one file: `docker compose run --rm --no-deps -T frontend-check npx vitest run <path from frontend/>` · backend: `docker compose exec -T app php artisan test --filter=<Class>` · all related: `scripts/verify.sh`

## On-screen text
- <exact new visible string (icon, marker or 1–3 words)> — tooltip: <explanation, or none>   (or "none — no UI change")

## Traps
- <known pitfall and what to do about it>

## Acceptance
<role, clicks, what must be visible; include empty, loading and error states>

## Docs to update
- <file> — <what to change>

## Commit
<imperative summary ≤72 chars>

<what changed and why, 1–4 lines>

Verification: verify.sh ✓ (<checks that ran>); live UI: pending; review: pending; product: pending
Decisions:
- <non-obvious choices, or "- none">
Docs: <files updated> | none — <reason>

Agent: opencode

## Produces
<files, hooks, types or interfaces that later plans may rely on, or "nothing">
```

## 2. Check, record, commit

After each planner replies:

1. Lint the file mechanically; a missing piece means the same planner is told to add it (SendMessage), not that you fix it:
   ```bash
   f=docs/plans/<id>.md
   for h in '^Planned against: [0-9a-f]{7,}' '^Touches: .+' '^Depends on: ' '^Fit: ' '^## Goal' '^## Settled decisions' '^## Out of scope' '^## Read first' '^## Rules that matter here' '^## Copy this' '^## Steps' '^## Tests' '^## On-screen text' '^## Traps' '^## Acceptance' '^## Docs to update' '^## Commit' '^## Produces'; do grep -Eq "$h" "$f" || echo "MISSING $h"; done
   echo "tasks: $(awk '/^## Steps/{s=1;next} /^## /{s=0} s && /^[0-9]+\./' "$f" | wc -l) (cap 12)"
   echo "code files: $(sed -n 's/^Touches:[[:space:]]*//p' "$f" | tr ',' '\n' | grep -cE '^[[:space:]]*(frontend|backend|e2e)/') (cap 8)"
   grep -n 'npx vitest' "$f" | grep -v frontend-check && echo "WRONG TEST COMMAND"
   wc -l "$f"
   ```
   Over a cap, or a wrong test command, means the plan goes back to the planner (split it, or `FIT: sonnet`). More than about 160 lines means the item is too big for one weak-model session: have the planner split it into sub-plans (`<id>a`, `<id>b`), each leaving the app green.
2. Spot-check the paths: for a handful of names in `Touches:` and `Copy this`, confirm they exist (`ls`). A planner that invented a path gets its plan sent back.
3. Add the item to `docs/plans/queue.md` (create it if absent), one line per item in run order: `<id> | <size> | UI yes/no | depends on <ids or none> | free` and, for kept items, `<id> | keep | <reason>`.
4. When every plan is written, commit them in one docs-only commit on the current branch (so the free branch cut from it contains them): stage `docs/plans/` by name only, message ending with the attribution trailer from this session's reminder and the report lines (`Verification: n/a — docs only; review: n/a — plans are read before use by the free-agent-run reviewer; product: n/a — no user-visible change`, `Decisions:`, `Docs: docs/plans/`).

## Interleaved mode (called from free-agent-run or `/batch-run --free`)

The coordinator plans **one item at a time, right before it is built**, so a plan is never stale. In this mode: plan only the item you are given, skip §0 (the coordinator already sorted the items), don't add to `docs/plans/queue.md`, don't commit the plan (it stays an untracked file for the runner, and the coordinator deletes it when the run closes), and use `git rev-parse --short HEAD` for `Planned against:`. The next item's planner may run while the current item is being built or reviewed: the runner ignores untracked files under `docs/plans/` and never counts this run's own commits as stale (it lists the ones that touched the plan's files for the reviewer), so no `FREE_AGENT_IGNORE` bookkeeping is needed. Everything else (the planner prompt, the size check, the template, the lint in §2 steps 1–2) is unchanged.

## 3. Reply

Per item: id, size, UI yes/no, depends-on, free or keep. Then the kept items with their reasons, the commit hash, and the command to run them: `/free-agent-run` (it reads `docs/plans/queue.md`).

Plans go stale when files they touch change. `free-agent-run` refuses a plan whose `Touches:` paths changed since `Planned against:`, so re-plan after merging other work.
