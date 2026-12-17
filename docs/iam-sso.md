> **Read this first.** The build spec for **Login with iSupply** (`IAM-SSO-LOGIN` in `docs/backlog.md`). ⚑ Promoted by the owner on 2026-11-29, second in the queue after file upload bodies. Brought onto `main` from the team's docs PR 16894 (`docs/iam-sso-pkce-spec`, `f34b21c4`); the open questions in section 7 are answered just below, and those answers override the defaults in sections 3–6.

## Owner decisions (2026-11-29)

- **Unknown IAM user: create the account** (section 7 question 2). An Access Grant to Postboy in IAM is the invite: the first sign-in creates a non-admin user with the registration side effects (default team, official project), as decision 11 and section 4 describe. Overrides decision 6 and acceptance criterion 5.
- **Linked users lose password and raw-token login while SSO is on** (question 3), as decisions 9 and 10 say. Switching SSO off brings passwords back.
- **Revoked IAM access also ends the person's personal sync codes** (question 9). When IAM refuses a refresh, the person's personal sync codes (`pbu_`) are revoked with the Sanctum token. *Added 2026-12-17:* a daily job also tries one refresh for each code holder with no live session (ADR 040, decision 7); it never signs anyone out because IAM gave no usable answer, and it can't check a person with no stored session.
- **Decided by the product owner from precedent (technical, recorded for the maintainer):** a **confidential** IAM Client whose secret lives only in Postboy's server env, still with PKCE, so no IAM change blocks the build (question 1); `regenerateToken` moves the IAM link to the new token (question 4); check the `users.email` collation and use `lower()` if needed (question 5); an SSO-created user has no password and the Profile page shows no change-password form for them (question 7); a separate Electron partition `persist:iam` for the IAM window (question 8); the IAM base URL per environment is confirmed with the IAM admin when the Client is created (question 10). Scope (question 6): promoted into Phase 8, Auth track.

# Login with iSupply (isupply-iam SSO) for Postboy

**Status:** ⚑ Promoted 2026-11-29 (see *Owner decisions* above). Its decisions are accepted in `docs/decisions/040-login-with-isupply.md` (2026-12-07), which wins where this spec differs. Nothing here is built.
**Read:** 2026-11-26. Postboy code at `origin/main` `40a954f5`; isupply-iam at `0623a3e`. Citations are `repo:path:line`; `api-workspace` paths are from this repo's root.
**Adapted from:** the iSupply `iam-sso-client` contract (used by WMS, masterfile and others). That contract is a confidential client with a server session. Postboy is a React SPA and an Electron app on Sanctum bearer tokens, so the client type, the token handling and the end state differ. Where the contract still applies, it is kept.
**Goal:** a person with an Access Grant to a Postboy Application in IAM signs in with "Login with iSupply" on the web and on desktop, and ends up with an ordinary Sanctum token. Losing IAM access ends their Postboy session within about an hour.

## 1. What exists today

- Login is `POST /api/auth/login` with email and password, or with a raw token (`api-workspace:backend/app/Http/Controllers/AuthController.php:48`, `backend/app/Services/AuthService.php:52-62`). It issues a Sanctum token with a 365-day expiry (`backend/config/sanctum.php:50`), replacing an earlier token with the same device name (`AuthService.php:58`).
- The SPA keeps that token in `localStorage` via zustand persist (`frontend/src/lib/authStore.ts:23-36`) and sends it as a Bearer header (`frontend/src/lib/api.ts:50-52`). `apiFetch` has no 401 handling (`api.ts:56-64`); only `useMe` clears auth on a 401, and it runs on cold start with a 10-minute stale time (`frontend/src/features/auth/queries/useAuthMutations.ts:104-105`, `:118-124`).
- Registration is closed by default (`backend/app/Http/Controllers/AuthController.php:28`, `backend/config/app.php:138`); admins create accounts with a password (`backend/app/Services/AdminUserService.php:37-42`, `backend/app/DataTransferObjects/CreateAdminUserDTO.php:40`).
- Logout does not revoke the token (`AuthController.php:65-70`). The docblock above it says it does; the code is what runs.
- The browser and desktop already have an Authorization Code sign-in step built for ADR 026: `authorize(url, state)` returns a `code` (`frontend/src/lib/oauth2Authorize.ts:72`). The web opens a popup that lands on `/oauth2/callback` (`:9`, `:28-30`, `frontend/src/main.tsx:17-24`). Desktop asks the main process to open a window that catches the redirect to `http://127.0.0.1/oauth2/callback` (`oauth2Authorize.ts:16`, `:94`, `electron/main.js:205`, `:227-286`).

