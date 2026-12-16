#!/usr/bin/env python3
"""Overnight scheduler: runs a queue of items through lanes with no long-lived Claude coordinator.

  scripts/night.py start <queue file | item ids...> [--lanes N]   preflight, then the loop in the background
  scripts/night.py add <queue file | item ids...> [--before ID]   queue more items into a stopped, open run (at
      [--no-start] [--run ID]                                     the end, or ahead of ID), then start its loop
                                                                  again unless --no-start
  scripts/night.py lanes <1-6> [--run ID]                         change the lane ceiling of a stopped, open run
  scripts/night.py status [--run ID] [--json]                     a short snapshot: counts, each item's step (x of y)
                                                                  and ETA, usage-limit pause, memory, spend, events
  scripts/night.py watch [--interval S] [--run ID]                the same view redrawn in place until the run closes
                                                                  (Ctrl-C only stops watching, never the run)
  scripts/night.py resume [--run ID]                              continue after a shutdown or crash (safe while
                                                                  the loop runs: it says so and exits)
  scripts/night.py stop [--run ID]                                start no new step, let running ones end, exit
  scripts/night.py finish [--no-push] [--no-wait] [--run ID]      the owner's "finish only what you started": no
                                                                  new item; in-flight items end their rounds (a
                                                                  mid-build item with at least half its tasks ticked
                                                                  gets one Sonnet pickup, below that it is parked);
                                                                  then the full check run, the live UI walk, the
                                                                  closing commit, the push to origin/main if the
                                                                  full run is green, housekeeping, and the report;
                                                                  it shows the watch view while it waits
  scripts/night.py status --report [--raw]                        the morning report as a readable terminal summary
                                                                  (--raw prints REPORT.md in the run folder as is)
  scripts/night.py salvage <id>... | --all [--no-push] [--no-wait] [--run ID]
                                                                  re-queue parked items whose lane is kept, each at
                                                                  the step it stopped at, keeping the lane's work;
                                                                  a closed run reopens, then closes the usual way

A run whose queue runs out closes by itself the same way, without the push: `finish` then only pushes. The
push triggers the production deploy, so it never happens without `finish`.

The script runs no model itself. Per item it starts mechanical steps (scripts/lane.sh, git), free-model steps
(scripts/free-agent-run.sh) and short one-shot Claude runs (`claude -p`, fixed prompt files in
scripts/night/prompts/, a hard budget cap each), and records what each did. Design: docs/plans/overnight-v2.md
sections 4-6; how to use it: .claude/skills/night/SKILL.md.

Per item: lane -> plan (Sonnet; skipped when docs/plans/<id>.md exists) -> build (free model) -> test-must-fail
check (scripts/night/mustfail.py) -> free review by another free model (findings must quote the code) -> one fix
round by the builder for both -> Opus review -> fix (the free agent, then a Sonnet worker) -> narrow Opus re-review
-> squash -> land on local main. A Sonnet-built item gets the script check but no free review. The Opus review
judges code and product in one pass (Code: and Product: lines; both must pass, RETHINK parks) and lists rule
candidates, which the close sequence turns into a reviewed commit to the recurring-mistakes list and the review
checklist (at most MAX_NEW_RULES new rules).
A free build that can't finish goes to one Sonnet pickup worker; a keep item goes straight to one. A rebase
conflict at landing goes to one Sonnet conflict resolver, then the checks and a narrow Opus re-review again.
Lanes never edit the shared docs (SHARED_DOCS; the squash takes such edits out): each writes a docs note, and a
Sonnet docs writer updates the shared docs on main after landings (DOCS_BATCH at a time mid-run, the rest at
close).

State: $(git rev-parse --git-common-dir)/night/<run-id>/ (run.json, items/<id>/item.json, one spec, log and
result file per step). Every step is a detached process (`night.py _step <spec>`) that writes its result
file when it ends, so the loop (and `resume` after a reboot) can tell a finished step from one that died.

Queue file: one item per line, `<id> [keep] [- <statement>] [from: <ref> | from-diff: <base>..<ref>]
[after: <id>,<id>]`; blank lines and # comments are skipped. `from:` / `from-diff:` = earlier work (a commit, or
the diff between two refs) the runner applies into the fresh lane as uncommitted changes before the worker starts.
`keep` = never the free agent (auth, tenancy, proxy, credentials, shared migrations, public contracts,
the workflow, constraint docs). Without a statement the item is looked up by id in docs/backlog.md.

Env: NIGHT_TICK (seconds between loop ticks, 20), NIGHT_DIR (state root), NIGHT_FAKE=1 (fake runners: no git,
Docker, OpenCode or Claude; see scripts/night/test_night.py), NIGHT_CO_AUTHOR (the commit trailer).
"""

import argparse
import datetime
import fcntl
import json
import os
import re
import shlex
import shutil
import signal
import sqlite3
import statistics
import string
import subprocess
import sys
import time
from pathlib import Path

SCRIPT = Path(__file__).resolve()
PROMPTS = SCRIPT.parent / 'night' / 'prompts'
FAKE = os.environ.get('NIGHT_FAKE') == '1'
TICK = float(os.environ.get('NIGHT_TICK', '20'))
CO_AUTHOR = os.environ.get('NIGHT_CO_AUTHOR', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>')

MAX_LANES = 6
LANE_MB, RESERVE_MB = 1434, 2560          # docs/plans/overnight-v2.md section 5 (same numbers as scripts/lane.sh)
YOUNG_LANE_S = 600                        # a lane cut this recently doesn't show its memory yet: count it
LOAD_MAX = 7.0                            # no new lane while the 5-minute load average is above this
CLAUDE_MAX = 2                            # default Opus/Sonnet runs at once, so parallel reviews don't drain the window
CLAUDE_MAX_LIMIT = 6                      # the most `--claude-max` allows
RESTART_GRACE_S = 15                      # `finish` restarts a dead loop only this long after it last started one
STEP_TRIES = 3                            # a step that dies without a result is restarted, at most this often
BACKOFF_MIN = (10, 20, 40, 60)            # usage-limit pause when the reset time can't be read
LIMIT_WAIT_S, LIMIT_WAITS = 1800, 2       # every free model at its limit and the tree clean: wait, then retry
LAND_RETRY_S = 120
LAND_DIRTY_MSG = 'has uncommitted changes to tracked files; nothing landed'      # scripts/lane.sh land
LAND_DIRTY_MAX_S = 6 * 3600               # then the item is parked (lane kept) instead of waiting for the owner for ever
LAND_DIRTY_WAIT_S = 300                   # landing waits this long between looks when the main checkout has owner edits
DOCKER_WAIT_S = 900                       # a resumed loop waits this long for Docker to come up after a boot
OPENROUTER_DAY_CAP = 900                  # stop handing out OpenRouter models here; its daily limit is 1,000

WORKER_TOOLS = ','.join(['Bash(git add *)', 'Bash(git commit *)', 'Bash(git rm *)', 'Bash(git mv *)',
                         'Bash(git restore *)', 'Bash(scripts/lane.sh run *)', 'Bash(graphify *)',
                         'Bash(scripts/verify.sh)', 'Bash(scripts/verify.sh *)',     # also in .claude/settings.json; a lane's own copy may lag
                         # Exact forms only for diff, show and log: each takes `--output=<file>` and would write a file.
                         'Bash(git status*)', 'Bash(git ls-tree*)', 'Bash(git diff)', 'Bash(git diff --stat)',
                         'Bash(git diff HEAD)', 'Bash(git diff --cached)', 'Bash(git show HEAD)',
                         'Bash(git show --stat HEAD)', 'Bash(git log --oneline -20)'])
# Docs every item would edit, so lanes never do (overnight-v2 section 7): a lane writes a docs note, and one docs
# writer updates these on main after landing. Keep in sync with SHARED_DOCS_RE in scripts/free-agent-run.sh and
# SHARED_DOCS in .opencode/plugins/guard.js.
SHARED_DOCS = re.compile(r'^(README\.md$|docs/handbook/|docs/sync-state\.md$|docs/product/|docs/phase-[^/]+\.md$'
                         r'|docs/stale-screenshots\.md$|docs/backlog\.md$)')
DOCS_BATCH = 3                            # mid-run, the docs writer waits for this many landings while items run
# step: (model, budget cap in USD, permission mode, extra arguments). `--permission-prompts none` on every run:
# anything that would prompt is denied (verified 2026-11-13: allow rules and the guard hook apply as in an
# interactive session, a guard "ask" is denied instead of waiting, and --agent reviewer runs the reviewer).
CLAUDE = {
    'plan': ('sonnet', 1.0, 'acceptEdits', []),
    'review': ('opus', 3.0, 'dontAsk', ['--agent', 'reviewer']),
    'rereview': ('opus', 3.0, 'dontAsk', ['--agent', 'reviewer']),
    'pickup': ('sonnet', 4.0, 'acceptEdits', ['--allowedTools', WORKER_TOOLS]),
    'fixer': ('sonnet', 4.0, 'acceptEdits', ['--allowedTools', WORKER_TOOLS]),
    'walk': ('sonnet', 4.0, 'dontAsk', ['--allowedTools', 'mcp__playwright']),
    'docs': ('sonnet', 1.5, 'acceptEdits', ['--allowedTools', WORKER_TOOLS]),
    'resolve': ('sonnet', 1.5, 'acceptEdits', ['--allowedTools', WORKER_TOOLS + ',Bash(git rebase *)']),
    'rules': ('sonnet', 1.5, 'acceptEdits', []),
    'rulesreview': ('opus', 3.0, 'dontAsk', ['--agent', 'reviewer']),
}
# The files the end-of-run rule feedback may change (overnight-v2 section 6, step 6).
RULE_FILES = ('docs/plans/AGENT.md', 'docs/rules/review-checklist.md')
MAX_NEW_RULES = 3
ROLE = {'plan': 'planner', 'review': 'Opus review', 'rereview': 'Opus review', 'pickup': 'Sonnet worker',
        'fixer': 'Sonnet worker', 'walk': 'UI walk', 'docs': 'docs writer', 'resolve': 'conflict resolver',
        'rules': 'rule feedback', 'rulesreview': 'Opus review'}
# `salvage`: the step a parked item stopped at -> the step it is re-queued at (the pipeline carries on from there).
SALVAGE_STEP = {'pickup': 'pickup', 'build': 'pickup', 'fixer': 'fixer', 'fix': 'fixer', 'prefix': 'fixer',
                'review': 'review', 'rereview': 'rereview'}
GRAPHIFY_TIMEOUT_S = 300                  # it hung for 20 minutes once; on timeout it is skipped and listed
# Later steps first, so items finish before new ones take the Claude slots.
RANK = {'land': 9, 'resolve': 8, 'squash': 8, 'rereview': 7, 'fixer': 6, 'fix': 6, 'review': 5, 'prefix': 5,
        'freereview': 4, 'mustfail': 4, 'recheck': 4, 'rerun': 9,
        'pickup': 3, 'build': 2, 'plan': 1}
CODE_PREFIXES = ('backend/', 'frontend/', 'e2e/')
PATH_TOKEN = re.compile(r'(?:@/)?[A-Za-z0-9_./-]+\.(?:tsx?|php)\b')
MAX_TOKEN_MATCHES = 3                     # a name that matches more files than this (index.ts) says nothing
# `finish` gives work in flight a time limit; these long steps are stopped at it. Review, squash, land, the
# checks and the conflict resolver are never cut: they are nearly done, or they leave the lane mid-rebase.
GRACE_STEPS = ('build', 'prefix', 'fix', 'pickup', 'fixer')
GRACE_MIN_S, GRACE_MAX_S, GRACE_FACTOR = 20 * 60, 45 * 60, 1.5
RERUN_MAX_FILES = 6                       # more failing test files than this after a rebase is no flake


# ---- small helpers ------------------------------------------------------------------------------------------

def now():
    return time.time()


def hhmm(t):
    return time.strftime('%H:%M', time.localtime(t))


def load(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def save(path, data):
    path = Path(path)
    tmp = path.with_name(path.name + '.tmp')
    with open(tmp, 'w') as f:
        json.dump(data, f, indent=1, sort_keys=True)
    os.replace(tmp, path)


def tail(path, n=6000):
    try:
        with open(path, 'rb') as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - n))
            return f.read().decode('utf-8', 'replace')
    except FileNotFoundError:
        return ''


def boot_id():
    try:
        return Path('/proc/sys/kernel/random/boot_id').read_text().strip()
    except OSError:
        return ''


def mem_avail_mb():
    if FAKE and os.environ.get('NIGHT_FAKE_MEM_MB'):
        return int(os.environ['NIGHT_FAKE_MEM_MB'])
    for line in Path('/proc/meminfo').read_text().splitlines():
        if line.startswith('MemAvailable:'):
            return int(line.split()[1]) // 1024
    return 0


def load5():
    if FAKE and os.environ.get('NIGHT_FAKE_LOAD'):
        return float(os.environ['NIGHT_FAKE_LOAD'])
    return os.getloadavg()[1]


