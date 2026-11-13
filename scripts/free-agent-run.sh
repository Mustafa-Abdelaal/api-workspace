#!/usr/bin/env bash
# Run ONE plan from docs/plans/ through the free implementing agent (OpenCode) and check the result
# mechanically, so the agent never grades its own work. Used by the free-agent-run skill; costs no
# model tokens itself.
#
#   scripts/free-agent-run.sh <plan-id>                     implement docs/plans/<plan-id>.md
#   scripts/free-agent-run.sh <plan-id> --fix <findings.md> apply review findings to that item (same session)
#   scripts/free-agent-run.sh <plan-id> --review <out.md> --base <commit>
#                                                           a free model reviews the item's commits (<commit>..HEAD)
#                                                           in a new session and changes nothing; its findings that
#                                                           quote the code (scripts/night/findings.py filter) go
#                                                           to <out.md>. Pass a model other than the builder's in
#                                                           FREE_AGENT_MODEL. Prints REVIEWED ... kept=<n>.
#
#   scripts/free-agent-run.sh --status [<plan-id>]          is a run alive, is it making progress, what is it doing
#   scripts/free-agent-run.sh --ensure-idle                 stop leftover OpenCode runs and the background service
#
# One call, one answer: run it in the background and read only its summary. It never needs polling: it
# watches the agent itself (below) and always ends. The agent phase (every model together) stops at
# FREE_AGENT_DEADLINE seconds after the start; the mechanical checks after it (verify.sh, which may also wait
# up to ~10 minutes for the verify lock) come on top, and the status file's heartbeat keeps beating during them
# for at most FREE_AGENT_VERIFY_MAX seconds.
#
# Models: docs/plans/free-models.txt, in order. Only ids ending in -free or :free are ever used. A model that
#      can't answer, hits a limit or a network error, or stalls (even mid-task, then the same session carries
#      on from its progress file) is skipped for 45 minutes and the next one takes over. Exit 13 only when
#      none is left.
# Watchdog: every FREE_AGENT_POLL seconds the runner looks for a sign of life: new output in the log (not
#      counting the "> build" header and "Error:" lines, which a provider that keeps timing out prints forever),
#      a change in the working tree or the progress file, or a shell that one of the agent's tools started and
#      that is still running (tests, verify.sh; for at most FREE_AGENT_TOOL_MAX seconds). The agent's processes
#      are found by parent links, not by session: OpenCode starts its server and every tool command detached
#      (a session of their own), and only the parent link survives that. No sign for FREE_AGENT_STALL seconds
#      (FREE_AGENT_STALL_ERR when the last thing the log printed is a provider error, i.e. the agent has not
#      recovered) means stalled: the agent and everything it started are killed and the next model carries on.
#      An attempt that uses up FREE_AGENT_TIMEOUT is resumed the same way while at least 10 minutes of the
#      item's deadline are left (the model is not marked bad). Once the agent has made its one commit, no
#      other model takes over: the commit is judged by the checks, with or without a well-formed RESULT line.
# OpenCode runs with a private server (--standalone), so when the run ends nothing of it is left behind and the
#      background service (the "running" indicator) is never started. FREE_AGENT_SERVICE=1 restores the shared
#      background service.
# Progress file: .git/free-agent/<plan-id>.progress.md, made from the plan's Steps. The agent ticks each task the
#      moment it is done and writes the differences from the plan and what it found; a resumed run continues at the
#      first unticked task, and the reviewer reads the file before the diff.
# Env: FREE_AGENT_MODEL (one id, or several one per line, replaces the file), FREE_AGENT_TIMEOUT seconds per
#      model attempt (default 2700), FREE_AGENT_DEADLINE seconds for the whole item across all models (default
#      2x the timeout), FREE_AGENT_STALL (default 600), FREE_AGENT_STALL_ERR (default 240), FREE_AGENT_TOOL_MAX
#      (default 1500), FREE_AGENT_VERIFY_MAX (default 3600, how long the heartbeat keeps beating during the
#      checks), FREE_AGENT_POLL (default 20), FREE_AGENT_ATTEMPTS (default 3 silent-start tries per
#      model), FREE_AGENT_IGNORE="<commit hashes>" commits made outside this run (e.g. merged from elsewhere)
#      left out of the stale check. This run's own commits (everything after the commit the free/* branch was
#      cut from) are never stale; the OK summary lists the ones that touched the plan's files.
# Untracked files under docs/plans/ (the next item's plan) are ignored by every check: the agent can't write there.
# Exit: 0 OK · 2 preflight refused · 10 BLOCKED (agent stopped, work left in tree) · 11 FAILED (a check failed)
#       · 12 STALE (files the plan touches changed since it was written) · 13 LIMIT (no free model could finish:
#       wait, or give the item to a Sonnet worker) · 14 BUSY (another
#       verify.sh run held the lock for 10 minutes; the agent's commit is intact).
# Every report line carries start=<hash>, the commit the item started from. Never resets the working tree,
# stashes or discards; its only history moves are two `git reset --soft` round trips around the verify run. The one
# exception is --review: it starts on a clean tree, and any edit the reviewer made anyway is put back (tracked files
# restored, files it created removed) so the builder's work is exactly as it was.

set -uo pipefail
# A stopped background task sends TERM: turn it into a normal exit so the cleanup below runs and the agent
# (and everything it started) never outlives the runner.
trap 'exit 143' TERM INT HUP

ROOT="$(git rev-parse --show-toplevel)"; cd "$ROOT" || exit 2
STATE="$(git rev-parse --git-dir)/free-agent"; mkdir -p "$STATE"
# Lanes (scripts/lane.sh, the lanes skill): FREE_AGENT_LANE=<id>, run inside that lane's worktree, keeps the
# state per lane under the shared git dir, commits on the branch lane/<id>, and sees and stops only the OpenCode
# processes working in this worktree, so one lane never kills another lane's agent.
LANE="${FREE_AGENT_LANE:-}"
if [ -n "$LANE" ]; then
  [[ $LANE =~ ^[a-z0-9][a-z0-9-]{0,30}$ ]] || { echo "FREE_AGENT_LANE '$LANE' is not a lane id" >&2; exit 2; }
  [ "$(pwd -P)" = "$(cd "$(git rev-parse --git-common-dir)/.." && pwd -P)" ] && { echo "FREE_AGENT_LANE is set but this is the main checkout; run it in the lane's worktree" >&2; exit 2; }
  STATE="$(git rev-parse --path-format=absolute --git-common-dir)/free-agent/lanes/$LANE"; mkdir -p "$STATE"
