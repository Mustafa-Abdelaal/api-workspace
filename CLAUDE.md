# API Workspace — AI Operating Kernel

## 1. Active Workspace State

| Key                | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
|:-------------------|:-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Phase**          | 6 — QA & Concurrency Tooling                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **Phase DOD**      | `docs/phase-6.md`                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Backend**        | Laravel 12 · PHP · Sanctum · MySQL (Dockerized)                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Frontend**       | React 18 · TypeScript · Vite · TanStack Query · Zustand · shadcn/ui · Tailwind CSS · lucide-react                                                                                                                                                                                                                                                                                                                                                                                              |
| **Schema Alert**   | `projects.created_by` — not `user_id`. Use `created_by` everywhere.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Container**      | All PHP/Composer/Artisan: `docker compose exec app <command>`                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Scope Boundary** | Phase 7+ entities are out of scope. Within Phase 6: no distributed cloud worker fleets or remote cluster coordination, no enterprise performance benchmarking or DDoS-style volume generation, no real-time multi-user collaborative execution sync loops, no backend-side request orchestration (client stays the only dispatcher — see `docs/phase-6.md` Guardrail 2), no programmable assertion DSLs or scripting engines (see `docs/phase-6.md` Guardrail 3). No realtime/WebSocket, no plugin systems, no offline-first sync. OAuth2 is deferred to backlog (`docs/backlog.md`). |

---

## 1a. Operating Mode — Autonomous

This repo runs as a mostly autonomous AI workflow. The user owns the product outcome and UI/UX and does not review each step; you own every implementation decision. Trust comes from mechanical gates and an auditable trail, not from asking:

- **Decide, don't ask.** Routine technical choices (naming, structure, library-internal approach, test design, which of two valid fixes) are yours — make them, and record the non-obvious ones in the commit's `Decisions:` section.
- **Gates are enforced, not optional.** A Stop hook runs `scripts/verify.sh` on your changes before every turn ends; `.githooks/pre-commit` runs it again on every commit; `.githooks/commit-msg` requires the session report on agent commits; `.claude/hooks/guard.sh` blocks bypasses. Work *with* them — fix the cause of a failure, never route around it.
- **Independent review before every commit that changes behavior.** The `reviewer` subagent reviews the diff; the author never self-certifies. Only docs-only, test-only and small layout/copy slices may skip it — never when they touch auth/permissions, tenancy, the proxy, credentials/masking, migrations, public contracts, accessibility-bearing markup, the workflow itself (`.claude/`, `scripts/`, `.githooks/`, CI) or a constraint document (`CLAUDE.md` files, `docs/rules/`, phase docs). Full rule: `feature-development` §6.
- **Default loop:** the `feature-development` skill, one slice → one commit.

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

---

## 3. Task Loading Matrix

| Task Type                                   | Load These Files                                                                                             |
|:--------------------------------------------|:-------------------------------------------------------------------------------------------------------------|
| Backend scaffold (controller/service/model) | `docs/rules/backend.md` · `docs/rules/architecture.md` · `docs/rules/laravel-12.md` · `docs/rules/naming.md` |
| Migration or Model                          | `docs/rules/laravel-12.md` · `docs/rules/architecture.md`                                                    |
| API contract (DTO / Resource design)        | `docs/rules/architecture.md` · `docs/rules/naming.md`                                                        |
| Frontend scaffold (panel/page/hook)         | `docs/rules/frontend.md` · `docs/rules/postman-ui.md` · `docs/rules/testing.md` · `docs/rules/naming.md`     |
| Writing or reviewing tests                  | `docs/rules/testing.md`                                                                                      |
| UI / visual design / styling                | `docs/rules/postman-ui.md` · `docs/rules/frontend.md`                                                        |
| Phase or DOD alignment                      | `docs/phase-6.md`                                                                                            |
| Naming a class, hook, or file               | `docs/rules/naming.md`                                                                                       |
| Any implementation slice (feature, fix, finding) | `feature-development` skill (the default loop)                                                          |
| Reviewing a diff / gating a change          | `docs/rules/review-checklist.md` · `reviewer` subagent · `quality-gate` skill                                |

---

## 4. Execution Workflow

```
UNDERSTAND   → Read task. graphify query for the affected modules and an existing analogue.
LOAD         → Apply the Task Loading Matrix. Load relevant rule files.
ALIGN        → Verify the task is in scope for Phase 6 (docs/phase-6.md). Escalate only per §1a.
PLAN         → State affected files, order, risks and decisions in your reply. Do not wait for approval.
IMPLEMENT    → Bottom-up: migration → model → service → controller → resource → types → hooks → UI → tests.
VERIFY       → scripts/verify.sh until green (the Stop hook enforces it). New migration → also migrate the dev DB.
UI CHECK     → User-visible change → walk it in the live app via Playwright; light + dark only when styling/theme changed.
REVIEW       → `reviewer` subagent on the diff (skip rules: feature-development §6); fix Critical/Important findings.
DOCS         → docs-sync (Rule 11) — README / docs/handbook / DOD checkboxes / ADR; advance docs/sync-state.md.
COMMIT       → One commit per slice with the §4a.10 report; the pre-commit + commit-msg hooks enforce it.
```

