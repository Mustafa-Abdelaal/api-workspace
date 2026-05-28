# Skill: env-check

## When to Use
At the start of a session before implementing anything.
Confirms the environment is operational so no time is wasted debugging config mid-task.

## Load
None required — diagnostic only.

## Execution Steps
Run all commands sequentially. Report status for each.

1. **Docker** — `docker compose ps` — is the `app` container running?
2. **Migrations** — `docker compose exec app php artisan migrate:status` — are all migrations up? Any pending?
3. **Test baseline** — `docker compose exec app php artisan test` — does the current suite pass clean?
4. **Frontend deps** — `ls frontend/node_modules/.vite 2>/dev/null || echo MISSING` — are dependencies installed?
5. **TypeScript** — `cd frontend && npx tsc --noEmit 2>&1 | tail -5` — any type errors?

## Output Format

**Environment Check**

| Check | Status | Action If Failing |
|:------|:-------|:------------------|
| Docker app container | RUNNING / STOPPED | `docker compose up -d` |
| Database migrations | UP TO DATE / N pending | `docker compose exec app php artisan migrate` |
| Test suite baseline | PASS (N tests) / FAIL | [list failing test names] |
| Frontend dependencies | INSTALLED / MISSING | `cd frontend && npm install` |
| TypeScript | CLEAN / N errors | [list errors] |

**Overall: READY / NOT READY**
- [If NOT READY: prioritized fix list before starting work]