## 2. IAM side (what IAM supports, and what it does not)

**Application.** None exists for Postboy: the seeded list has eleven apps and no Postboy (`isupply-iam:database/seeders/ApplicationSeeder.php:10-22`). An IAM admin adds one (name `Postboy`, slug `postboy`) in IAM's Applications resource. Leave `requires_phone_number` off: Postboy users have no phone column, and the flag only makes IAM refuse grants to users without a phone (`isupply-iam:app/Models/Application.php:22`, `app/Services/BusinessServices/AccessGrantService.php:71`). Staff who may enter get an Access Grant to it.

**Public clients and PKCE.** Passport and the OAuth library support them: a client with no secret is public (`isupply-iam:vendor/laravel/passport/src/Client.php:220-223`), the token endpoint asks for a secret only from confidential clients (`vendor/league/oauth2-server/src/Grant/AbstractGrant.php:150-166`), and a public client must send a PKCE challenge (`vendor/league/oauth2-server/src/Grant/AuthCodeGrant.php:54`, `:338`). The `oauth_clients.secret` column is nullable (`vendor/laravel/passport/database/migrations/2016_06_01_000004_create_oauth_clients_table.php:18`).

**But IAM cannot create one today.** `ClientService::create` always generates and stores a secret (`isupply-iam:app/Services/CrudServices/ClientService.php:36-41`), and the Clients form has no public option (`app/Filament/Resources/Clients/Schemas/ClientForm.php:19-65`). So this feature depends on an isupply-iam change: a way to create a Client with no secret (for example a "Public (PKCE)" client kind that stores `secret = null`). That belongs in isupply-iam's own PR. Until it lands, see open question 1.

**Redirect URIs.** One Client per environment, linked to the Postboy Application, with two redirect URIs, both already what the code uses:
- Web: `<APP_ORIGIN>/oauth2/callback` (`oauth2Authorize.ts:28-30`).
- Desktop: `http://127.0.0.1/oauth2/callback` (`oauth2Authorize.ts:16`). The OAuth library ignores the port on a loopback redirect, so the desktop build can use any port (`vendor/league/oauth2-server/src/RedirectUriValidators/RedirectUriValidator.php:49-50`).
IAM validates each URI with Laravel's `url` rule (`isupply-iam:app/DataTransferObjects/Client/ClientDTO.php:71`); I did not run it against these values, so confirm both are accepted. A Client with redirect URIs gets the `authorization_code` and `refresh_token` grants (`ClientDTO.php:46-51`). Scope is `profile` only (`isupply-iam:app/Providers/AppServiceProvider.php:194-196`).

**Tokens and gate.** Access tokens last 1 hour, refresh tokens 30 days (`AppServiceProvider.php:192-193`). The refresh grant is gated by the same access check as sign-in and revokes the pair when access has ended (`isupply-iam:app/Services/Auth/SsoGatedRefreshTokenGrant.php:17-45`). The library rotates the refresh token on each use (`vendor/league/oauth2-server/src/Grant/RefreshTokenGrant.php:82`), so two parallel refreshes would break each other: Postboy refreshes under a lock. Userinfo is `GET /api/oauth/userinfo` returning `sub`, `name`, `email`, `phone_number`, `locale` (`isupply-iam:routes/api.php:11`, `app/Http/Controllers/OAuth/UserInfoController.php:17-23`).

**CORS blocks a browser-side exchange.** IAM keeps the framework's default CORS config, which covers only `api/*` paths (`isupply-iam:vendor/laravel/framework/config/cors.php:6`; IAM has no `config/cors.php` of its own). `/oauth/token` is not under `api/`, so the SPA cannot call it from the browser. This drives decision 1.

## 3. Decisions

