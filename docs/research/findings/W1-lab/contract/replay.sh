#!/usr/bin/env bash
# W1 lab: export Postboy's OpenAPI document before and after each commit that touched backend/app/Http/Resources
# (or the routes), copying the current vendor/ into a worktree per side and rebuilding the autoloader (a symlink makes both sides read the same app/), and run additive_check.py on each pair.
# Usage: replay.sh <repo> <out dir> <commit>...
set -uo pipefail
REPO=$1; OUT=$2; shift 2
mkdir -p "$OUT"
export APP_ENV=local APP_KEY=base64:$(head -c32 /dev/urandom | base64) DB_CONNECTION=sqlite DB_DATABASE=:memory: CACHE_STORE=array SESSION_DRIVER=array
export_at() { # export_at <commit> <file>
  local wt=/tmp/w1-wt-$1
  git -C "$REPO" worktree add -f --detach "$wt" "$1" >/dev/null 2>&1 || return 1
  cp -a "$REPO/backend/vendor" "$wt/backend/vendor" && (cd "$wt/backend" && composer dump-autoload -q >/dev/null 2>&1)
  rm -f "$wt"/backend/bootstrap/cache/*.php
  (cd "$wt/backend" && php -d memory_limit=1G artisan scramble:export --path="$2" >/dev/null 2>&1); local rc=$?
  git -C "$REPO" worktree remove --force "$wt" >/dev/null 2>&1
  return $rc
}
for c in "$@"; do
  p=$(git -C "$REPO" rev-parse --short "$c^")
  s=$(date +%s.%N)
  if export_at "$p" "$OUT/$c-before.json" && export_at "$c" "$OUT/$c-after.json"; then
    e=$(date +%s.%N)
    printf '== %s %s (two exports incl. vendor copy %.1fs)\n' "$c" "$(git -C "$REPO" log -1 --format=%s "$c")" "$(echo "$e - $s" | bc)"
    python3 -I "$(dirname "$0")/additive_check.py" "$OUT/$c-before.json" "$OUT/$c-after.json" | tail -n 6
  else
    echo "== $c export failed (Scramble missing or app did not boot at this commit)"
  fi
done
