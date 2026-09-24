# Admin — Technical Deep-Dive

Companion to the [Admin user guide](../user-guide/admin.md). Prefer pictures? [Admin — A Visual
Walkthrough](../user-guide/visual-guide-admin.md).

---

## A separate permission axis entirely

Site-admin status is a single boolean flag on a user account, checked by a dedicated gate placed in front of every Admin route — independent of, and unrelated to, the per-project role system (Owner/Backend/Frontend/QA) covered in the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely). A user can be a site admin with zero project memberships, or have Owner on ten projects and not be a site admin at all — the two systems don't reference each other.

There's no code path anywhere that grants this flag through the app itself (no self-service promotion, no "make me an admin" button, nothing in the registration or invite flows touches it) — it's set directly at the data layer by whoever operates the install. Worth knowing if you're trying to figure out who has it: the answer isn't discoverable from inside the app unless you're already an admin looking at the user list.

The admin gate itself responds with a plain, direct "forbidden" rejection to a non-admin — unlike the rest of this codebase's usual pattern of hiding a resource's existence behind a generic "not found" response for cross-tenant access. That's a deliberate difference: hide-existence makes sense for *project-scoped* resources you might or might not belong to, but "is this account an admin" isn't the kind of thing that needs to be concealed the same way — there's nothing tenant-scoped to hide here.

## User management

Creating a user through Admin is a more direct path than the invite flow described in the Project Settings guide:

- The admin supplies the password themselves, at creation time — it's stored normally (hashed), used for login immediately, with no "must change password" flag and no temporary/encrypted password mechanism involved at all. This is a structurally different creation path from a project-invite-provisioned account, not the same mechanism with different inputs.
- Optionally, the same request can attach the new user to one project with one role in a single step — internally, this reuses the exact same "add this user to this project with this role" operation the Members tab itself uses, just triggered from a different entry point and skipping the search/invite UI.
- Deleting a user has exactly one guard rail: an admin cannot delete their own account through this operation. It is not only an account delete, though — `projects.created_by` is a `cascadeOnDelete` FK, so every project the user owns is deleted with them (and everything under those projects). The confirmation dialog lists those projects by name, computed from the user's `owner`-role memberships; that list is exact, because the owner role is immutable per project (`ProjectMemberService` rejects changing or removing it). `AdminUserService::delete` is a plain model delete with no reassignment, so every other `cascadeOnDelete` FK to `users` fires too: `scenario_suites.created_by` (Workflows the user created in *any* project, steps included), `scenario_runs.created_by` (runs they triggered, including on others' Workflows), `concurrency_fixtures.created_by`, plus their `project_members`/`team_members` rows, global variables and variable overrides. `request_history_entries` has no FK to `users`, so History survives — except in owned projects, where it cascades away with the project's endpoints (`request_history_entries.endpoint_id`). The dialog names the owned projects (exact, from the memberships already in the admin users payload) and always adds a fixed line about the Workflow/run cascade — it doesn't count them, since that would need new API data for a warning that reads the same either way.

## Project visibility

`GET /api/admin/projects` (`AdminProjectController::index` → `ProjectService::listAllForAdmin`) returns every project on the install regardless of membership, eager-loading `createdBy` and `withCount`ing `endpoints`, `members`, `folders`, `environments`, and `dtos` — a read-only overview, sorted by name so same-named projects land next to each other in the list. `Project::dtos()` is a `hasManyThrough(RequestDTO::class, Endpoint::class)` added specifically for this count, since a DTO belongs to an Endpoint, not directly to a Project.

`GET /api/admin/projects/{project}/members` (`AdminProjectController::members`) reuses `ProjectMemberService::list()` verbatim — that method has no ownership check at all (unlike `ProjectMemberController::index`, which resolves the project through `ProjectService::findForUser` first), so this is the one place in the codebase a project's member list is legitimately readable by someone who isn't a member. `ProjectService::findAnyForAdmin()` (a `findOrFail` with no membership `whereHas`, sibling to the plain `findAny()` used by `verify()`) is what makes this safe to expose only behind the `admin` middleware.

There's no admin-specific route for editing a project's settings, viewing its endpoints, or otherwise reaching into its content. Every other project-scoped operation still goes through the normal "are you a member of this project" check described throughout the rest of this handbook — being a site admin doesn't grant an implicit bypass anywhere else in the system. If an admin genuinely needs to work inside a project they're not a member of, they'd need an actual membership added the normal way, same as anyone else.

## Verified projects

`projects.is_verified` is a plain boolean, default `false`, added specifically so an admin can mark one project as canonical when duplicate-named projects exist (e.g. several users each created their own "Payments API"). It's a free-standing flag with no uniqueness constraint by name — the system does not auto-unverify a same-named sibling when one is marked verified; that judgment call is left to the admin.

Deliberately **not** in `Project::$fillable` — `ProjectService::setVerified()` writes it via `forceFill(['is_verified' => $verified])->save()` instead, so the field can only ever be changed through `PATCH /api/admin/projects/{project}/verify` (validated by `SetProjectVerifiedRequest`, a required boolean), never through the regular `PATCH /api/projects/{project}` update endpoint a project owner calls. `ProjectResource` exposes `is_verified` to every caller (not just admins) since the whole point is that regular project members see the badge too — it surfaces in the workspace sidebar (`ProjectNavItem`) and the project's own Settings → Overview tab, in addition to the dedicated toggle control on the Admin — Projects page.
