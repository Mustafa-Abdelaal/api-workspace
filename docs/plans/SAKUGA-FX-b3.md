# SAKUGA-FX-b3 — Toasts land with a small anime effect
Planned against: acd9723e
Touches: frontend/src/components/ToastEffects.tsx, frontend/src/components/ToastEffects.test.tsx, frontend/src/App.tsx, docs/product/features.md
Depends on: SAKUGA-FX-b1 (adds the `'toast'` kind to `EffectKind` and `playEffect`; b1 is being built, plan against the kind name)
Size: S    UI: yes
Fit: 3 code files, 5 tasks, ~110 added code lines, biggest edited file frontend/src/App.tsx (65 lines, ~3 changed)

## Goal
The owner: *"integrate it into our UI but make it toggelable … default off"* (`docs/backlog.md`, "### ⚑ SAKUGA-FX Optional anime-style hit effects", slice (b): "a toast landing"). With the switch on, each toast that appears plays a small landing effect at its own spot, in the current world's style. Switch off: nothing, and no watcher exists.

## Settled decisions (do not revisit)
- The toast library is `sonner` (`<Toaster />` in `App.tsx`). It has no subscription for "a toast was shown that gives its DOM node", so the watcher is a `MutationObserver` on the DOM. Sonner renders each toast as `<li data-sonner-toast data-type="success|error|info|warning|loading|…">` inside `<ol data-sonner-toaster>`, inside an always-present `<section aria-label="Notifications …">`.
- Observe `document.body` with `{ childList: true, subtree: true }` and look only at added nodes: an added element that matches `[data-sonner-toast]`, or the `[data-sonner-toast]` elements inside an added element (sonner may add the `<ol>` and the `<li>` together). Never observe attributes, so a toast that already exists on mount, a toast changing its `data-mounted`/`data-type`, or a toast moving in the stack can never fire. Body (not the `<section>`) because the `<ol>` is added and removed by sonner and the section may not exist yet when the switch turns on; the callback only does a cheap `matches` check per added element.
- One effect per new toast: `playEffect(li, 'toast')` once per matching `<li>`. A toast whose `data-type` is `loading` is skipped (no app code uses loading toasts today; the rule is kept for later). A loading toast that later turns into success does not fire (only a newly added `<li>` does).
- Only while the switch is on: the component renders nothing, and its `useEffect` creates the observer only when `animeEffects` is true AND the route is not a sign-in page; it disconnects in the cleanup, so switching off (or navigating to a sign-in page) removes the observer. Off means no observer at all.
- Sign-in pages = pathname `/login` or `/register` (the two `GuestGuard` routes; the sign-in stage keeps its own motion). `/activate-password` is a signed-in page and does fire.
- `playEffect` already checks the switch, reduced motion and `el.isConnected`; do not repeat those checks except the switch (needed to decide whether to observe).
- The component lives in `App.tsx` next to `<Toaster />`, inside `<BrowserRouter>` (it uses `useLocation`), and renders `null`.
- No new visible text, no CSS, no `lib/sakuga/` edit.

## Out of scope
- `frontend/src/lib/sakuga/**` (b1 owns it), `ScenarioRunView.tsx` (b2), `TopBar.tsx`, `checkbox.tsx` (b4), the Toaster's own styling.
- Changing any `toast(...)` call site; a "toast variant per type" effect (every non-loading toast gets the same `'toast'` kind).

## Read first
- `frontend/src/App.tsx` — where `<Toaster />` sits and why it is rendered before `<AppRoutes />`.
- `frontend/src/lib/sakuga/index.ts` — `playEffect(el, kind)` and `stopEffects()`.
- `frontend/src/App.test.tsx` — renders `<App />`, fires a real `toast()`, finds `[data-sonner-toaster]`: the pattern for real sonner DOM in jsdom.
- `frontend/src/components/AnimeEffectsToggle.test.tsx` — `vi.mock('@/lib/sakuga', …)` and the `useUIStore.setState({ animeEffects })` setup.
- `docs/rules/frontend.md`, `docs/rules/testing.md`, `frontend/CLAUDE.md` (test-file isolation).