1. **Postboy's backend exchanges the code; the client never holds IAM tokens.** The SPA or Electron renderer generates the PKCE verifier and `state`, builds the IAM authorize URL, and gets the `code` through the existing `authorize()` (so no change to `oauth2Authorize.ts` or `electron/main.js`; the main process only accepts the loopback URI it already registers, `main.js:239`). It then posts `code`, `code_verifier` and `redirect_uri` to a new `POST /api/auth/iam/exchange`. The backend calls IAM `/oauth/token` (public client, no secret), then userinfo, links the user, and returns the same body as login: `{user, token, access_token}` (`AuthController.php:38-42`). The IAM refresh token stays on the server, encrypted, never in `localStorage`.
2. **Sanctum stays the credential on every API call.** Nothing in the SPA's `apiFetch` or auth store changes shape. The IAM link is server-side, next to the token.
3. **Revocation by refresh, server-side.** New table `iam_sessions` (ULID key, per `CLAUDE.md` Rule 4): `personal_access_token_id` (FK, cascade on delete), `refresh_token` (encrypted), `refresh_due_at`. A middleware on the `auth:sanctum` group (`routes/api.php:55`) looks up the row for the request's token. When `refresh_due_at` has passed (about 50 minutes after the last refresh) it refreshes under a per-token lock, rereads the row inside the lock, stores the rotated token, and moves `refresh_due_at`. IAM answers 400 or 401: delete the Sanctum token (the row cascades) and answer 401. IAM unreachable, 5xx, 429 or a malformed answer: keep the session and retry on each request until 15 minutes past due, then treat as refused (the skill's grace rule). A token with no row (password or raw-token login) is left alone. The access token is not stored: Postboy never calls IAM with it after sign-in.
4. **The SPA must react to the 401.** Add one global 401 handler in `apiFetch` that clears auth and redirects to login, for any request, not only `useMe` (today `api.ts:56-64`). Without it, a revoked session shows broken screens until the next `useMe` run.
5. **Linking, sub first.** New nullable unique `users.iam_subject_id` (string 64). Find by `iam_subject_id`; otherwise match email case-insensitively and link only a row whose `iam_subject_id` is null; an email whose row is linked to another `sub` is refused and logged with both subs and the user id. Add the column to `User::$fillable` (`backend/app/Models/User.php:18-25`). The email column is unique (`backend/database/migrations/0001_01_01_000000_create_users_table.php:17`); whether MySQL's collation makes `=` case-insensitive here is unverified (open question 5).
6. **Unknown email: refused, not created** (default, see open question 2). It matches today's closed registration (`AuthController.php:28`). Postboy has no global role: only `is_admin` (`User.php:22`) and per-project roles `backend|frontend|qa` (`CreateAdminUserDTO.php:42`). The contract's "role-less user is refused" becomes "IAM let you in, but an admin has not created your Postboy account": an explicit refusal naming that. Inactive users do not exist here (no active flag in `users`), so that check is skipped.
7. **The app's own 2FA is skipped.** Postboy has none; IAM owns the second factor.
8. **Switch.** `IAM_SSO_ENABLED` (default false) and `IAM_BASE_URL`, `IAM_CLIENT_ID` set. Off: no button, and `/api/auth/iam/exchange` answers 404. Turning it off signs nobody out; live SSO sessions run until their next refused refresh. The backend `config` endpoint (`backend/app/Http/Controllers/ConfigController.php:15-20`) adds `iam_sso: {enabled, authorize_url, client_id}` (additive, Rule 10) so the SPA can show the button and build the URL. Config keys: `IAM_SSO_ENABLED`, `IAM_BASE_URL` (browser-facing), `IAM_INTERNAL_BASE_URL` (server-to-server, defaults to base), `IAM_CLIENT_ID`. No secret.
9. **Linked users lose password login while SSO is enabled** (contract rule; open question 3). `resolveUserFromCredentials` (`AuthService.php:69-80`) refuses a user with `iam_subject_id` after the password check, so a wrong password still gets the generic error. Unlinked users keep their password. Off again, linked users can use it: the switch is the fallback when IAM is down.
10. **Raw-token login (the IAM bypass).** Login by raw token (`AuthService.php:83-96`, `LoginRequest.php:23`, the Token tab on `frontend/src/pages/LoginPage.tsx:14`, `:57-66`, `:122-133`) matches the literal `personal_access_tokens.token` value and mints a fresh Sanctum token with no IAM check. For an SSO user that defeats revocation: a pasted token from before their access ended still signs in. So, while SSO is enabled: login by raw token refuses a token whose owner has an `iam_subject_id`, with the same message as decision 9. Unlinked users keep the Token tab. Also: `regenerateToken` (`AuthService.php:121-131`, `routes/api.php:61`) deletes every token and creates a new one, which would drop the `iam_sessions` row; it must move the row to the new token (or refuse for SSO sessions: open question 4). The Profile page shows the raw `access_token` (`frontend/src/pages/ProfilePage.tsx:272`); for an SSO token it should be hidden, since it is a login credential. Logout of an SSO session revokes the token and deletes its row (today's logout keeps the token, `AuthController.php:65-70`); it then sends the browser (the Electron app: the window or system browser that ran the IAM login) to IAM's `GET {IAM_BASE_URL}/oauth/logout?client_id=…&post_logout_redirect_uri=<the login page>` (isupply-iam PR 16961), so the next "Login with iSupply" asks for credentials again. The return URL must share an origin with the Client's redirect URI.
11. **Same side effects as registration on a first-login create** (only if open question 2 is answered "create"): default team membership and the official project (`AuthService.php:33-39`).
12. **No scripting or orchestration added.** The only new backend calls are to IAM, for Postboy's own sign-in. They are not the user-request dispatching the Phase 8 guardrail forbids (`CLAUDE.md` §1 Scope Boundary), but that is your call (open question 6).

## 4. `users` columns a first-login create would violate

Only matters if open question 2 is answered "create".
- `password` is NOT NULL (`create_users_table.php:19`): make it nullable, or store a random hash. If nullable, guard `Hash::check($password, $user->password)` at `AuthService.php:74` and `:108` against a null hash (`changePassword` for an SSO-only user has no current password: open question 7).
- `name` is NOT NULL (`:16`): take it from userinfo `name`, validated non-empty and at most 255, as `CreateAdminUserDTO` does (`:38`); a missing name refuses the login rather than failing the insert.
- `email` is NOT NULL and unique (`:17`): validate as the admin path does (`AdminUserService.php:58`).
- `iam_subject_id`: the new column (decision 5), not in `$fillable` today.
- Fine as is: `is_admin` defaults false (`2026_06_04_215143_add_is_admin_to_users_table.php:15`), `must_change_password` defaults false and `temp_password_encrypted` is nullable (`2026_07_22_120000_add_pending_activation_to_users_table.php:15-16`), `email_verified_at` is nullable (`:18` of the create migration).
- An SSO-created user is never `is_admin`; an admin promotes them in Postboy.

## 5. Acceptance criteria

1. With `IAM_SSO_ENABLED` off, no Login with iSupply button shows and `POST /api/auth/iam/exchange` answers 404, even with credentials set.
2. With it on, a person with an Access Grant who has an existing Postboy account (email match, unlinked) signs in on web and desktop, the row gets `iam_subject_id`, and the SPA receives `{user, token, access_token}` and works as after a password login.
3. A second sign-in finds the user by `sub` even when IAM reports a new email.
4. An email whose row is linked to a different `sub` is refused and logged; no token is issued.
5. An unknown email is refused with a message that says an admin must create the account (or, if open question 2 is "create", creates a non-admin user with every column valid).
6. A wrong `state` never reaches IAM; a denial from IAM (no Access Grant) shows IAM's reason; a failed exchange or unusable userinfo is a 422 login error and creates nothing.
7. The PKCE `code_verifier` is required and sent to IAM; a missing one is a 422.
8. The IAM refresh token is never in any response and never in `localStorage`; it is stored encrypted.
9. About an hour after sign-in, the next API call refreshes with IAM. If IAM refuses (access revoked), the Sanctum token is deleted, the call answers 401, and the SPA signs out and shows why, from any screen.
10. IAM unreachable keeps the session for up to 15 minutes past due, then signs out.
11. Parallel requests at the due time refresh once.
12. Password login and raw-token login by a linked user are refused while SSO is enabled, with the same message; unlinked users still sign in both ways; with the switch off, linked users sign in by password again.
13. `regenerateToken` on an SSO session keeps the session linked (or is refused, per open question 4).
14. Logout of an SSO session revokes the token, removes its row and ends the IAM session through `/oauth/logout`.
15. A password or raw-token session (no row) is untouched by the refresh middleware.
16. The Application exists in IAM, the public Client has both redirect URIs, and IAM's Clients form can create it (IAM PR merged first).
17. `docs/handbook` (user guide: signing in) and `README.md` feature guide describe the new button (Rule 11); an ADR records the decisions.

## 6. Test list

Backend (PHPUnit, `RefreshDatabase`, `Http::fake` for IAM; per Rule 8 each endpoint gets 2xx, 401 and 422 cases; the 404 cross-tenant tier does not apply to a guest endpoint, say so in the test file):
- Config: `iam_sso` absent or disabled when the switch is off; enabled shape when on.
- Exchange: 404 when off; success by `sub`; link by email ignoring case; email linked to another `sub` refused; unknown email refused; wrong or missing `state`/`code_verifier` is 422; IAM token error and userinfo error create nobody; userinfo missing `sub` or `email`; response never contains the refresh token; token name replaces an earlier same-name token and its row.
- Refresh middleware: due not reached means no IAM call; due refreshes and stores the rotated token; 400 and 401 delete the token and answer 401; connection error, 5xx and 429 keep the session inside the grace and refuse after it; no row is left alone; two parallel requests refresh once (lock).
- Linked-user refusals: password and raw token refused with the same message; wrong password gets the generic error; unlinked user unaffected; switch off lets the linked user in.
- `regenerateToken` keeps or refuses per the decision; logout deletes the row and token.
- Existing suites that must stay green: `backend/tests/Feature/Auth/AuthControllerTest.php`, `RegistrationDisabledTest.php`, `ProfileControllerTest.php`.
- If "create": first-login create with name, email and iam_subject_id only; fails cleanly (login error) on a missing name or a unique clash from a parallel first login.

Frontend (Vitest + MSW, per `docs/rules/testing.md`):
- Login page shows the button only when `/api/config` says enabled; click builds the authorize URL with `response_type=code`, `code_challenge` (S256), `state` and the right `redirect_uri` for web and for desktop (`window.electronAPI` set).
- A callback with another `state` is ignored; an IAM error shows its text; success stores the token as a password login does.
- `apiFetch` 401 clears auth and redirects from a non-`useMe` call.
- Profile hides the raw access token for an SSO session.

E2E (`e2e/release-gate`): none for the IAM redirect (it needs a live IAM). The suite signs in by password through the API (`e2e/release-gate/helpers/api-client.ts:138-139`): confirm it still passes with the switch off.

## 7. Open questions for the maintainer

1. **Public client or confidential?** A public client needs an isupply-iam change first (section 2). Because the backend does the exchange, a confidential Client whose secret lives only in Postboy's server env would work with IAM as it is today, still with PKCE, and no secret ever reaches the SPA or the desktop app. Which do you want? I wrote the spec for public, as asked.
2. **Unknown IAM user: refuse or create?** Default here is refuse (an admin creates the account first, as today). Auto-create gives a non-admin user with no project access; it also makes any Access Grant a Postboy sign-up.
3. **Linked users and password login.** Refuse while SSO is enabled (the contract)? Does anything you run (CI, scripts, e2e, anyone's saved password) depend on password login for accounts that would be linked?
4. **`regenerateToken` for SSO sessions.** Move the IAM link to the new token, or refuse because the SSO session is the credential?
5. **Email collation.** I did not check whether the `users.email` collation is case-insensitive in your MySQL; if not, the case-insensitive match needs `lower()`.
6. **Scope.** This adds backend calls to IAM and a new table in Phase 8. Do you want it promoted, and into which phase or track?
7. **Password change for an SSO-only user** (no password set): hide the form, or let them set one? Only matters if `password` becomes nullable.
8. **Electron window partition.** The desktop sign-in window uses the shared `persist:oauth2` partition (`electron/main.js:204`, `:255`), so IAM cookies would sit beside those of target-API sign-ins. Separate partition for IAM, or accept?
9. **Personal sync codes** (`pbu_`) act as a member and do not go through IAM (`backend/app/Http/Middleware/AuthenticateIntegration.php:26-33`). A person who loses IAM access keeps a working sync code until it is removed. Out of scope here; say if you want it closed.
10. **IAM base URL per environment.** I recorded that staging Clients live on the one production IAM, from the iSupply skill, not from code I read; confirm for Postboy.
