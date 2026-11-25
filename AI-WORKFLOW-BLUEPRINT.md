# AI Workflow Blueprint

A description of how this repo (**Postboy**, also called "API Workspace") is built with AI agents: the product, the stack, the rules, the automation and the reasons behind each choice. It is written so you can hand it to an AI assistant and say: *"Set up a new project the same way."*

Everything here is taken from the real files in this repo. Where a file is named, it exists. Replace the Postboy-specific parts (product, domain rules, stack versions) with the new project's, and keep the structure.

---

## 0. How to use this document

Give an AI this file plus a one-paragraph description of the new project, then ask it to:

1. Read sections 3 to 12 and decide which pieces apply to the new stack.
2. Follow the **bootstrap checklist** in section 14, in order, committing after each step.
3. Ask the owner only the questions listed in section 14 step 1. Everything else it decides and records.

The blueprint has three layers. Copy them in this order, because each one depends on the one before:

| Layer | What it is | Where it lives in this repo |
| :--- | :--- | :--- |
| 1. The kernel | One short file every agent reads first: state, hard rules, which docs to load per task | `CLAUDE.md` |
| 2. The gates | Scripts and hooks that make the rules mechanical instead of hopeful | `scripts/verify.sh`, `.githooks/`, `.claude/hooks/guard.sh` |
| 3. The loop | Skills and subagents that run a feature from idea to commit, plus a product memory | `.claude/skills/`, `.claude/agents/`, `docs/product/` |

---

## 1. The product (the example being copied)

**Postboy** is a contract-first API workspace: a Postman-like tool where each endpoint's request shape, response shape, authentication and validation are explicit, shared and checked against live responses. It also has a deterministic concurrency test engine ("Workflows") that fires real simultaneous requests and asserts outcomes such as "exactly one of fifty concurrent redemptions should succeed".

Why it exists: generic REST clients leave two gaps open. Teams hold diverging mental models of the same endpoint (contract drift), and race conditions go untested because a single-request tool cannot reproduce them.

Users: backend developers, frontend developers, mobile developers and QA engineers, treated as equals. Most real users are switching from Postman, so every moment of friction is a reason to go back (an owner rule, see section 9).

Ships two ways: a web app, and an Electron desktop app that wraps the same built frontend.

Key product decisions worth copying as habits, not as content:

- **A written product document** (`PRODUCT.md`) with users, purpose, positioning, principles, strict non-goals and brand commitments. Agents read it before judging whether a feature fits.
- **Explicit non-goals.** No scripting engine, no realtime collaboration, no plugin marketplace, no AI features, no backend-side request orchestration. A list of what you refuse to build stops agents from building it "helpfully".
- **A phase document with a definition of done** (`docs/phase-8.md`) and a scope boundary in `CLAUDE.md` §1. Work outside the active phase is deferred to `docs/backlog.md`, never built.

---

## 2. The stack

| Area | Choice | Notes |
| :--- | :--- | :--- |
| Backend | Laravel 12, PHP 8.2+, Sanctum (bearer tokens only, no sessions) | MySQL 8.4 |
| Frontend | React, TypeScript, Vite | `package.json` has React 19 although older docs still say 18 |
| Server state | TanStack Query | exclusively, no fetching in `useEffect` |
| UI state | Zustand | exclusively for UI state, never server data |
| UI kit | shadcn/ui on Base UI primitives, Tailwind CSS 4, lucide-react icons | no CSS files, no inline styles, no UTF-8 symbol buttons |
| Drag and drop | dnd-kit | |
| Tests (backend) | PHPUnit 11 with `RefreshDatabase`, real database, services never mocked | no Pest |
| Tests (frontend) | Vitest + React Testing Library + MSW for network mocks | adjacent `.test.tsx` per component |
| Tests (end to end) | Playwright "release-gate" suite in `e2e/release-gate/` | Chromium and Firefox, run in Docker |
| Static analysis | Laravel Pint (format), Larastan level 5 with a baseline, ESLint 10, `tsc -b` | |
| Desktop | Electron wrapper in `electron/` | same UI, no separate design system |
| Local environment | Docker Compose only: `app`, `scheduler`, `mysql`, `frontend`, `frontend-check`, `e2e` | the host needs nothing but Docker |
| CI/CD | Azure Pipelines (`azure-pipelines.yml` plus `cicd/azure/pipeline-templates/`) | PR runs validation and tests; push to `main` also deploys over SSH to an Ubuntu server |
| Repo intelligence | `graphify` knowledge graph in `graphify-out/` | agents query it before grepping |
| IDE tooling | PhpStorm MCP, Playwright MCP, Laravel Boost MCP | |

