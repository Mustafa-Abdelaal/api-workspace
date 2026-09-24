#!/usr/bin/env bash
# Single source of truth for mechanical verification. Called by:
#   - .claude/hooks/stop-verify.sh   (every agent turn end, --changed --fix)
#   - .githooks/pre-commit           (every commit, --staged)
#   - quality-gate / env-check skills (--full)
#
# Usage: scripts/verify.sh [--changed | --staged | --full] [--fix] [--quiet] [--plan] [--fingerprint]
#   --changed  files modified vs HEAD + untracked (default)
#   --staged   files in the git index
#   --full     whole repo, all suites
#   --fix      auto-apply Pint formatting before checking (formatting only, never semantics)
#   --quiet    print only failures and the final verdict
#   --plan     print which suites the file set selects, run nothing
#   --fingerprint  print the working-tree fingerprint the Stop hook caches passes under, run nothing
#
# Exit 0 = all applicable checks passed. Exit 1 = at least one failed (details on stdout).
# Checks that don't apply to the file set are skipped, never silently passed.

set -uo pipefail

MODE=changed
FIX=0
QUIET=0
PLAN=0
FINGERPRINT=0
for arg in "$@"; do
  case "$arg" in
    --changed) MODE=changed ;;
    --staged) MODE=staged ;;
    --full) MODE=full ;;
    --fix) FIX=1 ;;
    --quiet) QUIET=1 ;;
    --plan) PLAN=1 ;;
    --fingerprint) FINGERPRINT=1 ;;
    *) echo "verify.sh: unknown argument '$arg'" >&2; exit 2 ;;
  esac
done

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "verify.sh: not inside a git repository" >&2; exit 2; }
cd "$ROOT" || exit 2

LOG_DIR="$(git rev-parse --git-dir)/verify-logs"
mkdir -p "$LOG_DIR"
# Shared with .claude/hooks/stop-verify.sh: a green --changed run here counts as a Stop-hook pass.
STATE_DIR="$(git rev-parse --git-dir)/claude-verify"

fingerprint() {
  {
    git diff HEAD --binary 2>/dev/null
    git ls-files --others --exclude-standard -z 2>/dev/null | xargs -0 -r sha1sum 2>/dev/null
    git rev-parse HEAD 2>/dev/null
  } | sha1sum | cut -d' ' -f1
}
if [ $FINGERPRINT = 1 ]; then fingerprint; exit 0; fi

# ---------------------------------------------------------------- file set
# ALL_FILES (incl. deletions) decides which suites run — deleting a still-imported file must
# still typecheck/test. FILES (existing files only) feeds the per-file targets (Pint, ESLint,
# vitest related), which can't be handed a path that no longer exists.
if [ "$MODE" = staged ]; then
  ALL_FILES="$(git diff --cached --name-only --no-renames --diff-filter=ACMRD)"
  FILES="$(git diff --cached --name-only --diff-filter=ACMR)"
elif [ "$MODE" = changed ]; then
  UNTRACKED="$(git ls-files --others --exclude-standard)"
  ALL_FILES="$(printf '%s\n%s\n' "$(git diff --name-only --no-renames --diff-filter=ACMRD HEAD)" "$UNTRACKED" | grep . | sort -u)"
  FILES="$(printf '%s\n%s\n' "$(git diff --name-only --diff-filter=ACMR HEAD)" "$UNTRACKED" | grep . | sort -u)"
else
  ALL_FILES=""
  FILES=""
fi

PHP_FILES="$(printf '%s\n' "$FILES" | grep -E '^backend/.+\.php$' || true)"
FE_SRC="$(printf '%s\n' "$FILES" | grep -E '^frontend/.+\.(ts|tsx|js|jsx)$' | grep -vE '^frontend/(dist|node_modules)/' || true)"
# Changes that can affect every test file, not just its importers: config, and src/test/ (setup.ts
# is a vitest setupFile and pulls in the default MSW handlers — `vitest related` can't see that).
FE_CONFIG="$(printf '%s\n' "$ALL_FILES" | grep -E '^frontend/((package(-lock)?\.json|tsconfig[^/]*\.json|vite\.config\.[jt]s|vitest\.config\.[jt]s|eslint\.config\.[jt]s)$|src/test/)' || true)"
# Deleted frontend source can only be verified by the whole suite (nothing imports a deleted file's tests).
FE_DELETED="$(printf '%s\n' "$ALL_FILES" | grep -E '^frontend/.+\.(ts|tsx|js|jsx)$' | while read -r f; do [ -e "$f" ] || echo "$f"; done)"

RUN_BACKEND=0; RUN_FRONTEND=0; RUN_E2E=0
if [ "$MODE" = full ]; then
  RUN_BACKEND=1; RUN_FRONTEND=1; RUN_E2E=1
else
  printf '%s\n' "$ALL_FILES" | grep -Eq '^backend/(.+\.php|composer\.(json|lock)|phpstan(-baseline)?\.neon|phpunit\.xml|pint\.json)$' && RUN_BACKEND=1
  printf '%s\n' "$ALL_FILES" | grep -Eq '^frontend/.+\.(ts|tsx|js|jsx)$' && RUN_FRONTEND=1
  [ -n "$FE_CONFIG" ] && RUN_FRONTEND=1
  printf '%s\n' "$ALL_FILES" | grep -Eq '^(e2e/.+\.ts|playwright\.config\.ts|tsconfig\.json|package(-lock)?\.json)$' && RUN_E2E=1
fi
FULL_FRONTEND=0
{ [ "$MODE" = full ] || [ -n "$FE_CONFIG" ] || [ -n "$FE_DELETED" ]; } && FULL_FRONTEND=1

