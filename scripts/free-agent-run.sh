#!/usr/bin/env bash
# Run ONE plan from docs/plans/ through the free implementing agent (OpenCode) and check the result
# mechanically, so the agent never grades its own work. Used by the free-agent-run skill; costs no
# model tokens itself.
#
#   scripts/free-agent-run.sh <plan-id>                     implement docs/plans/<plan-id>.md
#   scripts/free-agent-run.sh <plan-id> --fix <findings.md> apply review findings to that item (same session)
#
# Env: FREE_AGENT_MODEL (default opencode/deepseek-v4.1-flash-free), FREE_AGENT_TIMEOUT seconds (default 2700),
#      FREE_AGENT_ATTEMPTS (default 5 start-up tries), FREE_AGENT_STANDALONE=1 for a private OpenCode server,
#      FREE_AGENT_IGNORE="<commit hashes>" commits (the items this one depends on) left out of the stale check.
# Exit: 0 OK · 2 preflight refused · 10 BLOCKED (agent stopped, work left in tree) · 11 FAILED (a check failed)
#       · 12 STALE (files the plan touches changed since it was written) · 13 LIMIT (the model provider's usage
#       limit is reached: stop and wait or switch FREE_AGENT_MODEL, don't escalate) · 14 BUSY (another
#       verify.sh run held the lock for 10 minutes; the agent's commit is intact).
# Every report line carries start=<hash>, the commit the item started from. Never resets the working tree,
# stashes or discards; its only history moves are two `git reset --soft` round trips around the verify run.

set -uo pipefail