Pattern to copy: **one command runs everything in containers**, so a new machine or a fresh agent needs no setup beyond Docker.

---

## 3. Architecture rules (the non-negotiables)

These live in `CLAUDE.md` §2 and are repeated in `docs/rules/`. The shape is what matters: short, numbered, each one checkable in a diff.

Backend:

1. The API contract (Resources and DTOs) is the source of truth, decoupled from database models.
2. Controller pipeline is fixed: `Authorize → Validate (Form Request) → DTO → Service → return Resource`. No queries, business logic or raw arrays in controllers.
3. Services own all database access, through one `BaseService::getQuery()`. Services never call `auth()`; the controller passes the user in.
4. ULIDs for every primary and foreign key. No auto-increment, no UUIDs.
5. Contracts are additive only. No renames, removals or nullability changes on a shipped resource.
6. No speculative abstractions: no repositories, query interfaces, factories, CQRS, event sourcing or extension hooks.
7. Four tests per endpoint: 2xx happy path, 401 unauthenticated, 404 cross-tenant (not 403, so existence is hidden), 422 validation.

Frontend:

8. Server state in TanStack Query only; UI state in Zustand only; component state in `useState` only.
9. Tailwind and shadcn/ui only; lucide-react for all icons.
10. "JSON is never the only view" and "Form first, JSON only when the user asks": every body opens in typed key-value rows, with Raw JSON as an opt-in. A helper (`defaultBodyMode()`) decides, and nobody hard-codes `'raw'`.

Process rules (these matter as much as the code rules):

11. User-facing docs stay in sync in the same commit as the change (Rule 11).
12. Never bypass or weaken verification: no `--no-verify`, no skipped tests, no loosened assertions, no lint-disable without a one-line reason, no baseline regeneration.

**Priority order when rules conflict** (also in `CLAUDE.md`): correctness, then existing conventions, then API contract stability, then minimal implementation, then performance, readability, maintainability and extensibility last. "Never sacrifice a higher priority to improve a lower one."

---

## 4. The operating model: autonomous with mechanical trust

The owner owns the product outcome and the UI/UX. They do not review each step. The AI owns every implementation decision. Trust comes from gates and an auditable trail, not from asking.

### 4.1 Decide, don't ask

Routine technical choices (naming, structure, which of two valid fixes) are made by the agent. The non-obvious ones are recorded in a `Decisions:` section of the commit message.

### 4.2 Escalate only when

The agent stops and asks only for:

1. Out-of-phase or out-of-scope work, or a costly-to-reverse product direction the docs don't settle.
2. Destructive or irreversible data changes (dropping columns, wiping the dev database).
3. Breaking a public API contract, or changing auth or permission behavior users would notice.
4. Deleting files the agent didn't create in this session, including untracked ones.
5. Secrets, credentials, `.env` files, signing material.
6. Pushing, tagging, releasing or anything that leaves the machine, unless asked in this session.
7. Changing the verification gates themselves.
8. Verification still failing after an honest fix, where the only way forward is one of the above.

### 4.3 Rules that came from real cost or real damage

- **Checks run only when code changed.** A session that edits only docs runs no tests.
- **One full run per feature, never a repeat.** While building, run only the checks related to what changed. The whole suite runs once at the end, then the last commit says `Feature: complete`. The pre-commit hook skips work already covered by a green run on identical code.
- **Keep sessions short.** Context is re-read on every call, so cost grows with session length. One batch of related slices (about 2 or 3 commits) per session, then a fresh session. Longer queues go through the `batch-run` skill.
- **Stop what you start.** Agents stop the containers, dev servers and browsers they launched. Test workers must not compete with leftover processes.
- **One test run at a time.** The host is shared, so two parallel suites cause timeouts that look like bugs.
- **Untracked files are the owner's work.** Never delete them without asking (a past incident deleted two untracked files).

