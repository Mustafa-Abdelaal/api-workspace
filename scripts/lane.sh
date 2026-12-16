#!/usr/bin/env bash
# Parallel implementation lanes: each lane is its own git worktree on its own branch (lane/<id>), with one
# agent working in it, landing back on a local branch (main by default; never pushed). Lanes share the one
# running Docker stack: scripts/verify.sh, run inside a lane, checks the lane's own tree in one-off
# containers (the main checkout's vendor/ and the stack's node_modules volumes mounted read-only, the shared
# MySQL with the lane's own test database). See .claude/skills/lanes/SKILL.md for how a coordinator runs them.
#
#   scripts/lane.sh new <id> [base]       worktree ../<repo>-lanes/<id> on branch lane/<id> from <base> (main)
#   scripts/lane.sh verify <id> [args]    scripts/verify.sh in the lane (args as verify.sh's, e.g. --fix)
#   scripts/lane.sh land <id>             fast-forward <base> to the lane (rebasing it first, and checking the
#                                         rebased change again, when <base> moved); stops on a conflict
#   scripts/lane.sh rm <id>               remove the worktree, the branch if landed, and the lane's test DB
#                                         (a lane holding root-owned files is moved aside and the sudo
#                                         command to delete it is printed; this script never runs sudo)
#   scripts/lane.sh status                every lane: branch, base, ahead/behind, uncommitted work, test DB
#   scripts/lane.sh doctor                Docker, memory (and how many lanes fit now), MySQL, lane DBs
#   scripts/lane.sh prune                 drop test DBs and lane settings whose worktree no longer exists
#   scripts/lane.sh path <id>             print the lane's directory
#   scripts/lane.sh run <id|dir> php|fe <command…>   one command in the lane's PHP or Node container (debugging)
#
# Env: LANES_DIR (default: ../<repo>-lanes next to the main checkout), VERIFY_MEM_LIMIT / VERIFY_PHP_MEM_LIMIT
# (passed through to verify.sh: the lane's Node and PHP container caps, 2g and 2g).
# Exit: 0 ok · 1 failed (message says why) · 2 usage · 3 conflict on land (the lane is left as it was).

set -uo pipefail

