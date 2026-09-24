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

---

## 4. Execution Workflow

```
UNDERSTAND   → Read task. Identify domain, layer, and affected files.
LOAD         → Apply the Task Loading Matrix. Load relevant rule files.
ALIGN        → Verify the task is in scope for Phase 6 (docs/phase-6.md).
PLAN         → State affected files. Note dependency risks. Confirm approach.
IMPLEMENT    → Bottom-up: migration → model → service → controller → resource → tests.
TEST         → Run targeted test subset: docker compose exec app php artisan test --filter=...
VERIFY       → State which DOD items are satisfied. Update docs if contracts shifted, including `README.md`/`docs/handbook/` per Rule 11 if user-facing behavior changed.
```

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

Ask questions only when missing information prevents a correct implementation.

Never ask for confirmation of routine implementation decisions.

---

### 10. Completion

After implementation provide only:

- modified files
- verification performed
- remaining issues (if any)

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

---

## 6. Do Not Load

These files must never be loaded during active Phase 5 development. Loading them introduces out-of-scope constraints, completed history, or future-phase entities.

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

## 7. Phase Reference Index — Update When Transitioning Phases

All locations that must be updated when Phase 6 completes and Phase 7 (name TBD — see `docs/product-vision.md` for scoping) begins:

| File                                       | What to Change                                                                  |
|:-------------------------------------------|:--------------------------------------------------------------------------------|
| `CLAUDE.md` Section 1 Phase row            | `6 — QA & Concurrency Tooling` → `7 — <name>`                                  |
| `CLAUDE.md` Section 1 Phase DOD row        | `phase-6.md` → `phase-7.md`                                                    |
| `CLAUDE.md` Section 1 Scope Boundary row   | Update out-of-scope entities (Phase 8+ = future)                               |
| `CLAUDE.md` Section 3 Task Matrix          | `phase-6.md` → `phase-7.md`                                                    |
| `CLAUDE.md` Section 4 Workflow ALIGN step  | `Phase 6` → `Phase 7`                                                          |
| `CLAUDE.md` Section 6 Do Not Load table    | Add `docs/archive/phase-6.md` row                                              |
| `.claude/skills/project-planning/SKILL.md` | Load section + Phase Validation: update phase number and hard-stop entity list |
| `.claude/skills/quality-gate/SKILL.md`     | Load section: `phase-6.md` → `phase-7.md`                                     |
| `.claude/skills/phase-gate/SKILL.md`       | Load section + Minimum Rules: update phase number and entity list              |
| `.claude/skills/phase-complete/SKILL.md`   | Load section: update phase reference                                           |
| `.claude/skills/docs-sync/SKILL.md`        | Active Documents table: `phase-6.md` → `phase-7.md`                           |
| `docs/archive/README.md`                   | Contents table: add `phase-6.md` row                                           |

---

## 8. Known False Positives — Ignore

- Tailwind CSS unknown at-rules
- `createToken()` undefined (Tailwind/PostCSS config)
- Vite path resolution warnings
- README HTML validation errors
- Composer schema warnings
- Markdown annotator noise

## 9. Tooling Quirks — Do Not Trust Blindly

