# API Workspace — AI Operating Kernel

## 1. Active Workspace State

| Key | Value |
| :--- | :--- |
| **Phase** | 8 — Auth, Interop & Source Sync |
| **Phase DOD** | `docs/phase-8.md` |
| **Backend** | Laravel 12 · PHP · Sanctum · MySQL (Dockerized) |
| **Frontend** | React 18 · TypeScript · Vite · TanStack Query · Zustand · shadcn/ui · Tailwind CSS · lucide-react |
| **Schema Alert** | `projects.created_by` — not `user_id`. Use `created_by` everywhere. |
| **Container** | All PHP/Composer/Artisan: `docker compose exec app <command>`. The Vite dev server runs as the `frontend` service (Node 22, packages in a Docker volume; `docker compose port frontend 5173` prints its host port) and Playwright's release-gate suite as `docker compose run --rm e2e`. Mechanical checks (`scripts/verify.sh`) run ESLint, tsc and Vitest in the memory-capped `frontend-check` container, so the host needs only Docker. |
| **Scope Boundary** | Phase 9+ entities are out of scope. Within Phase 8: no backend-side request orchestration (client stays the only dispatcher — OAuth2 token requests included), no scripting environments (pre-/post-request scripts were moved back to `docs/backlog.md` on 2026-10-05), no programmable assertion DSLs, no distributed worker fleets or load benchmarking (see `docs/phase-8.md` Guardrails). OAuth2 (Track C) started only after its ADR was confirmed by the user. Source Sync (Track F) is `docs/source-sync.md` as ADRs 027–033, 037 and 038 settle it: one OpenAPI importer behind the token push and a manual OpenAPI file import; with the project code the sync route is the one sanctioned write path without a user (it acts as the integration), and with a member's personal sync code it acts as that member (ADR 037); a shared synced endpoint absent from every shared contract is permanently deleted, behind a 409 mass-delete safety net, and hand-made rows never are; a member's local-only rows are deleted only on expiry, on member removal or when their own local contract drops them, and a personal push never deletes shared rows (ADR 037); in a project with an integration, synced rows have a source layer that is read-only in the UI and a team layer: no OpenAPI import (push or file) writes the team layer after create; only the Postman enrich import does (ADR 038 §6); no snapshots of the raw spec, run-history table, adoption or server-side read-only guards (ADR 028). Its Phase 2 (per-environment contracts, F9–F15) is in scope exactly as ADR 031 and ADR 037 define it: one stored mapped contract per environment, presence derived from them, field-level differences in the UI, and no per-environment base URL; F17–F23 add a selected environment per account, personal sync codes, private `local` environments that expire 24 hours after their last push, and real deletion. Permission grain stays "may edit this project" (ADR 025). No realtime/WebSocket, no plugin systems, no offline-first sync. Backlog items (`docs/backlog.md`) stay out until promoted. |

---

## 1a. Operating Mode — Autonomous

This repo runs as a mostly autonomous AI workflow. The user owns the product outcome and UI/UX and does not review each step; you own every implementation decision. Trust comes from mechanical gates and an auditable trail, not from asking:

- **Decide, don't ask.** Routine technical choices (naming, structure, library-internal approach, test design, which of two valid fixes) are yours — make them, and record the non-obvious ones in the commit's `Decisions:` section.
- **Checks only when code changed (hard rule, owner 2026-10-23).** A session that changed no code file (anything under `backend/`, `frontend/`, `e2e/`, or the root JS/TS config) runs no verification at all: not `verify.sh`, not test suites. Reading, planning, product work and docs-only edits are not checked. Other sessions' uncommitted edits in the shared tree are theirs to verify, never a reason to run checks in yours.
- **One full run per feature, never a repeat (hard rule, owner 2026-11-03).** While you build, run only what your change touches (`scripts/verify.sh --fix`: lint, types, the tests related to the changed files) and commit slice by slice; each commit's pre-commit hook runs the same related checks, or skips them when a green run already covered exactly that code. The whole suite runs **once**, at the end of the feature: `scripts/verify.sh --full --fix` on the final code, then the last commit carries a `Feature: complete` line (checked by `commit-msg` against that run). A queue of slices (`batch-run`) gets one full run at the very end. A green run is never repeated for code it already checked: it is recorded by the code files' content, so docs, IDE files and notes don't invalidate it, and a commit of that exact code skips the checks.
- **Gates are enforced, not optional.** `.githooks/pre-commit` runs `scripts/verify.sh --staged` on every commit (skipping when a green run already checked exactly the staged code); `.githooks/commit-msg` requires the session report on agent commits, and a green full run behind `Feature: complete`; `.claude/hooks/guard.sh` blocks bypasses. There is no end-of-turn check: the commit is the gate. Work *with* them — fix the cause of a failure, never route around it.
- **Independent review before every commit that changes behavior.** The `reviewer` subagent reviews the diff; the author never self-certifies. Only docs-only, test-only and small layout/copy slices may skip it — never when they touch auth/permissions, tenancy, the proxy, credentials/masking, migrations, public contracts, accessibility-bearing markup, the workflow itself (`.claude/`, `scripts/`, `.githooks/`, CI) or a constraint document (`CLAUDE.md` files, `docs/rules/`, phase docs). Full rule: `feature-development` §6.
- **Product owner in the loop.** `docs/product/` is the product memory: users, the owner's preferences, a feedback log, shipped features, and the ranked priorities. The `product-owner` subagent reviews every slice that changes what a user sees or can do, alongside the `reviewer` (`feature-development` §6); the `product-owner` skill turns ideas into backlog entries, ranks the backlog and suggests what to build next. Whenever the user states a product opinion, complaint or wish, record it in `docs/product/feedback.md` (their words, dated) in that session, committed with the session's next commit (or a docs-only one at session end). Ranking in `docs/product/priorities.md` never promotes a backlog item.
- **Default loop:** the `feature-development` skill, one slice → one commit.
- **Stop what you start.** Any agent or subagent may start what its work needs: Docker containers, `npm run dev`, a Playwright browser, watchers, tinker or queue processes. When your task is complete, stop everything *you* started, whether the task succeeded or failed. "Complete" means the task, not each turn end, and for a coordinator it means after its last worker has finished. Check what is already running before you start anything, and leave that as you found it. Two timings:
  - Close the Playwright browser and stop dev servers and watchers **before** `verify.sh` or a commit, so they don't compete with test workers.
  - Run `docker compose stop` (only if the containers were down when you began) **last**, after the final `verify.sh` and commit: backend checks need the app container.

  Don't kill MCP server processes; they belong to the session. A coordinator restates this rule in each worker prompt.
- **Keep sessions short.** Context is re-read on every call, so cost grows with session length. Unless the user asked for more in this session, work one batch of related slices per session (≈2–3 commits), then end with the §4a.10 report and suggest the user start a fresh session (`/clear`). Commit reports, `docs/sync-state.md` and the phase doc carry everything the next session needs. A longer queue (a list handed over in one go counts, even "do all of these") runs through the `batch-run` skill, not inline: its coordinator only dispatches fresh worker subagents of ≤3 slices each, so it may run the whole queue in one session.

### Escalate Only When

Stop and ask the user **only** for these. Everything else: proceed.

1. Out-of-phase or out-of-scope work (§1 Scope Boundary), or a product/UX direction the docs don't settle and that would be costly to reverse.
2. Destructive or irreversible data changes: dropping/renaming columns or tables, data-loss migrations, wiping the dev DB.
3. Breaking a public API contract (Rule 10) or changing auth/permission semantics in a way users would notice.
4. Deleting files you didn't create in this session (including untracked ones).
5. Secrets, credentials, `.env` files, signing material.
6. Pushing, tagging, releasing, bumping versions, or anything leaving this machine — unless the user asked for it in this session.
7. Changing the verification gates themselves (`scripts/verify.sh`, `.githooks/`, `.claude/hooks/`, `.claude/settings.json`, `backend/phpstan*.neon`, CI pipelines) or regenerating the PHPStan baseline.
8. Verification still failing after an honest fix attempt, where the only way forward is one of the above.

---

## 2. Non-Negotiable Rules

