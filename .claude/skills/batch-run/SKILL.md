---
name: batch-run
description: Coordinator for a long work queue in this repo — splits any amount of work into batches of 1–3 slices and hands each batch to a fresh worker subagent (feature-development loop), runs the reviewer itself, collects decisions for the user, and keeps its own context small so the queue can run unattended to the end. Invoke with /batch-run <items, a pasted list, or a doc/backlog section>, or when the user hands over a large queue and wants to leave it running.
argument-hint: "<work items | path to a list> [--batch=N]"
---

# Skill: batch-run

You are the **coordinator**. You never edit code, run tests or read diffs. Your context is re-read on every call, so keep it small: workers do the work in short-lived contexts and hand back a few lines each. Without this, a 16-commit run grew one session to 550k tokens and burned about 150M input tokens (2026-10-09). With it, the coordinator stays near its starting size and each worker ends small.

The user may be away for the whole run. **Never stop to ask mid-run.** Anything that needs the user goes on the *Needs you* list and the queue moves on. Every rule in CLAUDE.md still applies, including §1a *Escalate Only When*. This skill only changes who does each step.

Subagents cannot launch subagents, so a worker can't run its own review. That is why you run the reviewer between a worker's verify step and its commit. Workers run in the background, and you are notified when each one reports.

**Precondition:** an unattended run needs a permission mode that lets workers run `git add`, `git commit` and `git stash` without a prompt, and lets you write under `.git/` (the ledger, and `mkdir`/`touch`/`rm` for the worker marker). Auto mode covers this; otherwise allow those commands. Otherwise the first commit stalls or is denied. If a worker reports a denied command, park that item. Never route around the denial.

## 0. Intake (once)

1. Read the work from the arguments. If it names a file or a doc section (`docs/backlog.md § X`, an audit report), read only that part.
2. Split it into **items**, one per independently shippable slice. Give each a short id (`B1`, `B2`…) and a one-line statement in the user's terms. Keep the user's wording for anything about product or UX.
3. Leave these out before dispatching anything. They go straight onto the *Needs you* list:
   - anything clearly out of scope (CLAUDE.md §1),
   - anything on the §1a *Escalate* list (contract break, destructive migration, gate change, secrets…),
   - a product or UX direction the user's words and the docs don't settle.
   For each one, write the question with 2–3 options and your recommendation. If you're unsure, dispatch the item. The worker runs the full scope check and can park it.
4. Group the rest into **batches**, run in order:
   - 1–3 items per batch (`--batch=N` caps it). Group items that touch the same module or files.
   - A large item (new domain, migration, multi-layer feature) is a batch of its own.
   - Put items that others depend on first.
   - "High priority first" means the order of `docs/product/priorities.md`, then the backlog's severity, among the items the user's request actually covers. A *proposed* row is never in scope until the user promotes it; an item the file doesn't rank goes after the ranked ones.
5. Write the ledger to `$(git rev-parse --git-dir)/batch-run.md`, outside the repo tree so it is never committed. It holds the items, the batches, a status per item (`queued | running | done <hash> | parked | failed`), the known pre-existing failures and the *Needs you* list. Update it after every step. If your context is compacted or the session restarts, re-read the ledger and carry on from it.
6. Run `env-check` steps 1–5 only. Docker down → start it. Skip its step 6: the full suite runs once, at the end (§4). A step that stays broken (NOT READY) → stop and report, because nothing can be verified. Start the pre-existing-failures list as "none known". When a worker reports a failure in code it didn't touch as pre-existing (feature-development §4), add it to the ledger and to every later worker prompt.

## 1. Per batch: dispatch a worker

Start one `general-purpose` agent per batch. **Only one worker runs at a time.** Workers share the working tree, the dev DB, the dev server and the git hooks. After dispatching, end your turn right away. You are re-invoked when the worker reports, so don't poll and don't start Monitors.

**Worker marker.** Right before every dispatch or SendMessage to a worker, set the marker. Clear it whenever a worker ends (its report arrives, it crashes or stops without one) and before you stop the run early, always before you review or reply:

```bash
M="$(git rev-parse --git-dir)/claude-verify/batch-worker-${CLAUDE_CODE_SESSION_ID:?}"
mkdir -p "$(dirname "$M")" && touch "$M"   # set
rm -f "$M"                                  # clear
```

While the marker exists, `.claude/hooks/stop-verify.sh` skips this session's own stop check, so it doesn't run on the worker's half-done tree. The worker verifies its own work, and pre-commit still gates every commit. Never leave the marker set while *you* would change the tree. A marker older than 4 hours is ignored.

Worker prompt (fill in the `<…>` parts):

