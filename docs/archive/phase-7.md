# Phase 7 — V1 Hardening & Roles

## Milestone Goal

Every feature on the product roadmap (`docs/product-vision.md`) shipped by the end of Phase 6. Phase 7 finishes that work rather than adding new product areas: it closes the small follow-ups left behind by Phase 6, lets QA members edit, and ends with the V1 release.

Scope was set by the user on 2026-09-25, when Phase 6 closed: all four candidate directions (follow-up hardening, roles & permissions, Workflow depth, V1 release) are in. The Workflow-depth direction turned out to be already built. Phase 6.2's Future Scope items F-1–F-3 were never ticked, but each had shipped: DTO/Resource pickers in the New Endpoint dialog (`7cebb06`, `EndpointFormModal.tsx`), two-run comparison (`56a3795`, `RunComparisonView.tsx`) and Workflows as workspace tabs (`0513640`). So Phase 7 has no Workflow-depth track; see `docs/archive/phase-6.md` § Phase Closeout.

**When Phase 7 closes:** opening an Example fills the path parameters it was captured with; the primary workflow can be completed by keyboard alone; no surface forces a user to read raw JSON; a project owner can grant or revoke edit rights per member, including for QA members, and the backend checks that grant everywhere it checks the role today; and V1 is tagged.

---

## 🛑 Phase Gate Rule

Phase 6 (with its 6.1 and 6.2 follow-ups) is closed; see `docs/archive/phase-6.md` § Phase Closeout. Nothing blocks Phase 7.

---

## 🎯 Phase 7 Deliverables

Tracks run in order A → B → D unless a later item is blocked on nothing and an earlier one is waiting on a decision. Within a track, items are independent unless stated.

### Track A — Phase 6 Follow-ups

