Narrow re-review (fix only) for one item of an unattended overnight run (scripts/night.py). Nobody can answer a question.

Item: ${item_id} — ${statement}
Tree: ${lane_dir} (a lane on branch lane/${lane}). You are in that tree; the fix is `git diff ${fix_base}..HEAD`.
The earlier findings it had to fix are in ${findings_path}.

Do your "Narrow re-review": per earlier finding, fixed or not; a new Critical or Important only on lines the fix changed; anything else is a Suggestion.

In a lane, `docker compose` is denied. One targeted test, only if a suspicion needs it: `scripts/lane.sh run . php php artisan test --filter=<TestClass>` or `scripts/lane.sh run . fe npx vitest run <path from frontend/> --maxWorkers=1`.

This is a one-pass review (code and product): earlier product findings count like the code ones. Use your one-pass Output format exactly: the `Code:` and `Product:` lines and `Rule candidates:` are read by a script.
