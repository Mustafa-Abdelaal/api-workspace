# Implementation plans for the free agent

Plans written by a stronger model so a free, weaker OpenCode model can implement a backlog item alone. Nothing here is a product document: a plan lives until its item is merged, then it is deleted.

| File | What it is | Who writes it | Who may edit it |
| :--- | :--- | :--- | :--- |
| `<id>.md` | One implementation plan | The `plan-for-free-agent` skill (Opus) | Nobody once written. The implementing agent never edits plans; a wrong plan is re-planned. |
| `queue.md` | Run order, one line per item: `id \| size \| UI yes/no \| depends on \| free`, or `id \| keep \| reason` for items kept with the paid models | The same skill | The skill, on re-planning |
| `AGENT.md` | The one-page operating card the implementing agent reads first | Maintained by hand | The owner |

## How the pieces fit

1. `/plan-for-free-agent <N>` writes the plans and `queue.md`, and commits them.
2. `/free-agent-run` takes the queue one item at a time on a `free/*` branch. For each item `scripts/free-agent-run.sh <id>` runs the OpenCode agent, then checks its work mechanically (one commit, verification green, no forbidden files touched, report lines present).
3. After each item, the stronger models review it, a live UI walk checks the plan's **Acceptance** section, and any findings go back to the free agent as a findings file. Items that stay red go to an Opus worker.
4. The owner merges and pushes the `free/*` branch. The agent never pushes.

## Plan header lines the runner reads

```
Planned against: <short commit hash>
Touches: <comma-separated paths or directories>
```

If a path under `Touches:` changed between `Planned against:` and `HEAD`, the runner refuses the plan as stale, so re-plan after merging other work.

## Guard rails shared by every tool

- `.githooks/pre-commit` and `.githooks/commit-msg` apply to any committer. For OpenCode they also reject changes to plans, `scripts/`, hooks, CI, agent config, constraint docs and `.env` files, and require the report lines, because the runner exports `POSTBOY_AGENT` (verified: it reaches the agent's shell in service mode).
- `.claude/hooks/guard.sh` is the command guard. Claude Code runs it as a hook; OpenCode runs it through `.opencode/plugins/guard.js`, which blocks instead of asking because an unattended run has nobody to answer.
- `opencode.json` loads `CLAUDE.md`, `frontend/CLAUDE.md` and `backend/CLAUDE.md` into the agent's context and denies `git push` and `git tag`.
