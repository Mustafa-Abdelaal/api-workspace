# UX-workflow-custom-url-baseurl — Custom Workflow steps say a /path uses the Base URL; an unresolved {{baseUrl}} gets an explanation
Planned against: bf9afcc1cf0e74d116183a4a99d1bf015b308f1b
Touches: frontend/src/features/scenarios/components/ScenarioStepCard.tsx, frontend/src/features/request/components/variableChips.tsx, frontend/src/features/scenarios/components/ScenarioRunView.tsx, frontend/src/features/request/components/VariableInput.test.tsx, frontend/src/features/scenarios/components/ScenarioSuiteEditView.test.tsx, frontend/src/features/scenarios/components/ScenarioRunView.test.tsx, docs/handbook/user-guide/scenario-suite.md, docs/product/features.md, docs/product/priorities.md, docs/backlog.md, docs/stale-screenshots.md
Depends on: none
Size: S    UI: yes
Fit: 6 code files, 8 tasks, ~45 added code lines, biggest edited file frontend/src/features/scenarios/components/ScenarioSuiteEditView.test.tsx (2431 lines, ~4 changed)

## Goal
Audit finding (`docs/audits/2026-10-17-ux-audit-workflows/findings.md`, "UX-workflow-custom-url-baseurl"): "Custom steps don't say `/path` uses the Base URL; `{{baseUrl}}` unresolved without explanation." Today a custom step's URL box shows the placeholder `https://api.example.com/path`, and a user who types `{{baseUrl}}/users` gets "Run will be blocked until this resolves: {{baseUrl}}" with no hint why. After this change the placeholder says a path or a full URL is accepted, hovering the box says a `/path` gets the project Base URL, and an unresolved `{{baseUrl}}` explains itself in its chip popover and in the Run view warning.