- [x] **A1 — Example path parameters.** Opening an Example in its own tab (commit `57d4d7f`) seeds the example's method, query, headers and body but keeps the endpoint's own path-parameter values, so the `:name` values the example was captured with are lost. The Example tab's path-param rows are filled from the captured `request_url`, matched segment by segment against the endpoint's path; a segment that holds a `{{variable}}` or `[redacted]`, or a URL that doesn't match the path, leaves the endpoint's own value. Deferred in `57d4d7f`'s report. Matching reuses History's tail-anchored `matchPathTemplate`, so the URL's host and Base URL path are skipped and any `{{variable}}` in the endpoint path (e.g. a Postman-imported `{{baseUrl}}api/...`) matches anything.
- [x] **A2 — Keyboard-only primary workflow (Phase 6.2 V-4).** Walk the primary workflow (select project → open/create endpoint → edit params/headers/body → Send → read response → save an Example → run a Workflow) with the keyboard only, in the live app, and sweep every dialog for focus trap, initial focus, Escape-to-close and focus return. Fix only what is broken; record the walk (pass or findings) in this doc. Walked and fixed in `372fe46` (dialog focus return, endpoint picker) and `072208a` (inline editors); see § A2 Keyboard Walk — Record below.
- [x] **A3 — Readable JSON on the remaining surfaces (CLAUDE.md Rule 13 / UI-11).** The four surfaces listed in `docs/backlog.md` § "Readable JSON view — remaining surfaces": the Workflow step dry-run fallback, `CurlPreviewPanel`'s `--data` body, nested bodies in `JsonBodyEditor`, and the Example form's Request Headers / Query Params (as key-value row editors). The backlog entry was removed when this shipped. Shipped in `dade9e9` (the Raw body editor's Readable | JSON toggle, the cURL preview's readable Body section) and the commit after it (the Example form's Request Headers / Query Params as name/value rows). The dry-run fallback needed no change: its `<pre>` only holds a body that failed `JSON.parse` (parsed JSON already renders in the Pretty tree), so it never shows JSON.
- [x] **A4 — Stabilize the Firefox folder drop-band test.** `e2e/release-gate/folders.spec.ts` "indicator follows the pointer within a hovered row" failed its first attempt on Firefox at Phase 6 closeout and passed on retry. Make it deterministic so the gate needs no retry. The drag did activate; the failure was a real product bug, reproduced in 11 of 20 Firefox runs with retries off. While the pointer is still over the dragged folder's own row, the drag overlay shows its "Can't drop a folder into itself" hint *in flow*, so the overlay measured 51px instead of 28px and the band (read from the overlay's center) showed "after" over the target row's middle. dnd-kit re-fires `onDragMove` only on pointer or scroll deltas, so when the overlay shrank back after the last move the band stayed wrong. The hint is now absolutely positioned outside the overlay's box (commit after `613046e`); 20/20 Firefox and 10/10 Brave runs pass with retries off.

### Track B — Roles & Permissions

The 2026-09-16 audit's deferred P0 (`docs/audits/2026-09-16-autonomous-product-refinement/deferred.md`): a `qa` member can never edit, because edit rights are the hardcoded pair `owner`/`backend` in 28+ backend `assertRole` calls and one frontend constant (`frontend/src/lib/permissions.ts` `EDITOR_PROJECT_ROLES`).

- [x] **B1 — Design, then confirm.** Choose the permission model (the audit's options: a nullable per-member edit override on `project_members` that wins over the role default, or a permission table if finer grain is needed), the migration, the API contract for setting it, and who may set it. Recorded as an ADR. This changes what users are allowed to do (CLAUDE.md §1a item 3), so the ADR is shown to the user and confirmed **before** B2 starts. Recorded in `docs/decisions/025-per-member-edit-override.md` (a nullable `project_members.edit_override` over the role default, set by the owner through `PATCH /api/members/{member}` `can_edit`), confirmed by the user 2026-09-25, including closing the `PATCH /api/projects/{project}` role-check gap in B2. Commit after `49eff0f`.
- [x] **B2 — One backend definition of edit rights.** Every inline `[ProjectRole::Owner, ProjectRole::Backend]` allow-list is replaced by a single definition that also applies the B1 grant. Done in the same pass as B3 so the 28+ call sites are touched once (the audit's own sequencing). All 31 calls in 10 services now use `ProjectMemberService::assertCanEdit` (`ProjectMember::canEdit()`: override, else `ProjectRole::editsByDefault()`); `PATCH /api/projects/{project}` is gated too (Name/Description owner, Base URL/Default Auth edit right, ADR 025 addendum). Resources expose `can_edit`/`edit_override`/`my_can_edit`, and every frontend edit gate reads `my_can_edit`; the sidebar rename became owner-only. The Members-tab switch is B3. Commit after `560f6c0`.
- [x] **B3 — Grant/revoke edit in the Members tab.** The owner can grant or revoke edit per member; the frontend gate reads the member's effective right instead of the role constant; restricted-role captions stay accurate. Full 4-tier backend coverage on the new endpoint and on at least one gated service per domain; README/handbook permission tables updated (Rule 11). Wording that still says "Owner/Backend" or "Frontend/QA can't" (true of the defaults, incomplete once a grant is reachable): README.md "Remove a string from every endpoint"; handbook `user-guide/folders.md`, `user-guide/project-management.md` (roles), `user-guide/visual-guide-project-management.md` §Members technical note, `user-guide/visual-guide-folders.md` §13; `technical/folders.md`, `technical/endpoints.md`, `technical/scenario-suite.md`, `technical/project-management.md` (bulk auth reassignment); `RestrictedAccessNotice.tsx` ("Ask an owner or backend developer"). Also: "Use as variable" → `baseUrl` by a member without edit rights now 404s but still toasts success (the missing error handling predates B2). Shipped in the commit after `ad88adf`: a **Can edit** checkbox on every member row (the owner's own row locked; read-only for everyone but the owner; "custom" when it differs from the role default), `RestrictedAccessNotice` now says "Ask the project owner for edit access", every listed doc reworded, and "Use as variable" toasts success only once the save lands (an API error toast otherwise). The 4-tier backend coverage for `can_edit` and the per-domain gated services shipped with B2 (`ProjectMemberControllerTest`, `EditRightsTest`).

### Track D — V1 Release

- [x] **D1 — Release V1.** Stale screenshots recaptured (`docs/stale-screenshots.md` empty), full suites and the release gate green in both browsers, changelog written, version bumped and tagged. Bumping the version, tagging and pushing are on CLAUDE.md §1a item 6, so each happens only on the user's go-ahead at that time. Released as **v1.2.0** (user's choice of version, and go-ahead to bump, tag and push, 2026-09-26). Screenshots `45f9703`; the first gate run failed on three stale specs and flaked on a real bug (a reload aborting the activate request undid the environment pick), both fixed in `31427d9`; then `verify.sh --full` passed and the release gate ran 166 passed / 0 failed / 0 flaky (2 skipped: the existing `drift-detection` `test.fixme`, once per browser). Changelog `docs/handbook/changelog/v1.2.0.md`; version bump and tag `v1.2.0` in the commit after it.

---

## 🚧 Scope Boundaries & Guardrails

**Guardrails carried over from Phase 6** (restated here because archived phase docs are not loaded during development):

1. **Client-side dispatch only.** Requests, including Workflow batches, are sent by the client (browser, or the desktop build). Laravel stores blueprints and results; it never routes, relays or orchestrates execution. The one sanctioned exception is the existing `POST /api/proxy/dispatch` relay for the browser build (`docs/rules/architecture.md`). No hidden retries, timing smoothing or worker scheduling.
2. **Flat assertions.** Allowed: status codes, key-value equality, payload length bounds, schema-drift checks, status distributions. Forbidden: programmable assertion DSLs, scripting environments, assertion plugin engines.
3. **Correctness, not benchmarking.** Workflows exist to expose race conditions and transactional bugs, not to load-test infrastructure. No distributed worker fleets, cluster coordination or DDoS-scale volume.

**Out of scope for Phase 7:**
- Everything still in `docs/backlog.md` (OAuth2, Postman export, a pre-/post-request script engine, email delivery for invites) until promoted into this doc.
- Organisation-wide roles, SSO, or permission grain finer than "may edit this project" — unless B1's ADR shows a real need and the user confirms it.
- Realtime/WebSocket, multi-user live sync, plugin systems, offline-first sync, speculative abstractions (Rule 9).

---

## 🎯 Phase 7 Definition of Done

- [x] Every Track A, B and D item above is ticked, with its commit hash.
- [x] B1's ADR exists and records the user's confirmation; every edit-gated backend service reads one shared definition of edit rights.
- [x] Full backend and frontend suites, `scripts/verify.sh --full`, and the release gate (Brave + Firefox) pass.
- [x] `docs/backlog.md` no longer lists anything this phase shipped; README and handbook describe the new permission model and Example path parameters.

---

## A2 Keyboard Walk — Record

Walked 2026-09-25 in the live app (Chromium, Playwright keyboard events only, a fresh account): log in → create a project → New Endpoint dialog (name, method `Select`, path) → Ctrl+L → Params → path-param value → Ctrl+Enter → Tab through the response (status actions, Body/Headers tabs, search, per-node tree actions) → Save as Example → create a Workflow from the "Race a single endpoint" template (endpoint picker, Create, Save) → Run → Tab through the thread timeline and run history.

**Passes:** every step is reachable and operable by keyboard. Every dialog (Base UI `Dialog`/`AlertDialog`) traps focus and closes on Escape; the New Endpoint and Shortcuts dialogs return focus to their opener. `Select` opens with Enter and picks with arrows + Enter. Hover-revealed JSON-tree actions become visible on focus. The shortcut table (`ShortcutsDialog.tsx`) works as documented.

**Fixed — `372fe46`:**
- **Five dialogs returned focus to the wrong control on close** — Save as Example, Import cURL, Generate Request Schema, Create Schema from Body, New Project (modal). Each used React `autoFocus`, which moves focus into the popup before Base UI records the opener, so closing it focused whatever opened the *previous* dialog (after New Endpoint → Save as Example, Escape landed on the sidebar's New endpoint button and the next Enter opened the wrong dialog). Now `initialFocus` refs (review rule A11Y-05).
- **Tab out of an open Workflow step endpoint picker dropped focus to `<body>`** — its options were Tab stops that the input's blur timer then unmounted. Options are now `tabIndex={-1}` (they are reached through `aria-activedescendant`).

**Fixed — `072208a`:** closing an inline editor dropped focus to `<body>` — New project (sidebar `+` or Ctrl+Shift+N), project rename, new root folder, new subfolder, folder rename — and a project's inline delete confirmation opened with nothing focused and dropped focus again on No. The owner now returns focus through `hooks/useFocusOnClose.ts` (New project / New folder button, the project's select button, the folder's treeitem) whenever focus would otherwise land on `<body>`, and the delete confirmation focuses No (review rule A11Y-09).

**Minor, not fixed:** focus falls to `<body>` after the Workflow editor's Create/Save, while Run is disabled, and after a confirmed project delete removes its row; the next Tab continues from the same place (the browser keeps its sequential-focus starting point), so nothing becomes unreachable.

**Walk-method notes:** Base UI's focus guards redirect asynchronously, so scripted Tab presses need ~150 ms between them or focus appears to escape the trap. Playwright's `Control+Shift+n` sends `key: 'n'` where a real browser sends `'N'`, so the Ctrl+Shift shortcuts look dead unless the letter is upper-case. The walk's outbound requests to public hosts fail in this dev container (`cURL error 35`), so the Send/Run steps targeted `http://localhost:8010/api/health`.

---

## Phase Closeout

Closed 2026-09-26 by `phase-complete`, after v1.2.0 was tagged and pushed (`befb93b`, tag `v1.2.0`).

- **DOD:** every Track A, B and D item is ticked with its commit; ADR 025 records the user's confirmation; `docs/backlog.md` lists nothing this phase shipped.
- **Suites:** `scripts/verify.sh --full` passed at `befb93b` (Pint, Larastan, PHPUnit 746/746 with 2434 assertions, ESLint, tsc, vitest 3111/3111, e2e tsc). The release gate ran at `31427d9` during D1: 166 passed, 0 failed, 0 flaky, 2 skipped (the existing `drift-detection` `test.fixme`, once per browser). It was not re-run, because the only commits after it are the changelog (`dc8535f`) and the one-line version bump in `electron/package.json` (`befb93b`).
- **Contract drift:** none. The phase's contract additions (`can_edit`, `edit_override`, `my_can_edit`; ADR 025) appear in both the Resources and the frontend types, and no Resource or type file has changed since B3 (`8e1f280`).
- **Open findings:** none at Critical or Important. The A2 walk's "Minor, not fixed" focus notes (above) stay as recorded.
- **Docs:** `docs/stale-screenshots.md` is empty. `docs/sync-state.md` is advanced from `45f9703` to `befb93b` in this closeout: the only code commit in that range is `31427d9` (the environment-pick rollback fix), and its own `Docs:` line records that no doc describes the rollback (the v1.2.0 changelog lists the fix). `dc8535f` and `befb93b` are changelog and version only.
- **Workflow check:** review skips: 3 (`45f9703` screenshots, `dc8535f` changelog, `befb93b` version bump), misses: 0.

**Next:** Phase 8 — Auth, Interop & Scripting (`docs/phase-8.md`), which promotes all four `docs/backlog.md` items on the user's choice (2026-09-26).
