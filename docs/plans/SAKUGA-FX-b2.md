# SAKUGA-FX-b2 — Anime effects on Workflow runs (step charge, pass burst, fail crack)
Planned against: acd9723e
Touches: frontend/src/features/scenarios/components/ScenarioRunView.tsx, frontend/src/features/scenarios/components/ScenarioRunView.sakuga.test.tsx, docs/handbook/user-guide/scenario-suite.md, docs/handbook/user-guide/auth-accounts.md, docs/product/features.md
Depends on: SAKUGA-FX-b1 (adds the `'run-pass' | 'run-fail' | 'run-charge'` kinds to `@/lib/sakuga` and the shake on `run-fail`)
Size: S    UI: yes
Fit: 2 code files, 7 tasks, ~190 added code lines (~35 in the view, ~155 test), biggest edited file frontend/src/features/scenarios/components/ScenarioRunView.tsx (627 lines, ~35 added)

## Goal
The owner: *"I've seen and LOVED sakuga vfx, integrate it into our UI …"* (`docs/backlog.md`, "### ⚑ SAKUGA-FX Optional anime-style hit effects", slice (b): "a Workflow run finishing (pass burst / fail crack) and its progress 'charging'"). With Anime effects switched on, a running Workflow gathers a small charge at its Stop button each time a step finishes, and the finished run's verdict bar plays a pass burst or a fail crack with a shake.