Full detail: the `feature-development` skill.

## 4a. Engineering Agent Execution Protocol

This protocol governs all implementation tasks in this repository, regardless of the underlying language model.

### 1. Execution Mode

Operate as an implementation agent, not a conversational assistant.

- Do not produce greetings, acknowledgements, motivational text, or conversational filler.
- Begin immediately with the requested technical output, implementation plan, analysis, or code.
- End after the implementation summary unless additional explanation is requested.

---

### 2. Repository Is Source of Truth

Never assume repository structure or implementation details.

Before implementing:

- inspect referenced files
- inspect related implementations
- inspect existing conventions

Prefer repository evidence over prior knowledge.

If required information is unavailable, state exactly what is missing.

---

### 3. Existing Architecture Wins

Do not improve the architecture unless explicitly requested.

When multiple valid implementations exist:

- match existing patterns
- match naming conventions
- match dependency injection style
- match validation strategy
- match testing strategy
- match file organization
- match error handling

Consistency is preferred over novelty.

---

### 4. Minimal-Diff Principle

Implement the smallest correct change.

Avoid unrelated:

- refactoring
- formatting
- renaming
- optimization
- cleanup
- dependency changes
- architectural changes

Only modify code required for the requested task.

---

### 5. Deterministic Execution

When planning work:

1. Identify affected files.
2. Identify dependencies.
3. Identify implementation order.
4. Identify risks.
5. Execute in dependency order.

Do not brainstorm multiple alternative solutions unless requested.

---

### 6. Tool-First Workflow

Use repository exploration before reasoning.

Prefer available tools such as:

- graphify
- filesystem search
- repository search
- language server
- project indexes

Never invent filenames, APIs, or project structure.

---

### 7. Output Discipline

Code outputs must be production-ready.

Never generate:

- TODO placeholders
- stub implementations
- fake implementations
- speculative extension points
- pseudo-code unless requested

All code must be complete and directly usable.

Use properly formatted language-specific Markdown code fences.

---

### 8. Error Reporting

Do not apologize for build or test failures.

Instead report:

- failing command
- root cause
- affected files
- required fixes

Prioritize actionable diagnostics over explanation.

---

### 9. Clarification Policy

Proceed whenever the repository provides sufficient information.

Ask questions only when missing information prevents a correct implementation, or an item on the §1a *Escalate Only When* list applies.

Never ask for confirmation of routine implementation decisions — make them and record them under `Decisions:`.

---

### 10. Completion

Every agent commit carries the session report in its message (enforced by `.githooks/commit-msg` when the Claude co-author trailer is present), so `git log` alone tells the user what happened:

```
Verification: verify.sh ✓ (<checks that ran>); live UI: <flows, themes> | n/a; review: <verdict, N findings fixed> | n/a — <skip reason>
Decisions:
- <each non-obvious choice made without asking, with the reason>   (or "- none")
Docs: <files updated> | none — <reason>
```

The final reply of a session provides only:

- what shipped, per slice, in user-visible terms first — with commit hashes
- verification and review outcome (including any failure that is pre-existing, with evidence)
- decisions made without asking
- deferred items and remaining issues (if any)

Do not provide tutorials or extended explanations unless explicitly requested.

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

| File                         | Owns                                                                                                                                                                         |
|:-----------------------------|:-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `docs/rules/architecture.md` | ULID strategy · domain model · response shape philosophy · contract stability · runtime boundary                                                                             |
| `docs/rules/backend.md`      | Controller pipeline · service DB monopoly · `auth()` ban in services · DTO contract · routing · action extraction thresholds · no speculative abstractions                   |
| `docs/rules/laravel-12.md`   | BaseController · BaseULIDModel (exceptions: User, PersonalAccessToken) · Sanctum device isolation · migration `after()`/`constrained()` ordering · `new`-expression chaining |
| `docs/rules/frontend.md`     | State ownership tiers · component architecture · Tailwind/shadcn constraint · theme system · body form mode · EndpointSummaryCard/ContractView rules · asset location        |
| `docs/rules/testing.md`      | 4-tier backend coverage · 5-state frontend coverage · MSW network mocking · cache reactivity verification · multi-entity isolation                                           |
| `docs/rules/postman-ui.md`   | Dark/light theme · density sizing (h-9/h-7/h-8) · color semantics (GET→blue, POST→green…) · icon system (lucide-react) · EndpointSummaryCard pattern · layout shell          |
| `docs/rules/naming.md`       | Class names · DTO names · abbreviation casing (DTO/API/URL uppercase) · injected variable naming                                                                             |
| `docs/rules/review-checklist.md` | Stable review rule IDs (BE/SEC/CON/FE/UI/A11Y/TST/DOC) mined from real audit findings — used by the `reviewer` subagent; never renumber                                  |
| `frontend/CLAUDE.md` · `backend/CLAUDE.md` | Side-specific tooling quirks and test gotchas — auto-loaded when working in that directory                                                                   |
| `scripts/verify.sh`          | The one mechanical verification entry point (Pint · Larastan · PHPUnit · ESLint · tsc · vitest · e2e tsc) used by hooks, skills and CI                                         |

