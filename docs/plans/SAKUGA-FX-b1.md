# SAKUGA-FX-b1 — Six new anime effect kinds, styled for both worlds (no caller yet)
Planned against: fa1bd925
Touches: frontend/src/lib/sakuga/kinds.ts, frontend/src/lib/sakuga/index.ts, frontend/src/lib/sakuga/kinds.test.ts, frontend/src/lib/sakuga/index.test.ts, DESIGN.md
Depends on: none (SAKUGA-FX-a1–a3b are on HEAD: `kinds.ts`, `engine.ts`, `index.ts` exist)
Size: S    UI: no
Fit: 4 code files, 8 tasks, ~200 added code lines, biggest edited file frontend/src/lib/sakuga/kinds.ts (227 lines, ~110 added)

## Goal
The owner: *"I've seen and LOVED sakuga vfx, integrate it into our UI … I can imagine dark mode effects being futuristic and different than desert-dawn-style dark mode of primitive animations"* (`docs/backlog.md`, "### ⚑ SAKUGA-FX Optional anime-style hit effects", slice (b)). This slice teaches the effects engine six new effects (Workflow run passed, Workflow run failed, Workflow step "charging", a toast landing, a checkbox tick, the theme switch), each drawn in the Wanderer and the Duelist style. Nothing calls them yet (slices b2–b4 do), so users see no change.

## Settled decisions (do not revisit)
- `EffectKind` becomes `'send-ok' | 'send-fail' | 'save' | 'run-pass' | 'run-fail' | 'run-charge' | 'toast' | 'tick' | 'theme'`. Keep the three existing kinds exactly as they are (same counts, speeds, colours, lettering).
- Lettering: `SOUND` becomes `Partial<Record<EffectKind, string>>` with `'run-pass': 'ズバッ!'`, `'run-fail': 'ガシャン!'`, `theme: 'シュン!'`. `run-charge`, `toast` and `tick` letter nothing (they fire often; lettering there is noise). `lettering()` is pushed only when `SOUND[kind]` exists, in both spawn functions.
- Only the tokens the palettes already read are used (no new token, no hard-coded colour beyond the existing fallbacks). Per kind, `w` = Wanderer palette, `d` = Duelist palette:

| Kind | Wanderer (hold 40) | Duelist (hold 0) |
| :--- | :--- | :--- |
| `run-pass` | 14 strokes `w.accent` speed 0.25–0.45 + 10 puffs `w.dust` + lettering | 16 shards `d.accent` 0.25–0.45 + 10 sparks (trim) + lettering |
| `run-fail` | 16 strokes `w.danger` 0.3–0.55 + 12 puffs `w.deepDust` + lettering | 18 shards `d.danger` 0.35–0.55 + 4 scan lines `d.accent` (as in `send-fail`) + lettering |
| `run-charge` | 8 strokes `w.dust` **converging** | 8 shards `d.accent` **converging** |
| `toast` | 6 puffs `w.deepDust` sliding sideways: `vx` = ±0.06–0.12 (random sign), `vy` 0 to −0.02, `gravity` −0.0001, life 320 | 2 scan lines `d.accent` (`y0` = y ± 10, size 90, life 160) + 4 sparks (trim, life 220) |
| `tick` | 4 strokes `w.accent` 0.12–0.2, size 4–6, life 220 + 1 puff `w.dust` | 4 shards `d.accent` 0.12–0.2, size 2–4, life 220 + 1 spark (trim) |
| `theme` | 12 puffs `w.dust` + 8 strokes `w.accent` 0.2–0.4 + lettering | 3 scan lines `d.accent` (`y0` = y − 24, y, y + 24; size 220; life 200) + 10 shards `d.accent` 0.2–0.4 + 6 sparks (trim) + lettering |

- **Converging** (`run-charge`, "power gathering"): a new local helper in `kinds.ts`. Pick `a = random(0, 2π)`, radius `R = 32`, life `240`. Start point `(x + cos a·R, y + sin a·R)` (pass it as the `x, y` arguments of `particle()`), velocity `vx = −cos a·R/life`, `vy = −sin a·R/life`, `angle = a + π` (a shard points inward), size `random(4, 7)`. The particle ends on the target.
- Every new particle's `life` is ≤ 400 ms (lettering keeps `LETTERING_LIFE` 380) and every new effect spawns ≤ 30 particles (the existing engine tests hold these limits for the old kinds).
- `index.ts`: the shake fires for `'run-fail'` as well as `'send-fail'` (the "fail crack" with a small shake, as the brief says for Send). No other change to `index.ts`; `engine.ts` is not touched (it already draws every shape the new kinds use).

