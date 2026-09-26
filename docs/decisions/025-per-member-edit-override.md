# ADR 025 — Per-Member Edit Override

**Status:** Accepted
**Date:** 2026-09-25
**Phase:** 7

---

## Context

A project has three permission tiers today, all derived from `project_members.role`:

| Tier | Who | What it covers | Enforced by |
| :--- | :--- | :--- | :--- |
| **Owner** | `projects.created_by` (role `owner`) | Adding, re-roling and removing members; deleting the project | `ProjectMemberService::enforceOwner`, the `created_by` check in `ProjectService::delete` |
| **Owner (UI only)** | `owner` | Name, Description, Base URL | Nothing on the server — `ProjectService::update` only checks membership (see *The project update gap*) |
| **Editor** | `owner`, `backend` | Endpoints, folders, fields, resources, request DTOs, environments and their variables and Login Token Automation, project variables, default headers, "Remove a string from every endpoint" (one endpoint update per match) | 31 inline `assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend])` calls in 10 services; frontend `canEditProject(my_role)` plus an inline `owner`/`backend` check in `OverviewTab.tsx` |
| **Editor (UI only)** | `owner`, `backend` | Project Default Auth | Nothing on the server — same `ProjectService::update` gap |
| **Member** | every role | Reading everything; Workflows, runs, Examples, request history, personal variable overrides | membership (`findForUser`) |

The editor tier is a hardcoded role pair. A `qa` or `frontend` member can never edit, and a `backend` member can never be made read-only (2026-09-16 audit, deferred P0). Phase 7's closing condition: *a project owner can grant or revoke edit rights per member, including for QA members, and the backend checks that grant everywhere it checks the role today.*

## Decision

### A nullable override column on `project_members`, not a permission table

```
project_members
  + edit_override   boolean, nullable, after role
                    null  → the role's default applies
                    true  → may edit, whatever the role
                    false → may not edit, whatever the role
```

**Effective edit right** = `edit_override ?? role default`, where the role default is `true` for `owner` and `backend`, `false` for `frontend` and `qa`. The `owner` member always edits; the override never applies to it.

A permission table (option b in the audit) would only pay off with per-resource-type grants (e.g. "may edit environments but not endpoints"). Nothing in the roadmap asks for that, the phase caps grain at "may edit this project", and it would be a speculative abstraction (Rule 9). One nullable column keeps role as the default and adds exactly one exception per member.

The migration is additive: every existing row gets `null`, so nobody's rights change on deploy. `down()` drops the column.

### The override only moves the editor tier

Granting edit gives the editor tier and nothing more — it does not let a member rename the project, change its Base URL, manage members or delete the project. Revoking edit from a `backend` member leaves them a normal read-only member: they keep Workflows, Examples, history and personal overrides, which every member has.

### One backend definition of edit rights

- `ProjectRole::editsByDefault(): bool` — the role default, the only place the `owner`/`backend` pair is written.
- `ProjectMember::canEdit(): bool` — `owner` → `true`; else `edit_override ?? role->editsByDefault()`. Pure computation on a loaded model, no query.
- `ProjectMemberService::assertCanEdit(Project $project, User $user): void` — replaces all 31 `assertRole(..., [Owner, Backend])` calls (B2). A non-member or a member without edit gets `ModelNotFoundException` → 404, exactly as today. `assertRole` is removed once it has no callers.

### The project update gap is closed (addendum, confirmed separately)

`PATCH /api/projects/{project}` goes through `ProjectService::update`, which checked only membership, so any member could change Name, Description, Base URL and Default Auth through the API. With edit now revocable, that would let a revoked member keep changing Default Auth. `ProjectService::update` now:

- calls the owner check (404) when the request contains `name` or `description`;
- calls `assertCanEdit` (404) when it contains `base_url`, `default_auth_type` or `default_auth_config`.

Base URL follows the edit right rather than the owner because the UI already let Backend members change it from the Variables panel; only the Overview tab restricted it to the owner (and still does — a stricter UI breaks nothing). Renaming, on the other hand, was open to every member through the sidebar's double-click rename, so that rename is now offered to the owner only. The handbook's "one genuine gap" paragraph is rewritten in the same slice.

### API contract (additive only, Rule 10)

**Setting it** — the existing `PATCH /api/members/{member}`:

| Field | Rule | Meaning |
| :--- | :--- | :--- |
| `role` | `sometimes` (was `required`), non-owner role | unchanged |
| `can_edit` | `sometimes`, boolean | the member's desired *effective* right |

At least one of the two is required (422 otherwise). The client sends the right it wants; the server stores `null` when that equals the role default and the value otherwise, so an override exists only while it differs from the role. When one request sends both, `can_edit` is normalised against the role after the update. A role change on its own re-applies the same normalisation: a `qa` member granted edit and then made `backend` ends with `edit_override = null`. `can_edit` on the owner's row is a 422 ("The project owner can always edit."), the same pattern as the existing "The owner role cannot be changed.". `POST /api/projects/{project}/members` also accepts optional `can_edit`, so an invite can grant it up front.

Relaxing `role` from `required` to `sometimes` only accepts requests that used to be rejected; every request valid today behaves the same.

**Reading it:**

| Resource | New field | Type |
| :--- | :--- | :--- |
| `ProjectMemberResource` | `can_edit` | `boolean` — effective right |
| `ProjectMemberResource` | `edit_override` | `boolean \| null` — raw override, so the UI can mark "differs from role" |
| `ProjectResource` | `my_can_edit` | `boolean` — the viewer's effective right (`false` when `my_role` is `null`) |

`my_role` stays. The frontend gate becomes `canEditProject(project)` reading `my_can_edit`; `EDITOR_PROJECT_ROLES` is removed, and so is `OverviewTab.tsx`'s inline `canEditEndpoints` role check (it gates "Remove a string from every endpoint"), so a granted QA member sees that action too.

### Who may set it

Only the project owner — the same check (`findWithOwnerCheck` → `enforceOwner`, 404 for anyone else) that already guards role changes. Site admins get no new power over it. The admin console's member list (`GET /api/admin/projects/{project}/members`) reuses `ProjectMemberResource`, so it shows `can_edit` / `edit_override` but cannot change them. Admin user creation (`POST /api/admin/users`, `ProjectMemberService::assignUser`) still assigns a role only: those rows start with `edit_override = null`, and it does not accept `can_edit`.

## Consequences

- QA and Frontend members can be given edit per project; Backend members can be made read-only. Defaults are unchanged.
- One definition of edit rights replaces 31 copies on the backend and the constant plus `OverviewTab`'s inline check on the frontend; the grant cannot drift between call sites.
- `ProjectResource` must load `members` wherever it's returned (it already does for `my_role`), so `my_can_edit` adds no query.
- Members tab (B3): a per-member **Can edit** checkbox (the existing `Checkbox` primitive) next to the role select, locked on the owner's row; the role-read-only captions read `my_can_edit` instead of the role.
- README and handbook permission text changes from "Owner or Backend" to "anyone with edit rights (Owner and Backend by default; the owner can grant or revoke it per member)" (Rule 11, in B2/B3).
- Constraint docs that would become false are updated in the same slices: `docs/rules/architecture.md`'s `assertRole` permission matrix (which also lists `default_auth_*` as server-gated), `docs/rules/frontend.md` § Role-Gating Rules (keyed on `my_role`), and review rule SEC-02 in `docs/rules/review-checklist.md` (reworded, ID kept).

## Rejected

- **Permission table / per-resource grants** — finer than the phase allows; no stated need.
- **Change QA's role default to editor** — makes every QA member an editor everywhere; the ask is a per-member choice.
- **Laravel Policies/Gates** — a second authorization style beside the services' own checks; the existing `assertRole` seam in `ProjectMemberService` does the job.
- **Client sends the raw override (`true`/`false`/`null`)** — pushes the role-default logic to the client, the thing this ADR removes.

## Confirmation

Confirmed by the user on 2026-09-25, as written (the model, the migration, the API contract and owner-only setting), before B2 started. Phase 7 B1.

The independent review then found the *Context* table wrong about `ProjectService::update`: that endpoint has no server-side role check. The user separately confirmed closing that gap in B2, the same day. While implementing B2 it turned out the UI already let Backend members change Base URL (Variables panel) and every member rename a project (sidebar), so the user chose the final split — Name/Description owner-only, Base URL and Default Auth on the edit right (*The project update gap is closed* above).