if [ $PLAN = 1 ]; then
  echo "backend=$RUN_BACKEND frontend=$RUN_FRONTEND frontend_full=$FULL_FRONTEND e2e=$RUN_E2E"
  exit 0
fi

# One run at a time, across worktrees too: every run shares the app container and the MySQL test
# DB (RefreshDatabase). Bounded wait, so a long manual --full run can't hang a hook forever.
LOCK="$(git rev-parse --git-common-dir)/verify.lock"
exec 9>"$LOCK"
if ! flock -w 300 9; then
  echo "verify.sh: another verification run has held $LOCK for 5 minutes — wait for it to finish, then retry."
  exit 1
fi

if [ $RUN_BACKEND$RUN_FRONTEND$RUN_E2E = 000 ]; then
  [ $QUIET = 1 ] || echo "verify: no backend/frontend/e2e source changes — nothing to check."
  if [ "$MODE" = changed ]; then mkdir -p "$STATE_DIR" && fingerprint > "$STATE_DIR/last-pass"; fi
  exit 0
fi

# ---------------------------------------------------------------- helpers
FAILED=()
PASSED=()

run_check() {
  # run_check <name> <command...> — runs in a subshell, captures output to a log
  local name="$1"; shift
  local log="$LOG_DIR/${name//[^a-zA-Z0-9]/-}.log"
  [ $QUIET = 1 ] || printf 'verify: %-22s … ' "$name"
  if ( "$@" ) >"$log" 2>&1; then
    [ $QUIET = 1 ] || echo "ok"
    PASSED+=("$name")
  else
    [ $QUIET = 1 ] || echo "FAILED"
    FAILED+=("$name")
    echo "----- $name (last 60 lines; full log: $log) -----"
    tail -n 60 "$log"
    echo "-----"
  fi
}

container_up() {
  docker compose ps --status running --services 2>/dev/null | grep -qx app
}

strip_backend_prefix() { sed 's#^backend/##'; }
strip_frontend_prefix() { sed 's#^frontend/##'; }

# ---------------------------------------------------------------- backend
if [ $RUN_BACKEND = 1 ]; then
  if ! container_up; then
    FAILED+=("backend (container down)")
    echo "verify: backend checks need the app container — run: docker compose up -d"
  else
    if [ "$MODE" = full ]; then
      PINT_TARGETS=()
    else
      mapfile -t PINT_TARGETS < <(printf '%s\n' "$PHP_FILES" | grep . | strip_backend_prefix)
    fi
    if [ $FIX = 1 ] && { [ "$MODE" = full ] || [ ${#PINT_TARGETS[@]} -gt 0 ]; }; then
      docker compose exec -T app ./vendor/bin/pint "${PINT_TARGETS[@]}" >/dev/null 2>&1 || true
    fi
    if [ "$MODE" = full ] || [ ${#PINT_TARGETS[@]} -gt 0 ]; then
      run_check "pint" docker compose exec -T app ./vendor/bin/pint --test "${PINT_TARGETS[@]}"
    fi
    if docker compose exec -T app test -f vendor/bin/phpstan; then
      run_check "phpstan" docker compose exec -T app ./vendor/bin/phpstan analyse --no-progress --memory-limit=1G
    else
      FAILED+=("phpstan (not installed)")
      echo "verify: phpstan missing — run: docker compose exec app composer install"
    fi
    run_check "phpunit" docker compose exec -T app php artisan test --compact
  fi
fi

# ---------------------------------------------------------------- frontend
if [ $RUN_FRONTEND = 1 ]; then
  if [ ! -d frontend/node_modules ]; then
    FAILED+=("frontend (deps missing)")
    echo "verify: frontend/node_modules missing — run: cd frontend && npm install"
  else
    mapfile -t FE_TARGETS < <(printf '%s\n' "$FE_SRC" | grep . | strip_frontend_prefix)
    if [ $FULL_FRONTEND = 1 ] || [ ${#FE_TARGETS[@]} -eq 0 ]; then
      run_check "eslint" bash -c 'cd frontend && npx eslint .'
    else
      run_check "eslint" bash -c 'cd frontend && npx eslint --no-warn-ignored "$@"' _ "${FE_TARGETS[@]}"
    fi
    # tsc -b, never bare tsc: frontend/tsconfig.json is a composite root and bare tsc checks nothing.
    run_check "tsc (frontend)" bash -c 'cd frontend && npx tsc -b'
    if [ $FULL_FRONTEND = 1 ] || [ ${#FE_TARGETS[@]} -eq 0 ]; then
      run_check "vitest" bash -c 'cd frontend && npx vitest run'
    else
      # Runs every test whose import graph reaches a changed file (changed test files included).
      run_check "vitest (related)" bash -c 'cd frontend && npx vitest related --run --passWithNoTests "$@"' _ "${FE_TARGETS[@]}"
    fi
  fi
fi

# ---------------------------------------------------------------- e2e typecheck
if [ $RUN_E2E = 1 ]; then
  if [ ! -d node_modules ]; then
    FAILED+=("e2e (root deps missing)")
    echo "verify: root node_modules missing — run: npm install"
  else
    run_check "tsc (e2e)" npx tsc --noEmit -p tsconfig.json
  fi
fi

# ---------------------------------------------------------------- verdict
if [ ${#FAILED[@]} -gt 0 ]; then
  echo "verify: FAILED — ${FAILED[*]}"
  [ ${#PASSED[@]} -gt 0 ] && echo "verify: passed — ${PASSED[*]}"
  exit 1
fi
echo "verify: PASSED — ${PASSED[*]}"
if [ "$MODE" = changed ]; then mkdir -p "$STATE_DIR" && fingerprint > "$STATE_DIR/last-pass"; fi
exit 0
