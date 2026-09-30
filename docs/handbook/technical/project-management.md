# Project Settings — Technical Deep-Dive

This is the "how it actually works" companion to the [Project Settings user guide](../user-guide/project-management.md). Concepts only — no function or class names — but precise about what's enforced where, and what's just UI convention.

> Prefer pictures? [Project Management — A Visual Walkthrough](../user-guide/visual-guide-project-management.md) covers the same flows with actual screenshots.

---

## The container model

A **Project** is the real top-level container. It's owned by exactly one user (the one who created it) and everyone else's access comes entirely through a membership record that pairs a user with a role, scoped to that one project. There is no "workspace" or "organization" layer above Project — a `Team` concept exists in the data model (every new user is silently auto-joined to a "default team" on registration) but nothing in the permission system, the UI, or any project's data actually reads from it. It's dead weight left over from an earlier design, not a real feature — don't design around it.

Listing "your projects" means exactly one thing server-side: every project where you have a membership record, including the ones you own. There's no separate "public projects" or "all projects" view for a regular user (Admins get their own separate site-wide list — that's a different, unrelated permission system).

Creating a project is a single atomic action that also seeds three related things: your ownership membership, a starter environment, and a set of default headers — so a brand-new project is never in a completely empty, unusable state.

Only the creator can delete a project. This check happens on the server, not just as a hidden button in the UI.

---

## Base URL resolution — a client-side string check, nothing more

Evaluated **entirely in the browser/desktop app, at the moment a request is built** — the server has no opinion on this at all, it just stores whatever string you typed as the project's Base URL, on the Project row itself (`base_url` column — there is no separate table or per-environment column for it).

The rule: does the stored Base URL string literally contain the token `{{baseUrl}}`?

- **Yes** → treat it as a template. Find that one placeholder, substitute in a `baseUrl` value from Session or Global scope (whichever wins the normal scope-priority check below), leave every other character as-is. Neither scope having one leaves the placeholder unresolved.
- **No** (or the Base URL is empty) → if Session or Global scope happens to define a `baseUrl` variable, that value replaces the whole Base URL outright. If neither does, the Base URL resolves to nothing and requests are built from a bare path.

Combining the resolved Base URL with an endpoint's own path is overlap-aware — if the endpoint's saved path already repeats a segment that's also the tail of the base (a common copy-paste mistake), the duplicate is collapsed instead of doubled up in the final URL.

**`baseUrl` is reserved at both Project and Environment scope** (2026-09-12) — there is exactly one project-level Base URL value (the `base_url` column on Project itself), not a second one that a Project- or Environment-scope variable could independently hold and silently diverge from. A different host per environment via this key is not a supported concept; the two fields (Project Settings' Base URL field and the Variables panel's pinned "Base URL" row) previously *looked* like independent values because the Environment-scope one genuinely was an independent override — that was the actual, repeated source of user confusion, and removing it (not just relabeling it) is what fixed it.

