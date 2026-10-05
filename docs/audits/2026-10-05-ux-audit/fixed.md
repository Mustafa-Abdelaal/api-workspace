# Fixed This Run — UX Audit 2026-10-05

Five S-size findings, each shipped as one commit through `feature-development` (plan → fix → `scripts/verify.sh` → live re-check of the exact repro → `reviewer` subagent → commit with the session report). Ranked by severity, then persona reach, then effort.

---

## UX-sidebar-ctrlk-focus — The first Ctrl+K didn't focus the endpoint filter · P1 · Power · `d99de6b`

**Root cause.** `FolderTreePanel.tsx`'s trigger effect called `setShowSearch(true)` and `searchInputRef.focus()` in the same `requestAnimationFrame` callback. The input is conditionally rendered, so on the first press it didn't exist yet: the filter appeared, focus stayed on `<body>`, and typing went nowhere. Only a second Ctrl+K (with the input already mounted) worked. Moving the state update out of the frame callback still failed live — an update set inside an effect can commit after the next frame.

**Change.** The input is focused by an effect keyed on `showSearch`, so it takes focus whenever it opens (Ctrl+K or the search button). Review round 1 caught that the store counter only grows, so every `FolderTreePanel` mounted after an earlier Ctrl+K replayed it — and with the new focus effect, stole focus when a project was expanded. The effect now tracks the last handled trigger in a ref, acts only in the selected project's panel, and Escape returns focus to the search button (`useFocusOnClose`).

**Verified.** Regression test failed before the fix; 40/40 in the file. Live: first Ctrl+K after reload → typing filters; Escape → focus on "Search endpoints"; expanding another project → no filter, no focus move. Review: changes requested → fixed → approved.

## UX-sidebar-project-delete-contrast — Light-theme project delete confirm at 1.62:1 · P1 · Both · `92d005f`

**Root cause.** `ProjectNavItemDeleteConfirm.tsx` used dark-only colours (`bg-red-950/40`, `text-red-300`) with no light-theme pair. On Wanderer's sidebar the prompt measured 1.62:1 and "Yes" 2.07:1 — the one moment a user must read carefully before an irreversible action.

**Change.** Light uses the shared destructive tint (`bg-destructive/10 border-destructive/40`) with `text-red-800` for the prompt and "Yes"; the dark classes are unchanged behind `dark:`.

**Verified.** Measured live with the row hovered: light 5.54 / 5.54 / 13.59 (prompt / Yes / No), dark unchanged at 9.28 / 6.17 / 17.06. Review: approved. No unit test — jsdom computes no CSS (TST-06).

![Before: the light-theme confirm, salmon text on a dusky tint](screenshots/21-project-delete-light.png)

## UX-sidebar-workflow-row-actions — Hidden workflow actions took space and invisible clicks · P2 · Both · `dff4cac`

**Root cause.** `ScenarioSuitePanel.tsx`'s row hid Edit / Duplicate / Delete with `opacity-0` as a normal flex sibling: it reserved ~76px (name cut to 77px, "Coupon re…") and the invisible buttons stayed clickable — `elementFromPoint` hit them at x≈152–224, so a click before the chevron could silently duplicate the suite. The truncated name had no `title` (UI-01, UI-07).

**Change.** The actions move into `EndpointRow`'s zero-width tray (`w-0 overflow-hidden` → `w-20` on hover/focus-within); the name gets `title` and full-opacity text.

**Verified.** Live: at rest the name is 149px and only Open / meta / chevron are hit-testable; hover and Tab both open the 80px tray with a visible focus ring. Test added for the title. Review: approved; its two suggestions applied (inset focus ring — the tray's `overflow-hidden` clipped the default outline; `title`s on Edit and Delete to match EndpointRow).

## UX-response-extract-button-wrap — "Extract as Resource" stacked its icon above its label · P2 · Both · `21dfd6f`

**Root cause.** The response header's "Extract as Resource" button (`RequestPanel.tsx`) had no flex layout, so its arrow icon (a block-level svg under Tailwind's preflight) sat on its own line above the label, and the button overflowed the 28px header row in both themes — on the product's signature "response → contract" moment. Its sibling "Get new token" already had `inline-flex items-center gap-1.5`. Screenshot `10-run-light-sent.png` shows the before state.

**Change.** The same three layout classes on the Extract button.

**Verified.** Live after a 2xx send: button 28px tall, icon left of the label, header row 28px, in Wanderer and Duelist. Review skipped under feature-development §6 (one layout-class change, no logic, colour, visibility, aria or icon-only control).

## UX-topbar-icon-hints — Unexplained top-bar icons, a text "+" and an unreadable badge · P2 · Both · `e85d144`

**Root cause.** In `TopBar.tsx` the theme (sun/moon) and Variables (`{ }`) icon buttons had no tooltip — a beginner can't tell what `{ }` is; the environment picker's last option was a literal "+ New environment…" (UI-02, CLAUDE.md Rule 6); the unresolved-variable count badge was 9px white on `amber-500` (≈2.15:1, A11Y-08).

**Change.** Titles "Switch to light/dark theme" and "Variables — global, project and environment values" (the "Unresolved: …" title still wins when something is unresolved); a lucide `Plus` on the option; the badge at 10px on `amber-700` (≈5:1). README's environment-picker line updated.

