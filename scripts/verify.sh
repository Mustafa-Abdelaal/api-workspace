#!/usr/bin/env bash
# Single source of truth for mechanical verification. Called by:
#   - .githooks/pre-commit           (every commit, --staged)
#   - .githooks/commit-msg           (--check-full, for a commit that ends a feature)
#   - the agent, once per finished feature (--full --fix) and while working (default, --fix)
#   - quality-gate / env-check skills (--full)
#
# Usage: scripts/verify.sh [--changed | --staged | --full] [--fix] [--quiet] [--plan] [--check-full]
#   --changed  files modified vs HEAD + untracked (default)
#   --staged   files in the git index
#   --full     whole repo, all suites (the one run per feature; records the pass commit-msg checks)
#   --fix      auto-apply Pint formatting before checking (formatting only, never semantics)
#   --quiet    print only failures and the final verdict
#   --plan     print which suites the file set selects, run nothing
#   --check-full  exit 0 only if the staged code is exactly the code the last green --full run checked
#
# A run is never repeated for code it already checked: a green run records the code files' content
# (backend/, frontend/, e2e/ and the root JS/TS config, nothing else), and pre-commit skips a commit
# whose staged code is exactly that. Docs, IDE settings and other notes don't count.
#
# Outside --full, backend tests are limited to the test classes that changed or that name a changed
# class (the whole suite when a migration, factory, route, config or the test base changed, or when too
# many tests are related, or a changed class has no test naming it). --full runs everything, once, at the
# end of a feature.
#
# The frontend checks (ESLint, tsc, Vitest, the e2e type-check) run in the `frontend-check` container
# (Node 22, memory-capped), so nothing needs installing on the host but Docker. Vitest runs with
# VITEST_NO_STACK=1: no JS stack frames in failures (React's dev build captures one per element, about
# 40% of a page test's time). To debug a failing file, run it without that:
#   docker compose run --rm --no-deps -T frontend-check npx vitest run <file>
# VERIFY_TEST_WORKERS=<n> sets the Vitest worker count; VERIFY_MEM_LIMIT the container's memory cap (8g).
#
# Exit 0 = all applicable checks passed. Exit 1 = at least one failed (details on stdout).
# Checks that don't apply to the file set are skipped, never silently passed.

set -uo pipefail

MODE=changed
FIX=0
QUIET=0
PLAN=0
CHECK_FULL=0
for arg in "$@"; do
  case "$arg" in
    --changed) MODE=changed ;;
    --staged) MODE=staged ;;
    --full) MODE=full ;;
    --fix) FIX=1 ;;
    --quiet) QUIET=1 ;;
    --plan) PLAN=1 ;;
    --check-full) CHECK_FULL=1 ;;
    *) echo "verify.sh: unknown argument '$arg'" >&2; exit 2 ;;
  esac
done

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "verify.sh: not inside a git repository" >&2; exit 2; }
cd "$ROOT" || exit 2

LOG_DIR="$(git rev-parse --git-dir)/verify-logs"
mkdir -p "$LOG_DIR"
STATE_DIR="$(git rev-parse --git-dir)/claude-verify"

# The code a verification run is about: what it can fail on. Nothing else (docs, .idea, notes) takes
# part in deciding whether a green run still applies.
CODE_PATHS=(backend frontend e2e playwright.config.ts tsconfig.json package.json package-lock.json)

# The code files' content, hashed: the working tree's (tree_identity) or the index's (index_identity).
# The same code gives the same identity in both, and across commits, so a run that checked the final
# tree still counts once that tree is committed.
tree_identity() {
  local list
  list="$(git ls-files -z -co --exclude-standard --deduplicate -- "${CODE_PATHS[@]}" 2>/dev/null \
    | xargs -0 -r stat -c '%n' 2>/dev/null | LC_ALL=C sort)"
  { [ -z "$list" ] || paste -d' ' <(printf '%s\n' "$list" | git hash-object --no-filters --stdin-paths) <(printf '%s\n' "$list"); } | sha1sum | cut -d' ' -f1
}
index_identity() {
  # Same lines as tree_identity ("<blob sha> <path>", ordered by path), from the index.
  git -c core.quotePath=false ls-files -s -- "${CODE_PATHS[@]}" 2>/dev/null \
    | awk -F'\t' '{ split($1, a, " "); print a[2] " " $2 }' | LC_ALL=C sort -k2 | sha1sum | cut -d' ' -f1
}

if [ $CHECK_FULL = 1 ]; then
  [ -f "$STATE_DIR/last-full-pass" ] && [ "$(cat "$STATE_DIR/last-full-pass")" = "$(index_identity)" ]
  exit $?
fi
# The code this run checks, taken before the file set below is computed. A pass is recorded only if
# the code is still this at the end, so nothing added or edited while the run waits for the lock or
# runs (in the background) is ever recorded as checked.
FP_START="$(tree_identity)"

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
# Read before any check runs, so the load is the host's and not this run's own (see test_workers).
LOAD_AT_START="$(awk '{print int($1 + 0.5)}' /proc/loadavg 2>/dev/null || echo 0)"