fi
TIMEOUT="${FREE_AGENT_TIMEOUT:-2700}"
DEADLINE="${FREE_AGENT_DEADLINE:-$(( TIMEOUT * 2 ))}"
ATTEMPTS="${FREE_AGENT_ATTEMPTS:-3}"
POLL="${FREE_AGENT_POLL:-20}"
STALL="${FREE_AGENT_STALL:-600}"
STALL_ERR="${FREE_AGENT_STALL_ERR:-240}"
TOOL_MAX="${FREE_AGENT_TOOL_MAX:-1500}"
VERIFY_MAX="${FREE_AGENT_VERIFY_MAX:-3600}"
RUN_STARTED="$(date +%s)"
# Every OpenCode call uses a private server unless the owner asks for the shared background service: a
# private server ends with its client, so a stopped run can't keep editing the tree, and the service (the
# "running" indicator) is never started behind the owner's back. Even `opencode session list` starts it.
OC_FLAG=(--standalone); [ "${FREE_AGENT_SERVICE:-0}" = 1 ] && OC_FLAG=()

# ---- what is running -------------------------------------------------------------------------
# Agent runs and their servers only (`opencode run|serve`), not an interactive OpenCode window. That includes
# every `opencode run` of any project and the background service (`opencode serve --service`) an interactive
# window connects to: while the owner has OpenCode open the runner refuses to start (the owner's rule is
# that nothing works while OpenCode runs), and --ensure-idle and the end-of-run sweep stop those too.
oc_procs() {
  local p
  for p in $(pgrep -x opencode 2>/dev/null); do
    ps -o args= -p "$p" 2>/dev/null | grep -qE '/opencode (run|serve)( |$)' || continue
    # In a lane: only the ones working in this worktree.
    if [ -n "$LANE" ]; then case "$(readlink "/proc/$p/cwd" 2>/dev/null)/" in "$(pwd -P)"/*) ;; *) continue ;; esac; fi
    echo "$p"
  done
  return 0
}
active_runs() { # "<id> <runner pid>" for every runner that is still alive
  local f r fa
  # Plus the runners that kill each other's OpenCode: without a lane, every lane's (the plain sweep would stop
  # their agents); in a lane, the main checkout's (its sweep stops every OpenCode). Other lanes don't count.
  fa="$(git rev-parse --path-format=absolute --git-common-dir)/free-agent"
  for f in "$STATE"/*.run $([ -n "$LANE" ] && echo "$fa"/*.run || echo "$fa"/lanes/*/*.run); do
    [ -f "$f" ] || continue
    r="$(sed -n 's/^runner=//p' "$f")"
    [ -n "$r" ] && kill -0 "$r" 2>/dev/null && tr '\0' ' ' < "/proc/$r/cmdline" 2>/dev/null | grep -q 'free-agent-run' \
      && echo "$(basename "$f" .run) $r"
  done
  return 0
}
service_state() { opencode service status 2>&1 | head -1; }
stop_leftovers() { # kill stray agent runs, then stop the background service
  local p
  for p in $(oc_procs); do kill -TERM "$p" 2>/dev/null; done
  [ -z "$(oc_procs)" ] || { sleep 2; for p in $(oc_procs); do kill -KILL "$p" 2>/dev/null; done; }
  [ -n "$LANE" ] || opencode service stop >/dev/null 2>&1 || true   # a lane leaves the shared service alone
}
meaningful_tail() { # the last line of agent output that says what it is doing
  sed 's/\x1b\[[0-9;]*m//g' "$1" 2>/dev/null | grep -avE '^(> build|Error:)|^[[:space:]]*$' | tail -1 | cut -c1-110
}
progress_counts() { # "<ticked>/<total>" of a progress file
  local t o; t="$(grep -c '^- \[x\]' "$1" 2>/dev/null)"; o="$(grep -c '^- \[ \]' "$1" 2>/dev/null)"
  echo "${t:-0}/$(( ${t:-0} + ${o:-0} ))"
}

case "${1:-}" in
  --ensure-idle)
    runs="$(active_runs)"
    [ -z "$runs" ] || { echo "BUSY: a runner is still working ($runs); it ends on its own, or stop that runner first"; exit 1; }
    stop_leftovers
    left="$(oc_procs | tr '\n' ' ')"
    [ -z "$left" ] || { echo "NOT IDLE: OpenCode processes left: $left"; exit 1; }
    echo "IDLE: no OpenCode run or server; background service: $(service_state)"; exit 0 ;;
  --status)
    ids="${2:-}"; any=0
    for f in "$STATE"/${ids:-*}.run; do
      [ -f "$f" ] || continue
      id="$(basename "$f" .run)"; r="$(sed -n 's/^runner=//p' "$f")"
      if [ -n "$r" ] && kill -0 "$r" 2>/dev/null; then
        any=1; lg="$(sed -n 's/^log=//p' "$f")"
        age=$(( $(date +%s) - $(stat -c %Y "$f") ))
        echo "RUNNING $id model=$(sed -n 's/^model=//p' "$f") phase=$(sed -n 's/^phase=//p' "$f") up=$(( $(date +%s) - $(sed -n 's/^started=//p' "$f") ))s quiet=$(sed -n 's/^quiet=//p' "$f")s/$(sed -n 's/^limit=//p' "$f")s tool=$(sed -n 's/^tool=//p' "$f") progress=$(progress_counts "$STATE/$id.progress.md") heartbeat=${age}s ago"
        echo "  last: $(meaningful_tail "$lg")"
        [ "$age" -le $(( POLL * 3 + 30 )) ] || echo "  WARNING: no heartbeat for ${age}s; the runner itself may be frozen (pid $r)"
      elif [ -n "$ids" ]; then
        any=1; echo "NOT RUNNING $id (last phase: $(sed -n 's/^phase=//p' "$f"); progress $(progress_counts "$STATE/$id.progress.md"))"
      fi
    done
    [ "$any" = 1 ] || echo "no runner active${ids:+ for $ids}"
    procs="$(oc_procs | tr '\n' ' ' | sed 's/ $//')"
    echo "opencode processes: ${procs:-none}  background service: $(service_state)"
    exit 0 ;;
