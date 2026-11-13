# Overnight run v2 — plan

Written 2026-11-13 after two overnight runs (2026-11-11/12 and 2026-11-12/13). Not yet built. Status: **owner-approved design, ready to implement in a fresh session**.

**One-line summary:** replace the Claude coordinator (about $8–11 and 400K+ tokens of context per night, and it went silent for 7 hours last night) with a resumable script that runs the whole queue and starts short one-shot Claude runs only where judgment is needed; run 4–6 lanes in parallel by measured memory, not a fixed 3; put a free-model review round and a "tests must fail without the change" check in front of the Opus review; make Opus review code and product fit in one pass; and have one agent, not every lane, write the shared docs.

## 1. What the two nights showed

| Finding | Evidence | What it changes |
| :--- | :--- | :--- |
| The run went silent for about 7 hours with about 70 of 83 queued items untouched | The coordinator ended its turn at 03:20 local "waiting for the next completion". Its last lands ran as `nohup` shell processes that the harness does not track, and its wake-up timers had stopped (only 3 fired). Nothing woke it until the owner returned at 10:16. | A script cannot forget to wake. The scheduler loop is the thing that never sleeps while the queue has work. |
| The coordinator cost $8.21 for dispatching, on a 2.2M-token transcript | 425 model calls, each re-reading the whole growing context (about 43M tokens read). About 50K tokens of fixed overhead (system prompt, tools, skill listing, CLAUDE.md files, hook messages) is paid on every call. | No long-lived Claude coordinator. Short one-shot runs that start at about 50K tokens and exit. |
| Seven of nine first reviews came back "changes requested", mostly for the same few causes | Last night: F9, F5, R24e, F1+F2, F24, F10a, F43 got changes; only F32 passed first time. Causes: tests that cannot fail, docs that were false, tooltip-only explanations, small regressions next to the change. | A cheap free review round before Opus, a mechanical "tests must fail" check, and a recurring-mistakes list in the free agent's instructions. |
| Free builders failed over to the weakest model | OpenRouter Nemotron models were marked bad after "provider error mid-task" (9 times in the log). The chain fell through to `opencode/flint-40b-free` (the owner said it "didn't work"), which ran two items, hit its limit on both, and Sonnet picked both up. | Spread lanes across providers, rank models by measured results (section 8), drop the weakest. |
| Landing waited on a shared Vitest slot and on docs conflicts | The ledger notes "slow: Vitest slot shared". Lane r3's rebase conflicted three times on `README.md` and the endpoints handbook page; lane r5 once. Each rebase cost a Sonnet worker (about $0.5–1). | Remove the single Vitest slot (package C). One docs writer after landing instead of every lane editing shared docs (package F). |
| The usage limit hit at about 01:44 and agents died with errors | The coordinator resumed them with `SendMessage` after the reset (03:10), which worked, but 1h30m was lost and the free runners' finished builds waited for it. | The script reads the reset time and pauses only the Claude steps; free steps keep running. |
| The approval prompts were not the blocker | The one confirmation prompt seen the first night was the guard asking about `git restore`. Last night's transcript shows no stalled prompts. The real blockers were the silent stop and the limit. | Still remove every approval ahead of time (section 3), but the script is the main fix. |
| Cost per landed item was about $3.8 | $41.68 for 11 items: Sonnet $23.6, Opus $18.1. The coordinator $8.2, the item queue built by an Opus agent and two Explore agents $7.1 (only 11 of its 83 items were used), Opus reviews about $14, planners about $4.4, Sonnet workers on "keep" items about $8.6. | Build the queue once and reuse it, no coordinator, review cost cut by fewer rounds. Target: under $2.5 per item. |

## 2. Decisions already made by the owner (do not reopen)

