---
name: batch-run
description: Coordinator for a long work queue in this repo — splits any amount of work into batches of 1–3 slices and hands each batch to a fresh worker subagent (feature-development loop), runs the reviewer itself, collects decisions for the user, and keeps its own context small so the queue can run unattended to the end. Invoke with /batch-run <items, a pasted list, or a doc/backlog section>, or when the user hands over a large queue and wants to leave it running. With --free, each item is planned by Opus, built by a free OpenCode model and reviewed by Opus, with Sonnet and Opus picking up whatever the free agent can't finish (see "Free mode" below).
argument-hint: "<work items | path to a list> [--batch=N] [--free]"
---

# Skill: batch-run

You are the **coordinator**. You never edit code, run tests or read diffs. Your context is re-read on every call, so keep it small: workers do the work in short-lived contexts and hand back a few lines each. Without this, a 16-commit run grew one session to 550k tokens and burned about 150M input tokens (2026-10-09). With it, the coordinator stays near its starting size and each worker ends small.

The user may be away for the whole run. **Never stop to ask mid-run.** Anything that needs the user goes on the *Needs you* list and the queue moves on. Every rule in CLAUDE.md still applies, including §1a *Escalate Only When*. This skill only changes who does each step.

**Docker only.** No one in the run (you, workers, reviewers) runs PHP, Composer or Node tools on the host; the guard denies them. Every worker prompt says so and names the forms in `docs/rules/testing.md` "Where Tests Run" (`scripts/verify.sh`, `docker compose exec -T app …`, `docker compose run --rm --no-deps -T frontend-check npx vitest run <file>`, `scripts/lane.sh run . php|fe …` in a lane).

**Models (owner decision 2026-10-28, cost):** workers implement on **Sonnet**; the `reviewer` and `product-owner` reviews run on **Opus**. Pass `model: "sonnet"` on every worker Agent call (a fresh worker, a replacement worker, a retry) and `model: "opus"` on every `reviewer` and `product-owner` Agent call (the first review and any re-review). The `model` parameter overrides whatever the coordinator itself runs on. Reviews cost only about $1–3 each, so the quality check stays strong while the expensive implementation work moves to the cheaper model. A worker that is messaged again (SendMessage) keeps its model.

Subagents cannot launch subagents, so a worker can't run its own review. That is why you run the reviewer between a worker's verify step and its commit. Workers run in the background, and you are notified when each one reports.

**Precondition:** an unattended run needs a permission mode that lets workers run `git add`, `git commit` and `git stash` without a prompt, and lets you run `git status` and `git stash push/list/show/pop` (the coordinator preserves the user's uncommitted work with them, §1), and lets you write under `.git/` (the ledger, and `mkdir`/`touch`/`rm` for the worker marker). Auto mode covers this; otherwise allow those commands. Otherwise the first commit stalls or is denied. If a worker reports a denied command, park that item. Never route around the denial.

**No prompts mid-run.** While the worker marker (§1) exists, `.claude/hooks/guard.sh` turns every confirmation it would ask for (dev-DB rollbacks, secrets files, gate files, destructive SQL, named-path restores) into a plain denial, so an unattended run never waits for a click. A denial parks the item and the queue moves on. The marker is the only switch, and it is per repo, not per session: while it exists, your own interactive session in this repo gets denials too. Outside a run the guard asks as before. A leftover marker from a crashed run expires after 4 hours.

## Free mode (`/batch-run --free <items>`)

With `--free`, the queue runs through the **free-agent-run** skill instead of through Sonnet workers: for every item, an Opus planner writes a plan right before it is built (`plan-for-free-agent`), a free OpenCode model implements it (`scripts/free-agent-run.sh`, free models only, failing over between them on its own), Opus reviews the code, and the verified commit lands on **local `main`, never pushed**. Product review and the live UI walk run once at the end. When the free agent can't finish an item, a Sonnet worker (this skill's worker prompt, §1) and then an Opus worker pick it up. Items on the keep list (auth, tenancy, the proxy, credentials, shared migrations, public contracts, the workflow itself, constraint documents) go straight to a Sonnet worker.

Read the `free-agent-run` skill and follow it for the whole run. This skill still supplies its mechanics, which `free-agent-run` points back to by section: the ledger (§0 step 5), the environment check (§0 step 6), the worker marker and the no-prompt guard (§1), the worker prompt (§1), the reviewer launch rules and the Opus escalation (§2), the failure stash (§3), the stash restore and the close-out (§4). Everything else in this skill (Sonnet-worker batches, the per-batch stash) applies only to runs without `--free`. The coordinator model for a free run is Sonnet.

