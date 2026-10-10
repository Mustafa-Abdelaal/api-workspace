#!/usr/bin/env bash
# Stop hook: the agent cannot end a turn with failing checks on the code it changed.
#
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