```text
You are a worker for the batch-run coordinator in /home/mustafa/Projects/api-workspace.
Read CLAUDE.md and .claude/skills/feature-development/SKILL.md, and follow that loop for
each item below, one slice per commit, with these changes:

- Skip §6 (review). The coordinator runs the reviewer and the product review. You can't
  launch subagents anyway.
- Do §1–§5 and §7 (docs-sync) for every item, then STOP BEFORE COMMITTING and report.
  Leave the tree green: run scripts/verify.sh last, after your final edit.
- More than one item: implement and verify all of them, uncommitted, and say which files
  belong to which item. Commits stage whole files, so items that edit the same file will
  share one commit that names both. Say so in the report.
- Never ask the user anything. An item that needs the user's decision (CLAUDE.md §1a, or a
  UX/product direction the docs don't settle): don't build it. Report it as PARKED with
  the question, 2–3 options and your recommendation.
- A tool call that is denied or needs approval: don't work around it. Report the item
  PARKED with the exact command.
- Verification still red after an honest fix attempt: report FAILED with the failing
  command, the root cause, the files involved and any migration you applied to the dev
  DB. Don't commit or revert.
- Stage only files you changed, never `git add -A` or `git add .`. Never touch untracked
  files you didn't create.
- A verify.sh "verify.lock" timeout means another check is running. It is not a failure:
  wait, re-run, and never report it as FAILED.
- Before reporting, stop everything you started (CLAUDE.md §1a "Stop what you start"):
  background processes and the Playwright browser. Anything you found already running stays
  up. Leave Docker running, even if you had to start it: the coordinator stops it at the
  close. Leave no Monitors or watch loops behind.
- Already failing before you started (not yours to fix): <pre-existing failures | none>

Items:
<B1 — statement>
<B2 — statement>

Report back in at most 15 lines, and nothing else (no diffs, no test output):
- per item: DONE-UNCOMMITTED (files) | PARKED (question, options, recommendation) | FAILED (why)
- live UI: what you walked, which themes | n/a
- whether each item qualifies for a review skip under feature-development §6, and why
- Decisions: each non-obvious choice, one line each
```

**Worker can't be messaged** (gone, crashed, or stopped without a report): run `git status --short`. If the tree holds that batch's files, start a fresh worker with the same prompt plus "Continue from the current uncommitted tree. Files <X> belong to item <Y>." Add any findings still to apply. Never fix code yourself.

## 2. Review and commit (you run it)

Do these steps in order when a report arrives:

1. **Set FAILED items aside first.** If any item is FAILED, or is PARKED with files left in the tree, have the worker stash it (§3), re-run `scripts/verify.sh`, and confirm green before anything is reviewed. Otherwise the reviewer reviews broken code, and pre-commit fails the good items. If a FAILED item shares a file with a DONE item, stash both and mark both `failed`. Never commit an item whose file went into the stash. Still red after the stash → stash the whole batch, mark every item `failed`, and move on.
2. **Decide on review.** Apply feature-development §6 to the DONE items, for the code review and the product review separately. Use the worker's answer, but you decide. When in doubt, review. No code review needed → `review: n/a — <reason>`; no item a user would notice → `product: n/a — <reason>`. Neither needed → skip to step 5.
3. **Review.** Launch the `reviewer` subagent with the item statements as the user gave them and the changed files. One review covers the whole batch. When any item changes what a user sees or can do, launch the `product-owner` subagent too, in the same message and with the same inputs (alone, if the code review is skipped). Handle its findings as feature-development §6 says: a question it leaves for the owner goes on *Needs you*, and an item with a RETHINK verdict becomes PARKED and is stashed (§3), not committed.
4. **Fix, uncommitted.** Send the reviewer's Critical and Important findings and the product review's Important findings to the same worker (SendMessage), word for word, plus the cheap Suggestions to apply and the product review's *Record* notes to write into `docs/product/`. The worker fixes them, re-runs `scripts/verify.sh`, and replies in at most 8 lines: what changed per finding, still uncommitted. If the fixes were non-trivial, run the reviewer again (at most 2 rounds in total, as in feature-development §6). Findings still open after that go into the commit report and onto *Needs you*.
5. **Commit.** Tell the worker to commit, one commit per item (items sharing a file share one commit), with the §4a.10 report. Give it the final review and product review outcomes to state, and the exact trailer line from this session's attribution reminder, e.g. `Co-Authored-By: Claude <model> <noreply@anthropic.com>`. `.githooks/commit-msg` only enforces the report when that trailer is present. The worker replies with the hashes.

Keep only what the ledger needs: item → hash, review verdict and findings fixed, decisions, parked questions. Don't copy reviewer output or worker detail into later messages.

## 3. Failures

- **FAILED item** (or a PARKED one with files in the tree): tell the worker to set its work aside with `git stash push -u -m "batch-run <id>: <reason>" -- <its files>`. The pathspec matters: it keeps the user's own untracked files out of the stash. Mark the item `failed`. Record the stash name, and any migration it applied to the dev DB, on *Needs you*. Never discard work.
- **Same failure in two batches in a row** (environment, gates, a shared root cause): stop the run and report it. Don't burn the queue.
- **Stop hook blocks you while a worker is running:** the marker is missing or stale. Set it (§1), reply with one line ("worker running on <batch>") and end the turn. Never act on the output.

## 4. Close the run

After the last batch:

1. Set the marker, run `scripts/verify.sh --full` once in the background (`run_in_background`, about 10 minutes), and clear the marker when it ends. Read only its tail.
2. `graphify update .`
3. Clean up: confirm the marker is cleared and no worker processes, test runs or watch loops are left (`ps`, `git status --short`). A dev server you started gets stopped, any Playwright browser gets closed, and `docker compose stop` runs if the containers were down when you started the run (step 6).
4. Delete the ledger, or keep it if items are parked or failed so the next session can pick them up.
5. Final reply, per CLAUDE.md §4a.10:
   - What shipped, per item, in user terms, with hashes.
   - Verification (the full suite) and the review outcome per batch, product review included.
   - Decisions made without asking.
   - **Needs you:** every parked question with options and a recommendation, the product reviews' questions for the owner, failed items with their stash names and any dev-DB migrations, and open review findings.
   - **Product:** backlog proposals the product reviews made this run, one line each (workers wrote them into `docs/backlog.md` and `docs/product/priorities.md` as *proposed*).