# A commit whose staged code is exactly what a green run checked doesn't run it all again: the last
# green --changed or --full run (last-pass), or the feature's --full run (last-full-pass).
if [ "$MODE" = staged ]; then
  IDX="$(index_identity)"
  for stamp in last-full-pass last-pass; do
    if [ -f "$STATE_DIR/$stamp" ] && [ "$(cat "$STATE_DIR/$stamp")" = "$IDX" ]; then
      echo "verify: PASSED — the staged code is exactly the code a green run already checked (not re-run)"
      exit 0
    fi
  done
fi

if [ $RUN_BACKEND$RUN_FRONTEND$RUN_E2E = 000 ]; then
  [ $QUIET = 1 ] || echo "verify: no backend/frontend/e2e source changes — nothing to check."
  if [ "$MODE" = changed ]; then mkdir -p "$STATE_DIR" && echo "$FP_START" > "$STATE_DIR/last-pass"; fi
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

# Vitest workers for this host right now. Memory is the hard cap: a worker peaks near 560 MB (jsdom
# page tests) and the main process near 250 MB (measured 2026-10-10), and 1.5 GB stays free for
# whatever else the machine runs. Busy cores lower it to 2 (the run is `nice`d, so other work keeps
# the CPU, and fewer workers each get more of what's left, which keeps slow page tests inside their
# 15s timeout); idle cores raise it to cores - 1. Only a memory shortage drops it to 1.
# Sets WORKERS and TEST_WORKERS_NOTE (call it directly, not in $(…), or they're lost).
test_workers() {
  if [ -n "${VERIFY_TEST_WORKERS:-}" ]; then
    WORKERS="$VERIFY_TEST_WORKERS"
    TEST_WORKERS_NOTE="VERIFY_TEST_WORKERS"
    return
  fi
  local cores load avail_mb by_cpu by_mem workers
  cores="$(nproc 2>/dev/null || echo 2)"
  load="$LOAD_AT_START"
  avail_mb="$(awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo 2>/dev/null || echo 4096)"
  by_cpu=$(( cores - 1 - load ))
  [ "$by_cpu" -lt 2 ] && by_cpu=2
  by_mem=$(( (avail_mb - 1536 - 300) / 600 ))
  workers=$(( by_cpu < by_mem ? by_cpu : by_mem ))
  [ "$workers" -gt $(( cores - 1 )) ] && workers=$(( cores - 1 ))
  [ "$workers" -lt 1 ] && workers=1
  WORKERS="$workers"
  TEST_WORKERS_NOTE="load $load on $cores cores, ${avail_mb} MB free"
}

# A one-off command in the frontend-check container, at low priority. Extra docker flags (-e …) come
# before the command, after a literal `--`.
fe() {
  local flags=()
  while [ "$1" != "--" ]; do flags+=("$1"); shift; done
  shift
  docker compose run --rm --no-deps -T "${flags[@]}" frontend-check nice -n 10 "$@"
}

container_up() {
  docker compose ps --status running --services 2>/dev/null | grep -qx app
}

strip_backend_prefix() { sed 's#^backend/##'; }
strip_frontend_prefix() { sed 's#^frontend/##'; }

