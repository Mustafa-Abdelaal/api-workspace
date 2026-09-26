# ADR 026 — OAuth2 Auth Type

**Status:** Proposed. Awaiting the user's confirmation; C2 does not start until then.
**Date:** 2026-09-26
**Phase:** 8 (Track C, item C1)

---

## Context

Phase 8 Track C adds an `oauth2` auth type with two grants: Client Credentials (C2) and Authorization Code + PKCE (C3). The backlog entry (`docs/backlog.md` § OAuth2 Auth Type) sketches the config and proposes writing the fetched token to a variable through session overrides. C1 has to settle the questions that sketch leaves open.

What exists today:

- **Auth storage.** `endpoints.auth_type`/`auth_config`, `projects.default_auth_type`/`default_auth_config` and `scenario_steps.auth_type`/`auth_config` (ADR 005). `auth_type` is backed by `App\Enums\AuthType` (`inherit | none | bearer | basic | api_key`). `auth_config` is validated only as `nullable|array`, so its shape is a frontend contract (`AuthConfig` in `frontend/src/lib/authInjector.ts`).
- **Tree behavior.** Folders carry no auth. `inherit` resolves to the project's Default Auth (`resolveEffectiveAuthConfig`). The bulk "reassign endpoint auth" tool (`endpointAuthTree.ts`) sets the type on many endpoints at once.
- **Injection.** `buildAuthHeaders`/`buildAuthQueryParams` turn a resolved config plus the variable scopes into headers or query params. They are synchronous. Send, Workflow real runs and Workflow dry runs all call them through `buildExecutionRequest`.
- **Token automation precedent.** Login Token Automation (ADR 016, `useRefreshAuthToken`) sends a login request through the client `dispatch()`, extracts a token and writes it to a variable. Send fetches when the variable is empty and retries once on a 401 (`useExecuteRequest.ts`). The login request is not recorded in History.
- **Variables.** Resolution order is Session → Your overrides → Environment → Project → Global (ADR 024). Session overrides are one flat in-memory map (`useUIStore.sessionOverrides`), shared by every project and cleared on reload and logout. Personal overrides are stored server-side per user and project and are never visible to teammates.
- **Masking.** History and Save as Example mask the credential names that `authInjectionKeys` reports (the `Authorization` header, an API-key header or query param). Request bodies are not masked.
- **Builds.** The browser build is a SPA with `BrowserRouter`, served with a catch-all rewrite (`frontend/vercel.json`). The desktop build (`electron/main.js`) loads the app from `file://` in production, so an OAuth2 redirect can't land on the app there.

## Decision

### 1. Config shape — no new columns

`oauth2` becomes a sixth `AuthType` case (additive enum value, Rule 10). Its `auth_config`:

| Key | Type | Grants | Notes |
| :--- | :--- | :--- | :--- |
| `grant_type` | `'client_credentials' \| 'authorization_code'` | both | Authorization Code always uses PKCE (S256). No plain Authorization Code without PKCE. |
| `token_url` | string | both | Supports `{{variable}}`. |
| `auth_url` | string | authorization_code | The authorize endpoint. Supports `{{variable}}`. |
| `client_id` | string | both | A literal or `{{variable}}`. Client IDs aren't secret. |
| `client_secret` | string, nullable | both | **Must be exactly one `{{variable}}` reference** (§4). Optional for Authorization Code, because a public client authenticates with PKCE alone. |
| `client_auth` | `'basic' \| 'body'` | both | How the client authenticates at the token endpoint: HTTP Basic header (default, RFC 6749 §2.3.1) or `client_id`/`client_secret` form fields. |
| `scope` | string, nullable | both | Space-separated, supports `{{variable}}`. |
| `token_variable` | string | both | The variable name the access token is written to. Default `oauth2_access_token`. A bare name; a saved `{{name}}` is unwrapped (`unwrapVariableKey`, the same tolerance ADR 016 has). |
| `scheme` | string, nullable | both | Authorization header prefix, default `Bearer`. Same key and meaning as the bearer type's `scheme`. |

The access token is injected as `Authorization: <scheme> <token>`. There's no query-param placement. `authInjectionKeys` reports `Authorization` for `oauth2`, so History and Examples mask it the same way they mask bearer.

No `audience`, `resource` or other extra token-request parameters. They can be added later without breaking anything, if a real provider needs them.

### 2. Dispatch — the client dispatcher only

The token request is an `application/x-www-form-urlencoded` POST to the resolved `token_url`. It goes through the same `dispatch()` as every other request. In the browser build, that means public token endpoints go through the sanctioned `POST /api/proxy/dispatch` relay, and private or localhost ones are fetched directly. The desktop build fetches directly. Laravel never builds or sends a token request (Guardrail 1).