## Rules that matter here
- "Server state → TanStack Query exclusively. No `useEffect` fetching … UI state → Zustand exclusively." — CLAUDE.md Rule 5 (the switch is read from `useUIStore`; the effect subscribes to a DOM observer, not to server data)
- "Tailwind + shadcn/ui exclusively. No CSS files, no inline styles" — CLAUDE.md Rule 6
- "No speculative abstractions." — CLAUDE.md Rule 9 (no hook, no registry; one small component)
- "Never bypass or weaken verification. No … skipped/`.only`/`.skip` tests to get green, no loosened assertions, no `eslint-disable` … without a one-line reason" — CLAUDE.md Rule 12
- "Effects play after the state change and never delay it … and cost nothing when off." — docs/backlog.md SAKUGA-FX "Never in the way"
- "Reduced motion wins." — docs/backlog.md SAKUGA-FX (handled inside `playEffect`)
- Test-file isolation: anything a test changes (`vi.stubGlobal`, spies, the store, `document.body` contents) is its own to undo in `afterEach` — frontend/CLAUDE.md "Test files share one jsdom per worker"

## Copy this
- `components/AnimeEffectsToggle.tsx` for the file shape and how it reads `useUIStore`; `components/AnimeEffectsToggle.test.tsx` for the `vi.mock('@/lib/sakuga')` and store setup; `App.test.tsx` for rendering the real `<Toaster />` and firing `toast()` inside `act`.

## Steps
1. frontend/src/components/ToastEffects.tsx (new) — `export function ToastEffects()`: reads `animeEffects` from `useUIStore` and `pathname` from `useLocation()`; `useEffect` returns early when the switch is off or the path is `/login` or `/register`; otherwise creates one `MutationObserver` on `document.body` (`childList`, `subtree`), whose callback plays `playEffect(li, 'toast')` for each added `[data-sonner-toast]` element whose `data-type` is not `loading`; cleanup disconnects; returns `null` (done when: `docker compose run --rm --no-deps -T frontend-check npx tsc -b --force` is clean once b1 has landed `'toast'` in `EffectKind`).
2. frontend/src/App.tsx — import `ToastEffects` and render `<ToastEffects />` right after `<Toaster … />`, inside `<BrowserRouter>` (done when: tsc is clean and `docker compose run --rm --no-deps -T frontend-check npx vitest run src/App.test.tsx` still passes).
3. frontend/src/components/ToastEffects.test.tsx (new) — setup: `vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(), stopEffects: vi.fn() }))`, a helper rendering `<MemoryRouter initialEntries={[path]}><Toaster /><ToastEffects /></MemoryRouter>`, `afterEach` that unmounts, clears the mock, resets `animeEffects` to false and restores spies (done when: the file loads and its first test passes).
4. frontend/src/components/ToastEffects.test.tsx — the tests under Tests (done when: `docker compose run --rm --no-deps -T frontend-check npx vitest run src/components/ToastEffects.test.tsx` passes).
5. docs/product/features.md — extend the "Anime effects (Beta, off by default)" line with the toast clause under Docs below (done when: the line reads as below). Then `scripts/verify.sh --fix` is green.