esac

ID="${1:-}"; shift || true
FIX_FILE=""; REVIEW_OUT=""; REVIEW_BASE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --fix) [ $# -ge 2 ] || { echo "--fix needs a findings file" >&2; exit 2; }; FIX_FILE="$2"; shift 2 ;;
    --review) [ $# -ge 2 ] || { echo "--review needs an output file" >&2; exit 2; }; REVIEW_OUT="$2"; shift 2 ;;
    --base) [ $# -ge 2 ] || { echo "--base needs a commit" >&2; exit 2; }; REVIEW_BASE="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$ID" ] || { echo "usage: $0 <plan-id> [--fix <findings.md> | --review <out.md> --base <commit>] | --status [<plan-id>] | --ensure-idle" >&2; exit 2; }
[ -z "$REVIEW_OUT" ] || { [ -n "$REVIEW_BASE" ] && [ -z "$FIX_FILE" ]; } || { echo "--review needs --base and goes without --fix" >&2; exit 2; }

PLAN="docs/plans/$ID.md"
LOG="$STATE/$ID${REVIEW_OUT:+.review}.$(date +%Y%m%d-%H%M%S).log"
SESSION_FILE="$STATE/$ID.session"
PROGRESS="$STATE/$ID.progress.md"
RUN_FILE="$STATE/$ID.run"
# Shared docs (every item would edit them): in a lane the agent writes DOCS_NOTE instead, and the overnight run's docs
# writer updates them after landing. Keep in sync with SHARED_DOCS in scripts/night.py and .opencode/plugins/guard.js.
SHARED_DOCS_RE='^(README\.md$|docs/handbook/|docs/sync-state\.md$|docs/product/|docs/phase-[^/]+\.md$|docs/stale-screenshots\.md$|docs/backlog\.md$)'
DOCS_NOTE="$STATE/$ID.docs-note.md"
# Keep in sync with .githooks/pre-commit and .opencode/plugins/guard.js.
FORBIDDEN_RE='^(docs/plans/|scripts/|\.githooks/|\.claude/|\.opencode/|opencode\.json|backend/phpstan|azure-pipelines|\.github/|cicd/|docs/rules/)|(^|/)CLAUDE\.md$|(^|/)\.env(\.|$)'

refuse() { echo "REFUSED $ID: $*"; exit 2; }

# ---- models: always free, in the owner's order, failing over when one stops working --------------------
# The implementing agent only ever runs on a model whose id ends in -free or :free. A paid model needs
# the owner to say so (FREE_AGENT_ALLOW_PAID=1, which no skill or agent ever sets).
is_free() { [[ $1 =~ ^[A-Za-z0-9._/-]+(-free|:free)$ ]] || [ "${FREE_AGENT_ALLOW_PAID:-0}" = 1 ]; }
BAD_FILE="$STATE/bad-models"   # "epoch|model|reason"; the coordinator deletes it at the start of a run
[ -z "$LANE" ] || BAD_FILE="$(git rev-parse --path-format=absolute --git-common-dir)/free-agent/bad-models"   # one list for every lane
mark_bad() { echo "$(date +%s)|$1|$2" >> "$BAD_FILE"; }
is_bad() { # a model that failed within the last 45 minutes is skipped
  [ -f "$BAD_FILE" ] && awk -F'|' -v m="$1" -v cut="$(( $(date +%s) - 2700 ))" '$2==m && $1>cut {f=1} END{exit !f}' "$BAD_FILE"
}
if [ -n "${FREE_AGENT_MODEL:-}" ]; then
  mapfile -t ALL_MODELS <<< "$FREE_AGENT_MODEL"          # one model (or several, one per line) chosen by hand
else
  [ -f docs/plans/free-models.txt ] || refuse "docs/plans/free-models.txt not found"
  mapfile -t ALL_MODELS < <(sed 's/#.*//; s/^[[:space:]]*//; s/[[:space:]]*$//' docs/plans/free-models.txt | grep -v '^$')
fi
CANDIDATES=()
for m in "${ALL_MODELS[@]}"; do
  m="$(printf '%s' "$m" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//')"
  [ -n "$m" ] || continue
  is_free "$m" || refuse "'$m' is not a free model (its id must end in -free or :free); the free agent never runs on a paid one"
  is_bad "$m" || CANDIDATES+=("$m")
done
[ "${#CANDIDATES[@]}" -gt 0 ] || { echo "LIMIT $ID: every free model in the list failed recently ($BAD_FILE); wait or add one"; exit 13; }

# ---- preflight -------------------------------------------------------------------------------
[ -f "$PLAN" ] || refuse "$PLAN not found"
[ -z "$FIX_FILE" ] || [ -f "$FIX_FILE" ] || refuse "findings file $FIX_FILE not found"
command -v opencode >/dev/null || refuse "opencode is not installed"
others="$(active_runs | grep -v " $$\$" || true)"
[ -z "$others" ] || refuse "another runner is still working ($others); one item at a time"
stray="$(oc_procs | tr '\n' ' ')"
[ -z "$stray" ] || refuse "OpenCode is still running (pids $stray); wait for it, or run: scripts/free-agent-run.sh --ensure-idle"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
# "lane/$LANE" is "lane/" without a lane, which no branch can be called.
case "$BRANCH" in free/*|"lane/$LANE") ;; *) refuse "on '$BRANCH'; the free agent only commits on a free/* branch${LANE:+ or lane/$LANE}" ;; esac
git diff --quiet HEAD -- || refuse "tracked files have uncommitted changes; stash or commit them first"
[ -z "$(git ls-files -u)" ] || refuse "merge conflicts in the tree"
if [ -n "$FIX_FILE" ]; then
  [ -f "$SESSION_FILE" ] || refuse "no earlier session recorded for $ID; nothing to fix"
elif [ -n "$REVIEW_OUT" ]; then
  git cat-file -e "$REVIEW_BASE^{commit}" 2>/dev/null || refuse "review base $REVIEW_BASE is unknown to this repo"
  [ "$(git rev-list --count "$REVIEW_BASE..HEAD")" -gt 0 ] || refuse "nothing to review: no commit after $REVIEW_BASE"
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

RUN_TOUCHED=""
if [ -z "$FIX_FILE" ] && [ -z "$REVIEW_OUT" ]; then
  # Stale = someone else changed the plan's files between planning and the moment this branch was cut.
  # Commits made on the branch itself are this run's own earlier items (their order and `Depends on:`
  # cover them); commits of dependencies can also be passed in FREE_AGENT_IGNORE.
  STALE=""
  MAIN="$(git rev-parse --verify -q main >/dev/null && echo main || echo master)"
  [ -z "$LANE" ] || MAIN="$(git config --get "lane.$LANE.base" || echo "$MAIN")"   # the branch the lane lands on
  POINT="$(git merge-base HEAD "$MAIN" 2>/dev/null || echo "$START")"
  # The coordinator moves local main along with the branch after every item, so the merge-base is HEAD
  # itself; the commit the branch was cut from (the oldest entry of its reflog) is where this run began.
  FORK="$(git reflog show --format=%H "refs/heads/$BRANCH" -- 2>/dev/null | tail -1)"
  [ -n "$FORK" ] && git merge-base --is-ancestor "$FORK" "$POINT" 2>/dev/null && POINT="$FORK"
  git merge-base --is-ancestor "$BASE" "$POINT" 2>/dev/null || POINT="$BASE"
  # This run's own earlier items that touched the plan's files: not stale, but the reviewer should know.
  RUN_TOUCHED="$(for p in "${PATHS[@]}"; do [ -n "$p" ] && git log --format=%h "$POINT..HEAD" -- "$p"; done | sort -u | tr '\n' ' ')"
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

# Untracked files that exist now are not the agent's; anything new afterwards is. Untracked plans under
# docs/plans/ never are (the agent may not write there): the coordinator writes the next item's plan while
# this one runs, and that must neither fail the item nor count as the agent's sign of life.
UNTRACKED_BEFORE="$STATE/$ID.untracked-before"
git ls-files --others --exclude-standard -- . ':(exclude)docs/plans/' | sort > "$UNTRACKED_BEFORE"
new_commits() { git rev-list --count "$START..HEAD" 2>/dev/null || echo 0; }

# ---- progress file: the agent's checklist, and the trail the reviewer reads ----------------------------
# Lives in .git so it is never committed or mistaken for work. Made once from the plan's Steps; a fix round
# adds a section; a resumed run continues at the first unticked task.
make_progress() {
  {
    echo "# Progress — $ID"
    echo "Plan: $PLAN · started from $START_SHORT"
    echo
    echo "You keep this file. Tick a box the moment its task is done (change \`[ ]\` to \`[x]\`), not at the end, and write what you did under \`result:\`. The reviewer reads it before the diff."
    echo
    echo "## Tasks"
    awk '/^## Steps/{s=1;next} /^## /{s=0} s && /^[0-9]+\.[[:space:]]/{sub(/^[0-9]+\.[[:space:]]*/,""); n++; printf "- [ ] T%d. %s\n  - result: \n", n, substr($0,1,220)} END{if(!n) printf "- [ ] T1. Carry out the plan'"'"'s Steps in order\n  - result: \n"}' "$PLAN"
    echo "- [ ] Tests the plan names are written and pass"
    echo "  - result: "
    if [ -n "$LANE" ]; then
      echo "- [ ] Docs note written at $DOCS_NOTE (in a lane the shared docs are written after landing: docs/plans/AGENT.md step 6)"
    else
      echo "- [ ] Docs the plan lists are updated"
    fi
    echo "  - result: "
    echo "- [ ] scripts/verify.sh is green after the last edit"
    echo "  - result: "
    echo "- [ ] Committed once; RESULT line written"
    echo "  - result: "
    echo
    echo "## Differences from the plan"
    echo "Each one: what the plan said, what you did instead, why. Write \"none\" here when you finish if there were none."
    echo
    echo "## Found along the way"
    echo "Anything a reviewer should weigh: a wrong path in the plan, a flaky test, a rule that conflicts, an unrelated bug you left alone."
  } > "$PROGRESS"
}