This is enforced, not just a UI convention: the client's project- and environment-variable read paths both filter any row named `baseUrl` out before it's ever turned into a variable scope (so a stale row left over from before this rule existed, or one created directly through the backend, stays permanently inert), and the write paths capable of creating such a row (a chain-rule extraction, "Use as variable", or the Variables panel's own general add/rename row) either redirect a `baseUrl` key to updating the Project's `base_url` field directly (which, like any Base URL change, requires edit rights on the server), or block the write outright with an explanation, depending on which UI surface it came from. From the user's point of view, editing "the Base URL variable" anywhere always means the same one field the Overview tab edits — never a second, competing value.

---

## The variable scope stack

Every `{{token}}` anywhere a request gets built — URL, headers, body, params, the Base URL itself — is resolved against five layers, checked in a fixed order, first match wins:

1. **Session** — held entirely in client-side, in-memory UI state. Never sent to the server, never persisted across a page reload. Exists purely as a scratch layer for the current working session (and, as it turns out, is reused as the mechanism a Workflow run uses to pass a value from one step to the next mid-run — see the Workflow technical guide).
2. **Your overrides** — a real server-side row (`variable_overrides`: project, user, key, value), owned by one user within one project. Every read and write is filtered to the requesting user, so another member of the same project — any role — gets a 404 for it, the same hide-existence pattern used for cross-tenant access elsewhere. Any project member can keep their own, including read-only roles, since it changes nothing anyone else sees. An override with an empty value is skipped during resolution, so a blank override falls through to the shared value instead of resolving to an empty string.
3. **Environment** — a real server-side row, tied to whichever Environment is currently marked active for that project. Only one environment can be active at a time.
4. **Project** — a real server-side row, shared across every environment under that project.
5. **Global** — a real server-side row (`global_variables`: user, key, value), owned by one user and visible to nobody else. Because it's on the account rather than in browser storage, it follows the user between the browser build and the desktop app and survives logout. A personal, catch-all default layer. Rows a browser still held in its old `localStorage` key are imported once into the account on the next workspace load, and the account's copy wins for any key that already exists there.

Writes follow the same order. Any write-back into Environment or Project scope (an extraction rule, a Workflow step's `extract` rule, **Use as variable**, Login Token Automation) for a key the user has an override for goes to that override instead of the shared row. Resolution reads the override first, so writing the shared row would be invisible to that user and would publish their value to everyone else.

An unresolved token (nothing in any of the five layers defines it) is deliberately left in place, verbatim, rather than being blanked out — so if you send a request with a typo'd variable name, you see the literal `{{typo}}` in the failed request rather than a silently empty string, which would be much harder to debug.

Default headers work the same way but are additive rather than layered — every project default header gets attached to a request automatically, and a request-specific header with the same name (compared case-insensitively) silently suppresses the default for that one request only. The case-insensitive matching isn't special-cased logic — it falls directly out of the database's default text collation treating differently-cased strings as equal, so `Content-Type` and `content-type` are already the same key as far as uniqueness and lookups are concerned, no extra normalization step required.

---

## The two "auth" features, mechanically

### Project Default Auth
Purely configuration data — an auth type plus a small JSON blob of settings — stored on the Project itself. It's applied at request-build time on the client: when an endpoint's own auth type is set to "inherit," the request-building logic substitutes in the project's stored type/config instead. Turning that into real request headers is a pure client-side operation:

- Bearer → an `Authorization: <scheme> <value>` header (scheme defaults to `Bearer`, overridable per config for APIs expecting `Token`/`ApiKey`/etc.), value resolved through the four-scope stack like any other `{{variable}}`.
- Basic → username and password are resolved the same way, then combined and base64-encoded (an *encoding*, not encryption — reversible by anyone, same as how HTTP Basic auth has always worked) into the `Authorization` header.
- API Key → whatever variable you pointed at, sent either as a header under whatever header name you configured (the default) or, for APIs that take the key as a query-string parameter instead, appended to the request URL under whatever param name you configured — the same variable/value resolution either way, just a different injection point.
- OAuth 2.0 → an `Authorization: <prefix> <token>` header, where the token is read from the configured token variable. Fetching the token is a separate step that runs *before* the request is built. Header building itself never makes a network call, so it stays the same instant, synchronous step for every auth type (ADR 026).

#### OAuth 2.0 token fetching
Two grants exist: Client Credentials and Authorization Code with PKCE. Either token request is a form-encoded `POST` to the token URL, always asking for JSON back. The client authenticates either with an HTTP Basic header (the RFC 6749 default; the client id and secret are form-encoded before they're joined) or with `client_id`/`client_secret` form fields. Like every request in Postboy, it's sent by the client. In the browser build, a public token URL goes through the same proxy relay as any other public request, and a localhost or private one is fetched directly. The server never builds or sends a token request.

A fetch happens when you Send and the token variable is empty in every scope, and, for Client Credentials only, once more after a `401` (one retry, never a loop). An Authorization Code `401` is shown as-is with **Get new token**, so a Send never reopens a sign-in on its own. A Workflow run fetches in its own pre-flight instead, once per run and never on a `401` (see the [Workflows technical guide](scenario-suite.md#pre-flight-blocking--a-dry-run-before-the-real-one)). A successful response's `access_token` is written to the user's own **variable override** for that project. That keeps it out of the shared Environment or Project variables, where a teammate would otherwise send requests as you, and out of the session layer, which is shared across projects and cleared on reload. A failure (no network, a non-2xx, a body that isn't JSON, no `access_token`) stops the Send and shows the provider's `error`/`error_description`. `expires_in` and `refresh_token` are ignored: an expired Client Credentials token is handled by the `401` retry, and an expired Authorization Code token by **Get new token**.

The token exchange itself is written to the endpoint's History as a separate entry marked `oauth2_token`, just before the request that needed it. Because History is shared, the exchange is masked first: the request's `Authorization` header and its `client_secret`, `code`, `code_verifier` and `refresh_token` fields, and the response's `access_token`, `refresh_token` and `id_token` (in place for a JSON or form-encoded body, the whole body otherwise). A fetch with no endpoint behind it, such as **Get new token** on Project Default Auth, goes to the browser-only journal unmasked, like every journal entry.

#### Authorization Code + PKCE sign-in
Before any window opens, the config is resolved and checked (auth URL, token URL, client id, no unresolved `{{variables}}`), so a sign-in never starts for a request that couldn't be redeemed. Each flow makes a 32-byte random `code_verifier` and `state` (`crypto.getRandomValues`), sends the S256 `code_challenge` on the authorize URL along with `response_type=code`, `client_id`, `redirect_uri` and `scope`, and keeps the verifier in memory for that one flow only. The code exchange then sends `grant_type=authorization_code`, `code`, `redirect_uri` and `code_verifier`, with the same client authentication as Client Credentials; with no secret, the client is public and sends `client_id` in the body.

- **Browser build.** The authorize URL opens in a popup. The redirect lands on `/oauth2/callback`, which `main.tsx` handles before the app boots: it posts `{ state, code }` or `{ state, error }` on a `BroadcastChannel` named `postboy-oauth2` and closes the popup. The waiting flow accepts only a message whose `state` matches its own. `BroadcastChannel` rather than `window.opener`: a provider that sends `Cross-Origin-Opener-Policy` cuts the opener link. For the same reason `popup.closed` can't be trusted, so a wait ends on the callback, on **Cancel sign-in**, or after 10 minutes. The host must serve `index.html` for `/oauth2/callback` (the Vercel catch-all rewrite does).
- **Desktop build.** The app loads from `file://`, so the redirect URI is the loopback `http://127.0.0.1/oauth2/callback` (RFC 8252 §7.3). The renderer calls `window.electronAPI.oauth2Authorize`; the main process opens a sandboxed child window with no preload in its own `persist:oauth2` session partition, watches `will-redirect`/`will-navigate` for the redirect URI, cancels that navigation before it's made and returns its `code`/`state`/`error`. Nothing listens on the loopback address. Closing the window returns a cancellation; a second flow closes a window still open.

One flow runs at a time: starting another cancels the one still waiting. Workflow runs never start a sign-in (see the Workflows technical guide).

If a request already has an explicit `Authorization` header set by hand, none of this auth-injection logic runs at all — an explicit header always wins silently.

Changing the Project's own type/config is checked on the server against edit rights, the same as any other content-authoring operation (see Roles below) — not only hidden in the interface.

#### Bulk endpoint auth reassignment
A separate, one-shot server operation retargets many endpoints' auth at once instead of requiring one edit per endpoint: given a project, a list of endpoint ids, and a target auth type/config, it writes every named endpoint's own `auth_type`/`auth_config` in a single transaction. It's the same plain field-level update "editing an Endpoint" already performs, just looped server-side across a batch instead of one endpoint per client request — no new validation or auth-resolution concept, just fewer round trips. This is genuinely restricted to members with edit rights, the same as any other endpoint-authoring operation (see Roles below).

### Login Token Automation
This is a small, self-contained request/response cycle that reuses the exact same request-dispatch mechanism as any manually-sent request (see the Endpoints technical guide for what "dispatch" means and the direct-vs-proxy split — it applies here identically). Concretely, clicking "Refresh Token":

1. Builds a request from scratch using the chosen Login Endpoint's method and resolved path, and the username/password typed into this specific form (not whatever body that endpoint would normally send — those are two independent things that happen to point at the same endpoint), sent as a JSON body keyed by the configured Username/Password **field names** — defaulting to `username`/`password`, but editable per environment for login endpoints that expect something else (`email`, `name`, `identifier`, etc.). The project's default headers are attached the same way they are on any other request (see above), so a project-wide header like an API gateway key reaches the login call too — the request-specific `Content-Type: application/json`/`Accept: application/json` this step always sends still wins over a same-named default.
2. Sends it.
3. Reads the JSON response body and walks down the configured path (a dot-separated pointer like `data.access_token`) to find the token value. The path has to land on a primitive — a path that stops on an object or an array counts as "not found," rather than saving a stringified object as if it were a token.
4. Writes that value into the *Environment* scope's variable store, under whatever key you configured (default `token`, which is also the variable Bearer auth falls back to for an endpoint carrying no token of its own — the two defaults are deliberately the same name so the features compose) — a normal update-or-create, so it either creates a new environment variable or overwrites the existing one. The configured key is treated as a variable *name*: a `{{token}}`-style value left over from the field's autocomplete is unwrapped to `token` before the write. The write goes to the user's own override for that key instead in two cases: when the username or password template references a key the user has overridden (the login was made with their personal credentials, so the token belongs to their personal account and must not reach the shared environment variable), or when they've already overridden the token key itself (see the variable scope stack above).

Two things besides a manual click trigger this exact same cycle: the single-request Run view (see the Endpoints technical guide's frontend-architecture section) calls it before sending, if the auth about to be used needs a token variable that's currently empty — and once more, after a response comes back `401`, retrying the original request exactly once with the freshly-written token before giving up and surfacing the error. Both are scoped to the Run view only; a Workflow step never triggers this on its own, since a Workflow can fire many requests concurrently and racing several simultaneous refreshes against the same environment variable was judged not worth the added complexity for what Workflows are for.

Like Project Default Auth above, this is restricted server-side to members with edit rights — see the Roles section below.

Every failure mode along the way — no login endpoint chosen, no path configured, the login call itself failing, a non-JSON response, or the path not matching anything in the response — surfaces its own specific message rather than a generic error.

---

## Members, invites, and the provisioned-account flow

Adding a member always goes through one server-side operation, and that operation always requires the acting user to be the project's Owner — checked server-side, not just hidden in the UI. Two shapes of input lead to two different outcomes inside that same operation:

- **Pointing at an existing user** → a membership row is created linking that existing account to the project with the chosen role. No account-level changes happen.
- **Supplying a brand-new email with no matching account** → a genuinely new user account is created in the same transaction as the membership row. This new account gets:
  - a randomly generated password (never shown to anyone as-is),
  - a flag marking that they must change their password on first login,
  - that same random password stored a *second* time in an explicitly reversible, encrypted form — separate from the normal password field (which is hashed one-way, as usual, and used for actual login checks). The encrypted copy exists solely so the literal temporary password can be emailed to the new member and retrieved by the inviting Owner later; it's decrypted on the fly only when the Owner themselves requests the member list, and once when the invite email is sent, and is never included in the API response to anyone who isn't that project's Owner.

Once that transaction has committed, the new member is emailed the temporary password and a sign-in link (`FRONTEND_URL` + `/login`). The mail is sent after the HTTP response has gone out (Laravel's `defer`), so adding a member never waits on the mail server and needs no queue worker. A send failure is logged as a warning and changes nothing else: the member and the account stay, and the Owner's reveal-and-copy remains the fallback. Adding an existing account sends no email. Names and the password appear exactly as typed in the email, with no Markdown formatting applied.

The first successful login with a temporary password is intercepted client-side by the "must change password" flag and redirected to a forced password-reset screen before the rest of the app becomes reachable. Completing that screen clears the flag and wipes the encrypted temp-password copy — it's a one-time-use artifact, not something that lingers.

Removing a still-pending (never-logged-in) member doesn't just remove the membership — if that was their only project membership anywhere, the placeholder account itself is deleted too, so cancelling an invite doesn't leave an orphaned, unusable account behind. An account that has actually logged in is never deleted this way, no matter how many memberships get removed — only the membership row goes.

### Roles: what's genuinely enforced, precisely

The role system has exactly four values, and they are **domain labels, not a permission tier ladder** (they're not Admin/Editor/Viewer-shaped) — but don't mistake that for "roles are cosmetic." Two separate, genuinely-enforced server-side boundaries exist, plus one deliberate exception:

- **Owner vs. everyone else**, for membership and project lifecycle: creating members, changing a member's role, removing a member, and deleting the project all check "is the acting user this project's creator" before doing anything, independent of the UI. The Owner role itself can never be reassigned or given up through this system — a project has exactly one owner for its entire lifetime, its creator.
- **Edit rights, for almost everything that authors project content.** One shared check is called consistently across the service layer for: Folders, Endpoints, Resources, Fields, Request DTOs, Environments, Environment Variables, Project Variables, Project Default Headers, Login Token Automation, and the Project's Base URL and Default Auth — every create/update/delete operation on all of these requires the acting member to have edit rights, checked on the server, not just hidden in the interface. Owner and Backend have edit rights by default, Frontend and QA don't; a per-member override stored on the membership wins over that default, and only the Owner can set it (the Owner itself always has edit rights). A member without edit rights calling one of these operations directly (bypassing the UI entirely) is rejected exactly the same as a non-member would be. In practice, such members can *view* a project's endpoints, contracts, and environments, but cannot *create or modify* any of them — a real read-only tier for this content, not a cosmetic label.
- **The Project's own update splits by field.** Name and Description are checked against "is the acting user this project's Owner"; Base URL and Project Default Auth's type/config are project content, so they need edit rights (the same check as the bullet above). Either check failing looks exactly like a non-member's request. **Workflows (Scenario Suites) and saved Examples are a deliberate exception** — creating, editing, and running a Workflow, and saving/replaying an Example, have no role restriction at all; any project member can do these regardless of role. Whether that's intentional (Workflows/Examples are considered lower-risk, exploratory actions) or simply not yet extended to match the rest of the authoring surface isn't something this document can determine — just know it's the actual current behavior.

So: if you're deciding whether edit rights meaningfully restrict what someone can do, the honest answer is "yes, for most of the content-authoring surface" — Frontend and QA members lack them by default, and the owner grants or revokes them per member from the Members tab's **Can edit** checkbox — with the Workflows/Examples exception above being the parts to keep in mind.

### Integrations (Source Sync credentials)

`project_integrations` rows (ADR 027) hold a project's Source Sync credentials: a globally unique `key` (`^[a-z0-9][a-z0-9-]{1,62}$`) and a token issued as `pbi_` + 40 random alphanumerics. Only its SHA-256 (`token_hash`) and last four characters are stored; the plain token is held only in memory on the just-issued record and appears in the create (`POST /api/projects/{project}/integrations`) and `POST /api/integrations/{id}/rotate-token` responses, never in the list. Create, rotate and delete (`DELETE /api/integrations/{id}`) check "is the acting user this project's creator" server-side — anyone else gets a 404, the same as the member endpoints — because a token will write contracts with no member check, so issuing one is equivalent to granting edit rights. Listing (`GET /api/projects/{project}/integrations`) is open to every member. A key taken by any project is a 422 (`This key is already in use.`), and so is a second integration in one project (`errors.project`: `This project already has an integration.`, ADR 028 §1 — a push is the whole document for its project, so a second integration would mark the first one's endpoints removed). Both have a unique index behind them (`key`, `project_id`), so a concurrent duplicate gets the same 422; the Integrations tab hides **Add integration** once one exists. The ingest route (`PUT /api/integrations/{key}/sync`) that the token authenticates is later Track F work.

---

## Frontend architecture for this module

- **Server state** (the project list, member list, default headers, environment auth config) is entirely handled by the app's server-state cache layer — fetched, cached, and invalidated automatically after any change, never hand-copied into local component state as a source of truth.
- **UI/session state** (which environment is currently active, which project is currently selected, session-scope variable overrides) lives in a separate, purely client-side store — because none of it is genuinely "data from the server." Global variables and personal overrides used to live there too; they're now server state (per-user rows), fetched and cached like any other server data.
- **In-progress form edits** (typing a new project name before hitting Save, filling out the invite form) live in plain local component state, seeded from the current server-confirmed value and reset whenever you switch to looking at a different project — so an unsaved edit in one project's Overview tab never bleeds into another project's form when you navigate away and back.
- **Role-based UI gating** is computed from a "what's my role on this specific project" value that's delivered as part of the project data itself, so the interface never needs a separate round-trip just to figure out what buttons to show you.
- **The invite search box** is a debounced live search against existing accounts; if nothing matches and what you typed looks like a valid email address, the "provision a new account" panel appears automatically. That's an interface heuristic, not a dedicated "does this email exist" check against the server — it's inferred from the search coming back empty.
