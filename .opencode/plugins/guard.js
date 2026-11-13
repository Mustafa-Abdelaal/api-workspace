// Runs .claude/hooks/guard.sh (the same rules Claude Code sessions follow) before every
// shell/edit/write/patch call, and adds the rules that only apply to the free agent.
// An unattended OpenCode run has no one to answer a prompt, so both "deny" and "ask" from the guard
// block the call; the agent sees the reason and must not work around it. A guard that cannot run
// blocks the call too, so a broken setup never fails open.
// OpenCode v2 tool names and fields (verified on 2.2.0): shell {command}, write/edit {path}; the patch
// tool names its files inside patchText.
import { spawnSync } from "node:child_process"
import { isAbsolute, join, relative } from "node:path"

// Keep in sync with .githooks/pre-commit and FORBIDDEN_RE in scripts/free-agent-run.sh.
const FORBIDDEN = /^(docs\/plans\/|scripts\/|\.githooks\/|\.claude\/|\.opencode\/|opencode\.json|backend\/phpstan|azure-pipelines|\.github\/|cicd\/|docs\/rules\/)|(^|\/)CLAUDE\.md$|(^|\/)\.env(\.|$)/
const ENV_EXAMPLE = /\.env(\.testing)?\.example$/
// In a lane (FREE_AGENT_LANE is set) the shared docs are written after landing by the overnight run's docs writer;
// the agent writes its docs note instead (docs/plans/AGENT.md step 6). Keep in sync with SHARED_DOCS in
// scripts/night.py and SHARED_DOCS_RE in scripts/free-agent-run.sh.
const IN_LANE = Boolean(process.env.FREE_AGENT_LANE)
const SHARED_DOCS = /^(README\.md$|docs\/handbook\/|docs\/sync-state\.md$|docs\/product\/|docs\/phase-[^/]+\.md$|docs\/stale-screenshots\.md$|docs\/backlog\.md$)/
const SHARED_DOCS_IN_SHELL = /(^|[\s'"]|\.\/|-lanes\/[^\s/'"]+\/)(README\.md|docs\/handbook\/|docs\/sync-state\.md|docs\/product\/|docs\/phase-[^\s/]+\.md|docs\/stale-screenshots\.md|docs\/backlog\.md)/
const SHARED_DOCS_WHY = "the shared docs (README, handbook, product docs, phase doc, backlog, sync state, stale screenshots) are written after landing in a lane: write your docs note instead (docs/plans/AGENT.md step 6)."
const FORBIDDEN_IN_SHELL = /(docs\/plans\/|scripts\/|\.githooks\/|\.opencode\/|opencode\.json|\.claude\/|\.github\/|cicd\/|docs\/rules\/|CLAUDE\.md|(^|[\s/])\.env(\s|$|["']|\.(?!(testing\.)?example)))/
// A write token, with the rest of its command segment (the segment ends at | ; & or a newline).
const SHELL_WRITE = /(>|\btee\b|\bsed\s+-i|\bperl\s+-\S*i|\b(cp|mv|rm|chmod|ln|truncate|install|dd)\b|\bopen\([^)]*['"][wa]|\bwriteFile(Sync)?\b)[^|;&\n]*/g
// git, any options (-C dir, -c k=v, -Cfoo, --git-dir=x, -P), then push/tag/send-pack as the subcommand.
const PUSH_OR_TAG = /(^|[\s;&|("'/])git(\s+-\S+(\s+[^-\s]\S*)?)*\s+(push|tag|send-pack)(\s|$|["'])/
// The stash stack is shared with the owner's and the coordinator's stashes: a bare pop can restore theirs.
const STASH = /(^|[\s;&|("'/])git(\s+-\S+(\s+[^-\s]\S*)?)*\s+stash(\s|$|["'])/
// Frontend tests pass only in the frontend-check container (the dev-server `frontend` container and the host
// have a different API base URL, so MSW matches nothing and page tests fail for no reason).
const FRONTEND_TEST = /(^|\s)(npx\s+vitest|vitest\s+(run|related)|(npm|pnpm|yarn)\s+(run\s+)?test)\b/
// In a lane (a separate worktree, scripts/lane.sh) the same container is reached as `scripts/lane.sh run <lane|.> fe`.
const IN_CHECK_CONTAINER = /\bdocker\s+compose\s+run\b.*\sfrontend-check\s|(^|\s)(\.\/)?scripts\/lane\.sh\s+run\s+\S+\s+fe\s/
// Heredoc bodies (commit messages, file contents) are data, not commands.
const stripHeredocs = (cmd) => cmd.replace(/(<<-?\s*['"]?(\w+)['"]?[^\n]*\n)[\s\S]*?\n\s*\2(?=\n|$)/g, "$1")

const WRITE_TOOLS = { write: "Write", edit: "Edit", multiedit: "Edit" }
const PATCH_TOOLS = new Set(["patch", "apply_patch", "applypatch"])
const SHELL_TOOLS = new Set(["shell", "bash"])

const block = (why) => { throw new Error(`Blocked by project guard: ${why}`) }

export default {
  id: "postboy.guard",
  async setup(ctx) {
    const directory = ctx.location?.directory

    const runGuard = (tool, command, filePath) => {
      const res = spawnSync(join(directory, ".claude/hooks/guard.sh"), [], {
        cwd: directory,
        input: JSON.stringify({ tool_name: tool, cwd: directory, tool_input: { command, file_path: filePath } }),
        encoding: "utf8",
        env: { ...process.env, CLAUDE_PROJECT_DIR: directory },
      })
      if (res.error || res.status !== 0) {
        block(`the project guard failed to run (${res.error?.message ?? `exit ${res.status}`}).`)
      }
      let out
      try { out = JSON.parse(res.stdout || "{}").hookSpecificOutput } catch { block("the project guard returned unreadable output.") }
      if (out && (out.permissionDecision === "deny" || out.permissionDecision === "ask")) {
        block(out.permissionDecisionReason)
      }
    }

    const checkPath = (tool, p) => {
      const rel = isAbsolute(p) ? relative(directory, p) : p.replace(/^\.\//, "")
      if (FORBIDDEN.test(rel) && !ENV_EXAMPLE.test(rel)) {
        block(`${rel} is off limits to this agent (plans, scripts, hooks, CI, agent config, constraint docs and .env files are changed by people).`)
      }
      if (IN_LANE && SHARED_DOCS.test(rel)) block(`${rel}: ${SHARED_DOCS_WHY}`)
      runGuard(tool, undefined, p)
    }

    await ctx.tool.hook("execute.before", (event) => {
      if (!directory) block("the project guard cannot find the project directory.")
      const name = String(event.tool).toLowerCase()
      const input = event.input ?? {}

      if (name === "execute") block("the execute (code) tool is not allowed here; use the shell, edit and write tools.")

      if (SHELL_TOOLS.has(name)) {
        const cmd = String(input.command ?? "")
        const text = stripHeredocs(cmd)
        if (PUSH_OR_TAG.test(text)) block("pushing and tagging are done by the owner, never by this agent.")
        // Check each segment on its own; `git commit` segments carry free text (the message), not targets.
        for (const segment of text.split(/[;&|\n]+/)) {
          if (/^\s*git\s+commit\b/.test(segment)) continue
          if (STASH.test(segment)) {
            block("git stash is not for this agent (the stash stack is shared). To check whether a failure is older than your change, don't: report it under \"Found along the way\" with the exact command and error.")
          }
          if (FRONTEND_TEST.test(segment) && !IN_CHECK_CONTAINER.test(segment)) {
            block("frontend tests only pass in the frontend-check container. Run scripts/verify.sh, or one file with: docker compose run --rm --no-deps -T frontend-check npx vitest run <file> (in a lane: scripts/lane.sh run . fe npx vitest run <file>)")
          }
          for (const m of segment.matchAll(SHELL_WRITE)) {
            if (FORBIDDEN_IN_SHELL.test(m[0])) {
              block("a shell command that writes to plans, scripts, hooks, CI, agent config, constraint docs or .env files.")
            }
            if (IN_LANE && SHARED_DOCS_IN_SHELL.test(m[0])) block(SHARED_DOCS_WHY)
          }
        }
        return runGuard("Bash", cmd, undefined)
      }

      if (WRITE_TOOLS[name]) {
        const p = input.path ?? input.filePath ?? input.file_path
        if (!p) block(`${name} call without a file path.`)
        return checkPath(WRITE_TOOLS[name], String(p))
      }

      if (PATCH_TOOLS.has(name)) {
        const text = String(input.patchText ?? input.patch ?? input.diff ?? "")
        const paths = [...text.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to):\s*(.+?)\s*$/gm)].map((m) => m[1])
        if (paths.length === 0) block("a patch that names no files cannot be checked.")
        for (const p of paths) checkPath("Edit", p)
        return
      }
      // Read-only and bookkeeping tools (read, glob, grep, list, todo, question, skill, web, task) pass.
    })
  },
}