- **No paid models for now**, not even as a fallback. Revisit only after the setup has stabilised and the owner says so.
- **Opus reviews code and product fit in one pass.** Every user-visible slice gets a product verdict from the same Opus review, judged against our users and `PRODUCT.md`, not a separate mechanical check.
- **Agents never run PHP, Composer or Node tools on the host.** Always Docker (a false "44 failures were pre-existing" claim on 2026-11-09 came from a host Vitest run).
- **Nothing overnight may need an approval or stop for one.** Everything that needs the owner is settled before the run. Cleanups that need `sudo` are never attempted: they go in a "Run these yourself" block at the end of the morning report.
- **Docs are written by one agent after landing**, not by each lane, to avoid merge conflicts.
- **Lane count is set by measured memory and CPU, up to 6.** The owner leaves the machine alone overnight (16 GB plus swap). Never crash the machine.
- **Share what can be shared, but never wait idle for it.** One MySQL with a database per lane; app and Vite containers per lane on their own ports when a lane needs them.
- **The run is resumable and obeys "finish only what you started, then commit, push and report".** The owner often shuts the machine down in the morning and resumes from the office.
- **Least privilege:** containers write lane files as the owner's user, never root.
- **Opus reports back rule candidates.** Mistakes no review rule covers are fed back into the rules and the free agent's instructions (section 6).
- **The Fable UX audit is occasional and not part of the nightly plan.** A cheaper audit pipeline is a separate pilot (package J).

## 3. What the owner has to do before the build session

Two things are gate files, which an agent may not edit on its own: `.claude/hooks/guard.sh` and `.claude/settings.json`. On 2026-11-13 the auto-mode classifier blocked an edit of the guard as "self-modification" even though the owner had approved it, so the owner applies these by hand, once:

1. **Guard, part 1: host runtimes are denied.** Already applied in `.claude/hooks/guard.sh` on 2026-11-13: a command that starts with `php`, `composer`, `node`, `npm`, `npx`, `pnpm`, `yarn`, `vitest`, `tsc`, `eslint`, `playwright`, `phpunit`, `pint` or `phpstan` is denied with a message that names the Docker equivalent. `docker compose exec app php …` and `scripts/lane.sh run … fe npx …` are unaffected.
2. **Guard, part 2: no prompt for a named-path restore inside a lane.** One function (`in_lane`) is still missing, and the guard already calls it (harmless until then: the call fails and the guard falls back to asking, as before). Apply with `git apply docs/plans/overnight-v2/owner-setup.patch` (the patch also contains step 3).
3. **Settings:** remove the four host allow rules (`npm run *`, `npx tsc *`, `npx eslint *`, `npx vitest *`) and add allow rules for `docker compose run|up|stop|logs *`, `scripts/lane.sh *`, `scripts/free-agent-run.sh *`, `scripts/night.py *`, `git switch *`, `git branch *`, `git worktree *`, `git rebase *`, `git merge --ff-only *`. In the same patch.
4. **Build session mode:** start it attended (the owner present). The build edits `scripts/verify.sh`, `scripts/lane.sh` and `.githooks/`, which are gate files, so each such edit asks the owner. Batch them into as few commits as possible (packages C and D together).
5. **First night:** a test night of 4 lanes on small items before the first real one (section 9).
6. **Guard, part 3: protect the shared Docker stack** (found while building Batch 1, 2026-11-13). The root-owned files in lane `i4` came from the free agent itself: it ran `docker compose down`, removed the shared MySQL and app containers, rebuilt the stack on the lane's files and ran `composer install` as root. The free agent's instructions now forbid that, but only the guard stops a model that ignores them. Apply with `git apply docs/plans/overnight-v2/guard-stack.patch`: from a lane, any `docker compose` except `ps` and `logs` is denied; anywhere, deleting Docker volumes (`down -v`, `volume rm`, `system prune`) is denied; `docker compose down|rm|kill|restart` and removing or stopping a stack container by name asks first (denied in unattended runs). Tested on 16 sample commands; `docker compose up|stop|run|exec` in the main checkout are unaffected.

## 4. Design: `scripts/night.py`, a resumable scheduler

One Python file (standard library only), started with `scripts/night.py start <queue>`. It replaces the Claude coordinator and the `batch-run --free` coordinator loop. It runs no model itself; it starts three kinds of work and records what each one did:

| Kind | Who | Examples |
| :--- | :--- | :--- |
| Mechanical | the script | cut and remove lanes, run `scripts/lane.sh`, `verify.sh`, the test-must-fail check, rebase waiting lanes, land, build the report |
| Free model | `scripts/free-agent-run.sh` (OpenCode) | build, first review round, fix |
| Short Claude run | `claude -p --model <m> --max-budget-usd <cap> --output-format json` with a fixed prompt file | plan (Sonnet), Opus review (code and product), pickup worker (Sonnet), conflict resolver (Sonnet), docs writer (Sonnet), live UI walk (Sonnet, once at the end) |

**State** is `$(git rev-parse --git-common-dir)/night/<run-id>/`: `run.json` (queue, settings, pause-until, finish flag), one folder per item with a result file per step (`plan.md`, `build.result`, `free-review.md`, `review.md`, `fix-N.result`, `land.result`, `docs-note.md`) and the process id plus last heartbeat of whatever is running. Every step is idempotent: it first looks for its own result file and its lane's real git state, so running it twice does no harm.

**The loop** wakes every 20 seconds and does the first thing that applies:
1. A step whose process died without a result: restart it (a free build resumes from its progress file as `free-agent-run.sh` already does; a Claude step is simply run again).
2. A lane with a finished step: start the next step for that item (build → test-must-fail check → free review → free fix → Opus review → fix → land).
3. A free lane slot and a startable item: cut a lane and start the item's plan, then its build.
4. Otherwise sleep. Never end while the queue has work.

**Usage limits.** A Claude run that fails with the usage-limit message sets `pause_until` from the reset time in the message (if it cannot be read: back off 10, 20, 40, 60 minutes). While paused, only free and mechanical steps run. Nothing is lost: the work waits in lane branches. Each Claude step has a hard budget cap (planner $1, reviewer $3, pickup worker $4, conflict resolver $1.5, docs writer $1.5, UI walk $4).

**Commands** (the `night` skill wraps them, so `/night finish` works from any fresh Claude session):
- `start <queue file | item ids> [--lanes N]` begin a run.
- `status` one paragraph: items done, in flight (with step and model), parked, lanes, memory, pause, spend so far.
- `resume` continue after a shutdown or crash; safe to run when it is already running (it says so and exits).
- `finish` **the owner's "finish only what you started" command.** No new item is started. Items in review or fix finish their rounds. Items with a lane commit continue to review and land. A mid-build item with at least half its tasks ticked gets one Sonnet pickup; below that it is parked, work kept on its lane branch. Then: docs writer, the one full run (`verify.sh --full`), the live UI walk, **commit, push to `origin/main` if the full run is green**, and the report. `--no-push` for the rare case the owner does not want a push. (The push triggers the production deploy, so it happens only on `finish`, never on its own.)
- `stop` stop starting steps, let running ones end, write the state, exit.

**Morning report** (`night/<run-id>/REPORT.md`, also printed by `finish` and `status --report`): what shipped per slice in user-visible words with commit hashes; what was parked and why; the spend by role; model results per item; peak memory and lane count; decisions made; and a final block **"Run these yourself"** with every command that needs `sudo` (for example removing a root-owned lane folder) and any leftover worktree, stash or test data. The script itself never calls `sudo`.

**Housekeeping at close:** stop only the containers and lanes the run started (restore the starting state, as `CLAUDE.md` §1a "Stop what you start" says), `graphify update .` with a 5-minute timeout (it hung for 20 minutes last night; on timeout it is skipped and listed), and record the run.

## 5. Capacity: how many lanes, and what is shared

- **Lane count** is computed every tick: `floor((MemAvailable − 3 GB reserve) / 1.4 GB)` capped at 6, and no new lane while the 5-minute load average is above 7 (new checks wait, running ones are not killed). A lane is about 0.6 GB for its agent plus about 1 GB while its checks run. **The first test night measures the real numbers per lane and writes them into `.claude/skills/lanes/SKILL.md`.**
- **MySQL is shared**, with one test database per lane (already the case) and, when a lane needs a running app, one dev database per lane (`api_workspace_dev_<lane>`).
- **Nothing waits for a shared tool when memory allows a second copy.** The single global Vitest slot is replaced by a memory gate (package C). A lane that needs the running app or the dev server starts its own app and Vite containers on free ports (package G).
- **Spread providers.** Lane k takes its free model from the ranking (section 8) by rotating between OpenRouter and OpenCode, so one provider's outage or OpenRouter's 20 requests per minute do not stall every lane.
- **Opus and Sonnet runs are started by the script at most 2 at a time**, so the usage window is not drained by parallel reviews.