# ---------------------------------------------------------------- backend
# The test classes a change is about: the ones that changed, and those that name a changed class or are
# called "<Class>Test". Sets BACKEND_TESTS (a PHPUnit --filter regex, empty = none found) and
# BACKEND_ALL=1 when the whole suite is the honest answer: a change to what every test stands on
# (migrations, factories, routes, config, the test base, composer) or too many related tests.
select_backend_tests() {
  BACKEND_TESTS=""; BACKEND_ALL=0
  if printf '%s\n' "$ALL_FILES" | grep -Eq '^backend/(composer\.(json|lock)|phpunit\.xml|bootstrap/|config/|routes/|database/(migrations|factories|seeders)/|tests/(TestCase|bootstrap)\.php)'; then
    BACKEND_ALL=1; return
  fi
  # A changed class no test names, and shared building blocks (base classes, providers, traits, test
  # helpers), could affect anything: the whole suite is the only honest answer there.
  if printf '%s\n' "$ALL_FILES" | grep -Eq '^backend/app/(Providers|Concerns|Traits|Support)/|^backend/app/.*/Base[A-Za-z]*\.php$'; then
    BACKEND_ALL=1; return
  fi
  if printf '%s\n' "$ALL_FILES" | grep -E '^backend/tests/.+\.php$' | grep -vqE 'Test\.php$'; then
    BACKEND_ALL=1; return
  fi
  local related=() f cls t found
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    case "$f" in
      backend/tests/*Test.php) related+=("$(basename "$f" .php)") ;;
      backend/app/*.php)
        cls="$(basename "$f" .php)"; found=0
        while IFS= read -r t; do
          [ -n "$t" ] || continue
          related+=("$(basename "$t" .php)"); found=1
        done < <({ find backend/tests -name "${cls}Test.php"; grep -rlw --include='*Test.php' -- "$cls" backend/tests 2>/dev/null; } | sort -u)
        if [ $found = 0 ]; then BACKEND_ALL=1; return; fi
        ;;
    esac
  done <<< "$FILES"
  mapfile -t related < <(printf '%s\n' "${related[@]}" | grep . | sort -u)
  if [ "${#related[@]}" -gt 40 ]; then BACKEND_ALL=1; return; fi
  [ "${#related[@]}" -gt 0 ] && BACKEND_TESTS="$(IFS='|'; echo "${related[*]}")"
}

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
      # Pint's own reformatting is part of the checked code; any other change since the start is not,
      # so FP_START moves only if nothing else changed before Pint ran.
      FP_BEFORE_PINT="$(tree_identity)"
      docker compose exec -T app ./vendor/bin/pint "${PINT_TARGETS[@]}" >/dev/null 2>&1 || true
      [ "$FP_BEFORE_PINT" = "$FP_START" ] && FP_START="$(tree_identity)"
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
    if [ "$MODE" = full ]; then
      run_check "phpunit" docker compose exec -T app php artisan test --compact
    else
      select_backend_tests
      if [ $BACKEND_ALL = 1 ]; then
        run_check "phpunit" docker compose exec -T app php artisan test --compact
      elif [ -n "$BACKEND_TESTS" ]; then
        run_check "phpunit (related)" docker compose exec -T app php artisan test --compact --filter="$BACKEND_TESTS"
      else
        [ $QUIET = 1 ] || echo "verify: phpunit … skipped — no test class names a changed class; the whole suite runs in the feature's --full run"
      fi
    fi
  fi
fi

# ---------------------------------------------------------------- frontend
if [ $RUN_FRONTEND = 1 ]; then
  if ! docker info >/dev/null 2>&1; then
    FAILED+=("frontend (docker not running)")
    echo "verify: the frontend checks run in the frontend-check container — start Docker"
  else
    mapfile -t FE_TARGETS < <(printf '%s\n' "$FE_SRC" | grep . | strip_frontend_prefix)
    if [ $FULL_FRONTEND = 1 ] || [ ${#FE_TARGETS[@]} -eq 0 ]; then
      run_check "eslint" fe -- npx eslint .
    else
      run_check "eslint" fe -- npx eslint --no-warn-ignored "${FE_TARGETS[@]}"
    fi
    # tsc -b, never bare tsc: frontend/tsconfig.json is a composite root and bare tsc checks nothing.
    run_check "tsc (frontend)" fe -- npx tsc -b
    # Free memory is read now, after eslint and tsc have exited; the load was read at start.
    test_workers
    [ $QUIET = 1 ] || echo "verify: vitest workers: $WORKERS ($TEST_WORKERS_NOTE)"
    if [ $FULL_FRONTEND = 1 ] || [ ${#FE_TARGETS[@]} -eq 0 ]; then
      run_check "vitest" fe -e VITEST_NO_STACK=1 -- npx vitest run --maxWorkers="$WORKERS"
    else
      # Runs every test whose import graph reaches a changed file (changed test files included).
      run_check "vitest (related)" fe -e VITEST_NO_STACK=1 -- npx vitest related --run --passWithNoTests --maxWorkers="$WORKERS" "${FE_TARGETS[@]}"
    fi
  fi
fi

# ---------------------------------------------------------------- e2e typecheck
if [ $RUN_E2E = 1 ]; then
  if ! docker info >/dev/null 2>&1; then
    FAILED+=("e2e (docker not running)")
    echo "verify: the e2e type-check runs in the frontend-check container — start Docker"
  else
    run_check "tsc (e2e)" fe -w /workspace -e NPM_CI_FLAGS=--ignore-scripts -- npx tsc --noEmit -p tsconfig.json
  fi
fi

# ---------------------------------------------------------------- verdict
if [ ${#FAILED[@]} -gt 0 ]; then
  echo "verify: FAILED — ${FAILED[*]}"
  [ ${#PASSED[@]} -gt 0 ] && echo "verify: passed — ${PASSED[*]}"
  case " ${FAILED[*]} " in
    *vitest*) echo "verify: Vitest ran without JS stack frames — to see them, re-run only the failing file: docker compose run --rm --no-deps -T frontend-check npx vitest run <file>" ;;
  esac
  exit 1
fi
echo "verify: PASSED — ${PASSED[*]}"
if [ "$MODE" = changed ] || [ "$MODE" = full ]; then
  if [ "$(tree_identity)" = "$FP_START" ]; then
    mkdir -p "$STATE_DIR" && echo "$FP_START" > "$STATE_DIR/last-pass"
    [ "$MODE" = full ] && echo "$FP_START" > "$STATE_DIR/last-full-pass"
  else
    echo "verify: the code changed during this run — the pass is not recorded; run it again on the final code."
  fi
fi
exit 0