# ---- run the agent ---------------------------------------------------------------------------
REVIEW_RAW="$(realpath -m "$STATE")/$ID.free-review.raw.md"   # absolute: the OpenCode guard compares it to absolute paths
if [ -n "$REVIEW_OUT" ]; then
  # A new session (the builder's stays for its fix round), and nothing to tick: the reviewer edits no file but
  # its findings file. The OpenCode guard enforces that (FREE_AGENT_REVIEW_OUT).
  SESSION=""; rm -f "$REVIEW_RAW"
  export FREE_AGENT_REVIEW_OUT="$REVIEW_RAW"
  PROMPT="Read the section \"Reviewing another model's work\" in docs/plans/AGENT.md and follow it. Another model implemented docs/plans/$ID.md: its change is git diff $REVIEW_BASE..HEAD, and its progress file $PROGRESS lists the plan's tasks it ticked and the differences it declared. You only review: write your findings to $REVIEW_RAW in the format that section gives and change no other file. End with the line RESULT: REVIEWED <number of findings>."
elif [ -n "$FIX_FILE" ]; then
  SESSION="$(cat "$SESSION_FILE")"
  [ -f "$PROGRESS" ] || make_progress
  {
    echo
    echo "## Review round — findings in $FIX_FILE"
    echo "List each finding below as a checkbox (\`- [ ] F1. <finding in a few words>\`), tick it when fixed, and write what you changed. Add anything you did differently under \"Differences from the plan\"."
  } >> "$PROGRESS"
  PROMPT="Read docs/plans/AGENT.md again. The reviewer found problems in your work on docs/plans/$ID.md. Apply every finding in $FIX_FILE exactly (read it first). Track them in your progress file $PROGRESS (a new Review round section is waiting there): one checkbox per finding, ticked as you fix it. Run scripts/verify.sh once after your last edit and make one new commit with the same report format. Do not change anything the findings don't mention. End with the RESULT line."
