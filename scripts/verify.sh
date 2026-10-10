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
# Host-friendly: frontend checks run under `nice`, and vitest's worker count is sized from the host's
# free memory and idle cores (see test_workers), so a run shares a busy machine instead of starving
# it. VERIFY_TEST_WORKERS=<n> overrides the count.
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

# The working tree's content, independent of the index: HEAD plus every changed or untracked path
# with its mode and content hash (or "deleted"). Staging a new file therefore doesn't change it, so a
# commit of exactly the checked tree can reuse the pass.
fingerprint() {
  {
    git rev-parse HEAD 2>/dev/null
    { git diff HEAD --name-only --no-renames -z 2>/dev/null; git ls-files --others --exclude-standard -z 2>/dev/null; } \
      | LC_ALL=C sort -zu | while IFS= read -r -d '' f; do
        if [ -e "$f" ] || [ -L "$f" ]; then
          printf '%s %s %s\n' "$f" "$(stat -c %a -- "$f")" "$(git hash-object --no-filters -- "$f")"
        else
          printf '%s deleted\n' "$f"
        fi
      done
  } | sha1sum | cut -d' ' -f1
}
if [ $FINGERPRINT = 1 ]; then fingerprint; exit 0; fi
# The tree this run checks, taken before the file set below is computed. A pass is recorded only if
# the tree is still this at the end, so nothing added or edited while the run waits for the lock or
# runs (in the background) is ever recorded as checked.
FP_START="$(fingerprint)"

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

# A commit of exactly the tree the last green --changed run checked doesn't run it all again: no
# unstaged edits (the index is the working tree), no untracked source a staged file could import
# (a --changed run included it, a commit would not), and the same fingerprint as that pass.
if [ "$MODE" = staged ] && git diff --quiet 2>/dev/null \
  && [ -z "$(git ls-files --others --exclude-standard -- frontend backend e2e)" ] \
  && [ -f "$STATE_DIR/last-pass" ] && [ "$(cat "$STATE_DIR/last-pass")" = "$(fingerprint)" ]; then
  echo "verify: PASSED — the staged files are the tree the last green --changed run checked (not re-run)"
  exit 0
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
      # Pint's own reformatting is part of the checked tree; any other change since the start is not,
      # so FP_START moves only if nothing else changed before Pint ran.
      FP_BEFORE_PINT="$(fingerprint)"
      docker compose exec -T app ./vendor/bin/pint "${PINT_TARGETS[@]}" >/dev/null 2>&1 || true
      [ "$FP_BEFORE_PINT" = "$FP_START" ] && FP_START="$(fingerprint)"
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
      run_check "eslint" nice -n 10 bash -c 'cd frontend && npx eslint .'
    else
      run_check "eslint" nice -n 10 bash -c 'cd frontend && npx eslint --no-warn-ignored "$@"' _ "${FE_TARGETS[@]}"
    fi
    # tsc -b, never bare tsc: frontend/tsconfig.json is a composite root and bare tsc checks nothing.
    run_check "tsc (frontend)" nice -n 10 bash -c 'cd frontend && npx tsc -b'
    # Free memory is read now, after eslint and tsc have exited; the load was read at start.
    test_workers
    [ $QUIET = 1 ] || echo "verify: vitest workers: $WORKERS ($TEST_WORKERS_NOTE)"
    # If memory still runs out, the test workers are the first thing killed: choom for the kernel's
    # OOM killer, and a systemd scope of their own so systemd-oomd (which kills whole cgroups) picks
    # that scope rather than the session that started the run.
    LOW_PRIORITY=(nice -n 10)
    command -v choom >/dev/null 2>&1 && LOW_PRIORITY=(choom -n 500 -- "${LOW_PRIORITY[@]}")
    if command -v systemd-run >/dev/null 2>&1 && timeout 5 systemd-run --user --scope --quiet true >/dev/null 2>&1; then
      LOW_PRIORITY=(systemd-run --user --scope --quiet -- "${LOW_PRIORITY[@]}")
    fi
    if [ $FULL_FRONTEND = 1 ] || [ ${#FE_TARGETS[@]} -eq 0 ]; then
      run_check "vitest" "${LOW_PRIORITY[@]}" bash -c 'cd frontend && npx vitest run --maxWorkers="$1"' _ "$WORKERS"
    else
      # Runs every test whose import graph reaches a changed file (changed test files included).
      run_check "vitest (related)" "${LOW_PRIORITY[@]}" bash -c 'w="$1"; shift; cd frontend && npx vitest related --run --passWithNoTests --maxWorkers="$w" "$@"' _ "$WORKERS" "${FE_TARGETS[@]}"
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
if [ "$MODE" = changed ]; then
  if [ "$(fingerprint)" = "$FP_START" ]; then
    mkdir -p "$STATE_DIR" && echo "$FP_START" > "$STATE_DIR/last-pass"
  else
    echo "verify: the tree changed during this run — the pass is not recorded; run it again on the final tree."
  fi
fi
exit 0