- `frontend/tsconfig.json` is a composite root (`{ "files": [], "references": [...] }`). A bare `cd frontend && tsc --noEmit` silently no-ops (exit 0, zero diagnostics) regardless of real type errors — it is not a valid clean signal. Use `npx tsc -b --force` (or `-p tsconfig.app.json`) from `frontend/` for an actual typecheck.
- `docker compose exec app php artisan test` passing is not proof the persistent dev database has current migrations — PHPUnit's `RefreshDatabase` migrates a separate test connection every run, independent of the dev DB that Playwright/manual sessions hit. After adding a migration, run `docker compose exec app php artisan migrate` before trusting a live/Playwright pass (missed once: the Phase 5.10 Track C migration passed 475/475 tests while 500ing `/api/auth/me` live because it was never applied to the dev DB).
- The shared `Checkbox` primitive (`frontend/src/components/ui/checkbox.tsx`, `@base-ui/react/checkbox`) puts a caller-supplied `id` on its internal hidden native `<input>` (position: fixed, 1×1px, clipped) — not on the visible interactive `role="checkbox"` span. A sibling `<Label htmlFor={id}>` pairing therefore natively associates with the hidden, non-actionable input, not the visible box (found in Phase 5.12 Track 2). Use `aria-labelledby` on the `Checkbox` + an explicit `onClick` on the `Label` instead of `id`/`htmlFor`.
- When an MSW handler backs a fan-out call (N simultaneous requests to the same route — e.g. `thread_count` concurrent threads in the Scenario Suite Runner, Phase 6), a single closure-captured `resolve` variable gets silently overwritten on each invocation; calling it once only resolves the *last* captured promise and the rest hang forever, making `Promise.all`-based code never settle. Collect resolvers into an array (`resolveCalls.push(...)` inside the handler) and resolve all of them, instead of assigning to one `let resolve` (found writing `useRunScenarioSuite.test.ts`/`ScenarioRunResultsPanel.test.tsx`, Phase 6).
- MSW string route patterns can't contain literal `{`/`}` characters — `http.get('https://{{env}}.example.com/path', ...)` throws `Unexpected OPEN, expected CLOSE` from `path-to-regexp` at match time, because it parses `{`/`}` as its own optional-group syntax, not literal text. When a test needs to mock a URL containing an unresolved `{{variable}}` token (e.g. verifying `interpolate()` leaves unmatched markers in place), use a `RegExp` handler instead: `http.get(/^https:\/\/\{\{env}}\.example\.com\/path$/, ...)` (found writing the Base URL interpolation regression test, Phase 5.13 Track 4).
- `docker compose up` starts the backend via plain `php artisan serve` (see `docker/php/Dockerfile`), which Laravel's `ServeCommand` silently forces to a **single** worker/request-at-a-time unless `--no-reload` is passed — any concurrency test run against it that way (e.g. a Scenario Suite `thread_count: 50` batch) will always come back serialized (response durations increase near-linearly per thread) with no real overlap, regardless of whether the target endpoint has a genuine race. To actually exercise concurrency locally, run a second `php artisan serve --no-reload` process with `PHP_CLI_SERVER_WORKERS=<N>` set (e.g. via a disposable `docker compose run -d --rm -p <port>:<port> -e PHP_CLI_SERVER_WORKERS=8 app php artisan serve --port=<port> --no-reload` sibling container) and point the test at that port instead (found verifying Race Condition Detection live, Phase 6 — see `docs/phase-6.md` for the full repro).
- Every frontend test defaults `window.electronAPI` to a truthy stub (`frontend/src/test/setup.ts`'s global `beforeEach`), so `dispatch()` (`lib/requestDispatcher.ts`) always takes the direct-fetch branch (`dispatchDirect`) in tests, never the browser build's `POST /proxy/dispatch` branch, unless a test explicitly `delete`s `window.electronAPI` first (as `requestDispatcher.test.ts` does per-describe-block). A new dispatch()-consuming feature tested by mocking `/proxy/dispatch` via MSW will silently miss every request — MSW logs `intercepted a request without a matching request handler` for the real target URL, and the real fetch call then fails with a generic network error — instead mock the target URL directly (`http.get('https://example.com/...', ...)`), matching every other dispatch-consuming test in the suite (found writing the Scenario Step Dry Run feature's tests, Phase 6).
- Wrapping a component tree in `@dnd-kit/core`'s `DndContext` (needed for any new drag-and-drop feature) renders a second, always-present element with `role="status"` (`DndLiveRegion`, a visually-hidden `aria-live="assertive"` div for screen-reader drag announcements — empty unless a real drag is in progress). Any pre-existing test in that tree using `screen.getByRole('status')` — a single-match query — starts throwing "Found multiple elements with the role 'status'" the moment `DndContext` is added, even though nothing about that test's own feature changed. Fix by disambiguating: `screen.getAllByRole('status').find((el) => el.textContent)` instead of `getByRole('status')` (found adding `DndContext` to `ScenarioSuiteFormModal` for step drag-reorder, Phase 6 — broke 2 pre-existing dry-run status assertions in `ScenarioSuiteFormModal.test.tsx`).
- Every Form/Raw toggle built per the "Form-First Input Principle" (`docs/rules/postman-ui.md`) uses the same `role="tab"` labels ("Form"/"Raw") — the moment a second toggle exists in the same rendered tree (e.g. `ScenarioStepCard`'s Body toggle and Assertions toggle both mounted at once), `screen.getByRole('tab', { name: 'Raw' })` throws "Found multiple elements". Scope by the toggle's `role="tablist"` `aria-label` instead: `within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name: 'Raw' })` (found adding the Assertions row editor alongside the already-shipped Body row editor, Phase 6.1).
- `VariableInput`'s opt-in `chips` mode (`frontend/src/features/request/components/VariableInput.tsx`) renders `{{var}}` tokens as an overlay and hides the real `<input>` at `opacity-0` while unfocused — a test asserting on the visible value via `getByText('{{varName}}')` only finds it when `chips` is enabled AND the input isn't focused; the real `<input>`'s value is unaffected and still queryable via `getByRole('textbox')`/`getByDisplayValue` regardless of chip mode (Phase 6.1).
- `useUIStore` (`frontend/src/lib/store.ts`) is module-scoped and lives for a whole test *file's* run, not just one test — any field lacking a `beforeEach(() => resetUIStore())` silently carries its value from one test into the next within the same file (tests run sequentially, no isolation between them). `ScenarioSuiteFormModal.test.tsx` had no `resetUIStore()` call at all until Phase 6.1's remembered-Body/Assertions-mode fix (Finding F-04) added module-scoped `defaultStepBodyMode`/`defaultStepAssertionsMode` — an earlier test clicking the Raw tab would otherwise leak into a later, unrelated test's freshly-added step. Any new Zustand field that a component reads to seed its *initial* render state (not just a live selector) needs `resetUIStore()` in every describe block's `beforeEach` in files that exercise it, matching the existing convention already used in `ScenarioSuitePanel.test.tsx`/`useRunScenarioSuite.test.ts` (found fixing Findings F-03/F-04, Phase 6.1).
- An effect that seeds UI state once a query resolves must gate on the *last* query in a dependent chain, not the first — `BodyEditor.tsx`'s DTO-seed-on-mount effect (Phase 6.2 P0-4) originally fired on `dto?.id` alone (`useDTOQuery`), but `dtoFields` comes from a second, chained query (`useFieldListForDTO(dto?.id)`) that only starts once `dto?.id` resolves and is still in flight at that exact render. Seeding immediately on `dto?.id` changing wrote an empty form from the not-yet-loaded `dtoFields`, then never retried since the effect's seed-once guard had already fired. Fix: gate seeding on both queries having settled (`isSuccess || isError` on each), not just the first one resolving (found implementing P0-4, Phase 6.2 — caught by a test awaiting the seeded rows rather than the click-triggered path).
- `useGoverningEnvironment(projectId)` (`frontend/src/hooks/useGoverningEnvironment.ts`, Phase 6.2 P0-6) resolves the global `activeEnvironmentId` (`useUIStore`) against `useEnvironmentList(projectId)` — an async TanStack Query — instead of trusting the ID directly, so a mutation keyed off its result (e.g. `useRunScenarioSuite.ts`'s `useUpsertEnvironmentVariable(governingEnvironmentId)`) resolves to `null`/disabled on the very first render, before that query has settled. A test that calls `renderHookWithProviders()` then immediately fires the action in the next line (no `await waitFor(...)` in between) races this and silently no-ops the mutation instead of hitting the expected endpoint. Fix: `await waitFor(() => expect(queryClient.getQueryData(environmentListQueryKey(projectId))).toBeDefined())` before firing the action — mirrors how a real Run dialog mount has time to let the query settle before a user can physically click Run (found writing the P0-5/P0-6 regression tests, Phase 6.2 — one pre-existing extraction-persistence test in `useRunScenarioSuite.test.ts` needed this added once its implicit dependency on `activeEnvironmentId` became an explicit async membership check).
- This database's default connection collation is `utf8mb4_unicode_ci` (`backend/config/database.php`) — a **case-insensitive** collation, so a plain `Rule::unique('table','column')->where(...)` or a plain composite unique index on a `string` column already treats `'Content-Type'` and `'content-type'` as the same value, with no `LOWER()`/generated column needed. Don't reach for a generated/virtual column to enforce case-insensitive uniqueness on a string column in this codebase unless that column was explicitly given a case-sensitive (`_bin`/`_cs`) collation override — check the migration first (found designing the `project_default_headers.(project_id, key)` unique index, Phase 6.2 P0-2 — see ADR 021).
- `frontend/src/lib/urlUtils.ts`'s `isPrivateHost()` does `new URL(url)` in a try/catch and returns `false` whenever the URL fails to parse — so a URL that still contains an unresolved `{{var}}` or a bare `{token}` (never a valid URL) always routes through `dispatchViaProxy` in `requestDispatcher.ts`, never `dispatchDirect`, regardless of whether the real target is actually a private/localhost host. This is why the backend proxy's own Laravel validation ("The url field must be a valid URL.") is the thing that used to leak into the UI verbatim for such URLs, not a browser-level `fetch()` error — fixed at the message layer, not the routing layer, by `describeUnresolvedUrl()` (found implementing P0-3, Phase 6.2 — routing itself is unaffected and correct as-is, since a proxy attempt against a malformed URL fails the same way a direct one would).
- Converting a fixed-width flex-sibling panel to an `absolute`-positioned overlay does **not**, by itself, stop its footprint from occluding whatever's underneath it while it's open — a flex-1 row (e.g. the request bar's URL input) still stretches to fill whatever box the *center* column now gets, which, once the panel's width is freed from the flex layout, extends straight into the region the overlay visually covers, placing the covered control right back where it started. Reserving a panel's width from its siblings is unavoidable *whenever it's open*, regardless of whether it's rendered as a flex sibling or an overlay — the two are only different while the panel is *closed*. An overlay/drawer is a real fix only when its own open state doesn't conflict with the scenario being fixed (e.g. a sidebar drawer that defaults to closed); it is not a fix when the panel in question is required to be open at the same time (found implementing the Workspace Shell Minimum-Width Collapse, Phase 6.2 P0-1 — an initial version made the Variables panel an overlay too, and a Playwright `elementFromPoint` check against the exact audited repro caught the Send button still rendering underneath it).
- `frontend/src/lib/requestDispatcher.ts`'s `dispatch()` never throws — a genuine network/proxy-level failure (CORS, DNS, connection refused, an unresolved-variable URL rejected by the backend proxy) resolves with `response.status === 0`, not a rejected promise. This is the reliable, already-available signal for "this step never got a real HTTP response" (as opposed to a legitimate 4xx/5xx an assertion may expect) — used by Scenario Suite run-outcome classification (`lib/scenarioRunOutcome.ts`, Phase 6.2 P1-10) to distinguish `run_error` from `assertions_failed`. To simulate this specific failure mode in an MSW-backed test (rather than a real HTTP error status), use `HttpResponse.error()` in the handler — it makes the underlying `fetch()` call reject the way a genuine network failure would, landing in `dispatch()`'s catch branch and producing `responseStatus: 0`, not a 4xx/5xx (found writing the `ScenarioRunResultsPanel`/`ScenarioRunHistorySection` run-error badge tests, Phase 6.2 P1-10).
- Tailwind v4's stock default `-600` shade (e.g. `text-green-600`, `text-yellow-600`, `text-amber-600`) fails WCAG AA (4.5:1) for small (10–12px) status text against this app's light-theme background — measured directly via canvas-based sRGB conversion of live `getComputedStyle` and confirmed by manual WCAG relative-luminance calculation: `green-600` ≈3.2:1, `yellow-600` ≈2.9:1, `amber-600` ≈3.2:1, `red-600` ≈4.77:1 (barely passing). The paired `dark:` variant at `-400` is fine (6–10:1+) — only the light-theme default is the problem. `-700` clears AA comfortably (≈4.9–5.0:1) for green/yellow/amber without needing a dark-theme change. Found auditing `EndpointSummaryCard.tsx`/`RunOutcomeBadge.tsx` (Phase 6.2 impeccable sweep, 2026-08-12) — fixed in those two files only; this is a stock-palette issue likely repeated in any other component using a bare `-600` status color on light background, not yet swept app-wide.
- Unlike the Scenario Suite runner (previous bullet), the single-request Run view's `useExecuteRequest.ts` does **not** store a `status: 0` result as a normal `ExecutionResponse` — it special-cases it into a wholly separate execution path: `dispatch()` returning `status === 0` is routed to `setError(tabId, statusText)` (`executionStore.ts`), which sets `{status: 'error', response: null}`, not `setSuccess`. Any hook/component reading `tabs[tabId].response` (e.g. `useDriftValidation.ts`) never sees a response object at all for this case — checking `response.status === 0` there is dead code, since that shape is never produced on this path. To detect a dispatch-level failure from the single-request Run view, check `tabs[tabId].status === 'error'` instead (found implementing the P1-4 network-error follow-up fix, Phase 6.2 — the first version of the fix wrote a `response.status === 0` branch that could never execute, confirmed unreachable by tracing `setError`'s one and only call site).
- Base UI's Select/Checkbox render a hidden native `<input>` (for native form association) as a DOM *sibling* of the primitive's visible element, not a descendant — and it's already marked `aria-hidden="true"`/`tabindex="-1"` out of the box (current `@base-ui/react@1.5.0`; confirmed not fixed in 1.6.0/1.7.0 either — don't try a version bump). That's not sufficient: per the ARIA spec, `aria-hidden` must not be relied on for content that remains focusable, and Base UI calls `.focus()` on this input programmatically (autofill/validation wiring), so it stays a real accessibility-tree risk for actual AT despite the existing attributes. `inert` is the correct primitive — it strips focusability itself, closing the gap `aria-hidden` alone leaves open. Both `Select.Root`/`Checkbox.Root` expose the hidden input via their own `inputRef` prop (no DOM traversal needed) — `components/ui/select.tsx`/`checkbox.tsx` use it to mark the input `inert` in a `useLayoutEffect` (`suppressHiddenNativeInput()`, `frontend/src/lib/suppressHiddenNativeInput.ts`). **Do not** fix this by wrapping the primitive in an extra `<div>` — `checkbox.tsx`'s className includes `peer` (consumed by `label.tsx`'s `peer-disabled:` classes at call sites like `FieldRow.tsx`), which requires the checkbox's real rendered element to stay a *direct* DOM sibling of its paired `Label`; an intermediate wrapper (even `display:contents`) breaks that sibling-combinator relationship silently, no error, just a Label that stops dimming when its Checkbox is disabled. **Verification methodology gotcha:** this MCP session's own `browser_snapshot` tool (an AI-oriented ARIA snapshot, not the real browser accessibility tree) shows this stray input as a `textbox`/`checkbox` node regardless of `aria-hidden`/`inert` — it does not honor either. Real `@playwright/test`'s `getByRole()` (CDP-backed, the actual engine `e2e/release-gate/*.spec.ts` runs on) already excludes this input from role queries based on `aria-hidden` alone, with or without the `inert` fix — confirmed by an explicit red/green check (`git stash` the fix, rerun, `getByRole('textbox')` still returns 0). So a `getByRole` assertion **cannot** regression-test this fix; assert `element.inert === true` (and that `.focus()` on it is a no-op) directly instead — that's the actual, verifiable mechanism, and the only thing that told the difference in a real stash-and-rerun check (found implementing P1-2, Phase 6.2 — see `e2e/release-gate/select-checkbox-a11y.spec.ts`).

- Any field whose stored value is a variable **name** (not a template) but which is rendered as a `VariableInput` with `suggestions` attached will receive `{{name}}` from its own autocomplete — `VariableInput` inserts `` `{{${varKey}}}` `` on pick (`frontend/src/features/request/components/VariableInput.tsx`), unconditionally, with no knowledge of what the consuming field means. Two such fields shipped broken: `AuthConfig.keyVariable` (API Key's "Key Variable", read by `authInjector.ts`'s `api_key` branch as a direct `variables[key]` map lookup, so a picked suggestion sent **no header at all**) and `EnvironmentAuthConfig.token_variable_key` (Login Token Automation's write target, which would have created a variable literally named `{{token}}`). Both are fixed — `api_key` now interpolates a `{{…}}`-containing value, and the token key routes through `unwrapVariableKey()` (`lib/interpolation.ts`) at both the save and the upsert boundary. When adding a `VariableInput suggestions={…}` to a field, decide first whether the field holds a *template* (bearer `token`, `username`, header values, URL — interpolate it) or a *name* (`keyVariable`, `token_variable_key`, `variableKey` — unwrap it); the remaining bare-name fields are `AuthPanel.tsx:140`, `AuthTab.tsx:162`, `StepAuthFields.tsx:151` and `EndpointFormModal.tsx:64`, all of which feed the now-tolerant `api_key` branch (found fixing audit F-A2/F-A5, Phase 6.2, 2026-08-18).
- Base UI's `Popover.Popup` claims initial focus for itself (`role="dialog"`, `tabindex="-1"`) on open, regardless of anything a child component focuses in its own `useEffect` — a manual `ref.current?.focus()` call on a listbox/input inside the popup content loses the race to Base UI's own internal focus-trap effect and silently never sticks (confirmed live: `toHaveFocus()` failed with the *popup container* as the actual focused element, not the ref that was explicitly focused). The fix is not a timing hack — `Popover.Popup` (and `PopoverContent`'s pass-through props in `components/ui/popover.tsx`) already accepts `initialFocus?: RefObject<HTMLElement>` for exactly this; pass the target ref there instead of fighting it with an effect. Same primitive family (`Dialog`, `Select`) likely shares this behavior — check for an equivalent `initialFocus` prop before reaching for a manual focus effect on any Base UI overlay (found implementing the `FolderTreePicker` keyboard-listbox rework, Folders P0 a11y second half, 2026-08-18).
- A test that sets `activeEnvironmentId` directly via `useUIStore.setState()` without also registering that environment in the mocked `GET /projects/:projectId/environments` response fails a different way than the race described two bullets up: it's not a timing gap `await waitFor(...)` can close, since the query settles successfully to an empty/non-matching list and stays that way forever — `useGoverningEnvironment`'s membership check correctly refuses to treat the id as governing, `environmentId` resolves to `null`, and anything gated on it (an env-scoped variable fetch, a request that needs an env `baseUrl` variable) never fires, so the test hangs waiting for a request/state change that will not happen. This is a fixture gap, not a race — the fix is adding the environment row to the mock, not awaiting harder. Missing exactly this in `RequestPanel.test.tsx` (a test written before `useGoverningEnvironment` existed, never updated when P0-6 routed `useExecuteRequest.ts` through it — see the bullet two above) left the test failing, unnoticed, from commit `6389daa` onward until caught during a re-verification pass and fixed by adding the missing environment row (2026-08-18 audit F-V3 follow-up).
- `screen.getByText('someKey:')`-style queries break the moment that text is wrapped in a `<mark>` for search-match highlighting (`JsonTreeNode.tsx`'s response-search feature, 2026-08-20 UX audit §21/§23) — RTL's `getNodeText` only concatenates an element's *direct* text-node children, not its full `.textContent`, so `<span><mark>needle</mark>:</span>` reads as just `":"` to a plain string matcher and the query fails with "text is broken up by multiple elements," even though the element visibly reads "needle:". Use RTL's own documented escape hatch — a function matcher that reads `element.textContent` directly, e.g. `screen.getByText((_, el) => el?.textContent === 'needle:')` — instead of a plain string, whenever asserting on text that a highlight/mark can split across elements (found writing `JsonTreeNode.test.tsx`'s `filterQuery` tests for the two cases where the entire key matched the query and got fully wrapped).
- A `useMutation(...)` hook that's parameterized by a piece of Zustand state (e.g. `useActivateEnvironment(selectedProjectId)`, matching `TopBar.tsx`'s own call site) closes over that render's value at the point it's called — if the *same synchronous event handler* also calls the setter for that state (e.g. `setSelectedProject(newId)`) before calling `.mutate(...)`, the mutation still runs with the **old** value, since the setter's effect isn't visible until next render. This bit a global-search "jump to a different project's environment and activate it" handler: calling `setSelectedProject(project.id)` then `useActivateEnvironment(selectedProjectId).mutate(...)` in the same handler invalidated/targeted the *previous* project's query key, not the new one. Fixed by not using the mutation hook at all for this cross-project case — call the raw API function (`activateEnvironment(id)` from `features/variables/api.ts`) directly and invalidate with the environment's actual own `project.id` (already known from the search result), not a hook bound to render-stale state (found implementing the Global Search Broadening slice, 2026-08-21 UX audit follow-up — see `FolderTreePanel.tsx`'s `handleGlobalEnvironmentSelect`). Any future "switch context to project X and immediately act on X" handler should apply the same check: is the mutation hook's own parameter guaranteed fresh at the point `.mutate()` is called, or was it bound earlier in the same render?
- `// eslint-disable-next-line <rule>` only suppresses the rule on the single line immediately following it — a multi-line rationale written as several separate `//` comment lines between the directive and the actual target line (e.g. explaining a `useEffect`'s empty dependency array over three wrapped comment lines, then `}, [])` on a fourth) silently disables the wrong line (the first comment line, which had no violation anyway) and leaves the real target unsuppressed — `npm run lint` still reports it (`react-hooks/exhaustive-deps` on `WorkspacePage.tsx`'s deep-link effect, 2026-08-22 UX audit follow-up). The directive comment must be either a single line (however long) immediately above the target line, or use the block-scoped `eslint-disable`/`eslint-enable` pair instead of `-next-line` when the rationale genuinely needs to wrap.
- Automated (Playwright) clicks on the shadcn/Base UI `Select` trigger (`components/ui/select.tsx`) are unreliable to the point of frequently no-oping or silently reverting — a `browser_click`/`page.locator().click()` on the trigger button often leaves `aria-expanded="false"` and no visible listbox, and even after getting it open, clicking a `[role="option"]` sometimes doesn't commit the new value until some *later*, unrelated click forces a re-render (observed: a Method `Select` stuck reading "GET" through several verified clicks, then flipping to "POST" only after a subsequent, seemingly unrelated click). Plain `<button>`s, text inputs (via a native-setter `dispatchEvent(new Event('input'))`), and Base UI `Checkbox`/plain toggle-button groups (e.g. `StepAuthFields`'s Auth row) do **not** have this problem — only the popup-listbox `Select` pattern does. When a screenshot must show a specific `Select` value and repeated real clicks won't stick, it's faster to fix the underlying row via `docker compose exec app php artisan tinker` (for a prerequisite/setup value the guide isn't teaching) than to keep retrying the UI — do not burn more than two or three attempts on one dropdown (found building the Workflows visual guide, 2026-08-29 — see the `visual-guide` skill for the general silent-no-op-click gotcha this is a specific, worse case of).

- Global variables are server state now (`/api/global-variables`, per user) alongside per-project personal Variable Overrides (`/api/projects/:id/variable-overrides`) — ADR 024. There is no `useUIStore.globalVariables` anymore: seed them in tests with `setMockGlobalVariables([...])` / `setMockVariableOverrides(projectId, [...])` from `@/test/handlers` (stateful handlers, reset after every test by `test/setup.ts`), assert writes by reading `mockGlobalVariables`/`mockVariableOverrides` inside `waitFor`, and set `useAuthStore.setState({ token: 'valid-token', user: mockUser })` first — like the other fallback handlers, these return 401 without a Bearer token, so a seeded list silently resolves to empty in a test that never authenticates. Anything that resolves variables must also `await` the lists settling (`globalVariableQueryKey` / `variableOverrideQueryKey(projectId)` present in the query cache) before firing an action, same race as the `useGoverningEnvironment` bullet above. Resolution order everywhere is Session → overrides → Environment → Project → Global; add new resolvers through `usePersonalVariableScopes(projectId)` rather than reading the queries directly (found migrating the suite, 2026-09-24).

## 10. Reporting & Audit Artifacts

- Whenever an audit, review, or report is published as a claude.ai Artifact (e.g. via the UI/UX audit workflow), also write the same content as a committed `.md` file in the repo (e.g. `docs/phase-6.1.md` for a phase audit) in the same commit/PR. The Artifact link is convenient for the user to open in-browser, but only the repo copy is diffable, reviewable in a PR, and durable if the Artifact is later regenerated under a different URL. Cross-link both directions: the `.md` file's header should link to the Artifact URL (see `docs/phase-6.md`'s "Full audit report" precedent), and if the Artifact itself references the repo, link back to the `.md` path.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
