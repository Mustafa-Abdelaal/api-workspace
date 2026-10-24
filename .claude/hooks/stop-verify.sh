#!/usr/bin/env bash
# Stop hook: the agent cannot end a turn with failing checks on the code it changed.
#
# - Only a session that changed code is checked (owner's hard rule, 2026-10-23; CLAUDE.md §1a). The
#   working tree is shared with other sessions, so this reads the session's own transcript (and its
#   subagents') instead of the tree's diff. A session that only read files or edited docs ends its
#   turn without any check.
# - Runs scripts/verify.sh --changed --fix (Pint auto-format, then lint/types/tests on what changed).
# - verify.sh records the working tree's fingerprint after a pass (only if the tree didn't change during
#   the run), so an unchanged tree is never re-checked — by this hook or by pre-commit.
# - Blocks at most once per failing tree state: if the agent stops again without changing any code
#   (it chose to report the failure/escalate rather than fix), the stop is allowed and the user is
#   warned. Hard cap of 5 consecutive blocks (reset on every pass) to rule out loops.
# - Time budget: 540s in all (under the hook's 600s timeout). A verify.sh run already in progress is
#   waited for inside it, not joined by a second one, and its pass on the same tree counts; verify.sh
#   gets what's left and a timeout counts as a failure, so a slow run blocks once instead of silently
#   timing out on every stop. With under 2 minutes left (or the lock never freed) it skips instead.
# - batch-run exemption: a fresh .git/claude-verify/batch-worker-<session_id> marker skips this session's
#   check while its background worker owns the tree (see the block below and the batch-run skill).

set -uo pipefail

INPUT="$(cat)"
SESSION_ID="$(printf '%s' "$INPUT" | jq -r '.session_id // "unknown"' 2>/dev/null || echo unknown)"

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}" 2>/dev/null || exit 0
GIT_DIR="$(git rev-parse --git-dir 2>/dev/null)" || exit 0

STATE_DIR="$GIT_DIR/claude-verify"
mkdir -p "$STATE_DIR"
PASS_FILE="$STATE_DIR/last-pass"
FAIL_FILE="$STATE_DIR/last-block-$SESSION_ID"
COUNT_FILE="$STATE_DIR/block-count-$SESSION_ID"

# batch-run coordinator: while its background worker (or the closing --full run) owns the tree, the
# coordinator's own stops are not checked — the tree is the worker's half-done edit, and the worker
# verifies itself and pre-commit gates every commit. Only the session that set the marker is exempt,
# and a marker older than 4h is treated as stale (a crashed coordinator) and removed.
WORKER_MARKER="$STATE_DIR/batch-worker-$SESSION_ID"
if [ -n "$SESSION_ID" ] && [ "$SESSION_ID" != unknown ] && [ -f "$WORKER_MARKER" ]; then
  if [ -n "$(find "$WORKER_MARKER" -mmin -240 2>/dev/null)" ]; then
    jq -n '{systemMessage: "verify skipped: a batch-run worker owns the working tree"}'
    exit 0
  fi
  rm -f "$WORKER_MARKER"
fi

