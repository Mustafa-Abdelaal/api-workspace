# ADR 013 — Owner-Provisioned Accounts with Forced Password Reset

**Status:** Accepted
**Date:** 2026-07-22
**Phase:** 5.10 (Track C)

---

## Context

Phase 5.10 Track C originally scoped "invite by email before the person has registered" as a placeholder `project_members` row (`user_id` nullable, `invited_email` set) that gets resolved automatically when the invitee later self-registers with a matching email. This was deferred email-sending only — the pending row itself didn't need mail infrastructure.

That design still leaves a gap this workspace has no route to close: an owner needs to grant *working access now*, not access that activates only if and when the invitee happens to self-register with the exact email the owner typed. There is no invite email to prompt that registration, and building outbound mail transport is explicitly out of scope for this phase (see `docs/backlog.md`).

## Decision

Replace the pending-row design with **immediate account provisioning**: the owner enters `{ name, email, role }`; the backend creates a real, credentialed `User` account synchronously, with a system-generated 16-character password, and adds it to the project.

- `users` gains `must_change_password` (bool, default `false`) and `temp_password_encrypted` (nullable text, `Crypt::encryptString()` — application-level, recoverable, *not* a hash).
- `project_members.user_id` stays a required FK. No pending/placeholder row shape — every membership always points at a real user. `invited_email` is not added.
- `ProjectMemberService::create()` accepts `{ name, email, role }` as an alternative to the existing `{ user_id, role }`; `email` must not already belong to a user (ambiguity otherwise — owner should use the existing search-and-pick path).
- `ProjectMemberResource` decrypts and exposes `temp_password` only to the requesting project owner, and only while the target user's `must_change_password` is still `true`.
- First login uses the existing `POST /login` endpoint unchanged — the temp password is just the current password. `UserResource` exposes `must_change_password`; the frontend's `ProtectedRoute` forces the user to `/activate-password` (reusing the existing change-password mutation) before any other route is reachable.
- `AuthService::changePassword` clears both `must_change_password` and `temp_password_encrypted` on success.
- Canceling a still-pending invite (`DELETE /members/{id}`) deletes the placeholder `User` too, if it's still unactivated and this was its only project membership — otherwise a canceled invite would leave a live, credentialed, project-less account behind.

## Consequences

- No dependency on the invitee's future self-registration email matching, and no mail-transport infrastructure required to make invites *functional* (only to make them *ergonomic* — delivering the password by email is deferred, see `docs/backlog.md`).
- Introduces a deliberately recoverable secret (`temp_password_encrypted`) in a codebase where `password` itself is otherwise always hash-only and non-recoverable. This is scoped narrowly: owner-only visibility, cleared immediately on activation, and not a pattern to reuse elsewhere without a fresh decision.
- Adds a second "am I allowed into the app yet" gate (`must_change_password`) alongside authentication itself — `ProtectedRoute` now has two forced-redirect conditions instead of one.
- `project_members` schema and its existing unique constraint / cross-tenant 404 checks are untouched — this design is additive to `users` only, not `project_members`.