## Settled decisions (do not revisit)
- **Charge:** one `playEffect(stopRef.current, 'run-charge')` per render in which this suite's count of *finished steps* grew, while the previous render's run status was `'running'` (the current one may be `'running'` or `'done'`). A finished step = `threads.length > 0`, every thread `status` is `'success'` or `'error'`, and no thread has `responseStatus === 0`. Never per thread: a 50-thread step plays one charge when its last thread lands. If Stop has already unmounted (last step and `done` in one render), still call it; `playEffect` no-ops on `null`.
- **Finish:** fires once, when the previous render's status was `'running'` and the current one is `'done'`, aimed at a `<div ref={verdictRef}>` wrapping the existing `<RunVerdictBar …/>` (no change to `RunVerdictBar.tsx`). Decision order:
  1. Any thread of any step has `responseStatus === 0` (Stop's "Request cancelled", a timeout, a network error) → nothing.
  2. `computeRunOutcome(run.steps, false)` is `'run_error'` (a stopped run's pending steps land here) → nothing.
  3. `'passed'` → `'run-pass'`; `'assertions_failed'` → `'run-fail'`.
  4. `'no_assertions'` → `'run-fail'` if any thread of a **blocking** step (`step.blocking !== false`) has `status === 'error'` (a non-2xx answer), else `'run-pass'`.
- Blocked runs never go `running → done`, so they play nothing; no extra code.
- **Never on mount/remount/StrictMode:** a `useRef` initialised on first render with `{ suiteId: suite.id, status: run?.status, finished: <current count> }`; the effect reads it, overwrites it, and returns early when `suiteId` differs. Reopening a finished run (or a History run) plays nothing. Copy `SendButton.tsx`.
- Effects fire after the state change inside `useEffect` and are never awaited (`void playEffect(...)`).
- The two counters/decisions are small local functions in `ScenarioRunView.tsx` (not exported, no new file in `lib/`).

## Out of scope
- `frontend/src/lib/sakuga/**` (b1 owns it), `RunVerdictBar.tsx`, `useRunScenarioSuite.ts`, `scenarioRunStore.ts`, `ScenarioRunHistorySection.tsx`, `ScenarioStepRunView.tsx`.
- Toasts, checkboxes, theme switch (b3/b4). Any new visible text, CSS or inline style.
- Editing `ScenarioRunView.test.tsx` (1248 lines): the new tests go in their own file.

## Read first
- `frontend/src/components/request/SendButton.tsx` and `SendButton.test.tsx` — the transition pattern and the `vi.mock('@/lib/sakuga', …)` line.
- `frontend/src/features/scenarios/components/ScenarioRunView.tsx` — the Stop button, `<RunVerdictBar>`, the existing `useEffect`/`useRef` imports.
- `frontend/src/lib/scenarioRunOutcome.ts` (`computeRunOutcome`), `frontend/src/types/scenario.ts` (`ScenarioStepRun`, `ScenarioThreadResult`, `ScenarioRunStatus`).
- `frontend/src/features/scenarios/components/ScenarioRunView.test.tsx` — the `seedRun()` helper near the end (seeds `useScenarioRunStore.setState({ runs: … })`) and the `beforeEach`.
- `docs/plans/SAKUGA-FX-b1.md` "Produces"; `docs/rules/frontend.md`; `docs/rules/testing.md`; `frontend/CLAUDE.md`.

## Rules that matter here
- "Effects play after the state change and never delay it, stay short (about 400 ms or less)" — docs/backlog.md SAKUGA-FX "Never in the way"
- "a 50-thread Workflow run plays one effect per step or per run, never per thread" — docs/backlog.md SAKUGA-FX "Performance traps"
- "Tailwind + shadcn/ui exclusively. No CSS files, no inline styles, no competing UI libraries." — CLAUDE.md Rule 6
- "Server state → TanStack Query exclusively. No `useEffect` fetching … Component state → `useState` only." — CLAUDE.md Rule 5 (the previous-value ref is not state; no new store field)
- "Minimal diff. The smallest correct change; no unrelated refactoring, formatting, renaming" — CLAUDE.md §4a.4
- "Never bypass or weaken verification. No `--no-verify`, no skipped/`.only`/`.skip` tests to get green, no loosened assertions" — CLAUDE.md Rule 12
- "A file that calls `vi.mock(` … runs in its own isolated project, because a mock only applies if the module hasn't been loaded yet." — frontend/CLAUDE.md

## Copy this
- `SendButton.tsx`: `previous = useRef({...})`, the effect that reads `before`, overwrites `previous.current`, bails on an id change, then fires.
- `SendButton.test.tsx`: `vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()) }))`, `vi.mocked(playEffect)` assertions, `act()` store updates.
- `ScenarioRunView.test.tsx` `seedRun()` / `beforeEach` (`resetUIStore`, auth store, `resetScenarioRunStore`) and `renderWithProviders(<ScenarioRunView suite={suite} />)`.

## Steps
1. frontend/src/features/scenarios/components/ScenarioRunView.tsx — import `playEffect` from `@/lib/sakuga`; add `finishedStepCount(steps)` and `finishEffect(steps)` (returns `'run-pass' | 'run-fail' | null` per the decision order) as module-level functions above the component (done when: `docker compose run --rm --no-deps -T frontend-check npx tsc -b --force` is clean).
2. frontend/src/features/scenarios/components/ScenarioRunView.tsx — add `stopRef` on the Stop `<Button>`, wrap `<RunVerdictBar …/>` in `<div ref={verdictRef}>`, add the `previous` ref and the transition `useEffect` (charge, then finish) (done when: tsc is clean and `docker compose run --rm --no-deps -T frontend-check npx vitest run src/features/scenarios/components/ScenarioRunView.test.tsx` still passes).
3. frontend/src/features/scenarios/components/ScenarioRunView.sakuga.test.tsx (new) — mock, `beforeEach`/`afterEach` (`vi.mocked(playEffect).mockClear()`), a 2-step suite fixture and a `setRun(status, steps)` helper wrapped in `act`; the pass and fail tests (done when: `docker compose run --rm --no-deps -T frontend-check npx vitest run src/features/scenarios/components/ScenarioRunView.sakuga.test.tsx` passes).
4. same test file — the no-assertions pass/fail tests (done when: the file passes as above).
5. same test file — the charge tests (done when: the file passes as above).
6. same test file — the stopped, network-error, blocked and reopen tests (done when: the file passes as above; then `scripts/verify.sh --fix` is green).
7. docs — the three doc edits under "Docs to update" (done when: each reads as written there).

## Tests
All in `ScenarioRunView.sakuga.test.tsx`; each fails before the change because no `playEffect` call exists yet.
- `a run that passes plays one pass burst on the verdict bar` — seed `running` with all threads `success` and a passing assertion result, then `done`: exactly one `'run-pass'` call, its element contains the outcome badge's "passed" text (`RunOutcomeBadge.tsx`), no `'run-fail'`.
- `a run whose assertions fail plays one fail crack` — `running → done` with a failing assertion: exactly one `'run-fail'`, no `'run-pass'`.
- `a run with no assertions passes when every blocking thread got 2xx and cracks when one got 4xx/5xx` — two runs in one test (clear the mock between): all `success` → one `'run-pass'`; a blocking thread `status: 'error', responseStatus: 409` → one `'run-fail'`.
- `each finished step charges once at Stop, however many threads it has` — 2 steps × 3 threads seeded `pending` + `running`; finish each thread in its own `act`: `'run-charge'` called exactly 2 times (once when each step's last thread lands), each with the Stop button element.
- `a stopped run charges for its finished step and plays no finish` — step 1 finishes (1 charge), step 2's threads come back `error` with `responseStatus: 0` ("Request cancelled"), then `done`: 1 `'run-charge'`, no `'run-pass'`/`'run-fail'`.
- `a step that got no response plays no charge and its run no finish` — step 1 ok (1 charge), step 2 `responseStatus: 0` `error`, `done`: still 1 charge, no finish.
- `a blocked run plays nothing, the next passing run plays its burst` — seed `blocked`; no call; then `running → done` passing: one `'run-pass'`.
- `reopening a finished run plays nothing until a new run finishes` — render with a `done` passing run: no call (also after `rerender`); then `running → done`: one `'run-pass'`.
Run one file: `docker compose run --rm --no-deps -T frontend-check npx vitest run src/features/scenarios/components/ScenarioRunView.sakuga.test.tsx` · all related: `scripts/verify.sh`

## On-screen text
- none — no new text; the effects are canvas-only and play only with Anime effects on.

## Traps
- If `@/lib/sakuga`'s `EffectKind` on disk lacks `'run-pass'`, `'run-fail'` or `'run-charge'`, b1 hasn't landed: stop and report BLOCKED.
- The test file must `vi.mock('@/lib/sakuga', …)` before importing the view; never mock `useRunScenarioSuite` (drive the real store with `useScenarioRunStore.setState`).
- `seedRun`-style updates must replace `runs[suite.id]` with new arrays/objects each time (Zustand + memoised steps redraw only on a new reference).
- The verdict wrapper must stay a plain `<div>` inside the existing `flex flex-col gap-4` column; don't add classes that change spacing.
- Do not move the `previous.current` overwrite after an early `return`: it must be updated on every effect run, or a reopen after a remount replays.
- If an existing `ScenarioRunView.test.tsx` test breaks because of the wrapper `<div>`, fix the markup, not the old test; if it can't be, stop and report BLOCKED.

## Acceptance
Owner or any member, Anime effects on (avatar menu → Anime effects), in light (Wanderer) and dark (Duelist):
- Open a Workflow with 2+ steps (e.g. the Concurrency Fixture's "Coupon Race" with a setup step), Run: each step finishing gathers a small inward charge at Stop; one per step even on a 5-thread race step.
- A passing run: the verdict bar plays the pass burst with ズバッ!. Change a rule to fail, Run: the fail crack with ガシャン! and a short shake of the verdict bar.
- Press Stop mid-run: no burst or crack. A blocked run (unresolved `{{var}}`): nothing. Switch Run → Edit → Run on a finished run, or open a History run: nothing.
- Anime effects off: nothing plays and no canvas is mounted. Reduced motion on: nothing plays. Console clean.

## Docs to update
- docs/handbook/user-guide/scenario-suite.md — in "Reading the results", end of the **Run verdict bar** bullet: "With **Anime effects** on (account menu), each finished step gathers a small charge at **Stop**, and a finished run's verdict bar plays a burst when it passed (or nothing was checked and every answer was 2xx) and a crack with a short shake when it failed; a stopped run, a run error and a blocked run play nothing."
- docs/handbook/user-guide/auth-accounts.md — "it plays a short hit effect on Send and Save" → "it plays a short hit effect on Send, Save and Workflow runs".
- docs/product/features.md — the **Anime effects (Beta, off by default)** line: after "Send and Save play a short per-world hit effect;" add "a Workflow run charges once per finished step and ends in a pass burst or a fail crack (SAKUGA-FX b2);".

## Commit
Play the anime charge, pass burst and fail crack on Workflow runs

With Anime effects on, each finished Workflow step charges at Stop and a finished run's verdict bar bursts on a pass or cracks with a shake on a failure; stopped, errored, blocked and reopened runs stay silent.

Verification: verify.sh ✓ (<checks that ran>); live UI: pending; review: pending; product: pending
Decisions:
- One charge per render in which the finished-step count grew, never per thread, so a 50-thread step plays once.
- A run with no assertions counts as a pass only when every blocking thread got a 2xx; any status-0 thread (Stop, timeout, network error) silences the finish.
- The finish targets a plain wrapper around RunVerdictBar, so RunVerdictBar itself is unchanged.
Docs: docs/handbook/user-guide/scenario-suite.md, docs/handbook/user-guide/auth-accounts.md, docs/product/features.md

Agent: opencode

## Produces
- `ScenarioRunView` fires `run-charge` (at Stop) and `run-pass`/`run-fail` (at the verdict bar). No new exports.