## 6. Review pipeline

For every item, in this order:

1. **Build** by the free model in its lane. The free agent's instructions (`docs/plans/AGENT.md`) gain the **recurring-mistakes list** (see below).
2. **Tests must fail without the change** (script, no model): copy the item's new and changed test files aside, restore the source files the item changed to the starting commit (`git stash`-free: in a throwaway worktree), run those tests there; every test the plan did not mark `keeps-existing-behaviour` must fail. A passing new test is reported as a finding for the free review round. Tests the plan marks as protecting existing behaviour are exempt. The plan template (`plan-for-free-agent`) gains that marker.
3. **Free review round.** A different free model than the builder reviews the diff with the review checklist, the plan and the recurring-mistakes list. Every finding must give a file, a line and a quote; a script drops findings whose quote is not in the file. The builder fixes what is left, **once**.
4. **Opus review: code and product in one pass.** The `reviewer` agent (`.claude/agents/reviewer.md`) gains a second part: when the diff changes what a user sees or can do, it also performs the product-owner review (`.claude/agents/product-owner.md`, kept as the single source for those criteria: the job, fit with owner preferences and `PRODUCT.md`, experience, text budget) and ends with both verdicts: `Code: APPROVE | CHANGES REQUESTED` and `Product: SHIP | SHIP WITH CHANGES | RETHINK`. Both must pass to land. This replaces the separate per-slice product-owner run; the end-of-run product pass becomes the cross-item consistency check only, if the owner wants it, as part of the UI walk.
5. **One fix round, one narrow re-review** (the existing review budget). A Critical finding still open after that: Sonnet pickup, then park.
6. **Rule feedback.** The reviewer ends every review with `Rule candidates:` (a mistake type no checklist rule covers, with one example). At the end of the run the script collects them: every candidate is added to the recurring-mistakes list in `AGENT.md`; a candidate becomes a new review checklist rule in `docs/rules/review-checklist.md` only if it appeared in two or more items or was rated Important, at most 3 new rules per run, so reviews do not slow down as the list grows. These changes go in their own commit, reviewed like any change to a constraint document, and appear in the report.

**Recurring-mistakes list** (start with these, they are last night's and the night before's findings): a new test that would pass without the change; a doc sentence the change makes false (check every handbook page that mentions the touched screen); an explanation that exists only in a tooltip (keyboard users cannot reach it: give the control an accessible name or visible marker); a small regression in code next to the change (focus jumps, ordering, a presence marker hidden by an overlay); a new sentence on screen (text budget).

## 7. Docs and merge conflicts

- **Lane agents do not edit shared docs.** The shared docs are: `README.md`, `docs/handbook/**`, `docs/sync-state.md`, `docs/product/*`, the phase document's checkboxes, `docs/stale-screenshots.md`. Each lane writes a short `docs-note.md` (what changed for users, which screens, which handbook pages mention them) in its state folder instead. The free agent's forbidden-file list and `docs/rules` are updated to match.
- **One docs-writer run (Sonnet) after each landing** (or after every 2–3 landings when the queue is busy) reads the docs notes and the landed diffs and updates the shared docs in a single commit on `main`, before the push. This changes `CLAUDE.md` Rule 11 from "in the same commit/PR" to "in the same run, before the push" (exact wording for the build session: *"User-facing docs stay in sync. A change to a module covered by the README feature guide or `docs/handbook/` gets its doc update before the run's push: by the lane's docs note and the docs-writer run after landing, or in the same commit when working by hand. Correct a doc the change falsifies."*). The reviewer then checks the docs note, not the shared files.
- **Logs that only grow** (`docs/product/features.md`, `docs/product/feedback.md`, `docs/stale-screenshots.md`) use git's `merge=union` attribute (set in `.git/info/attributes`, already done on 2026-11-13; `env-check` verifies it and `night.py start` sets it if missing).
- **Merge conflicts in code:** the script rebases every waiting lane onto `main` whenever `main` moves, so conflicts surface early and small. A conflict goes to a **fresh Sonnet resolver**, not to the builder (it is gone by then) and never to a free model (a wrong resolution silently drops another feature). It receives the lane's plan, the commit message of what landed first, and only the conflicting hunks; then the related checks run again and a narrow Opus re-review covers the resolved lines. A second conflict on the same lane: parked, listed in the report.

