# Fixed

## [P1] Scratchpad (ad-hoc request + local journal) had zero discoverable entry point

### Persona
Both — Normal/first-time user ("I just need to hit this URL," CLAUDE.md §20's core tension) and Power User (quick one-off requests without polluting a project's endpoint list)

### Journey
Journey 1 (First API Request) and Journey 9 (Power-user navigation) — specifically, "what do I do before I've created any Endpoint yet."

### Evidence
`openScratchpad()` (`lib/store.ts:1095`) — the action that opens the singleton Scratchpad tab — had exactly one caller in the entire frontend: `CurlImportDialog.tsx:171`, fired only as a side effect of pasting a cURL command while not already on an endpoint tab. No button, menu item, keyboard shortcut, or Command Palette entry opened it directly. The empty-state hero (`WorkspacePage.tsx`'s `EmptyState`, shown whenever no tab is open) offered only "New Endpoint" / "Create your first project" — both require committing to a saved entity before sending a single request. Yet the feature is fully built: a request builder, response viewer, and (as of the immediately-preceding commit, `9b80f62`) its own local request journal with resend support — and the user-guide docs (`docs/handbook/user-guide/history.md`) already describe "a blank tab that isn't tied to any saved Endpoint" as an existing concept, with no explanation of how to open one.

### Reproduction
1. Log in, select or create a project with zero endpoints (or close all open tabs).
2. Try to send a single ad-hoc request (e.g. hit a health-check URL) without first creating a saved Endpoint.
3. No path existed except discovering that pasting into the cURL-import dialog (Ctrl+Shift+U) happens to open a blank tab as a side effect.

### Why it matters
This directly contradicts the product's own stated identity tension (CLAUDE.md §20: "I just need to hit this endpoint" vs. "I need to inspect this contract, chain five requests..."). A first-time evaluator forced to create a formal Endpoint just to try the tool is exactly the kind of premature-commitment friction Postman-style tools avoid by defaulting to an untitled request tab. A power user wanting to sanity-check a URL mid-task has no faster path than fully creating (and later deleting) an Endpoint.

### Root cause
The Scratchpad tab and its journal were built and wired end-to-end, but no direct UI trigger was ever added — `openScratchpad()` was authored for, and only ever called from, the cURL-import flow.

### Decision
Fixed

### Implementation
`frontend/src/pages/WorkspacePage.tsx`: added a secondary "Or send a quick request" ghost button (Terminal icon, matching the Scratchpad tab's own icon) next to "New Endpoint" in the "select an endpoint" empty state, and next to "Create your first project" in the true first-run empty state — both call the existing `openScratchpad()` action. No new component, no new store logic — just a second, lower-commitment call-to-action alongside the existing ones, in keeping with progressive disclosure (appears exactly where a user is already deciding what to do next, not as a persistent chrome element).

**Bonus fix, found while verifying:** opening Scratchpad this way surfaced a real, previously-latent bug — `activeTab?.projectId ?? null` (`WorkspacePage.tsx`, two call sites feeding `useProjectVariableList`/`useGoverningEnvironment`) doesn't catch a scratchpad tab's `projectId`, which is `''` (empty string), not `null`. `??` only replaces `null`/`undefined`, so `''` slipped through and fired `GET /api/projects//variables` and `GET /api/projects//environments` (double-slash, 404) every time a Scratchpad tab was active — invisible in normal use since nothing surfaced the console errors, but real request-and-response noise on every Scratchpad open. Fixed by changing both to `activeTab?.projectId || null` (falsy-safe), matching the empty-string convention the rest of `WorkspacePage.tsx` already uses for scratchpad tabs elsewhere (e.g. `activeTab?.projectId ?? ''` for hooks gated on `!!projectId`). This bug pre-dates this session and was simply unreachable/unnoticed before, since the only prior path to Scratchpad (cURL import) apparently wasn't exercised with dev tools open.

### Verification
- `npx tsc -b --force` — clean.
- Added 2 regression tests (`WorkspacePage.test.tsx`): the "Select an endpoint" empty state and the true zero-project empty state both open a Scratchpad tab on click. `npx vitest run src/pages/WorkspacePage.test.tsx` — 56/56 passing (no regressions).
- Live-verified in the running app (Playwright): closed all tabs to reach the "Select an endpoint" empty state, confirmed the new button renders (screenshot: `screenshots/empty-state-scratchpad-cta.png`), clicked it, confirmed **zero console errors** (previously 4 — 2× `/variables` 404, 2× `/environments` 404), sent a real `GET http://localhost:8010/api/health` request end-to-end (200 OK rendered in the response viewer, screenshot: `screenshots/scratchpad-request-sent.png`), and confirmed the request journal ("All Requests (1)") recorded and displayed it (screenshot: `screenshots/scratchpad-journal-expanded.png`).

---

## [P2] Delete User confirmation didn't disclose that owned projects cascade-delete too

### Persona
Admin

### Journey
Admin → Users → Delete a user who owns projects

### Evidence
`backend/database/migrations/*create_projects_table.php` / `*rename_user_id_to_created_by*`: `projects.created_by` is `cascadeOnDelete()`. Deleting a user therefore permanently deletes every project they created — not just their account — but the confirmation dialog (`AdminUsersPage.tsx`) only ever said "This action cannot be undone," with no mention of the cascade. This is a materially larger blast radius than the wording implies, and was flagged (but only as "no Undo") in the 2026-08-24 role-based audit.

### Reproduction
1. Log in as a site admin, go to Admin → Users.
2. Click Delete on any user who owns at least one project (`role: 'owner'` in their `projects` list — role is immutable/1:1 with `created_by` per `ProjectMemberService`).
3. The dialog said only "This action cannot be undone" — no indication that N projects would also be destroyed.

### Why it matters
An admin could delete a user believing they were removing one account, and unknowingly destroy every project that user created (and everything under it — endpoints, contracts, workflows, history) with no way back. This is a real "insufficient confirmation" gap, not a missing Undo — a true reversible Undo isn't feasible here without a much larger soft-delete/cascade-restore redesign (deferred, see `deferred.md`), but accurately disclosing the blast radius up front is a small, correct, immediately fixable improvement.

### Root cause
`AdminUsersPage.tsx`'s delete confirmation copy was written before (or without accounting for) the `cascadeOnDelete` FK on `projects.created_by`.

### Decision
Fixed

### Implementation
`frontend/src/pages/AdminUsersPage.tsx`: derive `ownedProjects` from `deleteTarget.projects.filter(p => p.role === 'owner')` (role `'owner'` is 1:1 with `created_by` and immutable — verified against `ProjectMemberService::validateBeforeUpdate`/`delete`, which both reject changing or removing it) and render an explicit destructive-styled line listing the project names that will be permanently deleted, when any exist. No backend change needed — `AdminUserResource` already returns the full `projects` list with `role`.

### Verification
- Added a new test (`AdminUsersPage.test.tsx`, "warns that owned projects will also be deleted, listing them by name") plus fixed 3 pre-existing delete tests whose mock user fixtures were missing the `projects` field entirely (a fixture gap unmasked by this change — `otherUser`/`adminUser` are typed `User`, not `AdminUser`, and the mocks previously never populated `.projects`).
- `npx vitest run src/pages/AdminUsersPage.test.tsx src/features/endpoints/components/EndpointFormModal.test.tsx` — 46/46 passing.
- Live-verified in the running app (Playwright): granted `test@example.com` temporary `is_admin` in the dev DB, opened Admin → Users, filtered to a user owning 2 projects ("New", "RX"), confirmed the dialog read exactly "This will also permanently delete 2 projects RegUser MSDH8O1B owns: New, RX." Cancelled (non-destructive verification). Screenshot: `screenshots/delete-user-owned-projects-warning.png`.
- `npx tsc -b --force` clean for the touched files.

---

## [P2] "Request Schema (DTO)" field had no inline explanation

### Persona
Normal/first-time user, QA (once QA editing is ever enabled)

### Journey
Endpoint → New/Edit endpoint modal

### Evidence
`EndpointFormModal.tsx:378-397` labeled the field "Request Schema (DTO)" with zero explanation of what a DTO is or what picking one does — flagged in the 2026-08-24 role-based audit, never addressed by any of the 30 commits since.

### Reproduction
Open the New/Edit Endpoint modal — the "Request Schema (DTO)" dropdown had no supporting copy.

### Why it matters
"DTO" is internal/implementation jargon. A first-time user or QA persona who doesn't already know Postboy's contract-first model has no way to infer what selecting a value here does, or why they'd want to.

### Root cause
Missing help text — not present when the field was originally built.

### Decision
Fixed

### Implementation
`frontend/src/features/endpoints/components/EndpointFormModal.tsx`: added a one-line `text-[11px] text-muted-foreground` help paragraph below the Select, matching the existing pattern used for Workflow's Thread count/Delay fields: "The expected shape of this endpoint's request body — reuse one from another endpoint to keep both in sync, or leave unset."

### Verification
- Live-verified in the running app (Playwright): opened New Endpoint modal, confirmed the help text renders.
- No test changes needed (no existing test asserted on the DTO field's absence of help text).
