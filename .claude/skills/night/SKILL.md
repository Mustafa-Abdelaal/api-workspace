---
name: night
description: Start, watch, finish, resume or stop an unattended overnight run of a work queue through scripts/night.py — a resumable script (no Claude coordinator) that plans, builds with free models in parallel lanes, reviews with Opus, lands on local main, and on finish runs the full checks, the UI walk, commits, pushes to origin/main and writes the morning report. Invoke with /night start <queue file | item ids> [--lanes N], /night status, /night finish [--no-push], /night salvage <ids> [--no-push], /night resume, /night stop, or when the owner asks to start, check, finish or salvage the overnight run.
argument-hint: "start <queue file | ids> [--lanes N] | status | report | finish [--no-push] | salvage <ids | --all> [--no-push] | resume | stop"
---

# Skill: night

`scripts/night.py` runs the whole queue itself. You only start it, read its answers and relay them. You never edit its state files (`$(git rev-parse --git-common-dir)/night/<run>/`), never act on a lane, and never poll: each command prints everything the owner needs. Design and reasons: `docs/plans/overnight-v2.md` sections 4–6.

## What one item goes through

lane cut from `main` → plan (Sonnet, skipped when `docs/plans/<id>.md` exists) → build (a free model, `scripts/free-agent-run.sh`) → the test-must-fail check (a script runs the new tests on the code before the change; one that passes there is a finding) → a free review by a different free model (`free-agent-run.sh --review`; a finding that doesn't quote the code is dropped) → one fix round by the builder for both → Opus review of code and product in one pass (both verdicts must pass; a product `RETHINK` parks the item for the owner) → fix (the free agent once, then a Sonnet worker) → narrow Opus re-review → squash into one commit → land on local `main`. A free build that can't finish goes to one Sonnet pickup worker; a `keep` item (auth, tenancy, proxy, credentials, shared migrations, public contracts, the workflow, constraint docs) goes straight to one. A rebase conflict at landing goes to one Sonnet conflict resolver, then the checks and a narrow Opus re-review again. Anything still wrong after two fix rounds, a second conflict, or a worker that needs the owner is **parked**: its lane and branch are kept and the report says why.

Lanes never edit the shared docs (`README.md`, `docs/handbook/`, `docs/sync-state.md`, `docs/product/`, the phase document, `docs/stale-screenshots.md`, `docs/backlog.md`): each writes a docs note (a free agent at `.git/free-agent/lanes/<lane>/<id>.docs-note.md`; a Claude worker, which Claude Code forbids to write under `.git/`, at `<lanes dir>/.docs-notes/<id>.docs-note.md` or at the end of its reply under a `Docs note` heading, which the script saves; the script copies it to the first path), the squash takes any shared-doc edit out of the item's commit, and a Sonnet docs writer updates the shared docs on `main` in its own commit (after every 3 landings while items run, or as soon as nothing is in flight, and at close).

At most 2 Claude runs at a time, each with a hard budget cap. Lanes alternate which free provider they start with (OpenCode or OpenRouter); once this machine has made 900 OpenRouter requests since 00:00 UTC (its daily limit is 1,000), no new step gets an OpenRouter model, and `status` shows the count. Lanes: up to `--lanes` (default 4, at most 6), fewer when free memory or load says so. A usage limit pauses only the Claude steps until the reset time; free and mechanical steps keep going.

## Commands

| Owner says | Run | Then |
| :--- | :--- | :--- |
| start (a queue file or item ids) | `scripts/night.py start <queue file \| ids> [--lanes N]` | Relay its 2–3 lines: items, lanes, whether the owner's uncommitted work was stashed (it comes back at close). |
| how is it going | `scripts/night.py status` | Relay the paragraph. |
| the report | `scripts/night.py status --report` | Relay it as the report section below says. |
| finish | `scripts/night.py finish [--no-push]` with `run_in_background` | It waits until the run has closed and prints the report; you are notified when it exits. Relay the report. |
| salvage parked items | `scripts/night.py salvage <id>... [--no-push]` (or `--all`) with `run_in_background` | See "Salvage" below. It waits for the re-closed run and prints the report; relay it like `finish`'s. |
| resume (after a shutdown or crash) | `scripts/night.py resume` | Safe while it runs (it says so). Steps that died restart by themselves. |
| stop (pause the night, keep everything) | `scripts/night.py stop` | Running steps end on their own; `resume` continues later. |

**Before `start`** (the owner is present; nothing overnight may need an approval):
- Every item is either a plan id with `docs/plans/<id>.md` (the free-agent planner's format, with `Planned against:` and `Touches:` lines) or a backlog item the run will plan. Queue file: one item per line, `<id> [keep] [- <statement>] [after: <id>,…]`.
- Only `promoted` backlog items (CLAUDE.md §1: ranking alone never promotes an item).
- The owner has closed any OpenCode window (the start refuses otherwise) and the main checkout is on `main`. Their uncommitted work is stashed for the whole run and restored at close unless it overlaps a landed file; the report then names the stash.
- The start runs `scripts/lane.sh doctor`; if it fails, relay what it says and stop.

**`finish` is the owner's command only.** It pushes to `origin/main`, which starts the production deploy. Never run it on your own, and never run it because the queue ran out: a run whose queue runs out closes by itself without pushing, and the owner's `finish` then only pushes. `--no-push` closes without pushing.

## What finish does

1. No new item starts. Items in review or fix finish their rounds; items with a commit continue to review and land. A build in progress with at least half its tasks ticked is stopped and gets one Sonnet pickup; below half it is parked with its work kept in its lane. An item that never got past planning is parked as "not started".
2. Once every item has landed or is parked: the docs writer for any item still waiting for its docs, the rule feedback (the reviews' rule candidates join the free agent's recurring-mistakes list, and at most 3 become review-checklist rules, in one commit an Opus review approves, or kept as a proposal in the report), the one full check run (`scripts/verify.sh --full` on `main`), the live UI walk (Sonnet with the Playwright browser, only when a landed item changes the UI; skipped and noted while Claude is paused), a closing commit with `Feature: complete`, and the push when the full run is green.
3. Housekeeping: `graphify update .` (5-minute limit), OpenCode idle, the owner's stash back, the Docker stack stopped if the run started it. Then `REPORT.md`.

## Salvage

`scripts/night.py salvage <id>... | --all [--no-push] [--no-wait]` gives parked items a second go without a new run. It is the owner's command (it ends in a push unless `--no-push`, like `finish`). For each named item whose lane (worktree and branch) is still kept it:
- re-queues the item at the step it stopped at (a worker or a free build that stopped: a Sonnet pickup; a fix round: the Sonnet fixer; a review that gave no verdict: the review again), with the lane's committed and uncommitted work left in place, the worker told what the earlier one left and why it was parked;
- recovers the docs note from the earlier worker's reply when the note file could not be written;
- lets the normal pipeline finish it: the fixer's fix gets the narrow Opus re-review, then squash, land, the docs writer, and the usual close (full check run, UI walk of the newly landed items only, a closing commit named `after salvage N`, the push unless `--no-push`, a new report; the old one is kept as `REPORT.before-salvage-N.md`). Rule feedback does not run again for candidates an earlier close of the run already handled.

It refuses, and says why per item: an item that is not parked, never started (`not started`, `depends on`: those go back to the queue with a normal `start`), whose lane is gone, that the owner has to decide (a product `RETHINK`, findings still open after two fix rounds), or whose lane is mid-landing or rebased (finish those by hand with `scripts/lane.sh land <lane>`). Only the loop is not allowed to be running: `scripts/night.py stop` first, wait until `status` says the loop is not running. A closed run is reopened (the owner's stash is taken again until it closes); a run stopped during its close is reopened too and gets a fresh full check run (the stale one is dropped). A reopened run, or one with an earlier `finish`, finishes by itself after the salvaged items are done (an earlier `finish --no-push` is never turned back into a push; `--no-push` is merged into that `finish`); a run that was only stopped, with no `finish`, just continues and `finish` closes it (`--no-push` alone changes nothing there: a run that closes by itself never pushes).

## Relaying the report

Give the owner, in plain words (CLAUDE.md §4a.10 and the global writing rules):
- what shipped, per item, in user terms, with commit hashes, and whether it was pushed;
- what was parked and why, and where its work is;
- the full check run and the UI walk results (any problem the walk found, per item);
- spend by role and which free models built what;
- decisions made without asking;
- the **Run these yourself** block verbatim: every `sudo` command, kept lanes, a stash that could not be restored, a skipped `graphify update`. The script never runs `sudo`.

A failed full run, a failed push or a parked item is the owner's call: say what it was and suggest the next step. Don't fix it inside this skill.