def openrouter_requests_today(db=None):
    """OpenRouter requests made from this machine since 00:00 UTC (when its daily free limit resets), counted as
    the assistant messages OpenCode stored for that provider, owner's own sessions included: the limit is per
    account. None when OpenCode's database can't be read (missing, locked, schema changed): the cap then can't
    apply, and status says so."""
    if FAKE:
        v = os.environ.get('NIGHT_FAKE_OPENROUTER')
        return int(v) if v else None
    db = Path(db or os.environ.get('NIGHT_OPENCODE_DB') or Path.home() / '.local/share/opencode/opencode.db')
    since_ms = int(now() // 86400 * 86400 * 1000)
    try:
        con = sqlite3.connect(f'file:{db}?mode=ro', uri=True, timeout=5)
        try:
            # json_valid first: one truncated row must not make the whole count fail (and the cap lapse).
            return con.execute("SELECT count(*) FROM session_message WHERE type = 'assistant' AND time_created >= ?"
                               " AND json_valid(data) AND json_extract(data, '$.model.providerID') = 'openrouter'",
                               (since_ms,)).fetchone()[0]
        finally:
            con.close()
    except sqlite3.Error:
        return None


def rank_models(models, ordinal, openrouter_used=None):
    """The ranked free models, starting with one provider on even lanes and the other on odd ones, so one
    provider's outage or rate limit doesn't stall every lane (overnight-v2 section 5). Past OPENROUTER_DAY_CAP
    requests today, OpenRouter models are left out: the account's daily limit is 1,000 (section 11)."""
    if openrouter_used is not None and openrouter_used >= OPENROUTER_DAY_CAP:
        models = [m for m in models if not m.startswith('openrouter/')]
    first = 'openrouter/' if ordinal % 2 else 'opencode/'
    return [m for m in models if m.startswith(first)] + [m for m in models if not m.startswith(first)]


def model_env(models):
    """FREE_AGENT_MODEL for a list of models. An empty list becomes a lone newline, never '': the runner reads ''
    as "use docs/plans/free-models.txt" (every model, OpenRouter's past the cap too), and a blank list as "no
    model available" (exit 13, the item waits)."""
    return '\n'.join(models) or '\n'


def openrouter_line(used):
    if used is None:
        return "OpenRouter requests today: unknown (OpenCode's database can't be read), so its daily cap isn't applied."
    if used >= OPENROUTER_DAY_CAP:
        return f'OpenRouter: {used} requests today (UTC), past the cap of {OPENROUTER_DAY_CAP}: no new step gets an ' \
               f'OpenRouter model until 00:00 UTC.'
    return f'OpenRouter: {used} of {OPENROUTER_DAY_CAP} requests since 00:00 UTC (the current UTC day only).'


def spawn(argv, cwd):
    """Start argv detached (own session, so one killpg stops it and everything it started; no terminal, no
    pipes). Returns its pid; reap() collects it when it exits."""
    pid = os.fork()
    if pid == 0:
        try:
            os.setsid()
            os.chdir(cwd)
            fd = os.open(os.devnull, os.O_RDWR)
            for target in (0, 1, 2):
                os.dup2(fd, target)
            os.execv(argv[0], argv)
        finally:
            os._exit(127)
    return pid


def reap():
    """Collect exited step wrappers (children of the loop), so a finished one is not a zombie that looks alive."""
    while True:
        try:
            pid, _ = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return
        if pid == 0:
            return


def alive(run):
    """True while the step process recorded in `run` is still running (same boot, same command, not a zombie)."""
    if run.get('boot') != boot_id():
        return False
    pid = run['pid']
    try:
        os.kill(pid, 0)
        stat = Path(f'/proc/{pid}/stat').read_text()
        cmdline = Path(f'/proc/{pid}/cmdline').read_bytes().decode('utf-8', 'replace')
    except (ProcessLookupError, PermissionError, FileNotFoundError):
        return False
    return stat.rsplit(')', 1)[1].split()[0] != 'Z' and run['spec'] in cmdline


def code_files(paths):
    return {p for p in paths if p.startswith(CODE_PREFIXES)}


def resolve_touches(text, files):
    """The code files a planner's brief names. It writes paths as it reads them ("lib/store.ts", "FolderRow.tsx"):
    each is matched to the repository's files by path suffix; a name that matches more than MAX_TOKEN_MATCHES files
    says nothing and is dropped; a name that matches none (a new file) is ignored."""
    found = set()
    for token in set(PATH_TOKEN.findall(text)):
        token = token.lstrip('./')
        if token.startswith('@/'):
            token = 'frontend/src/' + token[2:]
        hits = [f for f in files if f == token or f.endswith('/' + token)]
        if 0 < len(hits) <= MAX_TOKEN_MATCHES:
            found.update(hits)
    return sorted(code_files(found))


def failing_test_files(land_log, read=None):
    """The Vitest files that failed in a land log, when it is certain which they are (else []). Only when Vitest was
    the one check that failed: tsc, ESLint or PHP red is not a flake. The land log keeps the last 60 lines of
    Vitest's output, which for a Testing Library failure is a DOM dump, so the FAIL lines are read from the full log
    whose path verify.sh prints ("full log: <path>"). The number of files found has to equal Vitest's own
    "Test Files  N failed", and a run with unhandled errors is never a flake: a file missing from the list would
    land broken after a green re-run. Paths are relative to frontend/, as `npx vitest run` takes them."""
    ansi = re.compile(r'\x1b\[[0-9;]*m')
    land_log = ansi.sub('', land_log)
    m = re.search(r'^verify: FAILED \u2014 (.*)$', land_log, re.M)
    if not m or not re.fullmatch(r'vitest[^()]*\(related\)', m.group(1).strip()):
        return []
    path = re.search(r'^----- vitest \(related\) .*?full log: (\S+?)\) -----$', land_log, re.M)
    if not path:
        return []
    try:
        full = ansi.sub('', (read or (lambda p: Path(p).read_text(errors='ignore')))(path.group(1)))
    except OSError:
        return []
    if re.search(r'Vitest caught \d+ unhandled error', full):
        return []
    count = re.findall(r'^\s*Test Files\s+(\d+) failed', full, re.M)
    files = sorted(set(re.findall(r'^\s*FAIL\s+(?:\S+\s+)?(src/\S+?\.test\.tsx?)\b', full, re.M)))
    return files if count and len(files) == int(count[-1]) else []


def default_grace_s(medians):
    """The time limit `finish` gives work in flight: one and a half times the longest typical work step of a worker
    (pickup, fixer, fix), never under 20 or over 45 minutes."""
    longest = max(medians.get(s, DEFAULT_STEP_S[s]) for s in ('pickup', 'fixer', 'fix'))
    return int(min(GRACE_MAX_S, max(GRACE_MIN_S, GRACE_FACTOR * longest)))


def qjoin(paths):
    return ' '.join(shlex.quote(p) for p in paths)


def shared_docs(paths):
    return sorted(p for p in paths if SHARED_DOCS.match(p))


def note_says_none(text):
    """A docs note whose first line is "none — <reason>": the item changes nothing users see."""
    first = next((l.strip() for l in text.splitlines() if l.strip() and not l.startswith('#')), '')
    return bool(re.match(r'^(docs:\s*)?none\b', first, re.I))


def worker_note_path(lane_dir, item_id):
    """Where a Claude worker writes its docs note: next to the lanes, outside every repo and outside .git. Claude
    Code refuses every write under .git/ as a "sensitive file" (the runner's own note path is there), and 7 items
    parked over exactly that on 2026-11-14. The script copies the note to the runner's path (Night.collect_docs_note)."""
    return Path(lane_dir).parent / '.docs-notes' / f'{item_id}.docs-note.md'


def extract_docs_note(text):
    """The docs note a worker put at the end of its reply instead of in a file: a heading line "Docs note" ("## Docs
    note", "**Docs note (for the docs writer)**", a bare "Docs note", or "Docs note: <text>"), then the note, up to the
    DONE/PARKED/FAILED line, the next heading, or a paragraph that is no list. None when there is none."""
    lines = text.splitlines()
    status = re.compile(r'^\W*(DONE|PARKED|FAILED|NOTHING):')
    heading = re.compile(r'^\s*(#{1,6}\s|\*\*[^*\n]+\*\*\s*$)')
    listish = re.compile(r'^\s*([-*+]\s|\d+[.)]\s|\||\s)')
    junk = re.compile(r'(could not|couldn.t|was denied|denied as)\b.*\b(writ|sav|note)|.*sensitive file|unchanged\b', re.I)
    for i in range(len(lines) - 1, -1, -1):
        m = re.match(r'^[ \t]*(#{1,6}[ \t]*)?(\*\*|__)?[ \t]*docs note\b(.*)$', lines[i], re.I)
        if not m:
            continue
        rest = m.group(3)
        colon = re.match(r'^[^:\n]{0,60}?:[\s*_]*(.*)$', rest)
        inline = colon.group(1).strip() if colon else ''
        bare = not re.sub(r'\([^)]*\)|[\s*_:]', '', rest)          # the line is only the words, maybe "(for ...)"
        if not (m.group(1) or m.group(2) or colon or bare) \
                or junk.match(inline):
            continue                      # a sentence that merely starts with the words
        body, gap = [inline] if inline else [], False
        for line in lines[i + 1:]:
            if status.match(line) or heading.match(line):
                break
            started = any(l.strip() for l in body)
            gap = gap or (started and not line.strip())
            if started and gap and line.strip() and not listish.match(line):
                break
            body.append(line)
        note = '\n'.join(body).strip()
        if note and not junk.match(re.sub(r'^[-*+\s]+', '', note.splitlines()[0])):   # a body that says the write failed
            return note
    return None


def substantive_note(text):
    """A reply's docs note worth replacing an existing note with: a list or several words, not "unchanged"."""
    if re.match(r'(unchanged|kept|keep|updated|no change|still\b|same\b|as before|already)', text.strip(), re.I) \
            and '\n' not in text.strip():
        return False
    return '\n' in text.strip() or len(text.strip()) >= 40


def lane_name(item_id, taken):
    base = re.sub(r'[^a-z0-9-]+', '-', item_id.lower()).strip('-')[:26] or 'item'
    name, n = base, 2
    while name in taken:
        name, n = f'{base}-{n}', n + 1
    return name


def render(template, **values):
    return string.Template((PROMPTS / f'{template}.md').read_text()).safe_substitute(**values)


def parse_queue(lines):
    items = []
    for raw in lines:
        line = re.sub(r'#.*', '', raw).strip()
        line = re.sub(r'^([-*]|\d+[.)])\s+', '', line)
        if not line:
            continue
        after, origin = [], {}
        for m in list(re.finditer(r'[\[(]?\bfrom(-diff)?:\s*([^\s\])]+)[\])]?', line, re.I))[::-1]:
            origin['from_diff' if m.group(1) else 'from'] = m.group(2)
            line = (line[:m.start()] + ' ' + line[m.end():]).strip()
        m = re.search(r'[\[(]?\bafter:\s*([^\])]+)[\])]?\s*$', line, re.I)
        if m:
            after = [a.strip() for a in re.split(r'[,\s]+', m.group(1)) if a.strip()]
            line = line[:m.start()].strip()
        m = re.match(r'^([A-Za-z0-9][A-Za-z0-9._-]*)(?:\s+(keep)\b)?\s*(?:[-:—]\s*)?(.*)$', line)
        if not m:
            raise SystemExit(f'night: cannot read queue line: {raw.strip()}')
        items.append({'id': m.group(1), 'keep': bool(m.group(2)), 'statement': m.group(3).strip(), 'after': after,
                      **origin})
    seen = set()
    for it in items:
        if it['id'] in seen:
            raise SystemExit(f'night: item {it["id"]} is in the queue twice')
        seen.add(it['id'])
    return items


def plan_header(text):
    """(planned-against, touches, ui) from a plan file, or None when the runner would refuse it."""
    base = re.search(r'^Planned against:\s*([0-9a-f]{7,40})', text, re.M)
    touches = re.search(r'^Touches:\s*(.+)$', text, re.M)
    if not base or not touches:
        return None
    ui = re.search(r'\bUI:\s*(yes|no)\b', text, re.I)
    return base.group(1), [p.strip() for p in touches.group(1).split(',') if p.strip()], \
        bool(ui and ui.group(1).lower() == 'yes')


def verdict(text):
    """The code verdict: `Code:` in a one-pass (code and product) review, `Verdict:` in a code-only one."""
    m = re.search(r'^\W*(?:Code|Verdict):\W*(APPROVE|CHANGES REQUESTED)', text, re.M | re.I)
    return m.group(1).upper() if m else None


def product_verdict(text):
    """SHIP, SHIP WITH CHANGES, RETHINK or N/A from a one-pass review's `Product:` line; None without one."""
    m = re.search(r'^\W*Product:\W*(SHIP WITH CHANGES|SHIP|RETHINK|n/a)', text, re.M | re.I)
    return m.group(1).upper() if m else None


def rule_candidates(text):
    """The bullets under a review's `Rule candidates:` heading (bold or not; blank lines before the first bullet;
    an indented line continues the bullet above), without `none`."""
    lines = text.splitlines()
    at = next((i for i, l in enumerate(lines) if re.match(r'^\W*Rule candidates\W*:', l, re.I)), None)
    if at is None:
        return []
    out = []
    rest = re.sub(r'^\W*Rule candidates\W*:[*_\s]*', '', lines[at], flags=re.I).strip()
    if rest:
        out.append(rest)
    for line in lines[at + 1:]:
        if not line.strip():
            if out:
                break             # a blank line after the bullets ends the list
            continue
        bullet = re.match(r'^[ \t]*[-*]\s+(.*)$', line)
        if bullet:
            out.append(bullet.group(1).strip())
        elif line[:1] in ' \t' and out:
            out[-1] += ' ' + line.strip()
        else:
            break
    return [c for c in out if not re.match(r'^\W*none\b', c, re.I)]


def count_findings(path):
    """Findings (### blocks, the shared format of scripts/night/findings.py) in a file; 0 when it is missing."""
    try:
        return len(re.findall(r'^###[ \t]+\S', Path(path).read_text(), re.M))
    except (FileNotFoundError, TypeError):
        return 0


def opus_findings(text):
    """Critical and Important rows in an Opus review's findings table."""
    return len(re.findall(r'^\|\s*\d+\s*\|\s*\**(Critical|Important)', text, re.M | re.I))


def worker_outcome(text):
    m = re.findall(r'^\W*(DONE|PARKED|FAILED|NOTHING):\s*(.*)$', text, re.M)
    return (m[-1][0], m[-1][1].strip()) if m else (None, '')


# ---- the step wrapper -----------------------------------------------------------------------------------------

def parse_claude_log(path):
    """Result text, cost and usage-limit state from a `claude -p --output-format stream-json --verbose` log."""
    rate, result, other = None, None, []
    with open(path, errors='replace') as f:
        for line in f:
            try:
                e = json.loads(line)
            except json.JSONDecodeError:
                other.append(line)
                continue
            if e.get('type') == 'rate_limit_event':
                rate = e.get('rate_limit_info') or rate
            elif e.get('type') == 'result':
                result = e
    text = (result or {}).get('result') or ''.join(other[-40:])
    failed = result is None or bool(result.get('is_error'))
    out = {'text': text[-12000:], 'cost': float((result or {}).get('total_cost_usd') or 0),
           'error': failed, 'subtype': (result or {}).get('subtype', 'no result')}
    limited = rate and rate.get('status') not in (None, 'allowed', 'allowed_warning')
    if failed and (limited or re.search(r'usage limit|hit your limit|limit reached|rate limit', text, re.I)):
        reset = (rate or {}).get('resetsAt')
        if not reset:
            m = re.search(r'\|(\d{10})\b', text)
            reset = int(m.group(1)) if m else None
        out.update(limit=True, reset=reset, limit_source='event' if limited else 'text')
    return out


def cmd_step(spec_path):
    """`night.py _step <spec>`: run one step's command, then write its result file. Killed = no result file."""
    spec = load(spec_path)
    env = dict(os.environ, **spec.get('env', {}))
    # A run started from inside a Claude Code session must not hand that session's project dir to a step in a
    # lane: the guard hook reads CLAUDE_PROJECT_DIR. Each `claude -p` sets its own.
    for k in ('CLAUDECODE', 'CLAUDE_PROJECT_DIR'):
        env.pop(k, None)
    env['NIGHT_STEP'] = '1'      # a worker or reviewer may not start, finish (push) or stop a run
    stdin = open(spec['stdin']) if spec.get('stdin') else subprocess.DEVNULL
    started = now()
    with open(spec['log'], 'ab') as log:
        proc = subprocess.Popen(spec['cmd'], cwd=spec['cwd'], env=env, stdin=stdin, stdout=log,
                                stderr=subprocess.STDOUT)
        rc = proc.wait()
    res = {'rc': rc, 'started': started, 'ended': now()}
    if spec['kind'] == 'claude':
        res.update(parse_claude_log(spec['log']))
    else:
        res['text'] = tail(spec['log'])
    save(spec['result'], res)


# ---- environments: the real one and the fake one the tests use ----------------------------------------------

class RealEnv:
    def __init__(self, run):
        self.root = Path(run['main_root'])
        self.common = Path(run['common'])

    def sh(self, cmd, cwd=None, check=False, timeout=None):
        p = subprocess.run(cmd, cwd=cwd or self.root, capture_output=True, text=True, timeout=timeout)
        if check and p.returncode != 0:
            raise RuntimeError(f'{" ".join(cmd)}: {(p.stdout + p.stderr).strip()[-400:]}')
        return p

    def git(self, *args, cwd=None):
        return self.sh(['git', *args], cwd=cwd, check=True).stdout.strip()

    def main_head(self):
        return self.git('rev-parse', 'main')

    def repo_files(self, d):
        """The code files of a lane (what a planner's brief can name)."""
        out = self.sh(['git', 'ls-files', '--', 'backend', 'frontend', 'e2e'], cwd=d).stdout
        return [f for f in out.splitlines() if f.endswith(('.ts', '.tsx', '.php'))]

    def docker_up(self):
        try:
            return self.sh(['docker', 'info'], timeout=60).returncode == 0
        except (OSError, subprocess.SubprocessError):
            return False

    def lane_exists(self, lane):
        return self.sh(['git', 'show-ref', '--verify', '-q', f'refs/heads/lane/{lane}']).returncode == 0 \
            or Path(self.sh(['scripts/lane.sh', 'path', lane]).stdout.strip() or '/nonexistent').exists()

    def lane_kept(self, lane, d):
        """The lane's worktree and its branch are both still there (a parked item's lane is kept for the owner)."""
        return Path(d).is_dir() and self.sh(['git', 'show-ref', '--verify', '-q', f'refs/heads/lane/{lane}']).returncode == 0

    def lane_new(self, lane):
        p = self.sh(['scripts/lane.sh', 'new', lane])
        if p.returncode != 0:
            raise RuntimeError((p.stdout + p.stderr).strip()[-400:])
        return self.sh(['scripts/lane.sh', 'path', lane], check=True).stdout.strip()

    def lane_head(self, d):
        return self.git('rev-parse', 'HEAD', cwd=d)

    def lane_dirty(self, d):
        return bool(self.git('status', '--porcelain', '--untracked-files=no', cwd=d))

    def lane_ff(self, d):
        self.git('merge', '-q', '--ff-only', 'main', cwd=d)

    def apply_origin(self, d, ref, diff):
        """(ok, text): the earlier work of a queue line's `from: <ref>` (one commit) or `from-diff: <base>..<ref>`,
        applied into the fresh lane as uncommitted changes. A failure leaves the lane as cut."""
        base, dots, tip = (diff or '').partition('..')
        if diff and (not dots or not base or not tip):
            return False, f'from-diff needs <base>..<ref>, got {diff}'
        for r in (base, tip) if diff else (ref,):
            if r.startswith('-') or self.sh(['git', 'rev-parse', '--verify', '-q', f'{r}^{{commit}}'], cwd=d).returncode:
                return False, f'{r} is not a commit or branch in this repository'
        if diff:
            patch = self.sh(['git', 'diff', '--binary', base, tip], cwd=d).stdout
            if not patch.strip():
                return False, f'{diff} has no changes'
            p = subprocess.run(['git', 'apply', '-3'], cwd=d, input=patch, capture_output=True, text=True)
        else:
            p = self.sh(['git', 'cherry-pick', '--no-commit', ref], cwd=d)
        if p.returncode != 0:
            self.sh(['git', 'cherry-pick', '--quit'], cwd=d)
            self.sh(['git', 'reset', '-q', '--hard', 'HEAD'], cwd=d)
            return False, (p.stdout + p.stderr).strip()
        return True, ''

    def lane_reset_soft(self, d, sha):
        self.git('reset', '-q', '--soft', sha, cwd=d)

    def first_message(self, d, start):
        first = self.git('rev-list', '--reverse', f'{start}..HEAD', cwd=d).splitlines()
        return self.git('log', '-1', '--format=%B', first[0], cwd=d) if first else ''

    def changed(self, d, start):
        return self.git('diff', '--name-only', f'{start}..HEAD', cwd=d).splitlines()

    def shared_changes(self, d, start):
        """[(path, existed at start)] for the shared docs the lane's commits change."""
        files = shared_docs(self.git('diff', '--no-renames', '--name-only', f'{start}..HEAD', cwd=d).splitlines())
        return [(f, self.sh(['git', 'cat-file', '-e', f'{start}:{f}'], cwd=d).returncode == 0) for f in files]

    def rebasing(self, d):
        return any(Path(self.git('rev-parse', '--path-format=absolute', '--git-path', p, cwd=d)).exists()
                   for p in ('rebase-merge', 'rebase-apply'))

    def landed_since(self, start):
        """What landed on main since the lane's start commit, for the conflict resolver."""
        return self.git('log', '--format=%h %s%n%b', f'{start}..main')[-6000:]

    def main_dirty(self):
        """Tracked files with uncommitted changes (staged or not) in the main checkout; a land refuses to move main
        past them. -z and quotepath=off: paths come back exactly as written, spaces and all."""
        out = self.sh(['git', '-c', 'core.quotepath=off', 'diff', '--name-only', '-z', 'HEAD'], check=True).stdout
        return [p for p in out.split('\0') if p]

    def main_diff(self, files):
        return self.sh(['git', 'diff', '--', *files]).stdout

    def new_checklist_rules(self):
        """Rule rows the uncommitted change adds to the review checklist."""
        diff = self.sh(['git', 'diff', '-U0', '--', 'docs/rules/review-checklist.md']).stdout
        return len(re.findall(r'^\+\|\s*[A-Z0-9]+-\d+\s*\|', diff, re.M))

    def changed_on_main(self, a, b):
        return self.sh(['git', '-c', 'core.quotepath=off', 'diff', '--name-only', '-z', f'{a}..{b}'],
                       check=True).stdout.split('\0')

    def onto_main(self, d, rebased_onto):
        """(rebased_onto is an ancestor of HEAD, commits on top of HEAD's merge base with main, that merge base) for
        a lane after a resolver's rebase. Measured against the main it rebased onto: main may have moved since."""
        ancestor = self.sh(['git', 'merge-base', '--is-ancestor', rebased_onto, 'HEAD'], cwd=d).returncode == 0
        base = self.git('merge-base', 'HEAD', 'main', cwd=d)
        return ancestor, int(self.git('rev-list', '--count', f'{base}..HEAD', cwd=d)), base

    def rebase_abort(self, d):
        self.sh(['git', 'rebase', '--abort'], cwd=d)

    def restore_main(self, paths):
        self.sh(['git', 'restore', '-q', '--staged', '--worktree', '--', *paths])

    def lane_rm(self, lane, d, item_id):
        plan = Path(d) / 'docs' / 'plans' / f'{item_id}.md'
        if plan.exists() and not self.sh(['git', 'ls-files', '--error-unmatch', str(plan)], cwd=d).stdout:
            plan.unlink()   # the run's own untracked copy; lane.sh rm refuses a lane with untracked files
        p = self.sh(['scripts/lane.sh', 'rm', lane])
        return p.returncode, (p.stdout + p.stderr).strip()

    def commit_text(self, sha, fmt='%B'):
        return self.git('log', '-1', f'--format={fmt}', sha)

    def ensure_idle(self, lane=None, d=None):
        """No OpenCode run may still work in the tree before anyone else touches it (free-agent-run skill)."""
        env = dict(os.environ, FREE_AGENT_LANE=lane) if lane else None
        p = subprocess.run(['scripts/free-agent-run.sh', '--ensure-idle'], cwd=d or self.root, env=env,
                           capture_output=True, text=True)
        if 'IDLE' not in p.stdout:
            raise RuntimeError(f'OpenCode is not idle{f" in lane {lane}" if lane else ""}: '
                               f'{(p.stdout + p.stderr).strip()[-300:]}')

    def restore_stash(self, stash, start_head):
        """Pop the owner's stash (by its recorded hash) unless it overlaps what landed. Returns (restored, note)."""
        refs = self.git('stash', 'list', '--format=%gd %H').splitlines()
        ref = next((r.split()[0] for r in refs if r.endswith(stash['hash'] or '-')), None)
        if not ref:
            return False, f'the stash "{stash["message"]}" ({stash["hash"]}) is gone; nothing restored'
        mine = set(self.git('stash', 'show', '--include-untracked', '--name-only', ref).splitlines())
        landed = set(self.git('diff', '--name-only', f'{start_head}..main').splitlines())
        if mine & landed:
            return False, (f'your stashed work overlaps files the run changed ({", ".join(sorted(mine & landed)[:5])}); '
                           f'it is still in {ref} ("{stash["message"]}"): git stash pop --index {ref}')
        p = self.sh(['git', 'stash', 'pop', '--index', ref])
        if p.returncode != 0:
            return False, f'git stash pop --index {ref} failed ({(p.stdout + p.stderr).strip()[-200:]}); the stash is kept'
        return True, f'your uncommitted work is back ({stash["files"]} file(s))'

    def stop_stack(self):
        self.sh(['docker', 'compose', 'stop'])

    def push(self, sha):
        p = self.sh(['git', 'push', 'origin', f'{sha}:refs/heads/main'])
        return p.returncode, (p.stdout + p.stderr).strip()

    def runner_state(self, lane):
        return self.common / 'free-agent' / 'lanes' / lane

    def runner_phase(self, lane, item_id):
        """free-agent-run.sh's current phase (agent, verify, ended...) from its status file, '' when unknown."""
        try:
            text = (self.runner_state(lane) / f'{item_id}.run').read_text()
        except FileNotFoundError:
            return ''
        m = re.search(r'^phase=(\S*)', text, re.M)
        return m.group(1) if m else ''

    def index_clean(self):
        return self.sh(['git', 'diff', '--cached', '--quiet']).returncode == 0

    def progress(self, lane, item_id):
        try:
            text = (self.runner_state(lane) / f'{item_id}.progress.md').read_text()
        except FileNotFoundError:
            return 0, 0
        done = len(re.findall(r'^\s*- \[[xX]\]', text, re.M))
        return done, done + len(re.findall(r'^\s*- \[ \]', text, re.M))

    def free_models(self, ordinal):
        """The ranked free models for a lane (rank_models), one per line."""
        path = self.root / 'docs' / 'plans' / 'free-models.txt'
        models = [m for m in (re.sub(r'#.*', '', l).strip() for l in path.read_text().splitlines()) if m]
        return model_env(rank_models(models, ordinal, openrouter_requests_today()))

    def claude_cmd(self, step):
        model, cap, mode, extra = CLAUDE[step]
        return ['claude', '-p', '--model', model, '--max-budget-usd', str(cap), '--permission-mode', mode,
                '--permission-prompts', 'none', '--output-format', 'stream-json', '--verbose',
                '--no-session-persistence', *extra]


class FakeEnv(RealEnv):
    """NIGHT_FAKE=1: lanes are folders, heads are labels in fake-env.json, and every step runs `night.py _fake`,
    which plays the outcome scripted in <run>/fake.json (scripts/night/test_night.py)."""

    def __init__(self, run):
        super().__init__(run)
        self.dir = Path(run['dir'])

    def state(self, change=None):
        with open(self.dir / 'fake-env.lock', 'w') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            s = load(self.dir / 'fake-env.json', {'main': 'm0', 'lanes': {}, 'calls': []})
            if change:
                change(s)
                save(self.dir / 'fake-env.json', s)
            return s

    def call(self, *what):
        self.state(lambda s: s['calls'].append(' '.join(what)))

    def main_head(self):
        return self.state()['main']

    def docker_up(self):
        return not os.path.exists(self.dir / 'docker-down')

    def lane_exists(self, lane):
        return lane in self.state()['lanes']

    def repo_files(self, d):
        return load(self.dir / 'fake-files.json', [])

    def lane_kept(self, lane, d):
        return lane in self.state()['lanes']

    def lane_new(self, lane):
        fail = os.environ.get('NIGHT_FAKE_LANE_FAIL')
        if fail and lane in fail.split(','):
            raise RuntimeError('fake: lane.sh new failed')
        d = self.dir / 'fake-lanes' / lane
        (d / 'docs' / 'plans').mkdir(parents=True, exist_ok=True)
        self.state(lambda s: s['lanes'].__setitem__(lane, {'head': s['main'], 'dirty': False, 'n': 0}))
        self.call('lane-new', lane)
        return str(d)

    def lane_of(self, d):
        return Path(d).name

    def lane_head(self, d):
        return self.state()['lanes'][self.lane_of(d)]['head']

    def lane_dirty(self, d):
        return self.state()['lanes'][self.lane_of(d)]['dirty']

    def apply_origin(self, d, ref, diff):
        if 'NIGHT_FAKE_APPLY_FAIL' in os.environ:
            return False, os.environ['NIGHT_FAKE_APPLY_FAIL']
        self.state(lambda s: s['lanes'][self.lane_of(d)].__setitem__('dirty', True))
        self.call('apply-origin', self.lane_of(d), diff or ref)
        return True, ''

    def lane_ff(self, d):
        self.state(lambda s: s['lanes'][self.lane_of(d)].__setitem__('head', s['main']))

    def lane_reset_soft(self, d, sha):
        def ch(s):
            s['lanes'][self.lane_of(d)].update(head=sha, dirty=True)
        self.state(ch)
        self.call('reset-soft', self.lane_of(d), sha)

    def first_message(self, d, start):
        return 'Fake change\n\nVerification: x\nDecisions:\n- none\nDocs: none\n'

    def commit_text(self, sha, fmt='%B'):
        return 'Fake change' if fmt == '%s' else 'Fake change\n\nDecisions:\n- picked the fake way\nDocs: none\n'

    def ensure_idle(self, lane=None, d=None):
        self.call('ensure-idle', lane or 'main')

    def restore_stash(self, stash, start_head):
        self.call('stash-pop', stash['message'])
        return True, f'your uncommitted work is back ({stash["files"]} file(s))'

    def stop_stack(self):
        self.call('stack-stop')

    def push(self, sha):
        self.state(lambda s: s.__setitem__('pushed', sha))
        self.call('push', sha)
        return 0, 'pushed'

    def changed(self, d, start):
        return ['frontend/src/fake.tsx']

    def shared_changes(self, d, start):
        return [tuple(s) for s in self.state()['lanes'][self.lane_of(d)].get('shared', [])]

    def onto_main(self, d, rebased_onto):
        ln = self.state()['lanes'][self.lane_of(d)]
        return ln.get('onto', [True, 1, self.state()['main']])

    def rebase_abort(self, d):
        self.state(lambda s: s['lanes'][self.lane_of(d)].__setitem__('rebasing', False))
        self.call('rebase-abort', self.lane_of(d))

    def changed_on_main(self, a, b):
        return self.state().get('main_changed', ['README.md'])

    def main_diff(self, files):
        return 'fake diff of ' + ' '.join(files)

    def new_checklist_rules(self):
        return self.state().get('new_rules', 1)

    def rebasing(self, d):
        return self.state()['lanes'][self.lane_of(d)].get('rebasing', False)

    def landed_since(self, start):
        return 'abc1234 Fake change that landed first'

    def main_dirty(self):
        return self.state().get('main_dirty', [])

    def restore_main(self, paths):
        self.state(lambda s: s.__setitem__('main_dirty', [p for p in s.get('main_dirty', []) if p not in paths]))
        self.call('restore-main', *paths)

    def lane_rm(self, lane, d, item_id):
        self.state(lambda s: s['lanes'].pop(lane, None))
        shutil.rmtree(d, ignore_errors=True)
        self.call('lane-rm', lane)
        return 0, f'lane {lane}: removed'

    def runner_state(self, lane):
        p = self.dir / 'fake-runner' / lane
        p.mkdir(parents=True, exist_ok=True)
        return p

    def progress(self, lane, item_id):
        return tuple(self.state()['lanes'].get(lane, {}).get('ticks', (0, 0)))

    def runner_phase(self, lane, item_id):
        return self.state()['lanes'].get(lane, {}).get('phase', '')

    def index_clean(self):
        return not self.state().get('staged')

    def free_models(self, ordinal):
        return 'fake/model-free\nfake/other-free'

    def claude_cmd(self, step):
        return ['claude-fake', step]


FAKE_DEFAULTS = {
    'plan': {'text': 'FIT: free\nplan written', 'plan': True},
    'build': {'rc': 0, 'text': 'OK {id} start=x model=fake/model-free session=s1', 'commit': True},
    'recheck': {'rc': 0},
    'mustfail': {'rc': 0, 'text': 'MUSTFAIL checked=1 findings=0'},
    'freereview': {'rc': 0, 'text': 'REVIEWED {id} model=fake/other-free kept=0 dropped=0'},
    'prefix': {'rc': 0, 'text': 'OK {id} fix', 'commit': True},
    'review': {'text': '## Review\n\nVerdict: APPROVE\n'},
    'rereview': {'text': '## Review\n\nVerdict: APPROVE\n'},
    'fix': {'rc': 0, 'text': 'OK {id} fix', 'commit': True},
    'pickup': {'text': 'DONE: abc', 'commit': True},
    'fixer': {'text': 'DONE: abc', 'commit': True},
    'squash': {'rc': 0, 'commit': True},
    'land': {'rc': 0, 'text': 'LANDED'},
    'rerun': {'rc': 0, 'text': 'Tests passed'},
    'full': {'rc': 0, 'text': 'verify: all green'},
    'walk': {'text': 'OK'},
    'docs': {'text': 'DONE: docs', 'main_commit': True},
    'resolve': {'text': 'DONE: abc', 'commit': True},
    'rules': {'text': 'CHANGED: docs/plans/AGENT.md', 'main_dirty': ['docs/plans/AGENT.md']},
    'rulesreview': {'text': '## Review\n\nVerdict: APPROVE\n'},
    'rulesapply': {'rc': 0, 'main_commit': True, 'main_dirty': []},
    'closecommit': {'rc': 0},
    'push': {'rc': 0},
    'graphify': {'rc': 0},
}


def cmd_fake(run_dir, item_id, step, lane):
    """`night.py _fake <run dir> <item> <step> <lane>`: the outcome fake.json scripts for the n-th launch of this
    step (a list per item and step; the last entry repeats), else FAKE_DEFAULTS (NIGHT_FAKE=1). The launch is
    counted before anything else, so a killed or usage-limited launch still moves on to the next entry."""
    run_dir = Path(run_dir)
    env = FakeEnv(load(run_dir / 'run.json'))
    key = f'{item_id} {step}'
    n = env.state(lambda s: s.setdefault('launches', {}).__setitem__(key, s['launches'].get(key, 0) + 1)) \
        ['launches'][key] - 1
    script =(load(run_dir / 'fake.json', {}).get(item_id) or {}).get(step)
    out = dict(FAKE_DEFAULTS.get(step, {'rc': 0}), **(script[min(n, len(script) - 1)] if script else {}))

    def effects(s):
        ln = s['lanes'].get(lane)
        if ln is not None:
            if out.get('commit'):
                ln['head'], ln['dirty'] = f'{lane}-{step}-{n + 1}', False
            if 'dirty' in out:
                ln['dirty'] = out['dirty']
            for k in ('ticks', 'shared', 'rebasing', 'onto'):
                if k in out:
                    ln[k] = out[k]
            if step == 'land' and out.get('rc', 0) == 0:
                s['main'] = ln['head']
        if out.get('main_commit'):
            s['main'] = f'{step}-{n + 1}'
        for k in ('main_dirty', 'main_changed', 'new_rules'):
            if k in out:
                s[k] = out[k]
        if step == 'closecommit' and out.get('rc', 0) == 0:
            s['main'] = f'close-{n + 1}'
        if step == 'push' and out.get('rc', 0) == 0:
            s['pushed'] = s['main']
        s['calls'].append(f'step {item_id} {step}')
    time.sleep(out.get('sleep', 0))
    env.state(effects)
    if out.get('docs_note'):
        (env.runner_state(lane) / f'{item_id}.docs-note.md').write_text(out['docs_note'])
    if out.get('worker_note'):       # a Claude worker's note file: outside .git, beside the lanes
        note = worker_note_path(run_dir / 'fake-lanes' / lane, item_id)
        note.parent.mkdir(parents=True, exist_ok=True)
        note.write_text(out['worker_note'])
    if out.get('mustfail_md'):
        (run_dir / 'items' / item_id / 'mustfail.md').write_text(out['mustfail_md'])
    if out.get('review_md'):
        (env.runner_state(lane) / f'{item_id}.free-review.md').write_text(out['review_md'])
    if out.get('plan'):
        (run_dir / 'fake-lanes' / lane / 'docs' / 'plans' / f'{item_id}.md').write_text(
            f'# {item_id}\nPlanned against: abc1234\nTouches: {out.get("touches", f"frontend/src/{item_id}.tsx")}\n'
            'Size: S    UI: yes\n')
    text = out.get('text', '').replace('{id}', item_id)
    if step in CLAUDE:
        if out.get('limit'):
            print(json.dumps({'type': 'rate_limit_event', 'rate_limit_info': {
                'status': 'rejected', 'resetsAt': int(now() + out['limit'])}}))
        print(json.dumps({'type': 'result', 'result': text, 'total_cost_usd': out.get('cost', 0.1),
                          'is_error': bool(out.get('limit') or out.get('error'))}))
    else:
        print(text)
    sys.exit(out.get('rc', 0))


# ---- how a run looks in a terminal ---------------------------------------------------------------------------
# Everything here is read-only: it turns run.json, the item files and events.log into text. The estimates ("~")
# come from how long each kind of step took in the runs under the night root, with built-in defaults for a kind
# that has too little history.

# Typical seconds per step kind, from the runs of 2026-11-13 and 2026-11-14 (medians); used until a kind has
# MIN_SAMPLES recorded durations.
DEFAULT_STEP_S = {'plan': 100, 'build': 1500, 'mustfail': 15, 'freereview': 270, 'prefix': 300, 'review': 100,
                  'fix': 800, 'fixer': 350, 'rereview': 60, 'pickup': 1000, 'squash': 5, 'land': 270,
                  'recheck': 300, 'resolve': 600, 'docs': 110, 'rules': 60, 'rulesreview': 90, 'rulesapply': 5,
                  'rerun': 120, 'full': 330, 'walk': 550, 'closecommit': 5, 'push': 10, 'graphify': 300}
MIN_SAMPLES = 2
MAX_STEP_S = 6 * 3600                     # a recorded duration longer than this is a stalled step, not a typical one
# The steps an item goes through when nothing goes wrong. "Step x of y" counts the steps it has taken (a retry of
# the same step counts once, a fix round counts) plus the steps still expected on this list.
HAPPY_FREE = ('build', 'mustfail', 'freereview', 'review', 'squash', 'land')
HAPPY_WORKER = ('pickup', 'mustfail', 'review', 'squash', 'land')
CLOSE_ORDER = ('docs', 'full', 'walk', 'closecommit', 'graphify')
LABEL_W = 13                              # width of the section labels (USAGE LIMIT, MACHINE, ...)
EVENT_LINES = 5


class Style:
    """Bold and colour only when asked for: night.py output on a terminal gets them, a pipe or a file never."""

    def __init__(self, color=False):
        self.color = color

    def _wrap(self, code, text):
        return f'\x1b[{code}m{text}\x1b[0m' if self.color and text else text

    def bold(self, text):
        return self._wrap('1', text)

    def dim(self, text):
        return self._wrap('2', text)

    def red(self, text):
        return self._wrap('31', text)

    def green(self, text):
        return self._wrap('32', text)

    def yellow(self, text):
        return self._wrap('33', text)


def is_tty(stream):
    try:
        return bool(stream.isatty())
    except (AttributeError, ValueError):
        return False


def style_for(stream):
    """Colour on a terminal unless NO_COLOR is set (any non-empty value, no-color.org) or TERM is dumb."""
    return Style(is_tty(stream) and not os.environ.get('NO_COLOR') and os.environ.get('TERM') != 'dumb')


def term_size():
    size = shutil.get_terminal_size((100, 24))
    return max(40, size.columns), max(10, size.lines)


def trunc(text, width):
    """text cut to width characters with an ellipsis (never wrapped)."""
    text = re.sub(r'\s*[\r\n\t]+\s*', ' ', str(text))
    return text if len(text) <= width else text[:max(0, width - 1)].rstrip() + '…'


def fmt_dur(seconds):
    """3h12m, 19 min, 45 s."""
    s = int(max(0, seconds))
    if s < 60:
        return f'{s} s'
    if s < 3600:
        return f'{round(s / 60)} min'
    return f'{s // 3600}h{s % 3600 // 60:02d}m'


def fmt_eta(seconds):
    """An estimate: ~18 min, ~1h05m, <1 min."""
    if seconds < 60:
        return '<1 min'
    return '~' + fmt_dur(seconds)


def clean_text(text):
    """A log line without what a person cannot use: absolute paths become …/name, session ids go."""
    text = re.sub(r'\s*\bsession=\S+', '', text)
    return re.sub(r'(?:/[\w.@:+~-]+){2,}', lambda m: '…/' + m.group(0).rsplit('/', 1)[1], text)


def short_model(model):
    """opencode/beam-free -> beam-free; openrouter/nvidia/nemotron-3.5-super-vl:free -> nemotron-3.5-super-vl."""
    return trunc((model or '').split('/')[-1].replace(':free', ''), 22)


def step_medians(root):
    """Typical seconds per step kind: the median over the recorded steps of every run folder under `root`
    (result file `ended` minus its start: `started` when recorded, else the spec file's mtime, which is when the
    step was launched), the built-in default for a kind with fewer than MIN_SAMPLES. Steps that hit the usage
    limit are left out: their duration says nothing about the work."""
    seen = {}
    for spec in sorted(Path(root).glob('*/items/*/*.spec.json')):
        m = re.match(r'^\d+-(\w+)\.spec\.json$', spec.name)
        res = load(str(spec)[:-len('.spec.json')] + '.result.json')
        if not m or not res or res.get('limit') or 'ended' not in res:
            continue
        try:
            start = res.get('started') or spec.stat().st_mtime
        except OSError:
            continue
        if 0 <= res['ended'] - start <= MAX_STEP_S:
            seen.setdefault(m.group(1), []).append(res['ended'] - start)
    out = dict(DEFAULT_STEP_S)
    for step, durations in seen.items():
        if len(durations) >= MIN_SAMPLES:
            out[step] = max(1.0, statistics.median(durations))
    return out


def taken_steps(it):
    """The steps an item has started, in order, from its log (a retry of the step just taken counts once)."""
    seq = []
    for step in re.findall(r': (\w+) started \(try', '\n'.join(it.get('log', []))):
        if not seq or seq[-1] != step:
            seq.append(step)
    return seq


def uses_worker(it, taken):
    return bool(it.get('keep') or it.get('brief') or 'pickup' in taken)


def steps_after(it, step, taken):
    """The steps still expected after `step` when nothing else goes wrong."""
    tail = HAPPY_WORKER if uses_worker(it, taken) else HAPPY_FREE
    if step == 'plan':
        return list(tail)
    if step in tail:
        return list(tail[tail.index(step) + 1:])
    if step == 'prefix':
        return ['review', 'squash', 'land']
    if step in ('fix', 'fixer'):
        return ['review', 'squash', 'land'] if it.get('pre_round') else ['rereview', 'squash', 'land']
    if step == 'rereview':
        return ['land'] if it.get('resolved') else ['squash', 'land']
    if step == 'recheck':
        return ['rereview', 'land'] if it.get('resolved') else list(HAPPY_FREE[1:])
    if step == 'resolve':
        return ['recheck', 'rereview', 'land']
    if step == 'rerun':
        return ['land']
    return []


def item_position(it):
    """(current step, x, y, steps still expected) for an active item: x is the step it is on (or waits to start),
    y is x plus the steps still expected. None when it has no step."""
    r = it.get('running')
    cur = r['step'] if r else it.get('next')
    if not cur:
        return None
    taken = taken_steps(it)
    if not taken or taken[-1] != cur:
        taken.append(cur)
    after = steps_after(it, cur, taken)
    return cur, len(taken), len(taken) + len(after), after


def step_left(it, medians, t, progress=None):
    """Seconds this item's current step still needs: its typical time less what has passed (a build with ticked
    tasks: the pace so far for the tasks left); a step over its typical time is guessed at a quarter of it."""
    r = it.get('running')
    step = r['step'] if r else it.get('next')
    typical = medians.get(step, 60)
    if not r:
        return typical
    elapsed = max(0, t - r['started'])
    if step == 'build' and progress and progress[0] and progress[1]:
        return max(30, elapsed / progress[0] * (progress[1] - progress[0]))
    return typical - elapsed if typical > elapsed else max(60, typical / 4)


def queued_cost(it, medians, has_plan):
    """Seconds an item that has not started needs, nothing going wrong."""
    path = HAPPY_WORKER if it.get('keep') else HAPPY_FREE
    return sum(medians.get(s, 60) for s in path) + (0 if has_plan or it.get('keep') else medians['plan'])


def spread_over_lanes(busy, queued, lanes):
    """When the last item ends: `busy` are the seconds each running item still needs, `queued` the costs of those
    waiting, started in order on whichever of `lanes` lanes frees first."""
    free = list(busy) + [0.0] * max(0, lanes - len(busy))
    for cost in queued:
        free.sort()
        free[0] += cost
    return max(free) if free else 0.0


def merge_intervals(spans):
    out = []
    for start, end, by in sorted(spans, key=lambda x: x[0]):
        if out and start <= out[-1][1]:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end, by])
    return out


