# V1 Launch Readiness — Role-Based Audit

**Date:** 2026-08-24
**Scope:** Whole app, read through four personas: Backend Developer (creates/maintains endpoints), Power User (inspects contracts, runs live tests), QA/QC (triggers requests, validates responses, runs Workflows — often without backend context), Normal/first-time User. Requested by the user ahead of V1 ship: find inconsistencies, annoyances, and bugs — no new features.
**Method:** Live Playwright session against the running dev stack (`docker compose up -d` + `npm run dev`, project "TaskFlow Management API"), cross-checked against source. Three isolated research passes covered RBAC/permissions, the Workflow (Scenario Suite) feature, and cross-persona consistency; findings below are synthesized and, where flagged, independently re-verified against current source rather than trusted at face value.
**Also published as an interactive artifact** (same content, evidence screenshots inline): https://claude.ai/code/artifact/9357652d-7723-43cb-b177-34abc0c34773 — this file is the durable, repo-committed copy. Screenshots live alongside this file in `screenshots/`.

**Findings: 1 P0 (bug), 1 P0 (structural gap), 2 P1, 4 P2, 1 P3.**

---

## Executive Summary

Three things matter most before V1:

1. **The sidebar endpoint-row hover bug is real, reproducible, and worse than "half-broken highlight" suggests.** It's a hit-target collision: the hover-revealed Favorite/Edit/Duplicate/Delete button cluster physically sits on top of ~80% of the row's own "open this endpoint" click target, on every single endpoint row, all the time. Playwright's own click-retry logic hit this organically while trying to hover a row by its label. This is a P0 — fix before anyone else touches the sidebar.
2. **The permissions gap the user described isn't a missing "nice-to-have," it's a hard ceiling.** QA/QC accounts cannot edit endpoints in *any* project today — not "by default," not "unless configured otherwise" — the capability check is a compile-time constant (`['owner','backend']`) duplicated in 6 places across the codebase, with no per-project or per-user override possible at the schema level. "Let senior QC edit in Project A but not Project B, except John" is not a configuration that's missing a UI for — the data model has nowhere to store it.
3. **The Workflow feature's core quirks are mostly about unexplained concurrency jargon at the exact moment a first-time QC user needs the least friction**, not structural brokenness — two previously-audited issues (hover-only suite controls, missing keyboard shortcuts) are confirmed already fixed.

---

## P0 — Bugs

### [P0] Sidebar endpoint row: hover-revealed action buttons cover ~80% of the "open endpoint" click target

**Location:** `frontend/src/features/endpoints/components/EndpointRow.tsx:168-240`
**Persona impact:** Everyone who uses the sidebar — Backend Dev organizing endpoints, QC opening one to run it, Normal user browsing. This is almost certainly the "highlight half-broken / another endpoint half-selected" bug you flagged.

The row's primary click target — the `<button aria-label="Open {method} {path}">` wrapping the endpoint name — is `flex-1`, so its layout box spans the full remaining row width. The Favorite/Edit/Duplicate/Delete cluster (`EndpointRow.tsx:198`) is `absolute right-1`, drawn on top of that same box, and only gets `pointer-events-auto` once the row is hovered (`group-hover:pointer-events-auto`) — which is exactly the moment a user is trying to click it.

Measured directly on live rows (`getBoundingClientRect`, TaskFlow project, default sidebar width):

| Row | "Open" button width | Action cluster width | Overlap |
|---|---|---|---|
| `/auth/register` | 132px | 106px | **106px (80%)** |
| `/auth/login` | 132px | 106px | **106px (80%)** |
| `/auth/me` | 139px | 106px | **106px (76%)** |
| `/v1/tasks` | 149px | 106px | **106px (71%)** |

This isn't a rare timing glitch — it reproduces on every row, every time the cluster is visible, at any sidebar width. It's severe enough that Playwright's own auto-retrying `hover()` failed outright trying to hover the "Login" row by its accessible name, reporting the pencil (Edit) icon's SVG path as the element actually intercepting the pointer at that location (see screenshot 01). The visible symptom — the row's name text getting clipped ("Login" rendering as "Logir" behind the icon cluster, see screenshot) plus a second `bg-accent` box drawn mid-row on top of the row's own hover highlight — is exactly what reads as "the highlight being half-broken."

