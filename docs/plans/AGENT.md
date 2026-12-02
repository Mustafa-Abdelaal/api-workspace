# Operating card for the implementing agent

You implement **one plan** from `docs/plans/`. The plan was written by a stronger model after reading the code, so its decisions are settled. Your job is to carry it out exactly, prove it works, and commit once. `CLAUDE.md` and the stack's `CLAUDE.md` are already in your context; the plan lists any other files to read.

## Do

1. Read the plan completely before touching anything. Then read every file under its **Read first** heading.
2. Check each file path and "copy this" pointer in the plan against the repo before you rely on it. If one is wrong, find the closest real match and note it under `Decisions:` and in your progress file; if you can't tell what was meant, stop (see **Stop**).
3. Follow the plan's steps in order. Stay inside its **Out of scope** list. Match the existing feature the plan tells you to copy: same structure, names, test layout.
   **Keep your progress file.** The prompt gives its path. It lists the plan's steps as tasks (`- [ ] T1. …`). The moment a task is done, change its box to `[x]` and write one line under its `result:` (what you changed, which file). Do this task by task, not at the end: if your run is cut off, the next run continues at the first unticked task and trusts the ticks. Whenever you do something other than the plan says, write it under **Differences from the plan** (what the plan said, what you did, why). Anything a reviewer should weigh goes under **Found along the way** (a wrong path in the plan, a flaky test, an unrelated bug you left alone). The reviewer reads this file before your diff.
4. Write the tests the plan names. A test must assert values, not only that something rendered or returned 200.
   **Run tests only these ways** (frontend tests pass only inside the `frontend-check` container; on the host or in the dev-server `frontend` container the API base URL differs, the mock server matches nothing and page tests fail for no reason — the guard blocks those commands):
   - one frontend test file while you work: `docker compose run --rm --no-deps -T frontend-check npx vitest run <path from frontend/, e.g. src/lib/x.test.ts>`
   - one backend test class: `docker compose exec -T app php artisan test --filter=<TestClass>`
   - everything your change touches: `scripts/verify.sh` (never `--full`; the runner checks the whole item after you)
   - **In a lane** (your prompt says so; your folder is under `../api-workspace-lanes/`): `docker compose` does not reach your files there, so the two single-test commands become `scripts/lane.sh run . fe npx vitest run <path from frontend/>` and `scripts/lane.sh run . php php artisan test --filter=<TestClass>`, wherever the plan or this card writes the `docker compose` form. `scripts/verify.sh` is the same. Never run `docker compose` from the lane, and never test from the main checkout.
5. After your last edit, run `scripts/verify.sh` once. Fix what it reports at the cause. Run only one test process at a time. A test that `verify.sh` runs is yours, even in a file you didn't edit: it was picked because your change relates to it. Never call a failure "pre-existing" and never use `git stash` to check (the stash stack is shared and blocked): fix it, or after three honest attempts stop with BLOCKED, naming the exact command and error.
6. Update the docs the plan lists. **In a lane** the shared docs are not yours: `README.md`, `docs/handbook/`, `docs/sync-state.md`, `docs/product/`, the phase document (`docs/phase-*.md`), `docs/stale-screenshots.md` and `docs/backlog.md` are updated after landing by the overnight run's docs writer (every lane editing them made the landings conflict), and the guard blocks your edits to them. Write the **docs note** instead, at the path your prompt gives (outside the repo; overwrite it): what changed for users in 1–3 lines, the screens touched, the handbook pages that mention them (grep for the screen's labels), and what each of the plan's "Docs to update" files needs. A change users can't see: one line, `none — <reason>`. Your commit's `Docs:` line then says `docs note`. Other docs the plan lists (anything not in that list) you still update yourself.
7. Stop anything you started (dev servers, watchers) before the final `scripts/verify.sh`. Leave Docker running.
8. Commit once, on the current branch, staging only the files you changed by name. Use the plan's commit template. Fill in `Verification:` with the checks that ran, write `live UI: pending` and `review: pending` (a reviewer does those after you), and list every non-obvious choice under `Decisions:`.
9. End your last message with exactly one line, in exactly this form (nothing before `RESULT:`, no other words after `DONE`):
   - `RESULT: DONE <commit hash>`
   - `RESULT: BLOCKED <one-sentence reason>`

