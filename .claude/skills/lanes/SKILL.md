---
name: lanes
description: Run several implementation slices at once, each in its own git worktree ("lane") on its own branch with one agent, sharing the one Docker stack, and land them one by one on local main (never pushed). Use when a coordinator (batch-run, free-agent-run) has two or more queued items that touch disjoint files and wants them built in parallel; scripts/lane.sh does the mechanics.
argument-hint: "<items that can run side by side>"
---

# Skill: lanes

A **lane** is a git worktree at `../<repo>-lanes/<id>` on branch `lane/<id>`, cut from local `main` (or another local branch, the lane's *base*). One agent works in one lane. When it is done the coordinator **lands** the lane: the base branch is fast-forwarded to it. Nothing is pushed.

All lanes share the running Docker stack (the main checkout's `docker compose up -d`). `scripts/verify.sh`, run inside a lane (by hand, by the pre-commit hook, by `scripts/lane.sh verify`), checks **the lane's own files**, not the main checkout the stack bind-mounts:

- PHP (Pint, PHPStan, PHPUnit) runs in a one-off container of the `api-workspace-app` image with the lane's `backend/` mounted, the main checkout's `backend/vendor` mounted read-only, the main checkout's `backend/.env` as its environment, and the lane's **own test database** `api_workspace_test_<lane>` in the shared MySQL (created on demand; `DB_URL` points PHPUnit at it, so `tests/bootstrap.php` stays untouched).
- ESLint, `tsc -b` and Vitest run in a one-off container of the `api-workspace-frontend` image with the lane mounted at `/workspace` and the stack's two `node_modules` volumes mounted **read-only** (tsc's build info and Vite's caches go to throwaway tmpfs).
- Each lane has its own verify lock and its own record of green runs (both live in the lane's git dir), so a green run in one lane never counts for another. Vitest has no shared slot: `verify.sh`'s memory gate starts it when, after 2 GB kept free, the host has room for at least one worker, and sizes the run to that room (runs that started in the last 90 seconds count at their planned size, since free memory doesn't show them yet; the records live in `.git/verify-vitest/`). Several trees run Vitest at once whenever memory allows.

The dev database, the main checkout's test database `api_workspace_test` and the main checkout's files are never touched by a lane's checks.

No PHP, Composer or Node tool in a lane runs on the host (`scripts/verify.sh` and git do): one test or command goes through `scripts/lane.sh run . php <command>` or `scripts/lane.sh run . fe <command>`, and the guard denies host PHP, Composer and Node commands (`docs/rules/testing.md` "Where Tests Run").

## Commands

```bash
scripts/lane.sh doctor                 # Docker, MySQL, images, volumes, free memory and how many lanes fit now
scripts/lane.sh new <id> [base]        # worktree + branch lane/<id> from base (main), env files, test DB
scripts/lane.sh verify <id> [--fix …]  # verify.sh in the lane (same flags as verify.sh)
scripts/lane.sh land <id>              # fast-forward base to the lane; rebases + re-checks first if base moved
scripts/lane.sh rm <id>                # worktree, branch (only if landed), the lane's test DB
scripts/lane.sh status                 # every lane: ahead/behind its base, uncommitted files, test DB
scripts/lane.sh prune                  # drop test DBs and lane settings whose worktree is gone
scripts/lane.sh run <id> php|fe <cmd>  # one command in the lane's containers, e.g. fe npx vitest run <file>
```

Both lane containers run as the owner's user (`--user`), never root, so everything a lane's checks write can be deleted without `sudo`. If a lane still holds root-owned files (an agent started its own container as root), `rm` moves the folder aside to `../<repo>-lanes/.removed-<id>-<time>`, finishes the cleanup and prints the one `sudo rm -rf` command for the owner; the script never runs `sudo` itself.

Lane ids: 1–31 lower-case letters, digits, dashes (`a`, `b`, `item-12`).

## How many lanes

**As many as `scripts/lane.sh doctor` says fit right now, at most 6; at most 4 until the first test night has measured the real cost per lane** (`docs/plans/overnight-v2.md` §9). Measured on this machine (8 cores, 15 GB, the stack up at about 1 GB): see "Memory" below. The agents themselves (a Claude session or an OpenCode run, about 0.5–0.8 GB each) count too. CPU, not memory, is what makes a third lane slow: 8 cores shared by Vitest's workers, two `tsc` runs and two PHP suites means each check runs longer, and the slowest page tests sit near their 15 s timeout under load (see the memory note on slow tests). If a lane's Vitest run times out while others run, rerun that lane's verify alone before calling it a failure.

## Which items may run side by side

Lanes merge by fast-forward, one at a time; a later lane is rebased onto what landed before it. That only works without a fight when the lanes touch **different files**. Before dispatching:

1. List each item's files (its plan's `Touches:` line, or the worker's own estimate of the files it will change). Two items go in parallel lanes only if those lists are **disjoint**.
2. **Always serialize** (one lane, or the main checkout, one after another) items that touch the hot files many features edit:
   - `frontend/src/features/request/components/RequestPanel.tsx`, `ResponseBodyView*`, `ResponsePanel*`, `BodyEditor.tsx`, `VariableInput.tsx`
   - `frontend/src/lib/store.ts`, `frontend/src/types/*.ts`, `frontend/src/test/handlers*` (MSW defaults every test uses), `frontend/src/test/setup.ts`
   - `backend/routes/api.php`, anything under `backend/database/migrations/` (two lanes adding migrations race for the same dev DB)
   - the shared docs every slice updates (`README.md`, `docs/handbook/`, `docs/sync-state.md`, `docs/product/`, the phase document, `docs/stale-screenshots.md`, `docs/backlog.md`) are never edited in a lane: the OpenCode guard blocks them for the free agent, which writes a docs note at `.git/free-agent/lanes/<id>/<id>.docs-note.md` instead (`docs/plans/AGENT.md` step 6). A Claude worker cannot write there (Claude Code refuses every write under `.git/` as a "sensitive file"): tell it to write the note at `<lanes dir>/.docs-notes/<id>.docs-note.md` (next to the lanes, outside `.git`), or to put it at the end of its reply under a `Docs note` heading; in an overnight run `scripts/night.py` copies it to the runner's path. The **coordinator** updates those docs on `main` after landing, from the notes (in an overnight run, `scripts/night.py`'s docs writer does it).
3. **Never in a lane:** dependency changes (`composer.json/lock`, `package.json`, `package-lock.json`): the lanes share the main checkout's installed packages, and `verify.sh` refuses a lane whose lock file differs. Do those in the main checkout, alone, and start lanes after they land. Also never in a lane: migrations that must be applied to the dev DB to be tried live, and anything that needs the Playwright browser (one browser, one dev server, both on the main checkout).
4. Items with `Depends on:` run after what they depend on has **landed**, in a lane cut afterwards.

## The loop (coordinator)

1. `scripts/lane.sh doctor` must pass. Note the lane count it prints. The main checkout stays on `main`, clean (stash the owner's work first, as batch-run §1 says): it is where lanes land.
2. Pick up to that many items whose files are disjoint (above). For each: `scripts/lane.sh new <id>`.
3. Dispatch one worker per lane **in the same message**, each with `run_in_background`. The worker prompt is batch-run's, plus:
   - "Work only in `<lane dir>`: `cd` there first, every path is under it. Never edit the main checkout or another lane. Run `scripts/verify.sh --fix` in the lane (it checks this lane's files). For one test while you work: `scripts/lane.sh run . php php artisan test --filter=<TestClass>` or `scripts/lane.sh run . fe npx vitest run <path from frontend/>`; do not run `scripts/lane.sh` otherwise. Never run `docker compose` from the lane (it reaches no stack there) and never test from the main checkout. Commit on branch `lane/<id>` (the hooks run as usual). Do not push, do not land."
   - CLAUDE.md §1a's stop-what-you-start rule, restated.
   - A free item instead runs the free agent in the lane: `cd <lane dir> && FREE_AGENT_LANE=<id> scripts/free-agent-run.sh <plan-id>` (see free-agent-run "Lanes").
4. Review each finished lane as batch-run §2 says, with `git -C <lane dir> diff <base>..lane/<id>`; fixes are made in the lane.
5. **Land in the order the items finished**, one at a time: `scripts/lane.sh land <id>`.
   - `LANDED`: base moved (fast-forward). If the base had moved since the lane started, the lane was first rebased onto it and the related checks (the base's `verify.sh` on the whole lane diff) ran again; a failure there leaves the lane rebased and **not** landed: fix it in the lane, verify, land again.
   - `CONFLICT` (exit 3): the rebase was aborted, the lane is exactly as before and nothing landed. Don't resolve it in a hurry: let the remaining lanes land first, then hand this lane to one worker ("rebase `lane/<id>` onto `<base>` in `<lane dir>`, resolve the conflicts in these files, `scripts/verify.sh --fix`, commit") and land again. A second conflict on the same lane: set it aside and put it on *Needs you*.
   - The main checkout has local edits the fast-forward would overwrite: git refuses and nothing changes. Find out whose they are before anything else.
6. `scripts/lane.sh rm <id>` after landing (it keeps an unlanded branch and refuses a lane with uncommitted work). Then cut the next lane from the new `main` for the next item.
7. At the end of the queue, the one full run (`scripts/verify.sh --full`) runs **in the main checkout**, as batch-run §4 says: the lanes only ever ran related checks, and only the full run sees every landed item together. `scripts/lane.sh status` shows nothing left, `scripts/lane.sh doctor` shows no orphan test DB (otherwise `scripts/lane.sh prune`).

## With batch-run --free

The free agent's runner works in a lane with `FREE_AGENT_LANE=<id>` set (and only then): its state goes to `.git/free-agent/lanes/<id>/` in the shared git dir, the bad-models list stays shared, it commits on `lane/<id>`, it judges staleness against the lane's base, and it only sees and stops OpenCode processes whose working directory is that lane. The coordinator still runs the plain `scripts/free-agent-run.sh --ensure-idle` (no lane) **once before the first lane starts**, so the owner's rule that nothing works while OpenCode is open still holds. While lanes work, the plain form only answers `BUSY` (it sees the lanes' runners and stops nothing); every `--ensure-idle` free-agent-run asks for after a result runs **in that lane**: `cd <lane dir> && FREE_AGENT_LANE=<id> scripts/free-agent-run.sh --ensure-idle`, which stops only that lane's OpenCode. Never run a free-agent item in the main checkout while lanes run (each side's runner refuses to start while the other works). The free agent in a lane runs single tests through `scripts/lane.sh run . …` (docs/plans/AGENT.md step 4; the OpenCode guard allows that form). `land` refuses to move `main` unless the main checkout is on `main` with no uncommitted changes to tracked files, so it never moves `main` under a run sitting on `free/<token>`. The squash before landing happens in the lane (`git -C <lane dir> reset --soft START`, commit there), then `scripts/lane.sh land <id>` instead of `git branch -f main`.

## Memory (measured 2026-11-11)

From `docker stats` sampled every second and `/proc/meminfo` during real runs on this machine (8 cores, 15 GB RAM, about 11 GB available with the stack up and nothing else heavy running):

| Run | Wall time | Peak container memory | Lowest host MemAvailable |
| :--- | :--- | :--- | :--- |
| One lane, related checks (one backend test file) | 27 s | PHP 0.5 GB | — |
| One lane, related checks (one frontend test file) | 42 s | tsc 0.86 GB (cold: no build info) | 10.8 GB |
| One lane, `--full` | 380 s | Vitest 4.1 GB (at its 4g cap, 6 workers), PHP 1.05 GB, tsc 0.89 GB | 6.96 GB (from 11.4) |
| Two lanes at once, related checks | 83 s | 1.8 GB together | 9.55 GB |
| Two lanes at once, `--full`, while the main checkout ran its own checks | 486 s and 680 s (the second waited for the then-shared Vitest slot) | each Vitest 4.1 GB, never at the same time; PHP 0.93 GB; tsc 0.9 GB | 6.29 GB (from 11.2) |
| Three lanes at once, related checks on a large related set, memory gate, 2g caps (2026-11-13) | 325 s, 325 s, 468 s; no run waited | 3 Vitest runs at once, 2 workers each, no OOM kill | 3.9 GB (from about 7.5) |

So a lane costs about 1 GB while it checks (its checks run one after another), plus its agent (a Claude worker lives in the coordinator's process; an OpenCode run is estimated at 0.5 GB, not measured here), plus its own Vitest run (2 workers in a 2g cap) when the memory gate lets it start. `scripts/lane.sh doctor` turns that into a count: (MemAvailable − 3 GB reserve) / 1.4 GB per lane, at most 6 (the estimate in `docs/plans/overnight-v2.md` §5; the first test night measures the real numbers and corrects it here). Under the old shared slot the same three-lane test took 476 s for the slowest lane, so the gate removes waiting, not total time: a large related set with 2 workers is slow either way.

Caps: the lane's Node container `VERIFY_MEM_LIMIT` (default **2g** in a lane, so 2 Vitest workers; 8g in the main checkout, where the worker count follows free memory), the lane's PHP container `VERIFY_PHP_MEM_LIMIT` (default **2g**; PHPStan runs with a 1 GB limit). A container that reaches its cap is killed inside its container (the check fails), never the machine.

## When something is off

- `verify: ... composer.lock differs` / `package-lock.json differs`: the lane changed dependencies. Not allowed in a lane (above).
- `verify: ... start the stack`: the shared MySQL or the compose project isn't up. `docker compose up -d` in the main checkout (only if the session that owns it agrees: other agents use it).
- `node_modules/.tmp missing` in doctor: the main checkout never ran the frontend checks on that volume; one `scripts/verify.sh` there with a frontend change creates them.
- A Vitest run waits (`verify: waiting for memory for Vitest`): the host has less than about 3 GB free after the runs that just started. It waits up to 20 minutes, then the check fails as `vitest (busy)`, which free-agent-run treats like its verify-lock BUSY case.
- Two limits of the gate to watch on the first test night, before raising past 4 lanes: a run counts at its planned size only for its first 90 seconds, but jsdom workers keep growing after that, so with 5–6 lanes starting Vitest a few minutes apart the 2 GB kept free can be eaten into; and a 4th lane reaching Vitest within the same minute as three others can wait up to about 100 seconds although the memory is there (each run is counted at 700 MB a worker, measured peak about 560 MB).
- A lane runs **its own branch's** `scripts/verify.sh`, so a change to `verify.sh` reaches a lane only when the lane is cut (or rebased) after that change lands on main.
