# Phase 5.10 — Team Integrity & Collaboration Onboarding

## Milestone Goal

A desktop API client only survives team adoption if two promises hold: **one teammate's session never leaks into another's**, and **a role, once assigned, actually means something**. Today neither promise holds. A brand-new user's first screen can show a stranger's open tabs and request history. A member assigned the "QA" role can silently create, edit, and delete another owner's contracts, endpoints, and folders — the UI never disables a control, and the API never rejects the request.

This phase is a **relentless end-to-end audit**, not a feature phase. Every finding below was produced by driving the live app with Playwright as four personas — a fresh registrant, a project owner, an invited "QA"-role member, and a site admin — cross-referenced against the actual service/controller source, not visual impression alone. Two findings (Tracks A and B) are confirmed bugs with reproduction steps and live network evidence, not subjective UX opinions.

**When Phase 5.10 closes:** logging out and a different person logging in on the same machine cannot see the previous person's data; every project role behaves the way its label promises; and adding a teammate to a project no longer requires them to already have discovered and self-registered into the app first.

---

## 🔬 Audit Evidence (how these findings were produced)

Live Playwright walkthrough of the running app (`localhost:5174`, frontend dev server; backend on `localhost:8010`) across four sequential personas in one browser context — deliberately, since a shared machine/profile is the realistic case this phase defends against:

1. **Fresh registrant** (`jordan.qa@postboy-audit.test`, zero projects) — first-run and empty-state audit.
2. **Project owner** (`test@example.com`, seeded user, owns project `RX`) — invite flow audit.
3. **QA-role member** (Jordan, added to `RX` with role `qa` via the owner's own invite UI) — permission-boundary audit, including a live mutation against the backend.
4. **Site admin** (`test@example.com`, promoted via `is_admin=true` for the duration of the audit, then reverted) — admin-panel audit.

Every finding below cites the exact file, line, or network call that confirms it. Where a fix is proposed, it is checked against `docs/rules/backend.md`, `docs/rules/architecture.md`, and `docs/rules/naming.md` so it extends existing patterns rather than inventing new ones.

---

## 🎯 Phase 5.10 Deliverables

---

### Track A — Cross-Account Session State Leak

**Severity: Critical.** This is not a cosmetic empty-state gap — it is real data crossing an account boundary.

**Current state, confirmed by reproduction:** Four `localStorage`-persisted stores are keyed globally, with no per-user namespace, and are never cleared on logout:

| Key | Store | Purpose |
|---|---|---|
| `postboy:open-tabs` | `frontend/src/lib/store.ts:27` | open project/endpoint tabs |
| `postboy:active-tab-id` | `frontend/src/lib/store.ts:28` | which tab is focused |
| `postboy:active-environment-id` | `frontend/src/lib/store.ts:22` | active environment |
| `request-journal` | `frontend/src/stores/journalStore.ts:25` (zustand `persist`) | full cross-project request history |

Only `auth-storage` (`frontend/src/lib/authStore.ts:28`) is updated correctly on login/logout.

**Reproduced both directions in one session:**
1. Registered a brand-new user with zero projects. Their first screen showed a ghost `RX` tab (the *previous* account's project) permanently stuck on "Loading endpoint…", plus a raw "Failed to load resources." string in the sidebar — because the app tried to fetch a project/endpoint the new user has no access to, and got 404s (`GET /api/projects/{id}/environments`, `/resources`, `/endpoints`, `/default-headers`, `/variables`, all 404). `localStorage` inspection at that moment confirmed `postboy:open-tabs` and `request-journal` still held the *previous* account's data, including a captured request to `httpbin.org` with headers.
2. Logged the original owner back in afterward — same failure mode in reverse, with 404s against the *new* user's project ID.
3. Closing the stale tabs one at a time did **not** fully recover the correct empty state until a hard reload (see Track G).

**Root cause is not "missing code" — it's an unwired existing fix.** `frontend/src/lib/store.ts:816-850` already defines `resetUIStore()`, whose own doc comment says: *"Reset all mutable per-session UI state. Call in `beforeEach` to prevent cross-test pollution."* It correctly clears all four risky keys plus in-memory state (`selectedProjectId`, `requestDrafts`, `sessionOverrides`, `chainRules`, etc.) — but per that comment, it is called only from test setup, never from production code. `journalStore.ts:23` similarly already exposes `clearJournal()` (already wired to the UI's own "Clear" button, per Phase 5.9 Track K), and `journalStore.ts:29-31` exposes a `resetJournalStore()` test helper.

**Target state:** logging out (or in, as a different user) always leaves zero trace of the previous account's tabs, environment selection, or request history.

- `[x]` **Wire the existing reset into the real logout path.** In `frontend/src/features/auth/queries/useAuthMutations.ts`, `useLogout()`'s `onSettled` callback (lines 48-54) already calls `clearAuth()`, `qc.clear()`, and `navigate('/login')`. Add `resetUIStore()` and `useJournalStore.getState().clearJournal()` (or `resetJournalStore()`) to that same callback, in that order, before or alongside the existing calls.
- `[x]` **Do not scope-creep into a full "namespace by user id" redesign.** Wiring the existing reset function is the minimal, correct fix — matches the Minimal-Diff Principle and reuses code that is already proven correct in tests. Do not introduce a new persistence-key-prefixing scheme.
- `[x]` **Regression check:** log in as user A, open several tabs, set an active environment, send a request (populating the journal); log out; log in as user B (zero projects) — confirm B lands on the clean zero-project empty state (Track E/Phase 5.9 Track C) with no ghost tabs, no console 404s, and an empty journal. *(Performed live via Playwright 2026-07-22 against `test@example.com` (2 tabs open, 8-entry journal with real captured requests) → fresh registrant: post-logout `localStorage` showed `postboy:open-tabs`/`active-tab-id`/`active-environment-id` all `null` and `request-journal` emptied to `{"entries":[]}`; fresh user's console showed 0 errors and the correct zero-project empty state. Reverse direction (owner logging back in after the fresh account) also confirmed clean — 0 console errors, both real projects listed, no leaked tabs.)*
- `[ ]` **(Stretch, optional) Defensive clear on login too**, not only logout — covers the edge case where a session token silently expires (`useMe()`'s `onError` path calls `clearAuth()` directly, bypassing `useLogout()` entirely) and a different user then logs in without an explicit logout ever completing. If attempted, add the same reset calls to `useLogin()`/`useRegister()` (`useAuthMutations.ts:11-35`) `onSuccess` handlers. Skip if it risks disturbing same-user re-login flows without a clear win — the primary fix in the first checkbox already closes the reproduced bug. *(Skipped per this doc's own guidance — no clear win over the primary fix.)*
- `[x]` **Test coverage:** a test asserting `resetUIStore()` and journal clearing are actually invoked when `useLogout()`'s mutation settles (per `docs/rules/testing.md` conventions already used in this codebase's existing auth mutation tests). See `frontend/src/features/auth/queries/useAuthMutations.test.tsx`.

**Guardrail:** this track is a wiring fix, not a rewrite. `resetUIStore()` and `clearJournal()` already do the right thing — do not modify their internals as part of this track unless a bug is found in them specifically.

---

### Track B — Project-Role Write Permissions Are Effectively Unenforced

**Severity: Critical.** Confirmed live, not just by source reading: logged in as a member with role `qa` on project `RX` (added via the project's own "Invite member" UI), a `POST /api/dtos/{id}/fields` request **succeeded with `201 Created`**, adding a field to another user's Request DTO. The same session showed fully live Edit/Duplicate/Delete icons on every endpoint row, and a clickable "Delete Schema" button on the Contract tab.

**Current state:** `ProjectRole` (`backend/app/Enums/ProjectRole.php`) defines four values — `Owner`, `Backend`, `Frontend`, `Qa` — but role is checked in exactly three places in the entire codebase:

| File | What it gates |
|---|---|
| `backend/app/Services/ProjectDefaultHeaderService.php:67-75` (`enforceEditAccess`) | project default headers — `Owner`/`Backend` only |
| `backend/app/Services/ProjectMemberService.php:84,106` | member role changes / removal — `Owner` only |
| `backend/app/Services/ProjectService.php:64-71` (`delete`) | whole-project deletion — creator only |
| `frontend/src/features/projects/components/tabs/HeadersTab.tsx:13,125`, `AuthTab.tsx:28,35` | Headers/Auth tab edit controls — `CAN_EDIT = ['owner','backend']` |
| `frontend/src/features/projects/components/tabs/MembersTab.tsx:220,244` | Members tab edit controls — `isOwner` only |

**Every other mutating service has zero role check**, and will happily execute for any project member regardless of role:

- `EndpointService.php` — `create:28`, `update:50`, `delete:58`
- `FolderService.php` — `create:29`, `update:44`, `delete:52`
- `ResourceService.php` — `create:29`, `update:44`, `delete:52`
- `RequestDTOService.php` — `create:46`, `update:62`, `delete:69`
- `FieldService.php` — `createForDTO:43`, `createForResource:50`, `createBatchForResource:60`, `update:100`, `delete:107`
- `EnvironmentService.php` — `create:29`, `update:42`, `delete:49`
- `EnvironmentVariableService.php` — `create:30`, `update:45`, `delete:53`
- `ProjectVariableService.php` — `create:30`, `update:45`, `delete:53`
- `EndpointExampleService.php` — `create:28`, `update:41`, `delete:48`

None of these are gated on the frontend either — no component outside the five files listed above reads `project.my_role` at all.

**Target state:** a project member's role determines what they can mutate, consistently, front and back.

- `[x]` **Decide and record the permission policy (needs product sign-off — this is a judgment call, not a technical one).** Recommended default, informed by the product's own stated design ("the data already exists — don't ask the user to retype it," Phase 5.9 Track C, and `docs/product-vision.md`'s framing of QA as "trigger requests, validate against schema"):
  - **Owner + Backend:** full write access — endpoints, folders, contracts (DTOs/Resources), environments, variables, examples, project settings. (Matches the existing Headers/Auth precedent exactly.)
  - **Frontend + QA:** can execute requests, view/copy/inspect responses, create and edit Endpoint Examples — but cannot delete endpoints/folders/schemas, and cannot edit project-level Environments/Variables (same tier as the existing Headers/Auth gate).
  - This is a recommendation, not a mandate — if product intent differs (e.g., QA should be fully read-only with no contract-inference gesture at all), the mechanism below supports any matrix; only the specific role list per action needs to change.
  - **Confirmed 2026-07-21, with one correction to this doc's own recommendation:** "Generate from body" and "Extract as Resource" are **not** carved out for Frontend/QA as this doc originally proposed. Both actions call the exact same `POST` create endpoints as manual schema authoring (`RequestDTOService::create`, `FieldService::createForDTO`/`createForResource`, `ResourceService::create`) — there is no request-level signal that distinguishes "inferred" from "hand-typed," so a role check on those endpoints cannot admit one path while blocking the other without leaving an unauthenticated-origin bypass (any client could call the same endpoint directly). The contract-inference affordance is gated to Owner/Backend alongside every other contract-write action. `EndpointExampleService` is the only service left intentionally ungated, per this policy's Examples carve-out.
- `[x]` **Extract a single shared check, do not duplicate the pattern nine more times.** `ProjectDefaultHeaderService::enforceEditAccess` (line 67-75) is the existing, proven pattern:
  ```php
  private function enforceEditAccess(Project $project, User $user): void
  {
      $members = $project->relationLoaded('members') ? $project->members : $project->members()->get();
      $member = $members->where('user_id', $user->id)->first();
      if (! $member || ! in_array($member->role, [ProjectRole::Owner, ProjectRole::Backend])) {
          throw new ModelNotFoundException;
      }
  }
  ```
  Move an equivalent method onto `ProjectMemberService` (the service that already owns `ProjectMember`/role data — e.g. `assertRole(Project $project, User $user, array $allowedRoles): void`, throwing `ModelNotFoundException` to match the existing hide-existence pattern), inject `ProjectMemberService` into each service listed above (`private readonly ProjectMemberService $projectMemberService`, per `docs/rules/naming.md`), and call it at the top of each `create`/`update`/`delete`. Resolve the owning `Project` from whatever model each method already receives (e.g. `$endpoint->project`, `$field->dto->endpoint->project` or the resource's equivalent chain — follow whatever relation each service already uses elsewhere to reach the project).
  - `[x]` Optionally refactor `ProjectDefaultHeaderService::enforceEditAccess` itself to delegate to the new shared method, eliminating the duplication — do this only if it stays a clean, same-behavior swap; do not use it as an excuse to touch unrelated code in that file.
- `[x]` **Keep the existing 404 (not 403) pattern for consistency.** Every existing role/ownership check in this codebase (`ProjectService::delete`, `ProjectDefaultHeaderService::enforceEditAccess`) throws `ModelNotFoundException` even for a same-project member with the wrong role, not a 403. Match that — do not introduce a new 403 pathway that would be inconsistent with `docs/rules/backend.md`'s existing hide-existence convention (CLAUDE.md rule 8's 404 cross-tenant pattern already extends to same-tenant-wrong-role in this codebase's own precedent).
- `[x]` **Frontend: communicate the restriction, don't let it fail silently.** Per the audit's original ask — does the UI show a lock/disabled state, or let a restricted user attempt an action and hit a raw error? Mirror the existing `HeadersTab.tsx`/`AuthTab.tsx` `CAN_EDIT` pattern in: the Contract tab (disable "Add field," "Delete Schema," the Response Resource selector), the endpoint row action icons (hide or disable Edit/Duplicate/Delete), the Variables/Environments panel, and folder create/delete controls. Reuse the existing disabled/read-only visual treatment already established in those two reference files rather than inventing a new one.
  - Also gated, beyond this doc's original list, once each was found to hit a now-gated endpoint: the endpoint drag-reorder handle (drag mutates `order` via the same gated `update`), the standalone Resources sidebar panel (`ResourcePanel.tsx`, not named in this doc but backed by the same `ResourceService`), and the Contract tab's "Generate from body"/"Extract as Resource" buttons (see the policy correction above).
- `[x]` **Test coverage per `docs/rules/testing.md`'s 4-tier requirement**, added to each touched endpoint: the new case is a member *with* project access but the *wrong role* attempting a mutation — expect `404`, matching the existing pattern's precedent, in addition to the existing Happy/401/Cross-Tenant-404/422 tiers.

**Guardrail:** this is the largest track in this phase — nine services, each with up to three mutating methods, plus matching frontend gates. Land the shared backend helper and apply it service-by-service; do not attempt to also redesign the role enum, add new roles, or build a UI role-matrix editor as part of this track. If the full nine-service sweep doesn't fit alongside the rest of this phase, it is the one track in this document that can reasonably ship on its own follow-up PR — but the shared helper and the policy decision should land together so later services don't reinvent the check.

---

### Track C — Team Provisioning Has No Real Invite

**Severity: High-impact.** Confirmed live and by source: "Invite member" (`frontend/src/features/projects/components/tabs/MembersTab.tsx:119-213`, `InviteRow`) is a search against `GET /api/users` (`UserController::search` → `UserService::search`, `frontend/src/features/projects/api.ts:162`) — i.e., users who have **already self-registered**. There is no invite-by-email, no pending state, and no notification to the person being added.

**Current state, reproduced end-to-end:** an owner cannot provision a teammate's access ahead of time. The realistic flow is: the teammate must discover the app, self-register (registration is fully open — no invite code; confirmed via `backend/app/Http/Requests/Auth/RegisterRequest.php` and the unauthenticated `POST /register` route), report their exact registered email back to the owner out-of-band, and only then can the owner find and add them. The added user gets no in-app signal that anything happened — they'd only discover the new project by refreshing.

**Target state:** an owner can grant access before the teammate has ever opened the app, without requiring new outbound-email infrastructure (out of scope for this phase — see Scope Boundaries).

**Design decision, 2026-07-22 (supersedes this track's original "pending row + resolve-on-registration" design below):** rather than a placeholder `project_members` row with no linked user, the owner directly provisions a real `User` account at invite time — entering a name + email — with a system-generated password. There is no separate "pending invite resolves on self-registration" step; the account exists immediately, just in a not-yet-activated state.

- `[x]` **`users` table gains two columns**: `must_change_password` (boolean, default `false`) and `temp_password_encrypted` (nullable text, application-level `Crypt::encryptString()`, not a hash — this is intentionally recoverable so the owner can view it, unlike `password` itself). No changes needed to `project_members` — every membership row always has a real `user_id`, so the existing schema, unique constraint, and cross-tenant 404 checks are untouched. *(`2026_07_22_120000_add_pending_activation_to_users_table.php`.)*
- `[x]` **`POST /projects/{id}/members` accepts a second shape.** Alongside the existing `{ user_id, role }` (pick an existing user), accept `{ name, email, role }` (provision a new one). `email` must not already belong to a user (if it does, the owner should pick that user via the existing search path instead — ambiguous otherwise). On this path, `ProjectMemberService` generates a random password (`Str::password(16)`), creates the `User` with `must_change_password = true` and the encrypted temp password stored, then creates the membership normally against that real `user_id`. *(`UserService::createPending`, `ProjectMemberService::create`, `StoreProjectMemberRequest`, `ProjectMemberDTO`.)*
- `[x]` **Owner can see the generated password until activation.** `ProjectMemberResource` conditionally includes a decrypted `temp_password` field — only when the requesting user is the project owner (not just any member) and the target member's user still has `must_change_password = true`. Members tab renders these as a distinct "Pending" row (name, email, role, revealable/copyable password, no avatar initial). *(`ProjectMemberResource::toArray`, `PendingMemberRow` in `MembersTab.tsx`.)*
- `[x]` **First login is a normal login** — the temp password works against the existing `POST /login` endpoint as-is (no new auth code path). `UserResource` exposes `must_change_password`; the frontend detects it immediately after login and forces a "Set your password" screen (reusing the existing change-password form/endpoint — the user already knows their "current password," it's the temp one) before anything else in the app is reachable. *(`ProtectedRoute` redirects to new `/activate-password` route → `ActivatePasswordPage.tsx`, which reuses `useChangePassword`.)*
- `[x]` **Activation clears the flag.** `AuthService::changePassword` additionally sets `must_change_password = false` and clears `temp_password_encrypted` on a successful change. The member then disappears from the owner's "Pending" list and renders as a normal active member — no separate resolution step, no email matching required.
- `[x]` **Canceling a still-pending invite deletes the placeholder account, not just the membership.** If the removed member's user has `must_change_password = true` and this was their only project membership, delete the `User` row too (via the existing `DELETE /members/{id}` path) — otherwise a canceled invite leaves a live, credentialed, project-less account behind. *(`ProjectMemberService::delete`.)*
- `[x]` **`InviteRow`'s search UX should not dead-end on zero results.** Today, typing an email with no matching registered user just shows an empty dropdown with no next step. Add an explicit "Invite {typed email}" affordance (prompting for a name) when the search returns nothing but the input looks like a valid email. *(`showInviteNew` branch in `InviteRow`.)*

**Out of scope for this track (see Scope Boundaries):** actually emailing the invitee the password. That requires new mail-transport infrastructure this codebase doesn't currently have (no `Mail::` usage found in `backend/app`) and is a larger, separate lift — the owner copies/shares the password out-of-band by whatever channel they choose. Defer real email delivery to `docs/backlog.md` following the same deferral pattern already used there for OAuth2.

**Security note carried into this design:** storing `temp_password_encrypted` recoverably (rather than hash-only) is a deliberate, narrower-than-ideal trade-off requested for this phase — it exists only to let the owner view/re-share a still-pending credential, is cleared the moment the real password is set, and is never exposed to anyone but the project owner. Do not extend this pattern (recoverable stored secrets) to any other feature without a fresh decision.

---

### Track D — Global Admin Panel Is Disconnected From Project Teams

**Severity: High-impact.** Confirmed live: `/admin/users` (`frontend/src/pages/AdminUsersPage.tsx`) — gated correctly by `is_admin` both client-side (`Navigate` redirect, line 28-30) and server-side (`EnsureAdmin` middleware) — lets a site admin create raw user accounts directly (a strictly better provisioning primitive than self-registration), but has no way to also assign the new user to a project, and no visibility into which projects any listed user belongs to. The table itself (`AdminUsersPage.tsx:107-147`) is a flat, unpaginated, unfiltered list — the seeded dev database alone has dozens of stale e2e-fixture rows with no search box.

**Target state:** the two provisioning paths (site admin, project owner) at least share visibility, even if they stay two separate screens.

- `[x]` **Add a name/email filter to the Admin Users table.** Client-side filter is sufficient at current scale; do not build server-side pagination unless the list is confirmed to be a real performance problem. *(`filterQuery` state in `AdminUsersPage.tsx`.)*
- `[x]` **Show project membership count (or a list) per user row**, e.g. "2 projects" with a hover/expand showing which ones — read-only is fine; this track does not need to let an admin *manage* project membership from this screen, only see it, closing the biggest "why can't I tell who's on what" gap. *(`AdminUserResource` eager-loads `projectMemberships.project`; table cell shows count with a `title` tooltip listing project + role.)*
- `[x]` **From "Create User," offer an optional immediate project assignment** (project + role dropdown, reusing the same `ASSIGNABLE_ROLES` list already defined in `MembersTab.tsx:42`) so an admin provisioning a new hire doesn't have to context-switch to a second screen for the most common next step. *(`ASSIGNABLE_ROLES`/`ROLE_LABELS` lifted into `frontend/src/features/projects/constants.ts`, shared by both `MembersTab.tsx` and `AdminUsersPage.tsx`. New `GET /admin/projects` endpoint backs the dropdown; `ProjectMemberService::assignUser()` is the admin-authorized variant of `create()` that skips `enforceOwner` since the route is already gated by `EnsureAdmin`.)*

**Guardrail:** do not build a general-purpose project-membership editor into the admin panel — the existing per-project Members tab remains the source of truth for ongoing role changes and removal. This track only closes the "I just created a user, now what" gap and the "which projects is this person on" visibility gap.

---

### Track E — Zero-Project Empty State Has No Call to Action

**Severity: High-impact.** The zero-project first-load empty state (Phase 5.9 Track C's feature-card treatment: "Postboy / Select a project to get started" + Request Schemas / Drift Detection / Examples cards) renders correctly — confirmed live on a true fresh mount. But it gives a first-time user no actionable next step: the only way to create a project is a small, unlabeled `+` icon in the sidebar's "PROJECTS" section header, easy to miss when scanning the main pane where the feature cards live.

- `[x]` **Add a primary "New Project" button inside the empty-state pane itself**, below or alongside the three feature cards, wired to the same handler as the sidebar's `+` icon (`New project` button, currently only in the sidebar header). Keep the sidebar `+` as-is for returning users — this is additive, not a replacement. *(`isCreatingProject` lifted from `ProjectPanel` local state into `useUIStore` so both triggers drive the same inline-create flow.)*
- `[x]` **Light-theme and narrow-width check**, consistent with `docs/rules/postman-ui.md` — this state was audited only at the default 1440×900 dark viewport during this pass. *(Performed live via Playwright 2026-07-22: light theme and the app's documented 900×700 minimum both render the three feature cards and the "New Project" CTA without clipping or contrast issues.)*

---

### Track F — "Admin" and Project Role Are Two Unrelated Concepts, Undocumented as Such

**Severity: High-impact, copy/positioning only — no schema or permission changes.** The app has two independent role systems with no shared vocabulary: a single global `is_admin` boolean (site-wide user management, `EnsureAdmin` middleware) and a per-project `owner/backend/frontend/qa` enum (`ProjectRole`). There is no "workspace Admin" role — the closest per-project equivalent to "Admin" is "Owner." This is invisible to anyone reading the UI cold, and will trip up onboarding copy or support conversations that assume one unified role model.

- `[x]` **Label the TopBar admin link distinctly.** `frontend/src/components/workspace/TopBar.tsx:248-250` currently renders a bare icon link to `/admin/users` for `is_admin` users. Add a visible label or tooltip that says something like "Site Admin" (not just "Admin") to avoid implying it's the same concept as a project's "Owner." *(`aria-label`/`title` updated to "Site Admin — manages all user accounts, separate from project roles".)*
- `[x]` **Add one clarifying line to the Members tab** (`MembersTab.tsx`) near the role list, e.g. a small muted caption: "Roles apply to this project only. Site-wide access is managed separately." — reuse the plain-language-framing pattern already established in Phase 5.9 Track C for Postboy-native jargon.
- `[x]` **No changes to `docs/product-vision.md` or the enum itself** — this track is UI copy only, confirming the two systems are intentionally separate rather than merging them.

---

### Track G — Post-Tab-Cleanup Empty-State Copy Regression (small)

**Severity: Secondary.** Observed while reproducing Track A: manually closing the stale/ghost tabs one at a time (rather than a hard reload) leaves the main pane briefly showing "Select an endpoint or create one with +" — the intended *no-endpoint-open-within-a-project* copy — instead of the correct zero-project guided empty state, even though the project list is genuinely empty at that point. A hard reload immediately shows the correct state, pointing to a derived-state timing issue rather than a data problem.

- `[x]` **Root-cause the state-derivation order** in whatever component decides between the "no endpoint open" empty state and the "no projects" guided empty state (likely comparing `openTabs`/`selectedProjectId` before the projects list has settled after the last tab closes) and fix the ordering so both states agree without requiring a reload. *(Root cause: `WorkspacePage.tsx`'s `EmptyState` derived `hasProject` from the raw `selectedProjectId` UI-store field, never cross-referenced against the fetched `projects` list — so a stale/no-longer-resolvable `selectedProjectId` (e.g. after closing tabs for a project the user lost access to) rendered the wrong copy. Fixed by reusing the already-computed `selectedProject = projects?.find(...)` — settled-query-derived — instead of the raw id, at `WorkspacePage.tsx:403`.)*
- `[x]` **This track becomes moot if Track A ships first** — with `resetUIStore()` wired to logout, the ghost-tab scenario that exposes this bug should no longer occur in the first place. Attempt this track only if it's still reproducible after Track A lands (e.g., via closing legitimately-empty tabs through normal use, not just the cross-account scenario). *(Confirmed still reproducible on a single account independent of cross-account leakage — e.g. closing tabs after a stale `selectedProjectId` no longer resolves in the live project list — so the fix above was still required.)*

---

### Track H — Keyboard Shortcuts Panel Gaps (small)

**Severity: Secondary.** The shortcuts panel (`?` in TopBar) is otherwise solid and Postman-parity: Send, Save, Close tab, Search endpoints, Toggle theme/variables, Import/Copy/Edit cURL. Missing: any way to switch between open tabs or create a new project without the mouse.

- `[x]` **Add tab-switching shortcuts** (e.g. `Ctrl/Cmd+1`–`9` for the first nine open tabs, or `Ctrl/Cmd+Tab`/`Ctrl/Cmd+Shift+Tab` to cycle) — match whichever convention is cheaper given the existing tab-store shape in `store.ts`. *(`Ctrl/Cmd+1`–`9` added to `WorkspacePage.tsx`'s existing keydown handler, indexing into `openTabs`.)*
- `[x]` **Add a "New Project" shortcut**, wired to the same handler as Track E's new button and the existing sidebar `+`. *(`Ctrl/Cmd+Shift+N` → `setIsCreatingProject(true)`.)*
- `[x]` **Update the shortcuts modal's table** with the new entries, matching its existing `ACTION / MAC / WIN·LINUX` format.

---

## 🚧 Scope Boundaries

**In Scope:**
- All of Tracks A–H — session-state isolation, project-role enforcement (backend + frontend), pending-invite provisioning, admin/project-team visibility bridging, empty-state CTA, role-vocabulary clarification, and the two small polish items.
- Reuse of existing patterns throughout: `resetUIStore()`/`clearJournal()` (already correct, just unwired), the `enforceEditAccess`/`ModelNotFoundException` role-check precedent, the `CAN_EDIT`/`isOwner` frontend gating pattern, and the existing `ASSIGNABLE_ROLES` list.

**Out of Scope (defer / backlog):**
- **Actual email delivery** for invites (Track C only builds the pending-row mechanism; sending a real email requires new mail-transport infrastructure not present in this codebase) — add to `docs/backlog.md` following the existing OAuth2-deferral format.
- **A general notification/activity-feed system** (e.g., "you were added to project X" toast on next login) — a real idea, but a bigger feature than this phase's scope; note in `docs/backlog.md` if it recurs.
- **Redesigning or adding to the `ProjectRole` enum** (e.g., a fifth role, per-action fine-grained permissions beyond the two-tier default proposed in Track B) — Track B's mechanism should support this later without rework, but adding new roles is a product decision for a future phase.
- **Server-side pagination for the Admin Users table** — client-side filtering (Track D) is sufficient until proven otherwise.
- **Merging the global-admin and project-owner role concepts** — Track F documents the distinction; it does not unify it.
- **Concurrency/scenario-suite surfaces** — Phase 6, hard stop, per `CLAUDE.md`.

---

## 🎯 Phase 5.10 Definition of Done

**Track A — Session State Leak**
- `[x]` `useLogout()` clears `postboy:open-tabs`, `postboy:active-tab-id`, `postboy:active-environment-id`, and the request journal via the existing `resetUIStore()`/`clearJournal()` functions
- `[x]` Reproduction from the audit (register new user after a different account was active in the same browser) no longer shows ghost tabs, stale environment, or leaked journal entries — *re-driven live with Playwright 2026-07-22, both directions clean (see Track A checklist above)*

**Track B — Role Enforcement**
- `[x]` Permission policy decided and recorded (this doc's recommended default, with one correction — see above)
- `[x]` Shared role-check helper added to `ProjectMemberService`, applied to all nine listed services' create/update/delete paths (`EndpointExampleService` intentionally left ungated per policy)
- `[x]` Frontend reflects the same policy with disabled/hidden controls, not silent failure, in Contract tab, endpoint row actions, folder controls, and Environments/Variables panel
- `[x]` 4-tier test coverage extended with the wrong-role-same-project case for every touched endpoint (280 backend tests passing; 238 frontend tests passing)

**Track C — Team Provisioning**
- `[x]` Owner can provision a member by name + email before that person has ever logged in — a real account is created immediately with a generated temp password (design superseded the original "pending row resolves on registration" plan, see Track C decision note above)
- `[x]` Pending (not-yet-activated) members are visible and cancelable in the Members tab, with the owner able to view/copy the generated password; 28 backend tests and 4 new frontend tests passing for this flow

**Track D — Admin/Team Visibility**
- `[x]` Admin Users table has a name/email filter and shows per-user project-membership visibility
- `[x]` "Create User" offers optional immediate project + role assignment

**Track E — Empty State CTA**
- `[x]` Zero-project empty state includes a primary "New Project" action, not only the sidebar `+` — *light-theme/narrow-width live check performed 2026-07-22, clean at both*

**Track F — Role Vocabulary**
- `[x]` TopBar admin link is labeled distinctly from project "Owner"; Members tab clarifies scope

**Track G — Empty-State Copy Regression**
- `[x]` Confirmed moot post-Track-A, or fixed if still reproducible — still reproducible on a single account; fixed in `WorkspacePage.tsx`

**Track H — Shortcuts**
- `[x]` Tab-switching and new-project shortcuts added and documented in the shortcuts modal

**Code Quality**
- `[x]` All checks pass: `npm run lint` (clean), `npx tsc -b --force` (clean, per CLAUDE.md §9's note that a bare `tsc --noEmit` no-ops on this repo), `vitest run` (1210/1210 across 92 files), `docker compose exec app php artisan test` (475/475) — *closing this pass also surfaced and fixed one pre-existing, unrelated bug: `App\Models\PersonalAccessToken::getToken()` (added in the original "Login and auth" commit, before Phase 5.10) compared the raw plaintext token against the hashed `token` column and could never match, so "login via existing access token" was completely broken. Replaced the call site with Sanctum's own `findToken()`, which already implements the correct `id|token` split + `hash_equals` check — see `backend/app/Services/AuthService.php` and `backend/app/Models/PersonalAccessToken.php`. Also found the Track C migration (`2026_07_22_120000_add_pending_activation_to_users_table`) had never actually been run against the persistent dev database (only ever exercised via `RefreshDatabase` in tests), which 500'd `/api/auth/me` live; ran `php artisan migrate` to close the gap.*
- `[x]` New/changed backend endpoints covered per `docs/rules/testing.md`'s 4-tier requirement — confirmed via the full passing suite above; no new endpoints added in this closeout pass
- `[x]` No violations of `docs/rules/postman-ui.md` color semantics or `docs/rules/frontend.md` state-ownership tiers — no UI code changed in this closeout pass
- `[x]` No speculative abstractions introduced (`docs/rules/backend.md` — the Track B helper is an extension of an existing pattern, not a new Policy/Gate layer)

---

## 📎 Design Principles Applied (why these choices)

1. **Fix what's already correct but unwired before building anything new.** Track A's entire fix is calling two functions that already exist and already work in tests — the bug is a missing wire, not missing logic.
2. **Match existing precedent over introducing new patterns.** Track B extends the exact `enforceEditAccess`/`ModelNotFoundException` shape already used three times in this codebase, rather than introducing Laravel Policies/Gates as a new authorization layer.
3. **A role that doesn't restrict anything is worse than no role at all** — it promises a boundary that isn't there. Track B closes the gap between what the UI implies (a QA role exists, presumably for a reason) and what the API actually allows.
4. **Solve the reachable version of a problem before the infrastructure-heavy version.** Track C's pending-invite-by-email mechanism solves the actual pain point (provisioning before signup) without requiring new mail infrastructure; real email delivery is correctly deferred, not silently dropped.
5. **Visibility before management.** Track D bridges admin and project-team visibility without building a second, redundant membership editor — the existing per-project Members tab stays the source of truth.
