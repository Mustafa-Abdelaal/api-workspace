---
name: free-agent-run
description: Coordinator that takes backlog items one at a time — an Opus planner writes each plan right before it is built, a free OpenCode model implements it, Opus reviews the code, and the verified commit lands on local main (never pushed). When the free agent can't finish, a Sonnet worker and then an Opus worker pick the item up. Product review and the live UI walk run once at the end of the run. Invoke through /batch-run --free <items>, or directly with /free-agent-run <items | plan ids>.
argument-hint: "<backlog items | plan ids>"
---

# Skill: free-agent-run

You are the **coordinator**, and you run on **Sonnet**. You never edit code, run test suites or read diffs. The free agent implements, `scripts/free-agent-run.sh` checks its work without spending tokens, and the paid models plan, review and pick up what the free agent can't finish. Your context is re-read on every call, so keep it small: every report you receive is a few lines, and you copy forward only what the ledger needs.

The user may be away for the whole run (overnight). **Never stop to ask mid-run.** Whatever needs the user goes on the *Needs you* list and the queue moves on. Every rule in CLAUDE.md still applies, including §1a *Escalate Only When*. This skill reuses `batch-run`'s mechanics (ledger, worker marker, stashing the user's work, the worker prompt, the failure stash); where it says "as in batch-run", read that skill's section.

## Models (owner decisions, 2026-11-01)

| Job | Model | Why |
| :--- | :--- | :--- |
| Coordinator (you) | Sonnet | it only dispatches |
| Plan for one item | **Opus** (Sonnet for a size S, UI-only item with an obvious feature to copy) | a bad plan costs the free agent a whole session |
| Implementation | **a free model only**, from `docs/plans/free-models.txt` | the point is saving tokens |
| Code review of each item | **Opus** (`reviewer`) | the free agent never grades its own work |
| Product review and live UI walk | **Opus** (`product-owner`) and **Sonnet**, once, at the end of the run | one context load and one browser session instead of one per item |
| Pickup when the free agent can't finish | **Sonnet** worker first, then **Opus** | the work still has to get done |

**The free-agent slot is always a free model.** The runner refuses any model id that doesn't end in `-free` or `:free`, and never set `FREE_AGENT_ALLOW_PAID`: only the owner may, by saying so. Failover between free models (a limit, a network error, a stall, even in the middle of a task) is the runner's job, in the order of `docs/plans/free-models.txt`. A Sonnet or Opus *pickup worker* is a different thing: it is the owner's chosen fallback for finishing an item.

**Precondition:** auto mode, or permission for the commands batch-run's precondition lists plus `scripts/free-agent-run.sh`, `opencode …`, `git switch`, `git branch -f main`, `git reset --soft`, `git ls-files`. Nothing here ever pushes.

## 0. Intake (once)

1. **Items.** From the arguments: backlog items (by id, a pasted list, or a doc section) or plan ids. "Highest priority first" means the order of `docs/product/priorities.md`, taking only rows whose status is `promoted` (CLAUDE.md §1; ranking alone never promotes an item). Split bundled rows into one item per independently shippable slice, as `plan-for-free-agent` §0 says.
2. **Sort each item** (as `plan-for-free-agent` §0 steps 1–2):
   - **free** — goes through the free agent.
   - **keep** — touches auth or permissions, tenancy, the proxy, credentials or masking, a migration on shared data, a public Resource or DTO shape, the workflow itself, or a constraint document. The free agent never gets these: they go straight to a **Sonnet worker** (§2 tier 1), with Opus review as always.
   - **needs you** — out of scope (CLAUDE.md §1), on the §1a Escalate list, or a product direction the docs don't settle. Copy each onto *Needs you* with 2–3 options and your recommendation; don't dispatch it.
