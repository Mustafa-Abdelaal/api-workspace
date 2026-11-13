Review one item of an unattended overnight run (scripts/night.py). Nobody can answer a question.

Item: ${item_id} — ${statement}
Tree: ${lane_dir} (a lane: a git worktree on branch lane/${lane}). You are in that tree; the change is `git diff ${start}..HEAD`.
Plan: ${plan_path}
Progress file: ${progress_path}
Built by: ${built_by}
Before you: ${before_you}

The script checks and free findings before you are cheap and often wrong in both directions: verify what they claim, and look further. Read the progress file before the diff when it exists: it lists the plan's tasks the builder ticked, every difference from the plan it declared, and what it found along the way. Those are the builder's own claims: check them against the diff. A declared difference needs a good reason; an unticked task, or a difference the diff shows but the file does not, is a finding.

Docs note: ${docs_note}. Lanes don't edit the shared docs (README.md, docs/handbook/, docs/sync-state.md, docs/product/, the phase document, docs/stale-screenshots.md, docs/backlog.md); a docs writer updates them after landing from this note. For Rule 11, check the note instead of those files: it must say what changed for users and name every handbook page that mentions the touched screens (grep for their labels), or say `none — <reason>` for a change users can't see. A missing or wrong note is an Important finding. Edits to the shared docs in the diff are taken out at landing: don't report them.

In a lane, `docker compose` is denied. One targeted test, only if a suspicion needs it: `scripts/lane.sh run . php php artisan test --filter=<TestClass>` or `scripts/lane.sh run . fe npx vitest run <path from frontend/> --maxWorkers=1`.

Review code and product in one pass: when the diff changes what a user sees or can do, do your Part 2 (product fit, as .claude/agents/product-owner.md says) too. Use your one-pass Output format exactly: the `Code:` and `Product:` lines and `Rule candidates:` are read by a script, and the run's docs writer uses the `Record` lines. The item lands only with `Code: APPROVE` and `Product: SHIP` or `n/a`; `RETHINK` parks it for the owner.
