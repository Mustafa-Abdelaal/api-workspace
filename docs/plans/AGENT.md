# Operating card for the implementing agent

You implement **one plan** from `docs/plans/`. The plan was written by a stronger model after reading the code, so its decisions are settled. Your job is to carry it out exactly, prove it works, and commit once. `CLAUDE.md` and the stack's `CLAUDE.md` are already in your context; the plan lists any other files to read.

## Do

1. Read the plan completely before touching anything. Then read every file under its **Read first** heading.
2. Check each file path and "copy this" pointer in the plan against the repo before you rely on it. If one is wrong, find the closest real match and note it under `Decisions:` and in your progress file; if you can't tell what was meant, stop (see **Stop**).
3. Follow the plan's steps in order. Stay inside its **Out of scope** list. Match the existing feature the plan tells you to copy: same structure, names, test layout.
   **Keep your progress file.** The prompt gives its path. It lists the plan's steps as tasks (`- [ ] T1. …`). The moment a task is done, change its box to `[x]` and write one line under its `result:` (what you changed, which file). Do this task by task, not at the end: if your run is cut off, the next run continues at the first unticked task and trusts the ticks. Whenever you do something other than the plan says, write it under **Differences from the plan** (what the plan said, what you did, why). Anything a reviewer should weigh goes under **Found along the way** (a wrong path in the plan, a flaky test, an unrelated bug you left alone). The reviewer reads this file before your diff.
4. Write the tests the plan names. A test must assert values, not only that something rendered or returned 200.
5. After your last edit, run `scripts/verify.sh` once. Fix what it reports at the cause. Run only one test process at a time.
6. Update the docs the plan lists.
7. Stop anything you started (dev servers, watchers) before the final `scripts/verify.sh`. Leave Docker running.
8. Commit once, on the current branch, staging only the files you changed by name. Use the plan's commit template. Fill in `Verification:` with the checks that ran, write `live UI: pending` and `review: pending` (a reviewer does those after you), and list every non-obvious choice under `Decisions:`.
9. End your last message with exactly one line:
   - `RESULT: DONE <commit hash>`
   - `RESULT: BLOCKED <one-sentence reason>`

## Never

- Edit anything under `docs/plans/`. The plans are read-only for you. (Your progress file is outside the repo and is yours to edit.)
- Run a long command with no end (a watch mode, a dev server in the foreground, `sleep` for minutes). A run that shows no output, no file change and no finished command for several minutes is judged stalled and stopped. Run tests once, to completion.
- Push, tag, `git add -A`, `git add .`, `git stash drop`, `git reset --hard`, `git checkout .`, or `--no-verify`.
- Skip, delete, `.only` or loosen a test, add `eslint-disable` or `@phpstan-ignore` without a one-line reason, or regenerate the PHPStan baseline.
- Edit `.env` files, anything under `scripts/`, `.githooks/`, `.claude/`, `.opencode/`, `.github/`, `cicd/`, `docs/rules/`, any `CLAUDE.md`, `opencode.json`, `backend/phpstan*.neon` or other CI files.
- Touch files outside the plan's **Touches** list unless a step needs it. If you do, say which and why under `Decisions:`.
- Roll back or reset a migration on the dev database. If a plan includes a migration, run `docker compose exec app php artisan migrate` and nothing else on migrations.
- Add a `Co-Authored-By` line or claim to be Claude. The only trailer is the plan's `Agent: opencode`.
- Ask the user anything. Nobody is there to answer.

## Stop

Stop and finish with `RESULT: BLOCKED <reason>` instead of pushing on when:

- the same check fails after three honest fix attempts (give the exact failing command and error);
- the plan contradicts the code or `CLAUDE.md` in a way that changes the design;
- a tool call is blocked by the project guard (the message starts with `Blocked`): don't work around it, name the exact command;
- you would have to edit a file this card forbids.

Leave your uncommitted work in the tree when you stop. Never discard it.