else
  SESSION=""
  make_progress
  PROMPT="Read docs/plans/AGENT.md, then implement docs/plans/$ID.md exactly as the card says. Your progress file is $PROGRESS: it lists the plan's steps as tasks. Tick each task the moment it is done and write the differences from the plan and anything you find in it as you go. End with the RESULT line."
fi
[ -z "$LANE" ] || [ -n "$REVIEW_OUT" ] || PROMPT="$PROMPT You work in a lane (a separate worktree): run single tests the lane way, as docs/plans/AGENT.md step 4 says, and write your docs note at $DOCS_NOTE instead of editing the shared docs, as step 6 says."
[ -z "$REVIEW_OUT" ] || PROMPT="$PROMPT${LANE:+ You work in a lane (a separate worktree).}"
RESUME_PROMPT="${LANE:+You work in a lane: run single tests the lane way (docs/plans/AGENT.md step 4). }Read docs/plans/AGENT.md again. Your previous run was cut off (a provider error or a stall) before you finished. Open your progress file $PROGRESS: ticked tasks are done, so do not redo them; continue at the first unticked task, after one look at git status and git diff --stat to check the tree matches what the ticked tasks claim. Add one line under \"Found along the way\" saying the run was resumed. Then finish exactly as the card says: one commit, the RESULT line${FIX_FILE:+ (the findings you are applying are in $FIX_FILE)}."

[ -z "$REVIEW_OUT" ] || RESUME_PROMPT="Your previous run was cut off before you finished. $PROMPT Keep the findings already in $REVIEW_RAW and add to them."
pid=""; RESTORE_TO=""; MODEL=""
heartbeat() { # phase [quiet] [limit] [tool]: what --status reports, refreshed every poll
  { echo "runner=$$"; echo "id=$ID"; echo "model=${MODEL:-?}"; echo "phase=$1"; echo "started=$RUN_STARTED"
    echo "quiet=${2:-0}"; echo "limit=${3:-$STALL}"; echo "tool=${4:-idle}"; echo "log=$LOG"; } > "$RUN_FILE.tmp" && mv "$RUN_FILE.tmp" "$RUN_FILE"
}
tree_of() { # every descendant of pid $1 (not $1 itself), by parent links: these survive setsid and detached children
  ps -eo pid=,ppid= 2>/dev/null | awk -v root="$1" '
    { kids[$2] = kids[$2] " " $1 }
    END { q[1] = root; h = 1; t = 1
          while (h <= t) { n = split(kids[q[h]], a, " "); for (i = 1; i <= n; i++) { q[++t] = a[i]; print a[i] } h++ } }'
}
kill_agent() { # stop the agent run and everything it started (OpenCode runs its server and tools detached)
  [ -n "$pid" ] || return 0
  local p all
  all="$pid $(tree_of "$pid" | tr '\n' ' ')"   # collected first: once a parent dies its children are re-parented
  for p in $all; do kill -TERM "$p" 2>/dev/null; done
  sleep 3
  for p in $all $(tree_of "$pid"); do kill -KILL "$p" 2>/dev/null; done
  wait "$pid" 2>/dev/null
  pid=""
}
HB=""
stop_heartbeat() { [ -z "$HB" ] || { kill "$HB" 2>/dev/null; wait "$HB" 2>/dev/null; HB=""; }; }
cleanup() {
  stop_heartbeat
  kill_agent
  [ -f "$RUN_FILE" ] && { sed -i 's/^phase=.*/phase=ended/' "$RUN_FILE"; }
  # Killed in the middle of the verify step: put HEAD back on the agent's commit.
  [ -z "$RESTORE_TO" ] || [ "$(git rev-parse HEAD)" = "$RESTORE_TO" ] || git reset --soft "$RESTORE_TO" -q
}
trap cleanup EXIT

# True when the log's tail is a provider-side failure (usage limit, rate limit, network, overload, a stream that
# went idle). OpenCode prints these as lines starting with "Error:". Only asked when the agent ended without RESULT.
PROVIDER_RE='^Error:.*(usage limit|rate.?limit|quota|overloaded|temporarily unavailable|too many requests|idle.?timeout|upstream|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|fetch failed|socket hang up|\b50[234]\b|\b529\b)'
provider_error() {
  tail -n 20 "$LOG" | sed 's/\x1b\[[0-9;]*m//g' | grep -aiqE "$PROVIDER_RE"
}
# True only while the agent has NOT recovered: the last thing the log printed (ignoring blanks and the
# "> build" header) is itself a provider error. An error followed by any output is a recovered agent.
provider_error_last() {
  tail -n 20 "$LOG" | sed 's/\x1b\[[0-9;]*m//g' | grep -avE '^[[:space:]]*$|^> build' | tail -n 1 | grep -aiqE "$PROVIDER_RE"
}

lookup_session() { # $1 title -> session id or empty. A session id chosen by us is rejected by OpenCode
  # (it answers "usage limit reached"), so a new session is named by title and its id looked up here.
  opencode session list "${OC_FLAG[@]}" --format json -n 30 2>/dev/null | TITLE="$1" python3 -c "
import json,os,sys
try: d=json.load(sys.stdin)
except Exception: d=[]
print(next((s['id'] for s in d if s.get('title')==os.environ['TITLE']),''))"
}

# With the shared background service, a killed client doesn't stop its session: wait until the tree and HEAD
# have been still for a minute (max ~5) before anything else touches it. A private server needs no waiting.
settle() {
  [ "${#OC_FLAG[@]}" -eq 0 ] || return 0
  local prev="" cur n=0 same=0
  while [ "$n" -lt 15 ]; do
    cur="$(git rev-parse HEAD; git status --porcelain | md5sum)"
    if [ "$cur" = "$prev" ]; then same=$((same+1)); [ "$same" -ge 3 ] && return 0; else same=0; fi
    prev="$cur"; n=$((n+1)); sleep 20
  done
}