ID="${1:-}"; shift || true
FIX_FILE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --fix) [ $# -ge 2 ] || { echo "--fix needs a findings file" >&2; exit 2; }; FIX_FILE="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$ID" ] || { echo "usage: $0 <plan-id> [--fix <findings.md>]" >&2; exit 2; }

ROOT="$(git rev-parse --show-toplevel)"; cd "$ROOT" || exit 2
PLAN="docs/plans/$ID.md"
MODEL="${FREE_AGENT_MODEL:-opencode/deepseek-v4.1-flash-free}"
TIMEOUT="${FREE_AGENT_TIMEOUT:-2700}"
ATTEMPTS="${FREE_AGENT_ATTEMPTS:-5}"
STATE="$(git rev-parse --git-dir)/free-agent"; mkdir -p "$STATE"
LOG="$STATE/$ID.$(date +%Y%m%d-%H%M%S).log"
SESSION_FILE="$STATE/$ID.session"
# Keep in sync with .githooks/pre-commit and .opencode/plugins/guard.js.
FORBIDDEN_RE='^(docs/plans/|scripts/|\.githooks/|\.claude/|\.opencode/|opencode\.json|backend/phpstan|azure-pipelines|\.github/|cicd/|docs/rules/)|(^|/)CLAUDE\.md$|(^|/)\.env(\.|$)'

refuse() { echo "REFUSED $ID: $*"; exit 2; }

# ---- preflight -------------------------------------------------------------------------------
[ -f "$PLAN" ] || refuse "$PLAN not found"
[ -z "$FIX_FILE" ] || [ -f "$FIX_FILE" ] || refuse "findings file $FIX_FILE not found"
command -v opencode >/dev/null || refuse "opencode is not installed"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
case "$BRANCH" in free/*) ;; *) refuse "on '$BRANCH'; the free agent only commits on a free/* branch" ;; esac
git diff --quiet HEAD -- || refuse "tracked files have uncommitted changes; stash or commit them first"
[ -z "$(git ls-files -u)" ] || refuse "merge conflicts in the tree"
if [ -n "$FIX_FILE" ]; then
  [ -f "$SESSION_FILE" ] || refuse "no earlier session recorded for $ID; nothing to fix"
else
  rm -f "$SESSION_FILE"
fi

# The plan records the commit it was written against and the paths it touches.
BASE="$(sed -n 's/^Planned against:[[:space:]]*\([0-9a-f]\{7,40\}\).*/\1/p' "$PLAN" | head -1)"
TOUCHES="$(sed -n 's/^Touches:[[:space:]]*//p' "$PLAN" | head -1)"
[ -n "$BASE" ] && [ -n "$TOUCHES" ] || refuse "$PLAN needs 'Planned against: <hash>' and 'Touches: <paths>' lines"
git cat-file -e "$BASE^{commit}" 2>/dev/null || refuse "planned-against commit $BASE is unknown to this repo"
IFS=',' read -ra PATHS <<< "$TOUCHES"
for i in "${!PATHS[@]}"; do PATHS[i]="$(echo "${PATHS[i]}" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"; done

START="$(git rev-parse HEAD)"
START_SHORT="$(git rev-parse --short HEAD)"

if [ -z "$FIX_FILE" ]; then
  # Stale = someone else changed the plan's files between planning and the moment this branch was cut.
  # Commits made on the branch itself are this run's own earlier items (their order and `Depends on:`
  # cover them); commits of dependencies can also be passed in FREE_AGENT_IGNORE.
  STALE=""
  MAIN="$(git rev-parse --verify -q main >/dev/null && echo main || echo master)"
  POINT="$(git merge-base HEAD "$MAIN" 2>/dev/null || echo "$START")"
  git merge-base --is-ancestor "$BASE" "$POINT" 2>/dev/null || POINT="$BASE"
  for p in "${PATHS[@]}"; do
    [ -n "$p" ] || continue
    for c in $(git log --format=%H "$BASE..$POINT" -- "$p"); do
      skip=0
      for ig in ${FREE_AGENT_IGNORE:-}; do [ "$(git rev-parse --verify -q "$ig^{commit}")" = "$c" ] && skip=1; done
      [ "$skip" = 1 ] || STALE="$STALE $(git show --format= --name-only "$c" -- "$p" | head -3 | tr '\n' ' ')"
    done
  done
  if [ -n "${STALE// /}" ]; then
    echo "STALE $ID start=$START_SHORT: changed since the plan was written ($BASE):$STALE"
    echo "Re-plan this item (or confirm the plan still holds) before running it."
    exit 12
  fi
fi

# Untracked files that exist now are not the agent's; anything new afterwards is.
UNTRACKED_BEFORE="$STATE/$ID.untracked-before"
git ls-files --others --exclude-standard | sort > "$UNTRACKED_BEFORE"

# ---- run the agent ---------------------------------------------------------------------------
if [ -n "$FIX_FILE" ]; then
  SESSION="$(cat "$SESSION_FILE")"
  PROMPT="Read docs/plans/AGENT.md again. The reviewer found problems in your work on docs/plans/$ID.md. Apply every finding in $FIX_FILE exactly (read it first), run scripts/verify.sh once after your last edit, and make one new commit with the same report format. Do not change anything the findings don't mention. End with the RESULT line."
else
  SESSION="(new)"
  PROMPT="Read docs/plans/AGENT.md, then implement docs/plans/$ID.md exactly as the card says. End with the RESULT line."
fi

pid=""; RESTORE_TO=""
cleanup() {
  [ -z "$pid" ] || { kill "$pid" 2>/dev/null; pkill -P "$pid" 2>/dev/null; }
  # Killed in the middle of the verify step: put HEAD back on the agent's commit.
  [ -z "$RESTORE_TO" ] || [ "$(git rev-parse HEAD)" = "$RESTORE_TO" ] || git reset --soft "$RESTORE_TO" -q
}
trap cleanup EXIT

limit_hit() { # true when the log's tail is OpenCode's own provider-limit error
  tail -n 20 "$LOG" | sed 's/\x1b\[[0-9;]*m//g' | grep -aiqE '^Error:.*(usage limit|rate.?limit|quota)'
}

started=0
for attempt in $(seq 1 "$ATTEMPTS"); do
  TITLE="pb-$ID-$(date +%s)-a$attempt"
  FLAGS=(--auto -m "$MODEL")
  if [ -n "$FIX_FILE" ]; then FLAGS+=(-s "$SESSION"); else FLAGS+=(--title "$TITLE"); fi
  [ "${FREE_AGENT_STANDALONE:-0}" = 1 ] && FLAGS+=(--standalone)
  : > "$LOG"
  POSTBOY_AGENT=opencode timeout --kill-after=20 "$TIMEOUT" opencode run "${FLAGS[@]}" "$PROMPT" > "$LOG" 2>&1 &
  pid=$!
  # OpenCode sometimes stalls before producing any output; give it 120s to start, then retry.
  for _ in $(seq 1 40); do
    grep -aq '> build' "$LOG" && { started=1; break; }
    kill -0 "$pid" 2>/dev/null || break
    sleep 3
  done
  if [ "$started" = 1 ]; then break; fi
  # Not started: either still silent (stalled) or it exited without ever answering (provider error).
  if limit_hit; then
    echo "LIMIT $ID start=$START_SHORT model=$MODEL"
    echo "  the model provider's usage limit was reached; wait or switch FREE_AGENT_MODEL (tree left as is)"
    echo "  log: $LOG"; exit 13
  fi
  echo "attempt $attempt: no answer from OpenCode, restarting"
  kill "$pid" 2>/dev/null; pkill -P "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; pid=""
  # Free providers stall in bursts; waiting a little between tries beats hammering them.
  [ "$attempt" = "$ATTEMPTS" ] || sleep 45
done
[ "$started" = 1 ] || { echo "FAILED $ID start=$START_SHORT: OpenCode never answered ($ATTEMPTS attempts). Log: $LOG"; exit 11; }
wait "$pid"; rc=$?; pid=""

if [ -z "$FIX_FILE" ]; then
  # A session id chosen by us is rejected (OpenCode answers "usage limit reached"), so the session was
  # named with a title; look its id up now. The fix round resumes it by that id.
  SESSION="$(opencode session list --format json -n 30 2>/dev/null | TITLE="$TITLE" python3 -c "
import json,os,sys
try: d=json.load(sys.stdin)
except Exception: d=[]
print(next((s['id'] for s in d if s.get('title')==os.environ['TITLE']),''))")"
  if [ -n "$SESSION" ]; then echo "$SESSION" > "$SESSION_FILE"; else SESSION="(unknown)"; fi
fi

clean="$(sed 's/\x1b\[[0-9;]*m//g' "$LOG")"
# Models often wrap the line in bold or backticks; strip that before matching.
RESULT="$(printf '%s\n' "$clean" | grep -aE '^[[:space:]*`>-]*RESULT: (DONE|BLOCKED)' | tail -1 | sed -E 's/^[^R]*//; s/[*`[:space:]]+$//')"

report() { # status code detail
  echo "$1 $ID start=$START_SHORT model=$MODEL session=$SESSION"
  echo "  $3"
  echo "  log: $LOG"
  exit "$2"
}

if [ -z "$RESULT" ] && limit_hit; then
  report LIMIT 13 "the model provider's usage limit was reached; wait or switch FREE_AGENT_MODEL (tree left as is)"
fi
[ "$rc" != 124 ] && [ "$rc" != 137 ] || report FAILED 11 "timed out after ${TIMEOUT}s; work so far is left in the tree"
case "$RESULT" in
  "RESULT: BLOCKED"*) report BLOCKED 10 "${RESULT#RESULT: } (work left in the tree)" ;;
  "RESULT: DONE"*) ;;
  *) report FAILED 11 "agent ended without a RESULT line (exit $rc); last lines: $(printf '%s\n' "$clean" | tail -3 | tr '\n' ' ' | cut -c1-300)" ;;