3. **Order:** priority order, and an item runs after the items in its `Depends on:`. An item whose dependency failed is skipped and listed.
4. **Ledger:** `$(git rev-parse --git-dir)/free-agent-run.md`, outside the repo tree, as in batch-run §0 step 5: items, status (`queued | planning | running | done <hash> | pickup-sonnet | pickup-opus | failed | skipped`), run token (`date +%Y%m%d-%H%M`), models used and failovers, review rounds, decisions, the UI items waiting for the end-of-run pass, *Needs you*. Update it after every step. After a compaction or restart, re-read it and carry on.
5. **Environment:** `env-check` steps 1–5 as in batch-run §0 step 6. Also check that `opencode --version` works and that these are **committed**: `git ls-files --error-unmatch .opencode/plugins/guard.js opencode.json scripts/free-agent-run.sh docs/plans/AGENT.md docs/plans/free-models.txt`. Without the plugin the free agent has no command guard, so don't start. Then run `scripts/free-agent-run.sh --ensure-idle`: it stops any leftover `opencode run` (of any project) and the OpenCode background service (the one an open OpenCode window connects to), and must print `IDLE`. An OpenCode window the owner leaves open makes every runner refuse to start (exit 2), so the owner closes it before an overnight run. **Do not act on the tree while OpenCode is running**: the owner watches an indicator for it, and a run that is still going keeps editing files. The runner starts OpenCode with a private server that ends with the run and never starts that service itself.
6. **Branch and stash.** The current branch must be local `main`. Preserve the user's uncommitted work **once for the whole run**, before anything else: `git stash push -u -m "free-agent-run keep <run token>" -- . ':!.claude/settings.local.json'` (the exclude keeps the user's local Claude permissions in place; a run that isn't in auto mode would otherwise start prompting), then confirm `git status --porcelain` shows nothing but that settings file. Record the stash in the ledger. Then set `RUN_START=$(git rev-parse HEAD)` in the ledger, delete `$(git rev-parse --git-dir)/free-agent/bad-models` (so every model gets a fresh chance), and cut `git switch -c free/<run token>`. The run owns the working tree until §4: any editing the user does in the repo meanwhile is theirs to lose, and the final report says so.

## 1. Per item (free)

Do these in order. Set the worker marker before each launch and clear it when the launch ends, as batch-run §1 describes.