# ---- the watchdog ----------------------------------------------------------------------------
sig_log() { sed 's/\x1b\[[0-9;]*m//g' "$LOG" 2>/dev/null | grep -avE '^(> build|Error:)|^[[:space:]]*$' | wc -c; }
sig_tree() { # what the working tree and progress file look like now; optional locks off so polling never blocks the agent's commit
  { GIT_OPTIONAL_LOCKS=0 git rev-parse HEAD; GIT_OPTIONAL_LOCKS=0 git diff HEAD | md5sum
    GIT_OPTIONAL_LOCKS=0 git ls-files -o --exclude-standard -z -- . ':(exclude)docs/plans/' | xargs -0 -r stat -c '%n %s %Y'
    stat -c '%s %Y' "$PROGRESS" 2>/dev/null; } 2>/dev/null | md5sum
}
tool_busy() { # a tool command is running: some descendant of the agent run is not OpenCode itself, `timeout`, or a
  # long-lived helper (language server, MCP server). Tool commands (tests, verify.sh, builds) are children of its
  # server. Not every helper can be named, so one that is missed only costs time: the watchdog gives a "busy" agent
  # at most TOOL_MAX seconds, and never counts it as a sign of life after that.
  local p a
  for p in $(tree_of "$pid"); do
    a="$(ps -o args= -p "$p" 2>/dev/null)"
    case "$a" in
      ''|opencode\ *|*/opencode\ *|*/opencode|timeout\ *) ;;
      *language-server*|*lsp*|*mcp*|*tsserver*|*typingsInstaller*|*intelephense*|*pyright*) ;;
      *) return 0 ;;
    esac
  done
  return 1
}
STALLED=0; TIMED_OUT=0; ATT_START=0
watch_agent() { # returns when the agent has exited (the caller waits for its status) or has stalled and been killed
  # Times are real elapsed seconds, not poll counts: on a loaded machine one poll can take much longer than $POLL.
  local last_log="" last_tree="" last_act busy_since=0 now quiet limit l t tool
  last_act="$(date +%s)"; STALLED=0; TIMED_OUT=0
  while kill -0 "$pid" 2>/dev/null; do
    sleep "$POLL"
    kill -0 "$pid" 2>/dev/null || return 0
    now="$(date +%s)"; l="$(sig_log)"; t="$(sig_tree)"; tool=idle
    if [ "$l" != "$last_log" ] || [ "$t" != "$last_tree" ]; then
      last_act="$now"; busy_since=0
    elif tool_busy; then
      tool=busy; [ "$busy_since" != 0 ] || busy_since="$now"
      [ $(( now - busy_since )) -gt "$TOOL_MAX" ] || last_act="$now"   # a tool that runs too long is no sign of life
    else
      busy_since=0
    fi
    last_log="$l"; last_tree="$t"
    # The attempt's time limit is enforced here, with the same tree kill as a stall: `timeout` alone would stop only
    # the OpenCode client and leave the tool commands it started (detached) running, e.g. a verify.sh --fix.
    if [ $(( now - ATT_START )) -ge "$ATT_T" ]; then
      echo "  $MODEL: attempt time of ${ATT_T}s used up; stopping it" >&2
      kill_agent; TIMED_OUT=1; return 0
    fi
    quiet=$(( now - last_act ))
    limit="$STALL"; provider_error_last && limit="$STALL_ERR"
    heartbeat agent "$quiet" "$limit" "$tool"
    if [ "$quiet" -ge "$limit" ]; then
      echo "  $MODEL: no sign of life for ${quiet}s (last: $(meaningful_tail "$LOG")); stopping it" >&2
      kill_agent; STALLED=1; return 0
    fi
  done
}

# Start OpenCode on one model and wait up to 120s for its first output. Free providers stall in
# bursts, so a silent start is retried; a provider error is not (the model is simply unusable now).
try_start() { # $1 model, then the session flags
  local model="$1"; shift
  local attempt left att_t
  for attempt in $(seq 1 "$ATTEMPTS"); do
    left=$(( DEADLINE - ($(date +%s) - RUN_STARTED) ))
    [ "$left" -gt 60 ] || { echo "  deadline of ${DEADLINE}s for this item reached" >&2; return 2; }   # 2: not the model's fault
    [ ! -s "$LOG" ] || mv "$LOG" "$LOG.$(date +%s)"   # keep what an earlier model printed
    : > "$LOG"
    att_t="$TIMEOUT"; [ "$left" -lt "$att_t" ] && att_t="$left"
    ATT_T="$att_t"; ATT_START="$(date +%s)"
    # setsid: the run is a session of its own, so everything it starts can be found and stopped with it.
    POSTBOY_AGENT=opencode setsid timeout --kill-after=20 "$(( att_t + 2 * POLL + 30 ))" opencode run "${OC_FLAG[@]}" --auto -m "$model" "$@" "$PROMPT_NOW" > "$LOG" 2>&1 &
    pid=$!
    heartbeat start 0 "$STALL" idle
    for _ in $(seq 1 40); do
      grep -aq '> build' "$LOG" && return 0
      kill -0 "$pid" 2>/dev/null || break
      sleep 3
    done
    kill_agent
    # A session we created that never answered holds no work: delete it. An existing one holds work.
    if [ -z "$SESSION" ] && [ -n "$TITLE" ]; then
      stuck="$(lookup_session "$TITLE")"
      [ -z "$stuck" ] || opencode session delete "${OC_FLAG[@]}" "$stuck" >/dev/null 2>&1
    elif [ -n "$SESSION" ]; then
      settle
    fi
    if provider_error; then return 1; fi
    echo "  $model: no answer on attempt $attempt of $ATTEMPTS" >&2
    [ "$attempt" = "$ATTEMPTS" ] || sleep 10
  done
  return 1
}