---

## 5. The kernel: `CLAUDE.md`

`CLAUDE.md` is loaded into every agent's context, so it stays short and points elsewhere. Sections to reproduce:

| Section | Holds |
| :--- | :--- |
| §1 Active Workspace State | A table: current phase, link to its definition of done, stack, one-line "schema alerts" for traps (here: `projects.created_by`, not `user_id`), the container rule, the scope boundary |
| §1a Operating Mode | Autonomous mode, the escalate list, the cost rules from 4.3 |
| §2 Non-Negotiable Rules | The numbered list from section 3 |
| §3 Task Loading Matrix | A table mapping task type to the exact doc files to load (backend scaffold, frontend scaffold, tests, UI work, review, planning). This keeps context small |
| §4 Execution Workflow | The loop in one block: UNDERSTAND, LOAD, ALIGN, PLAN, IMPLEMENT, VERIFY, UI CHECK, REVIEW, DOCS, COMMIT |
| §4a Agent protocol | No greetings, repository is source of truth, existing architecture wins, minimal diff, tool-first, production-ready code only, report errors as command + cause + files + fix |
| §4a.10 Completion | The exact commit-message report format (section 7.3) and the final reply format |
| §5 Canonical Rule Index | One table: which file owns which rules |
| §6 Do Not Load | Archived phase docs, so agents don't absorb finished history |
| §7 Phase Transitions | Points to the `phase-complete` skill |
| §8 Known False Positives | IDE noise to ignore |
| §9 Tooling Quirks | Cross-cutting traps (for example: a bare `tsc --noEmit` on a composite root silently checks nothing) |
| §10 Reporting | Any audit published as an artifact also gets a committed `.md` copy |

Side-specific traps go in `backend/CLAUDE.md` and `frontend/CLAUDE.md`, which load automatically when working in those folders. Each trap is recorded as **rule + fix + file pointer in two to four lines**; the story of how it was found belongs in the commit message. `opencode.json` loads all three files for the free-agent tool as well.

Also keep a **user-level** `~/.claude/CLAUDE.md` for how replies should read (no bare IDs; every reference explains itself; plain language; scannable sections).

---

## 6. The rule library: `docs/rules/`

Short, enforceable files, each owning one area. Nothing is duplicated between them.

| File | Owns |
| :--- | :--- |
| `architecture.md` | ULID strategy, domain model, response shape, contract stability, runtime boundary |
| `backend.md` | Controller pipeline, service database monopoly, DTO contract, routing, when to extract an Action class |
| `laravel-12.md` | Base controller and model classes, token isolation, migration ordering gotchas |
| `frontend.md` | State ownership table, component rules, theme mechanics, body input modes |
| `postman-ui.md` | Layout, density sizing, colour semantics, icon system |
| `testing.md` | The four-response mandate, five frontend states, MSW rules, the contract sync chain |
| `naming.md` | Class, DTO, hook and file naming; abbreviation casing |
| `review-checklist.md` | Stable rule IDs (BE, SEC, CON, FE, UI, A11Y, TST, DOC), each mined from a real audit finding |

`DESIGN.md` is the visual system (palettes, type, radius, density). `PRODUCT.md` is the product document.

**The review checklist is the compounding asset.** When a review or audit finds a new class of defect, add a rule with a stable ID, a "Check:" line saying what to look for in a diff, and an origin pointing to the audit. IDs are never renumbered or reused. Over time the reviewer agent catches classes of bugs that tooling cannot.

The **contract sync chain** is worth copying for any typed API: Backend Resource → TypeScript interface → MSW mock → consumer UI, all updated in the same change. The `contract-drift-check` skill diffs every Resource against its TypeScript type.

---

## 7. The gates: how rules become mechanical

### 7.1 `scripts/verify.sh` is the single entry point

