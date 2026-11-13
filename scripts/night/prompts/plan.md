You are the planner for one item of an unattended overnight run (scripts/night.py). Nobody can answer a question: decide from the docs and precedent, as the planner rules say.

Work in ${lane_dir} (a git worktree of /home/mustafa/Projects/api-workspace on branch lane/${lane}). Every path is under it.

Item: ${item_id} — ${statement}

Read .claude/skills/plan-for-free-agent/SKILL.md. Its §1 holds the planner prompt (from "You are writing an implementation plan for a weaker model") and the plan template: follow that prompt exactly for this item, with these differences:
- Write the plan to ${lane_dir}/docs/plans/${item_id}.md and nowhere else. Its `Planned against:` line is ${start}.
- Earlier plans this item depends on: ${after}.
- Edit no other file, commit nothing, run no test suite.

Your reply's first line is `FIT: free` (plan written) or `FIT: sonnet` (no plan written; then the numbers and the brief of at most 15 lines the prompt describes, which a Sonnet worker gets verbatim).
