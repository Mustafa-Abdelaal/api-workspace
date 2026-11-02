---
name: env-check
description: Session-start diagnostic for this repo — confirms Docker containers, dev-DB migrations, dependencies, git hooks, Claude hooks and the verification baseline are healthy before any implementation starts. Use at the start of an autonomous session, or when checks fail for reasons that look environmental.
---

# Skill: env-check

## When to Use
At the start of a session before implementing anything, or when a failure looks environmental rather than code-related.

## Load
None required — diagnostic only.

## Execution Steps
Run sequentially. Report status for each.

1. **Docker** — `docker compose ps` — are `app`, `mysql`, `frontend` and `scheduler` running? (`frontend` needs a minute on first start to install its packages; wait for `healthy`.)
2. **Dev DB migrations** — `docker compose exec app php artisan migrate:status` — any pending? (Tests use a separate connection; a green test run does not prove the dev DB is migrated.)
3. **Dependencies** — host `frontend/node_modules` and root `node_modules` (used by `verify.sh`; Node must be 22, see `.nvmrc`), `backend/vendor/bin/phpstan` present? The Docker services keep their own packages in volumes.
4. **Git hooks** — `git config core.hooksPath` must print `.githooks`. If not: `git config core.hooksPath .githooks` (root `npm install` does this via `prepare`).
5. **Claude hooks** — `.claude/settings.json` registers `.claude/hooks/stop-verify.sh` (Stop) and `.claude/hooks/guard.sh` (PreToolUse), and both are executable.
6. **Verification baseline** — `scripts/verify.sh --full`. Record every failure as **pre-existing** before starting work, so it is never mistaken for (or blamed on) this session's changes.

## Output Format

**Environment Check**

| Check | Status | Action If Failing |
|:------|:-------|:------------------|
| Docker app, mysql, frontend, scheduler | RUNNING / STOPPED | `docker compose up -d` |
| Dev DB migrations | UP TO DATE / N pending | `docker compose exec app php artisan migrate` |
| Dependencies | INSTALLED / MISSING | `npm install` (root, frontend) · `docker compose exec app composer install` |
| Git hooks | ACTIVE / INACTIVE | `git config core.hooksPath .githooks` |
| Claude hooks | REGISTERED / MISSING | see `.claude/settings.json` |
| Baseline (`verify.sh --full`) | GREEN / N failing | list failures — pre-existing |

**Overall: READY / READY WITH PRE-EXISTING FAILURES / NOT READY**