Hooks, skills, CI and agents all call it, so there is one definition of "green".

- Modes: `--changed` (default; files modified vs HEAD), `--staged`, `--full`, plus `--fix` (auto-format only), `--plan` (show what would run), `--check-full`.
- It runs Pint, Larastan, PHPUnit, ESLint, `tsc -b` and Vitest, plus an e2e type check. Frontend checks run in a memory-capped `frontend-check` container.
- Backend tests are limited to test classes that changed or name a changed class. The whole suite runs when a migration, factory, route, config or the test base changed.
- A green run is recorded by a hash of the **code files' content** (not docs, IDE files or notes). A commit of exactly that code skips re-checking.
- It sizes test workers from free memory and idle cores and runs them at low priority.

### 7.2 Git hooks (`.githooks/`, enabled via `core.hooksPath`, set by the root `prepare` script)

- `pre-commit` runs `verify.sh --staged`. For commits by another agent tool it also rejects changes to plans, scripts, hooks, CI, agent config, constraint docs and `.env` files.
- `commit-msg` requires the session report on every agent commit, and a green full run behind any `Feature: complete` line.

### 7.3 The commit report (required on every agent commit)

```
<imperative summary, 72 characters or fewer>

<what changed and why, 1 to 4 lines>

Verification: verify.sh ✓ (<checks that ran>); live UI: <flows, themes> | n/a; review: <verdict, N findings fixed> | n/a — <skip reason>; product: <verdict, N changes> | n/a — <no user-visible change>
Decisions:
- <each non-obvious choice made without asking, with the reason>   (or "- none")
Docs: <files updated> | none — <reason>
Feature: complete        (only on the last commit of a feature, after the one full run)

Co-Authored-By: <the agent>
```

`git log` alone then tells the owner what happened, which is what makes hands-off work auditable.

### 7.4 The command guard (`.claude/hooks/guard.sh`, a PreToolUse hook)

Mechanically enforces the escalate list. It strips quoted strings and heredoc bodies first, so a commit message that merely mentions a dangerous command is not blocked.

- **Denied outright:** `--no-verify` (and `git commit -n`), overriding `core.hooksPath`, force-push, `git reset --hard`, `git clean -f`, `stash drop/clear`, whole-tree checkouts and restores, `migrate:fresh`, `db:wipe`.
- **Ask first:** restoring named paths, migration rollbacks on the dev database (allowed without asking only when every migration being rolled back is uncommitted), destructive SQL, writing `.env` files, editing any gate file, regenerating the PHPStan baseline.
- **During an unattended batch run every "ask" becomes a "deny"**, because nobody can answer; the agent parks the item instead.

It is documented as a guardrail for a good-faith agent, not a security boundary.

### 7.5 `.claude/settings.json`

Allow-lists the safe, repeated commands (`scripts/verify.sh`, read-only git, `docker compose exec`, `graphify query`) so work isn't interrupted by prompts, registers the guard hook, and adds a hint that nudges agents toward `graphify query` before raw grep or file reads.

---

## 8. The loop: skills and subagents

### 8.1 The default loop (`feature-development` skill)

One slice of work becomes one commit:

1. **Scope** check against the phase and the escalate list.
2. **Understand:** query the knowledge graph, find the closest existing feature (the *analogue*) and match its structure.
3. **Plan, stated in the reply, not asked.** Keep a running `Decisions` list.
4. **Implement bottom-up:** migration → model → DTO → service → form request → resource → controller → route → tests; then frontend types → hooks → store → components → page → tests. Write a bug's regression test first and watch it fail.
5. **Verify:** `scripts/verify.sh --fix`. New migration also means migrating the dev database, because tests use a separate connection.
6. **Live UI check** for anything a user can see: walk the flow with the Playwright MCP, check the console, screenshot, and cover light and dark only if styling changed.
7. **Independent review:** the `reviewer` subagent reviews the diff; the `product-owner` subagent runs in parallel when users see a change. The author never certifies their own work. Skipping is allowed only for docs-only, test-only and small layout/copy changes, and never for auth, tenancy, migrations, public contracts, the workflow itself or constraint documents.
8. **Docs sync** (`docs-sync` skill).
9. **Commit** with the report.

