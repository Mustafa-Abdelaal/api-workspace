# W1 lab: what each candidate gate costs and catches on this repo

Scratch measurements behind `../W1-ai-dev-cycle-gates.md`, run on 2026-12-17 against `main` at 5f1a302 (an Ubuntu container with 4 workers, no Docker and no GPU). Nothing here is wired into the repo's gates. These scripts are drafts. Each one says how it was run.

| Folder | What it tests | Result file |
|:--|:--|:--|
| `contract/` | A Rule 10 check: export the OpenAPI document with Scramble before and after a commit, then flag removed paths, schemas or properties, type or nullability changes, and removed enum values | `results/replay.txt` |
| `mutation/` | Stryker on three `src/lib` files, plus the incremental rerun | `results/stryker-*.txt` |
| `frames/` | Whether headless Chromium can measure animation smoothness reliably enough to gate on | `results/frames-*.jsonl` |
| `history/` | A test-weakening detector, replayed over all 1,034 commits since 2026-05-27 | `results/test-weakening.txt` |
| `depcruise.cjs` | Two frontend architecture rules | `results/depcruise.txt` |

## How each was run

- **Contract replay.** `contract/replay.sh <repo> <out> <commit>...` makes a worktree for each side, copies `vendor/` and rebuilds the autoloader, then runs `php artisan scramble:export` with SQLite in memory and `contract/additive_check.py` on the pair. A symlinked `vendor/` silently exports the same document twice, because the autoloader points at the original `app/`.
  - Commits from before Scramble was added (about 25 Nov 2026) can't be exported.
  - `additive_check.py` doesn't know direction: a request field that became nullable is flagged even though loosening a request is safe. oasdiff knows direction and is the tool to adopt. It wasn't executed here, so its behaviour is taken from its docs.
  - A document-level mutant that removed `ProjectResource.owner_name` was flagged and the script exited 1. The unchanged document exited 0.
- **Mutation.** Copy `mutation/*` into `frontend/`, install `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` without saving them (`npm i --no-save`), then run `npx stryker run mutation/stryker.config.json`. Only the three files' own unit tests ran, so component tests might kill some of the survivors.
- **Frames.** Run `npm run build` in `frontend/`, then `python3 -I frames/serve.py frontend/dist 8787`, then `node frames/frame-probe.mjs http://127.0.0.1:8787/login 5 3 <burnMs>`.
  - It uses puppeteer-core 26.3.0 with @sparticuz/chromium 158, headless shell, with CPU throttling done through the DevTools protocol.
  - `burnMs` adds that much main-thread work to every frame. It stands in for a costly effect, so you can check that the metric actually moves when a cost is real.
- **History.** Run `python3 -I history/test_weakening.py 2026-05-27` inside the repo. It flags a commit whose test-file diff removes at least 3 more assertions than it adds, or adds `.skip`, `.only`, `.todo` or `markTestSkipped`.
- **Also measured, no script kept.** These ran from a tools folder against `frontend/` (knip 6.56.2, type-coverage 2.31.3, dependency-cruiser 18.9.1):
  - knip: 4 s, 0 unused files or dependencies, 47 unused exports, 31 unused types and 1 duplicate.
  - type-coverage: 48 s, 99.94% (99.66% with `--strict`).
  - dependency-cruiser: 5 s, 0 violations.
  - A field-by-field check of frontend interfaces against Scramble's schemas (30 pairs, 301 fields) gave 110 tsc errors. Nearly all were noise from JSON shapes and casts that Scramble can't infer without the MySQL schema. Both of the errors that looked real were false.
  - `php artisan migrate:status --pending=1` exits 0 with nothing pending and 1 with a pending migration (Laravel 12.75.0 `StatusCommand`). Two calls on SQLite took 0.24 s.

## What didn't work here

- `composer install` with dev dependencies failed: GitHub zip downloads were refused in this sandbox. So PHPUnit, Larastan, Infection and phpat were not run. Their numbers in the report are labelled *reported*.
- The Playwright release gate was not run (no Docker stack), so its runtime is unknown.