FINISHED=0; RESUMED=0; USED_MODEL=""; FAILOVERS=""; TITLE=""; rc=0; DEADLINE_HIT=0; ATT_T="$TIMEOUT"
for MODEL in "${CANDIDATES[@]}"; do
  if [ $(( DEADLINE - ($(date +%s) - RUN_STARTED) )) -le 60 ]; then   # out of time: no model is to blame, none is marked bad
    DEADLINE_HIT=1; echo "  deadline of ${DEADLINE}s for this item reached" >&2; break
  fi
  if [ "$RESUMED" = 1 ]; then PROMPT_NOW="$RESUME_PROMPT"; else PROMPT_NOW="$PROMPT"; fi
  if [ -n "$SESSION" ]; then
    FLAGS=(-s "$SESSION")
  else
    TITLE="pb-$ID-$(date +%s)"; FLAGS=(--title "$TITLE")
  fi
  try_start "$MODEL" "${FLAGS[@]}"; started=$?
  if [ "$started" = 2 ]; then DEADLINE_HIT=1; break; fi
  if [ "$started" != 0 ]; then
    mark_bad "$MODEL" "no usable answer"; FAILOVERS="$FAILOVERS $MODEL(no answer)"; continue
  fi
  watch_agent
  if [ "$TIMED_OUT" = 1 ]; then rc=124
  elif [ "$STALLED" != 1 ]; then wait "$pid"; rc=$?; pid=""; fi
  if [ -z "$SESSION" ] && [ -n "$TITLE" ]; then
    SESSION="$(lookup_session "$TITLE")"
    [ -z "$SESSION" ] || [ -n "$REVIEW_OUT" ] || echo "$SESSION" > "$SESSION_FILE"   # a review keeps the builder's
  fi
  if [ "$STALLED" = 1 ] && [ "$(new_commits)" = 0 ]; then
    # The agent was stopped with its work in the tree and its progress file: the next model carries on from there.
    mark_bad "$MODEL" "stalled"; FAILOVERS="$FAILOVERS $MODEL(stalled)"; RESUMED=1; settle; continue
  fi
  RESULT="$(sed 's/\x1b\[[0-9;]*m//g' "$LOG" | grep -aE '^[[:space:]*`>-]*RESULT: (DONE|BLOCKED|REVIEWED)' | tail -1 | sed -E 's/^[^R]*//; s/[*`[:space:]]+$//')"
  # A commit already made is judged by the checks below, never redone by another model.
  if [ -z "$RESULT" ] && [ "$(new_commits)" = 0 ] && [ "$TIMED_OUT" = 1 ] \
     && [ $(( DEADLINE - ($(date +%s) - RUN_STARTED) )) -ge 600 ]; then
    # Out of time for this attempt, not for the item: the next model carries on from the progress file.
    # The model worked, so it is not marked bad.
    FAILOVERS="$FAILOVERS $MODEL(timed out)"; RESUMED=1; settle; continue
  fi
  if [ -z "$RESULT" ] && [ "$(new_commits)" = 0 ] && [ "$rc" != 124 ] && [ "$rc" != 137 ] && provider_error; then
    # Cut off mid-task by a provider problem: carry on in the same session with the next model.
    mark_bad "$MODEL" "provider error mid-task"; FAILOVERS="$FAILOVERS $MODEL(provider error)"; RESUMED=1; continue
  fi
  FINISHED=1; USED_MODEL="$MODEL"; break
done
# From here on nothing of OpenCode may still be running: give its private server a moment to exit, then stop it.
if [ "${#OC_FLAG[@]}" -gt 0 ]; then
  for _ in 1 2 3 4 5 6; do [ -z "$(oc_procs)" ] && break; sleep 5; done
  for p in $(oc_procs); do kill -KILL "$p" 2>/dev/null; done
fi
heartbeat verify 0 "$STALL" idle
if [ "$FINISHED" != 1 ]; then
  echo "LIMIT $ID start=$START_SHORT"
  if [ "$DEADLINE_HIT" = 1 ]; then
    echo "  the ${DEADLINE}s deadline for this item ran out (models tried:${FAILOVERS:- none failed}; none of the untried ones was marked bad; tree left as is; session ${SESSION:-none})"
  else
    echo "  no free model could finish: ${FAILOVERS:- none usable} (tree left as is; session ${SESSION:-none})"
  fi
  echo "  progress: $(progress_counts "$PROGRESS") tasks ticked, file $PROGRESS (a pickup worker continues at the first unticked task)"
  echo "  log: $LOG"
  exit 13
fi
MODEL="$USED_MODEL"; [ -n "$SESSION" ] || SESSION="(unknown)"
[ -z "$FAILOVERS" ] || echo "failed over:$FAILOVERS -> finished on $MODEL" >&2

if [ -n "$REVIEW_OUT" ]; then
  # The reviewer changes nothing: put back anything it touched anyway, so the builder's work is exactly as it was.
  NOTE=""
  [ "$(git rev-parse HEAD)" = "$START" ] || { echo "FAILED $ID start=$START_SHORT model=$MODEL: the reviewer moved HEAD to $(git rev-parse --short HEAD); the lane needs a look"; exit 11; }
  TOUCHED="$(git diff --name-only HEAD)"
  if [ -n "$TOUCHED" ]; then
    printf '%s\n' "$TOUCHED" | while IFS= read -r f; do git restore -q --staged --worktree --source=HEAD -- "$f"; done
    NOTE="$NOTE restored the files it edited: $(echo $TOUCHED);"
  fi
  CREATED="$(git ls-files --others --exclude-standard -- . ':(exclude)docs/plans/' | sort | comm -13 "$UNTRACKED_BEFORE" -)"
  if [ -n "$CREATED" ]; then
    printf '%s\n' "$CREATED" | while IFS= read -r f; do rm -f -- "$f"; done
    NOTE="$NOTE removed the files it created: $(echo $CREATED);"
  fi
  # A reviewer that never finished (no RESULT line, no findings file) is no review: "0 findings" would be a lie.
  # Anchored like the model loop's RESULT match, so the prompt echoed into the log doesn't count.
  RESULT_RE='^[[:space:]*`>-]*RESULT: REVIEWED'
  if ! grep -aqE "$RESULT_RE" <(sed 's/\x1b\[[0-9;]*m//g' "$LOG") || [ ! -f "$REVIEW_RAW" ]; then
    echo "FAILED $ID start=$START_SHORT model=$MODEL session=$SESSION: the reviewer ended without$(grep -aqE "$RESULT_RE" <(sed 's/\x1b\[[0-9;]*m//g' "$LOG") || echo ' a RESULT: REVIEWED line')$([ -f "$REVIEW_RAW" ] || echo ' a findings file')"
    [ -z "$NOTE" ] || echo "  note: the reviewer may not edit;$NOTE"
    echo "  log: $LOG"
    exit 11
  fi
  # The main checkout's copy of the filter, like verify.start.sh: what is being reviewed can't change its own filter.
  FILTER="$(git rev-parse --path-format=absolute --git-common-dir)/../scripts/night/findings.py"
  KEPT="$(python3 "$FILTER" filter --tree . --in "$REVIEW_RAW" --out "$REVIEW_OUT" --prefix FR 2>&1)" || KEPT="filter failed: $KEPT"
  echo "REVIEWED $ID start=$START_SHORT model=$MODEL session=$SESSION $KEPT"
  [ -z "$NOTE" ] || echo "  note: the reviewer may not edit;$NOTE"
  echo "  findings: $REVIEW_OUT (raw: $REVIEW_RAW)"
  echo "  log: $LOG"
  exit 0