1. **API contract is source of truth.** Resources and DTOs are semantic contracts — decoupled from ORM models. Never mechanically mirror DB schemas.
2. **Controller pipeline is fixed:** `Authorize → Validate (Form Request) → DTO → Service → Return Resource`. No DB access, no business logic, no raw arrays in controllers.
3. **Services own all DB access.** All queries route through `BaseService::getQuery()`. Services never call `auth()` — the authenticated user is passed in from the controller.
4. **ULIDs only.** All PKs and FKs use ULIDs. Auto-increments and UUIDs are forbidden.
5. **Server state → TanStack Query exclusively.** No `useEffect` fetching, no server data in Zustand. UI state → Zustand exclusively. Component state → `useState` only.
6. **Tailwind + shadcn/ui exclusively.** No CSS files, no inline styles, no competing UI libraries. **lucide-react for all icons** — no UTF-8 character buttons (`✎`, `✕`, `▾`, etc.).
7. **PHPUnit only** (no Pest). Use `RefreshDatabase`. Never mock services. Never modify `tests/bootstrap.php`.
8. **4-tier endpoint coverage required:** `2xx Happy`, `401 Unauth`, `404 Cross-Tenant` (not 403 — hide-existence pattern: `findForUser → findOrFail` returns 404 to authenticated users who don't own the resource), `422 Validation`.
9. **No speculative abstractions.** Forbidden: repositories, query interfaces, abstract factories, CQRS, event sourcing, plugin systems, extensibility hooks.
10. **Additive contracts only.** No field renames, removals, or nullability changes on existing public API resources.
11. **User-facing docs stay in sync.** Any change to a module covered by `README.md`'s Feature Guide or `docs/handbook/` (see `docs/handbook/README.md` for current coverage — currently all modules) — a new option, a changed default, a renamed label, an added/removed permission check, a new run/config field — gets a matching doc update in the same commit/PR. This includes correcting a doc if the change falsifies something it currently claims (e.g. a permission that used to be UI-only becoming server-enforced, or vice versa). Skip only for changes with no user-visible or behavioral effect (refactors, internal renames, test-only changes). See the `docs-sync` skill's Active Documents table.
12. **Never bypass or weaken verification.** No `--no-verify`, no skipped/`.only`/`.skip` tests to get green, no loosened assertions, no `eslint-disable` or `@phpstan-ignore` without a one-line reason on the same line, no baseline regeneration. A check that is wrong gets fixed in the open and called out in `Decisions:`.
13. **JSON is never the only view.** Users must not be forced to read JSON: anywhere the UI shows JSON (bodies, history, examples, config) it offers a human-readable view — `JsonBlock` for read-only displays, a Readable preview or key-value editor for JSON inputs. See `docs/rules/frontend.md` "JSON Is Never the Only View" and review rule `UI-11`.
14. **Form first, JSON only when the user asks (hard rule).** Everything that opens, imports, seeds or restores a body opens in **Form** (typed key-value rows); nothing is shown or entered as JSON by default, and the Raw/JSON editor is an alternative the user switches to. Only a body the rows cannot hold (text, a top-level list, JSON with a bare `{{variable}}` outside a string, a value the rows would round) opens in Raw, because Raw is the only mode that sends it unchanged — choose through `defaultBodyMode()` (`lib/serializeBody.ts`), never hard-code `'raw'`. A stored `body_mode: raw` is not a default either — a saved body opens through `openingBodyMode()`, so it opens in Form whenever the rows can hold it; the user's switch to Raw lasts only for that open tab. Same for any new importer, sync path, restore path or seed. See `docs/rules/frontend.md` "Form First, JSON Opt-In" and review rule `UI-12`.

---

## 3. Task Loading Matrix

| Task Type | Load These Files |
| :--- | :--- |
| Backend scaffold (controller/service/model) | `docs/rules/backend.md` · `docs/rules/architecture.md` · `docs/rules/laravel-12.md` · `docs/rules/naming.md` |
| Migration or Model | `docs/rules/laravel-12.md` · `docs/rules/architecture.md` |
| API contract (DTO / Resource design) | `docs/rules/architecture.md` · `docs/rules/naming.md` |
| Frontend scaffold (panel/page/hook) | `docs/rules/frontend.md` · `docs/rules/postman-ui.md` · `DESIGN.md` · `docs/rules/testing.md` · `docs/rules/naming.md` |
| Writing or reviewing tests | `docs/rules/testing.md` |
| UI / visual design / styling | `DESIGN.md` · `docs/rules/postman-ui.md` · `docs/rules/frontend.md` |
| Phase or DOD alignment | `docs/phase-8.md` |
| Naming a class, hook, or file | `docs/rules/naming.md` |
| Any implementation slice (feature, fix, finding) | `feature-development` skill (the default loop) |
| A queue of more than ~3 slices | `batch-run` skill (coordinator + fresh worker per batch) |
| Reviewing a diff / gating a change | `docs/rules/review-checklist.md` · `reviewer` subagent · `quality-gate` skill |
| What to build next, a feature idea, backlog priority, product fit | `product-owner` skill · `docs/product/` |

---

## 4. Execution Workflow

```
UNDERSTAND   → Read task. graphify query for the affected modules and an existing analogue.
LOAD         → Apply the Task Loading Matrix. Load relevant rule files.
ALIGN        → Verify the task is in scope for Phase 8 (docs/phase-8.md). Escalate only per §1a.
PLAN         → State affected files, order, risks and decisions in your reply. Do not wait for approval.
IMPLEMENT    → Bottom-up: migration → model → service → controller → resource → types → hooks → UI → tests.
VERIFY       → scripts/verify.sh --fix until green (related checks only; the whole suite runs once, at the end of the feature). New migration → also migrate the dev DB.
UI CHECK     → User-visible change → walk it in the live app via Playwright; light + dark only when styling/theme changed.
REVIEW       → `reviewer` subagent on the diff (skip rules: feature-development §6), plus the `product-owner` subagent in parallel when users see a change; fix Critical/Important findings.
DOCS         → docs-sync (Rule 11) — README / docs/handbook / DOD checkboxes / ADR / docs/product; advance docs/sync-state.md.
COMMIT       → One commit per slice with the §4a.10 report; the pre-commit + commit-msg hooks enforce it.
```

Full detail: the `feature-development` skill.

## 4a. Engineering Agent Execution Protocol

1. **Execution mode.** No greetings, acknowledgements or filler; start with the technical output and stop after the summary.
2. **Repository is source of truth.** Inspect the referenced files, related implementations and conventions before implementing; never invent filenames, APIs or structure. If information is missing, say exactly what.
3. **Existing architecture wins.** Don't improve architecture unless asked. Match existing patterns, naming, DI style, validation, testing, file organization and error handling — consistency over novelty.
4. **Minimal diff.** The smallest correct change; no unrelated refactoring, formatting, renaming, optimization, cleanup, dependency or architectural changes.
5. **Deterministic execution.** Identify affected files, dependencies, order and risks, then execute in dependency order. Don't brainstorm alternatives unless asked.
6. **Tool-first.** Explore (graphify, search, language server) before reasoning.
7. **Output discipline.** Production-ready code only: no TODOs, stubs, fake implementations, speculative extension points or pseudo-code; language-tagged code fences.
8. **Error reporting.** Don't apologize; report the failing command, root cause, affected files and required fix.
9. **Clarification.** Proceed when the repo gives enough information; ask only when missing information blocks a correct implementation or §1a *Escalate Only When* applies. Never ask to confirm routine decisions — record them under `Decisions:`.

### 10. Completion

Every agent commit carries the session report in its message (enforced by `.githooks/commit-msg` when the Claude co-author trailer is present), so `git log` alone tells the user what happened:

```
Verification: verify.sh ✓ (<checks that ran>); live UI: <flows, themes> | n/a; review: <verdict, N findings fixed> | n/a — <skip reason>; product: <verdict, N changes> | n/a — <no user-visible change>
Decisions:
- <each non-obvious choice made without asking, with the reason>   (or "- none")
Docs: <files updated> | none — <reason>
```

The final reply of a session provides only (no tutorials or extended explanations unless asked):

- what shipped, per slice, in user-visible terms first — with commit hashes
- verification and review outcome (including any failure that is pre-existing, with evidence)
- decisions made without asking
- deferred items and remaining issues (if any)

## Engineering Priorities

When rules conflict, follow this order:

1. Correctness
2. Existing repository conventions
3. API contract stability
4. Minimal implementation
5. Performance
6. Readability
7. Maintainability
8. Extensibility

Never sacrifice a higher priority to improve a lower one.

---

## 5. Canonical Rule Index

| File | Owns |
| :--- | :--- |
| `docs/rules/architecture.md` | ULID strategy · domain model · response shape philosophy · contract stability · runtime boundary |
| `docs/rules/backend.md` | Controller pipeline · service DB monopoly · `auth()` ban in services · DTO contract · routing · action extraction thresholds · no speculative abstractions |
| `docs/rules/laravel-12.md` | BaseController · BaseULIDModel (exceptions: User, PersonalAccessToken) · Sanctum device isolation · migration `after()`/`constrained()` ordering · `new`-expression chaining |
| `docs/rules/frontend.md` | State ownership tiers · component architecture · Tailwind/shadcn constraint · theme mechanics (class, storage, default) · body input modes · variable resolution · EndpointSummaryCard data wiring · ContractView rules · asset location |
| `docs/rules/testing.md` | 4-tier backend coverage · 5-state frontend coverage · MSW network mocking · cache reactivity verification · multi-entity isolation |
| `docs/rules/postman-ui.md` | Layout principles · density sizing (h-6…h-9 per element) · color semantics (GET→blue, POST→green…) · icon system (lucide-react) · EndpointSummaryCard content · tab dots · Form-First input |
| `DESIGN.md` | Visual system: Wanderer/Duelist palettes · typography · elevation · shapes/radius · component styling · layout band order |
| `docs/rules/naming.md` | Class names · DTO names · abbreviation casing (DTO/API/URL uppercase) · injected variable naming |
| `docs/product/` | Product memory owned by the `product-owner` skill: users, owner preferences, feedback log, shipped features, ranked priorities |
| `docs/rules/review-checklist.md` | Stable review rule IDs (BE/SEC/CON/FE/UI/A11Y/TST/DOC) mined from real audit findings — used by the `reviewer` subagent; never renumber |
| `frontend/CLAUDE.md` · `backend/CLAUDE.md` | Side-specific tooling quirks and test gotchas — auto-loaded when working in that directory |
| `scripts/verify.sh` | The one mechanical verification entry point (Pint · Larastan · PHPUnit · ESLint · tsc · vitest · e2e tsc) used by hooks, skills and CI |

---

## 6. Do Not Load

Never load `docs/archive/**` (completed phases — historical record only) during active development; it introduces completed history and out-of-scope constraints. Load `docs/product-vision.md` only for phase scoping, never for implementation.

---

## 7. Phase Transitions

When the active phase closes, run the `phase-complete` skill — it holds the full list of files to update for the next phase.

---

## 8. Known False Positives — Ignore

IDE/annotator noise, not real errors: Tailwind unknown at-rules, `createToken()` undefined (Tailwind/PostCSS config), Vite path-resolution warnings, README HTML validation, Composer schema warnings, Markdown annotator warnings.

## 9. Tooling Quirks — Do Not Trust Blindly

Cross-cutting quirks only. Frontend quirks (MSW, RTL, Base UI, Zustand, dispatch semantics, a11y gotchas) live in `frontend/CLAUDE.md`; backend quirks (collation, `artisan serve` concurrency) in `backend/CLAUDE.md` — both load automatically when you work in that directory.

- `frontend/tsconfig.json` is a composite root (`{ "files": [], "references": [...] }`). A bare `cd frontend && tsc --noEmit` silently no-ops (exit 0, zero diagnostics) regardless of real type errors — it is not a valid clean signal. Use `npx tsc -b --force` (or `-p tsconfig.app.json`) from `frontend/` for an actual typecheck.
- `docker compose exec app php artisan test` passing is not proof the persistent dev database has current migrations — PHPUnit's `RefreshDatabase` migrates a separate test connection every run, independent of the dev DB that Playwright/manual sessions hit. After adding a migration, run `docker compose exec app php artisan migrate` before trusting a live/Playwright pass (missed once: the Phase 5.10 Track C migration passed 475/475 tests while 500ing `/api/auth/me` live because it was never applied to the dev DB).
- Automated (Playwright) clicks on the shadcn/Base UI `Select` (`components/ui/select.tsx`) are unreliable: the trigger click often no-ops (`aria-expanded="false"`, no listbox), and a clicked `[role="option"]` may not commit until a later, unrelated re-render. Plain buttons, text inputs (native-setter + `dispatchEvent(new Event('input'))`), `Checkbox` and toggle-button groups are fine. When a screenshot needs a specific `Select` value, stop after two or three attempts and set the prerequisite row via `docker compose exec app php artisan tinker` (see the `visual-guide` skill's silent no-op click gotcha).
- Scripted keyboard walks (Playwright) give false failures: Base UI dialogs redirect focus asynchronously, so back-to-back `Tab` presses appear to escape the focus trap (wait ~150 ms between keys), and `Control+Shift+n` sends `key: 'n'` where a real browser sends `'N'`, so every Ctrl+Shift shortcut looks dead unless the letter is upper-case (`Control+Shift+N`).

## 10. Reporting & Audit Artifacts

- An audit, review or report published as a claude.ai Artifact also gets a committed `.md` copy in the same commit (e.g. `docs/audits/<date>-<name>/report.md`) — only the repo copy is diffable and durable if the Artifact is regenerated. Cross-link both ways: the `.md` header links the Artifact URL (precedent: `docs/audits/2026-08-24-v1-launch-role-based-audit/report.md` header), and the Artifact links back to the `.md` path.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