# Did this session (or one of its subagents) change code? Code = anything verify.sh can check:
# backend/, frontend/, e2e/ and the root JS/TS config, never a .md file. Evidence: an editing tool's
# path, a PhpStorm write tool, or a Bash command that changes the tree. A best-effort read of the
# commands, so it leans towards checking; pre-commit still verifies every commit, whoever made the edit.
# - Tree-changing commands (generators, installs, git commands that rewrite files, fixers) always count.
# - File writes (sed -i, script file writes, redirects, cp/mv/rm…) count when the command names a code
#   path, runs in the app container, or follows a `cd` into a code directory (in the same command, or the shell's last `cd`) —
#   unless every file it names is a doc (.md, docs/, .claude/, .git/).
# - Ignored: heredoc text not fed to an interpreter (commit messages, docs), harmless redirects
#   (2>&1, >/dev/null), PHP/JS arrows, email trailers and writes to /tmp or the scratchpad.
session_touched_code() {
  local root f tool arg incode=0
  root="$(pwd)/"
  local code_re='^(backend/|frontend/|e2e/|playwright\.config\.ts$|tsconfig\.json$|package(-lock)?\.json$)'
  local mutate_re='(artisan (make:|vendor:publish|ide-helper)|composer (require|update|install|remove)|npm (i|install|ci|uninstall|update)( |$)|npx shadcn|git (apply|checkout|switch|restore|reset|merge|cherry-pick|rebase|pull|revert|am)( |$)|git stash( (pop|apply|push|save)|[[:space:]]*$|[[:space:]]*[;&|])|(^|[;&|(][[:space:]]*|exec [a-z]+ )(patch|(\./)?(vendor/bin/)?pint)( |$)|--fix|--write)'
  local filewrite_re='(sed -i|perl -[a-z]*i|open\([^)]*['\''"][wa]|write_text|writeFileSync|writeFile\(|tee |(^|[[:space:];&|(])(cp|mv|rm|touch|mkdir|truncate) |>)'
  local harmless_re='([0-9&]?>>?[[:space:]]*/dev/null|[0-9]?>&[0-9-]|=>|->|<[^<>[:space:]]+@[^<>[:space:]]+>)'
  local tmpwrite_re='(>>?|tee( -a)?)[[:space:]]*['\''"]?(/tmp/|[^[:space:]]*/scratchpad/)[^[:space:];&|]*'
  local cd_code_re='(^|[;&|(][[:space:]]*)cd[[:space:]]+[^;&|]*(backend|frontend|e2e)'
  local lastcd_re='.*(^|[;&|(][[:space:]]*)cd([[:space:]][^;&|]*)?([;&|)]|$)'
  local doc_re='(\.md([^[:alnum:]]|$)|(^|[[:space:]'\''"/=])(docs|\.claude|\.git)/)'
  local codefile_re='\.(php|tsx?|jsx?|mjs|cjs|json|css|neon|xml|ya?ml)([^[:alnum:]]|$)'
  local jq_prog
  jq_prog="$(cat <<'JQ'
fromjson? | select(.type=="assistant") | .message.content[]? | select(.type=="tool_use")
| .name as $n | (.input.file_path // .input.notebook_path // .input.command // "" | tostring) as $a
| [$n, (if $n == "Bash" then $a | gsub("(?<pre>[^\n]*<<-?[ ]*[\"']?(?<tag>[A-Za-z_]+)[\"']?[^\n]*)(?<body>\n[\\s\\S]*?\n\\k<tag>)(?=\n|$)";
        if (.pre | test("(python3?|node|php|perl|ruby|bash|sh)( |$)")) then .pre + .body else .pre end) else $a end)]
| @tsv
JQ
)"
  for f in "$1" "${1%.jsonl}"/subagents/*.jsonl; do
    [ -r "$f" ] || continue
    while IFS=$'\t' read -r tool arg; do
      case "$tool" in
        Edit|Write|MultiEdit|NotebookEdit)
          arg="${arg#"$root"}"
          [[ "$arg" =~ $code_re && "$arg" != *.md ]] && return 0 ;;
        mcp__phpstorm__apply_patch|mcp__phpstorm__create_new_file|mcp__phpstorm__rename_refactoring|mcp__phpstorm__reformat_file|mcp__phpstorm__apply_quick_fix)
          return 0 ;;
        Bash)
          while [[ "$arg" =~ $harmless_re ]]; do arg="${arg/"${BASH_REMATCH[0]}"/ }"; done
          while [[ "$arg" =~ $tmpwrite_re ]]; do arg="${arg/"${BASH_REMATCH[0]}"/ }"; done
          [[ "$arg" =~ $mutate_re ]] && return 0
          if [[ "$arg" =~ $filewrite_re ]] && ! { [[ "$arg" =~ $doc_re ]] && ! [[ "$arg" =~ $codefile_re ]]; } \
             && { [ "$incode" = 1 ] || [[ "$arg" =~ $cd_code_re|backend/|frontend/|e2e/|docker\ compose\ exec ]]; }; then
            return 0
          fi
          if [[ "$arg" =~ $lastcd_re ]]; then
            [[ "${BASH_REMATCH[2]}" =~ (backend|frontend|e2e) ]] && incode=1 || incode=0
          fi ;;
      esac
    done < <(jq -Rr "$jq_prog" "$f" 2>/dev/null)
  done
  return 1
}

# An unreadable transcript falls back to checking, as before.
TRANSCRIPT="$(printf '%s' "$INPUT" | jq -r '.transcript_path // empty' 2>/dev/null)"
if [ -n "$TRANSCRIPT" ] && [ -r "$TRANSCRIPT" ] && ! session_touched_code "$TRANSCRIPT"; then
  jq -n '{systemMessage: "verify skipped: this session changed no code files"}'
  exit 0
fi

# Same fingerprint verify.sh writes to last-pass after a green --changed run (manual runs count).
fingerprint() { scripts/verify.sh --fingerprint; }

FP="$(fingerprint)"
[ -f "$PASS_FILE" ] && [ "$(cat "$PASS_FILE")" = "$FP" ] && exit 0

# Same failing state we already blocked on → the agent chose to stop without further changes.
if [ -f "$FAIL_FILE" ] && [ "$(cat "$FAIL_FILE")" = "$FP" ]; then
  jq -n '{systemMessage: "⚠ verify.sh is still failing on the working tree — the agent stopped without fixing it. See its reply for why, or run scripts/verify.sh."}'
  exit 0
fi

COUNT="$(cat "$COUNT_FILE" 2>/dev/null || echo 0)"
if [ "$COUNT" -ge 5 ]; then
  jq -n '{systemMessage: "⚠ verify.sh has blocked 5 times in a row without a pass; no longer blocking until it passes again. Run scripts/verify.sh to see what is still failing."}'
  exit 0
fi

# A run already in progress (the agent's own, or a commit's) is waited for, not joined by a second
# one: two test runs at once overload the host and time out its slow page tests. If that run passed
# on this exact tree its pass is reused; otherwise this hook runs with whatever budget is left.
BUDGET=540
LOCK="$(git rev-parse --git-common-dir)/verify.lock"
if ! flock -n "$LOCK" true 2>/dev/null; then
  WAIT_START=$SECONDS
  if ! flock -w 480 "$LOCK" true 2>/dev/null; then
    jq -n '{systemMessage: "verify skipped: another verification run held the lock for 8 minutes (another worktree or a --full run). Pre-commit still checks every commit; run scripts/verify.sh when it has finished."}'
    exit 0
  fi
  BUDGET=$(( 540 - (SECONDS - WAIT_START) ))
  [ -f "$PASS_FILE" ] && [ "$(cat "$PASS_FILE")" = "$(fingerprint)" ] && exit 0
  # Too little time left for a run that can finish: don't start one just to time out.
  if [ "$BUDGET" -lt 120 ]; then
    jq -n '{systemMessage: "verify skipped: another verification run took most of this check'"'"'s time budget. Pre-commit still checks every commit; run scripts/verify.sh now that it has finished."}'
    exit 0
  fi
fi

OUTPUT="$(timeout "$BUDGET" scripts/verify.sh --changed --fix --quiet 2>&1)"
STATUS=$?
if [ $STATUS -eq 124 ]; then
  OUTPUT="$OUTPUT
verify: TIMED OUT after ${BUDGET}s (a frontend config or src/test/ change runs the full vitest suite, and a busy host runs fewer test workers).
Run it directly instead — Bash tool with timeout 600000: scripts/verify.sh --changed — a green run is recorded, so the next stop passes immediately."
fi
FP="$(fingerprint)"   # --fix may have reformatted files

if [ $STATUS -eq 0 ]; then
  # verify.sh recorded the pass itself, and only if the tree didn't change during the run.
  rm -f "$FAIL_FILE" "$COUNT_FILE"
  exit 0
fi

echo "$FP" > "$FAIL_FILE"
echo $((COUNT + 1)) > "$COUNT_FILE"
{
  echo "Verification failed on your changes (scripts/verify.sh --changed). Fix the failures below before finishing."
  echo "If a failure is pre-existing and unrelated to your change, or you must escalate to the user, do not change code again — say so explicitly in your reply and stop; you will not be blocked twice on the same state."
  echo
  printf '%s\n' "$OUTPUT" | tail -n 150
} >&2
exit 2