### 8.2 Subagents (`.claude/agents/`)

| Agent | Job | Tools |
| :--- | :--- | :--- |
| `reviewer` | Fresh-eyes review of the diff against the task, `CLAUDE.md` and the checklist IDs. Read-only. Reports a table of verified findings by severity (Critical, Important, Suggestion) and a verdict. An empty table with APPROVE is a valid outcome | Read, Grep, Glob, Bash |
| `product-owner` | Product-fit review of a slice: does it solve the user's real job, match the owner's recorded preferences, read clearly. Read-only | Read, Grep, Glob, Bash |
| `blind-tester` | Plays a first-time user with no repo access, tries tasks in the live app, reports where they got stuck. Used by the UX audit | Browser tools only |

The reviewer's rule: for every candidate finding, read the code that proves it, and drop anything that can't be tied to a concrete input or state leading to a wrong result.

### 8.3 Skills (`.claude/skills/`)

| Group | Skills |
| :--- | :--- |
| Core loop | `feature-development`, `bug-fix` (reproduce first, state the root cause in one sentence, minimal fix, regression test), `project-planning` (picks the next unblocked item), `phase-gate` (scope check) |
| Scaffolding | `backend-scaffold`, `frontend-scaffold`, `migration-and-model`, `api-contract-design` |
| Quality | `quality-gate` (full verify plus reviewer, returns APPROVED or CHANGES REQUESTED), `contract-drift-check`, `env-check` (session-start health check), `phase-complete` (end-of-phase audit) |
| Docs | `docs-sync`, `visual-guide` (screenshot-driven user guides from the live app) |
| Product | `product-owner`, `ux-audit` (repeatable audit through a beginner lens and a power-user lens) |
| Scale | `batch-run`, `free-agent-run`, `plan-for-free-agent` |
| Stack knowledge | `laravel-best-practices`, `tailwindcss-development`, `codebase-design`, `azure-pipelines` |

Each skill is one `SKILL.md` with a front-matter `description` that says when to use it, and a body that is a procedure, not an essay. A skill that is only a checklist is still worth having, because it makes the behavior repeatable across sessions.

---

## 9. Product memory: `docs/product/`

A fresh session knows the product as well as the last one did, because the memory is in files:

| File | Holds |
| :--- | :--- |
| `users.md` | Who uses the product, their real setups, recurring pains |
| `owner-preferences.md` | The owner's taste written as rules an agent can apply without asking, each with the owner's words or decision it came from |
| `feedback.md` | Every opinion, complaint or wish in the owner's words, dated, with what was done |
| `features.md` | What a user can do today, by module, with the job each feature serves |
| `priorities.md` | The ranked open work with a reason per rank, and a status (`promoted` or `proposed`) |

Rules that make it work:

- **Cite or ask.** A product review that blocks a slice must cite a preference, a feedback entry, the product document or a rule. Anything else is a suggestion.
- **Evidence rule.** User evidence is only what the owner said or did, plus what an audit observed. Never invent testimonials or numbers.
- **Ranking is not promotion.** The product-owner skill ranks the backlog but never promotes an item into scope. Only the owner does.
- **Record opinions immediately.** Whenever the owner states a product opinion, the agent logs it in `feedback.md` in that session.

Examples of owner preferences recorded as rules (copy the format, not the content): "Don't show as editable what won't be kept"; "Pick, don't type, when the allowed values are known"; "Personal never leaks into shared"; "Decide design calls from precedent; demo only true taste calls"; "Every moment of friction is a reason to go back to Postman".

---

## 10. Documentation system

