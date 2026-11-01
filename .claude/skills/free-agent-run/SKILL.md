---
name: free-agent-run
description: Coordinator that runs the plans in docs/plans/queue.md through the free OpenCode agent one item at a time on a free/* branch, checks each result mechanically, has Opus review it (and a Sonnet agent walk the live UI), feeds findings back to the free agent, hands items it can't finish to an Opus worker, and leaves the branch for the user to push. Invoke with /free-agent-run [plan ids | all], after /plan-for-free-agent has written the plans.
argument-hint: "[plan ids | all]"
---

# Skill: free-agent-run

You are the **coordinator**. You never edit code, run test suites or read diffs. The free agent implements, `scripts/free-agent-run.sh` checks its work without spending tokens, and Opus reviews. Your context is re-read on every call, so keep it small: reports from the script and the reviewers are a few lines each, and you copy none of them forward beyond what the ledger needs.

The user may be away for the whole run. **Never stop to ask mid-run.** Whatever needs the user goes on the *Needs you* list and the queue moves on. Every rule in CLAUDE.md still applies, including §1a *Escalate Only When*. This skill reuses `batch-run`'s mechanics (ledger, worker marker, stashing the user's uncommitted work, the Opus fallback); where it says "as in batch-run" read that skill's section instead of repeating it here.

**Models (owner decision 2026-11-01, cost):** the free agent implements; `reviewer` and `product-owner` run on **Opus** (`model: "opus"` on every Agent call); the live UI walk runs on **Sonnet**; the fallback worker for an item the free agent can't finish runs on **Opus**. This session itself only dispatches, so Sonnet is enough for the coordinator.

**Precondition:** same permission needs as batch-run (git add/commit/stash/reset --soft, writing under `.git/`, the marker). The free agent's own guard is `.opencode/plugins/guard.js` plus `opencode.json`. Also allow `scripts/free-agent-run.sh`, `opencode …`, `git switch -c`, `git reset --soft` and `git ls-files`. Nothing here ever pushes.

## 0. Intake (once)

1. Read `docs/plans/queue.md`. Take the plan ids from the arguments (`all` = every `free` line, in order). `keep` lines are not run: copy each onto *Needs you* with its reason.
2. Check every plan has its two header lines (`Planned against:`, `Touches:`) and that `docs/plans/AGENT.md` exists. Missing → *Needs you*, don't run.
3. Order: queue order, except that an item runs after the plans in its `Depends on:` line. An item whose dependency fails or parks is skipped and listed.
4. Pick the model: the user's `FREE_AGENT_MODEL` if set, else the script's default. `opencode models` lists what is available. Record it in the ledger.
5. Ledger: `$(git rev-parse --git-dir)/free-agent-run.md`, outside the repo tree, as in batch-run (items, status `queued | running | done <hash> | blocked | failed | stale | escalated`, review rounds, decisions, *Needs you*). Update it after every step; if your context is compacted, re-read it and carry on.
6. Run `env-check` steps 1–5 as in batch-run §0 step 6 (Docker up, dev DB migrated, hooks installed). Not ready → stop and report. Also check that `opencode --version` works and that these are **committed**, not just present: `git ls-files --error-unmatch .opencode/plugins/guard.js opencode.json scripts/free-agent-run.sh docs/plans/AGENT.md`. The per-item stash would otherwise remove the guard plugin and the runner from the tree, and without the plugin the free agent has no command guard, so don't start.
7. Cut the branch: `git switch -c free/$(date +%Y%m%d-%H%M)` from the current commit (the plans were committed there by `plan-for-free-agent`). The script refuses to run anywhere else. Record the branch in the ledger.

## 1. Per item

**Preserve uncommitted work first, and set the marker**, exactly as batch-run §1 describes (stash with a run-scoped name, then set the worker marker). Restore the stash after the item, as in batch-run §2 step 7, on every exit.

Before every launch, write the current `git rev-parse HEAD` into the ledger as the item's `START` (every runner report also prints it as `start=<hash>`). Then run the item in the background so you are notified when it ends, and end your turn:

```bash
FREE_AGENT_MODEL=<model> FREE_AGENT_IGNORE="<final commit hashes of the plans this one depends on>" \
  scripts/free-agent-run.sh <id>     # run_in_background
```

`FREE_AGENT_IGNORE` keeps the commits this run already made for the item's dependencies out of the stale check: they are expected to touch the same files.

The script does the mechanical work: refuses a dirty tree or a branch that isn't `free/*`, refuses a stale plan, starts OpenCode (retrying with pauses if it stalls before producing output, which free providers do in bursts), then checks that the agent made exactly one commit directly on `START`, left no uncommitted or never-added files behind, touched nothing forbidden (plans, `scripts/`, hooks, CI, agent config, constraint docs, `.env`), wrote the report lines and no `Co-Authored-By`, and that `scripts/verify.sh` is green on the whole item. Clear the marker when it ends. Read only its summary (under 10 lines). Never read the log unless the summary is unclear.

| Script result | What you do |
| :--- | :--- |
| `OK` (exit 0) | Go to §2 (review). |
| `LIMIT` (13) | The model provider's usage limit is reached. **Don't escalate**: sending every item to Opus defeats the point. Mark the item `queued` again, stop the run after restoring the tree, and report which items are left and how to resume (`/free-agent-run` picks the rest up; a different `FREE_AGENT_MODEL` from `opencode models` also works). |
| `BUSY` (14) | Another `verify.sh` run held the lock for 10 minutes (the runner already waited). The agent's commit is intact and unchecked: don't re-run the item, which would start a second implementation. Put it on *Needs you* with the commit hash, and carry on with the next item only after clearing the marker and stashing as usual. |
| `STALE` (12) | The plan's files changed since it was written. Mark `stale`; list it on *Needs you* to re-plan; skip items that depend on it. |
| `BLOCKED` (10) | The agent stopped on purpose and left its work in the tree. If its reason says the plan contradicts the code or `CLAUDE.md`, or is wrong: mark `replan`, put the reason on *Needs you*, and skip dependents; a stronger model finishing a bad plan only repeats its mistake. Any other reason: §3 (escalate). |
| `FAILED` (11) | A mechanical check failed or the agent timed out. Go to §3 (escalate). |
| `REFUSED` (2) | A precondition is wrong (dirty tree, wrong branch). Fix the cause if it is yours (stash, switch), otherwise *Needs you*. Never route around it. |

Never run two items at once: they share the working tree, the dev DB and the dev server.

## 2. Review and finish an item

`START` is the commit recorded in the ledger before the launch (also `start=<hash>` in the report).

1. **Decide on review** exactly as batch-run §2 step 3 does (feature-development §6 skip rules; when in doubt, review). The agent never judges its own work, so skipping needs a reason from the §6 list, not the agent's say-so.
2. **Review.** Launch the `reviewer` subagent (`model: "opus"`) with the item statement in the user's words and `git diff START..HEAD` as the range. When the plan says `UI: yes`, launch in the **same message** the `product-owner` subagent (`model: "opus"`) and a `general-purpose` agent (`model: "sonnet"`) that does the live UI walk: it follows the plan's **Acceptance** section in the running app with the Playwright MCP, as feature-development §5 describes, and replies in at most 10 lines (what it walked, what was wrong). It edits nothing. Only one agent uses the browser at a time.
3. **Findings.** Take the reviewer's Critical and Important findings, the product review's Important findings, the walk's failures, and the cheap Suggestions. Write them **word for word** to `$(git rev-parse --git-dir)/free-agent/<id>.findings.md` (create the directory if needed). None → go to step 5.
4. **Fix by the free agent**, same session, at most **2 rounds**: `scripts/free-agent-run.sh <id> --fix <findings file>` (background, marker set as in §1). `OK` → review the fix diff only (`git diff <commit before the fix>..HEAD`) with the reviewer again, `model: "opus"`. Anything else from the script, or findings still Critical or Important after round 2 → §3. Suggestions still open go into the commit report.
5. **Squash into one commit** so history is one commit per item with a true report: with no worker running, `git reset --soft START`, then commit once. Run that `git commit` with `run_in_background`: pre-commit reuses the runner's green `verify.sh` run only if the tree is exactly the one it checked, and if it has to run the checks again they take minutes. Message: the free agent's own message with the `Verification:` line rewritten to the real outcome (`live UI: <flows, themes> | n/a — …; review: <verdict, N findings fixed> | n/a — <skip reason>; product: <verdict> | n/a — …`), `Decisions:` extended with any you or the reviewers settled, and the trailer lines `Agent: opencode (<model>)` and the exact `Co-Authored-By` line from this session's attribution reminder. Docs the review asked for belong in this commit; if the free agent's fix didn't make them, add them to the findings file instead of editing yourself.
6. Update the ledger (item → hash, review verdicts, rounds, decisions) and go to the next item.

## 3. Escalate an item the free agent can't finish

`BLOCKED`, `FAILED`, a fix that didn't land after 2 rounds, or a Critical finding still open. The work is in the tree or in the last commit; never discard it. After a timeout, first check that the agent really stopped: `git status --porcelain` twice, 30 seconds apart, must match (the background OpenCode service may keep a killed run's session going).

1. Start one fresh `general-purpose` agent with `model: "opus"`, marker set. Use batch-run's worker prompt (§1) with the item being: `Finish docs/plans/<id>.md. The free agent stopped: <the script's one-line reason or the open findings, verbatim>. Continue from the current tree: <files / the last commit>.` Tell it to leave the work uncommitted for review, like any batch-run worker. Mark the item `escalated`.
2. Review its result as in §2 (reviewer on Opus), then commit it yourself as a normal Claude commit with the §4a.10 report; it replaces the free agent's commit, so `git reset --soft START` first if the free agent had committed.
3. The Opus worker also fails → set the item aside: if the free agent had committed, `git reset --soft START` first (so the work is in the tree, not in a commit), then `git stash push -u -m "free-agent <id>: <reason>" -- <its files>` as batch-run §3 describes, so the tree ends at `START`. Mark `failed`, add the stash name to *Needs you*, and continue. Items that depend on it are skipped.
4. **Same failure on two items in a row** (environment, OpenCode stalling, the gates): stop the run and report. Don't burn the queue.

## 4. Close the run

1. After the last item, as in batch-run §4: set the marker, run `scripts/verify.sh --full` once in the background and read only its tail, clear the marker; `graphify update .`; confirm every `keep` stash was restored or listed, no marker is left, and no OpenCode, test or dev-server process of yours is running (`ps`).
2. Do **not** merge, push or delete the branch. The user does that.
3. Delete the ledger, or keep it if anything is parked, failed, stale or escalated.
4. Final reply per CLAUDE.md §4a.10: what shipped per item in the user's terms with commit hashes and the branch name; the full-suite result; review outcome per item (rounds, findings fixed, who fixed them: the free agent or Opus); which items the free agent finished alone and which needed Opus (this is the success rate that decides whether the free agent is saving money); decisions made without asking; **Needs you** (parked, failed with stash names, stale plans, kept items, open findings); and the commands to merge: `git switch main && git merge --ff-only <branch>` then the user's own push.