def derive_pauses(events_text, created):
    """The usage-limit pauses of a run recorded before they were kept in run.json, from events.log lines like
    '03:59 UX-a: review hit the usage limit; paused until 06:11' (times of day; a clock that goes backwards is the
    next day)."""
    cur = datetime.datetime.fromtimestamp(created).replace(second=0, microsecond=0)
    spans = []
    for line in events_text.splitlines():
        m = re.match(r'^(\d\d):(\d\d) (\S+): (\w+) hit the usage limit; paused until (\d\d):(\d\d)', line)
        t = re.match(r'^(\d\d):(\d\d) ', line)
        if not t:
            continue
        at = cur.replace(hour=int(t.group(1)), minute=int(t.group(2)))
        if at < cur:
            at += datetime.timedelta(days=1)
        cur = at
        if m:
            until = at.replace(hour=int(m.group(5)), minute=int(m.group(6)))
            if until <= at:
                until += datetime.timedelta(days=1)
            spans.append((at.timestamp(), until.timestamp(), f'{m.group(3)} {m.group(4)}'))
    return [{'from': a, 'until': b, 'by': by} for a, b, by in merge_intervals(spans)]


PARK_GROUPS = (
    (r'not started', 'Never started (the run was finishing)'),
    (r'depends on ', 'Waiting on an item that was parked'),
    (r'the product review says RETHINK', 'The product review wants a direction from you'),
    (r'findings still open after', 'Review findings still open after two fix rounds'),
    (r'the conflict resol|a second rebase conflict|its checks failed after rebasing|checks red after the conflict'
     r'|landing was interrupted|land failed|squash commit failed', 'Landing went wrong (conflict, red checks or a failed land)'),
    (r'stopped mid-build', 'Stopped mid-build when the run was finishing'),
    (r'finish time limit', 'Cut off when its finish time limit ran out'),
    (r'\w+ worker (PARKED|FAILED)', 'A Claude worker gave up'),
    (r'.* died \d+ times', 'A step kept dying'),
    (r'could not prepare|could not cut a lane', 'A step or lane could not be set up'),
    (r'runner refused|the free reviewer left edits', 'The free runner or reviewer refused or misbehaved'),
)


LABEL_IS_REASON = {'Never started (the run was finishing)', 'Waiting on an item that was parked',
                   'Stopped mid-build when the run was finishing'}     # groups whose label is the reason


def park_group(reason):
    for pattern, label in PARK_GROUPS:
        if re.match(pattern, reason or ''):
            return label
    return 'Other'


def short_reason(reason, width):
    """One readable line of a park reason: no paths, the first sentence, cut to width."""
    text = re.sub(r'^(\w+) worker (?:PARKED|FAILED): ', r'\1: ', clean_text(reason or ''))
    return trunc(re.split(r'(?<=[a-z\)])\.\s|;\s', text, maxsplit=1)[0].rstrip('.'), width)


class ViewCache:
    """What a redrawn view should not recompute every few seconds: the typical step durations (a scan of every run
    folder) and OpenCode's request count (a database query)."""

    def __init__(self, root, medians_ttl=300, openrouter_ttl=60):
        self.root, self.ttl = Path(root), {'medians': medians_ttl, 'openrouter': openrouter_ttl}
        self.at, self.value = {}, {}

    def _get(self, key, fn):
        if key not in self.at or now() - self.at[key] > self.ttl[key]:
            self.value[key], self.at[key] = fn(), now()
        return self.value[key]

    def medians(self):
        return self._get('medians', lambda: step_medians(self.root))

    def openrouter(self):
        return self._get('openrouter', openrouter_requests_today)


def labeled(style, label, lines, width, tone=None):
    """Section rows: a bold label in a fixed column, then the text lines cut to the rest of the width."""
    out = []
    for i, line in enumerate(lines):
        text = trunc(line, width - LABEL_W)
        text = getattr(style, tone)(text) if tone else text
        out.append((style.bold(label.ljust(LABEL_W)) if i == 0 else ' ' * LABEL_W) + text)
    return out


def render_status(snap, style, width, compact=False):
    """The status view as a list of lines for one snapshot (Night.snapshot). Plain text apart from bold, dim and
    colour when `style` has them; every line is at most `width` characters long."""
    c, eta, mach = snap['counts'], snap['eta'], snap['machine']
    if compact:
        bits = [hhmm(snap['now']), f'shipped {c["shipped"]}', f'in progress {c["in_progress"]}',
                f'queued {c["queued"]}', f'parked {c["parked"]}']
        if eta['done_by']:
            bits.append(f'done by ~{hhmm(eta["done_by"])}')
        if snap.get('grace') and not snap['grace']['expired']:
            bits.append(f'work in flight stops ~{hhmm(snap["grace"]["deadline"])}')
        if snap['pause']:
            bits.append(f'Claude paused until {hhmm(snap["pause"]["until"])}')
        if snap.get('hold'):
            bits.append('HELD: ' + snap['hold']['why'])
        if snap.get('land_wait'):
            bits.append('landing waits for your uncommitted changes in main')
        if snap['phase'] == 'closed':
            bits.append('run closed')
        return [trunc(' · '.join(bits), width)]
    out = []
    when = (f'closed after {fmt_dur(snap["elapsed_s"])}' if snap['phase'] == 'closed'
            else f'{snap["label"]} {fmt_dur(snap["elapsed_s"])}')
    head = f'Night run {snap["id"]} · {when}'
    if snap['phase'] != 'closed':
        head += f' · {snap["lanes_in_use"]} of {snap["lanes_max"]} lanes' + (' · loop running' if snap['loop_alive'] else '')
    out.append(style.bold(trunc(f'{head} · {hhmm(snap["now"])}', width)))
    if snap['phase'] != 'closed' and not snap['loop_alive']:
        out.append(style.red(trunc('The loop is NOT running: scripts/night.py resume starts it again', width)))
    if snap['phase'] != 'closed':
        models = 'Claude only (no free models)' if snap['claude_only'] else 'free models and Claude'
        out.append(trunc(f'Models: {models} · at most {snap["claude_max"]} Claude run(s) at once', width))
    left_parts = [('Shipped', c['shipped'], 'green'), ('In progress', c['in_progress'], None),
                  ('Queued', c['queued'], None), ('Parked', c['parked'], 'red' if c['parked'] else None)]
    left = '   '.join(f'{k} {v}' for k, v, _ in left_parts)
    right = (f'Done by ~{hhmm(eta["done_by"])}' if eta['done_by'] else '') if snap['phase'] != 'closed' else ''
    joined = bool(right) and len(left) + 2 + len(right) <= width       # on a narrow terminal it gets a line of its own
    gap = max(2, width - len(left) - len(right)) if joined else 0
    colored = '   '.join(getattr(style, tone)(f'{k} {v}') if tone else f'{k} {v}' for k, v, tone in left_parts)
    out.append(colored + (' ' * gap + style.bold(right) if joined else '') if len(left) <= width else trunc(left, width))
    if right and not joined:
        out.append(style.bold(trunc(right, width)))
    out.append('')
    items = snap['items']
    if items:
        cells = [(i['id'], f'{i["step"]} {i["x"]}/{i["y"]}' if i['y'] else i['step'],
                  'paused' if i['paused'] else fmt_eta(i['eta_s']) if i['eta_s'] is not None else '',
                  f'~{hhmm(i["lands_at"])}' if i['lands_at'] else '', i['note'], i) for i in items[:12]]
        stepw = max([4] + [len(x[1]) for x in cells])
        etaw = max([8] + [len(x[2]) for x in cells])
        landw = max([5] + [len(x[3]) for x in cells])
        idw = max(11, min(max(len(x[0]) for x in cells), width - stepw - etaw - landw - 6))
        out.append(style.bold(trunc('IN PROGRESS'.ljust(idw) + '  ' + 'STEP'.ljust(stepw) + '  ' + 'STEP ETA'.ljust(etaw)
                                   + '  ' + 'LANDS', width)))
        for ident, step, step_eta, lands, note, i in cells:
            row = trunc(ident, idw).ljust(idw) + '  ' + step.ljust(stepw) + '  ' + step_eta.ljust(etaw) + '  ' \
                + lands.ljust(landw)
            room = width - len(row) - 2
            row = trunc((row + '  ' + trunc(note, room) if note and room >= 8 else row).rstrip(), width)
            out.append(style.yellow(row) if i['paused'] else style.dim(row) if i['waiting'] else row)
        if len(items) > len(cells):
            out.append(style.dim(f'  and {len(items) - len(cells)} more'))
    else:
        out += labeled(style, 'IN PROGRESS', ['nothing is running right now'], width)
    if snap['parked_items']:
        shown = snap['parked_items'][:4]
        lines = [f'{p["id"]}: {short_reason(p["reason"], 70)}' for p in shown]
        if len(snap['parked_items']) > len(shown):
            lines.append(f'and {len(snap["parked_items"]) - len(shown)} more (scripts/night.py status --report)')
        out += labeled(style, 'PARKED', lines, width, 'red')
    g = snap.get('grace')
    if g:
        end = hhmm(g['deadline'])
        how = f'{g["minutes"]} min after finish at {hhmm(g["finish_at"])}; {g["source"]}'
        out += labeled(style, 'TIME LIMIT', [
            (f'passed at {end} ({how}): work still running was stopped and parked with its lane kept; '
             f'scripts/night.py salvage takes it up again' if g['expired'] else
             f'work in flight is stopped at ~{end} ({how}) and parked with its lane kept; '
             f'review, squash and land are never cut')], width, 'yellow' if g['expired'] else None)
    if snap.get('hold'):
        h = snap['hold']
        out += labeled(style, 'HELD', [f'{h["queued"]} queued item(s) could start but wait since {hhmm(h["since"])}: '
                                       f'{h["why"]}'], width, 'yellow')
    if snap.get('land_wait'):
        w = snap['land_wait']
        out += labeled(style, 'LANDING', [f'landing waits for your uncommitted changes in main: '
                                          f'{", ".join(w["files"][:6]) or "see git status"}'
                                          f'{" and more" if len(w["files"]) > 6 else ""} '
                                          f'(looks again at {hhmm(w["next_try"])})'], width, 'yellow')
    out.append('')
    pause, pauses = snap['pause'], snap['pauses']
    if pause:
        out += labeled(style, 'USAGE LIMIT', [f'paused until {hhmm(pause["until"])} ({fmt_dur(pause["until"] - snap["now"])} '
                                              f'left). Claude steps wait; free builders keep going'], width, 'yellow')
    elif pauses:
        out += labeled(style, 'USAGE LIMIT', [f'not paused now; {len(pauses)} pause{"s" if len(pauses) != 1 else ""} '
                                              f'so far, {fmt_dur(snap["paused_total_s"])} in all'], width)
    gb = lambda mb: f'{mb / 1024:.1f} GB'
    mem = f'memory {gb(mach["mem_free_mb"])} free' + (f' (lowest {gb(mach["mem_low_mb"])})' if mach['mem_low_mb'] is not None
                                                      else '')
    out += labeled(style, 'MACHINE', [f'{mem} · load {mach["load"]:.1f} on {mach["cores"]} cores · lanes '
                                      f'{snap["lanes_in_use"]}/{snap["lanes_max"]}'], width)
    sp = snap['spend']
    roles = [f'{k} ${v:.2f}' for k, v in sorted(sp['by_role'].items(), key=lambda kv: -kv[1])]
    tail = [f'${sp["per_shipped"]:.2f} per shipped item'] if sp['per_shipped'] is not None else []
    dropped = False
    while True:
        text = ' · '.join([f'Claude ${sp["total"]:.2f}'] + roles + (['…'] if dropped else []) + tail)
        if len(text) <= width - LABEL_W or not roles:
            break
        roles.pop()
        dropped = True
    out += labeled(style, 'SPEND', [text], width)
    orq = snap['openrouter']
    out += labeled(style, 'OPENROUTER', [
        "unknown (OpenCode's database can't be read), so its daily cap isn't applied" if orq is None
        else f'{orq} of {OPENROUTER_DAY_CAP} requests today (UTC)' + (' - past the cap, no new OpenRouter model' if orq >= OPENROUTER_DAY_CAP else '')],
        width)
    if snap['events']:
        out.append('')
        for i, e in enumerate(snap['events']):
            out.append((style.bold('LAST EVENTS'.ljust(LABEL_W)) if i == 0 else ' ' * LABEL_W)
                       + style.dim(trunc(clean_text(e), width - LABEL_W)))
    if snap['label'] == 'stopping':
        out.append(style.yellow(trunc('Stopping: no new steps start; scripts/night.py resume continues', width)))
    return out


# ---- the scheduler -------------------------------------------------------------------------------------------