Two likely user-facing consequences, both consistent with what you described:
- Aiming for the right two-thirds of a row to open it can silently land on Favorite/Edit/Duplicate/Delete instead of Open.
- The doubled accent-colored region (row background + cluster's own `bg-accent` pill) can visually read as two different highlight states fighting for the same row.

This is a regression the code's own comments already flag as unresolved: `EndpointRow.tsx:193-197` documents a *prior* fix (making the cluster `pointer-events-none` at rest so it doesn't steal clicks when invisible) but that fix only covers the row's resting state — the moment the cluster becomes visible on hover, it's back to intercepting clicks, just now visibly instead of invisibly.

**Compounding factor:** the cluster's width is fixed (106px) while the "Open" button's available width shrinks with folder nesting depth (`FolderRow.tsx:355`, `ml-3` per level) — so the overlap percentage gets worse, not better, in a backend developer's deeply-organized endpoint tree.

**Not the cause:** `FolderRow.tsx` doesn't have this problem — folder rows have no hover-revealed inline cluster at all (rename/delete/move live only in the right-click context menu, see the P2 finding below), so this is specific to endpoint rows.

![Row name clipped by action cluster](screenshots/01-sidebar-row-name-clipped-by-action-cluster.png)

**Suggested command:** `/impeccable layout` (the action cluster needs to reserve its own space or use a different reveal mechanism — e.g., shrinking the name button's actual width on hover instead of overlaying it, or moving the cluster off the name button's hit area entirely).

---

## P0 — Structural Gap

### [P0] "Editor" capability is a hardcoded two-role constant, not configurable data — QC can never edit anywhere, and no per-project or per-user override is possible

**Location:** `backend/app/Enums/ProjectRole.php:5-11`, `backend/app/Services/ProjectMemberService.php:138-142,155-163`, and the identical `const CAN_EDIT: ProjectRole[] = ['owner', 'backend']` literal in 5 frontend files (`pages/WorkspacePage.tsx:39`, `features/projects/components/ProjectNavItem.tsx:33`, `features/variables/components/GlobalVariablesPanel.tsx:39`, `features/projects/components/tabs/AuthTab.tsx:30`, `features/projects/components/tabs/HeadersTab.tsx:15`), mirrored again as inline `[ProjectRole::Owner, ProjectRole::Backend]` arrays at 28 backend call sites across 12 services (`EndpointService.php`, `FolderService.php`, `FieldService.php`, `ResourceService.php`, `EnvironmentService.php`, `EnvironmentVariableService.php`, `ProjectVariableService.php`, `ProjectDefaultHeaderService.php`, `RequestDTOService.php`, `EnvironmentAuthConfigService.php`).
**Persona impact:** QA/QC (directly named in your ask), Backend Dev (has to touch 33+ call sites correctly to ever change this).

Roles today: `owner | backend | frontend | qa`, one row per `(project_id, user_id)` in `project_members` (`backend/database/migrations/2026_05_29_100003_create_project_members_table.php:11-18`). A user's role already *can* differ project-to-project — that part works, and the Members tab says so explicitly ("Roles apply to this project only. Site-wide access is managed separately," see screenshot 02). But "can edit" isn't read from that row at all — it's a fixed `['owner', 'backend']` allow-list, identical in every one of the 6 independently-maintained copies (5 frontend + the inline backend array pattern), with **no schema column, no policy table, nothing per-user or per-project** for it to read instead.

Concretely, this means:
- A `qa`-role member cannot edit endpoints in **any** project, full stop — not "by default," there's no dial to turn.
- There's no way to grant one specific QC user (e.g. "John") edit rights without promoting him to a role that also grants him everything else `backend` gets.
- There's no way to make a rule project-specific ("all QC can edit in Project A") — the same two-role list applies to every project uniformly.
- No `Policies` directory exists — every check is inline `assertRole()` calls, so there's no natural seam already in place to hang a future override on.

This matches your ask precisely: it's not that the *UI* for granular permissions is missing, it's that the *data model* has nowhere to store the answer. Any future fix has to touch a genuine 33+ call-site surface (verified via grep, not estimated) — worth knowing now so it isn't underscoped later.

One secondary, lower-stakes risk worth flagging alongside this: the same `['owner','backend']` list being copy-pasted 6 times today means it's already at risk of drifting (nothing currently enforces the 6 copies match) even before any redesign — a plain "extract to one shared constant/policy" cleanup would reduce that risk regardless of what happens with the bigger permissions model.

![Members tab — project-scoped roles only](screenshots/02-members-tab-project-scoped-roles.png)
![Role dropdown — three fixed roles, no per-user override](screenshots/03-role-dropdown-three-fixed-roles.png)

