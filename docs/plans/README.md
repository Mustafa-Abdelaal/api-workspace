# Implementation plans for the free agent

Plans written by a stronger model so a free, weaker OpenCode model can implement a backlog item alone. Nothing here is a product document: a plan lives until its item is merged, then it is deleted.

| File | What it is | Who writes it | Who may edit it |
| :--- | :--- | :--- | :--- |
| `<id>.md` | One implementation plan | The `plan-for-free-agent` skill (Opus) | Nobody once written. The implementing agent never edits plans; a wrong plan is re-planned or picked up by a stronger model. |
| `free-models.txt` | The free models the runner tries, in order. Only ids ending in `-free` or `:free` are ever used | The owner | The owner |
| `queue.md` | Run order for the standalone `/plan-for-free-agent` flow: `id \| size \| UI yes/no \| depends on \| free`, or `id \| keep \| reason` | The same skill | The skill |
| `AGENT.md` | The one-page operating card the implementing agent reads first | Maintained by hand | The owner |

## How the pieces fit

The normal way to run it is `/batch-run --free <items>` (the `free-agent-run` skill):

1. **Per item:** an Opus planner writes the plan right before it is built (an untracked file, deleted when the run closes), then `scripts/free-agent-run.sh <id>` runs a free OpenCode model. The runner fails over down `free-models.txt` on limits, network errors and silent starts, even mid-task, and then checks the result mechanically: one commit directly on the start commit, nothing forbidden touched, report lines present, no Claude attribution, `verify.sh` green on the whole item.
2. **Code review per item:** Opus reviews it and findings go back to the same agent session (one full review, then one narrow review of the fix only; the budget is in `batch-run` §2 step 5).
3. **Landing:** the verified commit goes to local `main` (`git branch -f main HEAD`). **Nothing is ever pushed**: the owner pushes. Pushing `main` triggers the production deploy.
4. **When the free agent can't finish:** a Sonnet worker picks the item up, then an Opus worker. Auth, tenancy, proxy, credential, shared-migration and public-contract items go straight to a Sonnet worker.
5. **At the end of the run:** one product review (Opus) and one live UI walk (Sonnet) cover every user-visible item, followed by one fix round and the full verification suite.

`/plan-for-free-agent <N>` writes plans ahead of time into `queue.md`; `/free-agent-run` can then run them.

## Watching, stopping and the progress file

- The runner watches the agent itself: a model with no sign of life (no output, no tree or progress-file change, no tool command still running) for 10 minutes (4 when the last thing the log printed is a provider error) is stopped and the next model resumes from the progress file. Every model together gets 90 minutes per item for the agent phase; the runner's own checks (`verify.sh`) come on top, and `--status` shows `phase=verify` with a fresh heartbeat while they run. OpenCode runs with a private server, so nothing of it outlives the run and the background service is never started.
- `scripts/free-agent-run.sh --status [<id>]` says whether a run is alive, how long it has been quiet, whether a test run is going, how many tasks are ticked and its last action. `scripts/free-agent-run.sh --ensure-idle` stops leftover OpenCode runs and the background service and must print `IDLE` before anyone touches the working tree. It stops every `opencode run` and the background service an open OpenCode window uses, and a runner refuses to start while any is up: close your own OpenCode window before an unattended run.
- The **progress file** (`.git/free-agent/<id>.progress.md`, never committed) turns the plan's Steps into tick boxes. The agent ticks each task as it finishes, records every difference from the plan and what it found; a resumed run, a pickup worker and the reviewer all start from it.

## Plan header lines the runner reads

```
Planned against: <short commit hash>
Touches: <comma-separated paths or directories>
```

If a path under `Touches:` changed between `Planned against:` and the commit the run's `free/*` branch was cut from, the runner refuses the plan as stale, so re-plan after merging other work. Commits the run made itself are never stale; the runner's summary lists the ones that touched the plan's files. Untracked files under `docs/plans/` (the next item's plan, written while this one runs) are ignored by every check.

A plan goes to the free agent only within its size cap (at most 8 code files, 12 tasks, about 400 added code lines, no more than a ~10-line edit to a code file over 800 lines; see `plan-for-free-agent` §0); anything bigger goes straight to a Sonnet worker.

## Guard rails shared by every tool

- `.githooks/pre-commit` and `.githooks/commit-msg` apply to any committer. For OpenCode they also reject changes to plans, `scripts/`, hooks, CI, agent config, constraint docs and `.env` files, and require the report lines, because the runner exports `POSTBOY_AGENT` (verified: it reaches the agent's shell in service mode).
- `.claude/hooks/guard.sh` is the command guard. Claude Code runs it as a hook; OpenCode runs it through `.opencode/plugins/guard.js`, which blocks instead of asking because an unattended run has nobody to answer.
- `opencode.json` loads `CLAUDE.md`, `frontend/CLAUDE.md` and `backend/CLAUDE.md` into the agent's context and denies `git push` and `git tag`.