## Out of scope
- `engine.ts`, `setting.ts`, `engine.test.ts` (its parametrised fixtures stay on the three Send/Save kinds).
- Any caller: `ScenarioRunView`, `App.tsx`/toasts, `TopBar.tsx`, `checkbox.tsx`, `ScenarioStepCard.tsx` (slices b2–b4). The a4 files (`components/AnimeEffectsToggle.tsx`, Profile/Admin pages) — another agent is editing them.
- New CSS, inline styles, new tokens, new on-screen text.

## Read first
- `frontend/src/lib/sakuga/kinds.ts` — palettes, `particle()`, `heading()`, `lettering()`, the two spawn functions.
- `frontend/src/lib/sakuga/engine.ts` — how each shape is drawn and that a particle dies at `age ≥ life`.
- `frontend/src/lib/sakuga/index.ts` and `index.test.ts` — `playEffect`, the shake, the test setup.
- `frontend/src/lib/sakuga/engine.test.ts` — the `TOKENS` fake palette and the `getComputedStyle` stub to copy.
- `DESIGN.md` "Anime effects (optional)"; `docs/rules/testing.md`; `frontend/CLAUDE.md`.

## Rules that matter here
- "Tailwind + shadcn/ui exclusively. No CSS files, no inline styles, no competing UI libraries." — CLAUDE.md Rule 6
- "No speculative abstractions. Forbidden: repositories, query interfaces, abstract factories, CQRS, event sourcing, plugin systems, extensibility hooks." — CLAUDE.md Rule 9 (one small `converge` helper; no kind registry)
- "Never bypass or weaken verification. No `--no-verify`, no skipped/`.only`/`.skip` tests to get green, no loosened assertions" — CLAUDE.md Rule 12
- "Minimal diff. The smallest correct change; no unrelated refactoring, formatting, renaming" — CLAUDE.md §4a.4
- "Colours come from the theme's own tokens, never Sakuga's lavender/pink defaults." — docs/backlog.md SAKUGA-FX "Two worlds"
- "Effects … stay short (about 400 ms or less)" — docs/backlog.md SAKUGA-FX "Never in the way"
- Test-file isolation: anything a test changes (`vi.stubGlobal`, the `dark` class on `<html>`, spies) is its own to undo in `afterEach` — frontend/CLAUDE.md "Test files share one jsdom per worker"

## Copy this
- `kinds.ts` `send-fail` branches for the structure of each new branch (the `add(count, make)` pattern, the Duelist scan lines).
- `engine.test.ts` top: the `TOKENS` record and the `vi.spyOn(window, 'getComputedStyle')` stub in `beforeEach`, plus `setWorld()`; `kinds.test.ts` calls `spawn(kind, world, 100, 100)` from `./kinds` directly and asserts on the returned particles.
- `index.test.ts` "a failed send shakes its target; a good send and a save do not" for the shake test.

## Steps
1. frontend/src/lib/sakuga/kinds.ts — widen `EffectKind`, make `SOUND` partial with the three new strings, push `lettering()` only when the kind has a sound (done when: `docker compose run --rm --no-deps -T frontend-check npx tsc -b --force` is clean).
2. frontend/src/lib/sakuga/kinds.ts — the `converge` helper and the Wanderer branches for the six new kinds, as in the table (done when: tsc is clean).
3. frontend/src/lib/sakuga/kinds.ts — the Duelist branches for the six new kinds, as in the table (done when: tsc is clean and `docker compose run --rm --no-deps -T frontend-check npx vitest run src/lib/sakuga/engine.test.ts` still passes).
4. frontend/src/lib/sakuga/index.ts — shake on `'run-fail'` too (done when: tsc is clean).
5. frontend/src/lib/sakuga/kinds.test.ts (new) — setup (token stub, `setWorld`, `afterEach` undo) and the per-kind limit and colour tests (done when: `docker compose run --rm --no-deps -T frontend-check npx vitest run src/lib/sakuga/kinds.test.ts` passes).
6. frontend/src/lib/sakuga/kinds.test.ts — the per-kind signature tests listed under Tests (done when: the file passes as above).
7. frontend/src/lib/sakuga/index.test.ts — the run-fail shake test (done when: `docker compose run --rm --no-deps -T frontend-check npx vitest run src/lib/sakuga/index.test.ts` passes).
8. DESIGN.md — one sentence added to "Anime effects (optional)" naming the new moments' looks per world (done when: it reads as below under Docs). Then `scripts/verify.sh --fix` is green.

