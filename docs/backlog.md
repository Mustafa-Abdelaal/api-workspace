# Feature Backlog

Items tracked here are explicitly deferred from active phases. They are **not** in scope until promoted to a phase doc. Each entry records the decision date, the reason for deferral, and enough design context to resume without re-litigating the decision.

---

## OAuth2 Auth Type

**Deferred from:** Phase 4 expansion (2026-05-31)

**Why deferred:** Most active projects use Bearer Token auth. OAuth2 adds significant complexity (client credentials, token refresh, PKCE flows) that is not justified until a concrete project actually requires it. Revisit when a real use-case exists.

**Design intent when implemented:**

`auth_type = 'oauth2'` on an endpoint (or project default) triggers the OAuth2 flow:

- **Grant types to support:** Client Credentials (server-to-server, most common) and Authorization Code + PKCE (user-facing APIs).
- **Config fields** (stored in `auth_config: json`):
  - `grant_type: 'client_credentials' | 'authorization_code'`
  - `token_url` — the token endpoint (e.g., `https://auth.example.com/oauth2/token`). Can reference a variable.
  - `client_id_variable` — variable name holding the client ID.
  - `client_secret_variable` — variable name holding the client secret (client credentials only).
  - `scope` — optional space-separated scopes string.
  - `token_variable` — variable name where the fetched access token is stored (written to session overrides automatically after a successful token fetch).
- **UX:** When the endpoint is run and no token exists in `token_variable`, the workspace first fires the token request, stores the result in session overrides, then sends the actual request with the token injected as `Authorization: Bearer {token}`. Token expiry is **not** tracked in Phase 4 — the user manually re-runs to refresh.
- **Backend impact:** No new columns beyond what the Phase 4 auth migration added (`auth_type`, `auth_config`). `oauth2` is just another valid `auth_type` value.

---

## Postman Collection Export (Two-Way Sync)

**Deferred from:** Original Phase 4 scope

**Why deferred:** Import covers the primary migration use-case. Export requires maintaining parity with Postman's schema evolution and is lower priority than building the workspace itself.

---

## Full Pre-/Post-Request Script Engine

**Deferred from:** Phase 4 (user scripts beyond chain rules)

**Why deferred:** Chain rules cover the primary use-case (token extraction). A full JS scripting sandbox (like Postman's `pm.` API) is Phase 5+ territory — it requires a sandboxed execution environment (Web Worker or iframe), a script editor with syntax highlighting, and a defined `pm`-equivalent API surface.

**QOL that is in Phase 4 scope:** The "Extract token from response" template button in ScriptsEditor inserts a pre-built chain rule — this is not a full script engine, just a convenience wrapper over the existing ChainRule system.

---

## Email Delivery for Team Invites

**Deferred from:** Phase 5.10 Track C (2026-07-22)

**Why deferred:** Track C's owner-provisioned-account flow (project owner enters a name + email, gets a system-generated temp password to hand off out-of-band) deliberately avoids needing outbound email — this codebase has no `Mail::` usage or mail-transport configuration anywhere in `backend/app`. Building that infrastructure (transactional mail provider, templates, queued sending, delivery-failure handling) is a larger, separate lift than the provisioning problem itself.

**Design intent when implemented:** Once mail infrastructure exists, `ProjectMemberService::create()`'s new-account-provisioning path (see `UserService::createPending`) is the natural hook point — after creating the pending `User` and `temp_password_encrypted`, dispatch a queued `Mailable` with the plaintext password (already computed at that point, before it's discarded) and a link back to the app. This would let the "owner views/copies the password" UI in `MembersTab.tsx`'s pending-member rows become optional rather than the only distribution channel.

---

## Folder Drop-Band Indicator Lags Inside a Row

**Deferred from:** Visual guide refresh (2026-09-25)

**Why deferred:** Found while recapturing the Folders visual guide; the drop result is correct, only the preview is wrong, so it was documented and parked rather than fixed inside a docs-only change.

**Design intent when implemented:** `FolderTreePanel.tsx` recomputes `dragOverPosition` only in `handleDragOver`, which dnd-kit fires when the hovered droppable changes, not on every pointer move. Entering a folder row from below therefore shows the "after" line even while the pointer is over the row's middle band ("inside"), though `handleDragEnd` re-resolves the real band at release. Add an `onDragMove` handler that re-runs `resolveHoveredFolder` for the current `over`, and correct the comment above `resolveHoveredFolder` that claims the preview and the drop can never disagree. Then drop the quirk note from `docs/handbook/user-guide/visual-guide-folders.md` §8.

---

## Admin Users Table Clips Its Delete Column

**Deferred from:** Visual guide refresh (2026-09-25)

**Why deferred:** Found while recapturing the Admin visual guide; out of scope for a docs-only change.

**Design intent when implemented:** `AdminUsersPage.tsx` wraps a `w-full` table in an `overflow-hidden` card with no horizontal scroll. A long email anywhere in the current list (the seeded `e2e.…@test.local` accounts are enough) widens the Email column and pushes the trailing delete column partly or fully out of view, so an admin can't reach Delete without first filtering to shorter rows. Truncate the email cell (`truncate` + `title`) or make the card scroll horizontally. Then drop the known-issue note from `docs/handbook/user-guide/visual-guide-admin.md` §4.
