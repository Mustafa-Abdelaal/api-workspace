# Auth & Accounts — Technical Deep-Dive

Companion to the [Auth & Accounts user guide](../user-guide/auth-accounts.md). Concepts only.

---

## Registration: a global switch, not per-project

Whether self-registration is allowed at all is controlled by a single global configuration flag, off by default. When it's off, the registration endpoint refuses every request outright with a plain "closed" response, before it even looks at the submitted form — there's no partial or per-project registration mode. When it's on, the only requirements are a name, a unique email, and a password of at least 8 characters (confirmed by typing it twice) — there is no email-verification step anywhere in the system; a successful registration logs you in immediately.

---

## Two login paths, one endpoint

Both login methods hit the same operation, and which one runs is decided purely by which fields you submitted — a device name is optional either way (it's the human-readable label your session gets, useful for the "Regenerate token" behavior described below; a login without one, such as a project's Default login, which sends only a username and password, gets the device `postboy-login`, `LoginDTO::DEFAULT_DEVICE_NAME`; the official Postboy API project's Default login is the exception, since it sends a `device_name` extra field, `postboy-api-project`):

### Email + password
The standard path: look up the account by email, and check the submitted password against the account's stored password hash. A wrong email or wrong password produces the exact same generic "credentials are incorrect" message — deliberately not revealing which of the two was wrong, a standard precaution against confirming whether a given email has an account at all.

### Raw access-token string
Instead of email/password, you can submit a `token` field containing a **literal personal access token string** — the exact value you'd find sitting in the token storage table, copied and pasted as-is. This is matched with a **plain, unhashed equality comparison** against the stored value — deliberately bypassing the framework's normal token-verification path, which would otherwise hash whatever you submit before comparing it against a hashed value in storage. The code carries an explicit comment marking this as intentional: it exists specifically so a token can be copied straight out of the database (during development or test-fixture seeding, for example) and pasted directly into the login form to authenticate as that account, without ever touching a password.

Worth being precise about what this means in practice: **anyone who can read a row out of the access-token table can log in as that account**, with no password involved at all. That's a deliberate developer/QA convenience for this tool, not a production-grade credential exchange — treat it accordingly, and don't treat a copyable token value as something safe to leave lying around.

You don't actually need direct database access to get this value: the **Access Token** section of your own [Profile](../user-guide/auth-accounts.md#your-profile) shows it verbatim — the client is handed this exact stored value (separately from the normal bearer credential used for authenticated API calls) at register/login/regenerate time specifically so the profile page never has to show a mutated or re-derived string.

Either path finishes the same way: any existing session under the same device name is deleted first (so logging in again under the same device name replaces that session rather than piling up a second one). The web and desktop clients send `Web Browser · <id>`, where `<id>` is a random 8-character id each client generates once and keeps in local storage, so every browser profile and the desktop app have their own device name and stay signed in side by side; clearing site data gives that client a new id, and its old token simply expires. A fresh token is issued with a long default expiration (roughly a year, configurable).

---

## Attempt limits

Login allows 10 attempts a minute per account and client address, and 120 a minute per address (the only limit on an access-token login). Both parts matter: coworkers share an office address, and a limit on the account alone would let anyone lock a member out. The account is looked up with the login's own query (`AuthService::accountIdForEmail`), because the database ignores case, accents and invisible characters in an email; an email with no account counts by its lowercased text. Every attempt counts, successful ones too. A login email longer than 255 characters is refused with a 422, as on registration. Register and iSupply exchange allow 60 a minute per address. Over a limit the answer is 429 with `Retry-After`. Limits use the connecting address; `X-Forwarded-For` is not trusted.

---

## Login with iSupply (ADR 040)

A third way in, separate from the endpoint above. It exists only when `IAM_SSO_ENABLED` is on and the IAM base URL, client id and client secret are all set. `GET /api/config` then carries an `iam_sso` block (`enabled`, `authorize_url`, `client_id`, never the secret); otherwise `POST /api/auth/iam/exchange` answers 404.

- **Flow.** The client runs an authorization-code flow with PKCE (the same popup and desktop window as OAuth 2.0 request auth) and posts the code to the server. `IamSignInService` exchanges it as a confidential client, reads `userinfo`, and issues an ordinary session token. IAM's tokens never reach the client. The desktop window keeps IAM's cookies in their own `persist:iam` partition.
- **Which account.** By IAM `sub` (`users.iam_subject_id`) first, then by email ignoring case onto an account with no `sub`, otherwise a new one with the default team and official project. An email already linked to another `sub`, or differing only by an accent, is refused.
- **No password.** `users.password` is nullable. Password login treats a missing password as wrong credentials, and `has_password` on the user tells Profile to hide Change Password. Linking an invited account that never signed in removes its temporary password.
- **Other ways in.** While the switch is on, password and access-token login refuse a linked account. The check runs after the credential check, so a wrong password gets the usual answer. The 422 is on `email` or `token`, matching the tab.
- **Revocation.** `iam_sessions` ties the encrypted IAM refresh token to one session token. The `RefreshIamSession` middleware on the signed-in routes refreshes it once it is 50 minutes old, under a per-token lock, rereading the row inside the lock because IAM rotates refresh tokens. A 400 or 401 from IAM (except `invalid_client`) ends the session. If the stored token is under 30 days old that counts as refused (`reason: iam_session_ended`) and deletes the person's personal sync codes; 30 days or older counts as expired (`iam_session_expired`) and keeps them. This refines decision 3 of `docs/iam-sso.md`. Any other failure, or a lock that can't be taken, leaves 15 minutes of grace, then ends the session (`iam_unavailable`, codes kept). The middleware only runs on the person's own requests, so a daily scheduled command, `iam:recheck-sync-codes` (`IamSessionService::recheckIdleSyncCodeHolders`), covers people who hold personal sync codes and don't come back. It makes one refresh per person, on their most recently updated session, under the same lock, with the same refused and expired outcomes. It skips anyone with a session whose refresh isn't due yet, and it never ends a session on any other failure: an idle session is always past the grace, so one IAM outage would sign everyone out. A person with codes but no stored session is not checked and keeps them. A code holder's kept-fresh session therefore no longer expires after 30 days.
- **Switching it off.** Existing iSupply sessions are still checked, so keep `IAM_BASE_URL` and `IAM_CLIENT_SECRET` set, or they end after the grace.
- **Logout and regenerate.** For an iSupply session `POST /api/auth/logout` revokes the token and answers 200 with `iam_logout_url`; every other session still gets 204. The client adds `post_logout_redirect_uri` (`<origin>/login`, or the loopback URI on desktop) and opens it. Regenerate moves the `iam_sessions` row to the new token without resetting its age. Profile shows **Sign out other devices** in place of the raw token.

---

## Session persistence and validation

The client keeps the current token and user object in a small, persisted, purely client-side store — not part of the server-data cache layer, since it's genuinely local session state, not something fetched from an API in the usual sense. On a cold app start, a lightweight "who am I" check silently re-validates the stored token against the server once the persisted store has finished loading; a failure clears the local session (which is what actually triggers a redirect to the login screen), a success refreshes the cached user details. This check is deliberately infrequent — it's not re-run on every navigation, just periodically, to avoid hammering the server for something that rarely changes. Between those checks, one 401 handler in the client's API wrapper signs the user out from any screen and shows the server's message (iSupply endings send their own, except a session ended by the daily recheck: its token is already deleted, so the next request gets a plain 401 and the person reads "Your session expired. Sign in again.").

Route access is gated by two complementary guards: one that redirects an unauthenticated visitor away from anything requiring a session, and a mirror-image one that redirects an already-authenticated user away from the login/register screens themselves (so you can't "log in" again while already logged in).

**Logging out** of a password or access-token session does not revoke the token server-side at all (an iSupply session differs, see above) — it only clears local session state, cached data, and open-tab state on this client. This is deliberate: the access token is a reusable login credential (see the raw access-token login path above), not a one-time session, so revoking it on every logout would make that login path pointless — you'd have to fetch a fresh token every time before you could log back in with it. Because nothing server-side needs to succeed, logging out always clears the local session even if the network request itself fails. Two things deliberately stay in this browser's `localStorage`, keyed by user id: each person's unsaved endpoint drafts (`postboy:tab-drafts:<userId>`, with Auth-tab values and secret-looking values blanked) and their last selected project (`postboy:last-project:<userId>`). Only the same account gets them back at its next sign-in, so nothing from one person's session leaks into the next person's if they share a machine. The only way to actually invalidate a token is **Regenerate token** (below), or deleting it directly.

**Regenerating your token** is more aggressive than logging out: it deletes every session token you currently have, everywhere, and issues exactly one new one, under the same device-name label the request came from. There's no separate refresh-token rotation mechanism — a token is simply valid until it expires or you explicitly regenerate it.

---

## The provisioned-account password mechanism

This is the same mechanism described in the [Project Settings technical guide](project-management.md#members-invites-and-the-provisioned-account-flow) — when a project Owner invites someone by email who has no existing account, a new account is created with a random password, a "must change password" flag, and that same random password stored a second time in a reversible, encrypted form solely so it can be emailed to the new member and retrieved by the inviting Owner. On that account's first successful login, the "must change password" flag is what redirects the client straight to a forced password-set screen instead of the rest of the app. Completing that screen is a normal password-change operation that also clears the flag and wipes the encrypted temporary-password copy — after that point, it's an entirely ordinary account with no trace of the provisioning step left behind.

---

## Admin-created accounts

A site admin creating an account directly (see the [Admin guide](admin.md)) is a third, separate path — the admin sets a real password directly at creation time (not a generated temporary one), and there's no "must change password" flag involved. It's a plain, immediately-usable account from the start. Optionally, the same operation can add the new account straight into a chosen project with a chosen role in the same step, skipping the normal invite flow entirely.
