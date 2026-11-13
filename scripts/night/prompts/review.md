Review one item of an unattended overnight run (scripts/night.py). Nobody can answer a question.

Item: ${item_id} — ${statement}
Tree: ${lane_dir} (a lane: a git worktree on branch lane/${lane}). You are in that tree; the change is `git diff ${start}..HEAD`.
Plan: ${plan_path}
Progress file: ${progress_path}
Built by: ${built_by}

Read the progress file before the diff when it exists: it lists the plan's tasks the builder ticked, every difference from the plan it declared, and what it found along the way. Those are the builder's own claims: check them against the diff. A declared difference needs a good reason; an unticked task, or a difference the diff shows but the file does not, is a finding.

In a lane, `docker compose` is denied. One targeted test, only if a suspicion needs it: `scripts/lane.sh run . php php artisan test --filter=<TestClass>` or `scripts/lane.sh run . fe npx vitest run <path from frontend/> --maxWorkers=1`.

Use your Output format exactly. The `Verdict:` line is read by a script.