| Doc | Purpose |
| :--- | :--- |
| `README.md` | Feature Guide (user manual) plus local development |
| `docs/handbook/` | `user-guide/` (what users do), `technical/` (how it works), `changelog/` (patch notes per tag), visual guides with screenshots |
| `docs/decisions/NNN-title.md` | Architecture decision records. 39 so far. Each has Status, Date, Phase, Context, Decision, Consequences. Created when a schema, inheritance strategy, state ownership or permission semantic changes |
| `docs/phase-N.md` | The active phase's goal and checkable definition of done. Older phases move to `docs/archive/` |
| `docs/backlog.md` | Deferred work with the decision date, reason and enough design context to resume. Entries marked "DECIDED" are ready to build; "Proposed" ones wait for the owner. Each can carry a **Brief**: decisions made, files to touch, a feature to copy, tests that prove it, known traps |
| `docs/audits/<date>-<name>/report.md` | Dated audits with Playwright screenshots; also published as artifacts with the `.md` copy committed |
| `docs/sync-state.md` | Bookmark: the last commit whose changes were checked against the docs. The `docs-sync` skill diffs from it and advances it |
| `docs/stale-screenshots.md` | Screenshots that no longer match the app are logged here and recaptured in one batch, not retaken inside every slice |
| `DEPLOYMENT.md` | Production setup, including warnings such as "this migration runs on production the moment you push `main`" |

Rule 11 is the habit: a behavior change updates the matching doc in the same commit, and a doc the change falsifies is corrected, not left stale.

---

## 11. Running big queues cheaply

### 11.1 `batch-run` (coordinator and workers)

For more than about three slices. The coordinator never edits code or reads diffs; it dispatches **fresh worker agents of one to three slices each**, runs the reviewer itself between a worker's verify step and its commit, and keeps a ledger outside the repo (`.git/batch-run.md`). Anything needing the owner goes on a *Needs you* list and the queue continues. Lesson that created it: a 16-commit run in one session reached 550k tokens of context and about 150M input tokens.

Details worth copying:

- Large items (a migration, a new domain, a new panel, backend and frontend together, more than about 15 files) get one worker each.
- Models by role: workers on a mid-tier model, reviews on the strongest model, because a review costs a few dollars and catches the expensive mistakes.
- The user's uncommitted work is stashed before each batch and restored after. Stash drop and clear are blocked.
- A marker file tells the guard hook an unattended run is active, so confirmations become denials.

### 11.2 `free-agent-run` (cheap implementation with strong planning and review)

An Opus planner writes a detailed plan for one item (`plan-for-free-agent`); a **free OpenCode model** implements it via `scripts/free-agent-run.sh`; Opus reviews; the verified commit lands on a local branch, then local `main`, **never pushed**. The runner:

- refuses any model whose id doesn't end in `-free` or `:free`, and fails over between them (limits, network errors, 10 minutes of silence);
- checks the result mechanically: one commit on the start commit, nothing forbidden touched, report lines present, no agent attribution, `verify.sh` green;
- uses a progress file (`.git/free-agent/<id>.progress.md`) with tick boxes, so a resumed model, a pickup worker and the reviewer all start from the same state;
- refuses stale plans (a `Planned against:` commit plus `Touches:` paths; if those paths changed since, re-plan).

When the free agent can't finish, a Sonnet worker and then an Opus worker pick the item up. Sensitive areas (auth, tenancy, proxy, credentials, shared migrations, public contracts, the workflow itself) skip the free agent entirely. A one-page operating card (`docs/plans/AGENT.md`) is the first thing the free agent reads, and `.opencode/plugins/guard.js` gives it the same command guard.

---

## 12. Testing conventions

Backend:

- Feature tests against a real database with `RefreshDatabase`. Never mock services. Never edit `tests/bootstrap.php`.
- The four-response mandate on every endpoint (2xx, 401, 404 cross-tenant, 422). Assert values and persistence, not just status codes.
- A test that changes the schema ends its own transaction (MySQL commits on DDL), so it must restore state in `tearDown()`.

Frontend:

- Every component has an adjacent `.test.tsx`. Five states are covered (loading, empty, error, success, and interaction states as relevant).
- MSW for the network. Use manually resolved promises to assert in-flight states, never arbitrary timers.
- Reactive cache tests mutate the source of truth (`setQueryData`, store) and assert the UI reacts.
- Every guard needs a blocked-path test and an allowed-path test. Every `.trim()` is tested with empty and whitespace-only strings.
- Test files share one jsdom per worker for speed, so tests must undo anything beyond the automatic cleanup. A file that uses `vi.mock` runs in its own isolated project.