Body per grant:

- Client Credentials: `grant_type=client_credentials`, plus `scope` when set.
- Authorization Code: `grant_type=authorization_code`, `code`, `redirect_uri`, `code_verifier`.
- With `client_auth: 'body'`, `client_id` and `client_secret` are added to the body. With `'basic'`, they're sent as an `Authorization: Basic` header instead. A public client (no secret) always sends `client_id` in the body.

The token is read from the JSON response's `access_token`. A non-2xx response, a response that isn't JSON or a missing `access_token` fails the fetch. The error shows the status code and the provider's `error`/`error_description` (RFC 6749 §5.2). A `refresh_token` in the response is ignored and never stored (§6).

The token logic lives in one module (`lib/oauth2.ts`: build the token request, parse the response), plus a hook that runs a fetch and writes the variable. The synchronous `buildAuthHeaders` stays synchronous: it reads the already-stored token from the scopes, the way bearer reads `{{token}}`. Fetching is a pre-flight step before `buildExecutionRequest`, the same place Login Token Automation's pre-flight sits today.

### 3. When a token is fetched

- **Send, Client Credentials.** Before building the request: if `token_variable` resolves empty in every scope, fetch first and then build. On a 401, fetch once and retry the request once. Never a loop. Same rules as Login Token Automation.
- **Send, Authorization Code.** If there's no token, Send opens the authorization flow (§5). The request is sent after the user completes it; if they close the window, nothing is sent and the panel says why. A 401 is shown as-is, with **Get new token** next to it. Silently reopening a login window mid-Send would surprise the user.
- **Get new token.** The auth editor has a **Get new token** button for both grants, and **Clear token**, which deletes the stored value so the next Send fetches again.
- **Workflows.** A Workflow run with a Client Credentials step whose token is missing fetches once in the run's pre-flight, before threads fan out. That's one token request per run, however many threads it has, so a shared 401 can't set off N logins. An Authorization Code step with no token blocks the run in pre-flight, the same way an unresolved variable does, and says to get a token first. Runs don't retry on a 401. Step dry runs never fetch.

### 4. Client secrets are variable references, never literals

`client_secret` must be empty or exactly one `{{variable}}` reference. This is enforced in two places:

- **Server.** The endpoint, project and scenario-step form requests validate `auth_config.client_secret` against `^\{\{\s*[^{}]+?\s*\}\}$` when the type is `oauth2`. A literal is rejected with a 422.
- **Editor.** The Client Secret field is a variable picker (`VariableInput`) with the same rule, and its error explains why: the endpoint config is shared with every project member, while a variable can be a personal override.

The value lives wherever the user keeps secrets today: an environment variable, a project variable, or their own personal override (ADR 024), which only they can see.

### 5. Authorization Code redirect

