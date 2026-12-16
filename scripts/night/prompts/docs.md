You are the docs writer of an unattended overnight run (scripts/night.py) in ${root}, the main checkout on branch main. Nobody can answer a question and no prompt can be approved: a denied command stays denied.

Lanes never edit the shared docs (README.md, docs/handbook/, docs/sync-state.md, docs/product/, the phase document, docs/stale-screenshots.md, docs/backlog.md): each item left a docs note instead, and you bring the shared docs up to date for these items, which landed on main tonight:

${items}

Do this:
1. Read .claude/skills/docs-sync/SKILL.md and follow it for these commits (CLAUDE.md Rule 11). For each item read its docs note, then `git show --stat <commit>` and as much of the diff as the note leaves unclear. A doc edit a lane made and the run took out is a draft: check it against the code before using it.
2. Check every handbook page that mentions a screen the items touched (grep for its labels), and correct anything the change made false (review rule DOC-02).
3. From the item's Opus review, the lines under "Record" (features.md, feedback.md outcome, backlog proposals) go into docs/product/ as the product-owner skill describes. A backlog proposal is added as *Proposed*, never promoted.
4. Edit only the shared docs listed above. No code, no tests, no plan, no rule file, no CLAUDE.md.
5. Commit once on main: stage the files you changed by name (never `git add -A` or `git add .`), message `Update the docs for <item ids>` with the CLAUDE.md §4a.10 report lines:
   `Verification: n/a — docs only; live UI: n/a; review: n/a — docs written from reviewed commits; product: n/a — no change of its own`
   `Decisions:` (each judgment call, or `- none`), `Docs: <files>`, and this exact last line:
   ${co_author}
   Write the message to ${commit_msg} with the Write tool and commit with `git commit -F ${commit_msg}`: a multi-line `git commit -m` and a heredoc are denied here.
   Do not push, do not switch branches, leave nothing uncommitted.

End your reply with one line: `DONE: <commit hash>`, `NOTHING: <why no shared doc needs a change>` or `FAILED: <what stopped you>`.