End to end:

- A Playwright "release-gate" suite in Docker for flows that must never break (for example a Base UI select and checkbox accessibility regression).

Known tooling traps are written down where agents will see them (`frontend/CLAUDE.md`): hidden native inputs in Base UI, `autoFocus` inside dialogs breaking focus return, jsdom not reflecting `display:none` focus behavior, Playwright clicks on Base UI selects being unreliable, and so on.

---

## 13. Delivery

- **Local:** `docker compose up`; the API on port 8010, the Vite dev server on 5173, MySQL on 3310. `scripts/dev-login.sh` signs in as an existing dev user for live checks so agents don't mint tokens with tinker.
- **CI on every pull request:** validation and tests, the same checks as `verify.sh --full`, plus `composer audit`; test results published to the run.
- **CD on push to `main`:** the same checks, then build the frontend on the build agent, SSH to the server, check out the commit, run `composer deploy` (install without dev packages, clear caches, `migrate --force`, optimize, restart queues), reload PHP-FPM, and swap the new frontend build in atomically via a staging folder and `mv`. No approval gate (the owner rejected shared approvals); the safety comes from the checks and from never pushing without the owner's go-ahead.
- **Never push, tag or release** without the owner asking, in any agent flow.
- **Desktop:** `npm run electron:build` builds the same frontend in an Electron mode.

---

## 14. Bootstrap checklist for a new project

Do these in order. One commit per step. Do not start features until step 9.

1. **Ask the owner (and only this).** What is the product and who uses it? What are the three non-goals? What stack? Is it autonomous (owner reviews outcomes) or human-gated? What should an agent never do without asking?
2. **Create the repo skeleton and Docker environment.** Everything runs in containers; the host needs only Docker. Add health checks and a one-command start.
3. **Write `PRODUCT.md`** (users, purpose, positioning, principles, non-goals, brand commitments) and **`DESIGN.md`** if there is a UI.
4. **Write `CLAUDE.md`** using the section table in section 5: active state, operating mode, escalate list, non-negotiable rules, task loading matrix, execution workflow, rule index.
5. **Write `docs/rules/`** files for the stack, plus a `review-checklist.md` with the header and an empty table. Add a first `docs/phase-1.md` with a definition of done, and an empty `docs/backlog.md`.
6. **Build the gates.** `scripts/verify.sh` (format, static analysis, tests, with `--changed`, `--staged`, `--full`), `.githooks/pre-commit` and `commit-msg`, the `core.hooksPath` setup in a `prepare` script, `.claude/hooks/guard.sh`, and `.claude/settings.json` registering it. Prove each gate by trying to violate it once.
7. **Add the agents and core skills:** `reviewer`, `product-owner`, `feature-development`, `bug-fix`, `docs-sync`, `env-check`, `quality-gate`, plus scaffolds for the stack. Adapt the text; the structure is the asset.
8. **Create `docs/product/`** with the five files and the README, and `docs/sync-state.md`, `docs/decisions/` with a template ADR.
9. **Ship one tiny vertical slice through the full loop** (migration to UI, with tests, review, docs and the commit report) to prove the pipeline. Fix whatever friction it exposes in the gates or skills, in the open.
10. **Set up CI/CD** to run `verify.sh --full` on pull requests and deploy on `main`.
11. **Add `batch-run`** once a queue of more than about three items exists. Add the free-agent flow only if cost matters and the plan/review discipline is in place.
12. **Add a knowledge graph** (`graphify`) once the codebase has enough files that grepping costs more than querying.
13. **Run a UX audit** (`ux-audit`) after the first real feature set and feed findings into the backlog and review checklist.

---

## 15. Decisions and lessons (with reasons)