## Settled decisions (do not revisit)
- Placeholder becomes exactly `/path or full URL` — owner text budget (no new sentence on screen); the explanation lives in a tooltip.
- The explanation sentence is one shared constant, `BASE_URL_VARIABLE_HINT = 'Postboy adds the project Base URL to paths that start with /. Remove {{baseUrl}}.'` (the audit's own wording), exported from `variableChips.tsx`, used by the chip popover and the Run view tooltip.
- URL box tooltip (native `title` on the wrapper div around the custom-step `VariableInput`): `A path starting with / is added to the project Base URL.` — `VariableInput` has no `title` prop and stays unchanged.
- Chip popover: only in the branch that today reads `${varKey} is not defined in the active environment` (an environment is active) and only when `varKey === 'baseUrl'`, show the hint instead. "No environment selected" and every other variable keep their current text.
- Run view: only the pre-flight warning ("Run will be blocked until …") gets a `title` on the mono keys span, and only when `unresolvedVariables` contains `baseUrl`. The red "Run blocked" banner stays as is.
- Endpoint-mode steps are untouched (they already store a path and show the resolved URL).

## Out of scope
- Any change to `buildExecutionRequest`, `resolvedStepUrl`, Base URL resolution or what blocks a run.
- The endpoint editor's URL bar placeholder (`URLBar.tsx` keeps `https://api.example.com/path`).
- Auto-removing `{{baseUrl}}` from a URL; a new banner or note.

## Read first
- `frontend/src/features/scenarios/components/ScenarioStepCard.tsx` — the custom-mode `VariableInput` (search `Step ${index + 1} URL`).
- `frontend/src/features/request/components/variableChips.tsx` — the chip popover text (search `is not defined in the active environment`).
- `frontend/src/features/scenarios/components/ScenarioRunView.tsx` — the pre-flight warning (search `Run will be blocked until`).
- `docs/rules/frontend.md`, `docs/rules/testing.md`, `docs/rules/postman-ui.md` — frontend rules.
- `docs/product/owner-preferences.md` — text budget.

## Rules that matter here
- "Tailwind + shadcn/ui exclusively. No CSS files, no inline styles, no competing UI libraries." — CLAUDE.md §2 rule 6
- "Minimal diff. The smallest correct change; no unrelated refactoring, formatting, renaming, optimization, cleanup, dependency or architectural changes." — CLAUDE.md §4a rule 4
- "Text budget: the change adds no new sentence on screen. Every new visible string is an icon, a coloured marker or a 1–3 word label, with any explanation as tooltip text." — plan-for-free-agent §1 (owner-preferences 23)
- "Never bypass or weaken verification. No skipped/`.only`/`.skip` tests to get green, no loosened assertions, no `eslint-disable` without a one-line reason." — CLAUDE.md §2 rule 12
- "Additive contracts only." — nothing here changes an API; do not touch backend files.
- Frontend tests run only as `docker compose run --rm --no-deps -T frontend-check npx vitest run <path from frontend/>` — never on the host or in the `frontend` container.

## Copy this
- Tooltip-on-wrapper: other `title=` attributes in `ScenarioStepCard.tsx` (e.g. the `as {runAsLoginName}` chip).
- Popover branch test: the `(WF-06)` test in `VariableInput.test.tsx` (hovers a `{{…}}` chip and `findByText` the popover line).
- Pre-flight test: `warns before running when a variable or path param is already unresolved` in `ScenarioRunView.test.tsx`.

## Steps
1. frontend/src/features/request/components/variableChips.tsx — add and export `BASE_URL_VARIABLE_HINT` (value in Settled decisions); in the `activeEnvironmentId` branch show it when `varKey === 'baseUrl'` (done when: `docker compose run --rm --no-deps -T frontend-check npx tsc -b --force` is clean)
2. frontend/src/features/request/components/VariableInput.test.tsx — add test `explains an unresolved baseUrl chip`: render `ControlledInput` with `initialValue="{{baseUrl}}/users"`, `chips`, no suggestions, with an active environment set the way neighbouring tests set `activeEnvironmentId`; hover the chip; assert the hint text is found, and that another unresolved key (`{{other}}`) still reads `other is not defined in the active environment` (done when: that file passes; the new test fails on the starting commit)
3. frontend/src/features/scenarios/components/ScenarioStepCard.tsx — custom-mode URL: placeholder `/path or full URL`; add `title="A path starting with / is added to the project Base URL."` to the `<div className="flex-[2] min-w-0">` wrapping that `VariableInput` (done when: tsc clean)
4. frontend/src/features/scenarios/components/ScenarioSuiteEditView.test.tsx — replace the three `getByPlaceholderText('https://api.example.com/path')` with `getByPlaceholderText('/path or full URL')`; in the first of them also assert `screen.getByTitle('A path starting with / is added to the project Base URL.')` exists (done when: `... vitest run src/features/scenarios/components/ScenarioSuiteEditView.test.tsx` passes; the three edited tests fail on the starting commit)
5. frontend/src/features/scenarios/components/ScenarioRunView.tsx — import `BASE_URL_VARIABLE_HINT` from `@/features/request/components/variableChips`; on the pre-flight `font-mono` span set `title={unresolvedVariables.includes('baseUrl') ? BASE_URL_VARIABLE_HINT : undefined}` (done when: tsc clean)
6. frontend/src/features/scenarios/components/ScenarioRunView.test.tsx — add test `explains an unresolved baseUrl in the pre-flight warning`: a suite whose step url is `{{baseUrl}}/users`, render, assert `screen.getByText('{{baseUrl}}')` has `title` equal to the hint constant (import it) (done when: that file passes; new test fails on the starting commit)
7. docs/handbook/user-guide/scenario-suite.md, docs/product/features.md, docs/product/priorities.md, docs/backlog.md, docs/stale-screenshots.md — see "Docs to update" (done when: each edited)
8. Run `scripts/verify.sh --fix` (done when: green); then commit with the message below.

## Tests
- VariableInput.test.tsx: `explains an unresolved baseUrl chip` — hint text shown for `baseUrl`; a different key keeps its old text.
- ScenarioSuiteEditView.test.tsx: three existing custom-step tests now find the box by `/path or full URL` and one asserts the tooltip title.
- ScenarioRunView.test.tsx: `explains an unresolved baseUrl in the pre-flight warning` — the keys span carries the hint as its title.
Run one file: `docker compose run --rm --no-deps -T frontend-check npx vitest run <path from frontend/>` · all related: `scripts/verify.sh`

## On-screen text
- Placeholder `/path or full URL` — tooltip: `A path starting with / is added to the project Base URL.`
- Chip popover for unresolved `baseUrl` (replaces the "not defined" line): `Postboy adds the project Base URL to paths that start with /. Remove {{baseUrl}}.`
- Run view pre-flight keys: tooltip `Postboy adds the project Base URL to paths that start with /. Remove {{baseUrl}}.` (no visible change)

## Traps
- In `ScenarioRunView.test.tsx` the mock project/environments might define a `baseUrl` variable, which would make `{{baseUrl}}` resolve and the warning vanish. If step 6's warning does not appear for `{{baseUrl}}/users`, check the mock scopes the neighbouring test uses; if you cannot make `baseUrl` unresolved without editing shared mock data, stop and report BLOCKED.
- Chip popover text sits in a `truncate` span; the hint is long. If it is cut off in the live app, drop `truncate` for that one text via a conditional class — do not shorten the sentence.
- `frontend/tsconfig.json` is a composite root: typecheck with `npx tsc -b --force` inside `frontend-check`, never bare `tsc --noEmit`.
- Do not edit `VariableInput.tsx`; if `title` seems to need a prop there, use the wrapper div.

## Acceptance
Any member, in a project with a Base URL: open a Workflow → Edit → Add step → "Use custom URL instead". The URL box reads `/path or full URL`; hovering it shows the Base URL tooltip. Type `{{baseUrl}}/users` with no `baseUrl` variable defined: the chip popover (hover) shows the hint; switch to the Run tab: the warning "Run will be blocked until this resolves: {{baseUrl}}" shows the same hint on hover of the key. A step with `/users` or `https://host/users` shows no warning. With no environment selected the chip still says "No environment selected". Empty step list and loading states are unchanged.

## Docs to update
- `docs/handbook/user-guide/scenario-suite.md` — in the custom-URL passage, say a path starting with `/` gets the project Base URL and a full URL is used as is; `{{baseUrl}}` is not needed.
- `docs/product/features.md` — one bullet: custom step URL box says it takes a /path or a full URL, with tooltip and an explanation for an unresolved `{{baseUrl}}`.
- `docs/product/priorities.md` — mark `UX-workflow-custom-url-baseurl` `(SHIPPED 2026-11-14)` in row 27, as `UX-workflow-step-duplicate` is.
- `docs/backlog.md` — add `**Shipped 2026-11-14:** …` to the item's row, as the step-duplicate row does.
- `docs/stale-screenshots.md` — add a row for `images/workflows/11-step-custom-url-mode.png` (`visual-guide-workflows.md`): placeholder now reads `/path or full URL`.

## Commit
Explain the Base URL on custom Workflow steps and an unresolved {{baseUrl}}

The custom step's URL box now reads "/path or full URL" with a tooltip saying a path gets the project Base URL, and an unresolved {{baseUrl}} explains itself in its chip popover and the Run pre-flight warning.

Verification: verify.sh ✓ (eslint, tsc, related vitest); live UI: pending; review: pending; product: pending
Decisions:
- Hint text is one shared constant, taken from the audit's wording.
- Run view change limited to the pre-flight warning's tooltip.
Docs: docs/handbook/user-guide/scenario-suite.md, docs/product/features.md, docs/product/priorities.md, docs/backlog.md, docs/stale-screenshots.md

Agent: opencode

## Produces
`BASE_URL_VARIABLE_HINT` exported from `frontend/src/features/request/components/variableChips.tsx`.