esac

# ---- mechanical checks (the agent's own claims are not trusted) ----------------------------------
[ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || report FAILED 11 "the agent left branch $BRANCH"
NEW="$(git rev-list "$START..HEAD" | wc -l)"
[ "$NEW" = 1 ] || report FAILED 11 "expected exactly one new commit, found $NEW"
[ "$(git rev-parse HEAD~1)" = "$START" ] || report FAILED 11 "the new commit does not sit directly on $START_SHORT (history was rewritten)"
HEAD_HASH="$(git rev-parse --short HEAD)"
[ -z "$(git status --porcelain --untracked-files=no)" ] || report FAILED 11 "commit $HEAD_HASH left tracked files modified: $(git status --porcelain --untracked-files=no | head -5 | tr '\n' ' ')"
ORPHANS="$(git ls-files --others --exclude-standard | sort | comm -13 "$UNTRACKED_BEFORE" - | head -5 | tr '\n' ' ')"
[ -z "$ORPHANS" ] || report FAILED 11 "files created but never committed (the commit may not work without them): $ORPHANS"

FILES="$(git diff --no-renames --name-only "$START..HEAD")"
FORBIDDEN="$(printf '%s\n' "$FILES" | grep -E "$FORBIDDEN_RE" | grep -vE '\.env(\.testing)?\.example$' || true)"
[ -z "$FORBIDDEN" ] || report FAILED 11 "commit $HEAD_HASH changes files the agent must not touch: $(echo $FORBIDDEN)"

MSG="$(git log -1 --format=%B)"
for key in 'Verification:' 'Decisions:' 'Docs:'; do
  printf '%s\n' "$MSG" | grep -q "^$key" || report FAILED 11 "commit $HEAD_HASH message lacks the '$key' report line"
done
printf '%s\n' "$MSG" | grep -qi '^Co-Authored-By:' && report FAILED 11 "commit $HEAD_HASH carries a Co-Authored-By line; the agent must not claim to be Claude (the coordinator adds the real attribution when it squashes)"

# verify.sh only looks at changes against HEAD, and the tree is clean after the commit. So step back to
# the start commit (index and tree untouched), so the whole item shows as changed, verify, and step
# forward again. A green run is recorded, so the coordinator's later squash commit reuses it.
# The checker is run from the start commit's copy, so an edit to scripts/verify.sh can't weaken its own
# check, and files hidden from `git status` with skip-worktree/assume-unchanged are refused.
HIDDEN="$(git ls-files -v | grep -E '^[a-zS]' | head -3 | tr '\n' ' ')"
[ -z "$HIDDEN" ] || report FAILED 11 "files are hidden from git status (skip-worktree/assume-unchanged): $HIDDEN"
git show "$START:scripts/verify.sh" > "$STATE/verify.start.sh" 2>/dev/null || report FAILED 11 "no scripts/verify.sh at $START_SHORT"
HEAD_FULL="$(git rev-parse HEAD)"
RESTORE_TO="$HEAD_FULL"
git reset --soft "$START" -q
# Another run may hold the verify lock for a while (the owner's own checks): wait up to ~10 minutes.
for _ in 1 2 3 4 5 6 7 8 9 10; do
  bash "$STATE/verify.start.sh" > "$STATE/$ID.verify.log" 2>&1
  vrc=$?
  { [ "$vrc" != 0 ] && grep -aq 'verify.lock' "$STATE/$ID.verify.log"; } || break
  sleep 60
done
git reset --soft "$HEAD_FULL" -q
RESTORE_TO=""
[ "$(git rev-parse HEAD)" = "$HEAD_FULL" ] || report FAILED 11 "could not restore HEAD to $HEAD_HASH after verifying"
if [ "$vrc" != 0 ]; then
  grep -aq 'verify.lock' "$STATE/$ID.verify.log" && report BUSY 14 "another verify.sh run held the lock for 10 minutes; the commit $HEAD_HASH itself is intact, ask the owner whether to wait and run the verification by hand"
  report FAILED 11 "scripts/verify.sh failed on commit $HEAD_HASH (exit $vrc); tail: $(tail -5 "$STATE/$ID.verify.log" | tr '\n' ' ' | cut -c1-300)"
fi

OUTSIDE=""
while IFS= read -r f; do
  [ -n "$f" ] || continue
  inplan=0
  for p in "${PATHS[@]}"; do
    [ -n "$p" ] || continue
    case "$f" in "$p"|"${p%/}"/*) inplan=1; break ;; esac
  done
  [ "$inplan" = 1 ] || OUTSIDE="$OUTSIDE $f"
done <<< "$FILES"

echo "OK $ID start=$START_SHORT model=$MODEL session=$SESSION"
if [ -n "$FIX_FILE" ]; then VERIFIED="verify.sh green on the fix"; else VERIFIED="verify.sh green on the whole item"; fi
echo "  commit $HEAD_HASH: $(git log -1 --format=%s), $(printf '%s\n' "$FILES" | grep -c .) files, $VERIFIED"
[ -z "$OUTSIDE" ] || echo "  outside the plan's Touches list (reviewer: check these):$OUTSIDE"
echo "  log: $LOG"
exit 0