die() { echo "lane: $*" >&2; exit 1; }
usage() { sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

COMMON="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || die "not inside a git repository"
MAIN_ROOT="$(cd "$COMMON/.." && pwd -P)"
LANES_DIR="${LANES_DIR:-$(dirname "$MAIN_ROOT")/$(basename "$MAIN_ROOT")-lanes}"
STACK_MYSQL=api-workspace-mysql
g() { git -C "$MAIN_ROOT" "$@"; }

valid_id() { [[ $1 =~ ^[a-z0-9][a-z0-9-]{0,30}$ ]] || die "lane id '$1': use 1-31 lower-case letters, digits and dashes"; }
lane_dir() { echo "$LANES_DIR/$1"; }
lane_base() { g config --get "lane.$1.base" || echo main; }
# The test database verify.sh uses for a worktree, from its admin dir name. Keep in sync with TREE_DB in
# scripts/verify.sh.
lane_db() { # <worktree dir>
  local n; n="$(basename "$(git -C "$1" rev-parse --path-format=absolute --git-dir)")" || return 1
  n="api_workspace_test_$(printf '%s' "$n" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9\n' '_')"; echo "${n:0:64}"
}
mysql_ok() { [ "$(docker inspect -f '{{.State.Health.Status}}' "$STACK_MYSQL" 2>/dev/null)" = healthy ]; }
sql() { # <statement>: run as MySQL root inside the shared container (password never leaves it)
  docker exec -e SQL="$1" "$STACK_MYSQL" sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -N -B -e "$SQL"'
}
lane_dbs() { sql "SHOW DATABASES LIKE 'api\\_workspace\\_test\\_%'" 2>/dev/null; }
drop_db() { # only ever a per-tree test DB: never the dev DB or the main checkout's test DB
  [[ $1 =~ ^api_workspace_test_[a-z0-9_]+$ ]] || die "refusing to drop '$1': not a per-tree test database"
  sql "DROP DATABASE IF EXISTS \`$1\`" >/dev/null
}
mem_avail_mb() { awk '/^MemAvailable:/ {print int($2 / 1024)}' /proc/meminfo; }
# Measured 2026-11-11/12 (.claude/skills/lanes/SKILL.md "Memory"): outside Vitest a lane's checks run one at a
# time and peak near 0.95 GB (PHPUnit/PHPStan container ~0.93 GB, tsc ~0.9 GB), plus ~0.5 GB for its agent.
# Each lane's Vitest (2 workers in a 2g cap) waits in verify.sh's memory gate rather than counting here, so
# the count is docs/plans/overnight-v2.md §5's estimate: (available − 2.5 GB) / 1.4 GB, at most 6. The first
# test night measures the real per-lane numbers.
LANE_MB=1434; RESERVE_MB=2560; MAX_LANES=6
lanes_that_fit() { local n=$(( ($(mem_avail_mb) - RESERVE_MB) / LANE_MB )); [ "$n" -gt $MAX_LANES ] && n=$MAX_LANES; [ "$n" -lt 0 ] && n=0; echo "$n"; }
worktree_of_branch() { # the worktree that has <branch> checked out, if any
  g worktree list --porcelain | awk -v b="refs/heads/$1" '/^worktree /{w=substr($0,10)} $0=="branch " b {print w}'
}

cmd_new() {
  local id="${1:-}" base="${2:-main}" dir db
  [ -n "$id" ] || usage; valid_id "$id"
  dir="$(lane_dir "$id")"
  [ ! -e "$dir" ] || die "$dir already exists"
  g show-ref --verify -q "refs/heads/$base" || die "base '$base' is not a local branch (land moves it, so it must be one)"
  ! g show-ref --verify -q "refs/heads/lane/$id" || die "branch lane/$id already exists (an earlier lane not removed? scripts/lane.sh rm $id)"
  mysql_ok || die "the shared MySQL container is not up: run docker compose up -d in $MAIN_ROOT"
  mkdir -p "$LANES_DIR"
  g worktree add -q -b "lane/$id" "$dir" "$base" || die "git worktree add failed"
  g config "lane.$id.base" "$base"
  # Mount points for the shared vendor/ and node_modules (ours, so Docker doesn't create them as root).
  mkdir -p "$dir/backend/vendor" "$dir/frontend/node_modules" "$dir/node_modules"
  # The backend's local env files, for anything run inside the lane (verify.sh itself reads the main
  # checkout's). Copied, never printed.
  local f
  for f in .env .env.testing; do
    [ -f "$MAIN_ROOT/backend/$f" ] && install -m 600 "$MAIN_ROOT/backend/$f" "$dir/backend/$f"
  done
  # PHPStan's result cache: the container paths are the same, so the main checkout's cache is valid here.
  [ -d "$MAIN_ROOT/backend/storage/framework/cache/phpstan" ] \
    && cp -r "$MAIN_ROOT/backend/storage/framework/cache/phpstan" "$dir/backend/storage/framework/cache/" 2>/dev/null
  db="$(lane_db "$dir")"
  sql "CREATE DATABASE IF NOT EXISTS \`$db\`" >/dev/null || die "could not create the test database $db"
  echo "lane $id: $dir on lane/$id from $base ($(g rev-parse --short "$base")); test DB $db"
  local fit; fit="$(lanes_that_fit)"
  [ "$(count_lanes)" -le "$fit" ] || echo "lane: warning — $(count_lanes) lanes exist but memory fits $fit right now (scripts/lane.sh doctor)"
}

count_lanes() { g config --get-regexp '^lane\..*\.base$' 2>/dev/null | grep -c .; }

cmd_verify() {
  local id="${1:-}"; [ -n "$id" ] || usage; shift
  local dir; dir="$(lane_dir "$id")"; [ -d "$dir" ] || die "no lane $id"
  ( cd "$dir" && exec scripts/verify.sh "$@" )
}

cmd_land() {
  local id="${1:-}"; [ -n "$id" ] || usage; valid_id "$id"
  local dir base branch old new wt
  dir="$(lane_dir "$id")"; [ -d "$dir" ] || die "no lane $id"
  base="$(lane_base "$id")"; branch="lane/$id"
  exec 7>"$COMMON/lane-land.lock"; flock -w 600 7 || die "another land holds $COMMON/lane-land.lock"
  [ -z "$(git -C "$dir" status --porcelain --untracked-files=no)" ] || die "lane $id has uncommitted changes to tracked files: commit them first"
  local stray; stray="$(git -C "$dir" ls-files --others --exclude-standard -- backend frontend e2e | head -5 | tr '\n' ' ')"
  [ -z "$stray" ] || die "lane $id has code files that were never committed (the commit may not work without them): $stray"
  # Where the base will move. main moves only in the main checkout, only while that checkout is on main and has no
  # uncommitted edits: a free-agent run there sits on free/<token> (and lands with its own `git branch -f main`, which
  # a main moved under it would silently undo), and local edits there would mix with the landed code.
  wt="$(worktree_of_branch "$base")"
  if [ "$base" = main ]; then
    [ "$wt" = "$MAIN_ROOT" ] || die "main is not checked out in the main checkout ($MAIN_ROOT is on $(git -C "$MAIN_ROOT" rev-parse --abbrev-ref HEAD)): a run may be working there; land when it is back on main"
  fi
  if [ -n "$wt" ]; then
    [ -z "$(git -C "$wt" status --porcelain --untracked-files=no)" ] || die "$wt (where $base is checked out) has uncommitted changes to tracked files; nothing landed"
  fi
  [ ! -d "$(git -C "$dir" rev-parse --git-path rebase-merge)" ] && [ ! -d "$(git -C "$dir" rev-parse --git-path rebase-apply)" ] \
    || die "lane $id is in the middle of a rebase"
  if g merge-base --is-ancestor "$branch" "$base"; then echo "lane $id: nothing to land ($branch is already in $base)"; return 0; fi
  if ! g merge-base --is-ancestor "$base" "$branch"; then
    echo "lane $id: $base moved since the lane started; rebasing lane/$id onto $base ($(g rev-parse --short "$base"))"
    if ! git -C "$dir" rebase -q "$base" >/dev/null 2>&1; then
      local files; files="$(git -C "$dir" diff --name-only --diff-filter=U | tr '\n' ' ')"
      git -C "$dir" rebase --abort
      echo "CONFLICT lane $id: rebasing onto $base conflicts in: ${files:-(see git status)}. The lane is back as it was;"
      echo "  nothing landed. Land it later, serially: resolve in the lane (git -C $dir rebase $base), verify, land again."
      exit 3
    fi
    recheck "$dir" "$base" || die "checks failed on the rebased lane $id (log above); lane/$id is rebased but not landed"
  fi
  old="$(g rev-parse "$base")"; new="$(g rev-parse "$branch")"
  g merge-base --is-ancestor "$old" "$new" || die "$base is not an ancestor of $branch; not landing"
  [ "$(worktree_of_branch "$base")" = "$wt" ] || die "$base was checked out or switched elsewhere while landing; run land again"
  if [ -n "$wt" ]; then
    # Checked out somewhere (the main checkout, usually): move it with its working tree, fast-forward only;
    # git refuses (and nothing changes) if that checkout has local edits the move would overwrite.
    git -C "$wt" merge -q --ff-only "$new" || die "could not fast-forward $base in $wt (local edits there overlap the lane's files?); nothing landed"
  else # a base other than main that no worktree has checked out (main never gets here)
    g update-ref "refs/heads/$base" "$new" "$old" || die "$base moved while landing; run land again"
  fi
  echo "LANDED lane $id: $base $(git rev-parse --short "$old")..$(git rev-parse --short "$new") ($(g rev-list --count "$old..$new") commits)"
}

# The checks the lane's change gets after a rebase (no hook runs on a rebase): step back to the base (index and
# tree untouched), so the whole lane shows as changed, run the BASE's verify.sh on it (the lane can't weaken
# its own check), and step forward again. The same round trip scripts/free-agent-run.sh makes.
recheck() {
  local dir="$1" base="$2" head tmp rc
  head="$(git -C "$dir" rev-parse HEAD)"
  tmp="$(git -C "$dir" rev-parse --path-format=absolute --git-dir)/lane-verify.sh"
  git -C "$dir" show "$base:scripts/verify.sh" > "$tmp" || return 1
  trap 'git -C "$dir" reset -q --soft "$head"' EXIT
  git -C "$dir" reset -q --soft "$(g rev-parse "$base")"
  ( cd "$dir" && bash "$tmp" --changed ); rc=$?
  git -C "$dir" reset -q --soft "$head"; trap - EXIT
  [ "$(git -C "$dir" rev-parse HEAD)" = "$head" ] || { echo "lane: could not restore HEAD in $dir to $head" >&2; return 1; }
  return $rc
}

cmd_rm() {
  local id="${1:-}"; [ -n "$id" ] || usage; valid_id "$id"
  local dir base branch db=""
  dir="$(lane_dir "$id")"; base="$(lane_base "$id")"; branch="lane/$id"
  if [ -d "$dir" ]; then
    [ -z "$(git -C "$dir" status --porcelain)" ] \
      || die "lane $id has uncommitted or untracked work (git -C $dir status); commit or remove it yourself first"
    db="$(lane_db "$dir")"
    # Files owned by another user (root, written by a container started without --user) can't be deleted
    # without sudo, and this script never uses sudo. Move the folder aside (renaming needs only the parent,
    # which is ours) so the lane id is free again, finish the cleanup, and name the one command left.
    local foreign; foreign="$(find "$dir" ! -user "$(id -u)" -print -quit 2>/dev/null)"
    if [ -n "$foreign" ]; then
      local trash; trash="$LANES_DIR/.removed-$id-$(date +%Y%m%d-%H%M%S)"
      mv "$dir" "$trash" || die "could not move $dir aside"
      rm -f "$trash/.git"   # ours; without it git run in there would act on a later lane of the same name
      g worktree prune
      echo "lane $id: $trash holds files owned by another user (first: ${foreign#"$dir"/}). Run yourself: sudo rm -rf '$trash'"
    else
      g worktree remove "$dir" || die "git worktree remove $dir failed"
    fi
  fi
  if g show-ref --verify -q "refs/heads/$branch"; then
    if g merge-base --is-ancestor "$branch" "$base"; then
      g branch -q -D "$branch" && echo "lane $id: branch $branch deleted (it is in $base)"
    else
      echo "lane $id: branch $branch KEPT — it has commits that are not in $base"
    fi
  fi
  if [ -z "$db" ]; then echo "lane $id: no worktree, so its test DB name is unknown; scripts/lane.sh prune drops orphaned ones"
  elif mysql_ok; then drop_db "$db" && echo "lane $id: test DB $db dropped"
  else echo "lane: MySQL is down; test DB $db left (scripts/lane.sh prune later)"; fi
  g config --remove-section "lane.$id" 2>/dev/null
  rmdir "$LANES_DIR" 2>/dev/null
  echo "lane $id: removed"
}

cmd_status() {
  local any=0 id dir base branch ab dirty db
  while read -r key base; do
    id="${key#lane.}"; id="${id%.base}"; any=1
    dir="$(lane_dir "$id")"; branch="lane/$id"
    if [ ! -d "$dir" ]; then echo "$id  (no worktree at $dir)  base=$base"; continue; fi
    ab="$(g rev-list --left-right --count "$base...$branch" 2>/dev/null | awk '{print "+" $2 " -" $1}')"
    dirty="$(git -C "$dir" status --porcelain | grep -c .)"
    db="$(lane_db "$dir")"
    echo "$id  $dir  $branch vs $base: $ab  uncommitted=$dirty  testdb=$db$(lane_dbs | grep -qx "$db" || echo ' (missing)')"
  done < <(g config --get-regexp '^lane\..*\.base$' 2>/dev/null)
  [ "$any" = 1 ] || echo "no lanes"
  local running; running="$(docker ps --filter label=api-workspace.tree --format '{{.Label "api-workspace.tree"}} {{.Image}} {{.RunningFor}}' 2>/dev/null)"
  [ -z "$running" ] || { echo "check containers running:"; echo "$running" | sed 's/^/  /'; }
}

cmd_doctor() {
  local bad=0 p
  ok() { echo "ok    $*"; }; no() { echo "FAIL  $*"; bad=1; }
  docker info >/dev/null 2>&1 && ok "docker running" || { no "docker not running"; exit 1; }
  mysql_ok && ok "shared MySQL ($STACK_MYSQL) healthy" || no "shared MySQL not healthy: docker compose up -d in $MAIN_ROOT"
  p="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$STACK_MYSQL" 2>/dev/null)"
  [ -n "$p" ] && docker network inspect "${p}_app" >/dev/null 2>&1 && ok "network ${p}_app" || no "compose network not found"
  for i in api-workspace-app api-workspace-frontend; do docker image inspect "$i" >/dev/null 2>&1 && ok "image $i" || no "image $i missing: docker compose build"; done
  for v in frontend-node-modules root-node-modules; do docker volume inspect "${p}_$v" >/dev/null 2>&1 && ok "volume ${p}_$v" || no "volume ${p}_$v missing: docker compose up -d frontend"; done
  [ -f "$MAIN_ROOT/backend/vendor/autoload.php" ] && ok "main checkout's backend/vendor" || no "no backend/vendor in $MAIN_ROOT: docker compose exec app composer install"
  local want have
  want="$(sha1sum "$MAIN_ROOT/frontend/package-lock.json" | cut -d' ' -f1)"
  have="$(docker run --rm --entrypoint cat -v "${p}_frontend-node-modules:/nm:ro" api-workspace-frontend /nm/.lockfile-sha1 2>/dev/null)"
  [ "$want" = "$have" ] && ok "frontend node_modules volume matches package-lock.json" || no "frontend node_modules volume is stale: docker compose up -d frontend (its entrypoint reinstalls)"
  for d in .tmp .vite .vite-temp; do
    docker run --rm --entrypoint test -v "${p}_frontend-node-modules:/nm:ro" api-workspace-frontend -d "/nm/$d" 2>/dev/null \
      && ok "node_modules/$d exists (lanes mount a tmpfs there)" || no "node_modules/$d missing: run scripts/verify.sh --full once in the main checkout"
  done
  local avail fit; avail="$(mem_avail_mb)"; fit="$(lanes_that_fit)"
  echo "info  memory: ${avail} MB available, $(nproc) cores, load $(cut -d' ' -f1 /proc/loadavg) — lanes that fit now: $fit (max $MAX_LANES; see the lanes skill)"
  [ "$fit" -ge 1 ] || no "not enough free memory for even one lane"
  echo "info  lanes: $(count_lanes) ($(g config --get-regexp '^lane\..*\.base$' 2>/dev/null | sed 's/^lane\.//; s/\.base / from /' | tr '\n' ',' | sed 's/,$//'))"
  if mysql_ok; then
    local known db
    known="$(g worktree list --porcelain | sed -n 's/^worktree //p' | while read -r w; do [ "$w" = "$MAIN_ROOT" ] || lane_db "$w" 2>/dev/null; done)"
    for db in $(lane_dbs); do
      if printf '%s\n' "$known" | grep -qx "$db"; then ok "test DB $db (worktree exists)"; else echo "warn  test DB $db has no worktree (scripts/lane.sh prune drops it)"; fi
    done
  fi
  return $bad
}

