# Admin — Technical Deep-Dive

Companion to the [Admin user guide](../user-guide/admin.md).

---

## A separate permission axis entirely

Site-admin status is a single boolean flag on a user account, checked by a dedicated gate placed in front of every Admin route — independent of, and unrelated to, the per-project role system (Owner/Backend/Frontend/QA) covered in the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely). A user can be a site admin with zero project memberships, or have Owner on ten projects and not be a site admin at all — the two systems don't reference each other.

There's no code path anywhere that grants this flag through the app itself (no self-service promotion, no "make me an admin" button, nothing in the registration or invite flows touches it) — it's set directly at the data layer by whoever operates the install. Worth knowing if you're trying to figure out who has it: the answer isn't discoverable from inside the app unless you're already an admin looking at the user list.

The admin gate itself responds with a plain, direct "forbidden" rejection to a non-admin — unlike the rest of this codebase's usual pattern of hiding a resource's existence behind a generic "not found" response for cross-tenant access. That's a deliberate difference: hide-existence makes sense for *project-scoped* resources you might or might not belong to, but "is this account an admin" isn't the kind of thing that needs to be concealed the same way — there's nothing tenant-scoped to hide here.

## User management

Creating a user through Admin is a more direct path than the invite flow described in the Project Settings guide:

- The admin supplies the password themselves, at creation time — it's stored normally (hashed), used for login immediately, with no "must change password" flag and no temporary/encrypted password mechanism involved at all. This is a structurally different creation path from a project-invite-provisioned account, not the same mechanism with different inputs.
- Optionally, the same request can attach the new user to one project with one role in a single step — internally, this reuses the exact same "add this user to this project with this role" operation the Members tab itself uses, just triggered from a different entry point and skipping the search/invite UI.
- Deleting a user is a straightforward account delete, with exactly one guard rail: an admin cannot delete their own account through this operation.

## Project visibility

The admin project list returns only a bare name and ID for every project on the install, regardless of membership — a deliberately minimal, read-only overview. There's no admin-specific route for editing a project's settings, viewing its endpoints, or otherwise reaching into its content. Every other project-scoped operation still goes through the normal "are you a member of this project" check described throughout the rest of this handbook — being a site admin doesn't grant an implicit bypass anywhere else in the system. If an admin genuinely needs to work inside a project they're not a member of, they'd need an actual membership added the normal way, same as anyone else.