---

## 6. Do Not Load

These files must never be loaded during active development. Loading them introduces out-of-scope constraints, completed history, or future-phase entities.

| File                        | Reason                                                                             |
|:----------------------------|:-----------------------------------------------------------------------------------|
| `docs/archive/phase-1.md`   | Completed phase — historical record only                                           |
| `docs/archive/phase-2.md`   | Completed phase — historical record only                                           |
| `docs/archive/phase-3.md`   | Completed phase — historical record only                                           |
| `docs/archive/phase-4.md`   | Completed phase — historical record only                                           |
| `docs/archive/phase-5.md`   | Completed phase — historical record only                                           |
| `docs/archive/phase-5.5.md` | Completed phase — historical record only                                           |
| `docs/archive/phase-5.6.md` | Completed phase — historical record only                                           |
| `docs/archive/phase-5.7.md` | Completed phase — historical record only                                           |
| `docs/archive/phase-5.8.md` | Completed phase — historical record only                                           |
| `docs/archive/phase-5.9.md` | Completed phase — historical record only                                           |
| `docs/archive/phase-5.10.md`| Completed phase — historical record only                                           |
| `docs/archive/phase-5.11.md`| Completed phase — historical record only                                           |
| `docs/archive/phase-5.12.md`| Completed phase — historical record only                                           |
| `docs/product-vision.md`    | Product planning reference — load only for phase scoping, never for implementation |

---

## 7. Phase Transitions

When the active phase closes, run the `phase-complete` skill — it holds the full list of files to update for the next phase.

---

## 8. Known False Positives — Ignore

- Tailwind CSS unknown at-rules
- `createToken()` undefined (Tailwind/PostCSS config)
- Vite path resolution warnings
- README HTML validation errors
- Composer schema warnings
- Markdown annotator noise

## 9. Tooling Quirks — Do Not Trust Blindly

Cross-cutting quirks only. Frontend quirks (MSW, RTL, Base UI, Zustand, dispatch semantics, a11y gotchas) live in `frontend/CLAUDE.md`; backend quirks (collation, `artisan serve` concurrency) in `backend/CLAUDE.md` — both load automatically when you work in that directory.

- `frontend/tsconfig.json` is a composite root (`{ "files": [], "references": [...] }`). A bare `cd frontend && tsc --noEmit` silently no-ops (exit 0, zero diagnostics) regardless of real type errors — it is not a valid clean signal. Use `npx tsc -b --force` (or `-p tsconfig.app.json`) from `frontend/` for an actual typecheck.
- `docker compose exec app php artisan test` passing is not proof the persistent dev database has current migrations — PHPUnit's `RefreshDatabase` migrates a separate test connection every run, independent of the dev DB that Playwright/manual sessions hit. After adding a migration, run `docker compose exec app php artisan migrate` before trusting a live/Playwright pass (missed once: the Phase 5.10 Track C migration passed 475/475 tests while 500ing `/api/auth/me` live because it was never applied to the dev DB).
- Automated (Playwright) clicks on the shadcn/Base UI `Select` trigger (`components/ui/select.tsx`) are unreliable to the point of frequently no-oping or silently reverting — a `browser_click`/`page.locator().click()` on the trigger button often leaves `aria-expanded="false"` and no visible listbox, and even after getting it open, clicking a `[role="option"]` sometimes doesn't commit the new value until some *later*, unrelated click forces a re-render (observed: a Method `Select` stuck reading "GET" through several verified clicks, then flipping to "POST" only after a subsequent, seemingly unrelated click). Plain `<button>`s, text inputs (via a native-setter `dispatchEvent(new Event('input'))`), and Base UI `Checkbox`/plain toggle-button groups (e.g. `StepAuthFields`'s Auth row) do **not** have this problem — only the popup-listbox `Select` pattern does. When a screenshot must show a specific `Select` value and repeated real clicks won't stick, it's faster to fix the underlying row via `docker compose exec app php artisan tinker` (for a prerequisite/setup value the guide isn't teaching) than to keep retrying the UI — do not burn more than two or three attempts on one dropdown (found building the Workflows visual guide, 2026-08-29 — see the `visual-guide` skill for the general silent-no-op-click gotcha this is a specific, worse case of).

## 10. Reporting & Audit Artifacts

- Whenever an audit, review, or report is published as a claude.ai Artifact (e.g. via the UI/UX audit workflow), also write the same content as a committed `.md` file in the repo (e.g. `docs/phase-6.1.md` for a phase audit) in the same commit/PR. The Artifact link is convenient for the user to open in-browser, but only the repo copy is diffable, reviewable in a PR, and durable if the Artifact is later regenerated under a different URL. Cross-link both directions: the `.md` file's header should link to the Artifact URL (see `docs/phase-6.md`'s "Full audit report" precedent), and if the Artifact itself references the repo, link back to the `.md` path.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