## Tests
- kinds.test.ts: `each new kind in each world spawns at most 30 particles, each living at most 400 ms` — for the 6 kinds × 2 worlds.
- kinds.test.ts: `each new kind draws only its own world's tokens` — every `colour`/`outline`/`glow` is a value of that world's `TOKENS` and none of the other world's.
- kinds.test.ts: `run-pass letters ズバッ! and run-fail letters ガシャン! in both worlds; theme letters シュン!` — exactly one `text` particle with that string.
- kinds.test.ts: `run-fail draws in the danger token` — Wanderer has strokes in `--destructive` and puffs in `--w-dune-near`; Duelist has shards in `--destructive` and at least one `scan`.
- kinds.test.ts: `run-charge gathers on the target and letters nothing` — both worlds: no `text` particle; every particle starts ≥ 24 px from (100, 100) and its end point `(x0 + vx·life, y0 + vy·life)` is within 2 px of (100, 100).
- kinds.test.ts: `toast lands sideways and letters nothing` — Wanderer: 6 puffs, all in `--w-dune-near`, each with `|vx| > |vy|`; Duelist: 2 `scan` + 4 `spark`, no `text`.
- kinds.test.ts: `tick is tiny and letters nothing` — both worlds: ≤ 6 particles, no `text`.
- kinds.test.ts: `theme sweeps scan lines in Duelist and puffs dust in Wanderer` — Duelist: 3 `scan` particles; Wanderer: 12 `puff` in `--w-line`.
- index.test.ts: `a failed run shakes its target; run-pass, run-charge, toast, tick and theme do not` — `card-shake` on the run-fail element only.
Each test above asserts a sound, shape, colour or count that the code before this change (unknown kinds fall into the `save` branch) does not produce, so each fails before the change.

## On-screen text
- none — no UI change (nothing calls the new kinds yet)

## Traps
- Do not change the `send-ok`/`send-fail`/`save` branches: `engine.test.ts` pins their colours, lettering and timing.
- Wanderer draws on twos: `place()` floors the age to 40 ms steps, so a converging stroke stops one step short of the centre on screen. That is intended; the test checks the analytic end point.
- `particle()` spreads `overrides` last, so pass a converging particle's start point as `particle()`'s `x, y`, not as `x0/y0` overrides that you then forget to match.
- If `kinds.ts` on disk no longer has `wandererSpawn`/`duelistSpawn` or `index.ts` no longer shakes on `send-fail`, the base moved: stop and report BLOCKED.
- If a new kind cannot stay ≤ 30 particles and ≤ 400 ms with the table's numbers, lower the counts, never raise the limits.

## Acceptance
No user-visible change. Reviewer: Send and Save still play their effects in both themes with the switch on, exactly as before; the console is clean. Optional: in the dev console of a running app, `(await import('/src/lib/sakuga/index.ts')).playEffect(document.querySelector('button'), 'run-charge')` (and each new kind) with the switch on, in light and dark, shows the look in the table.

## Docs to update
- DESIGN.md — in "Anime effects (optional)", after the Wanderer/Duelist sentence: "A Workflow run passing or failing plays a larger burst or crack (the crack shakes its target), a step finishing gathers a small charge inward, a toast lands with a sideways dust puff (Wanderer) or a scan flicker (Duelist), a tick is a tiny flick, and switching theme sweeps the new world in; only the run results and the theme switch carry lettering."

## Commit
Add the Workflow, toast, tick and theme anime effect kinds

The effects engine can now draw run-pass, run-fail, run-charge, toast, tick and theme in both worlds from the theme tokens; run-fail shakes like a failed Send. Nothing calls them yet.

Verification: verify.sh ✓ (<checks that ran>); live UI: pending; review: pending; product: pending
Decisions:
- Lettering only on the run results and the theme switch; charge, toast and tick fire often, so they stay silent.
- run-charge converges on its target (power gathering) instead of bursting out, so it reads as progress, not a result.
- New kinds reuse the palettes' existing tokens; no new token.
Docs: DESIGN.md

Agent: opencode

## Produces
- `EffectKind` in `@/lib/sakuga` includes `'run-pass' | 'run-fail' | 'run-charge' | 'toast' | 'tick' | 'theme'`; `playEffect(el, 'run-fail')` also shakes `el`. Slices b2 (Workflow run), b3 (toasts) and b4 (theme switch, rule-editor ticks) call these.
