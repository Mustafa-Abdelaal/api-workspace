#!/usr/bin/env bash
# PreToolUse guard for autonomous sessions. Encodes the mechanical half of the CLAUDE.md
# "Escalate Only When" list: things the agent must never do on its own.
#   deny → never allowed (bypassing verification, discarding uncommitted work, wiping the dev DB)
#   ask  → allowed only with the user's explicit OK (secrets, rollbacks/drops, weakening the gates)
#   While a batch-run worker owns the tree (batch-worker-* marker), every ask becomes a deny: nobody can answer.
# A guardrail for a good-faith agent, not a security boundary.

set -uo pipefail

INPUT="$(cat)"
TOOL="$(printf '%s' "$INPUT" | jq -r '.tool_name // ""')"

# unattended_batch_run: true while a batch-run worker owns the tree (the coordinator's fresh
# batch-worker-* marker from ANY session, expiring after 4h). Nobody is there to answer a prompt.
unattended_batch_run() {
  local gd
  gd="$(git -C "${CLAUDE_PROJECT_DIR:-.}" rev-parse --git-dir 2>/dev/null)" || return 1
  case "$gd" in /*) ;; *) gd="${CLAUDE_PROJECT_DIR:-.}/$gd" ;; esac
  [ -n "$(find "$gd/claude-verify" -maxdepth 1 -name 'batch-worker-*' -mmin -240 2>/dev/null)" ]
}

decide() {
  # decide <deny|ask> <reason>
  # In an unattended batch run an `ask` would stall the whole queue until the user returns, so it
  # becomes a deny: stricter than asking, never looser. The worker parks the item (batch-run skill).
  if [ "$1" = ask ] && unattended_batch_run; then
    set -- deny "$2 [Unattended batch-run: there is nobody to confirm, so this is denied. Do not work around it: report the item PARKED with the exact command.]"
  fi
  jq -n --arg d "$1" --arg r "$2" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: $d, permissionDecisionReason: $r}}'
  exit 0
}

# in_lane: true when this tool call's working directory is inside a lane worktree (../<repo>-lanes/<id>,
# scripts/lane.sh). A lane is one agent's own scratch tree, so discarding its named uncommitted paths
# can't lose the owner's in-progress work, and nobody has to be asked.
in_lane() {
  case "$(printf '%s' "$INPUT" | jq -r '.cwd // ""')" in */*-lanes/*) return 0 ;; esac
  return 1
}

GATE_PATHS='scripts/verify\.sh|\.githooks/|\.claude/hooks/|\.claude/settings(\.local)?\.json|backend/phpstan(-baseline)?\.neon|azure-pipelines[^[:space:]]*\.yml'

# rollback_is_own_work <whole command text>: true only when the entire command is exactly one
# `docker compose exec [-T] app php artisan migrate:rollback --step=N` (optionally after `cd <dir> &&`,
# optionally piped to `tail`) — no other options, no quotes, no second command — and each of the N
# most recently applied migrations (Laravel's order: batch desc, name desc) is a migration file that
# exists but isn't in HEAD yet. Anything else, Docker down or git unclear → false (the caller asks).
# `--env=testing` gets no exemption: the app container's env_file pins DB_DATABASE to the dev DB.
rollback_is_own_work() {
  local root="${CLAUDE_PROJECT_DIR:-.}" steps names n
  local re='^[[:space:]]*(cd ([A-Za-z0-9_./~-]+) && )?docker compose exec( -T)? app php artisan migrate:rollback --step[= ]0*([1-9][0-9]?)( 2>&1)?( \| tail( -n)? -?[0-9]+)?[[:space:]]*$'
  [[ $1 =~ $re ]] || return 1
  steps="${BASH_REMATCH[4]}"
  # The rollback must hit this repo's compose project — the one migrate:status below inspects.
  local dir="${BASH_REMATCH[2]:-$(printf '%s' "$INPUT" | jq -r '.cwd // ""')}"
  case "${dir%/}" in "$root"|"$root/backend") ;; *) return 1 ;; esac
  git -C "$root" rev-parse --verify -q HEAD >/dev/null || return 1
  names="$(cd "$root" && timeout 6 docker compose exec -T app php artisan migrate:status 2>/dev/null \
    | sed -nE 's/^[[:space:]]*([0-9A-Za-z_]+)[[:space:].]+\[([0-9]+)\][[:space:]]+Ran.*/\2 \1/p' \
    | LC_ALL=C sort -k1,1nr -k2,2r | head -n "$steps" | cut -d' ' -f2)"
  [ "$(printf '%s\n' "$names" | grep -c .)" -eq "$steps" ] || return 1
  while IFS= read -r n; do
    [ -f "$root/backend/database/migrations/$n.php" ] || return 1
    git -C "$root" cat-file -e "HEAD:backend/database/migrations/$n.php" 2>/dev/null && return 1
  done <<< "$names"
  return 0
}

