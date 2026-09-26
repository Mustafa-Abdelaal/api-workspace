# Feature Backlog

Items tracked here are explicitly deferred from active phases. They are **not** in scope until promoted to a phase doc. Each entry records the decision date, the reason for deferral, and enough design context to resume without re-litigating the decision.

---

## OAuth2 Auth Type

**Promoted:** to Phase 8 Track C (`docs/phase-8.md`), 2026-09-26. This entry is removed in the commit that ships it.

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

## Postman Two-Way Sync

**Narrowed:** one-way export (a project downloaded as a Postman v2.1 collection) shipped in Phase 8 B1. What stays deferred is keeping a project and a Postman collection in sync both ways — re-importing onto existing endpoints instead of creating new ones, or pushing changes to Postman.

**Deferred from:** Original Phase 4 scope

**Why deferred:** Import and one-way export cover moving work in and out. Two-way sync needs a stable identity for every item on both sides and a merge story for conflicting edits, and it has to keep up with Postman's schema evolution.

---

## Full Pre-/Post-Request Script Engine

**Promoted:** to Phase 8 Track D (`docs/phase-8.md`), 2026-09-26. This entry is removed in the commit that ships it.

**Deferred from:** Phase 4 (user scripts beyond chain rules)

**Why deferred:** Chain rules cover the primary use-case (token extraction). A full JS scripting sandbox (like Postman's `pm.` API) is Phase 5+ territory — it requires a sandboxed execution environment (Web Worker or iframe), a script editor with syntax highlighting, and a defined `pm`-equivalent API surface.

**QOL that is in Phase 4 scope:** The "Extract token from response" template button in ScriptsEditor inserts a pre-built chain rule — this is not a full script engine, just a convenience wrapper over the existing ChainRule system.