1. **Plan right before building.** Start one fresh planner (`general-purpose`, model per the table) with `plan-for-free-agent` §1's prompt and template, for this item only. Check the file as `plan-for-free-agent` §2 steps 1–2 say. Don't commit it and don't touch `queue.md`: in this mode the plan stays an untracked file that the runner reads, and §4 deletes it. Planning one item at a time means a plan is never stale.
2. **Record `START`** in the ledger (`git rev-parse HEAD`), then run the item in the background and end your turn:

   ```bash
   FREE_AGENT_IGNORE="<final commit hashes of the items this one depends on>" \
     scripts/free-agent-run.sh <id>     # run_in_background
   ```

   **Never poll, never start a Monitor.** The runner watches the agent itself (output, tree changes, progress file ticks, running tests) and stops a stalled model after 10 minutes without a sign of life (4 minutes when the last thing the log printed is a provider error, i.e. the model has not recovered) and moves to the next model, resuming from the progress file. It always ends: every model together gets `FREE_AGENT_DEADLINE` (default 90 minutes) for the agent phase, then the runner's own checks (`verify.sh`, plus up to ~10 minutes waiting for the verify lock) come on top. Launch one fallback timer in the same step, `sleep 6300` with `run_in_background`, and `TaskStop` it when the runner's summary arrives first. If the timer fires first, make one call: `scripts/free-agent-run.sh --status <id>`. `RUNNING` with `phase=agent`, `quiet` below its limit and a rising `progress`, or with `phase=verify` and a fresh `heartbeat` (it checks the commit; the heartbeat keeps beating for up to `FREE_AGENT_VERIFY_MAX`, default 1 hour), means wait for another half hour (new timer); a stale `heartbeat`, or `quiet` at its limit, means the runner itself hangs: `TaskStop` it (its exit handler stops the agent and everything it started), then treat the item as `FAILED`.

   The runner tries the free models in order, failing over on its own, and then checks that the agent made exactly one commit directly on `START`, left no uncommitted or never-added files, touched nothing forbidden, wrote the report lines and no `Co-Authored-By`, and that `scripts/verify.sh` is green on the whole item. Read only its summary (under 10 lines), never the log unless the summary is unclear.

   | Runner result | What you do |
   | :--- | :--- |
   | `OK` (0) | Go to step 3. |
   | `BLOCKED` (10) | The agent stopped on purpose, its work is in the tree. Go to §2. If its reason says the plan contradicts the code or `CLAUDE.md`, or is wrong, tell the pickup worker the plan is advisory: it fixes the plan's mistake and records it under `Decisions:`. |
   | `FAILED` (11) | A check failed or the agent timed out. Run `scripts/free-agent-run.sh --ensure-idle` (must print `IDLE`) before touching the tree. Then §2. |
   | `LIMIT` (13) | No free model could finish (the runner already tried every one, and carried an unfinished task over to the next). (This is also the result when the item's 90 minutes ran out between two models; no model is blamed. If they run out in the middle of an attempt the runner reports `FAILED` "timed out" instead, with the agent and its tool commands already stopped.) First check whether the item's work is in the tree (`git status --porcelain` shows changes outside `docs/plans/`) or `HEAD` is not `START`: if so, the runner would refuse a re-run, so run `scripts/free-agent-run.sh --ensure-idle` (must print `IDLE`) and go straight to §2. If the tree is clean: wait, because limits recover. `sleep 1800` with `run_in_background`, delete the `bad-models` file, run the same command again. Do that at most twice per item, then §2. |
   | `STALE` (12) | Can't happen with a plan written moments ago. If it does, re-plan once, then §2. |
   | `BUSY` (14) | Another `verify.sh` run held the lock for 10 minutes, so the agent's commit is unchecked and must not reach `main`. Set the item aside: `git reset --soft START`, then `git stash push -u -m "free-agent-run <id>: unchecked, verify busy" -- <its files, never docs/plans/>`; mark it `failed`, list the stash on *Needs you*, skip its dependents. |
   | `REFUSED` (2) | A precondition is wrong. Fix the cause if it is yours, otherwise *Needs you*. Never route around it. |

3. **Code review.** Decide on review as batch-run §2 step 3 does (feature-development §6 skip rules; when in doubt, review). Launch the `reviewer` subagent (`model: "opus"`) with the item in the user's words, `git diff START..HEAD` and the path of the **progress file** `$(git rev-parse --git-dir)/free-agent/<id>.progress.md`, which it reads before the diff: it shows which tasks the agent ticked, every difference from the plan it declared and what it found along the way. Tell it to weigh those (a declared difference needs a good reason; an unticked task or a difference the diff shows but the file doesn't is a finding) and that the file's claims are the agent's own, to be checked against the diff. The product review and the live UI walk wait for §3. For an item that changes what a user sees or can do, add it to the ledger's UI list (id, `START`, plan path, its **Acceptance** section's headings).
4. **Fix by the free agent**, same session, at most **2 rounds**: write the reviewer's Critical and Important findings and the cheap Suggestions **word for word** to `$(git rev-parse --git-dir)/free-agent/<id>.findings.md`, then `scripts/free-agent-run.sh <id> --fix <that file>` (background, marker set). `OK` → have the reviewer (Opus) check only the fix diff. Anything else, or Critical/Important findings still open after round 2 → §2. Suggestions still open go in the commit report.
5. **Squash and land.** With no worker running: `git reset --soft START`, then commit once, in the background (`run_in_background`: the checks usually reuse the runner's green run, but may take minutes). Message: the free agent's message with the `Verification:` line rewritten to the truth (`live UI: pending end-of-run pass; review: <verdict, N findings fixed>; product: pending end-of-run pass`), `Decisions:` extended with what you or the reviewer settled, and the trailer lines `Agent: opencode (<model that finished it>)` and the exact `Co-Authored-By` line from this session's attribution reminder. Then move local `main` to this commit: `git merge-base --is-ancestor main HEAD && git branch -f main HEAD`. Never push.
6. **Ledger:** item → hash, models and failovers, review rounds and verdict, decisions. Next item.

## 2. Pickup: the free agent couldn't finish

Applies to a `BLOCKED` or `FAILED` item, a `LIMIT` that didn't recover, a fix that didn't land in 2 rounds, a Critical finding still open, and (tier 1 directly) every **keep** item. The work is in the tree or in the free agent's commit: never discard it. If the free agent had committed, run `git reset --soft START` first so its work is in the tree.

- **Tier 1, Sonnet.** One fresh `general-purpose` worker with `model: "sonnet"` and the marker set, using batch-run's worker prompt (§1) with the item being the plan (`docs/plans/<id>.md`, or the item text for a keep item, which has no plan: the worker explores as batch-run workers do), plus the free agent's stop reason or the open findings word for word and "Continue from the current tree". For a free item add the progress file path: "`<path>` lists the plan's tasks; the ticked ones are done (check them against `git diff` once, don't redo them), continue at the first unticked task, and read its differences and finds before deciding anything." The worker reads far less than the whole diff this way. It leaves the work uncommitted. Mark the item `pickup-sonnet`.
- **Tier 2, Opus.** If the Sonnet worker reports FAILED: one fresh worker with `model: "opus"`, same prompt plus the Sonnet worker's failure report, as batch-run §2 step 1 describes. Mark `pickup-opus`.
- Then review it as batch-run §2 steps 2, 3 and 5 say, plus the reviewer half of step 4 (reviewer on Opus; the worker applies the findings; no per-item product review, that is §3 here) and let the worker commit with the exact trailer. Land it on main with `git merge-base --is-ancestor main HEAD && git branch -f main HEAD` only. It joins the UI list for the end-of-run pass if users see a change.
- **Both tiers fail:** set it aside as batch-run §3 describes (`git stash push -u -m "free-agent-run <id>: <reason>" -- <its files>`), mark `failed`, list the stash and any dev-DB migration it applied on *Needs you*, and skip its dependents.
- **Same failure on two items in a row** (the environment, the gates, Docker): stop the run and report. Don't burn the queue.

## 3. End-of-run pass (the checks that need every item at once)

After the last item. Product review and the live UI walk judge what a user sees, which is easier to judge across items, and they cost one browser session and one context load instead of one per item.

1. **Product review.** One `product-owner` subagent (`model: "opus"`) over `RUN_START..HEAD` with every UI item's statement in the user's words, in the same message as the next step.
2. **Live UI walk.** One `general-purpose` agent (`model: "sonnet"`) that follows each UI item's **Acceptance** section in the running app with the Playwright MCP, as feature-development §5 describes (it starts the dev server if needed and stops it and closes the browser at the end), and replies in at most 15 lines: per item what it walked and what was wrong. It edits nothing.
3. **Fix round, at most one.** For each item with Important findings or walk failures, write a findings file. A free item (it has a recorded session) goes to `scripts/free-agent-run.sh <id> --fix <file>`; a keep or pickup item has no session and no plan, so a Sonnet worker (batch-run's worker prompt, the findings word for word) fixes it and commits. A free agent's fix lands as its own follow-up commit with its own report lines and no attribution, so add them: `git commit --amend` with the same message plus the `Agent: opencode (<model>)` and `Co-Authored-By` trailer lines. Pass the fix through the code review as in §1 step 3 only if it is non-trivial, then `git merge-base --is-ancestor main HEAD && git branch -f main HEAD`. Whatever is still wrong, and every RETHINK verdict or question for the owner, goes on *Needs you*. A RETHINK never reverts anything on its own.
4. **Full suite once:** set the marker, `scripts/verify.sh --full` in the background (about 10 minutes), clear the marker, read only its tail. A failure caused by this run's commits goes on *Needs you* with the commit hash.

## 4. Close

1. `graphify update .`
2. `git switch main` (it points at the same commit as the run's branch). Then restore the user's stash: find it with `git stash list | grep -F "free-agent-run keep <run token>"`, compare its files (`git stash show --include-untracked --name-only stash@{N}`) with `git diff --name-only RUN_START..HEAD`; no overlap → `git stash pop --index stash@{N}` and check `git status --short` shows the user's files again; overlap or a conflict → leave the stash, put its name and the overlapping files on *Needs you*. Never `stash drop`. Then `git branch -d free/<run token>`, which only succeeds if it is merged.
3. Delete the plan files this run created (`docs/plans/<id>.md` for each item, untracked) and the ledger, unless something is parked or failed (keep it then).
4. Run `scripts/free-agent-run.sh --ensure-idle` (must print `IDLE`; it also stops the OpenCode background service). Check nothing else is left running (`ps`: test runs, dev servers, browsers), the marker is cleared, and `git status --short` shows only the user's own files. Stop what you started (CLAUDE.md §1a), and `docker compose stop` only if the containers were down when you began.
5. **Final reply** per CLAUDE.md §4a.10:
   - What shipped per item in the user's terms, with commit hashes; local `main` holds it all and **nothing was pushed**: the user pushes with `git push`.
   - Which items the free agent finished alone, which needed a Sonnet or Opus pickup, and which models it ran on, including failovers. This is the success rate that shows whether the free agent saves money.
   - Verification (the full suite), review outcome per item, the end-of-run product review and UI walk.
   - Decisions made without asking.
   - **Needs you:** parked or failed items with stash names and any dev-DB migrations, open findings, product questions, items you couldn't dispatch and why.