**Suggested command:** none from the standard command list fits a data-model/authorization redesign — this is scoping information for you to plan against, not a styling or copy fix.

---

## P1 — Major

### [P1] Advertised keyboard shortcut doesn't exist

**Location:** `ShortcutsDialog.tsx:24` advertises "Copy as cURL" on `⌘⇧C`/`Ctrl+Shift+C`.
**Persona impact:** Power User — this is exactly the persona who opens the shortcuts dialog and trusts it.

No such binding exists. `WorkspacePage.tsx`'s global keydown handler (lines 533-624) has no case for `C`/`c`; `handleCopyCurl` (`RequestPanel.tsx:204`) is wired only to a mouse click in `URLBar.tsx:380/403`. Pressing the advertised combo does nothing (or triggers the browser's own DevTools shortcut). A shortcuts reference that lies about a binding is worse than not documenting it at all, because it actively costs the power user time figuring out why "nothing happened."

**Suggested command:** `/impeccable harden` (bring the dialog and the actual bindings back in sync).

### [P1] Workflow feature: the two most concurrency-jargon-dependent fields have zero inline explanation

**Location:** `ScenarioSuiteEditView.tsx:531-559` (Thread count / Delay (ms) fields), repeated per-step as override fields in `ScenarioStepCard.tsx` (`threadCountOverride`/`delayMsOverride`).
**Persona impact:** QC/Normal user — this is the single control in the whole app that most assumes the reader already understands concurrency testing, and it's presented as two bare number inputs with no tooltip, no example, no "why would I set this above 1."

A QC engineer who understands *what to test* ("make sure only one redemption wins") but not *how the tool expresses that* ("set thread count to 50") hits a wall exactly at the step that matters most. This is the feature's core value proposition (per `PRODUCT.md`) and its least explained control.

Two smaller, same-feature quirks worth fixing in the same pass:
- **Empty state doesn't point at the templates that already solve this.** `ScenarioSuitePanel.tsx:186-188` shows a bare "No workflows yet." — but a small "+" dropdown one click away already offers named starter templates with descriptions (`SCENARIO_SUITE_TEMPLATES`, `stepDraft.ts:556`, e.g. "Login → setup → race"). A first-timer has no reason to know that's there.
- **Raw-mode assertion JSON errors assume schema literacy** (`ScenarioSuiteEditView.tsx:450-452`) — but this only affects users who opt into Raw mode; the default form editor doesn't have this problem, so it's a real but lower-priority trap.

Confirmed already fixed from prior audits (no action needed): hover-only suite row controls (previously F-04, `docs/audits/2026-08-06-scenario-suite-concurrency-audit/report.md`) now match `EndpointRow`'s accessible reveal pattern; missing keyboard shortcuts for suites (previously F-05, `docs/audits/2026-08-09-scenario-suite-followup-audit/report.md`) are now documented and wired in `ShortcutsDialog.tsx:30-31`.

**Suggested command:** `/impeccable clarify` (inline help text for Thread count/Delay, and an empty-state pointer to the template picker).

---

## P2 — Minor

### [P2] Folder rename/delete/move only reachable via right-click — no visual affordance, unlike endpoints

**Location:** `FolderRow.tsx:327-350` (context menu only) vs. `EndpointRow.tsx:198-240` (hover-revealed inline icons *and* a matching context menu).
**Persona impact:** Normal user / first-timer, keyboard-only users.