class Night:
    def __init__(self, run_dir, env=None):
        self.dir = Path(run_dir)
        self.run = load(self.dir / 'run.json')
        self.items = {i: load(self.dir / 'items' / i / 'item.json') for i in self.run['items']}
        self.env = env or (FakeEnv(self.run) if self.run.get('fake') else RealEnv(self.run))

    # -- bookkeeping
    def save(self):
        for it in self.items.values():
            save(self.dir / 'items' / it['id'] / 'item.json', it)
        save(self.dir / 'run.json', self.run)

    def event(self, it, text):
        line = f'{hhmm(now())} {it["id"] if it else "run"}: {text}'
        if it is not None:
            it.setdefault('log', []).append(line)
        with open(self.dir / 'events.log', 'a') as f:
            f.write(line + '\n')

    def idir(self, it):
        return self.dir / 'items' / it['id']

    def item_file(self, it, name):
        """The path of a file in the item's state folder, or None when it doesn't exist."""
        p = self.idir(it) / name
        return str(p) if p.exists() else None

    def active(self):
        return [it for it in self.items.values() if it['state'] == 'active']

    def lanes_in_use(self):
        return [it for it in self.active() if it.get('lane')]

    def jobs(self):
        """The run-level step holders (no lane): the close sequence and the mid-run docs writer."""
        return [j for j in (self.run.get('close'), self.run.get('docs_job')) if j]

    def claude_only(self):
        """The run uses no free model at all (run.json settings)."""
        return bool(self.run['settings'].get('claude_only'))

    def claude_max(self):
        return self.run['settings'].get('claude_max', CLAUDE_MAX)

    def without_free(self, it):
        """Claude only: a free step an item was waiting for (from before the setting, or a restart) becomes the
        Claude step that does its job."""
        step = it['next']
        swap = {'build': 'pickup', 'freereview': 'review', 'fix': 'fixer', 'prefix': 'fixer'}.get(step)
        if not swap:
            return
        if step == 'prefix':
            it.update(pre_round=True, prefix_base=self.env.lane_head(it['lane_dir']))
        if swap == 'fixer':
            it['tries'].pop('fixer', None)
        it['next'] = swap
        self.event(it, f'Claude only: {swap} instead of {step}')

    def claude_running(self):
        return sum(1 for it in self.active() + self.jobs() if it.get('running') and it['running']['step'] in CLAUDE)

    def running_step(self, step, holders):
        return any(h.get('running') and h['running']['step'] == step for h in holders)

    def docs_running(self):
        return self.running_step('docs', self.jobs())

    def landing(self):
        return self.running_step('land', self.active())

    def paused(self, t):
        return self.run.get('pause_until', 0) > t

    def park(self, it, reason):
        if it.get('running'):
            self.kill(it)
        it.update(state='parked', reason=reason, next=None, running=None)
        self.event(it, f'PARKED: {reason}')

    # -- the loop body
    def tick(self, t=None):
        """One pass: collect finished or dead steps, start what can start. True when the loop may exit."""
        t = t or now()
        reap()
        stop = (self.dir / 'STOP').exists()
        avail, lanes = mem_avail_mb(), len(self.lanes_in_use())
        peak = self.run.setdefault('peak', {'min_avail_mb': avail, 'max_lanes': 0})
        peak['min_avail_mb'] = min(peak['min_avail_mb'], avail)
        peak['max_lanes'] = max(peak['max_lanes'], lanes)
        for it in self.active() + self.jobs():
            if it.get('running'):
                self.check(it)
        if not stop:
            self.park_orphans()
            if self.finishing():
                self.wind_down()
                self.enforce_grace(t)
            ready = [it for it in self.active() if not it.get('running') and it.get('next')
                     and it.get('wait_until', 0) <= t]
            for it in sorted(ready, key=lambda i: -RANK.get(i['next'], 0)):
                self.try_start(it, t)
            if not self.finishing():
                self.start_new(t)
            self.track_waits(t)
            self.maybe_docs(t)
            if all(it['state'] in ('landed', 'parked') for it in self.items.values()) \
                    and self.run.get('phase') != 'closed':
                self.close_tick(t)
        self.run['heartbeat'] = t
        self.save()
        running = any(it.get('running') for it in list(self.items.values()) + self.jobs())
        if stop:
            return not running
        return self.run.get('phase') == 'closed'

    # -- finish: "finish only what you started"
    def finishing(self):
        return load(self.dir / 'FINISH') if (self.dir / 'FINISH').exists() else None

    def has_work(self, it):
        d = it.get('lane_dir')
        return bool(d and (self.env.lane_dirty(d) or self.env.lane_head(d) != it.get('start', it.get('base'))))

    def park_untouched(self, it, reason):
        """Park an item that never got going, and remove its lane when nothing is in it."""
        self.park(it, reason)
        if it.get('lane') and not self.has_work(it):
            code, out = self.env.lane_rm(it['lane'], it['lane_dir'], it['id'])
            if code == 0:
                it['lane_removed'] = True

    def wind_down(self):
        """No new item; items with a commit or in review finish their rounds; a mid-build item with at least half
        its tasks ticked gets one Sonnet pickup, below that it is parked with its work kept in its lane."""
        for it in self.items.values():
            if it['state'] == 'queued':
                self.park(it, 'not started: the run was finishing')
                continue
            if it['state'] != 'active' or it.get('finish_decided'):
                continue
            r = it.get('running')
            step = r['step'] if r else it.get('next')
            if step == 'plan' or (step == 'build' and not r) or (step == 'pickup' and not r and not self.has_work(it)
                                                                  and not it.get('start')):
                self.park_untouched(it, 'not started: the run was finishing')
            elif step == 'build' and (self.env.lane_head(it['lane_dir']) != it['start']
                                      or self.env.runner_phase(it['lane'], it['id']) == 'verify'):
                # The agent has committed and the runner is checking it (it moves HEAD back to the start commit
                # while verify.sh runs, so HEAD alone can't tell): let it end.
                it['finish_decided'] = True
            elif step == 'build':
                done, total = self.env.progress(it['lane'], it['id'])
                it.update(finish_decided=True, finish_progress=[done, total],
                          stopping='pickup' if total and done * 2 >= total else 'park')
                self.event(it, f'finishing: build stopped at {done} of {total} tasks; '
                               f'{"Sonnet pickup" if it["stopping"] == "pickup" else "parked"}')
                self.kill(it)
            else:
                it['finish_decided'] = True

    # -- finish's time limit for work in flight
    def grace_info(self, medians=None, persist=False):
        """The time limit `finish` set for items in flight: {'deadline', 'minutes', 'source', 'finish_at'}, or None when
        the run is not finishing or the limit is off (--grace 0). Kept in run.json once decided, so every view and
        every tick shows the same deadline; `finish` again (or salvage) starts a new one."""
        fin = self.finishing()
        if not fin or not fin.get('at'):
            return None
        key = [fin['at'], fin.get('grace_min')]
        g = self.run.get('grace')
        if not g or g.get('key') != key:
            if fin.get('grace_min') is not None:
                minutes, source = fin['grace_min'], 'set by the owner'
            else:
                minutes = round(default_grace_s(medians or step_medians(self.dir.parent)) / 60)
                source = 'default, from the recorded step times'
            g = {'key': key, 'minutes': minutes, 'source': source, 'finish_at': fin['at'],
                 'deadline': fin['at'] + minutes * 60, 'cut': []}
            if persist:
                self.run['grace'] = g
        return g if g['minutes'] > 0 else None

    def enforce_grace(self, t):
        """Past the deadline: stop the long work steps still running (the item is parked, its lane and work kept, and
        `salvage` takes it up again) and park an item whose next step is one of them. Steps that are nearly done
        end by themselves: review, squash, land, the checks, the conflict resolver; so does a free step whose
        runner is already checking its commit."""
        g = self.grace_info(persist=True)
        if not g or t < g['deadline']:
            return
        for it in self.active():
            if not it.get('lane') or it.get('stopping'):
                continue
            r = it.get('running')
            step = r['step'] if r else it.get('next')
            if step not in GRACE_STEPS:
                continue
            if r and step in ('build', 'prefix', 'fix') and self.env.runner_phase(it['lane'], it['id']) == 'verify':
                continue
            why = (f'finish time limit ({g["minutes"]} minutes after finish at {hhmm(g["finish_at"])}) ran out '
                   f'{"while " + step + " was running" if r else "before " + step + " could start"}; the work stays '
                   f'in {it["lane_dir"]} and `scripts/night.py salvage {it["id"]}` takes it up again')
            g['cut'].append(it['id'])
            if r:
                it.update(stopping='grace', grace_reason=why)
                self.event(it, f'finish time limit ran out; stopping {step}')
                self.kill(it)
            else:
                self.park(it, why)

    # -- close: full run, UI walk, closing commit, push, housekeeping, report
    def close_tick(self, t):
        c = self.run.get('close')
        if c is None:
            c = self.run['close'] = {'id': '_close', 'lane': '-', 'lane_dir': self.run['main_root'], 'state': 'active',
                                     'next': None, 'running': None, 'tries': {}, 'done': [],
                                     'seq': self.run.pop('close_seq', 0)}      # a salvage close never reuses a file name
            (self.dir / 'items' / '_close').mkdir(exist_ok=True)
            self.run['phase'] = 'closing'
            self.event(None, 'every item landed or parked; closing')
        if c.get('running') or self.docs_running():
            return
        if c.get('next') == 'walk' and self.finishing() and self.paused(t):
            c['next'] = None      # the walk hit the limit itself: let the skip rule below drop it
        if not c.get('next'):
            c['next'] = self.next_close_step(c, t)
            if c['next'] is None:
                self.finalize()
                return
        self.try_start(c, t)

    def landed(self):
        return [it for it in self.items.values() if it['state'] == 'landed']

    def to_walk(self):
        """Landed items that change the UI and were not walked in an earlier close of this run (salvage)."""
        return [it for it in self.landed() if it.get('ui') and it['id'] not in self.run.get('walked_before', [])]

    def next_close_step(self, c, t):
        landed, fin, full = self.landed(), self.finishing(), self.run.get('full', {})
        seq = []
        if landed:
            seq += ['docs'] if self.docs_pending() else []
            if self.candidates():
                seq += ['rules'] + (['rulesreview', 'rulesapply'] if self.run.get('rules_changed') else [])
            seq += ['full'] + (['walk'] if self.to_walk() else [])
            if full.get('green'):
                seq.append('closecommit')
            if fin and not fin.get('no_push') and self.run.get('close_commit'):
                seq.append('push')
            seq.append('graphify')
        for step in seq:
            if step in c['done']:
                continue
            if step == 'walk' and fin and self.paused(t):
                c['done'].append('walk')
                self.run['walk'] = f'not run: Claude steps were paused (usage limit) until {hhmm(self.run["pause_until"])}'
                continue
            if step == 'rules' and [f for f in self.env.main_dirty() if f in RULE_FILES] \
                    and 'rules_dirty_before' not in self.run:
                c['done'].append('rules')
                self.run['rules'] = {'committed': False, 'why': 'the rule files already had uncommitted edits in '
                                                                'the main checkout, which are not the run\'s to change'}
                continue
            if step == 'closecommit' and not self.env.index_clean():
                c['done'].append('closecommit')
                self.run.setdefault('notes', []).append(
                    'no closing commit and no push: something was staged in the main checkout that the run did not '
                    'stage, and the closing commit would have taken it along')
                continue
            return step
        return None

    def close_done(self, c, step):
        c['done'].append(step)
        c['next'] = None

    def job_done(self, job, step):
        if job['id'] == '_close':
            self.close_done(job, step)
        else:
            job['next'] = None

    # -- the docs writer: one Sonnet run on main updates the shared docs for the items that landed
    def docs_pending(self):
        return [it for it in self.landed() if it.get('docs') == 'pending']

    def maybe_docs(self, t):
        """Mid-run: write the docs once DOCS_BATCH items wait for them, or as soon as no item is in flight. The
        close sequence writes whatever is still pending."""
        if self.run.get('phase') != 'running' or self.docs_running():
            return
        pending = self.docs_pending()
        if not pending or (len(pending) < DOCS_BATCH and self.active()):
            return
        job = self.run.get('docs_job')
        if job and (job.get('prep_failures') or job.get('died', 0) >= STEP_TRIES):
            return        # it could not be prepared, or keeps dying: the close sequence tries once more
        if job is None:
            job = self.run['docs_job'] = {'id': '_docs', 'lane': '-', 'lane_dir': self.run['main_root'],
                                          'state': 'active', 'next': None, 'running': None, 'tries': {}}
            (self.dir / 'items' / '_docs').mkdir(exist_ok=True)
        job['next'] = 'docs'
        self.try_start(job, t)

    def docs_spec(self, job):
        pending = self.docs_pending()
        job['batch'] = [it['id'] for it in pending]
        job['main_before'] = self.env.main_head()
        job['dirty_before'] = self.env.main_dirty()
        lines = []
        for it in pending:
            have = self.item_file
            reviews = [p for p in (have(it, 'review.reply.md'), have(it, 'rereview.reply.md')) if p]
            lines.append(
                f'- {it["id"]}: {self.env.commit_text(it["commit"], "%s")} (commit {it["commit"][:12]}). '
                f'Docs note: {have(it, "docs-note.md") or "none written: work from the commit"}. '
                f'Shared-doc edits the lane made (removed before landing, use them as a draft): '
                f'{have(it, "stripped-docs.diff") or "none"}. Plan: {have(it, "plan.md") or "none"}. '
                f'Opus review (its product "Record" lines, if any): {", ".join(reviews) or "none"}.')
        msg = self.commit_msg_path(pending[0]['lane_dir'], '_docs')
        msg.parent.mkdir(parents=True, exist_ok=True)
        msg.unlink(missing_ok=True)
        spec = self.claude_spec(job, 'docs', render('docs', items='\n'.join(lines), root=self.run['main_root'],
                                                    co_author=CO_AUTHOR, commit_msg=str(msg)))
        spec['cmd'] += ['--add-dir', str(msg.parent)]
        return spec

    def discard_docs_leftovers(self, job):
        """A land refuses to move main past uncommitted edits: whatever the docs writer left in the main checkout's
        shared docs (it ended, died or hit the usage limit mid-edit) must go before any land. Only what became dirty
        while it ran: an edit that was there before is not its to discard."""
        left = [f for f in shared_docs(self.env.main_dirty()) if f not in job.get('dirty_before', [])]
        if left:
            self.env.restore_main(left)
            self.run.setdefault('notes', []).append(
                f'the docs writer left uncommitted edits in the main checkout; discarded: {", ".join(left)}')

    def after_docs(self, job, rc, text, res):
        batch = [self.items[i] for i in job.get('batch', []) if i in self.items]
        outcome, detail = worker_outcome(text)
        notes = self.run.setdefault('notes', [])
        self.discard_docs_leftovers(job)
        head = self.env.main_head()
        ids = ', '.join(it['id'] for it in batch)
        if head != job.get('main_before'):
            other = [f for f in self.env.changed_on_main(job['main_before'], head) if f and not SHARED_DOCS.match(f)]
            if other:     # it runs with acceptEdits in the main checkout: anything but the shared docs is unreviewed
                notes.append(f'the docs writer committed files other than the shared docs, unreviewed: {", ".join(other)}')
                self.run.setdefault('run_yourself', []).append(
                    f'git diff {job["main_before"][:9]}..{head[:9]} -- {qjoin(other)}   # review: the docs writer '
                    f'changed these, and they would be pushed')
        if outcome == 'DONE' and head != job.get('main_before'):
            for it in batch:
                it.update(docs='done', docs_commit=head)
            self.run.setdefault('docs_commits', []).append(head)
            self.event(None, f'docs written for {ids} in {head[:9]}')
        elif outcome == 'NOTHING':
            for it in batch:
                it['docs'] = 'none'
            self.event(None, f'docs writer: nothing to change for {ids} ({detail})')
        else:
            self.run['docs_failures'] = self.run.get('docs_failures', 0) + 1
            why = detail or f'no commit ({outcome or "no DONE line"}, {res.get("subtype")})'
            if job['id'] == '_close' or self.run['docs_failures'] >= 2:
                for it in batch:
                    it['docs'] = 'failed'
                notes.append(f'the shared docs for {ids} were not written: {why}')
                self.run.setdefault('run_yourself', []).append(
                    f'# docs for {ids} were not written ({why[:120]}): run the docs-sync skill on main')
            self.event(None, f'docs writer failed for {ids}: {why}')
        self.job_done(job, 'docs')

    # -- rule feedback: the reviews' rule candidates become recurring mistakes and (a few) checklist rules
    def candidates(self):
        """The rule candidates the close sequence has not turned into rules yet (a salvage close skips the ones an
        earlier close of this run handled)."""
        seen = self.run.get('rules_seen', [])
        return [(it['id'], c) for it in self.items.values() for c in it.get('rule_candidates', [])
                if [it['id'], c] not in seen]

    def candidate_lines(self):
        return '\n'.join(f'- {i}: {c}' for i, c in self.candidates())

    def new_dirty(self):
        """Main-checkout files that became dirty since the rule-feedback run started."""
        return [f for f in self.env.main_dirty() if f not in self.run.get('rules_dirty_before', [])]

    def discard_rules_leftovers(self):
        left = self.new_dirty()
        if left:
            self.env.restore_main(left)
            self.run.setdefault('notes', []).append(
                f'the rule-feedback run stopped mid-edit; its edits were discarded: {", ".join(left)}')

    def after_rules(self, c, rc, text, res):
        notes = self.run.setdefault('notes', [])
        dirty = self.new_dirty()
        other = [f for f in dirty if f not in RULE_FILES]
        if other:
            self.env.restore_main(other)
            notes.append(f'the rule-feedback run changed files it may not; discarded: {", ".join(other)}')
        changed = [f for f in dirty if f in RULE_FILES]
        new_rules = self.env.new_checklist_rules() if changed else 0
        if new_rules > MAX_NEW_RULES:
            self.drop_rules(changed, f'it added {new_rules} checklist rules, more than {MAX_NEW_RULES}')
            changed = []
        self.run['rules_changed'] = changed
        self.event(None, f'rule feedback: {", ".join(changed) or "nothing changed"}')
        self.close_done(c, 'rules')

    def drop_rules(self, files, why):
        if not files:                     # nothing of the rule feedback is in the tree: no diff, nothing to put back
            self.run['rules'] = {'committed': False, 'why': why}
            return
        proposed = self.dir / 'rules-proposed.diff'
        proposed.write_text(self.env.main_diff(files))
        self.env.restore_main(files)
        self.run['rules'] = {'committed': False, 'why': why, 'proposed': str(proposed)}

    def after_rulesreview(self, c, rc, text, res):
        self.run['rules_verdict'] = verdict(text) or 'no verdict'
        if self.run['rules_verdict'] != 'APPROVE' and 'rules' not in self.run:
            self.drop_rules(self.run['rules_changed'], f'the Opus review said {self.run["rules_verdict"]} '
                                                       f'({self.idir(c) / "rulesreview.reply.md"})')
        self.close_done(c, 'rulesreview')

    def after_rulesapply(self, c, rc, text, res):
        if 'rules' in self.run:
            pass                          # dropped as a proposal after its review
        elif rc == 0 or self.env.main_head() != self.run.get('rules_main_before'):
            # (a commit that went through before a death and restart fails the retry with "nothing to commit")
            self.run['rules'] = {'committed': True, 'commit': self.env.main_head()}
        else:
            self.drop_rules(self.run['rules_changed'], f'the commit failed: {text.strip()[-200:]}')
        self.close_done(c, 'rulesapply')

    def rules_message(self):
        ids = sorted({i for i, _ in self.candidates()})
        return '\n'.join([
            f'Add the review rules night run {self.run["id"]} found', '',
            f'Rule candidates from the Opus reviews of {", ".join(ids)} join the free agent\'s recurring-mistakes '
            f'list; those reported for two or more items, or rated Important, become checklist rules (at most '
            f'{MAX_NEW_RULES}).', '',
            'Verification: n/a — docs only; live UI: n/a; review: APPROVE (Opus, rule-feedback review); '
            'product: n/a — no user-visible change',
            'Decisions:', '- written from the rule candidates by a Sonnet run, as overnight-v2 section 6 step 6 says',
            f'Docs: {", ".join(self.run["rules_changed"])}', '', CO_AUTHOR]) + '\n'

    def after_full(self, c, rc, text, res):
        self.run['full'] = {'green': rc == 0, 'tail': text.strip()[-1500:]}
        self.event(None, f'full run {"green" if rc == 0 else "RED"}')
        self.close_done(c, 'full')

    def after_walk(self, c, rc, text, res):
        self.run['walk'] = text.strip()[-2500:] or f'no reply ({res.get("subtype")})'
        self.close_done(c, 'walk')

    def after_closecommit(self, c, rc, text, res):
        if rc == 0:
            self.run['close_commit'] = self.env.main_head()
        else:
            self.run.setdefault('notes', []).append(f'the closing commit failed: {text.strip()[-300:]}')
        self.close_done(c, 'closecommit')

    def after_push(self, c, rc, text, res):
        self.run['push'] = {'ok': rc == 0, 'head': self.run['close_commit'], 'text': text.strip()[-500:]}
        self.event(None, f'push {"done" if rc == 0 else "FAILED"}')
        self.close_done(c, 'push')

    def after_graphify(self, c, rc, text, res):
        if rc != 0:
            self.run.setdefault('run_yourself', []).append(
                'graphify update .   # the run skipped it: ' + ('it timed out' if rc == 124 else f'exit {rc}'))
        self.close_done(c, 'graphify')

    def finalize(self):
        notes = self.run.setdefault('notes', [])
        try:
            self.env.ensure_idle()
        except RuntimeError as e:
            notes.append(str(e))
        stash = self.run.get('stash')
        if stash and not stash.get('restored'):
            ok, note = self.env.restore_stash(stash, self.run.get('start_head', 'main'))
            stash['restored'] = ok
            notes.append(note)
            if not ok:
                self.run.setdefault('run_yourself', []).append(f'# {note}')
        if self.run.get('stack_started'):
            self.env.stop_stack()
            notes.append('stopped the Docker stack the run had started')
        unknown = sum(i.get('cost_unknown', 0) for i in list(self.items.values()) + self.jobs())
        if unknown:
            notes.append(f'cost of {unknown} stopped Claude run{"s" if unknown != 1 else ""} not counted '
                         f'(a killed run writes no cost); the spend is understated by that much')
        g = self.run.get('grace')
        if g and g.get('cut'):
            notes.append(f'finish time limit: {g["minutes"]} minutes after finish at {hhmm(g["finish_at"])} '
                         f'({g["source"]}); stopped and parked with their work kept: {", ".join(g["cut"])}; '
                         f'scripts/night.py salvage <id> takes them up again')
        self.run.update(phase='closed', closed_at=now())
        self.event(None, 'closed')
        (self.dir / 'REPORT.md').write_text(self.report())

    # -- salvage: the owner re-queues parked items whose lane is kept
    def stopped_step(self, it):
        """The step a parked item stopped at: the one its reason names ("could not prepare pickup"), else the last
        one its log shows started."""
        m = re.match(r'could not prepare (\w+)', it.get('reason') or '') \
            or re.match(r'finish time limit .*? ran out (?:while|before) (\w+)', it.get('reason') or '')
        if m:
            return m.group(1)
        steps = re.findall(r': (\w+) started \(try', '\n'.join(it.get('log', [])))
        return steps[-1] if steps else None

    def salvage_refusal(self, it):
        """Why a parked item cannot be re-queued (None when it can), and the step it stopped at."""
        reason, lane = it.get('reason') or '', it.get('lane')
        if it['state'] != 'parked':
            return f'it is {it["state"]}, not parked', None
        if not lane or re.match(r'not started|depends on |could not cut a lane', reason):
            return 'it never started, so there is no work to salvage: it goes back to the queue (scripts/night.py start)', None
        if it.get('lane_removed') or not self.env.lane_kept(lane, it['lane_dir']):
            return f'its lane is gone (worktree or branch lane/{lane} no longer exists)', None
        refusals = (
            (r'the product review says RETHINK', 'the product review wants a direction from the owner, not more work'),
            (r'findings still open after', 'two fix rounds did not close the review findings; a third would repeat them'),
            (r'the conflict resol|a second rebase conflict|its checks failed after rebasing|checks red after the conflict'
             r'|landing was interrupted|land failed|squash commit failed',
             f'the lane is mid-landing or rebased; finish it by hand (scripts/lane.sh land {lane}) or drop it'),
            (r'runner refused:', 'the free runner refused the item; fix what it names first'),
            (r'the free reviewer left edits', 'the free reviewer changed the tree; look at its edits first'),
        )
        for pattern, why in refusals:       # the park reasons the script writes itself; a worker's own text follows them
            if re.match(pattern, reason):
                return why, None
        step = self.stopped_step(it)
        if step not in SALVAGE_STEP:
            return f'it stopped at {step or "an unknown step"}, which has nothing to carry on from', step
        return None, step

    def plan_salvage(self, ids):
        """([(item, step it stopped at)], [(id, why not)]) for the named items."""
        ok, refused = [], []
        for i in ids:
            it = self.items.get(i)
            if it is None:
                refused.append((i, 'no such item in this run'))
                continue
            why, step = self.salvage_refusal(it)
            (refused.append((i, why)) if why else ok.append((it, step)))
        return ok, refused

    def recover_docs_note(self, it):
        """A parked worker's docs note could not be written under .git: take it from the replies it left."""
        note = self.runner_note(it)
        if note.exists() and note.stat().st_size:
            return
        for name in ('pickup.reply.md', 'fixer.reply.md'):
            reply = self.idir(it) / name
            text = extract_docs_note(reply.read_text()) if reply.exists() else None
            if text:
                note.parent.mkdir(parents=True, exist_ok=True)
                note.write_text(text + '\n')            # the later reply wins
        if note.exists():
            self.event(it, 'docs note recovered from the earlier worker\'s reply')

    def apply_salvage(self, plan):
        for it, stopped in plan:
            back, old = SALVAGE_STEP[stopped], it['reason']
            self.recover_docs_note(it)
            for k in ('reason', 'finish_decided', 'stopping', 'grace_reason', 'prep_failures', 'wait_until',
                      'overlap_noted'):
                it.pop(k, None)
            it.update(state='active', next=back, running=None, salvaged=it.get('salvaged', 0) + 1, salvaged_from=old)
            for k in ('pickup', 'fixer', 'mustfail', 'freereview', 'review', 'rereview', 'recheck', 'squash', 'land',
                      'resolve'):
                it['tries'].pop(k, None)          # the steps from here on start their retry budgets again
            if back in ('pickup', 'fixer'):
                it['salvage_reason'] = old
            if back == 'fixer':
                it['keep_fix_base'] = True      # the re-review covers what the first worker left, too
                it['pre_round'] = it.get('pre_round') or stopped == 'prefix'
            self.event(it, f'SALVAGED: re-queued at {back} (it was parked at {stopped}: {old[:200]})')

    def reopen_run(self):
        """A run that closed (or was stopped during its close) takes its salvaged items through the rest of the
        pipeline and closes again: the earlier close, with its notes, is kept in the record; the new one starts clean
        (a fresh full run) and only walks what landed since."""
        r = self.run
        if ('rules_dirty_before' in r or r.get('rules_changed')) and 'rules' not in r:
            # cut short somewhere between the start of the rule feedback and its commit (during the step itself,
            # `rules_changed` is not set yet): edits may sit uncommitted in the main checkout, and a land refuses a
            # dirty one. Put them back (the diff stays as a proposal); the candidates count as handled. The commit
            # itself may have gone through without being recorded.
            dirty = self.new_dirty()
            if r.get('rules_main_before') and self.env.main_head() != r['rules_main_before'] \
                    and not any(f in dirty for f in r.get('rules_changed', [])):
                r['rules'] = {'committed': True, 'commit': self.env.main_head()}
            else:
                files = [f for f in dirty if f in RULE_FILES] or r.get('rules_changed', [])
                self.drop_rules(files, 'the close was cut short by a salvage')
            # anything else the cut-short close left dirty in main: a land refuses it, the owner has to clean it
            self.reopen_leftover = [f for f in self.new_dirty()]
        c = r.get('close') or {}
        walk = r.get('walk')
        walked = [it['id'] for it in self.to_walk()] if walk and not walk.startswith('not run') else []
        r.setdefault('earlier_closes', []).append({
            'closed_at': r.get('closed_at'), 'close_commit': r.get('close_commit'), 'push': r.get('push'),
            'full_green': (r.get('full') or {}).get('green'), 'rules': r.get('rules'),
            'notes': r.get('notes', []), 'docs_failures': r.get('docs_failures', 0)})
        r['close_seq'] = c.get('seq', 0)
        r['rules_seen'] = [list(x) for x in self.candidates()] + r.get('rules_seen', [])
        r['walked_before'] = r.get('walked_before', []) + walked       # an earlier walk that did not run walks again
        r['landed_before'] = [it['id'] for it in self.landed()]
        for k in ('close', 'full', 'walk', 'close_commit', 'push', 'rules', 'rules_changed', 'rules_verdict',
                  'rules_dirty_before', 'rules_main_before', 'closed_at', 'notes', 'docs_failures'):
            r.pop(k, None)
        # `sudo` cleanups and the other things to run yourself stay owed; only the graphify reminder is redone.
        r['run_yourself'] = [l for l in r.get('run_yourself', []) if not l.startswith('graphify update')]
        job = r.get('docs_job')
        if job:
            for k in ('died', 'prep_failures'):
                job.pop(k, None)
            job['tries'] = {}
        report = self.dir / 'REPORT.md'
        if report.exists():
            report.rename(self.dir / f'REPORT.before-salvage-{len(r["earlier_closes"])}.md')
        r['phase'] = 'running'

    def park_orphans(self):
        """Queued items whose dependency was parked can never start: park them (and say why)."""
        for it in self.items.values():
            if it['state'] != 'queued':
                continue
            for dep in it.get('after', []):
                d = self.items.get(dep)
                if d is not None and d['state'] == 'parked':
                    self.park(it, f'depends on {dep}, which was parked')
                    break

    def startable(self, t):
        out = []
        for it in self.items.values():
            if it['state'] != 'queued' or it.get('wait_until', 0) > t:
                continue
            if all(self.items.get(d) is None or self.items[d]['state'] == 'landed' for d in it.get('after', [])):
                out.append(it)
        return out

    def room_block(self, t):
        """Why no new lane can start now: 'lanes' when all are in use, else the memory or load reason in plain
        words; None when there is room."""
        if len(self.lanes_in_use()) >= self.run['settings']['lanes']:
            return 'lanes'
        if load5() > LOAD_MAX:
            return f'load {load5():.1f} is above {LOAD_MAX:.0f}'
        young = sum(1 for it in self.lanes_in_use() if it.get('lane_cut', 0) > t - YOUNG_LANE_S)
        free = mem_avail_mb()
        if (free - RESERVE_MB - LANE_MB * young) // LANE_MB < 1:
            return f'memory: {free} MB free, a new lane needs {RESERVE_MB + LANE_MB * (young + 1)} MB'
        return None

    def lane_room(self, t):
        return self.room_block(t) is None

    def track_waits(self, t):
        """Make two silent waits visible: queued items that could start but are held by memory or load (a HELD
        line in status, one event when it starts and one when it ends), and landing that waits for the owner's
        uncommitted changes in the main checkout (cleared once no item is left to land)."""
        why = None
        if not self.finishing() and any(it.get('keep') or self.claude_only() or self.run.get('free_wait_until', 0) <= t
                                        for it in self.startable(t)):
            why = self.room_block(t)
            why = None if why == 'lanes' else why
        hold = self.run.get('hold')
        if why and not hold:
            self.run['hold'] = {'since': t, 'why': why}
            self.event(None, f'HELD: queued items could start but wait for resources ({why})')
        elif why:
            hold['why'] = why
        elif hold:
            self.run.pop('hold')
            self.event(None, f'hold ended after {fmt_dur(t - hold["since"])}: queued items can start again')
        if self.run.get('land_wait') and not any(it.get('next') == 'land' or (it.get('running') or {}).get('step') == 'land'
                                                 for it in self.active()):
            self.run.pop('land_wait')

    def start_new(self, t):
        for it in self.startable(t):
            if not it.get('keep') and not self.claude_only() and self.run.get('free_wait_until', 0) > t:
                continue
            if not self.lane_room(t):
                return
            taken = {i.get('lane') for i in self.items.values()} | set(self.run.get('lanes_used', []))
            lane = lane_name(it['id'], taken)
            while self.env.lane_exists(lane):
                taken.add(lane)
                lane = lane_name(it['id'], taken)
            try:
                d = self.env.lane_new(lane)
            except (RuntimeError, OSError) as e:
                if not self.env.docker_up():      # a resume right after a boot: the stack isn't up yet, nothing to count
                    it['wait_until'] = t + 60
                    if not it.get('docker_wait'):
                        it['docker_wait'] = t
                        self.event(it, f'could not cut a lane ({e}); Docker is not up, waiting for it')
                    elif t - it['docker_wait'] > DOCKER_WAIT_S and not it.get('docker_wait_long'):
                        it['docker_wait_long'] = True
                        self.event(it, f'Docker has been down for {fmt_dur(t - it["docker_wait"])}; still waiting '
                                       f'(a finish parks it as not started)')
                    return
                it['lane_failures'] = it.get('lane_failures', 0) + 1
                if it['lane_failures'] >= STEP_TRIES:
                    self.park(it, f'could not cut a lane: {e}')
                else:
                    it['wait_until'] = t + 300
                    self.event(it, f'could not cut a lane ({e}); retrying in 5 minutes')
                return
            it.pop('docker_wait', None)
            it.pop('docker_wait_long', None)
            self.run.setdefault('lanes_used', []).append(lane)
            it.update(state='active', lane=lane, lane_dir=d, lane_cut=t, ordinal=len(self.run['lanes_used']) - 1,
                      base=self.env.lane_head(d))
            if it.get('keep'):
                it['next'] = 'pickup'
            elif (self.idir(it) / 'plan.md').exists():
                it['next'] = 'pickup' if self.claude_only() else 'build'
            else:
                it['next'] = 'plan'
            if it.get('from') or it.get('from_diff'):
                if not self.apply_origin(it, d):
                    return
            self.event(it, f'lane {lane} cut at {it["base"][:9]}; next: {it["next"]}')

    def apply_origin(self, it, d):
        """The queue line's `from:` / `from-diff:`: put the earlier work into the fresh lane as uncommitted changes
        (no worker spend, no worker git permissions). False when it could not be applied: the item is parked."""
        ref, diff = it.get('from'), it.get('from_diff')
        ok, text = self.env.apply_origin(d, ref, diff)
        what = f'{diff}' if diff else f'commit {ref}'
        if not ok:
            self.park_untouched(it, f'could not cut a lane with the earlier work applied ({what}): {text[-300:]}')
            return False
        it['applied'] = what
        it['next'] = 'pickup'
        self.event(it, f'earlier work applied in the lane as uncommitted changes ({what})')
        return True

    # -- running steps
    def check(self, it):
        r = it['running']
        res = load(r['result'])
        if res is not None:
            it['running'] = None
            self.on_result(it, r['step'], res)
        elif not alive(r):
            it['running'] = None
            self.on_died(it, r['step'])
        else:
            return
        self.save()

    def kill(self, it):
        r = it.get('running')
        if r and alive(r):
            try:
                os.killpg(r['pid'], signal.SIGTERM)
            except ProcessLookupError:
                pass

    def try_start(self, it, t):
        if self.claude_only():
            self.without_free(it)
        step = it['next']
        if step in CLAUDE and (self.paused(t) or self.claude_running() >= self.claude_max()):
            return
        if step in ('build', 'pickup') and not it.get('begun') and not it.get('start') and self.overlaps(it):
            return
        # Landing moves main in the main checkout, where the docs writer edits: one at a time.
        if step == 'land' and (self.landing() or self.docs_running()):
            return
        if step == 'docs' and self.landing():
            return
        try:
            spec = self.spec(it, step)
        except (RuntimeError, OSError) as e:
            # Often short-lived (an OpenCode run still cleaning up): wait a minute, a few times, before parking.
            it['prep_failures'] = it.get('prep_failures', 0) + 1
            if it['id'].startswith('_'):
                self.run.setdefault('notes', []).append(f'{step} skipped: {e}')
                self.job_done(it, step)
            elif it['prep_failures'] >= STEP_TRIES:
                self.park(it, f'could not prepare {step}: {e}')
            else:
                it['wait_until'] = t + 60
                self.event(it, f'could not prepare {step} ({e}); retrying in a minute')
            return
        it.pop('prep_failures', None)
        self.launch(it, step, spec)
        self.save()           # a tick that fails after this point must not launch the same step again

    def overlaps(self, it):
        """A new item waits while an item that has begun its work plans to change one of the same code files.
        Keep items have no planned files and are never held."""
        mine = code_files(it.get('touches', []))
        for other in self.active():
            if other is it or not (other.get('start') or other.get('begun')):
                continue
            same = mine & code_files(other.get('touches', []))
            if same:
                if not it.get('overlap_noted'):
                    it['overlap_noted'] = True
                    self.event(it, f'waits for {other["id"]}: both change {", ".join(sorted(same))}')
                return True
        return False

    def launch(self, it, step, spec):
        tries = it.setdefault('tries', {})
        tries[step] = tries.get(step, 0) + 1
        it['seq'] = it.get('seq', 0) + 1     # never reused, so an old result file can't answer a new run
        base = self.idir(it) / f'{it["seq"]:02d}-{step}'
        spec.update(log=f'{base}.log', result=f'{base}.result.json', step=step)
        if self.run.get('fake'):
            spec['real_cmd'] = spec['cmd']
            spec['cmd'] = [sys.executable, str(SCRIPT), '_fake', str(self.dir), it['id'], step, it['lane']]
        save(f'{base}.spec.json', spec)
        pid = spawn([sys.executable, str(SCRIPT), '_step', f'{base}.spec.json'], self.run['main_root'])
        it['running'] = {'step': step, 'pid': pid, 'boot': boot_id(), 'spec': f'{base}.spec.json',
                         'result': spec['result'], 'started': now()}
        it.pop('overlap_noted', None)
        if step in ('build', 'pickup'):
            it['begun'] = True          # others now hold back from what this item changes
        self.event(it, f'{step} started (try {tries[step]})')

    def claude_spec(self, it, step, prompt):
        path = self.idir(it) / f'{step}.prompt.md'
        path.write_text(prompt)
        # The plan copy, findings and the runner's progress file live under the git dir, outside the lane's tree.
        dirs = [str(self.dir)]
        if not it['id'].startswith('_'):
            self.worker_note(it).parent.mkdir(parents=True, exist_ok=True)
            dirs += [str(self.env.runner_state(it['lane'])), str(self.worker_note(it).parent)]
        return {'kind': 'claude', 'cmd': self.env.claude_cmd(step) + ['--add-dir', *dirs], 'cwd': it['lane_dir'],
                'stdin': str(path)}

    def close_spec(self, c, step):
        root = self.run['main_root']
        if step == 'docs':
            return self.docs_spec(c)
        if step == 'rules':
            self.run.setdefault('rules_dirty_before', self.env.main_dirty())
            return self.claude_spec(c, step, render('rules', candidates=self.candidate_lines(), root=root,
                                                    run_id=self.run['id']))
        if step == 'rulesreview':
            return self.claude_spec(c, step, render('rulescheck', candidates=self.candidate_lines(), root=root))
        if step == 'rulesapply':
            files = self.run['rules_changed']
            if self.run.get('rules_verdict') != 'APPROVE':
                # Only an explicit approval commits: a review that died or never ran is no approval.
                if 'rules' not in self.run:
                    self.drop_rules(files, 'no Opus review of it ran')
                return {'kind': 'shell', 'cwd': root, 'cmd': ['true']}
            self.run.setdefault('rules_main_before', self.env.main_head())
            msg = self.idir(c) / 'rules-message.txt'
            msg.write_text(self.rules_message())
            return {'kind': 'shell', 'cwd': root, 'cmd': ['git', 'commit', '-q', '-F', str(msg), '--', *files]}
        if step == 'full':
            return {'kind': 'shell', 'cwd': root, 'cmd': ['scripts/verify.sh', '--full']}
        if step == 'walk':
            lines = []
            for it in self.to_walk():
                plan = self.idir(it) / 'plan.md'
                how = (f'its acceptance walk is the "## Acceptance" section of {plan}' if plan.exists()
                       else f'no plan: walk what `git show {it["commit"][:12]}` describes')
                lines.append(f'- {it["id"]}: {self.env.commit_text(it["commit"], "%s")} (commit {it["commit"][:9]}); {how}')
            return self.claude_spec(c, step, render('walk', items='\n'.join(lines)))
        if step == 'closecommit':
            msg = self.idir(c) / 'commit-message.txt'
            msg.write_text(self.close_message())
            return {'kind': 'shell', 'cwd': root, 'cmd': ['git', 'commit', '-q', '--allow-empty', '-F', str(msg)]}
        if step == 'push':     # exactly the commit the green full run checked, never whatever main is by then
            return {'kind': 'shell', 'cwd': root,
                    'cmd': ['git', 'push', 'origin', f'{self.run["close_commit"]}:refs/heads/main']}
        if step == 'graphify':
            return {'kind': 'shell', 'cwd': root, 'cmd': ['timeout', str(GRAPHIFY_TIMEOUT_S), 'graphify', 'update', '.']}
        raise RuntimeError(f'unknown close step {step}')

    def walk_summary(self):
        walk = self.run.get('walk')
        if walk is None:
            return 'n/a — no landed item changes the UI'
        problems = len(re.findall(r'^\W*\S+:\s*PROBLEM', walk, re.M))
        return walk if walk.startswith('not run') else f'walked by Sonnet, {problems} problem(s) (run report)'

    def close_message(self):
        landed = self.landed()
        earlier = len(self.run.get('earlier_closes', []))
        new = len([it for it in landed if it['id'] not in self.run.get('landed_before', [])])
        title = (f'Close night run {self.run["id"]} after salvage {earlier}: {new} item(s) landed in this close, '
                 f'{len(landed)} in all' if earlier else f'Close night run {self.run["id"]}: {len(landed)} item(s) landed')
        return '\n'.join([
            title, '',
            f'Verification: verify.sh --full ✓ on main after the last landing; live UI: {self.walk_summary()}; '
            f'review: Opus per item (in each item commit); product: n/a — judged per item',
            'Decisions:', '- none beyond the item commits',
            self.docs_line(),
            'Feature: complete', '', CO_AUTHOR]) + '\n'

    def docs_line(self):
        commits = self.run.get('docs_commits', [])
        failed = [it['id'] for it in self.landed() if it.get('docs') == 'failed']
        line = (f'Docs: shared docs written after landing by the run\'s docs writer in {", ".join(h[:9] for h in commits)}'
                if commits else 'Docs: none — no landed item needed a shared-doc change')
        return line + (f'; NOT written for {", ".join(failed)} (see the run report)' if failed else '')

    def common_values(self, it):
        return dict(item_id=it['id'], statement=it['statement'] or
                    f'backlog item {it["id"]} (find it by id in docs/backlog.md and docs/product/priorities.md)',
                    lane=it['lane'], lane_dir=it['lane_dir'], start=it.get('start') or it['base'],
                    co_author=CO_AUTHOR, after=', '.join(it.get('after', [])) or 'none',
                    plan_path=str(self.idir(it) / 'plan.md') if (self.idir(it) / 'plan.md').exists() else 'none',
                    progress_path=str(self.env.runner_state(it['lane']) / f'{it["id"]}.progress.md'),
                    docs_note=str(self.runner_note(it)), worker_note=str(self.worker_note(it)),
                    commit_msg=str(self.commit_msg_path(it['lane_dir'], it['id'])))

    def catch_up(self, it, d):
        """Nothing built yet in this lane: start from what landed while the item waited."""
        if self.env.lane_head(d) == it['base'] and not self.env.lane_dirty(d) and self.env.main_head() != it['base']:
            self.env.lane_ff(d)
            it['base'] = self.env.lane_head(d)

    def spec(self, it, step):
        if it['id'] == '_close':
            return self.close_spec(it, step)
        if it['id'] == '_docs':
            return self.docs_spec(it)
        d, v = it['lane_dir'], self.common_values(it)
        if step == 'plan':
            return self.claude_spec(it, step, render('plan', **v))
        if step == 'build':
            plan = Path(d) / 'docs' / 'plans' / f'{it["id"]}.md'
            plan.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(self.idir(it) / 'plan.md', plan)
            self.catch_up(it, d)
            it['start'] = self.env.lane_head(d)
            self.clear_docs_note(it)
            return {'kind': 'free', 'cmd': ['scripts/free-agent-run.sh', it['id']], 'cwd': d,
                    'env': {'FREE_AGENT_LANE': it['lane'], 'FREE_AGENT_MODEL': self.env.free_models(it['ordinal'])}}
        if step == 'recheck':
            # Kept across restarts: a recheck killed mid-way leaves HEAD at the start commit.
            head = it.setdefault('recheck_head', self.env.lane_head(d))
            return {'kind': 'shell', 'cwd': d, 'cmd': ['bash', '-c',
                    'git reset -q --soft "$1" && scripts/verify.sh --changed; rc=$?; git reset -q --soft "$2"; exit $rc',
                    'recheck', it['start'], head]}
        if step == 'mustfail':
            cmd = [sys.executable, str(SCRIPT.parent / 'night' / 'mustfail.py'), '--tree', d, '--start', it['start'],
                   '--out', str(self.idir(it) / 'mustfail.md')]
            plan = self.item_file(it, 'plan.md')
            return {'kind': 'shell', 'cwd': self.run['main_root'], 'cmd': cmd + (['--plan', plan] if plan else [])}
        if step == 'freereview':
            it['review_head'] = self.env.lane_head(d)
            out = self.env.runner_state(it['lane']) / f'{it["id"]}.free-review.md'
            out.unlink(missing_ok=True)
            return {'kind': 'free', 'cwd': d,
                    'cmd': ['scripts/free-agent-run.sh', it['id'], '--review', str(out), '--base', it['start']],
                    'env': {'FREE_AGENT_LANE': it['lane'], 'FREE_AGENT_MODEL': model_env(self.reviewer_models(it))}}
        if step == 'prefix':
            it['fix_base'] = it['prefix_base'] = self.env.lane_head(d)
            return {'kind': 'free', 'cwd': d,
                    'cmd': ['scripts/free-agent-run.sh', it['id'], '--fix', it['findings']],
                    'env': {'FREE_AGENT_LANE': it['lane'], 'FREE_AGENT_MODEL': self.env.free_models(it['ordinal'])}}
        if step == 'review':
            v['before_you'] = self.before_review(it)
            v['built_by'] = it.get('built_by', 'a Sonnet worker')
            return self.claude_spec(it, step, render('review', **v))
        if step == 'rereview' and it.get('resolved'):
            old_start, old_head = it['pre_resolve']
            v.update(old_start=old_start, old_head=old_head)
            return self.claude_spec(it, step, render('resolved', **v))
        if step == 'rereview':
            v.update(fix_base=it['fix_base'], findings_path=it['findings'])
            return self.claude_spec(it, step, render('rereview', **v))
        if step == 'resolve':
            if self.env.rebasing(d):
                self.env.rebase_abort(d)        # a resolver that died mid-rebase: start the next one clean
            v['landed'] = self.env.landed_since(it['start'])
            spec = self.claude_spec(it, step, render('resolve', **v))
            spec['env'] = {'GIT_EDITOR': 'true'}      # `git rebase --continue` must not wait for an editor
            return spec
        if step == 'fix':
            it['fix_base'] = self.env.lane_head(d)
            return {'kind': 'free', 'cwd': d,
                    'cmd': ['scripts/free-agent-run.sh', it['id'], '--fix', it['findings']],
                    'env': {'FREE_AGENT_LANE': it['lane'], 'FREE_AGENT_MODEL': self.env.free_models(it['ordinal'])}}
        if step in ('pickup', 'fixer'):
            self.env.ensure_idle(it['lane'], d)       # never touch a tree an OpenCode run may still be editing
            self.seed_worker_note(it)
        if step == 'pickup':
            if it.get('start') and self.env.lane_head(d) != it['start']:
                self.env.lane_reset_soft(d, it['start'])   # the free agent's commit becomes uncommitted work
            if not it.get('start'):
                self.catch_up(it, d)
                self.clear_docs_note(it)      # a fresh build; after a free build, its note is kept for the worker
            it['start'] = it.get('start') or self.env.lane_head(d)
            it['fix_base'] = it['start']
            v['task'] = self.pickup_task(it, v)
            return self.claude_spec(it, step, render('worker', **v))
        if step == 'fixer':
            # After a free fix that failed or died, its commits are part of this round: the re-review covers them too.
            if not it.pop('keep_fix_base', False):
                it['fix_base'] = self.env.lane_head(d)
            v['task'] = (f'Task: a review found problems in this item\'s committed work. Apply every '
                         f'Critical and Important finding in {it["findings"]} (read it first) and the cheap '
                         f'Suggestions, change nothing the findings don\'t mention, then commit once on top.')
            if it.get('salvage_reason'):
                v['task'] += '\n\n' + self.salvage_text(it, v, 'uncommitted')
            return self.claude_spec(it, step, render('worker', **v))
        if step == 'squash':
            note = self.runner_note(it)
            if note.exists():
                shutil.copyfile(note, self.idir(it) / 'docs-note.md')
            # Shared docs never land from a lane (the docs writer updates them on main): take them out of the
            # squashed commit, keeping the edits as a draft for the docs writer.
            strip = self.env.shared_changes(d, it['start'])
            it['stripped'] = [f for f, _ in strip]
            script = 'git reset -q --soft "$1"'
            if strip:
                draft = shlex.quote(str(self.idir(it) / 'stripped-docs.diff'))
                script += f' && git diff --cached "$1" -- {qjoin(it["stripped"])} > {draft}'
                if [f for f, existed in strip if existed]:
                    script += f' && git restore -q --staged --worktree --source="$1" -- {qjoin(f for f, e in strip if e)}'
                if [f for f, existed in strip if not existed]:
                    script += f' && git rm -q -f -- {qjoin(f for f, e in strip if not e)}'
                self.event(it, f'shared docs left for the docs writer: {", ".join(it["stripped"])}')
            msg = self.idir(it) / 'commit-message.txt'
            msg.write_text(self.squash_message(it))
            # --allow-empty: an item that only changed shared docs still lands (as an empty commit) and gets its
            # docs from the docs writer.
            return {'kind': 'shell', 'cwd': d, 'cmd': ['bash', '-c', script + ' && git commit -q --allow-empty -F "$2"',
                                                       'squash', it['start'], str(msg)]}
        if step == 'land':
            return {'kind': 'shell', 'cwd': self.run['main_root'], 'cmd': ['scripts/lane.sh', 'land', it['lane']]}
        if step == 'rerun':
            return {'kind': 'shell', 'cwd': self.run['main_root'],
                    'cmd': ['scripts/lane.sh', 'run', it['lane'], 'fe', 'env', 'VITEST_ISOLATE=1', 'npx', 'vitest', 'run',
                            '--maxWorkers=1', *it['rerun_files']]}
        raise RuntimeError(f'unknown step {step}')

    def clear_docs_note(self, it):
        """Runner folders outlive a run and lane names come from item ids: drop a note an earlier night left."""
        self.runner_note(it).unlink(missing_ok=True)
        self.worker_note(it).unlink(missing_ok=True)

    def runner_note(self, it):
        """The docs note's canonical place: free agents write it here; the squash and the reviewer read it here."""
        return self.env.runner_state(it['lane']) / f'{it["id"]}.docs-note.md'

    def worker_note(self, it):
        return worker_note_path(it['lane_dir'], it['id'])

    def commit_msg_path(self, lane_dir, item_id):
        """Where a Claude worker writes its commit message for `git commit -F` (next to its docs note): Claude Code
        denies a multi-line `git commit -m`."""
        return worker_note_path(lane_dir, item_id).with_name(f'{item_id}.commit-message.txt')

    def seed_worker_note(self, it):
        """Before a Claude worker starts: the note so far (a free agent's, an earlier worker's) is where it can
        update it, and the file's state is marked so collect_docs_note can tell whether this worker wrote it."""
        mine, theirs = self.worker_note(it), self.runner_note(it)
        mine.parent.mkdir(parents=True, exist_ok=True)
        if theirs.exists() and theirs.stat().st_size:
            shutil.copyfile(theirs, mine)
        it['note_mark'] = mine.stat().st_mtime_ns if mine.exists() else 0
        self.commit_msg_path(it['lane_dir'], it['id']).unlink(missing_ok=True)

    def collect_docs_note(self, it, text):
        """After a Claude worker: its note file (outside .git, see worker_note_path) goes to the canonical place; a
        worker that could not write a file and put the note at the end of its reply gets it saved from there."""
        mine, theirs = self.worker_note(it), self.runner_note(it)
        theirs.parent.mkdir(parents=True, exist_ok=True)
        if mine.exists() and mine.stat().st_mtime_ns != it.get('note_mark') and mine.read_text().strip():
            shutil.copyfile(mine, theirs)
            it['note_updated'] = True
            self.event(it, 'docs note: written by the worker')
            return
        note = extract_docs_note(text)
        if note and (not theirs.exists() or not theirs.read_text().strip() or substantive_note(note)):
            theirs.write_text(note + '\n')
            it['note_updated'] = True
            self.event(it, "docs note: saved from the worker's reply")

    def reviewer_models(self, it):
        """The ranked free models minus the builder's: a model does not review its own work."""
        return [m for m in self.env.free_models(it['ordinal'] + 1).splitlines() if m and m != it.get('model')]

    def before_review(self, it):
        """What the script checks and the free review round found before the Opus review, for its prompt."""
        parts = []
        mf = self.item_file(it, 'mustfail.md')
        if it.get('mustfail_note'):
            parts.append(f'The test-must-fail check could not run ({it["mustfail_note"]}): judge yourself whether each '
                         f'new test would fail without the change.')
        elif mf:
            st = it.get('mustfail_stats', {})
            if not st.get('checked'):
                parts.append('The test-must-fail check found no new test to check: judge whether the change needed one.')
            else:
                parts.append(f'The test-must-fail check ran {st["checked"]} new test(s) on the code before the change '
                             f'({mf}): {st.get("failed_ok", 0)} failed there as they should, {it.get("mustfail_count", 0)} '
                             f'passed (findings), {st.get("exempt", 0)} were exempt as keeping existing behaviour'
                             + (f', and {st["unknown"]} could not be run: judge those yourself' if st.get('unknown')
                                else '') + '.')
        if it.get('free_reviewed'):
            parts.append(f'A free-model review found {it.get("free_findings", 0)} problem(s) that quote the code.')
        if it.get('prefixed'):
            parts.append(f'The builder fixed those findings ({it["prefix_findings"]}) in the commits after '
                         f'{it["prefix_base"][:12]}: check each is really fixed.')
        elif it.get('prefix_findings') and not it.get('prefixed'):
            parts.append(f'Those findings ({it["prefix_findings"]}) were NOT fixed: the fix round failed. Weigh each.')
        return ' '.join(parts) or 'Nothing: no script check or free review ran before you.'

    def salvage_text(self, it, v, where):
        """For a worker picking up what a parked item's earlier worker left in the lane (night.py salvage)."""
        note = self.runner_note(it)
        parts = [f'An earlier worker already worked on this item in this lane and stopped before the commit; the '
                 f'owner re-queued the item. It was parked with this reason, which is not a verdict on the work: '
                 f'{it["salvage_reason"]}',
                 f'Its work is in the tree ({where}): read `git status` and `git diff {it.get("start") or it["base"]}` '
                 f'first, check it against the item, do what is still missing and commit once. Do not redo what is '
                 f'there.']
        if note.exists():
            parts.append(f'The docs note so far is saved ({v["worker_note"]}, recovered from the earlier worker\'s '
                         f'reply): check it against the final change and correct it, don\'t start it over.')
        return '\n\n'.join(parts)

    def pickup_task(self, it, v):
        if it.get('applied') and not it.get('salvage_reason'):
            return (f'Task: finish this item. Earlier work on it ({it["applied"]}) is already applied in the tree as '
                    f'uncommitted changes: do not cherry-pick or apply it again. Read `git status` and `git diff` '
                    f'first (one command per Bash call), check it against the item, do what is still missing and '
                    f'commit once.')
        if it.get('salvage_reason'):
            task = 'Task: build this item.\n\n' + self.salvage_text(it, v, 'uncommitted, or committed after the start commit')
            return task + ('\n\nThe planner\'s brief:\n\n' + it['brief'] if it.get('brief') else '')
        if it.get('keep') and not it.get('start_reason'):
            return ('Task: build this item from scratch (it is kept away from the free agent: it touches a '
                    'sensitive area). Explore as the feature-development skill says.')
        if self.claude_only() and not it.get('start_reason'):
            task = 'Task: build this item (this run uses no free agent).'
            if v['plan_path'] != 'none':
                task += (f' Its plan is {v["plan_path"]}: follow it, but where it contradicts the code or CLAUDE.md, '
                         f'fix the plan\'s mistake and record it under Decisions:.')
            if it.get('brief'):
                task += '\n\nThe planner\'s brief:\n\n' + it['brief']
            return task + '\n\nRead `git status` first and keep any work already in the tree.'
        parts = []
        if it.get('brief'):
            parts.append('Task: build this item from scratch. The planner found it too big for the free agent and '
                         'wrote this brief:\n\n' + it['brief'])
        else:
            parts.append(f'Task: the free agent could not finish this item. Its plan is {v["plan_path"]} (advisory '
                         f'where it contradicts the code or CLAUDE.md: fix the plan\'s mistake and record it under '
                         f'Decisions:). Continue from the current tree: its uncommitted work is the free agent\'s.')
            parts.append(f'The progress file {v["progress_path"]} lists the plan\'s tasks: the ticked ones are done '
                         f'(check them against `git diff` once, don\'t redo them); continue at the first unticked task, '
                         f'and read its differences and finds before deciding anything. A failure the free agent '
                         f'called pre-existing is not trusted: re-run it before believing it.')
        if it.get('start_reason'):
            parts.append('Why it came to you: ' + it['start_reason'])
        return '\n\n'.join(parts)

    def product_field(self, it):
        return {'SHIP': 'SHIP (in the same Opus review)',
                'N/A': 'n/a — no user-visible change (in the same Opus review)'}.get(
            it.get('product'), 'not judged (the review gave no Product line)')

    def squash_message(self, it):
        msg = self.env.first_message(it['lane_dir'], it['start']).strip()
        lines = [l for l in msg.splitlines() if not re.match(r'^(Co-Authored-By|Agent):', l, re.I)]
        verification = (f'Verification: verify.sh ✓ (related checks in lane {it["lane"]}); live UI: pending '
                        f'end-of-run walk; review: APPROVE after {it.get("reviews", 0)} Opus round(s), '
                        f'{it.get("fixes", 0)} fix round(s); product: {self.product_field(it)}')
        note = self.item_file(it, 'docs-note.md')
        note = Path(note).read_text() if note else None
        docs = None
        if note is not None and note_says_none(note) and not it.get('stripped'):
            docs = 'Docs: none — ' + re.sub(r'^(docs:\s*)?none\W*', '', note.strip().splitlines()[0], flags=re.I)
        elif note is not None or it.get('stripped'):
            docs = ('Docs: the shared docs follow in the run\'s docs commit, from this item\'s docs note'
                    + (' and the doc edits taken out of the lane' if it.get('stripped') else ''))
        if docs:
            lines = [docs if l.startswith('Docs:') else l for l in lines]
            if not any(l.startswith('Docs:') for l in lines):
                lines.append(docs)
        idx = next((i for i, l in enumerate(lines) if l.startswith('Verification:')), None)
        if idx is not None:
            lines[idx] = verification
        else:
            at = next((i for i, l in enumerate(lines) if l.startswith('Decisions:')), len(lines))
            lines.insert(at, verification)
        while lines and not lines[-1].strip():
            lines.pop()
        trailer = ([f'Agent: opencode ({it["model"]})'] if it.get('model') else []) + [CO_AUTHOR]
        return '\n'.join(lines + [''] + trailer) + '\n'

    # -- what a finished or dead step leads to
    def on_died(self, it, step):
        n = it['tries'].get(step, 0)
        stopping = it.pop('stopping', None)
        if step in CLAUDE:
            # `claude -p` reports its cost only on its final result line, which a killed run never writes.
            it['cost_unknown'] = it.get('cost_unknown', 0) + 1
            self.event(it, f'{step} ended without a result; its Claude cost is unknown and not counted')
        if stopping == 'grace':
            self.park(it, it.pop('grace_reason'))
            return
        if stopping == 'pickup':
            it.update(next='pickup', start_reason='the run was finishing and the free agent had ticked at least half '
                                                  'of its tasks: finish the rest')
            return
        if stopping == 'park':
            done, total = it.get('finish_progress', [0, 0])
            self.park(it, f'stopped mid-build when the run was finishing ({done} of {total} tasks ticked); '
                          f'the work stays in {it["lane_dir"]}')
            return
        if step == 'land':
            # Killed mid re-check, lane.sh leaves the lane rebased: a restart would land it unchecked.
            self.park(it, f'landing was interrupted; branch lane/{it["lane"]} is kept (land it by hand: '
                          f'scripts/lane.sh land {it["lane"]})')
            return
        if it['id'].startswith('_'):
            it['died'] = it.get('died', 0) + 1      # the docs job runs many times a night: count its deaths only
            deaths = it['died'] if it['id'] == '_docs' else n
            if step == 'docs':
                self.discard_docs_leftovers(it)
            if step == 'rules':
                self.discard_rules_leftovers()
            if deaths < STEP_TRIES:
                it['next'] = step
            else:
                if step == 'rules':
                    self.run['rules'] = {'committed': False, 'why': f'the rule-feedback run died {deaths} times'}
                self.run.setdefault('notes', []).append(f'{step} died {deaths} times; skipped')
                self.job_done(it, step)
            return
        if step in ('mustfail', 'freereview') and n >= STEP_TRIES:
            # Checks before the Opus review: never worth parking an item over.
            getattr(self, f'after_{step}')(it, 1, f'died {n} times', {})
            return
        if step in ('build', 'fix', 'prefix'):
            d = it['lane_dir']
            work = self.env.lane_dirty(d) or self.env.lane_head(d) != (it['start'] if step == 'build' else it['fix_base'])
            if work or n >= STEP_TRIES:
                it['start_reason'] = f'the free {step} run died (try {n}) and left its work in the tree'
                it['next'] = 'pickup' if step == 'build' else 'fixer'
                it['keep_fix_base'] = step != 'build'
                it['pre_round'] = step == 'prefix'
                it['tries'].pop('fixer' if step != 'build' else 'pickup', None)
                self.event(it, f'{step} died; {it["next"]} continues from the tree')
                return
        if n >= STEP_TRIES:
            self.park(it, f'{step} died {n} times without a result')
            return
        it['next'] = step
        self.event(it, f'{step} died without a result; restarting')

    def on_result(self, it, step, res):
        it.pop('stopping', None)          # it ended on its own before finish's stop reached it
        rc, text = res.get('rc', 1), res.get('text', '')
        if step in CLAUDE:
            role = ROLE[step]
            spend = self.run.setdefault('spend', {})
            spend[role] = round(spend.get(role, 0) + res.get('cost', 0), 4)
            it['cost'] = round(it.get('cost', 0) + res.get('cost', 0), 4)
            if step in ('pickup', 'fixer'):
                self.collect_docs_note(it, text)
            if res.get('limit') and res.get('limit_source') == 'text':
                # Only the reply text says "limit", no rate-limit event: believe it a few times, not forever.
                it['text_limits'] = it.get('text_limits', 0) + 1
                if it['text_limits'] > 3:
                    res['limit'] = False
            if res.get('limit'):
                if step == 'docs':
                    self.discard_docs_leftovers(it)    # lands go on while it waits for the reset
                if step == 'rules':
                    self.discard_rules_leftovers()     # it starts again clean after the reset
                self.pause(res.get('reset'), f'{it["id"]} {step}')
                it.pop('note_updated', None)      # the retry starts from the saved note
                it['tries'][step] -= 1
                it['next'] = step
                self.event(it, f'{step} hit the usage limit; paused until {hhmm(self.run["pause_until"])}')
                return
            self.run['limit_hits'] = 0
            (self.idir(it) / f'{step}.reply.md').write_text(text)
        getattr(self, f'after_{step}')(it, rc, text, res)

    def pause(self, reset, by=None):
        if reset and reset > now():
            until = reset + 60
        else:
            hits = self.run.get('limit_hits', 0)
            until = now() + 60 * BACKOFF_MIN[min(hits, len(BACKOFF_MIN) - 1)]
        self.run['limit_hits'] = self.run.get('limit_hits', 0) + 1
        self.run['pause_until'] = max(self.run.get('pause_until', 0), until)
        if 'pauses' not in self.run:       # an older run: keep the pauses its events.log shows
            self.run['pauses'] = [dict(p) for p in self.pauses()]
        pauses = self.run['pauses']
        if pauses and pauses[-1]['until'] > now():          # still the same pause: it only got longer
            pauses[-1]['until'] = max(pauses[-1]['until'], until)
        else:
            pauses.append({'from': now(), 'until': until, 'by': by})

    def retry_or_park(self, it, step, reason):
        if it['tries'].get(step, 0) < 2:
            it['next'] = step
            self.event(it, f'{step}: {reason}; trying again')
        else:
            self.park(it, f'{step}: {reason}')

    def after_plan(self, it, rc, text, res):
        fit = re.search(r'^\W*FIT:\s*(free|sonnet)', text, re.M | re.I)
        plan = Path(it['lane_dir']) / 'docs' / 'plans' / f'{it["id"]}.md'
        if fit and fit.group(1).lower() == 'sonnet':
            it.update(brief=text, next='pickup', start_reason='the planner found it over the free-agent size cap',
                      touches=resolve_touches(text, self.env.repo_files(it['lane_dir'])))
            self.event(it, 'planner: FIT sonnet; a Sonnet worker builds it')
            return
        header = plan_header(plan.read_text()) if fit and plan.exists() else None
        if not header:
            self.retry_or_park(it, 'plan', 'no FIT line or no valid plan file (Planned against / Touches)')
            return
        shutil.copyfile(plan, self.idir(it) / 'plan.md')
        it.update(touches=header[1], ui=header[2], next='build')
        self.event(it, f'planned: {len(code_files(header[1]))} code files')

    def after_build(self, it, rc, text, res):
        first = text.strip().splitlines()[-12:]
        summary = ' '.join(first)[-600:]
        d = it['lane_dir']
        m = re.search(r'\bmodel=(\S+)', text)
        if rc in (0, 14) and m:
            it['model'] = m.group(1)             # its session takes the fix rounds
        if rc == 0:
            it.update(built_by=f'the free agent ({m.group(1) if m else "?"})', next='mustfail')
            self.event(it, f'built by {it.get("model")}')
        elif rc in (10, 11):
            it.update(start_reason=summary, next='pickup')
            self.event(it, f'free agent {"BLOCKED" if rc == 10 else "FAILED"}; Sonnet pickup')
        elif rc == 12 and not it.get('replanned'):
            it.update(replanned=True, next='plan')
            (self.idir(it) / 'plan.md').unlink(missing_ok=True)
            (Path(d) / 'docs' / 'plans' / f'{it["id"]}.md').unlink(missing_ok=True)
            self.event(it, 'plan went stale; planning again')
        elif rc == 13 and not self.env.lane_dirty(d) and self.env.lane_head(d) == it['start'] \
                and it.get('limit_waits', 0) < LIMIT_WAITS:
            it['limit_waits'] = it.get('limit_waits', 0) + 1
            it.update(next='build', wait_until=now() + LIMIT_WAIT_S)
            # Every free model is at its limit: start no new free item meanwhile (they would only plan, then wait).
            self.run['free_wait_until'] = max(self.run.get('free_wait_until', 0), it['wait_until'])
            self.event(it, f'no free model available; retrying at {hhmm(it["wait_until"])}')
        elif rc == 14:
            it['next'] = 'recheck'
            self.event(it, 'verify was busy; checking the commit again')
        elif rc == 2:
            self.park(it, f'runner refused: {summary}')
        else:
            it.update(start_reason=f'runner exit {rc}: {summary}', next='pickup')
            self.event(it, f'runner exit {rc}; Sonnet pickup')

    def after_recheck(self, it, rc, text, res):
        it.pop('recheck_head', None)
        if it.get('resolved'):
            if rc == 0:
                it['next'] = 'rereview'
                self.event(it, 'recheck after the conflict resolution green; narrow Opus re-review')
            else:
                self.park(it, f'checks red after the conflict resolution; branch lane/{it["lane"]} is rebased and kept: '
                              f'{text.strip()[-300:]}')
            return
        if rc == 0:
            it.update(next='mustfail', built_by=it.get('built_by') or f'the free agent ({it.get("model") or "?"})')
        else:
            it.pop('model', None)       # Sonnet rebuilds it: the free builder's session no longer fits the code
            it.update(start_reason='the free agent\'s commit failed verify.sh: ' + text.strip()[-400:], next='pickup')
        self.event(it, f'recheck {"green" if rc == 0 else "red"}')

    def after_review(self, it, rc, text, res, narrow=False):
        step = 'rereview' if narrow else 'review'
        v = verdict(text)
        if v is None:
            self.retry_or_park(it, step, f'no Verdict line ({res.get("subtype")})')
            return
        it['reviews'] = it.get('reviews', 0) + 1
        it['opus_findings'] = it.get('opus_findings', 0) + opus_findings(text)
        known = it.setdefault('rule_candidates', [])
        known += [c for c in rule_candidates(text) if c not in known]
        p = product_verdict(text)
        it['product'] = p or it.get('product')
        if it.pop('resolved', False):
            if v == 'APPROVE':      # already one squashed commit, now on top of main
                it['next'] = 'land'
                self.event(it, f'{step} of the conflict resolution: APPROVE')
            else:
                self.park(it, f'the conflict resolution was judged wrong (review: '
                              f'{self.idir(it) / "rereview.reply.md"}); branch lane/{it["lane"]} is rebased and kept')
            return
        if p == 'RETHINK':
            self.park(it, f'the product review says RETHINK: a direction for the owner '
                          f'({self.idir(it) / f"{step}.reply.md"}); the lane is kept')
            return
        if v == 'APPROVE' and p != 'SHIP WITH CHANGES':
            it['next'] = 'squash'
            self.event(it, f'{step}: APPROVE' + (f', product {p}' if p else ''))
            return
        findings = self.env.runner_state(it['lane']) / f'{it["id"]}.findings-{it["reviews"]}.md'
        findings.write_text(text)
        it['findings'] = str(findings)
        if it.get('fixes', 0) >= 2:
            self.park(it, f'findings still open after 2 fix rounds (last review: {findings})')
            return
        # First round by the free agent when it built the item (same session); otherwise, and for the second
        # round, a Sonnet worker.
        it['next'] = 'fix' if it.get('model') and it.get('fixes', 0) == 0 else 'fixer'
        it['tries'].pop('fixer', None)     # a new round: restarts are counted per round
        self.event(it, f'{step}: {v}' + (f', product {p}' if p else '') + f'; {it["next"]}')

    def after_rereview(self, it, rc, text, res):
        self.after_review(it, rc, text, res, narrow=True)

    def after_fix(self, it, rc, text, res):
        it['fixes'] = it.get('fixes', 0) + 1
        if rc == 0:
            it['next'] = 'rereview'
            self.event(it, 'free fix committed')
        else:
            it['fixes'] -= 1
            it.update(next='fixer', start_reason=f'free fix exit {rc}', keep_fix_base=True)
            it['tries'].pop('fixer', None)
            self.event(it, f'free fix exit {rc}; a Sonnet worker applies the findings')

    def after_worker(self, it, step, text):
        d = it['lane_dir']
        outcome, detail = worker_outcome(text)
        note_updated = it.pop('note_updated', False)
        if outcome in ('PARKED', 'FAILED'):
            self.park(it, f'{step} worker {outcome}: {detail}')
            return False
        note_only = note_updated and step == 'fixer' and outcome == 'DONE' \
            and not self.env.lane_dirty(d) and self.env.lane_head(d) == it['fix_base']
        if note_only:
            self.event(it, 'fixer: the findings were about the docs note; nothing to commit')
        elif self.env.lane_dirty(d) or self.env.lane_head(d) == it['fix_base']:
            self.park(it, f'{step} worker ended without one clean commit ({outcome or "no DONE line"})')
            return False
        it.pop('salvage_reason', None)
        return True

    def after_pickup(self, it, rc, text, res):
        if self.after_worker(it, 'pickup', text):
            it.update(built_by='a Sonnet worker', next='mustfail')
            self.event(it, 'Sonnet worker committed')

    def after_mustfail(self, it, rc, text, res):
        it['mustfail_count'] = count_findings(self.idir(it) / 'mustfail.md')
        m = re.search(r'^MUSTFAIL (.*)$', text, re.M)
        it['mustfail_stats'] = {k: int(v) for k, v in re.findall(r'\b(checked|failed_ok|exempt|unknown)=(\d+)',
                                                                  m.group(1))} if m else {}
        if rc != 0:
            it['mustfail_note'] = text.strip().splitlines()[-1][:300] if text.strip() else f'exit {rc}'
        self.event(it, f'test-must-fail check: {text.strip().splitlines()[-1][:160] if text.strip() else rc}')
        # The free review round only for a free build: its builder's session takes the one fix round.
        if not self.claude_only() and it.get('model') and it.get('built_by', '').startswith('the free agent') \
                and self.reviewer_models(it):
            it['next'] = 'freereview'
        else:
            it['next'] = 'review'

    def after_freereview(self, it, rc, text, res):
        d = it['lane_dir']
        if self.env.lane_dirty(d) or self.env.lane_head(d) != it.get('review_head', self.env.lane_head(d)):
            self.park(it, f'the free reviewer left edits or moved HEAD (it may change nothing); the lane is kept: '
                          f'{text.strip()[-200:]}')
            return
        free = self.env.runner_state(it['lane']) / f'{it["id"]}.free-review.md'
        it['free_reviewed'] = rc == 0
        it['free_findings'] = count_findings(free) if rc == 0 else 0
        m = re.search(r'\bmodel=(\S+)', text)
        if rc == 0:
            it['free_reviewer'] = m.group(1) if m else '?'
        self.event(it, f'free review: {text.strip().splitlines()[0][:160] if text.strip() else rc}')
        # The script's findings and the free reviewer's go to the builder together, for one fix round.
        blocks = [Path(p).read_text() for p in (self.idir(it) / 'mustfail.md', free)
                  if Path(p).exists() and count_findings(p) and (rc == 0 or p != free)]
        if not blocks:
            it['next'] = 'review'
            return
        combined = self.env.runner_state(it['lane']) / f'{it["id"]}.prefix-findings.md'
        combined.write_text('\n\n'.join(blocks))
        it.update(findings=str(combined), prefix_findings=str(combined), next='prefix')

    def after_prefix(self, it, rc, text, res):
        d = it['lane_dir']
        if rc == 0:
            it.update(prefixed=True, next='review')
            self.event(it, 'the builder fixed the findings found before the Opus review')
        elif self.env.lane_dirty(d) or self.env.lane_head(d) != it['fix_base']:
            it.update(next='fixer', pre_round=True, keep_fix_base=True, start_reason=f'free fix exit {rc}')
            it['tries'].pop('fixer', None)
            self.event(it, f'free fix exit {rc} with work in the tree; a Sonnet worker finishes it')
        else:
            it['next'] = 'review'
            self.event(it, f'free fix exit {rc}, nothing changed; the Opus review weighs the findings')

    def after_fixer(self, it, rc, text, res):
        if it.get('pre_round'):
            if self.after_worker(it, 'fixer', text):
                it.pop('pre_round', None)
                it.update(prefixed=True, next='review')
                self.event(it, 'Sonnet finished the fix round before the Opus review')
            return
        if self.after_worker(it, 'fixer', text):
            it['fixes'] = it.get('fixes', 0) + 1
            it['next'] = 'rereview'
            self.event(it, 'Sonnet fix committed')

    def after_resolve(self, it, rc, text, res):
        d = it['lane_dir']
        outcome, detail = worker_outcome(text)
        if self.env.rebasing(d):
            self.park(it, f'the conflict resolver stopped mid-rebase ({outcome or "no DONE line"}: {detail}); '
                          f'the lane is kept: git -C {d} rebase --abort puts it back')
        elif outcome != 'DONE' or self.env.lane_dirty(d):
            self.park(it, f'the conflict resolver could not finish ({outcome or "no DONE line"}: {detail}); '
                          f'branch lane/{it["lane"]} is kept')
        else:
            ancestor, count, base = self.env.onto_main(d, it['conflict_main'])
            if not ancestor or count != 1:
                # The recheck and the re-review cover start..HEAD: with the item spread over several commits, or not
                # rebased at all, the resolved hunks would escape both.
                self.park(it, f'the conflict resolver left {count} commit(s) on top of main'
                              f'{"" if ancestor else " and did not rebase onto the main it conflicted with"} '
                              f'(one is expected); '
                              f'branch lane/{it["lane"]} is kept')
                return
            it.update(resolves=it.get('resolves', 0) + 1, resolved=True, start=base, fix_base=base, next='recheck')
            for step in ('land', 'rereview', 'recheck'):     # the retry budgets start again after the resolution
                it['tries'][step] = 0
            self.event(it, f'conflict resolved onto {base[:9]}; checking it again')

    def after_squash(self, it, rc, text, res):
        if rc == 0:
            it['next'] = 'land'
        else:
            self.park(it, f'squash commit failed (the commit hooks?): {text.strip()[-400:]}')

    def after_land(self, it, rc, text, res):
        if rc != 0 and LAND_DIRTY_MSG in text:
            # Not a failure of the item: the owner has edits in the main checkout. Look again later, free of the
            # land try budget; the owner's files are never stashed or touched.
            first = not self.run.get('land_wait')
            since = (self.run.get('land_wait') or {}).get('since', now())
            g = self.grace_info()
            if now() - since > LAND_DIRTY_MAX_S or (g and now() >= g['deadline']):
                self.run.pop('land_wait', None)
                self.park(it, f'land failed: landing waited {fmt_dur(now() - since)} for your uncommitted changes in '
                              f'the main checkout{" and the finish time limit ran out" if g and now() >= g["deadline"] else ""}; '
                              f'branch lane/{it["lane"]} is kept: land it by hand with scripts/lane.sh land {it["lane"]}')
                return
            it['tries']['land'] = max(0, it['tries'].get('land', 1) - 1)
            it.update(next='land', wait_until=now() + LAND_DIRTY_WAIT_S)
            try:
                files = self.env.main_dirty()
            except (RuntimeError, OSError):       # e.g. git's index lock: the wait still counts, the list is empty
                files = []
            self.run['land_wait'] = {'since': since, 'files': files, 'next_try': it['wait_until']}
            if first:
                self.event(it, f'landing waits for your uncommitted changes in the main checkout '
                               f'({", ".join(files[:6]) or "see git status"}); looking again every '
                               f'{LAND_DIRTY_WAIT_S // 60} minutes')
            return
        if self.run.pop('land_wait', None):
            self.event(it, 'the main checkout is clean again; landing goes on')
        if rc == 0:
            head = self.env.main_head()
            files = self.env.changed(it['lane_dir'], f'{head}~1')    # the item is one squashed commit, rebased or not
            it.update(state='landed', commit=head, next=None,
                      ui=it.get('ui') or any(f.startswith('frontend/src/') for f in files))
            note = self.item_file(it, 'docs-note.md')
            quiet = note_says_none(Path(note).read_text()) if note else not it['ui']
            it['docs'] = 'none' if quiet and not it.get('stripped') else 'pending'
            code, out = self.env.lane_rm(it['lane'], it['lane_dir'], it['id'])
            if 'sudo' in out:
                self.run.setdefault('sudo', []).extend(l for l in out.splitlines() if 'sudo' in l)
            if code != 0:
                it['lane_rm_failed'] = out[-300:]
            self.event(it, f'LANDED {head[:9]}' + ('' if code == 0 else f' (lane rm: {out[-200:]})'))
        elif rc == 3 and not it.get('resolves'):
            # A fresh Sonnet resolver, never the builder (gone) or a free model (a wrong resolution silently
            # drops another item's change); then the checks again and a narrow Opus re-review.
            it.update(next='resolve', pre_resolve=[it['start'], self.env.lane_head(it['lane_dir'])],
                      conflict_main=self.env.main_head())
            self.event(it, f'rebase onto main conflicts; conflict resolver: {text.strip()[-200:]}')
        elif rc == 3:
            self.park(it, f'a second rebase conflict after one resolution; branch lane/{it["lane"]} kept: '
                          f'{text.strip()[-300:]}')
        elif 'checks failed on the rebased lane' in text and self.flaky_rerun(it):
            return
        elif 'checks failed on the rebased lane' in text:
            # lane.sh leaves the lane rebased; a retry would see main as an ancestor and land it unchecked.
            self.park(it, f'its checks failed after rebasing onto what landed before it; branch lane/{it["lane"]} '
                          f'is rebased and kept: {text.strip()[-300:]}')
        elif it['tries'].get('land', 0) < 2:
            it.update(next='land', wait_until=now() + LAND_RETRY_S)
            self.event(it, f'land failed ({text.strip()[-200:]}); retrying')
        else:
            self.park(it, f'land failed: {text.strip()[-300:]}')

    def flaky_rerun(self, it):
        """A red rebase where only a few Vitest files failed (everything else, tsc and ESLint included, was green): the
        suite is load-sensitive when two lanes and the docs writer share the machine, so run just those files alone
        once before parking, each on its own worker and isolated. True when the rerun was queued."""
        if it.get('reran'):
            return False
        log = self.idir(it) / f'{it["seq"]:02d}-land.log'
        files = failing_test_files(log.read_text(errors='ignore') if log.exists() else '')
        if not files or len(files) > RERUN_MAX_FILES:
            return False
        it.update(next='rerun', rerun_files=files, reran=True)
        self.event(it, f'checks red after the rebase in {len(files)} test file(s) only; running just those alone '
                       f'({", ".join(files)})')
        return True

    def after_rerun(self, it, rc, text, res):
        # Each file ran alone and isolated (VITEST_ISOLATE=1, one worker). A pass means the file is not broken by
        # itself, not that it leaks no state into its neighbours: the close's full run is the backstop for that.
        # A failure here is a real one.
        if rc == 0:
            # lane.sh land sees main as an ancestor of the rebased branch and lands it: its own checks already ran
            # (everything but these files was green, and these files just passed).
            it.update(next='land', wait_until=0)
            it['tries']['land'] = 0
            self.event(it, 'the failing test files pass when run alone (load-sensitive); landing')
        else:
            self.park(it, f'its checks failed after rebasing onto what landed before it; the failing test files '
                          f'({", ".join(it["rerun_files"])}) failed again when run alone, so it is a real break; '
                          f'branch lane/{it["lane"]} is rebased and kept: {text.strip()[-300:]}')

    # -- the morning report
    def decisions(self, sha):
        text = self.env.commit_text(sha)
        m = re.search(r'^Decisions:\s*\n(.*?)(?=^[A-Z][A-Za-z -]*:|\Z)', text, re.M | re.S)
        lines = [l.strip()[2:] for l in (m.group(1) if m else '').splitlines() if l.strip().startswith('- ')]
        return [l for l in lines if l.lower().rstrip('.') != 'none']

    def push_line(self):
        r, push, fin = self.run, self.run.get('push'), self.finishing()
        if push and push['ok']:
            return f'pushed to origin/main at `{push["head"][:9]}`'
        if push:
            return 'the push to origin/main FAILED (see Checks)'
        if r.get('phase') != 'closed':
            return 'the run is still going'
        if not self.landed():
            return 'nothing to push'
        if not r.get('full', {}).get('green'):
            return 'not pushed: the full check run was red'
        if not r.get('close_commit'):
            return 'not pushed: there is no closing commit (see Notes)'
        if fin and fin.get('no_push'):
            return 'not pushed (finish --no-push)'
        return 'not pushed yet: `scripts/night.py finish` pushes'

    def run_yourself(self, landed, parked):
        """The commands the owner has to run by hand (the script never runs sudo): cleanups, kept lanes."""
        yours = list(self.run.get('sudo', [])) + list(self.run.get('run_yourself', []))
        yours += [f'scripts/lane.sh rm {it["lane"]}   # when you are done with parked {it["id"]}: removes its lane '
                  f'(the branch stays while it has commits that are not on main)'
                  for it in parked if it.get('lane') and not it.get('lane_removed')]
        yours += [f'scripts/lane.sh rm {it["lane"]}   # landed {it["id"]}, but its lane could not be removed: '
                  f'{it["lane_rm_failed"][-120:]}' for it in landed if it.get('lane_rm_failed')]
        return yours

    def report(self):
        r, items = self.run, list(self.items.values())
        landed, parked = self.landed(), [i for i in items if i['state'] == 'parked']
        going = [i for i in items if i['state'] not in ('landed', 'parked')]
        spend = r.get('spend', {})
        total = sum(spend.values())
        out = [f'# Night run {r["id"]}', '',
               f'{len(landed)} item(s) landed, {len(parked)} parked'
               + (f', {len(going)} still queued or in flight' if going else '')
               + f'; {self.push_line()}. Claude spend ${total:.2f}.', '', '## What shipped', '']
        for it in landed:
            out.append(f'- **{it["id"]}**: {self.env.commit_text(it["commit"], "%s")} (`{it["commit"][:9]}`). Built by '
                       f'{it.get("built_by", "?")}; {it.get("reviews", 0)} Opus review round(s), '
                       f'{it.get("fixes", 0)} fix round(s); ${it.get("cost", 0):.2f} of Claude. Before Opus: '
                       f'{it.get("mustfail_count", 0)} test(s) passing without the change, '
                       f'{it.get("free_findings", 0)} free-review finding(s); Opus: {it.get("opus_findings", 0)} '
                       f'Critical/Important.' + (' Salvaged: re-queued after it was parked.' if it.get('salvaged') else ''))
        out += [] if landed else ['- Nothing.']
        out += ['', '## Parked (not shipped)', '']
        for it in parked:
            kept = it.get('lane') and not it.get('lane_removed')
            out.append(f'- **{it["id"]}**: {it["reason"]}'
                       + (f' Its lane is kept: branch `lane/{it["lane"]}` in `{it["lane_dir"]}`.' if kept else ''))
        out += [] if parked else ['- Nothing.']
        full = r.get('full')
        out += ['', '## Checks', '', '- Full check run (`scripts/verify.sh --full` on main): '
                + ('not run (nothing landed)' if not full else 'green' if full['green'] else 'RED')]
        if full and not full['green']:
            out += ['', '```text', full['tail'][-800:], '```', '']
        out.append(f'- Live UI walk: {self.walk_summary()}')
        out.append(f'- Shared docs: {self.docs_line()[len("Docs: "):]}')
        if r.get('walk') and not r['walk'].startswith('not run'):
            out += ['', '```text', r['walk'], '```']
        if r.get('push') and not r['push']['ok']:
            out += ['- The push failed:', '', '```text', r['push']['text'], '```']
        pre = sum(i.get('mustfail_count', 0) + i.get('free_findings', 0) for i in items)
        fixed = sum(i.get('mustfail_count', 0) + i.get('free_findings', 0) for i in items if i.get('prefixed'))
        out += ['', '## Review rounds', '',
                f'- Found before the Opus review (script check and free review): {pre}, of which {fixed} in items the '
                f'builder fixed before Opus. Found by Opus: {sum(i.get("opus_findings", 0) for i in items)} '
                f'Critical/Important in {sum(i.get("reviews", 0) for i in items)} review(s).',
                '- Free reviewers: ' + (', '.join(sorted({f'`{i["free_reviewer"]}`' for i in items
                                                         if i.get('free_reviewer')})) or 'none ran')]
        rules, cands = r.get('rules'), self.candidates()
        out += ['', '## Rule feedback', '']
        if not cands:
            out.append('- No review reported a rule candidate.')
        else:
            out += [f'- {i}: {c}' for i, c in cands]
            if rules and rules.get('committed'):
                out.append(f'- Added to the recurring-mistakes list and the checklist in `{rules["commit"][:9]}`.')
            elif rules:
                out.append(f'- Not committed ({rules["why"]})'
                           + (f'; the proposed change is in `{rules["proposed"]}`.' if rules.get('proposed') else '.'))
            else:
                out.append('- Not written: ' + ('nothing landed, so the close sequence did not run it.'
                                                 if not self.landed() else 'the rule-feedback run changed nothing.'))
        out += ['', '## Claude spend by role', '', '| Role | USD |', '| :--- | ---: |']
        out += [f'| {k} | {v:.2f} |' for k, v in sorted(spend.items())] + [f'| **Total** | **{total:.2f}** |']
        out += ['', '## Free models', '']
        models = []
        for it in items:
            if it.get('model'):
                models.append(f'- {it["id"]}: built by `{it["model"]}`'
                              + ('' if it['state'] == 'landed' else f', then {it["state"]}'))
            elif it.get('tries', {}).get('build'):
                models.append(f'- {it["id"]}: the free agent did not finish it; '
                              f'{"a Sonnet worker took over" if it.get("built_by") else "nobody finished it"}')
        out += models or ['- No item went through the free agent.']
        peak = r.get('peak', {})
        out += ['', '## Machine', '', f'- Most lanes at once: {peak.get("max_lanes", 0)} (limit '
                f'{r["settings"]["lanes"]}). Lowest free memory seen: {peak.get("min_avail_mb", "?")} MB.',
                f'- {openrouter_line(openrouter_requests_today())}']
        pauses = self.pauses()
        out += ['', '## Usage-limit pauses', '']
        if pauses:
            end = r.get('closed_at') or now()
            out.append(f'- Claude steps were paused {len(pauses)} time(s), {fmt_dur(self.paused_seconds(now()))} in total '
                       f'of a {fmt_dur(end - r["created"])} run. Free and mechanical steps kept going.')
            out += [f'- {hhmm(p["from"])} to {hhmm(p["until"])} ({fmt_dur(min(p["until"], end) - p["from"])})'
                    + (f', first hit by {p["by"]}' if p.get('by') else '') for p in pauses]
        else:
            out.append('- Claude was never paused by a usage limit.')
        decided = [f'- {it["id"]}: {d}' for it in landed for d in self.decisions(it['commit'])]
        out += ['', '## Decisions made without asking', ''] + (decided or ['- None recorded.'])
        if r.get('notes'):
            out += ['', '## Notes', ''] + [f'- {n}' for n in r['notes']]
        yours = self.run_yourself(landed, parked)
        out += ['', '## Run these yourself', ''] + (['```bash'] + yours + ['```'] if yours else ['Nothing.'])
        return '\n'.join(out) + '\n'

    # -- status and the terminal views
    def pauses(self):
        """The usage-limit pauses so far: [{'from', 'until', 'by'}], merged. From run.json; a run recorded before
        pauses were kept there gets them from the 'hit the usage limit' lines of events.log."""
        raw = self.run.get('pauses')
        if raw is None:
            raw = derive_pauses(tail(self.dir / 'events.log', 10 ** 7), self.run.get('created', 0))
        return [{'from': a, 'until': b, 'by': by} for a, b, by in
                merge_intervals([(p['from'], p['until'], p.get('by')) for p in raw])]

    def paused_seconds(self, t):
        """Seconds Claude steps were held back up to now (or the close, when the run has closed)."""
        end = self.run.get('closed_at') or t
        return sum(max(0.0, min(p['until'], end) - p['from']) for p in self.pauses())

    def phase_label(self):
        phase = self.run.get('phase', 'running')
        if (self.dir / 'STOP').exists() and phase != 'closed':
            return 'stopping'
        if phase == 'running' and self.finishing():
            return 'finishing'
        return phase

    def close_left(self, medians):
        """Seconds the close sequence still needs (docs, full run, UI walk, closing commit, graphify)."""
        done = (self.run.get('close') or {}).get('done', [])
        want = [s for s in CLOSE_ORDER if s not in done and (s != 'docs' or self.docs_pending())
                and (s != 'walk' or self.to_walk())]
        return sum(medians.get(s, 60) for s in want)

    def snapshot(self, medians=None, openrouter=Ellipsis, t=None):
        """Everything the status views show, as plain data (status --json prints it). `medians` and `openrouter`
        can be passed in so a redrawn view does not recompute them every few seconds (ViewCache)."""
        t = t or now()
        medians = medians or step_medians(self.dir.parent)
        openrouter = openrouter_requests_today() if openrouter is Ellipsis else openrouter
        by = {s: [i for i in self.items.values() if i['state'] == s] for s in ('landed', 'active', 'queued', 'parked')}
        paused = self.paused(t)
        closed = self.run.get('phase') == 'closed'
        grace = self.grace_info(medians) if not closed and by['active'] else None
        rows, busy = [], []
        for it in by['active']:
            pos = item_position(it)
            if pos is None:
                continue
            step, x, y, after = pos
            r = it.get('running')
            progress = self.env.progress(it['lane'], it['id']) if r and step == 'build' else None
            left = step_left(it, medians, t, progress)
            remaining = left + sum(medians.get(s, 60) for s in after)
            busy.append(remaining)
            held = bool(not r and step in CLAUDE and paused)
            note = ''
            if r and step in ('build', 'fix', 'prefix', 'freereview') and it.get('model'):
                note = short_model(it['model'])
                if step == 'build' and progress and progress[1]:
                    note += f', {progress[0]}/{progress[1]} tasks'
            elif r and step in CLAUDE:
                note = CLAUDE[step][0].capitalize()
            elif held:
                note = 'waits for the usage limit to reset'
            elif not r and it.get('wait_until', 0) > t:
                note = f'retries at {hhmm(it["wait_until"])}'
            elif not r and step in CLAUDE and self.claude_running() >= self.claude_max():
                note = 'waits for a free Claude slot'
            if grace and step in GRACE_STEPS and t < grace['deadline']:
                note = (note + ' · ' if note else '') + f'stops at ~{hhmm(grace["deadline"])}'
            rows.append({'id': it['id'], 'step': step, 'x': x, 'y': y, 'eta_s': None if held else left,
                         'lands_at': t + remaining + (self.run['pause_until'] - t if held else 0) if not closed else None,
                         'note': note, 'waiting': not r, 'paused': held, 'remaining_s': remaining})
        for job in self.jobs():
            r = job.get('running')
            if r:
                rows.append({'id': {'_close': 'closing the run', '_docs': 'docs writer'}.get(job['id'], job['id']),
                             'step': r['step'], 'x': 0, 'y': 0, 'eta_s': max(30, medians.get(r['step'], 60) - (t - r['started'])),
                             'lands_at': None, 'note': '', 'waiting': False, 'paused': False, 'remaining_s': 0})
        finishing = bool(self.finishing()) or (self.dir / 'STOP').exists()
        queued = [] if finishing else [queued_cost(it, medians, (self.idir(it) / 'plan.md').exists())
                                       for it in by['queued']]
        done_by = None
        if not closed:
            peak_lanes = self.run.get('peak', {}).get('max_lanes', 0)       # memory and load may keep it below the ceiling
            lanes = min(self.run['settings']['lanes'], peak_lanes) if peak_lanes else self.run['settings']['lanes']
            work = spread_over_lanes(busy, queued, lanes)
            if self.run.get('phase') == 'closing':
                work = 0.0
            pause_left = max(0.0, self.run.get('pause_until', 0) - t)
            if work or self.run.get('phase') == 'closing' or by['active']:
                done_by = t + work + (pause_left if work else 0) + self.close_left(medians)
        spend = self.run.get('spend', {})
        total = sum(spend.values())
        mem = mem_avail_mb()
        peak = self.run.get('peak', {})
        events = tail(self.dir / 'events.log', 4000).splitlines()[-EVENT_LINES:]
        pauses = self.pauses()
        for i in rows:                      # a lands-at beyond the run's own end makes no sense: cap it
            if done_by and i['lands_at']:
                i['lands_at'] = min(i['lands_at'], done_by)
        return {
            'id': self.run['id'], 'now': t, 'phase': self.run.get('phase', 'running'), 'label': self.phase_label(),
            'created': self.run.get('created'), 'closed_at': self.run.get('closed_at'),
            'elapsed_s': (self.run.get('closed_at') or t) - self.run.get('created', t),
            'loop_alive': loop_alive(self.dir), 'heartbeat': self.run.get('heartbeat'),
            'lanes_in_use': len(self.lanes_in_use()), 'lanes_max': self.run['settings']['lanes'],
            'claude_max': self.claude_max(), 'claude_only': self.claude_only(),
            'counts': {'shipped': len(by['landed']), 'in_progress': len(by['active']), 'queued': len(by['queued']),
                       'parked': len(by['parked'])},
            'shipped_items': [i['id'] for i in by['landed']],
            'parked_items': [{'id': i['id'], 'reason': i.get('reason', '')} for i in by['parked']],
            'items': rows,
            'grace': {k: grace[k] for k in ('deadline', 'minutes', 'source', 'finish_at')}
                     | {'expired': t >= grace['deadline'], 'cut': list(grace['cut'])} if grace else None,
            'pause': {'until': self.run['pause_until']} if paused else None,
            'hold': ({**self.run['hold'], 'queued': len(self.startable(t))} if self.run.get('hold') else None),
            'land_wait': self.run.get('land_wait'),
            'pauses': pauses, 'paused_total_s': self.paused_seconds(t),
            'machine': {'mem_free_mb': mem, 'mem_low_mb': peak.get('min_avail_mb'), 'load': load5(),
                        'cores': os.cpu_count() or 1},
            'spend': {'total': total, 'by_role': dict(spend),
                      'per_shipped': total / len(by['landed']) if by['landed'] else None},
            'openrouter': openrouter,
            'eta': {'done_by': done_by, 'estimate': True,
                    'basis': 'median step durations of the runs under the night root, built-in defaults for a '
                             'step kind with fewer than %d recorded' % MIN_SAMPLES},
            'events': events,
        }

    def status_lines(self, style=None, width=None, **cache):
        return render_status(self.snapshot(**cache), style or Style(False), width or term_size()[0])

    def status(self):
        """The plain-text status view for one snapshot (what `status` prints without colour)."""
        return '\n'.join(self.status_lines())

    def terminal_report(self, style=None, width=None):
        """The morning report as a readable terminal summary: headline counts and spend, one line per shipped item,
        parked items grouped by reason, the usage-limit pauses, the checks, what to run yourself. REPORT.md has the
        whole story and is named at the end."""
        style, width = style or Style(False), width or term_size()[0]
        r, t = self.run, now()
        items = list(self.items.values())
        landed, parked = self.landed(), [i for i in items if i['state'] == 'parked']
        going = [i for i in items if i['state'] not in ('landed', 'parked')]
        spend = r.get('spend', {})
        total = sum(spend.values())
        closed = r.get('phase') == 'closed'
        out = [style.bold(trunc(f'Night run {r["id"]} · ' + (f'closed {hhmm(r["closed_at"])}, ran '
                                                              f'{fmt_dur(r["closed_at"] - r["created"])}' if closed
                                                              else f'still going, {fmt_dur(t - r["created"])} so far'), width))]
        out.append(style.green(f'Shipped {len(landed)}') + f'   ' + (style.red(f'Parked {len(parked)}') if parked else 'Parked 0')
                   + (f'   Still queued or in flight {len(going)}' if going else '')
                   + f'   Claude spend ${total:.2f}'
                   + (f' (${total / len(landed):.2f} per shipped item)' if landed else ''))
        out.append(trunc((lambda text: text[:1].upper() + text[1:])(self.push_line().replace('`', '')) + '.', width))

        def section(title, lines, tone=None):
            out.extend(['', style.bold(title)] + [('  ' + (getattr(style, tone)(l) if tone else l)) for l in lines])

        idw = min(max([len(i['id']) for i in landed] + [8]), max(12, width // 3))
        rows = []
        for it in landed:
            subject = clean_text(self.env.commit_text(it['commit'], '%s'))
            tail_ = f' ({it["commit"][:8]}, ${it.get("cost", 0):.2f})'
            rows.append(trunc(it['id'], idw).ljust(idw) + '  ' + trunc(subject, max(10, width - idw - 6 - len(tail_))) + tail_)
        section(f'SHIPPED ({len(landed)})', rows or ['nothing'], None)
        groups = {}
        for it in parked:
            groups.setdefault(park_group(it.get('reason')), []).append(it)
        lines = []
        for label, members in groups.items():
            lines.append(f'{label} ({len(members)})')
            reasons = [short_reason(i.get('reason'), max(10, width - idw - 8)) for i in members]
            same = len(members) > 1 and len(set(reasons)) == 1
            if same and label in LABEL_IS_REASON:        # the label already says it
                lines += [f'  {trunc(i["id"], idw)}' for i in members]
            elif same:                                   # one reason for all: said once
                lines += [f'  {reasons[0]}'] + [f'  {trunc(i["id"], idw)}' for i in members]
            else:
                lines += [f'  {trunc(i["id"], idw).ljust(idw)}  {why}' for i, why in zip(members, reasons)]
        section(f'PARKED ({len(parked)})', lines or ['nothing'], 'red' if parked else None)
        pauses = self.pauses()
        if pauses:
            paused = self.paused_seconds(t)
            span = (r.get('closed_at') or t) - r['created']
            lines = [f'{len(pauses)} pause{"s" if len(pauses) != 1 else ""}, {fmt_dur(paused)} paused in total '
                     f'({round(100 * paused / span) if span else 0}% of the run). Claude steps waited; free steps went on.']
            lines += [f'{hhmm(p["from"])} to {hhmm(p["until"])} ({fmt_dur(min(p["until"], r.get("closed_at") or t) - p["from"])})'
                      + (f', first hit by {p["by"]}' if p.get('by') else '') for p in pauses]
            section('USAGE LIMIT PAUSES', [trunc(l, width - 2) for l in lines], 'yellow')
        else:
            section('USAGE LIMIT PAUSES', ['none'])
        full = r.get('full')
        checks = ['Full check run: ' + ('not run' if not full else 'green' if full['green'] else 'RED'),
                  'Live UI walk: ' + self.walk_summary().split('\n')[0],
                  'Shared docs: ' + self.docs_line()[len('Docs: '):]]
        if r.get('push') and not r['push']['ok']:
            checks.append('The push failed: ' + clean_text(r['push']['text'])[-200:])
        section('CHECKS', [trunc(l, width - 2) for l in checks])
        if r.get('notes'):
            section('NOTES', [trunc(clean_text(n), width - 2) for n in r['notes']])
        yours = self.run_yourself(landed, parked)
        out += ['', style.bold('RUN THESE YOURSELF')] + (['  ' + y for y in yours] if yours else ['  Nothing.'])
        decided = sum(len(self.decisions(it['commit'])) for it in landed)
        out += ['', trunc(f'Decisions made without asking: {decided} (listed in REPORT.md).', width)]
        report = self.dir / 'REPORT.md'
        out.append(trunc(f'Full report: {report}' if report.exists() else
                         'REPORT.md is written when the run closes; scripts/night.py status --report --raw builds it now.',
                         10 ** 6))
        return '\n'.join(out)


# ---- commands ------------------------------------------------------------------------------------------------

def git_common():
    p = subprocess.run(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], capture_output=True,
                       text=True)
    if p.returncode != 0:
        raise SystemExit('night: not inside a git repository')
    return Path(p.stdout.strip())


def night_root():
    return Path(os.environ['NIGHT_DIR']) if os.environ.get('NIGHT_DIR') else git_common() / 'night'


def run_dir(args):
    root = night_root()
    rid = getattr(args, 'run', None)
    if not rid and (root / 'current').exists():
        rid = (root / 'current').read_text().strip()
    if not rid or not (root / rid / 'run.json').exists():
        raise SystemExit('night: no run found (scripts/night.py start <queue>)')
    return root / rid


def loop_alive(d):
    try:
        with open(Path(d) / 'loop.lock', 'a') as f:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(f, fcntl.LOCK_UN)
            return False
    except BlockingIOError:
        return True


def spawn_loop(d):
    log = open(Path(d) / 'loop.log', 'a')
    subprocess.Popen([sys.executable, str(SCRIPT), '_loop', str(d)], stdin=subprocess.DEVNULL, stdout=log,
                     stderr=subprocess.STDOUT, start_new_session=True, cwd=load(Path(d) / 'run.json')['main_root'])


def cmd_loop(d):
    d = Path(d)
    lock = open(d / 'loop.lock', 'a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print('night: the loop is already running')
        return
    (d / 'loop.pid').write_text(str(os.getpid()))
    print(f'{hhmm(now())} loop started (pid {os.getpid()})', flush=True)
    while True:
        try:
            done = Night(d).tick()
        except Exception as e:      # a bug in one tick must not end the night: log it and try again next tick
            print(f'{hhmm(now())} tick failed: {e!r}', flush=True)
            done = False
        if done:
            break
        time.sleep(TICK)
    print(f'{hhmm(now())} loop ended', flush=True)


def preflight(root, env_check=True):
    """Checks before a run takes the main checkout. Returns notes for the run record; exits on a hard failure."""
    def sh(*cmd, check=True):
        p = subprocess.run(cmd, cwd=root, capture_output=True, text=True)
        if check and p.returncode != 0:
            raise SystemExit(f'night: {" ".join(cmd)} failed:\n{(p.stdout + p.stderr).strip()[-800:]}')
        return p
    notes = {}
    branch = sh('git', 'rev-parse', '--abbrev-ref', 'HEAD').stdout.strip()
    if branch != 'main':
        raise SystemExit(f'night: the main checkout is on {branch}; lanes land on main, so switch to main first')
    if sh('docker', 'inspect', '-f', '{{.State.Health.Status}}', 'api-workspace-mysql', check=False).stdout.strip() \
            != 'healthy':
        sh('docker', 'compose', 'up', '-d')
        notes['stack_started'] = True
        for _ in range(60):
            if sh('docker', 'inspect', '-f', '{{.State.Health.Status}}', 'api-workspace-mysql',
                  check=False).stdout.strip() == 'healthy':
                break
            time.sleep(5)
    if env_check:
        try:
            sh('scripts/lane.sh', 'doctor')
            idle = sh('scripts/free-agent-run.sh', '--ensure-idle', check=False).stdout
            if 'IDLE' not in idle:
                raise SystemExit(f'night: OpenCode is not idle (close any OpenCode window):\n{idle.strip()[-400:]}')
        except SystemExit:
            if notes.get('stack_started'):       # stop what we started: no run is going to use it
                sh('docker', 'compose', 'stop', check=False)
            raise
    attrs = Path(sh('git', 'rev-parse', '--path-format=absolute', '--git-common-dir').stdout.strip()) / 'info' / 'attributes'
    have = attrs.read_text() if attrs.exists() else ''
    add = [f'{p} merge=union' for p in ('docs/product/features.md', 'docs/product/feedback.md',
                                        'docs/stale-screenshots.md') if f'{p} merge=union' not in have]
    if add:
        attrs.parent.mkdir(parents=True, exist_ok=True)
        attrs.write_text(have + ('' if not have or have.endswith('\n') else '\n') + '\n'.join(add) + '\n')
    return notes


def stash_owner_work(root, rid):
    """Keep the owner's uncommitted work out of the way for the whole run (landing needs a clean main checkout)."""
    def git(*a):
        return subprocess.run(['git', *a], cwd=root, capture_output=True, text=True)
    dirty = [l for l in git('status', '--porcelain').stdout.splitlines() if not l.endswith('.claude/settings.local.json')]
    if not dirty:
        return None
    msg = f'night keep {rid}'
    # An exclude pathspec that names an ignored file makes `stash push -u` fail after saving the stash, leaving
    # the untracked files staged; an ignored file is never stashed anyway, so exclude it only when it isn't ignored.
    keep_out = [] if git('check-ignore', '-q', '.claude/settings.local.json').returncode == 0 \
        else [':!.claude/settings.local.json']
    p = git('stash', 'push', '-u', '-m', msg, '--', '.', *keep_out)
    if p.returncode != 0:
        left = any(l.endswith(msg) for l in git('stash', 'list', '--format=%gs').stdout.splitlines())
        raise SystemExit(f'night: could not stash the uncommitted work in the main checkout:\n{p.stderr.strip()}'
                         + (f'\nnight: git saved a copy as "{msg}" before failing; your files are still in place '
                            f'(check `git status`: your changes may now be staged)' if left else ''))
    h = next((l.split()[0] for l in git('stash', 'list', '--format=%H %gs').stdout.splitlines() if l.endswith(msg)), None)
    return {'hash': h, 'message': msg, 'files': len(dirty)}


def write_item(d, i):
    """The state folder of one queued item."""
    (d / 'items' / i['id']).mkdir()
    if i.get('plan_text'):
        (d / 'items' / i['id'] / 'plan.md').write_text(i['plan_text'])
    header = plan_header(i['plan_text']) if i.get('plan_text') else None
    save(d / 'items' / i['id'] / 'item.json', {
        'id': i['id'], 'statement': i.get('statement', ''), 'keep': i.get('keep', False),
        'after': i.get('after', []), **{k: i[k] for k in ('from', 'from_diff') if i.get(k)},
        'state': 'queued', 'next': None, 'running': None, 'tries': {},
        'touches': header[1] if header else [], 'ui': header[2] if header else False})


def queue_items(args_items):
    """The items of a queue file, or of ids given on the command line."""
    if len(args_items) == 1 and Path(args_items[0]).is_file():
        return parse_queue(Path(args_items[0]).read_text().splitlines())
    return parse_queue(args_items)


def load_plans(main_root, items):
    for i in items:
        p = main_root / 'docs' / 'plans' / f'{i["id"]}.md'
        if p.exists():
            i['plan_text'] = p.read_text()
            if not plan_header(i['plan_text']):
                raise SystemExit(f'night: {p} has no "Planned against:" or "Touches:" line')


def create_run(root, rid, items, lanes, fake=False, main_root=None, common=None, extra=None):
    d = root / rid
    (d / 'items').mkdir(parents=True)
    run = {'id': rid, 'dir': str(d), 'created': now(), 'fake': fake, 'main_root': str(main_root or root),
           'common': str(common or root), 'settings': {'lanes': lanes}, 'items': [i['id'] for i in items],
           'spend': {}, 'pause_until': 0, **(extra or {})}
    for i in items:
        write_item(d, i)
    save(d / 'run.json', run)
    (root / 'current').write_text(rid)
    return d


def claude_settings(settings, only, most):
    """Apply --claude-only / --claude-max (None: leave as it is) to a run's settings."""
    if only is not None:
        settings['claude_only'] = only
    if most is not None:
        settings['claude_max'] = max(1, min(CLAUDE_MAX_LIMIT, most))


def cmd_claude(args):
    """Change which models a stopped, still open run uses and how many Claude runs it allows. It does not start the
    loop; resume, add and salvage follow what is recorded here."""
    d = run_dir(args)
    if loop_alive(d):
        raise SystemExit(f'night: the loop of run {d.name} is running: scripts/night.py stop, wait until status says '
                         f'the loop is not running, then change the Claude settings')
    run = load(d / 'run.json')
    if run.get('phase') == 'closed':
        raise SystemExit(f'night: run {d.name} is closed; start --claude-only / --claude-max sets them for a new run')
    claude_settings(run['settings'], args.only, args.max)
    if run['settings'].get('claude_only'):
        # Nothing waits for a free model any more.
        run.pop('free_wait_until', None)
        for i in run['items']:
            path = d / 'items' / i / 'item.json'
            item = load(path)
            if item and item.get('next') == 'build' and item.pop('wait_until', None):
                save(path, item)
    save(d / 'run.json', run)
    print(f'night: run {d.name}: {"Claude only (no free models)" if run["settings"].get("claude_only") else "free models and Claude"}'
          f', at most {run["settings"].get("claude_max", CLAUDE_MAX)} Claude run(s) at once; resume, add or salvage '
          f'starts it.')


def cmd_start(args):
    root = night_root()
    root.mkdir(parents=True, exist_ok=True)
    if (root / 'current').exists():
        prev = root / (root / 'current').read_text().strip()
        if (prev / 'run.json').exists() and load(prev / 'run.json').get('phase') != 'closed':
            raise SystemExit(f'night: run {prev.name} is still open: scripts/night.py status, then resume or finish it')
    items = queue_items(args.items)
    lanes = max(1, min(MAX_LANES, args.lanes))
    rid = time.strftime('%Y%m%d-%H%M%S')
    if FAKE:
        d = create_run(root, rid, items, lanes, fake=True, extra={'phase': 'running'})
    else:
        common = git_common()
        main_root = common.parent
        load_plans(main_root, items)
        notes = preflight(main_root)
        try:
            stash = stash_owner_work(main_root, rid)
        except SystemExit:
            if notes.get('stack_started'):
                subprocess.run(['docker', 'compose', 'stop'], cwd=main_root, capture_output=True)
            raise
        (common / 'free-agent' / 'bad-models').unlink(missing_ok=True)   # every model gets a fresh chance
        head = subprocess.run(['git', 'rev-parse', 'main'], cwd=main_root, capture_output=True, text=True).stdout.strip()
        d = create_run(root, rid, items, lanes, main_root=main_root, common=common,
                       extra={'phase': 'running', 'start_head': head, 'stash': stash, **notes})
    run = load(d / 'run.json')
    claude_settings(run['settings'], args.claude_only or None, args.claude_max)
    save(d / 'run.json', run)
    spawn_loop(d)
    run = load(d / 'run.json')
    print(f'night: run {run["id"]} started with {len(items)} item(s), up to {lanes} lane(s).')
    if run.get('stash'):
        print(f'night: your uncommitted work ({run["stash"]["files"]} file(s)) is stashed as '
              f'"{run["stash"]["message"]}" until the run closes.')
    print(f'night: state in {d}; scripts/night.py status shows progress.')


def uncommitted(run):
    """Tracked files with uncommitted changes in the main checkout (a land waits on them)."""
    if run.get('fake'):
        return []
    p = subprocess.run(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=run['main_root'],
                       capture_output=True, text=True, check=True)
    return [line[3:] for line in p.stdout.splitlines()]


def items_to_add(d, run, args_items):
    """The parsed items `add` may queue; SystemExit with the reason otherwise."""
    if run.get('phase') != 'running' or run.get('close') or (d / 'FINISH').exists():
        raise SystemExit(f'night: run {d.name} is finishing or closed; start a new run for these items once it has closed')
    items = queue_items(args_items)
    if not items:
        raise SystemExit('night: name the items to add (a queue file, or item ids)')
    twice = [i['id'] for i in items if i['id'] in run['items']]
    if twice:
        raise SystemExit(f'night: already in run {d.name}: {", ".join(twice)}')
    parked = {x for x in run['items'] if load(d / 'items' / x / 'item.json')['state'] == 'parked'}
    for i in items:
        if parked & set(i.get('after', [])):
            raise SystemExit(f'night: {i["id"]} waits for a parked item ({", ".join(sorted(parked & set(i["after"])))}); '
                             f'it would be parked at once and could not be added again')
    dirty = uncommitted(run)
    if dirty:
        raise SystemExit(f'night: commit these first, a land waits while they are uncommitted and new lanes cannot '
                         f'see them: {", ".join(dirty[:5])}')
    if not run.get('fake'):
        load_plans(Path(run['main_root']), items)
    return items


def cmd_add(args):
    """Queue more items into a stopped, still open run (at the end, or ahead of --before), then start its loop again.
    Queue order is start order, so --before is how an urgent item jumps the queue."""
    d = run_dir(args)
    if loop_alive(d):
        raise SystemExit(f'night: the loop of run {d.name} is running: scripts/night.py stop, wait until status says '
                         f'the loop is not running, then add (the loop rewrites the state files every tick)')
    run = load(d / 'run.json')
    try:
        items = items_to_add(d, run, args.items)
        if args.before and args.before not in run['items']:
            raise SystemExit(f'night: --before {args.before} is not in run {d.name}')
    except SystemExit as e:
        raise SystemExit(f'{e}\nnight: nothing was added. If you stopped the run for this, scripts/night.py resume '
                         f'continues it.')
    for i in items:
        write_item(d, i)
    at = run['items'].index(args.before) if args.before else len(run['items'])
    run['items'][at:at] = [i['id'] for i in items]
    save(d / 'run.json', run)
    if args.no_start:
        print(f'night: added {len(items)} item(s) to run {d.name} ({len(run["items"])} in all); the loop is not started.')
        return
    try:
        restart_loop(d)
    except SystemExit as e:
        raise SystemExit(f'{e}\nnight: the items ARE queued; fix that, then scripts/night.py resume.')
    print(f'night: added {len(items)} item(s) to run {d.name} ({len(run["items"])} in all); the loop is running again.')


def cmd_lanes(args):
    """Change the most lanes of a stopped, still open run. It does not start the loop."""
    d = run_dir(args)
    if loop_alive(d):
        raise SystemExit(f'night: the loop of run {d.name} is running: scripts/night.py stop, wait until status says '
                         f'the loop is not running, then set the lanes')
    run = load(d / 'run.json')
    if run.get('phase') == 'closed':
        raise SystemExit(f'night: run {d.name} is closed; start --lanes sets the lanes of a new run')
    run['settings']['lanes'] = max(1, min(MAX_LANES, args.count))
    save(d / 'run.json', run)
    print(f'night: run {d.name} now uses up to {run["settings"]["lanes"]} lane(s); resume, add or salvage starts it.')


def cmd_status(args):
    n = Night(run_dir(args))
    out = sys.stdout
    style, width = style_for(out), term_size()[0]
    if args.json:
        print(json.dumps(n.snapshot(), indent=1, default=str))
    elif args.report and args.raw:
        print((n.dir / 'REPORT.md').read_text() if (n.dir / 'REPORT.md').exists() else n.report())
    elif args.report:
        print(n.terminal_report(style, width))
    else:
        print('\n'.join(n.status_lines(style, width)))


def wait_for_docker(root, limit=DOCKER_WAIT_S):
    """After a boot Docker may not be up yet when the resume service fires: wait for it, so the stack start and the
    first lane cuts don't fail and park items."""
    end, told = time.time() + limit, False
    while subprocess.run(['docker', 'info'], cwd=root, capture_output=True).returncode != 0:
        if time.time() > end:
            raise SystemExit(f'night: Docker is not up after {limit // 60} minutes; start it, then run '
                             f'scripts/night.py resume')
        if not told:
            print('night: waiting for Docker to come up', flush=True)
            told = True
        time.sleep(10)


def restart_loop(d):
    """Start the loop again (after a shutdown, a crash or a stop), with the stack up."""
    run = load(d / 'run.json')
    (d / 'STOP').unlink(missing_ok=True)
    if not run.get('fake'):
        wait_for_docker(Path(run['main_root']))
        notes = preflight(Path(run['main_root']), env_check=False)
        if notes.get('stack_started'):
            run['stack_started'] = True
            save(d / 'run.json', run)
    spawn_loop(d)


def interrupted_run(root):
    """The latest run's folder when it was cut off (not closed, loop gone) and the owner did not stop it; else None."""
    if not (root / 'current').exists():
        return None
    d = root / (root / 'current').read_text().strip()
    if not (d / 'run.json').exists() or load(d / 'run.json').get('phase') == 'closed':
        return None
    return None if loop_alive(d) or (d / 'STOP').exists() else d


UNIT_NAME = 'night-resume.service'


def unit_path():
    return Path(os.environ.get('NIGHT_UNIT_DIR') or Path.home() / '.config' / 'systemd' / 'user') / UNIT_NAME


def unit_text(repo):
    # KillMode=process: the resumed loop lives on after this one-shot command ends. PATH is the installing shell's,
    # because the user manager's own PATH may lack ~/.local/bin (claude) and the like.
    return (f'[Unit]\nDescription=Resume an interrupted overnight run (scripts/night.py)\n\n'
            f'[Service]\nType=oneshot\nKillMode=process\nTimeoutStartSec={DOCKER_WAIT_S + 300}\n'
            f'WorkingDirectory={repo}\nEnvironment="PATH={os.environ.get("PATH", "/usr/bin:/bin").replace("%", "%%")}"\n'
            f'ExecStart={repo}/scripts/night.py resume --if-interrupted\n\n[Install]\nWantedBy=default.target\n')


def systemctl(*args):
    return subprocess.run(['systemctl', '--user', *args], capture_output=True, text=True)


def cmd_autoresume(args):
    """`night.py autoresume install|remove|status`: a systemd user unit that resumes an interrupted run at login."""
    path = unit_path()
    if args.action == 'install':
        repo = git_common().parent
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(unit_text(repo))
        for step in (('daemon-reload',), ('enable', UNIT_NAME)):
            p = systemctl(*step)
            if p.returncode != 0:
                raise SystemExit(f'night: systemctl --user {" ".join(step)} failed: {(p.stdout + p.stderr).strip()}')
        print(f'night: {path} installed and enabled: after a login, an interrupted run resumes by itself '
              f'(a run you stopped stays stopped).')
    elif args.action == 'remove':
        if path.exists():
            systemctl('disable', UNIT_NAME)
            path.unlink()
            systemctl('daemon-reload')
        print(f'night: {UNIT_NAME} removed.')
    else:
        state = systemctl('is-enabled', UNIT_NAME).stdout.strip() if path.exists() else 'not installed'
        print(f'night: {UNIT_NAME}: {state} ({path})')


def cmd_resume(args):
    if args.if_interrupted:
        d = interrupted_run(night_root())
        if d:
            restart_loop(d)
            print(f'night: run {d.name} was interrupted and is resumed.')
        return
    d = run_dir(args)
    if loop_alive(d):
        print(f'night: run {d.name} is already running.\n{Night(d).status()}')
        return
    if load(d / 'run.json').get('phase') == 'closed':
        print(f'night: run {d.name} is closed. scripts/night.py status --report shows its report.')
        return
    restart_loop(d)
    print(f'night: run {d.name} resumed. Steps that died while it was down restart on the next tick.')


def grace_minutes(args):
    """The owner's time limit for work in flight after `finish`, in minutes: --grace, else NIGHT_FINISH_GRACE_MIN,
    else None (the run decides from its recorded step times). 0 turns the limit off."""
    given = args.grace if args.grace is not None else os.environ.get('NIGHT_FINISH_GRACE_MIN')
    try:
        return None if given in (None, '') else max(0, int(given))
    except ValueError:
        raise SystemExit(f'night: the time limit must be a whole number of minutes, not {given!r}')


def cmd_finish(args):
    """The owner's "finish only what you started": no new item, in-flight items end their rounds, then the full
    run, the UI walk, the closing commit, the push (when the full run is green) and the report."""
    d = run_dir(args)
    if load(d / 'run.json').get('phase') == 'closed':
        # Closed on its own (the queue ran out) without the owner's finish: the push is still owed.
        n = Night(d)
        push, sha = n.run.get('push'), n.run.get('close_commit')
        if not args.no_push and sha and n.run.get('full', {}).get('green') and not (push and push['ok']):
            if n.env.main_head() != sha:
                n.run['push'] = {'ok': False, 'head': sha, 'text': (
                    f'not pushed: local main moved past the checked closing commit {sha[:9]} since the run closed. '
                    f'Push only what was checked: git push origin {sha[:9]}:refs/heads/main, or run the full '
                    f'check run on the new main first.')}
            else:
                code, out = n.env.push(sha)
                n.run['push'] = {'ok': code == 0, 'head': sha, 'text': out[-500:]}
        save(d / 'FINISH', {'no_push': args.no_push, 'at': now(), 'grace_min': grace_minutes(args)})
        n.save()
        (d / 'REPORT.md').write_text(n.report())
        print(n.terminal_report(style_for(sys.stdout), term_size()[0]))
        return
    grace = grace_minutes(args)
    save(d / 'FINISH', {'no_push': args.no_push, 'at': now(), 'grace_min': grace})
    if not loop_alive(d):
        restart_loop(d)
    print(f'night: run {d.name} is finishing: no new item starts, items in flight finish their rounds'
          + ('' if grace == 0 else f' (work still running {"after " + str(grace) + " minutes" if grace else "after a limit "
             "taken from the recorded step times (20 to 45 minutes)"} is stopped and parked with its lane kept)')
          + f', then the full check run, the UI walk, the closing commit{"" if args.no_push else ", the push"} '
            f'and the report.', flush=True)
    if args.no_wait:
        print('night: scripts/night.py status --report shows the report once it is written.')
        return
    wait_until_closed(d)


def nap(seconds):
    time.sleep(seconds)


def view_interval(tty):
    """Seconds between redraws: every 5 on a terminal, every 60 as one compact line elsewhere (NIGHT_WATCH_INTERVAL
    or NIGHT_FINISH_POLL overrides, for the tests)."""
    given = os.environ.get('NIGHT_WATCH_INTERVAL') or os.environ.get('NIGHT_FINISH_POLL')
    return float(given) if given else (5.0 if tty else 60.0)


class Screen:
    """Redraws a block of lines in place on a terminal; on anything else it prints each block as it comes."""

    def __init__(self, out):
        self.out, self.tty, self.drawn = out, is_tty(out), 0

    def show(self, lines):
        if self.tty:
            rows = term_size()[1]
            lines = lines[:max(5, rows - 1)]
            self.out.write((f'\x1b[{self.drawn}A\r' if self.drawn else '') + ''.join(l + '\x1b[K\n' for l in lines)
                           + '\x1b[J')
            self.drawn = len(lines)
        else:
            self.out.write('\n'.join(lines) + '\n')
        self.out.flush()

    def hide_cursor(self, hide):
        if self.tty:
            self.out.write('\x1b[?25l' if hide else '\x1b[?25h')
            self.out.flush()


def follow(d, finishing=False, interval=None, out=None):
    """Show a run until it closes, then its report. On a terminal the view is redrawn in place every few seconds;
    elsewhere the whole view is printed once and then one compact line per interval. `finishing` is what `finish`
    adds: a loop that stopped is restarted (at most 3 times) and a stopped run ends the wait. Ctrl-C ends the
    view and leaves the run alone. True when the run closed."""
    out = out or sys.stdout
    screen = Screen(out)
    interval = interval if interval is not None else view_interval(screen.tty)
    cache = ViewCache(d.parent)
    restarts, first = 0, True
    spawned = now()                      # `finish` has just started the loop (or found it running): give it time
    grace = float(os.environ.get('NIGHT_RESTART_GRACE', RESTART_GRACE_S))
    screen.hide_cursor(True)
    try:
        while True:
            n = Night(d)
            closed = n.run.get('phase') == 'closed' and not loop_alive(d)
            if finishing and not closed:
                if (d / 'STOP').exists():
                    raise SystemExit('night: the run was stopped while finishing; scripts/night.py finish continues it')
                if not loop_alive(d) and n.run.get('phase') != 'closed' and now() - spawned >= grace:
                    # (a loop that was only just started doesn't hold its lock yet: restarting it now would run two)
                    if restarts >= 3:
                        raise SystemExit(f'night: the loop keeps stopping; see {d / "loop.log"}')
                    restarts += 1
                    restart_loop(d)
                    spawned = now()
            if closed:
                break
            try:
                snap = n.snapshot(medians=cache.medians(), openrouter=cache.openrouter())
                lines = render_status(snap, style_for(out), term_size()[0], compact=not screen.tty and not first)
                screen.show(lines)
            except Exception as e:        # a view bug must never end the wait (or its loop-restart guard)
                screen.show([trunc(f'night: could not draw the view ({e!r}); still waiting', term_size()[0])])    # inside the frame
            first = False
            nap(interval)
    except KeyboardInterrupt:
        screen.hide_cursor(False)
        print('\nnight: stopped watching; the run itself is not affected.', file=out)
        return False
    finally:
        screen.hide_cursor(False)
    print('', file=out)
    print(Night(d).terminal_report(style_for(out), term_size()[0]), file=out)
    return True


def wait_until_closed(d):
    """`finish` and `salvage` wait here: the live view until the run has closed, then its report."""
    follow(d, finishing=True)


def cmd_watch(args):
    follow(run_dir(args), interval=args.interval)


def cmd_salvage(args):
    """Re-queue parked items whose lane is kept, each at the step it stopped at, with the lane's work (committed and
    uncommitted) in place. A closed run is reopened and, after they have landed or parked again, closes the usual way
    (full run, UI walk of the newly landed items, closing commit, push unless --no-push, report)."""
    d = run_dir(args)
    if loop_alive(d):
        raise SystemExit(f'night: the loop of run {d.name} is running: scripts/night.py stop, wait until status says '
                         f'the loop is not running, then salvage (the loop rewrites the state files every tick)')
    n = Night(d)
    holders = [(n.run.get('close') or {}), (n.run.get('docs_job') or {})] + list(n.items.values())
    for h in holders:
        if h.get('running') and alive(h['running']):
            raise SystemExit(f'night: a {h["running"]["step"]} step of run {d.name} is still running '
                             f'({h.get("id", "the close")}, pid {h["running"]["pid"]}); wait until it ends, then salvage')
    finished = n.run.get('phase') == 'closed'
    reopen = finished or n.run.get('phase') == 'closing' or bool(n.run.get('close'))   # a close that was cut short too
    ids = [i for i in n.run['items'] if n.items[i]['state'] == 'parked'] if args.all else list(dict.fromkeys(args.items))
    if not ids:
        raise SystemExit('night: name the parked items to salvage (their ids), or --all')
    ok, refused = n.plan_salvage(ids)
    for i, why in refused:
        print(f'night: NOT salvaged: {i}: {why}')
    if not ok:
        raise SystemExit('night: nothing to salvage')
    for it, stopped in ok:
        print(f'night: salvage {it["id"]}: back to {SALVAGE_STEP[stopped]} (it stopped at {stopped}; lane {it["lane"]} kept)')
    if finished and not n.run.get('fake'):
        # The reopened run lands on main again: same preflight and owner-work stash as a start.
        main_root = Path(n.run['main_root'])
        notes = preflight(main_root)
        try:
            stash = stash_owner_work(main_root, f'{n.run["id"]} salvage')
        except SystemExit:
            if notes.get('stack_started'):
                subprocess.run(['docker', 'compose', 'stop'], cwd=main_root, capture_output=True)
            raise
        n.run.update(stash=stash, start_head=n.env.main_head(), stack_started=bool(notes.get('stack_started')))
    n.apply_salvage(ok)
    n.run.setdefault('salvages', []).append({'at': now(), 'items': [it['id'] for it, _ in ok],
                                             'refused': [i for i, _ in refused]})
    if reopen:
        n.reopen_run()
        for f in getattr(n, 'reopen_leftover', []):
            print(f'night: the main checkout still has uncommitted changes in {f} (left by the cut-short close): '
                  f'clean or commit them before a land can go through')
    old = load(d / 'FINISH', {})
    finishing = reopen or bool(old)      # --no-push alone must not make an open run park its queued items
    if finishing:      # never turn an earlier finish --no-push back into a push
        grace = grace_minutes(args)
        save(d / 'FINISH', {'no_push': bool(args.no_push or old.get('no_push')), 'at': now(), 'salvage': True,
                            'grace_min': grace if grace is not None else old.get('grace_min')})
    n.save()
    restart_loop(d)
    if not finishing:
        print(f'night: run {d.name} was not closed; it carries on with the re-queued items. '
              f'scripts/night.py finish closes it.')
        if args.no_push:
            print('night: --no-push only applies to a closing run: an open run never pushes by itself; '
                  'close it with `scripts/night.py finish --no-push`.')
    elif args.no_wait:
        print('night: scripts/night.py status --report shows the report once it is written.')
    else:
        no_push = bool(args.no_push or old.get('no_push'))
        print(f'night: run {d.name} is finishing with the salvaged items: the pipeline, then the full check run, the '
              f'UI walk of what landed now, the closing commit{"" if no_push else ", the push"} and the report.',
              flush=True)
        wait_until_closed(d)


def cmd_stop(args):
    d = run_dir(args)
    (d / 'STOP').write_text(str(now()))
    print(f'night: run {d.name} stops starting steps; running ones end on their own, then the loop exits. '
          f'scripts/night.py resume continues it.')


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ['_step']:
        return cmd_step(argv[1])
    if argv[:1] == ['_loop']:
        return cmd_loop(argv[1])
    if argv[:1] == ['_fake']:
        return cmd_fake(*argv[1:5])
    ap = argparse.ArgumentParser(prog='night.py', description=__doc__.split('\n\n')[0])
    sub = ap.add_subparsers(dest='cmd', required=True)
    s = sub.add_parser('start')
    s.add_argument('items', nargs='+', help='a queue file, or item ids')
    s.add_argument('--lanes', type=int, default=4, help='most lanes at once (default 4, at most 6)')
    s.add_argument('--claude-only', action='store_true', help='no free model at all: Claude plans, builds, reviews '
                   'and fixes')
    s.add_argument('--claude-max', type=int, metavar='N', help='most Claude runs at once (default 2, at most 6)')
    cl = sub.add_parser('claude', help='change the Claude settings of a stopped, still open run')
    mode = cl.add_mutually_exclusive_group()
    mode.add_argument('--only', dest='only', action='store_true', default=None, help='no free model at all')
    mode.add_argument('--free', dest='only', action='store_false', help='use the free models again')
    cl.add_argument('--max', type=int, metavar='N', help='most Claude runs at once (1 to 6)')
    cl.add_argument('--run', help='run id (default: the latest)')
    ad = sub.add_parser('add', help='queue more items into a stopped, still open run')
    ad.add_argument('items', nargs='+', help='a queue file, or item ids')
    ad.add_argument('--before', metavar='ID', help='queue ahead of this item of the run (default: at the end)')
    ad.add_argument('--run', help='run id (default: the latest)')
    ad.add_argument('--no-start', action='store_true', help='only queue; leave the loop stopped (for a salvage next)')
    ln = sub.add_parser('lanes', help='change the most lanes of a stopped, still open run')
    ln.add_argument('count', type=int, help='1 to 6')
    ln.add_argument('--run', help='run id (default: the latest)')
    sv = sub.add_parser('salvage', help='re-queue parked items whose lane is kept')
    sv.add_argument('items', nargs='*', help='ids of the parked items')
    sv.add_argument('--all', action='store_true', help='every parked item (those that cannot be salvaged are listed)')
    sv.add_argument('--no-push', action='store_true', help='close the run again but do not push')
    sv.add_argument('--no-wait', action='store_true', help='return at once instead of waiting for the report')
    sv.add_argument('--grace', type=int, metavar='MINUTES', help='time limit for the re-queued work before the close '
                    '(default: the earlier finish\'s, else taken from recorded step times; 0 = none)')
    sv.add_argument('--run', help='run id (default: the latest)')
    parsers = {name: sub.add_parser(name) for name in ('status', 'watch', 'resume', 'stop', 'finish')}
    for p in parsers.values():
        p.add_argument('--run', help='run id (default: the latest)')
    parsers['resume'].add_argument('--if-interrupted', action='store_true', help='resume only a run that was cut off '
                                   '(not closed, loop gone, no stop); otherwise do nothing, quietly')
    parsers['status'].add_argument('--report', action='store_true', help='print the morning report as a summary')
    parsers['status'].add_argument('--raw', action='store_true', help='with --report: REPORT.md as written')
    parsers['status'].add_argument('--json', action='store_true', help='the snapshot as JSON, for other programs')
    parsers['watch'].add_argument('--interval', type=float, help='seconds between redraws (default 5; 60 off a terminal)')
    parsers['finish'].add_argument('--grace', type=int, metavar='MINUTES', help='how long work in flight may run on '
                                   'after finish before it is stopped and parked (default: 1.5x the longest typical '
                                   'worker step, 20 to 45 minutes; 0 = no limit; env NIGHT_FINISH_GRACE_MIN)')
    parsers['finish'].add_argument('--no-push', action='store_true', help='close the run but do not push')
    parsers['finish'].add_argument('--no-wait', action='store_true', help='return at once instead of waiting '
                                   'for the report')
    au = sub.add_parser('autoresume', help='resume an interrupted run at login (systemd user unit)')
    au.add_argument('action', choices=('install', 'remove', 'status'))
    args = ap.parse_args(argv)
    if os.environ.get('NIGHT_STEP') and args.cmd in ('start', 'add', 'claude', 'lanes', 'finish', 'stop', 'resume', 'salvage', 'watch', 'autoresume'):
        raise SystemExit(f'night: {args.cmd} is the owner\'s command; a step inside a run may only read status (watch never ends)')
    {'start': cmd_start, 'add': cmd_add, 'claude': cmd_claude, 'lanes': cmd_lanes, 'status': cmd_status, 'watch': cmd_watch, 'resume': cmd_resume, 'stop': cmd_stop,
     'finish': cmd_finish, 'salvage': cmd_salvage, 'autoresume': cmd_autoresume}[args.cmd](args)


if __name__ == '__main__':
    main()