cmd_prune() {
  # A lane's settings outlive it when its removal was cut short; count_lanes would still count it.
  # Needs no MySQL, so it runs first.
  local id wts n=0
  wts="$(g worktree list --porcelain | sed -n 's/^worktree //p')"
  for id in $(g config --get-regexp '^lane\..*\.base$' 2>/dev/null | sed 's/^lane\.\(.*\)\.base .*/\1/'); do
    printf '%s\n' "$wts" | grep -qx "$(lane_dir "$id")" && continue
    g show-ref --verify -q "refs/heads/lane/$id" && continue
    g config --remove-section "lane.$id" && echo "removed the settings of gone lane $id" && n=$((n + 1))
  done
  echo "prune: $n leftover lane setting(s) removed"
  mysql_ok || die "MySQL is down: test DBs not checked (docker compose up -d mysql, then prune again)"
  local known db; n=0
  known="$(g worktree list --porcelain | sed -n 's/^worktree //p' | while read -r w; do [ "$w" = "$MAIN_ROOT" ] || lane_db "$w" 2>/dev/null; done)"
  for db in $(lane_dbs); do
    printf '%s\n' "$known" | grep -qx "$db" && continue
    drop_db "$db" && echo "dropped $db" && n=$((n + 1))
  done
  echo "prune: $n test DB(s) dropped"
}