## 0. Intake (once)

1. Read the work from the arguments. If it names a file or a doc section (`docs/backlog.md § X`, an audit report), read only that part.
2. Split it into **items**, one per independently shippable slice. Give each a short id (`B1`, `B2`…) and a one-line statement in the user's terms. If the item's backlog entry or the pasted list carries a **Brief** (decisions made, files to touch, a feature to copy, tests that prove it, known traps), keep it verbatim with the item. Never write or guess a brief yourself: you read no code, and a worker explores faster than you can. Keep the user's wording for anything about product or UX.
3. Leave these out before dispatching anything. They go straight onto the *Needs you* list:
   - anything clearly out of scope (CLAUDE.md §1),
   - anything on the §1a *Escalate* list (contract break, destructive migration, gate change, secrets…),
   - a product or UX direction the user's words and the docs don't settle.
   For each one, write the question with 2–3 options and your recommendation. If you're unsure, dispatch the item. The worker runs the full scope check and can park it.
4. Group the rest into **batches**, run in order:
   - 1–3 items per batch (`--batch=N` caps it). Group items that touch the same module or files.
   - A **large item is a batch of its own, one item, one worker.** Large means any of: it adds a migration, a new domain (model/controller/service) or a new panel or page; it spans backend and frontend; or you expect it to touch more than about 15 files. A worker's cost grows with its context size times its number of calls, so a worker that carries three big slices costs far more than three workers that carry one each.
   - **Split an item that is too big even for one worker** (several independent behaviours, or more than about 25 files) into sub-items at intake, each its own batch and its own commit (`B3a`, `B3b`…). Every sub-item must leave the app working and green on its own, and must not leave a half-built feature visible to a user: backend first behind an additive contract, UI last. Judge from the item text and docs only; you read no code. If you can't tell, don't split; the worker can (see `SPLIT` below).
   - Put items that others depend on first.
   - "High priority first" means the order of `docs/product/priorities.md`, then the backlog's severity, among the items the user's request actually covers. A *proposed* row is never in scope until the user promotes it; an item the file doesn't rank goes after the ranked ones.
5. Write the ledger to `$(git rev-parse --git-dir)/batch-run.md`, outside the repo tree so it is never committed. It holds the items, the batches, a status per item (`queued | running | done <hash> | parked | failed`), the known pre-existing failures and the *Needs you* list. Update it after every step. If your context is compacted or the session restarts, re-read the ledger and carry on from it.
6. Run `env-check` steps 1–5 only. Docker down → start it. Skip its step 6: the full suite runs once, at the end (§4). A step that stays broken (NOT READY) → stop and report, because nothing can be verified. Start the pre-existing-failures list as "none known". When a worker reports a failure in code it didn't touch as pre-existing (feature-development §4), add it to the ledger and to every later worker prompt.

## 1. Per batch: dispatch a worker

Start one `general-purpose` agent per batch, with `model: "sonnet"`. **Only one worker runs at a time.** Workers share the working tree, the dev DB, the dev server and the git hooks. After dispatching, end your turn right away. You are re-invoked when the worker reports, so don't poll and don't start Monitors.

**Preserve uncommitted work first.** Before each batch, set aside whatever is uncommitted in the tree (the user's own edits, untracked files, other sessions' work), so the worker starts from a clean tree: its `scripts/verify.sh` then judges only its own changes, and it can't commit someone else's half-done files. Do this before the marker is set and before the worker is dispatched:

```bash
if [ -n "$(git status --porcelain)" ]; then
  git stash push -u -m "batch-run keep <run>/<batch id>"
fi
```

Record in the ledger whether a stash was made (`keep <run>/<batch id>`, where `<run>` is the run's start date and time, e.g. `20261028-2231`, written in the ledger so every batch's name is unique across runs). This run owns the working tree while it lasts: tell the user that any editing they do in the repo meanwhile gets stashed out from under them. Restore it after the batch (§2 step 7). Never use `stash drop` or `stash clear`; the guard hook blocks them, and nothing here needs them.

**Worker marker.** Right before every dispatch or SendMessage to a worker, set the marker. Clear it whenever a worker ends (its report arrives, it crashes or stops without one) and before you stop the run early, always before you review or reply:

```bash
M="$(git rev-parse --git-dir)/claude-verify/batch-worker-${CLAUDE_CODE_SESSION_ID:?}"
mkdir -p "$(dirname "$M")" && touch "$M"   # set
rm -f "$M"                                  # clear
```

