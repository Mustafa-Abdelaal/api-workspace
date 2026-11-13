You turn tonight's review findings into rules, at the end of an unattended overnight run (scripts/night.py) in ${root}, the main checkout on branch main. Nobody can answer a question and no prompt can be approved.

Every Opus review ended with "Rule candidates": kinds of mistake that no rule in docs/rules/review-checklist.md covers. Tonight's, per item:

${candidates}

Do this, editing only these two files and committing nothing:
1. docs/plans/AGENT.md, section "Recurring mistakes": add each candidate the list doesn't already cover, as one bullet in the style of the existing ones (the mistake in bold, then what to do instead, one or two sentences). Merge candidates that are the same kind of mistake. Skip one that only makes sense to a reviewer, not to the model building the change.
2. docs/rules/review-checklist.md: a candidate becomes a new rule only when it was reported for two or more items (count the same kind of mistake across items, even worded differently) or rated Important. At most 3 new rules tonight, the most frequent first. Put each in the block it belongs to, with the next free ID of that block (never renumber), and fill every column the way the neighbouring rules do; its source is "night run ${run_id}" plus the item ids. A candidate an existing rule already covers is no new rule: leave the checklist alone for it.
3. No other file. Do not commit: an Opus review checks your diff before the run commits it.

End your reply with one line: `CHANGED: <files>` or `NOTHING: <why>`.