## 8. Free models

Two measurements were made on 2026-11-13. The method is simple enough to repeat by hand until `scripts/model-bench.sh` exists (package I): the probe is a throwaway repo with one function to change, three tests to add and one note to append, checked by a script; the real slice is `FREE_AGENT_LANE=<lane> FREE_AGENT_MODEL=<one model> scripts/free-agent-run.sh F28` in its own lane.

**Probe (20 models, one small tool-using task: read two files, change a function, add three tests, append a note; no commands).** Pass means the function is right, the tests were added, and the note was written, with no other files touched.

17 of 20 passed in 9–36 seconds. The probe is too easy to rank the passing models against each other; it only screens out models that cannot call tools.

| Result | Models (seconds) |
| :--- | :--- |
| Passed, fast and clean (under 20 s) | `opencode/glm-5.3-flash-free` 9, `opencode/inkling-2-small-free` 10, `opencode/beam-free` 10, `opencode/nemotron-3.5-super-vl-free` 12, `openrouter/thinkingmachines/inkling-2-small:free` 13, `openrouter/cohere/north-mini-code:free` 15, `openrouter/recursive/flint-v1.0:free` 15, `opencode/deepseek-v4.1-flash-free` 15, `openrouter/nvidia/nemotron-3.5-super-vl:free` 16, `opencode/longcat-2.5-free` 17, `opencode/minimax-m3.1-flash-free` 19 |
| Passed, slower or with provider errors in the log | `openrouter/baidu/ernie-5.5-flash-preview:free` 20, `opencode/iceman-free` 15 (2 error lines), `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` 27, `opencode/nemotron-3.5-lightning-free` 27, `opencode/flint-40b-free` 33 (2 error lines), `openrouter/nvidia/nemotron-3.5-lightning:free` 36 |
| Partly failed | `opencode/mimo-v2.6-flash-free`: code and tests right, skipped the note in `NOTES.md` |
| Failed | `openrouter/google/gemma-4-26b-a4b-it:free` and `openrouter/google/gemma-4-31b-it:free`: made no tool calls in about 95 seconds and changed nothing (no tool support through this route). Not usable as agents. |