While the marker exists, `.claude/hooks/guard.sh` treats the run as unattended (nobody is there to answer a prompt). The worker verifies its own work with the related run, and pre-commit still gates every commit. Never leave the marker set while *you* would change the tree. A marker older than 4 hours is ignored.

**A marker left by an ended session.** The marker name carries the session id, so a coordinator that crashed, was stopped or lost its session mid-run leaves its marker behind, and a new session (which has another id) never clears it by the commands above: for up to 4 hours every prompt in this checkout turns into a denial, the owner's own session included. So at intake, when resuming from a ledger after a restart or compaction, and at the close, with no worker of yours running, clear every marker of this checkout (the git dir is per checkout, so other worktrees' runs are untouched):

```bash
ls "$(git rev-parse --git-dir)/claude-verify/"batch-worker-* 2>/dev/null && rm -f "$(git rev-parse --git-dir)/claude-verify/"batch-worker-*
```

Then set your own again before the next dispatch. The final report says whether one was found.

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
- Item bigger than it looked (you expect more than about 25 files, or you are past the middle of
  your budget with most of it unbuilt): don't push on. Finish the first self-contained slice
  that leaves the tree green and shippable, leave the rest unbuilt, and report it as SPLIT
  with the remaining sub-items, each stated in the user's terms.
- Never ask the user anything. An item that needs the user's decision (CLAUDE.md §1a, or a
  UX/product direction the docs don't settle): don't build it. Report it as PARKED with
  the question, 2–3 options and your recommendation.
- A tool call that is denied or needs approval: don't work around it. Report the item
  PARKED with the exact command. While the batch-run marker exists, the guard hook turns
  every "ask" into a denial, so nothing ever waits for a click; plan for that.
- Roll back a migration of your own (uncommitted, applied to the dev DB) only as ONE
  standalone command, exactly `docker compose exec -T app php artisan migrate:rollback --step=N`
  (N = how many of your own migrations; optional `cd <repo or backend dir> &&` before it and
  `| tail -N` after it). Never chain it with `sed`, `grep`, `&&` or a second command, and
  make any file edit in its own earlier call: the guard only lets the standalone form
  through, and denies the rest. Any other `migrate:rollback`, `migrate:refresh` or
  `migrate:fresh` is not yours to run: PARK the item.
- Verification still red after an honest fix attempt: report FAILED with the failing
  command, the root cause, the files involved and any migration you applied to the dev
  DB. Don't commit or revert.
- Stage only files you changed, never `git add -A` or `git add .`. Never touch untracked
  files you didn't create.
- Never run PHP, Composer or Node tools on the host (the guard denies them). Checks:
  scripts/verify.sh. One backend test: `docker compose exec -T app php artisan test
  --filter=<TestClass>`. One frontend test: `docker compose run --rm --no-deps -T
  frontend-check npx vitest run <path from frontend/>`. In a lane: `scripts/lane.sh run .
  php php artisan test --filter=<TestClass>` and `scripts/lane.sh run . fe npx vitest run
  <path from frontend/>`. Full table: docs/rules/testing.md "Where Tests Run".
- A verify.sh "verify.lock" timeout means another check is running. It is not a failure:
  wait, re-run, and never report it as FAILED.
- Before reporting, stop everything you started (CLAUDE.md §1a "Stop what you start"):
  background processes and the Playwright browser. Anything you found already running stays
  up. Leave Docker running, even if you had to start it: the coordinator stops it at the
  close. Leave no Monitors or watch loops behind.
- On-screen text: add no new sentence to the UI. Notes and hints are an icon, a marker or 1–3
  words with the explanation in a tooltip; no banner unless it blocks the user (owner
  preference 23, review rule UI-13; the reviewer flags it as Important).
- Already failing before you started (not yours to fix): <pre-existing failures | none>

Items (with each item's Brief verbatim when it has one: treat its decisions as settled and
its traps as real, and check its file list against the repo before trusting it):
<B1 — statement>
<B2 — statement>