PKCE: a 32-byte random `code_verifier` and an S256 `code_challenge` (`crypto.getRandomValues` and `crypto.subtle`, both available in the browser and in Electron's renderer), plus a random `state`. Both are held in memory only for the life of one flow.

- **Browser build.** Redirect URI: `<app origin>/oauth2/callback`, a new public route outside the auth guard. The app opens the authorize URL in a popup. The callback page doesn't render the app. It posts `{ state, code }` or `{ state, error }` on a `BroadcastChannel('postboy-oauth2')` and closes itself. The opener accepts only a message whose `state` matches the flow it started. `BroadcastChannel` is used instead of `window.opener.postMessage` because an IdP that sends `Cross-Origin-Opener-Policy` cuts the opener link, and then `window.opener` is `null` by the time the callback loads. The channel is same-origin by construction. If the popup is blocked, the panel says so.
- **Desktop build.** Redirect URI: `http://127.0.0.1/oauth2/callback`, the loopback form RFC 8252 §7.3 recommends for native apps. A new IPC call, `oauth2:authorize(authUrl, redirectUri)` exposed through `preload.js`, opens a child `BrowserWindow`. It uses its own persistent session partition (`persist:oauth2`), so the provider's sign-in cookies survive between flows but never mix with the app's session. The window has no preload and no Node integration. `will-redirect`/`will-navigate` watch for a URL starting with the redirect URI, cancel that navigation, read `code`/`state`/`error`, close the window and resolve the IPC call. Nothing listens on the loopback address; the navigation is intercepted before it's made. Closing the window resolves with a cancellation.
- **Registration.** The editor shows the callback URL for the build you're using as read-only, copyable text. A team that uses both builds registers both URLs with its provider. No `redirect_uri` config key: each build can only receive at its own URL.

The code exchange (§2) is then a normal client dispatch.

### 6. Where the token lives — the user's personal override

The fetched access token is written to **the user's personal override for `token_variable` in that project** (`upsertVariableOverride`, ADR 024). It is never written to session overrides or to a shared environment, project or global variable.

- **Why not session overrides (the backlog's proposal)?** The map is global, so two projects that both use `oauth2_access_token` would send each other's tokens. It's also cleared on every reload, which with Authorization Code means signing in again after each reload.
- **Why not the environment variable (Login Token Automation's default)?** An Authorization Code token is issued for the person who signed in. Writing it to a shared variable would let every teammate send requests as that person. A Client Credentials token isn't personal, but a teammate with a different `client_secret` override would silently overwrite a shared one. Personal overrides avoid both problems with a single rule for both grants.
- **Consequences.** The token survives reloads and is scoped to one user and one project. It shows up in the user's own Variables panel as an override (flagged as having no shared variable, per ADR 024), where it can be inspected or cleared. It's stored in plain text, like every variable value today; that isn't a new pattern (ADR 016 consequences). A session override for the same key still wins, so a user can paste a token by hand for one tab.

### 7. History, Examples and masking

- **The token request is not recorded** in History, the scratchpad journal or Examples, same as Login Token Automation's login request. So the `client_secret` in its body and the `access_token` in its response are never persisted, and History doesn't need body redaction.
- **The actual request** is recorded as today, with `Authorization` masked (§1).
- **cURL copy/preview** shows the resolved `Authorization` header, same as bearer.

### 8. Token expiry — not tracked

`expires_in` is not stored or used. A stale token is handled by the 401 behavior in §3: a Client Credentials request refetches and retries once, and an Authorization Code request shows **Get new token**. Refresh tokens aren't used (the phase doc keeps automatic refresh out of scope unless this ADR adds it; it doesn't).

### 9. Postman interop

- **Import** (`importPostman.ts`). Postman's `auth.type: 'oauth2'` maps as follows:
  - `grant_type` `client_credentials` → `client_credentials`; `authorization_code_with_pkce` and `authorization_code` → `authorization_code` (always PKCE here, so a non-PKCE client gets PKCE; providers accept extra PKCE parameters).
  - `accessTokenUrl`, `authUrl`, `clientId`, `scope` and `headerPrefix` map across; `client_authentication` `header`/`body` → `basic`/`body`.
  - A `clientSecret` that's already a single `{{var}}` is kept. A literal secret is **dropped** and replaced with `{{oauth2_client_secret}}`, which then shows up as an unresolved variable. The importer never writes a secret into a shared variable.
  - Other grants (password, implicit) go through the existing `'unsupported'` path: they import as `inherit`, with an `authWarnings` entry, the same as any other auth type the app can't map.
- **Export** (`exportPostman.ts`). Writes the same keys back, plus `addTokenTo: 'header'`. `client_secret` is exported as its `{{var}}` reference; the variable's value is only included under the existing **Include variable values** opt-in (B1). The round-trip test covers both grants.

### 10. What stays unchanged

- Permissions: editing auth stays on the "may edit this project" right (ADR 025); fetching a token is a Send, open to every member.
- `inherit` resolves to the project's Default Auth, including `oauth2`. Folders still carry no auth. The bulk auth-reassign tool offers `oauth2` like any other type.
- The Base URL toggle's auth suppression applies unchanged: with Base URL off, no token is fetched or injected.

## Consequences

- Backend: one enum case, `client_secret` validation in the three form requests with 422 tests, and no migration. `EndpointResource`/`ProjectResource` are unchanged; `auth_type` just has one more value.
- Frontend: `AuthType` gains `'oauth2'`, plus `lib/oauth2.ts`, a token-fetch hook, the `/oauth2/callback` route, the editor, the Send/Workflow pre-flight, importer/exporter mapping and the masking key. The desktop build gains one IPC call and one child window type.
- Docs: README Feature Guide and the auth handbook page describe the type, both callback URLs and where the token is stored. `docs/backlog.md` § OAuth2 is removed in the commit that finishes C3.
- C2 ships the enum, config, editor, Client Credentials, Send and Workflow pre-flight, masking and Postman mapping. C3 adds Authorization Code + PKCE, the callback route and the desktop IPC.

## Open questions for confirmation

1. Token storage in the **personal override** (§6), instead of the backlog's session overrides.
2. **Client secrets as variable references only**, enforced server-side with a 422 (§4).
3. **Token requests are not recorded** in History (§7).
4. Workflows **fetch one Client Credentials token per run** in pre-flight, and **block** on a missing Authorization Code token (§3).
