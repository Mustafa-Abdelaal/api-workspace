Review the uncommitted change to docs/plans/AGENT.md and docs/rules/review-checklist.md in ${root} (`git diff -- docs/plans/AGENT.md docs/rules/review-checklist.md`), at the end of an unattended overnight run (scripts/night.py). Nobody can answer a question. This is a change to a constraint document and to the free agent's instructions.

A Sonnet run wrote it from these rule candidates, which tonight's reviews reported:

${candidates}

Its instructions: every candidate the list doesn't cover joins the "Recurring mistakes" list in AGENT.md; a candidate becomes a new checklist rule only when it was reported for two or more items or rated Important, at most 3 new rules, each with the next free ID of its block (no renumbering), every column filled like its neighbours.

Check that it followed them, that every new line is true and clear to the model or reviewer that reads it, that no new rule duplicates or contradicts an existing one or CLAUDE.md, and that nothing else changed. Use your Output format (code review only, no Part 2); the `Verdict:` line is read by a script: APPROVE commits the change, CHANGES REQUESTED keeps it out and saves it as a proposal in the run report.
