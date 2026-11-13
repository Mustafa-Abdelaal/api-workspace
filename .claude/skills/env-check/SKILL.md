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
Run sequentially. Report status for each. Every PHP, Composer and Node command runs in Docker, never on the host (`docs/rules/testing.md` "Where Tests Run"); the guard denies host runs.

1. **Docker** — `docker compose ps` — are `app`, `mysql`, `frontend` and `scheduler` running? (`frontend` needs a minute on first start to install its packages; wait for `healthy`.)
2. **Dev DB migrations** — `docker compose exec app php artisan migrate:status` — any pending? (Tests use a separate connection; a green test run does not prove the dev DB is migrated.)
3. **Dependencies** — `backend/vendor/bin/phpstan` present, and Docker running (`verify.sh` runs the frontend checks in the `frontend-check` container, which installs its own packages into volumes on first use; the host needs no Node).
4. **Git hooks** — `git config core.hooksPath` must print `.githooks`. If not: `git config core.hooksPath .githooks`.
5. **Claude hooks** — `.claude/settings.json` registers `.claude/hooks/guard.sh` (PreToolUse), and it is executable.
6. **Verification baseline** — `scripts/verify.sh --full`. Record every failure as **pre-existing** before starting work, so it is never mistaken for (or blamed on) this session's changes.
7. **Union merge for the logs that only grow** — `git check-attr merge docs/product/features.md docs/product/feedback.md docs/stale-screenshots.md` prints `merge: union` for all three (set in `.git/info/attributes`, so two branches that each append a line merge without a conflict). If not, append the missing `<path> merge=union` lines to `$(git rev-parse --git-common-dir)/info/attributes` (`scripts/night.py start` does this too).
8. **Playwright MCP browser** (only when a live UI walk is coming) — `.mcp.json` pins `@playwright/mcp` and passes `--executable-path`; that binary must exist and start: `"$(jq -r '.mcpServers.playwright.args as $a | $a[($a | index("--executable-path")) + 1]' .mcp.json)" --version` prints a `Google Chrome for Testing` version. Never open a page to test it: the MCP browser is shared with other sessions. Each `@playwright/mcp` version expects one Chromium build under `~/.cache/ms-playwright/` (0.0.75 → `chromium-1224`, 0.0.83 → `chromium-1247`, 0.0.84 → `chromium-1252`; see `node_modules/playwright-core/browsers.json` in its `~/.npm/_npx/*` folder); the explicit path makes the pin work with whichever build is installed. On 2026-11-10 the build the pin needed was missing and the walk fell back to the e2e container.

## Fixing the Playwright MCP browser

- The path's binary is missing: point `--executable-path` at a build that exists (`ls -d ~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`, newest first), or ask the owner to install the pin's own build (`! npx -y @playwright/mcp@<pinned version> install-browser chromium`, a host command for the host's MCP server, which the guard denies to agents) and point at that. The change takes effect when the MCP server restarts (a new session).
- Still broken, or no time: do the live walk through the e2e container (`docker compose run --rm e2e …`, a real browser) and say so in the report.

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
| Union merge (growing logs) | SET / MISSING | add `<path> merge=union` to `.git/info/attributes` |
| Playwright MCP browser (UI walk only) | STARTS / MISSING | see "Fixing the Playwright MCP browser" |

**Overall: READY / READY WITH PRE-EXISTING FAILURES / NOT READY**