Report back in at most 15 lines, and nothing else (no diffs, no test output):
- per item: DONE-UNCOMMITTED (files) | SPLIT (files done, remaining sub-items) | PARKED (question, options, recommendation) | FAILED (why)
- live UI: what you walked, which themes | n/a
- whether each item qualifies for a review skip under feature-development §6, and why
- Decisions: each non-obvious choice, one line each
```

**Worker can't be messaged** (gone, crashed, or stopped without a report): run `git status --short` (the tree was clean at the start of the batch, so whatever is there is that batch's work). If the tree holds that batch's files, start a fresh worker (again `model: "sonnet"`) with the same prompt plus "Continue from the current uncommitted tree. Files <X> belong to item <Y>." Add any findings still to apply. Never fix code yourself.

## 2. Review and commit (you run it)

Do these steps in order when a report arrives:

1. **Escalate a FAILED item to Opus before setting it aside.** A FAILED report from a Sonnet worker means an honest fix attempt did not get verification green. Before giving up on the item, start one fresh worker with `model: "opus"` (a worker's model can't change mid-flight, so it is a new Agent call, with the marker set as in §1) and the same worker prompt, plus: the Sonnet worker's FAILED report (command, root cause, files), "Continue from the current uncommitted tree. Files <X> belong to this item; files <Y> belong to other items in the batch and are done, leave them alone", and the item's brief if there is one. Only the failed item goes to it. Mark it `escalated` in the ledger. Only a FAILED item escalates: PARKED items are the user's decisions, not a capability gap, and a worker that was already Opus doesn't escalate further. Opus succeeds → the item continues as DONE-UNCOMMITTED (the Sonnet failure does not count as a failed batch for §3). Opus also reports FAILED → go on to the next step.
2. **Set FAILED items aside.** If any item is still FAILED, or is PARKED with files left in the tree, have a worker stash it (§3), re-run `scripts/verify.sh`, and confirm green before anything is reviewed. Otherwise the reviewer reviews broken code, and pre-commit fails the good items. If a FAILED item shares a file with a DONE item, stash both and mark both `failed`. Never commit an item whose file went into the stash. Still red after the stash → stash the whole batch, mark every item `failed`, and move on.
3. **Decide on review.** Apply feature-development §6 to the DONE items, for the code review and the product review separately. Use the worker's answer, but you decide. When in doubt, review. No code review needed → `review: n/a — <reason>`; no item a user would notice → `product: n/a — <reason>`. Neither needed → skip to step 6.
4. **Review.** Launch the `reviewer` subagent (`model: "opus"`) with the item statements as the user gave them and the changed files. One review covers the whole batch. When any item changes what a user sees or can do, launch the `product-owner` subagent too (`model: "opus"`), in the same message and with the same inputs (alone, if the code review is skipped). Handle its findings as feature-development §6 says: a question it leaves for the owner goes on *Needs you*, and an item with a RETHINK verdict becomes PARKED and is stashed (§3), not committed.
5. **Fix, uncommitted.** Send the reviewer's Critical and Important findings and the product review's Important findings to the same worker (SendMessage), word for word, plus the cheap Suggestions to apply and the product review's *Record* notes to write into `docs/product/`. Tell it to first stage the item's files by name (`git add <files>`, no commit), so the fix alone shows as `git diff` plus any new untracked files. The worker fixes them, re-runs `scripts/verify.sh`, and replies in at most 8 lines: what changed per finding, still uncommitted. Then follow the review budget below; never improvise more rounds.

   **Review budget (per item, hard; it replaces "re-review until clean").** The 2026-11-09 run spent 5 Opus reviews and 2 extra Opus worker rounds on one item (each re-review read the whole diff again and found a new Important in the same masking code), and the owner then had to ask for the unreviewed fixes to be reviewed anyway.
   - **Round 1:** full review, as in step 4.
   - **Round 2, narrow, only when round 1 had Critical or Important findings:** the `reviewer` (Opus) gets the round-1 findings word for word, the files the worker changed for them, and this instruction: "Review only the fix: `git diff` (staged = the reviewed state, unstaged = the fix) and `git ls-files --others --exclude-standard`. Say per finding: fixed / not fixed. Report a new Critical or Important only on lines the fix changed; anything else you notice is a Suggestion. Don't re-review the rest."
   - **Round 3, only for a Critical still open after round 2:** one fresh Opus worker (`model: "opus"`, marker set, the finding word for word, "continue from the current uncommitted tree"), then one more narrow review of that fix. This is the only case for an Opus fix worker.
   - **Stop there.** Important findings still open after the last allowed round are fixed once by the worker and committed, with `review: <verdict>, fixes after round N unreviewed: <finding, a few words each>` in the report. Collect them in the ledger: one narrow Opus review covers every item's unreviewed fixes at the end of the run, before the full suite (§4), and its findings go to one worker that fixes and commits them (no further round; leftovers go on *Needs you*).
   - **The same area keeps coming back** (round 2 raises a new Important in the code a round-1 finding was about): the area is under-specified, not under-reviewed. Fix that finding once, commit, and put a backlog proposal for the remaining limit on *Needs you*; never start another round for it.
6. **Commit.** Tell the worker to commit, one commit per item (items sharing a file share one commit), with the §4a.10 report. Give it the final review and product review outcomes to state, and the exact trailer line from this session's attribution reminder, e.g. `Co-Authored-By: Claude <model> <noreply@anthropic.com>`. `.githooks/commit-msg` only enforces the report when that trailer is present. The worker replies with the hashes.

7. **Restore the preserved work.** If this batch made a `keep` stash (§1), put it back now, after the commit and with no worker running. Find the stash by its message (`git stash list | grep -E ': (On [^:]+: )?batch-run keep <run>/<batch id>$'` (the `<run>` token keeps an old, unmerged stash from an earlier run out of the match)), then compare its files (`git stash show --include-untracked --name-only stash@{N}`) with the files this batch committed or left in a `batch-run <id>` failure stash:
   - **No overlap** → `git stash pop --index stash@{N}` (`--index` keeps the user's staged changes staged; if it refuses, use a plain pop). Check `git status --short` shows the user's files back.
   - **Overlap, or the pop reports a conflict** → don't resolve anything. If the pop already ran and conflicted, git keeps the stash; leave it there. Put on *Needs you* the stash name and the overlapping files, so the user merges it. The next batch then starts from the committed tree with nothing to preserve. Never `stash drop`.

   This step runs on **every** exit from §2 for the batch: after the commit, after "move on" in step 2, and before an early stop under §3. The user's work is never left in a `keep` stash by anything but an overlap. Then the next batch's §1 starts, and stashes again whatever is uncommitted.

SPLIT items: treat the part the worker finished as DONE (review and commit it like any other item), and insert its remaining sub-items right after the current batch, ahead of any item that depends on the original, as their own one-item batches, in order, with the worker's statement of each. Note the split in the ledger and in the final report.

Keep only what the ledger needs: item → hash, review verdict and findings fixed, decisions, parked questions. Don't copy reviewer output or worker detail into later messages.

## 3. Failures

- **FAILED item** (or a PARKED one with files in the tree): tell the worker to set its work aside with `git stash push -u -m "batch-run <id>: <reason>" -- <its files>`. The pathspec matters: it keeps the user's own untracked files out of the stash. Mark the item `failed`. Record the stash name, and any migration it applied to the dev DB, on *Needs you*. Never discard work.
- **Same failure in two batches in a row** (a Sonnet failure that the Opus escalation in §2 step 1 fixed doesn't count; an item that failed on Opus too does) (environment, gates, a shared root cause): stop the run and report it. Don't burn the queue.

## 4. Close the run

After the last batch:

1. If the ledger lists unreviewed fixes (the review budget in §2 step 5), run their one narrow Opus review now and have a worker apply and commit its findings. Then set the marker, run `scripts/verify.sh --full` once in the background (`run_in_background`, about 5 minutes), and clear the marker when it ends. Read only its tail. This is the queue's one full run: the batches' commits ran only the related checks, so a failure here is fixed in a follow-up commit.
2. `graphify update .`
3. Clean up: restore any `keep` stash still in the ledger (§2 step 7, same overlap rule), and list on *Needs you* any that overlapped (`git stash list`); confirm the marker is cleared and no worker processes, test runs or watch loops are left (`ps`, `git status --short`). A dev server you started gets stopped, any Playwright browser gets closed, and `docker compose stop` runs if the containers were down when you started the run (step 6).
4. Delete the ledger, or keep it if items are parked or failed so the next session can pick them up.
5. Final reply, per CLAUDE.md §4a.10:
   - What shipped, per item, in user terms, with hashes.
   - Verification (the full suite) and the review outcome per batch, product review included.
   - Decisions made without asking.
   - **Needs you:** every parked question with options and a recommendation, the product reviews' questions for the owner, failed items with their stash names and any dev-DB migrations, and open review findings.
   - **Product:** backlog proposals the product reviews made this run, one line each (workers wrote them into `docs/backlog.md` and `docs/product/priorities.md` as *proposed*).

## Parallel lanes

Batches whose files are disjoint can run at the same time, each in its own git worktree ("lane") with one worker, sharing the Docker stack: the `lanes` skill says which items qualify (never the hot shared files, dependency changes or migrations), how many lanes the machine takes (`scripts/lane.sh doctor`; two by default), the worker prompt additions, and the landing order (`scripts/lane.sh land <id>`, one at a time; a conflict leaves the lane untouched for a serial retry). The queue's one full run still happens in the main checkout at the end (§4).