if [ "$TOOL" = "Bash" ]; then
  RAW="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // ""')"
  # 1. Join backslash-continued lines so a flag on the next line is still seen.
  # 2. Drop heredoc bodies (keep the opener line): a commit message or file written via
  #    <<'EOF' … EOF is data, not commands, and routinely mentions the very commands guarded here.
  TEXT="$(printf '%s\n' "$RAW" | sed -z 's/\\\n/ /g' | awk '
    inbody { if ($0 == tag || $0 ~ "^[[:space:]]*" tag "$") inbody = 0; next }
    { print }
    match($0, /<<-?[[:space:]]*['"'"'"]?[A-Za-z_][A-Za-z0-9_]*['"'"'"]?/) {
      t = substr($0, RSTART, RLENGTH); sub(/^<<-?[[:space:]]*/, "", t); gsub(/['"'"'"]/, "", t)
      tag = t; inbody = 1
    }')"
  # 3. Remove quoted strings in one left-to-right pass (whichever quote opens first wins), so a
  #    message that merely mentions a flag ("docs: explain --no-verify") isn't mistaken for using it.
  #    Slurped first, so a multi-line quoted -m message is removed as a whole.
  CMD="$(printf '%s' "$TEXT" | sed -Ez "s/'[^']*'|\"([^\"\\\\]|\\\\.)*\"//g")"
  # 4. Evaluate each command segment on its own (split on && || ; | and newlines).
  SEGMENTS="$(printf '%s\n' "$CMD" | sed -E 's/(&&|\|\||;|\|)/\n/g')"

  # `artisan`, optional global options, then the command; `migrate:` with its namespace abbreviated.
  # `--env` is the one global option that takes a value after a space; Symfony then reads the next word as the command.
  ART='artisan([[:space:]]+(--env[[:space:]]+[^-[:space:]][^[:space:]]*|-[^[:space:]]+))*[[:space:]]+'
  MIG='m(i(g(r(a(t(e)?)?)?)?)?)?:'
  END='([[:space:]]|$)'

  # `git` followed by any global options (-C <dir>, -c <k=v>, --git-dir=…) before the subcommand.
  G='(^|[[:space:](])git([[:space:]]+(-[cC][[:space:]]*[^[:space:]]+|-[a-zA-Z]|--[a-z-]+(=[^[:space:]]+)?))*[[:space:]]+'

  while IFS= read -r SEG; do
    [ -z "${SEG//[[:space:]]/}" ] && continue
    m() { printf '%s' "$SEG" | grep -Eq "$1"; }
    mi() { printf '%s' "$SEG" | grep -Eiq "$1"; }

    # --- verification bypasses (deny)
    m "${G}(commit|push|merge|rebase|am|cherry-pick|revert)\b.*--no-verify" \
      && decide deny "Bypassing git hooks (--no-verify) is forbidden — the pre-commit/commit-msg hooks are the verification gate. Fix the failure instead, or report it to the user."
    m "${G}commit\b.*[[:space:]]-[a-zA-Z]*n[a-zA-Z]*([[:space:]]|$)" \
      && decide deny "\`git commit -n\` is --no-verify — bypassing the commit hooks is forbidden. Fix the failure instead, or report it to the user."
    m "(^|[[:space:](])git[[:space:]].*-c[[:space:]]*core\.hooksPath|${G}config\b.*--unset.*core\.hooksPath" \
      && decide deny "Overriding or unsetting core.hooksPath disables the verification hooks — forbidden."
    if m "${G}config\b.*core\.hooksPath"; then
      # Value from the unstripped text (quotes removed), skipping redirects like 2>/dev/null.
      HP="$(printf '%s\n' "$TEXT" | tr -d "'\"" | grep -Eo 'core\.hooksPath([[:space:]]+[^[:space:]|;&]+)*' | head -1 \
        | tr ' ' '\n' | sed '1d' | grep -Ev '^([0-9]*>|<|--)' | head -1)"
      HP="${HP#./}"; HP="${HP%/}"
      [ -n "$HP" ] && [ "$HP" != ".githooks" ] \
        && decide deny "core.hooksPath must stay .githooks — changing it disables the verification hooks."
    fi

    # --- host runtimes (deny): every PHP, Composer and Node tool runs in Docker, never on the host. A host run
    # sees a different environment (API base URL, packages, database) and produced a false "44 failures were
    # pre-existing" claim on 2026-11-09. Only a command that STARTS with the tool is caught, so
    # `docker compose exec app php …` and `scripts/lane.sh run … fe npx …` pass.
    m '^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*=[^[:space:]]*[[:space:]]+)*((sudo|env|nice|time|timeout[[:space:]]+[0-9]+[smh]?)[[:space:]]+)*(\./|/usr/(local/)?bin/|/snap/bin/)?(php|composer|node|npm|npx|pnpm|yarn|bun|deno|vitest|tsc|eslint|playwright|phpunit|pint|phpstan)([[:space:]]|$)' \
      && decide deny "Never run PHP, Composer or Node tools on the host: they see a different environment and give false results. Use Docker: \`docker compose exec -T app php artisan …\`, \`docker compose exec -T app composer …\`, \`scripts/verify.sh\` for checks, \`docker compose run --rm --no-deps -T frontend-check npx vitest run <file>\` for one frontend test, \`docker compose run --rm e2e\` for Playwright. In a lane: \`scripts/lane.sh run . php|fe <command>\`."

    # --- the shared Docker stack. Run from a lane, `docker compose` reads the lane's copy of the compose file and
    # recreates the shared containers (fixed names) on the lane's files; taking containers down or removing them
    # stops the owner's and every other lane's work. On 2026-11-12 a free agent did both from lane i4: it removed
    # the shared MySQL, rebuilt the stack on the lane and ran composer install as root (root-owned files only sudo
    # could delete). Volumes hold the dev database.
    D='(^|[[:space:](])docker[[:space:]]+'
    in_lane && ! printf '%s' "$CMD" | grep -Eq '(^|[[:space:];&|(])(cd|pushd)[[:space:]]' \
      && m "${D}compose\b" && ! m "${D}compose([[:space:]]+-[^[:space:]]+)*[[:space:]]+(ps|logs)\b" \
      && decide deny "Never run \`docker compose\` from a lane: it recreates the shared stack on this lane's files. One test or command in a lane: \`scripts/lane.sh run . php|fe <command>\`; all checks: \`scripts/verify.sh\`. If the environment is broken, stop and report it (BLOCKED) instead of repairing it."
    m "${D}(compose\b.*[[:space:]]down\b.*[[:space:]](-v|--volumes)\b|volume[[:space:]]+(rm|prune)\b|system[[:space:]]+prune\b)" \
      && decide deny "This deletes Docker volumes, which hold the dev database and the shared packages — escalate to the user instead."
    m "${D}(compose\b.*[[:space:]](down|rm|kill|restart)\b|(container[[:space:]]+)?(rm|kill|stop|restart)\b.*api-workspace-(app|mysql|scheduler|frontend)\b)" \
      && decide ask "This stops or removes containers of the shared stack, which the owner and other lanes may be using — confirm it's yours to take down."

    # --- rewriting shared history (deny)
    m "${G}push\b.*([[:space:]]-[a-zA-Z]*f[a-zA-Z]*([[:space:]]|$)|--force)" \
      && decide deny "Force-pushing rewrites shared history — escalate to the user instead."

    # --- discarding uncommitted work (deny whole-tree / forced switches, ask for named paths)
    STAGED_ONLY=0
    m "${G}restore\b.*([[:space:]]--staged|[[:space:]]-S)([[:space:]]|$)" && ! m '(--worktree|[[:space:]]-W)([[:space:]]|$)' && STAGED_ONLY=1
    m "${G}(reset\b.*--hard|clean\b.*([[:space:]]-[a-zA-Z]*f|--force)|stash[[:space:]]+(drop|clear)|checkout\b.*[[:space:]](--[[:space:]]+)?\.([[:space:]]|$)|checkout\b.*[[:space:]](-f|--force)([[:space:]]|$)|switch\b.*(--discard-changes|[[:space:]]-f([[:space:]]|$)|--force))" \
      && decide deny "This discards uncommitted work that may not be yours — escalate to the user instead."
    [ $STAGED_ONLY = 0 ] && m "${G}restore\b.*[[:space:]]\.([[:space:]]|$)" \
      && decide deny "This discards uncommitted work that may not be yours — escalate to the user instead."
    # Named-path restores inside a lane worktree are the lane agent's own tree: no prompt (not with -C or cd,
    # which could point at the owner's checkout).
    [ $STAGED_ONLY = 0 ] && m "${G}(checkout\b.*[[:space:]]--[[:space:]]|restore\b)" \
      && ! { in_lane && ! m "${G}-C[[:space:]]" && ! printf '%s' "$CMD" | grep -Eq '(^|[[:space:];&|(])(cd|pushd)[[:space:]]'; } \
      && decide ask "This discards working-tree changes to the named paths — confirm none of it is the user's in-progress work."

    # --- dev database (deny wipes, ask for rollbacks unless they only undo uncommitted migrations)
    # Symfony runs any unambiguous abbreviation of a command (`mig:fre`, `migrate:r`, `db:w`), so match
    # every prefix of each name segment, and global options before the command (`artisan -n migrate:fresh`).
    # Symfony also retries the lookup case-insensitively (`MIGRATE:FRESH`), so these match with -i.
    mi "${ART}(${MIG}(f(r(e(s(h)?)?)?)?|r(e(s(e(t)?)?)?)?)|d(b)?:w(i(p(e)?)?)?)${END}" \
      && decide deny "This wipes the persistent dev database the user tests against. Tests use RefreshDatabase on a separate connection and never need this — escalate if you really do."
    mi "${ART}${MIG}(r(o(l(l(b(a(c(k)?)?)?)?)?)?)?|r(e(f(r(e(s(h)?)?)?)?)?)?)${END}" && ! rollback_is_own_work "$TEXT" \
      && decide ask "Rolling back migrations on the dev database can drop data the user relies on — confirm first. Runs without asking only as one standalone \`docker compose exec -T app php artisan migrate:rollback --step=N\` whose N migrations are all uncommitted."

    # --- gates (ask)
    m 'phpstan.*--generate-baseline' \
      && decide ask "Regenerating the PHPStan baseline hides new errors. Fix new errors at source; only the user may approve a baseline refresh."
  done <<< "$SEGMENTS"

  # Destructive SQL: the SQL itself is usually quoted, so match the unstripped text — but only when
  # a SQL client is actually being invoked (outside quotes), not when the text is merely mentioned.
  printf '%s' "$CMD" | grep -Eiq '(^|[[:space:]/])(mysql|mariadb|psql|sqlite3)([[:space:]]|$)|artisan([[:space:]]+(--env[[:space:]]+[^-[:space:]][^[:space:]]*|-[^[:space:]]+))*[[:space:]]+(t(i(n(k(e(r)?)?)?)?)?|d(b)?)([[:space:]]|$)' \
    && printf '%s' "$TEXT" | grep -Eiq '\b(drop[[:space:]]+(table|database|schema)|truncate([[:space:]]+table)?[[:space:]]+[a-z_`])|->truncate\(|Schema::drop' \
    && decide ask "Destructive SQL against a database — confirm first."

  # Shell writes to secrets files (Edit/Write are covered below).
  printf '%s' "$TEXT" | grep -Eq '(>|>>|tee([[:space:]]+-a)?|sed[[:space:]]+-i[^|;&]*)[[:space:]]*[^[:space:]|;&]*\.env(\.[a-z]+)?([[:space:]]|$)' \
    && ! printf '%s' "$TEXT" | grep -Eq '\.env(\.testing)?\.example' \
    && decide ask "Writing to an environment/secrets file — needs the user's explicit OK."

  # Writes to gate files via the shell (redirects, sed -i, tee, cp/mv/rm/…).
  printf '%s' "$TEXT" | grep -Eq "(sed[[:space:]]+-i[^|;&]*|(>|>>|tee([[:space:]]+-a)?)[[:space:]]*[^[:space:]|;&]*|(^|[[:space:];&|(])(cp|mv|rm|chmod|ln|truncate)[[:space:]][^|;&]*)(${GATE_PATHS})" \
    && decide ask "This writes to a verification-gate file. Changing it can weaken what the user relies on to trust autonomous work — needs the user's explicit OK."
  exit 0
fi

if [ "$TOOL" = "Edit" ] || [ "$TOOL" = "Write" ] || [ "$TOOL" = "MultiEdit" ] || [ "$TOOL" = "NotebookEdit" ]; then
  FILE="$(printf '%s' "$INPUT" | jq -r '.tool_input.file_path // .tool_input.notebook_path // ""')"
  REL="${FILE#"${CLAUDE_PROJECT_DIR:-}"/}"

  case "$REL" in
    *.env.example|*.env.testing.example) ;;
    .env|*/.env|*.env|*.env.*|.env.*)
      decide ask "Editing an environment/secrets file — needs the user's explicit OK." ;;
  esac
  printf '%s' "$REL" | grep -Eq "^(${GATE_PATHS})" \
    && decide ask "This file is part of the verification gate. Changing it can weaken what the user relies on to trust autonomous work — needs the user's explicit OK."
  exit 0
fi

exit 0
