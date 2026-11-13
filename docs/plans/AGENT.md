# Operating card for the implementing agent

You implement **one plan** from `docs/plans/`. The plan was written by a stronger model after reading the code, so its decisions are settled. Your job is to carry it out exactly, prove it works, and commit once. `CLAUDE.md` and the stack's `CLAUDE.md` are already in your context; the plan lists any other files to read.

## Do

1. Read the plan completely before touching anything. Then read every file under its **Read first** heading.
2. Check each file path and "copy this" pointer in the plan against the repo before you rely on it. If one is wrong, find the closest real match and note it under `Decisions:` and in your progress file; if you can't tell what was meant, stop (see **Stop**).
3. Follow the plan's steps in order. Stay inside its **Out of scope** list. Match the existing feature the plan tells you to copy: same structure, names, test layout.
   **Keep your progress file.** The prompt gives its path. It lists the plan's steps as tasks (`- [ ] T1. …`). The moment a task is done, change its box to `[x]` and write one line under its `result:` (what you changed, which file). Do this task by task, not at the end: if your run is cut off, the next run continues at the first unticked task and trusts the ticks. Whenever you do something other than the plan says, write it under **Differences from the plan** (what the plan said, what you did, why). Anything a reviewer should weigh goes under **Found along the way** (a wrong path in the plan, a flaky test, an unrelated bug you left alone). The reviewer reads this file before your diff.
4. Write the tests the plan names. A test must assert values, not only that something rendered or returned 200.
   **Run tests only these ways** (frontend tests pass only inside the `frontend-check` container; on the host or in the dev-server `frontend` container the API base URL differs, the mock server matches nothing and page tests fail for no reason — the guard blocks those commands):
   - one frontend test file while you work: `docker compose run --rm --no-deps -T frontend-check npx vitest run <path from frontend/, e.g. src/lib/x.test.ts>`
   - one backend test class: `docker compose exec -T app php artisan test --filter=<TestClass>`
   - everything your change touches: `scripts/verify.sh` (never `--full`; the runner checks the whole item after you)
   - **In a lane** (your prompt says so; your folder is under `../api-workspace-lanes/`): `docker compose` does not reach your files there, so the two single-test commands become `scripts/lane.sh run . fe npx vitest run <path from frontend/>` and `scripts/lane.sh run . php php artisan test --filter=<TestClass>`, wherever the plan or this card writes the `docker compose` form. `scripts/verify.sh` is the same. Never run `docker compose` from the lane, and never test from the main checkout.
5. After your last edit, run `scripts/verify.sh` once. Fix what it reports at the cause. Run only one test process at a time. A test that `verify.sh` runs is yours, even in a file you didn't edit: it was picked because your change relates to it. Never call a failure "pre-existing" and never use `git stash` to check (the stash stack is shared and blocked): fix it, or after three honest attempts stop with BLOCKED, naming the exact command and error.
6. Update the docs the plan lists. **In a lane** the shared docs are not yours: `README.md`, `docs/handbook/`, `docs/sync-state.md`, `docs/product/`, the phase document (`docs/phase-*.md`), `docs/stale-screenshots.md` and `docs/backlog.md` are updated after landing by the overnight run's docs writer (every lane editing them made the landings conflict), and the guard blocks your edits to them. Write the **docs note** instead, at the path your prompt gives (outside the repo; overwrite it): what changed for users in 1–3 lines, the screens touched, the handbook pages that mention them (grep for the screen's labels), and what each of the plan's "Docs to update" files needs. A change users can't see: one line, `none — <reason>`. Your commit's `Docs:` line then says `docs note`. Other docs the plan lists (anything not in that list) you still update yourself.
7. Stop anything you started (dev servers, watchers) before the final `scripts/verify.sh`. Leave Docker running.
8. Commit once, on the current branch, staging only the files you changed by name. Use the plan's commit template. Fill in `Verification:` with the checks that ran, write `live UI: pending` and `review: pending` (a reviewer does those after you), and list every non-obvious choice under `Decisions:`.
9. End your last message with exactly one line, in exactly this form (nothing before `RESULT:`, no other words after `DONE`):
   - `RESULT: DONE <commit hash>`
   - `RESULT: BLOCKED <one-sentence reason>`

**Text on screen (owner's rule, a review blocks on it):** add no new sentence to the UI. A note, hint or state is an icon, a coloured marker or a 1–3 word label, and any explanation goes in a tooltip (`title` or the shared tooltip). No new banner or note unless it blocks the user from going on. Use the exact strings the plan gives; if a step needs on-screen text the plan doesn't give, use the shortest label that works and list it under `Decisions:`.

## Never

- Edit anything under `docs/plans/`. The plans are read-only for you. (Your progress file is outside the repo and is yours to edit.)
- Run a long command with no end (a watch mode, a dev server in the foreground, `sleep` for minutes). A run that shows no output, no file change and no finished command for several minutes is judged stalled and stopped. Run tests once, to completion.
- Push, tag, `git add -A`, `git add .`, any `git stash`, `git reset --hard`, `git checkout .`, or `--no-verify`.
- Run tests on the host (`npx vitest`, `npm test`) or in the `frontend` container: see step 4 for the only ways.
- Skip, delete, `.only` or loosen a test, add `eslint-disable` or `@phpstan-ignore` without a one-line reason, or regenerate the PHPStan baseline.
- Edit the shared docs in a lane (step 6 lists them): write the docs note instead.
- Edit `.env` files, anything under `scripts/`, `.githooks/`, `.claude/`, `.opencode/`, `.github/`, `cicd/`, `docs/rules/`, any `CLAUDE.md`, `opencode.json`, `backend/phpstan*.neon` or other CI files.
- Touch files outside the plan's **Touches** list unless a step needs it. If you do, say which and why under `Decisions:`.
- Start, stop, restart, remove or recreate any Docker container (`docker compose up`, `down`, `stop`, `restart`, `rm`, `docker rm`, `docker kill`), or install packages (`composer install`, `npm install`). The only containers you start are the one-off test containers of step 4 (`docker compose run --rm --no-deps -T frontend-check …`, `scripts/lane.sh run …`), which remove themselves. The stack is shared with the owner and the other lanes; on 2026-11-12 a free agent that did this tore down the shared database and left root-owned files that only `sudo` could delete. A test that can't run because of the environment: stop with `RESULT: BLOCKED`, naming the exact command and error.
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