A user who learns "hovering an endpoint reveals edit/delete icons" (the app's own established pattern) has no reason to expect folders work differently. Folders expose the identical actions (rename, delete, plus move-to and new-subfolder) exclusively through right-click, with zero on-row visual cue that a context menu exists. This is a discoverability inconsistency between two sibling row types in the same tree, not a missing feature — endpoints already show the right pattern.

**Suggested command:** `/impeccable layout` (surface at least a kebab/"more" affordance on folder rows matching the endpoint row convention).

### [P2] Delete User has no Undo — every other destructive action in the app does

**Location:** `AdminUsersPage.tsx:379-381` ("This action cannot be undone.") vs. the `toast.success(...)` + Undo action pattern used everywhere else (`EndpointRow.tsx:104-109` delete, `FolderRow.tsx` move, endpoint move).
**Persona impact:** Admin — and this is a *higher*-stakes action than an endpoint delete, not a lower one, so the safety net regressing here is backwards.

**Suggested command:** `/impeccable harden`.

### [P2] "Request Schema (DTO)" shown unexplained to personas who may not know what a DTO is

**Location:** `EndpointFormModal.tsx:376`.
**Persona impact:** QC/Power User with edit rights — the modal is gated on `canEdit`, which today only ever means `owner`/`backend` (see the P0 permissions finding), so this is lower-urgency than it looks *today*, but becomes relevant the moment QC editing is ever enabled per the P0 finding above.

**Suggested command:** `/impeccable clarify`.

### [P2] `canEdit` capability check duplicated 6 ways with nothing enforcing they stay in sync

Already covered in detail under the P0 permissions finding above — listed here separately only so it doesn't get lost as "just part of the bigger redesign." Even independent of any RBAC redesign, collapsing the 5 frontend copies + backend pattern into one shared source is a same-behavior-today cleanup that pays for itself the first time anyone touches role logic.

**Suggested command:** `/impeccable distill`.

---

## P3 — Polish

### [P3] Two adjacent icon-only "Import" buttons are visually ambiguous to first-timers

**Location:** `TopBar.tsx:248-262` — "Import Collection" (Upload icon) and "Import cURL" (Terminal icon) sit side by side, both icon-only. Both carry `aria-label`/`title`, so this is a first-glance-scan issue, not an accessibility one.

**Suggested command:** `/impeccable clarify`.

---

## Persona Red Flags

**Backend Developer (creates/maintains endpoints):** Hits the sidebar hit-target bug constantly while organizing endpoints into folders — and the deeper the folder tree, the worse the overlap gets. Is also the only persona who can act on the P0 permissions gap today, but doing so safely means touching 33+ verified call sites, not a config toggle.

**QA/QC (views/runs endpoints, runs Workflows):** Structurally blocked from ever editing an endpoint, in any project, regardless of what the project owner wants — this is your named use case ("senior QC sometimes add/update endpoints") and it's a hard no today, not a soft default. Also the persona most exposed to the Workflow feature's unexplained Thread count/Delay fields at exactly the moment they're trying to design their first race-condition test.

**Power User:** Trusts the Shortcuts dialog and hits a dead keyboard combo for Copy as cURL. Otherwise the best-served persona — Workflow's default form-mode editors, undo toasts, and drag/keyboard nav in the sidebar are all solid for this group.

**Normal/first-time user:** Has no way to discover that folder rename/delete exists (right-click only, no on-row cue) after learning the opposite pattern from endpoint rows. The Workflow empty state doesn't surface the templates that would otherwise make a first suite easy to build.

---

## What's Working

- The endpoint row's Undo-toast pattern (delete/move) is genuinely good and consistently applied almost everywhere except Admin user delete — worth protecting as the app's house style, not diluting.
- Per-project role assignment (a user can already be `backend` in one project and `qa` in another) is real and correctly surfaced in the Members tab copy — the foundation for finer-grained control already exists structurally, even though capability itself isn't wired to it yet.
- The Workflow feature's default (form-mode) editors, template starters, and its already-fixed accessible hover-reveal + keyboard shortcuts show the team has been actively closing exactly this class of gap — the remaining issues are narrow, not systemic.

---

## Recommended Actions

Not prescribing scope or order — these are the audit's own severity ranking, for you to pick from:

1. **[P0] Fix the sidebar hit-target overlap** — `/impeccable layout` on `EndpointRow.tsx`.
2. **[P0] Scope the permissions/RBAC redesign properly** — no `/impeccable` command fits a data-model change; treat the 33+ call-site count above as the real scope, not a guess.
3. **[P1] Fix or remove the dead "Copy as cURL" shortcut** — `/impeccable harden`.
4. **[P1] Add inline help to Workflow's Thread count/Delay fields + point the empty state at templates** — `/impeccable clarify`.
5. **[P2] Give folder rows the same on-row affordance endpoints have** — `/impeccable layout`.
6. **[P2] Add Undo to Delete User** — `/impeccable harden`.
7. **[P2] Explain "DTO" inline** — `/impeccable clarify`.
8. **[P2] Collapse the 6-way duplicated `CAN_EDIT`/`assertRole` allow-list into one source** — `/impeccable distill`.
9. **[P3] Differentiate the two Import buttons** — `/impeccable clarify`.

You can ask me to run these one at a time, all at once, or in any order you prefer.

Re-run `/impeccable audit` after fixes to see remaining findings narrow.