## Tests
- ToastEffects.test.tsx: `a new success toast plays the toast effect once on its own element` — flag on, route `/workspace`; `toast.success('Saved')` in `act`; `await waitFor` until `playEffect` has been called; called exactly once with `(document.querySelector('[data-sonner-toast]'), 'toast')`.
- ToastEffects.test.tsx: `a new error toast plays once` — same with `toast.error('Failed')`, once, kind `'toast'`.
- ToastEffects.test.tsx: `two toasts play two effects, one each` — after two `toast()` calls `playEffect` has 2 calls with two different elements.
- ToastEffects.test.tsx: `a loading toast plays nothing` — `toast.loading('Working')`, `await findByText('Working')`, then `playEffect` not called.
- ToastEffects.test.tsx: `a toast that was already there when the switch turns on plays nothing` — flag off, render, fire `toast('Old')` and `await findByText`; then `act(() => useUIStore.setState({ animeEffects: true }))`; wait a tick (`await act(async () => {})`); `playEffect` not called; a following `toast('New')` calls it once with the 'New' toast's element.
- ToastEffects.test.tsx: `with the switch off no observer is created and nothing plays` — `const spy = vi.spyOn(window, 'MutationObserver')` before render (spy is restored in `afterEach`); flag off, `toast('Hi')`; spy not called, `playEffect` not called.
- ToastEffects.test.tsx: `switching the switch off disconnects the observer` — flag on, the spy's `mock.results[0].value.disconnect` is wrapped (`vi.spyOn(instance, 'disconnect')`) or, simpler, assert that after `act(() => useUIStore.setState({ animeEffects: false }))` a new `toast('Late')` plays nothing.
- ToastEffects.test.tsx: `the sign-in routes play nothing` — flag on, `it.each(['/login', '/register'])`: `toast.success('Hi')` plays nothing.
Each fails before the change (the component does not exist).
Run one file: `docker compose run --rm --no-deps -T frontend-check npx vitest run src/components/ToastEffects.test.tsx` · all related: `scripts/verify.sh`

## On-screen text
- none — no new text (the effect is canvas drawing over the existing toast)

## Traps
- A MutationObserver callback runs as a microtask: tests must `await waitFor(...)` (or `await act(async () => {})`) before asserting that `playEffect` was or was not called, or the "not called" tests pass for the wrong reason. Pair each "not called" test with a positive control where one fits (the "already there" test does).
- Sonner dedupes and reuses the toast list across tests in the same jsdom: call `toast.dismiss()` in `afterEach` and unmount the render, so one test's toasts are not "existing" in the next.
- Sonner adds the `<ol>` and the `<li>` together on the first toast, so checking only `addedNodes` that `matches('[data-sonner-toast]')` misses it: also use `querySelectorAll('[data-sonner-toast]')` on each added element.
- A toast's `<li>` slides in (it starts translated down), so its rectangle is slightly low at the first frame; accepted, do not add a delay.
- If `EffectKind` in `lib/sakuga/engine.ts` or `kinds.ts` does not include `'toast'` yet, stop and report BLOCKED (b1 has not landed).
- Never put `useLocation` outside `<BrowserRouter>`: the component goes inside it, in `App`'s JSX, not above it.

## Acceptance
Run after the end-of-run build, in the live app, switch on (avatar menu → Anime effects), once in light (Wanderer) and once in dark (Duelist):
- Trigger any toast (e.g. Refresh all data, or save a variable): a short dust puff (light) or scan flicker with sparks (dark) plays at the toast's spot, no lettering, and the toast itself is readable throughout.
- Two toasts in a row play two effects. A page reload with a toast still showing plays nothing for it.
- Switch off: toasts appear with no effect. Turn the OS to reduce motion: no effect.
- Sign in as another user (log out first): the login and register pages show their usual motion only, no toast effect; after signing in, a toast plays its effect again.
- Console is clean; no toast text is hidden for more than a frame.

## Docs to update
- docs/product/features.md — in the "Anime effects (Beta, off by default)" line append: "a toast landing plays a small per-world effect (SAKUGA-FX b3; none on the sign-in pages)".

## Commit
Play a small anime effect when a toast lands

A watcher on the page plays the toast effect for each new, non-loading toast, only while the Anime effects switch is on and not on the sign-in pages.

Verification: verify.sh ✓ (<checks that ran>); live UI: pending; review: pending; product: pending
Decisions:
- Watch the DOM with a MutationObserver because sonner exposes no hook that returns a toast's element; created only while the switch is on.
- A loading toast that resolves to success does not fire; only a newly added toast does.
Docs: docs/product/features.md

Agent: opencode

## Produces
- `components/ToastEffects.tsx` exporting `ToastEffects` (mounted once in `App.tsx`); nothing later plans must rely on.