cmd_run() { # <id|dir> php|fe <command…>: the same containers verify.sh uses for that tree
  local t="${1:-}" kind="${2:-}"; [ -n "$t" ] && [ -n "$kind" ] && [ $# -ge 3 ] || usage; shift 2
  local dir="$t"; [ -d "$dir" ] || dir="$(lane_dir "$t")"; [ -d "$dir" ] || die "no lane or directory $t"
  dir="$(cd "$(git -C "$dir" rev-parse --show-toplevel)" && pwd -P)" || die "$t is not inside a worktree"   # "." from anywhere in a lane
  [ "$dir" != "$MAIN_ROOT" ] || die "that is the main checkout: use docker compose there"
  local p name db env=() vendor=()
  p="$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$STACK_MYSQL" 2>/dev/null)"; [ -n "$p" ] || die "stack not up"
  name="$(basename "$(git -C "$dir" rev-parse --path-format=absolute --git-dir)")"; db="$(lane_db "$dir")"
  case "$kind" in
    php)
      [ -f "$MAIN_ROOT/backend/.env.testing" ] && env+=(--env-file "$MAIN_ROOT/backend/.env.testing")
      env+=(--env-file "$MAIN_ROOT/backend/.env")
      [ -f "$dir/backend/vendor/autoload.php" ] || vendor=(-v "$MAIN_ROOT/backend/vendor:/var/www/html/vendor:ro")
      exec docker run --rm -i --network "${p}_app" --label "api-workspace.tree=$name" --memory "${VERIFY_PHP_MEM_LIMIT:-2g}" \
        --user "$(id -u):$(id -g)" "${env[@]}" -e TREE_DB="$db" -v "$dir/backend:/var/www/html" "${vendor[@]}" -w /var/www/html \
        api-workspace-app sh -c 'cred="$(php -r "echo rawurlencode((string) getenv(\"DB_USERNAME\")), \":\", rawurlencode((string) getenv(\"DB_PASSWORD\"));")"
          export DB_URL="mysql://$cred@${DB_HOST:-mysql}:${DB_PORT:-3306}/$TREE_DB"; exec "$@"' sh "$@" ;;
    fe)
      # As the owner, never root: anything the command writes in the lane stays removable without sudo.
      exec docker run --rm -i --label "api-workspace.tree=$name" --memory "${VERIFY_MEM_LIMIT:-2g}" \
        --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$dir:/workspace" \
        -v "${p}_root-node-modules:/workspace/node_modules:ro" -v "${p}_frontend-node-modules:/workspace/frontend/node_modules:ro" \
        --tmpfs /workspace/frontend/node_modules/.tmp:rw,mode=1777 --tmpfs /workspace/frontend/node_modules/.vite:rw,mode=1777 \
        --tmpfs /workspace/frontend/node_modules/.vite-temp:rw,mode=1777 -w /workspace/frontend api-workspace-frontend "$@" ;;
    *) usage ;;
  esac
}

case "${1:-}" in
  new) shift; cmd_new "$@" ;;
  verify) shift; cmd_verify "$@" ;;
  land) shift; cmd_land "$@" ;;
  rm) shift; cmd_rm "$@" ;;
  status) cmd_status ;;
  doctor) cmd_doctor ;;
  prune) cmd_prune ;;
  path) [ -n "${2:-}" ] || usage; valid_id "$2"; lane_dir "$2" ;;
  run) shift; cmd_run "$@" ;;
  *) usage ;;
esac