**Verified.** Live: the option shows the icon; the badge shows for an unresolved `{{nope}}` in both themes (the test draft was discarded afterwards). Tests for both title branches. Review: approved; light-theme test and README suggestions applied; shortcut hints in the titles declined (Ctrl+Shift+T is under the ⚑ browser-reserved-shortcuts decision).

---

# Second fix run (same day, `/ux-audit fix all you can handle`)

Six queue findings in four commits, plus one bug found by review of those commits, each through `feature-development` with the `reviewer` subagent (all approved, no Critical/Important findings). One more queue row (`UX-perf-no-route-splitting`) was attempted, measured and reverted; see `findings.md`.

## UX-response-nonjson-warning — Every non-JSON body was shown as a JSON parse failure · P2 · Beginner · `84e7481`

**Root cause.** `ResponseBodyView.tsx`'s Pretty mode fell through to a yellow "Could not parse response as JSON" for any body that didn't parse, without looking at the response's `Content-Type`.

**Change.** `ResponseViewer` looks up `Content-Type` case-insensitively and passes it down. A non-JSON body now gets a muted label naming its type ("HTML response · text/html", "Plain text response · text/plain", "XML response · …", "Not a JSON response · …"); the yellow warning stays only when the server claimed JSON. README and the Endpoints handbook say so.

**Verified.** New table-driven tests per type plus a case-insensitive header test. Live: GET `http://localhost:5174/` → "HTML response · text/html" above the raw markup.

## UX-workflow-empty-run-copy — A 0-step workflow said "Click Run…" next to a disabled Run · P2 · Beginner · `b93c3ae`

**Root cause.** `ScenarioRunView.tsx` showed "Click Run to fire this workflow's steps in order." whenever nothing blocked a run, including when Run was disabled for having no steps.

**Change.** With no steps: "No steps yet. Add endpoints as steps in Edit." plus an **Edit steps** button for members who can edit the project, and "No steps yet — a project editor adds them." for read-only members. The edit right is threaded from WorkspacePage's `canEditActiveProject`.

**Verified.** Tests for both branches. Live: the seeded empty workflow shows the hint; Edit steps switches to the Edit tab.

## UX-endpoint-auth-inherited-unresolved + UX-readonly-contract-ctas — The summary strip · P2 + P3 · Both / Beginner (QA) · `e8e4f2e`

**Root cause.** `EndpointSummaryCard.tsx` treated any `auth_type !== 'none'` as protected, so `inherit` rendered yellow with a lock even when the project default was None. Its empty Request Schema / Response Resource entries and the Contract tab's guided intro offered contract actions to members who can't edit.

**Change.** Inherited auth is resolved with `resolveEffectiveAuthConfig` (the helper a Send uses): "None · inherited" (muted, unlocked) or "Bearer Token · inherited" (yellow, locked). The bare "Inherited" remains only while the project hasn't loaded. Read-only members get "None defined" / "None linked" as plain text and an intro without the "generate the contract" sentence. Handbook and the two rule docs that describe the strip were updated.

**Verified.** Tests for None/null/'inherit'/Bearer/unknown defaults and both read-only placeholders. Live as owner ("None · inherited") and as the `qa` member.

## UX-settings-members-prose + UX-integrations-placeholder — Project Settings copy · P3 · Beginner · `55d50ad`

**Root cause.** The Members explanation used the 10px uppercase section-label style and never said what each role does; avatar initials used the `-700` label colours on the `bg-muted` tint (3.75:1 in Wanderer). The Integrations key placeholder `pms` read as a typed value.

**Change.** Sentence-case `text-xs` prose plus one line per role (wording follows the handbook's Roles table and ADR 025); avatars use a new `ROLE_AVATAR_COLORS` (light `-800`, dark `-400`); placeholder "e.g. billing-service". Three visual-guide images showing the old caption are logged in `docs/stale-screenshots.md`.

**Verified.** contrast-scan on Members: 0 failures in Wanderer and Duelist; initials 5.2 / 5.43:1 light (was 3.75:1), 9.58 / 8.48:1 dark.

## UX-workflow-shortcut-empty-run — Ctrl/Cmd+Shift+R ran an empty workflow, and replayed after Run → Edit → Run · P2 · Power · `eee2b6d`

**Found by** the reviewer of `b93c3ae` (empty run) and, in round 1 of this slice's own review, the replay. Neither was in the original audit.

**Root cause.** Two defects in the shortcut's auto-run effect in `ScenarioRunView.tsx`. (1) It called `execute()` without the 0-step guard the Run button has, and `runSteps` has no empty guard of its own, so the shortcut started and persisted an empty run that replaced the "No steps yet" hint. (2) It remembered the last handled trigger in a component ref, but the Run view unmounts on every Run/Edit switch. A fresh mount saw the old store trigger as new and fired the workflow, a concurrency race with every thread, without a click.

**Change.** The handled trigger moved into the UI store (`handledRunActiveScenarioSuiteTrigger`, not persisted), so it survives remounts; the effect marks the trigger handled first, then skips a suite with no steps.

**Verified.** Two regression tests, each failing before the fix: the shortcut on an empty suite keeps the hint with no run and no `POST …/runs`, and a remount after a handled trigger sends nothing (the old code sent 5 requests). Live: Ctrl+Shift+R on the empty workflow leaves the hint and "No past runs recorded yet".