fi

clean="$(sed 's/\x1b\[[0-9;]*m//g' "$LOG")"
# Models often wrap the line in bold or backticks; strip that before matching.
RESULT="$(printf '%s\n' "$clean" | grep -aE '^[[:space:]*`>-]*RESULT: (DONE|BLOCKED|REVIEWED)' | tail -1 | sed -E 's/^[^R]*//; s/[*`[:space:]]+$//')"

report() { # status code detail
  echo "$1 $ID start=$START_SHORT model=$MODEL session=$SESSION"
  echo "  $3"
  echo "  progress: $(progress_counts "$PROGRESS") tasks ticked, file $PROGRESS"
  echo "  log: $LOG"
  exit "$2"
}

# Models garble the RESULT line ("RESULT: U3 shipped — commit 4b9a0eb") or are cut off right after committing.
# One commit on START is the real sign of a finished item: judge it by the same checks as a DONE.
RESULT_NOTE=""
if [ -z "$RESULT" ] && [ "$(new_commits)" = 1 ]; then
  RESULT_NOTE="no well-formed RESULT line (exit $rc); judged by its commit and the checks"; RESULT="RESULT: DONE"
fi
if [ -z "$RESULT_NOTE" ] && { [ "$rc" = 124 ] || [ "$rc" = 137 ]; }; then
  report FAILED 11 "timed out after ${ATT_T}s; work so far is left in the tree"
fi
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
ORPHANS="$(git ls-files --others --exclude-standard -- . ':(exclude)docs/plans/' | sort | comm -13 "$UNTRACKED_BEFORE" - | head -5 | tr '\n' ' ')"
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
# Keep the status heartbeat alive while verify.sh runs (it can take many minutes), so --status never calls a
# runner that is busy checking "frozen". It stops after VERIFY_MAX seconds: a check that hangs shows as frozen.
( for _ in $(seq 1 $(( VERIFY_MAX / POLL + 1 ))); do sleep "$POLL"; heartbeat verify 0 "$STALL" idle; done ) >/dev/null 2>&1 &
HB=$!
# Another run may hold the verify lock for a while (the owner's own checks), or the host may lack memory for
# Vitest (verify.sh's memory gate gave up after 20 minutes): both are "busy", not a failure of this item.
# Both messages are matched, because the start commit's own copy of verify.sh may still be the older one.
BUSY_RE='verify\.lock|memory for Vitest'
for _ in 1 2 3 4 5 6 7 8 9 10; do
  bash "$STATE/verify.start.sh" > "$STATE/$ID.verify.log" 2>&1
  vrc=$?
  { [ "$vrc" != 0 ] && grep -aqE "$BUSY_RE" "$STATE/$ID.verify.log"; } || break
  sleep 60
done
stop_heartbeat
git reset --soft "$HEAD_FULL" -q
RESTORE_TO=""
[ "$(git rev-parse HEAD)" = "$HEAD_FULL" ] || report FAILED 11 "could not restore HEAD to $HEAD_HASH after verifying"
if [ "$vrc" != 0 ]; then
  grep -aqE "$BUSY_RE" "$STATE/$ID.verify.log" && report BUSY 14 "another verify.sh run held the lock, or the host lacked memory for Vitest, through every retry; the commit $HEAD_HASH itself is intact, ask the owner whether to wait and run the verification by hand"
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
UNTICKED="$(grep -E '^- \[ \] [TF][0-9]+\.' "$PROGRESS" | sed -E 's/^- \[ \] ([TF][0-9]+)\..*/\1/' | tr '\n' ' ')"
CLOSING="$(grep -cE '^- \[ \] [^TF]|^- \[ \] [TF][^0-9]' "$PROGRESS")"
[ "$CLOSING" = 0 ] || UNTICKED="${UNTICKED}+${CLOSING} closing "
echo "  progress: $(progress_counts "$PROGRESS") tasks ticked${UNTICKED:+; unticked: $UNTICKED(reviewer: ask why)}; reviewer reads $PROGRESS first"
[ -z "$OUTSIDE" ] || echo "  outside the plan's Touches list (reviewer: check these):$OUTSIDE"
if [ -n "$LANE" ]; then
  SHARED="$(printf '%s\n' "$FILES" | grep -E "$SHARED_DOCS_RE" | tr '\n' ' ')"
  [ -z "$SHARED" ] || echo "  note: the commit edits shared docs, which a lane leaves to the docs writer (the overnight run takes them out at landing): $SHARED"
  [ -s "$DOCS_NOTE" ] || echo "  note: no docs note at $DOCS_NOTE (reviewer: Rule 11)"
fi
[ -z "$RESULT_NOTE" ] || echo "  note: $RESULT_NOTE"
[ -z "$RUN_TOUCHED" ] || echo "  note: this run's earlier commits changed the plan's files after it was written: $RUN_TOUCHED(reviewer: check the plan still held)"
echo "  log: $LOG"
exit 0