| Decision | Reason |
| :--- | :--- |
| Autonomous mode with an escalate list instead of per-step approval | The owner wants outcomes, not step reviews. The escalate list covers the cases where a wrong guess is costly or irreversible |
| Gates enforced by hooks, not by instructions | Instructions get ignored under pressure; a denied command cannot be |
| An independent reviewer for every behavior-changing commit | The author cannot see their own blind spots, and the owner does not read diffs |
| One full test run per feature | Repeated full runs were the largest avoidable cost and slowed the shared machine |
| Short sessions and a coordinator that never reads code | Context is re-read on every call; long sessions are quadratically expensive |
| Record decisions in the commit message | `git log` becomes the audit trail without a separate system |
| Review checklist IDs mined from real findings | Each defect class is caught once by a person and forever after by the reviewer |
| Product memory in files, with a "cite or ask" rule | Keeps product judgement consistent across sessions and stops opinions being invented |
| Non-goals written down | Prevents agents from adding plausible extra scope |
| Free models only in the implementer slot, paid models plan and review | Saves cost where the work is mechanical while keeping quality control strong |
| Never push; the owner pushes | Pushing `main` deploys to production with no approval gate |
| Logging stale screenshots instead of retaking them per slice | Recapturing in one batch is far cheaper than in every slice |
| Hide-existence 404 for cross-tenant access | A 403 would confirm that the resource exists |
| Everything in Docker | A fresh machine or agent works with only Docker installed |

Mistakes this setup was built to prevent:

- An agent deleted two untracked files while committing. Untracked files are now treated as in-progress work.
- A migration passed all tests but returned 500 in the live app because it was never applied to the persistent dev database. Hence "new migration also means migrate the dev DB".
- A bare `tsc --noEmit` on a composite config checked nothing and reported success. Hence the documented `tsc -b --force`.
- Doc checkboxes went stale and were presented as open work. Hence "verify open items in code before presenting them".

---

## 16. What not to copy blindly

- **Postboy-specific rules** (ULIDs, `created_by`, the four-response mandate, form-first bodies, client-only request dispatch). Keep the idea of having such rules; write ones that fit the new product.
- **Version numbers.** Check the current versions at setup time.
- **Azure Pipelines and the SSH deploy.** Swap in the new project's CI and hosting; keep "same checks on pull request and on `main`, deploy only after green".
- **The free-agent flow**, unless free models are available and a planner/reviewer discipline exists. It adds moving parts.
- **The scale of the docs.** Start with the kernel, the gates, a handful of rule files and the five core skills. Add the rest when a real need appears, because the rule is "no speculative abstractions" for the workflow too.

---

## 17. Quick map of files to recreate

```
CLAUDE.md                      kernel (state, operating mode, rules, loading matrix)
PRODUCT.md  DESIGN.md          product and visual system
README.md  DEPLOYMENT.md       user manual, production setup
backend/CLAUDE.md              backend tooling traps
frontend/CLAUDE.md             frontend tooling traps
docs/rules/*.md                architecture, backend, frontend, testing, naming, review-checklist, ...
docs/phase-N.md                active phase and definition of done
docs/backlog.md                deferred and decided work, with briefs
docs/decisions/NNN-*.md        architecture decision records
docs/product/*.md              users, owner preferences, feedback, features, priorities
docs/handbook/                 user-guide, technical, changelog
docs/audits/<date>-<name>/     dated audits with screenshots
docs/sync-state.md             last commit checked against the docs
docs/plans/                    free-agent plans, AGENT.md card, free-models.txt
scripts/verify.sh              the one verification entry point
scripts/free-agent-run.sh      free-agent runner (optional)
scripts/dev-login.sh           sign in as a dev user for live checks
.githooks/pre-commit           runs verify.sh --staged
.githooks/commit-msg           requires the session report
.claude/settings.json          allow-list and hook registration
.claude/hooks/guard.sh         the command guard
.claude/agents/*.md            reviewer, product-owner, blind-tester
.claude/skills/*/SKILL.md      the loop, scaffolds, quality, docs, product, scale
.opencode/ + opencode.json     free-agent tool config and guard plugin (optional)
docker-compose.yml  docker/    all services, nothing installed on the host
azure-pipelines*.yml  cicd/    CI and CD
graphify-out/                  knowledge graph (generated)
```