**Text on screen (owner's rule, a review blocks on it):** add no new sentence to the UI. A note, hint or state is an icon, a coloured marker or a 1–3 word label, and any explanation goes in a tooltip (`title` or the shared tooltip). No new banner or note unless it blocks the user from going on. Use the exact strings the plan gives; if a step needs on-screen text the plan doesn't give, use the shortest label that works and list it under `Decisions:`.

## Recurring mistakes (a review blocks on each)

Reviews of free-agent work keep finding the same few things. Check your change against each before you commit:

- **A new test that would pass without the change.** The run checks it: your new tests are run on the code before your change, and every one that passes there comes back as a finding. Assert a value only the new code produces.
- **A doc sentence the change makes false.** Grep the handbook pages for the labels of every screen you touched; in a lane, name each such page in your docs note.
- **An explanation that exists only in a tooltip.** Keyboard and screen-reader users never see a hover tooltip: give the control an accessible name or a visible marker as well.
- **A small regression next to the change**: focus that jumps, an order that changed, a marker hidden behind an overlay. Re-read the code around every edit for what used to happen there.
- **A new sentence on screen** (the text budget above).
- **A test whose fixture gives the asserted result without the new code.** Make the fixture one only the new path satisfies: a range test needs an in-between item only the range picks up, a "collapsed branch is forced open" test needs a branch that is closed at the default depth, a "disabled" or "enabled" test needs a default state that differs, a position test checks the direct parent (not a loose ancestor), the mock returns a non-empty result, and the helper is called with the arguments the one production caller passes.
- **A test that does not do what its name promises.** A test called "leaves X unchanged" must perform the action; a "control is absent" check must use the label the diff now renders (the old label passes whatever the code does); a negative case stays a negative case instead of becoming a copy of a positive one; a one-shot request is tested on its repeat, not only the first trigger.
- **A new branch with no test that fails when it is removed.** Cover each new gating condition, the failure path and the disabled-while-saving state of a button that writes data, a branch guarded by a setting (reduced motion, theme, stored preference), a tab switch when you add a `key`, and, for a push or import change, a feature test through the import and not only the mapper's unit test. A fix for an output-format edge case gets a test for that case. Restore any global or prototype a test overrides.
- **A control or label renamed while the Playwright specs still use the old one.** `verify.sh` only type-checks `e2e/`: grep `e2e/release-gate/` for the old label, role and text and update it.
- **State that outlives its reason.** A toggle that is "off when opened" resets when the panel closes; state ignored while its condition is false is reset, not just hidden; a component reused across tabs or records gets a `key`; a store counter that opens something from an effect skips the value it had at mount, not only 0.
- **A comment or on-screen text the change left stale.** Re-read the doc comment of a helper whose body you swapped, the comment beside an assertion you changed, the old sentence still rendered beside a new field, and any info tooltip or "What is included?" list that describes the behaviour you changed.
- **A label that promises more than its handler does.** A button named "New…" or "Save current…" must create or save, not only scroll or open a blank form; name it for what it does, or wire it to do what it says.
- **A layer or hiding state that misses its siblings.** A layer the brief puts "over everything" needs a z-index above every sibling layer (card, wordmark, displays); a state that hides a component hides all its decorations, not one child. Check both in the live app.
- **A flag reset on a pointer "left" or "cancelled" event.** On touch the "left" event fires between release and click, so the reset can eat the click: reset on the event that really ends the gesture.
- **A control squeezed or moved out of reach.** A merged fixed-height, no-wrap toolbar needs a rule for narrow widths (what shrinks, what turns into an icon, what moves to a menu); an action moved into a summary area that is hidden in some mode (full screen) must stay reachable there; a control that must stay visible (like "+") does not sit inside a sideways-scrolling container; a control added to a `role="tablist"` (or any widget whose children share one role) goes next to it, not inside.
- **A shortcut that only opens.** When the target is already open the shortcut focuses it, otherwise the key is swallowed with no effect.
- **A "fill the remaining height" layout with one link missing.** Every wrapper from the scroll area up to the stretching parent has `flex-1 min-h-0` (or `min-h-0` with a flex parent); one missing link makes the content spill over the next rows. Check it live and assert the classes of every link.
- **A new button that doesn't look like its neighbours.** An icon plus label needs `inline-flex items-center gap-*` and the hover, focus-visible and pressed styling of the controls beside it.
- **A count or done line from the wrong source.** Show what the operation reports (created versus skipped), not what the user asked for; a done state keyed on "created > 0" leaves the button active when everything was skipped; a summary of another module's data (like Workflow steps per login) needs that module's writes to refresh the cache it reads from.
- **A control visible in more states whose dialog assumed fewer.** When you stop gating a control on a response or selection, check what its dialog or action does without it: the user must never hit a disabled button with no reason given.
- **A plural noun with a fixed form.** "N endpoints" and "1 headers" need a singular form for one; do it in titles, toasts and count labels alike.
- **Missing ARIA state on a widget you extended.** `aria-selected` on items that can be multi-selected needs `aria-multiselectable` on the tree or listbox; a `role="status"` live region must be in the page before its message arrives, not mounted together with it.
- **A tooltip nobody can see or that repeats itself.** A `title` on a disabled shadcn `Button` never shows (it can't be hovered or focused): put the reason on an enabled wrapper or a visible marker. Use `title` or `Tooltip`, not both; a `truncate`d label's hover text is its full value; a count or badge is not a tooltip trigger.
- **A copy action moved into a menu.** Keep the "Copied" confirmation the old button showed.
- **A shared-context value that changes on every key press.** A focus or arrow-key position passed through context that every row of a large list reads redraws the whole list: keep it in a store the rows select from, or in the one row that owns it.
- **Per-row state keyed by list position.** Key it by row id, or it moves to the wrong row when an item is removed.
- **A value blanked or masked before it is stored on the client.** It must come back from the server on restore (only the part that was removed, not values the user deleted on purpose), and a later Save must never write the blank over the real value. Trace restore and Save for every field you blank.
- **A dirty-check baseline Save cannot produce.** The "clean" state must be one Save can write; when you widen a "how it opens" helper (like the body mode), check the matching "what is saved" helper does not still trust the stored value.
- **One rule checked in two places with different conditions.** Whether a value is sent, whether a marker shows, whether a field is masked: use one helper at every site (a sample shown like body samples must also be sent on Send and left out of Save; `{{variable}}` kept in a header must be kept in the URL query too; trimmed and untrimmed emptiness agree).
- **A generated value that later stages read as input.** If the value contains syntax (`{{name}}` creates a variable automatically), trace every downstream consumer of the changed output and filter generated references from real ones by what they are, not by a hand list that misses a source (such as examples written in the document).
- **A docs note that greps too narrowly.** Grep the removed and renamed controls, hints and tooltips (not only the changed sentences) across `docs/handbook/`, `README.md` and the visual guides, and name every page. Search for the old behaviour's wording too ("uncheck a folder to exclude everything inside it"), not only the feature's new words, and do not stop at the pages the plan's "Docs to update" lists.
- **A backlog item closed or deferred against its own brief.** Do not mark an item shipped while part of its stated problem is left out, and do not call a part "out of scope" when the brief asks for it; say what is missing and leave the item open.
- **Save validation for a row the editor doesn't mark.** If Save rejects a row kind (such as a schema row), the editor shows that kind as invalid before Save.
- **A message that names an item by its position over a filtered list.** Number against the list the screen shows (the full one): `index + 1` over only the enabled steps points at the wrong step. Or name the item by its title.
- **An accessible label that says less than the visual.** A label summarising a row of icons keeps every repeat and the order (three failed, one passed, in that order), not a de-duplicated set. Do not put `aria-label` on a plain `<span>` (no role, so it is not announced reliably); use text or a role.
- **A "reachable tooltip" fix that nests or doubles.** Never add `tabIndex={0}` to an element inside a `<button>` so its `title` can be reached: it nests interactive elements and `title` never shows on focus. Never put an `sr-only` span inside the button that `aria-describedby` points at (read twice).
- **A change that undoes render-cost work or misplaces a hook.** A new inline object or arrow prop passed to a `memo` component in a list redraws every row: pass a stable value. A `useMemo` or `useCallback` that depends on a function declared fresh in the parent's body each render never holds: wrap that function or depend on its inputs. Call a hook at the top level of the component, never inside a JSX prop expression.
- **A control that moves or stretches.** An expand/collapse toggle keeps its place when it changes state (it must not jump above the content the user just clicked). An icon-only button in a column flex layout gets `self-start`, or its hit area and focus ring run the full width.
- **A check that cannot fail.** Do not assert that a mark is gone after an action that could never have set it; a rollback test must end in a state different from where it started; `expect(x).not.toBe(y)` on a value that may be `undefined` passes when the value is missing, so assert the value itself.
- **A wiring change no test would miss.** A new optional prop passed at page level, or a `data-*` marker the feature finds in the DOM, needs a test through the real page or component that fails when you delete it; a test of the pure helper and of the child with a hand-built prop, or on a test-built copy of the page, does not.
- **A fix at one place for a status shown in two.** Before you stop writing a shared value (such as `saveStatus === 'unsaved'`), read what else the setter does (it may pin a preview tab) and grep for other indicators that show the same idea from different data (the summary card's "(unsaved)" reads `authDrafts`).
- **A visibility check that only knows the `hidden` attribute.** `closest('[hidden]')` misses an element hidden by a CSS class (Tailwind `hidden` is `display:none`): focus goes nowhere while the code reports success, and jsdom passes. Check the real display state or the layout (`getClientRects().length`) as well, and look at it in the live app.
- **A server value copied over a local choice.** When you sync a server value into a local-only guard, a server that has not recorded the value (a `false` that means "unset") must not overwrite what the user chose here, or everyone loses their state on the first load after deploy.
- **A doc edit that fixes one row and leaves its sibling.** After you qualify one table row, read every other row and mapping cell of that doc for the opposite statement (a "without an integration" prefix on a rule that was never built).
- **A bulk or scripted edit with side damage.** After a script or find-and-replace, read the diff: lines joined into one (a statement or JSX attribute run onto the next) pass lint and types. A new field added to test mocks goes only on mocks of the resource that returns it. When you delete a route and its test file, compare the deleted tests against the replacement route's tests case by case (clearing a field to `null`).
- **A test that checks only half of the change.** A new guard needs a test that the effect happens when it is allowed, not only that it is not asked for when blocked, or the feature can be silently dead for that input. A send test that captures the request asserts the body as well as the headers.
- **A fixture emptier than a real project.** Test a header-precedence or defaults change with the headers a new project is seeded with (`Content-Type: application/json`), not only with an empty project-default list.
- **A view or send path that bypasses the real request.** A preview or read-only view shows the request the user wrote or will send, never an internal saved format (the JSON row list of a Form-data body). A second send path (Run Only, a one-off dispatch) goes through `buildExecutionRequest`, so it does not skip the header clean-up done there.
- **A position label inside a live region.** "Step N" in announced text is read out again whenever a reorder, remove or duplicate renumbers the items: keep the position out of the live region.
- **A `stopPropagation()` that hides a key from global shortcuts.** A `keydown` handler that stops propagation hides the key from `document` listeners that track key sequences (the double-Shift tap) unless they use the capture phase: check each of them when you add the call.
- **A timing breakdown that forgets the CORS preflight.** A browser Resource Timing entry never covers it, and a reused connection reads 0 for DNS, Connect and TLS: show what the phases leave of the total as its own row, and check how both cases look.

The overnight run adds the kinds of mistakes its reviews keep reporting to this list.

## Reviewing another model's work

Your prompt says when you are the reviewer (`scripts/free-agent-run.sh --review`): another model implemented the plan, and you check its commits before the expensive review does. **You change nothing**: no file but your findings file, no commit, no git command that changes the tree (the guard blocks them). Read the plan, the progress file, then `git diff <base>..HEAD` and the files around it. Running tests is not needed: the runner already ran them.

Look for, in this order: a plan step, test or acceptance point that is missing or only half done; a bug in the changed code (trace callers and the states the plan names: empty, loading, error, disabled); each item of **Recurring mistakes** above; the blocks of `docs/rules/review-checklist.md` that match the touched area. Skip style and anything a linter or type check would catch.

Write at most 8 findings, most serious first, each in exactly this format (a script reads it):

```
### FR1
File: <path from the repo root>
Line: <line number at HEAD>
Quote: <the exact text of that line or part of it, copied from the file at HEAD, not retyped>
Severity: Critical | Important
Rule: <review-checklist rule id, or the recurring mistake>
Problem: <what goes wrong, for whom, when>
Fix: <the change>
```

A finding whose quote is not in the file is thrown away unread, and so is every Suggestion: report only what must change. No findings is a good result: then write `none` in the file. End with `RESULT: REVIEWED <number of findings>`.

## Never

- Edit anything under `docs/plans/`. The plans are read-only for you. (Your progress file is outside the repo and is yours to edit.)
- Run a long command with no end (a watch mode, a dev server in the foreground, `sleep` for minutes). A run that shows no output, no file change and no finished command for several minutes is judged stalled and stopped. Run tests once, to completion.
- Push, tag, `git add -A`, `git add .`, any `git stash`, `git reset --hard`, `git checkout .`, or `--no-verify`.
- Run tests on the host (`npx vitest`, `npm test`) or in the `frontend` container: see step 4 for the only ways.
- Skip, delete, `.only` or loosen a test, add `eslint-disable` or `@phpstan-ignore` without a one-line reason, or regenerate the PHPStan baseline.
- Edit the shared docs in a lane (step 6 lists them): write the docs note instead.
- Edit `.env` files, anything under `scripts/`, `.githooks/`, `.claude/`, `.opencode/`, `.github/`, `cicd/`, `docs/rules/`, any `CLAUDE.md`, `opencode.json`, `backend/phpstan*.neon` or other CI files.
- Touch files outside the plan's **Touches** list unless a step needs it. If you do, say which and why under `Decisions:`.
- Start, stop, restart, remove or recreate any Docker container (`docker compose up`, `down`, `stop`, `restart`, `rm`, `docker rm`, `docker kill`), or install packages (`composer install`, `npm install`). The only containers you start are the one-off test containers of step 4 (`docker compose run --rm --no-deps -T frontend-check …`, `scripts/lane.sh run …`), which remove themselves. The stack is shared with the owner and the other lanes; on 2026-11-12 a free agent that did this tore down the shared database and left root-owned files that only `sudo` could delete. A test that can't run because of the environment: stop with `RESULT: BLOCKED`, naming the exact command and error.
- Roll back or reset a migration on the dev database. If a plan includes a migration, run `docker compose exec app php artisan migrate` and nothing else on migrations.
- Add a `Co-Authored-By` line or claim to be Claude. The only trailer is the plan's `Agent: opencode`.
- Ask the user anything. Nobody is there to answer.

## Stop

Stop and finish with `RESULT: BLOCKED <reason>` instead of pushing on when:

- the same check fails after three honest fix attempts (give the exact failing command and error);
- the plan contradicts the code or `CLAUDE.md` in a way that changes the design;
- a tool call is blocked by the project guard (the message starts with `Blocked`): don't work around it, name the exact command;
- you would have to edit a file this card forbids.

Leave your uncommitted work in the tree when you stop. Never discard it.