**Real slice (plan F28, a small frontend change with a plan, one model per lane, the model's own commit checked by `verify.sh`).**

Five of six models finished F28 with a green `verify.sh`; all five implemented every key point of the plan (the **More** disclosure with `aria-expanded`, the chevron icons, the `InfoTip`, the marker dot, the hidden-field error opening **More**, seven new tests). The plan expects about +60 lines in the component. Quality was **not** reviewed by Opus (that costs money; the first test night does it), so this ranks speed, protocol and diff size only.

| Model | Result | Time | Component diff | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `opencode/beam-free` | OK | 16.6 min | +77 / −29 | smallest diff |
| `opencode/deepseek-v4.1-flash-free` | OK | 15.1 min | +74 / −29 | smallest diff, most tests (+186 lines) |
| `opencode/glm-5.3-flash-free` | OK | 14.0 min | +234 / −172 | fastest; rewrote the file |
| `opencode/minimax-m3.1-flash-free` | OK | 23.3 min | +229 / −176 | rewrote the file and edited `README.md`, a shared doc lanes must not touch |
| `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` | OK | 27.8 min | +224 / −174 | slowest; the model the owner expected to be best |
| `openrouter/cohere/north-mini-code:free` | FAILED | 6.9 min | none | ticked 0 of 12 tasks, no `RESULT` line, no commit |

What this says: (1) the OpenCode models were as good as or better than OpenRouter's here, so "OpenRouter has the more generous limits" is not a reason to put it first (it may still be true for rate limits; at most 2 runs went at once, so limits were not stressed); (2) smaller diffs review faster, so diff size is part of the score; (3) every model touched all the docs the plan listed, plus `docs/backlog.md`, `docs/product/features.md`, `docs/product/priorities.md` and `docs/stale-screenshots.md`, which supports moving shared docs out of the lanes (section 7). The order in `docs/plans/free-models.txt` was updated to this ranking.

**Roster rules for the script** (replaces the hand-ordered `free-models.txt`): the ranking comes from results, not from the owner's memory of which model "worked"; the file keeps one model per line with a score. A model with two provider errors in a run is skipped for 45 minutes (as now) but the **last-resort tier is empty**: when no ranked model is available the item waits, it does not fall through to a model that failed the benchmark. Re-run the probe monthly (it takes about 15 minutes and costs nothing) and after any provider outage; models appear and disappear from the free lists often.

## 9. Work packages (build order)

Sessions stay short: each batch is 2–3 commits, started in a fresh session (`CLAUDE.md` §1a "Keep sessions short"). Every slice goes through the usual loop (reviewer, checks, one commit). Gate-file edits (`scripts/verify.sh`, `scripts/lane.sh`, `.githooks/`) need the owner present.

**Batch 1: environment (attended).** Done 2026-11-13: A in 48830018, B in 2f97a021 (the cause of root-owned files was the agent, not `lane.sh`; see §3 step 6), C in 18c98a3a (the gate is "room for one worker after 2 GB free", not "cap + 2 GB", which would block the main checkout's 8g runs).
- **A. Docker-only rule everywhere.** Add the rule and the Docker equivalents to `docs/plans/AGENT.md`, the `feature-development`, `batch-run`, `free-agent-run`, `lanes` and `env-check` skills, the reviewer's and product owner's "you may run" lines, `docs/rules/testing.md`, `frontend/CLAUDE.md` and `backend/CLAUDE.md`. Acceptance: `grep -rn "npx vitest\|php artisan\|composer" ` in those files shows only forms that begin with `docker compose` or `scripts/lane.sh run`.
- **B. Lane containers write files as the owner.** In `scripts/lane.sh` the `fe` branch of `run` has no `--user "$(id -u):$(id -g)"` (the `php` branch has it). The root-owned `backend/vendor` found in the leftover lane folder `i4` is the symptom. Add it (tmpfs mounts keep working), have `new` create every mount point as the owner, and make `rm` report anything not removable with the exact `sudo` command instead of failing. Acceptance: after a `new`, `verify` and `rm` cycle, `find ../api-workspace-lanes -user root` prints nothing.
- **C. Memory-gated Vitest instead of the global slot** in `scripts/verify.sh` (`vitest_slot`, the `verify.lock-vitest` lock, 20-minute wait). A Vitest run starts when `MemAvailable` is at least its cap plus 2 GB; lane caps become 2 GB with fewer workers (measure: today's 4 GB cap is for 6 workers). The main checkout's full run keeps 8 GB. Acceptance: three lanes run related Vitest at the same time on this machine without any container being killed, and no run waits more than a minute when memory is free.

**Batch 2: the scheduler (the core).** Built 2026-11-13: `scripts/night.py`, its prompt files in `scripts/night/prompts/`, 39 state-machine tests with fake runners (`python3 scripts/night/test_night.py`), and the `night` skill. The precondition check passed first: a `claude -p` run started by a script applies the project's allow rules and the guard hook, `--permission-prompts none` turns a guard "ask" into a denial instead of a wait, and the `reviewer` agent can be run both as a subagent and directly (`claude -p --agent reviewer`, $0.07 against $0.20 through a parent session, so the script runs it directly). How it differs from the text below, and why:
- Reviewers and the UI walk run with `--permission-mode dontAsk` (only allow-listed and read-only commands); the planner and the workers with `acceptEdits`, and the workers also get `git add|commit|rm|mv|restore` and `scripts/lane.sh run`. No step can start, stop or finish a run (`NIGHT_STEP` is set in every step's environment).
- A free build that died without a result is restarted only when it left nothing in the tree; with work in the tree it goes to a Sonnet pickup, because `free-agent-run.sh` refuses to start on uncommitted changes (section 4 assumed it could resume).
- When every free model is at its limit (exit 13, tree clean) the item waits 30 minutes, twice, and no new free item starts meanwhile; after that it goes to a Sonnet pickup rather than waiting all night (section 8 says the item waits). An outage therefore costs Sonnet pickups only for the items already in flight.
- The push sends exactly the checked closing commit (`git push origin <close commit>:refs/heads/main`) and is refused when local `main` has moved past it; the closing commit is skipped (so nothing is pushed) when something the run did not stage is staged in the main checkout. A land whose re-check fails after its rebase is parked, never retried (a retry would land it unchecked). Every run gets `--add-dir` for the run's state folder and the lane's runner folder, because plans, findings and progress files live under the git dir, outside a lane's tree.
- Overlap between items is checked on code files only (`backend/`, `frontend/`, `e2e/`): every plan lists the shared docs, so counting them would serialise every item. Shared-doc conflicts at landing park the item until package F's resolver exists.
- A queue that runs out closes the run by itself (full run, UI walk, closing commit, housekeeping, report) but never pushes; `finish` then only pushes. A build whose agent has already committed is not stopped by `finish`: the runner is only checking that commit.
- Not built yet: the per-provider request count that stops handing out OpenRouter models at 900 (section 11); the docs writer, conflict resolver, test-must-fail check, free review round and per-item product verdict (Batch 3). Until package G, the squash commit's `product:` field says "pending end-of-run walk".
- **D. `scripts/night.py` core:** state folders, the loop, `start`, `status`, `resume`, `stop`, the step wrappers for `lane.sh`, `free-agent-run.sh` and `claude -p` (check `claude --help` first: `--max-budget-usd`, `--permission-mode`, `--allowedTools`, `--output-format json`, `--agent`/`--agents` and `--resume` exist in 2.1.323), usage-limit pause, lane count from memory and load, and a fake-runner test mode (`NIGHT_FAKE=1`) with unit tests of the state machine (restart after a killed step, pause and resume, finish while a lane is mid-build). **First thing to verify before building on it:** a `claude -p` run started by the script obeys the project's hooks and settings and can use the Task/Agent tool for the reviewer.
- **E. `finish`, the report and the `night` skill.** `finish` as specified above, the push gate, the report with the "Run these yourself" block, `/night status|finish|resume|stop` as a skill that calls the script.

**Batch 3: the review pipeline.** Package F built 2026-11-13. How it differs from the text above, and why:
- The shared docs also include `docs/backlog.md`: on the measured F28 run every model edited it (section 8).
- A lane's shared-doc edits are not refused but taken out of the squashed commit (kept as `stripped-docs.diff`, a draft for the docs writer), so a slip costs nothing; the OpenCode guard blocks them in a lane up front, and the runner notes any that get through.
- The script does not rebase waiting lanes whenever `main` moves. `scripts/lane.sh land` re-checks only when its own rebase moves the lane, so a lane the script had rebased earlier would land unchecked; conflicts are resolved at landing instead (resolver, then the checks again, then the narrow Opus re-review of the range-diff). Docs commits never conflict with lanes (lanes no longer touch those files), and the verify cache skips the re-check when only docs moved.
- The docs writer runs mid-run after every 3 landings while items are in flight, or as soon as nothing is in flight, and once more at close for the rest; it never runs while a lane lands (both move `main` in the main checkout). Two failures: the items are listed in the report and in "Run these yourself".
- **F. Docs ownership and conflict handling:** lane docs notes, the docs-writer run, the conflict resolver, the union merge check in `env-check`, the Rule 11 wording change in `CLAUDE.md`, and the forbidden-file lists.
- Package G, first half (test-must-fail check and free review round), built 2026-11-13: `scripts/night/mustfail.py` (checked on real commits: a real new test failed on the old code as it should, and an always-passing frontend and backend test were both flagged), `scripts/night/findings.py` (the shared findings format and the quote filter, which also drops Suggestions: the builder fixes once, so only what blocks counts), `free-agent-run.sh --review` (a new session; the OpenCode guard lets the reviewer write only its findings file, and the runner puts back anything it touched anyway), the free agent's recurring-mistakes list and review section in `AGENT.md`, and the planner's `[keeps-existing-behaviour]` marker. Differences: a Sonnet-built item gets the script check but no free review (its builder is gone, so nobody would do the fix round); the script check's findings go to the builder's one fix round together with the free review's; a check or free review that can't run or keeps dying never parks an item, the Opus review is told instead. The free review has not run against a real OpenCode model yet: the first test night does that.
- **G. Test-must-fail check, free review mode, merged reviewer, rule feedback:** `scripts/free-agent-run.sh --review`, the quote-verifying filter, `reviewer.md` with the product part and `Rule candidates:`, the end-of-run rule collection, the `plan-for-free-agent` marker for tests that keep existing behaviour.

**Batch 4: per-lane dev stack and audits (later).**
- **H. Per-lane app and Vite containers** on free ports with their own dev database (`api_workspace_dev_<lane>`), so a lane can walk its own UI in the headless Playwright container and a migration can be tried without touching the owner's dev database. Plain `docker run` like `lane.sh` already does (the compose file has fixed container names, so a second compose project would collide). Acceptance: the end-to-end smoke test passes against a lane's URLs while another lane runs.
- **I. Free-model benchmark as a script** (`scripts/model-bench.sh`): the probe and the real-slice run from this plan, writing the ranking file the scheduler reads.
- **J. Audit pipeline pilot** (section 10), two modules first.

**First test night (after batches 1 to 3):** 4 lanes, small items only, the owner not present. Success: coordinator cost under $2; no gap longer than 30 minutes with queue work left; at least 80% of items land or are parked with a reason; Opus review rounds average 1.5 or fewer per item; zero out-of-memory kills and zero approval stops; the report lists real peak memory per lane. Then raise the lane count to the measured limit.

## 10. Audits on free models (package J, pilot)

A map-then-reduce pipeline, so the expensive model reads findings, not code.
- **Layer 1, scripts:** exact rules (character icons, inline styles, `auth()` in services, hard-coded Raw body mode, missing 4-tier coverage, backend/frontend type mismatches, word counts per screen, an axe-core accessibility scan in the Playwright container).
- **Layer 2, free models:** one job per module and rule group (modules: auth, projects, endpoints, request editor, environments, workflows, import/export, source sync). Each job gets only that module's files and **rule cards**: what to check, how to decide, one example that is a hit and one that is not, the evidence required (file, line, quote). A script drops findings whose quote is missing. Jobs run in parallel across lanes.
- **Layer 3, Opus (about $2–4):** reads only the verified findings, merges duplicates, groups by shared root cause, spot-checks about 10 against the code to measure how often the free models were wrong, and writes the report and proposed backlog entries.
- **Limit:** product judgment ("too many words", "the sidebar mixes projects") was the most valuable part of the Fable audit and is weak on free models. For UX audits the scripts collect screenshots, accessibility trees and word counts per screen, a free vision model checks each screen against the UI rules, and Claude judges from that evidence instead of exploring the app.
- **Pilot:** two modules, compare the findings against the matching part of `docs/audits/2026-11-12-fable-ux-audit/report.md`.

## 11. Risks and what to watch

- **`claude -p` runs may behave differently from interactive ones** (hooks, permission mode, agent tool). Package D verifies this first and stops the plan if it fails.
- **Rate limits:** OpenRouter allows 20 requests per minute across the whole account and 1,000 per day with the owner's purchased credit; last night used about 750 turns. A 5-lane night would exceed the daily cap on OpenRouter alone, so the provider rotation in section 5 is required, and the script counts requests per provider and stops handing out OpenRouter models at 900.
- **A free review that is too chatty** costs the builder fix rounds. The quote filter, the one-round limit and the owner-visible count of "free findings fixed versus Opus findings" in the report let us tune or drop that round after the first nights.
- **The unmeasured numbers** (agent memory per lane, Vitest with fewer workers, free-model requests per item) are assumptions until the test night; the plan treats them as such.
