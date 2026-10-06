# Fixed This Run — UX Audit 2026-10-07

Eight slices, six commits plus this report. Every behavioral slice went through the `reviewer` subagent (verdicts below).

## UX-step-rawform-reread — Step body kept stale rows after a Raw edit · P3 · Power · `e4917f3`

**Root cause.** `ScenarioStepCard.tsx`'s Form tab kept the old rows whenever any existed, so Raw edits were dropped on the switch back, and saving persisted the old rows. The request builder fixed the same thing in `3264f90`.
**Change.** `bodyRowsForForm()` in `lib/stepDraft.ts` mirrors `setBodyMode`: text edited in Raw wins when it parses as a JSON object; unchanged text, non-object text and all-disabled rows keep the rows.
**Verified.** Live: Raw `{"code":"SAVE20","qty":3}` then Form showed `code = SAVE20 (Text)` and `qty = 3 (Number)`. 143 tests; review APPROVE.

## UX-refresh-false-success — Refresh said "refreshed" when every request had failed · P2 · Both · `8d2ad9f`

**Root cause.** `TopBar.tsx` toasted success after `invalidateQueries()`, which resolves even when its re-fetches fail, so the `catch` was dead. After the session was killed, the app redirected to login with a green "Workspace data refreshed".
**Change.** After the refresh it checks the active queries for an error state and toasts "Some data could not be refreshed — check your connection and try again".
**Verified.** Live: with the endpoints request aborted the error toast showed; a normal Refresh showed the success toast. Test fails on the old code. Review APPROVE.

## UX-toast-theme-mismatch — Toasts followed the OS theme, not the app's · P2 · Both · `8d2ad9f`

**Root cause.** `App.tsx` passed `theme="system"` to sonner, so a light toast appeared over Duelist (seen on the login page after session expiry) and a dark one over Wanderer for an OS-dark user.
**Change.** `theme={useUIStore((s) => s.theme)}`. New `App.test.tsx` asserts `data-sonner-theme` follows the toggle live.
**Verified.** Live: toasts dark in Duelist. Review APPROVE.

## UX-drift-chip-contrast — Drift labels failed AA in Wanderer · P2 · Both · `5bd188e`

**Root cause.** `text-yellow-700` on `bg-yellow-500/20` (Validation tab count, 4.21:1) and `text-orange-700` on `bg-orange-500/10` (Type Mismatch, 4.33:1); Nullable Violation had the same pairing.
**Change.** `-800` for those three in light mode (about 6:1); dark classes unchanged.
**Verified.** `contrast-scan.js` on a drifting response's Validation tab: those failures are gone; only the known active-tab tint (4.36:1) remains. Review APPROVE.

## UX-inputs-unlabeled — Four inputs had only a placeholder for a name · P2 · Both · `5bd188e`

**Change.** `aria-label` on the open-tabs filter, the invite-member search, a Workflow step's Label (`Step N label`) and its raw Assertions textarea (`Step N assertions (JSON)`). Found by the impeccable audit, verified in source.

## UX-run-failed-rule-hidden — A failed per-thread assertion showed no reason on screen · P2 · QA · `817a863`

**Root cause.** `ScenarioStepRunView.tsx` put the reason ("Expected status to be 201 — got 200") only in a hover `title` on a non-focusable span and an `sr-only` copy; batch results were visible. Found in the suite-run walk.
**Change.** Each distinct failed per-thread rule is listed under the timeline with "N of M threads", the same style as batch lines; first five, then "+N more distinct failures", long labels wrap.
**Verified.** Live in both themes (5-thread run asserting 201 against a 200 endpoint), scan clean. Review round 1 found one Important issue (unbounded list when every thread's message embeds its own id), fixed; round 2 APPROVE. README and the scenario-suite handbook updated.

## UX-form-key-squeezed-narrow — Form key field shrank to 57px in a narrow pane · P2 · Power · `06f17d0`

**Root cause.** `FormBodyEditor.tsx`: the key cell held the input plus the field type and "required" tags in a `1fr` column; at 1100px with the Variables panel open the pane is about 500px and `customer` showed as `custor`.
**Change.** The key column is `minmax(140px,1fr)`, and the type word hides below a 520px pane (`@container`); the required tag stays.
**Verified.** Live at 1100×800: the key input measured 100px (was 57px). Review APPROVE.

## UX-admin-users-narrow — Admin → Users wrapped every email onto two lines · P3 · Admin · `06f17d0`

`AdminUsersPage.tsx`: `max-w-2xl` to `max-w-4xl`. Verified live in both themes.

## UX-step-default-raw-poisoned — An Example prefill made every new step open in Raw · P2 · Both · `a93f88a`

**Root cause.** Found by the critique (Assessment A), confirmed in code: since `1f6b301` the prefill passes `bodyMode: defaultBodyMode(bodyText)` through `updateStep`, which also saved it as the remembered Form/Raw default (Finding F-04). Picking an endpoint whose Example body is a list made every later step start in Raw, against Rule 14.
**Change.** `updateStep(key, patch, rememberMode = false)`; only the step card's own Form/Raw tabs remember.
**Verified.** Test extended (the list-body Example leaves `defaultStepBodyMode` at `form`; fails on the old code). Review APPROVE.

## Not fixed, and why

| Row | Why |
|---|---|
| UX-tabs-unsaved-vs-4xx-dot | Ring vs italic is still a direction call; DESIGN.md names neither. |
| UX-accent-tint-contrast | Needs a DESIGN.md recipe change (still 4.36:1 live). |
| UX-response-duplicate-extract-cta, UX-response-extract-nonjson | Which CTA survives is a direction call; the second row follows it. |
| UX-request-default-subtab | Two plausible defaults. |
| UX-settings-base-url-copy, UX-workspace-empty-state-cards | Follow the pending ⚑ decisions. |
| UX-sidebar-delete-confirm-escape, UX-workflow-shortcut-pending-trigger | Size M. |
| The four 2026-10-05 and two 2026-10-06 ⚑ items | Pending your decision; not touched. |
