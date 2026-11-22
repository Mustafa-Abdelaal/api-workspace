# ADR 039 — Auth Areas and Logins (switch role in one action)

**Status:** Accepted (decided by the user on 2026-10-26; see *Confirmation*). Promoted for `/batch-run`, including the destructive part of §10 (CLAUDE.md §1a item 2, approved).
**Date:** 2026-10-26
**Phase:** 8 (promoted from `docs/backlog.md` § AUTH-PROFILES)
**Amends:** ADR 005 (project Default Auth), ADR 016 (Login Token Automation per environment), ADR 026 §5 (where an OAuth2 token is written).
**Source:** `docs/backlog.md` § AUTH-PROFILES; the user's design answers of 2026-10-26 (`docs/product/feedback.md`).

---

## Context

A project has one **Default Auth** (`projects.default_auth_type` / `default_auth_config`) that every endpoint with `auth_type = inherit` uses, and one **Login Token Automation** per environment (`environment_auth_configs`, ADR 016): a login endpoint, a username and password (literals or `{{variables}}`), a token path, and the variable the token is written to (`token` by default).

That serves exactly one login at a time. The owner's real systems need more (2026-10-22):

1. **Two login worlds at once.** A multi-tenant API has tenant routes (tenant login) and landlord routes (landlord login). Today the landlord token is copied into a variable by hand and set on each landlord endpoint.
2. **One login, several roles.** Seller, buyer and admin share one login endpoint with different accounts. Switching role means editing the project auth every time.

The owner's words: *"changing the profile automatically calls the logic with this creds and gains the new auth profile token (and flag an error if that fails) so now I can immediately and freely switch between different application experiences on the fly!"*

## Decision

### 1. Two ideas: areas and logins (user, 2026-10-26)

- An **area** is a set of endpoints that share one kind of login, picked as **folders plus single endpoints** (for example *Tenant API*: Orders, Catalog, Cart; *Landlord API*: Tenants, Billing). Folders, so endpoints a sync push adds to a folder are covered with nobody setting them.
- A **login** belongs to one area: a name (*Seller*), an auth type and its config (any type that exists today: Bearer, Basic, API key, OAuth 2.0), and an optional login automation (ADR 016's fields).
- **Every area is always in effect, on its own endpoints.** That fixes case 1 with no switching.
- **Inside an area, one login is active at a time, per person.** That is case 2.
- Every project has exactly one **default area**, *Everything else*, covering every endpoint not in another area. It can't be deleted and has no target list.

**Which area governs an endpoint:** the endpoint's own target, else the nearest folder target walking up its folder ancestors, else the default area. A folder or an endpoint is a target of at most one area (unique per project). Deleting an area returns its targets to *Everything else*; deleting a folder or endpoint removes its target row.

**What an endpoint sends** is unchanged where it doesn't inherit: its own auth or **No Auth** still wins. `inherit` now resolves to *the viewer's active login in the endpoint's area* instead of the project's Default Auth. Folders still carry no auth.

### 2. One setup per login, values per environment (user, 2026-10-26)

A login is defined once per project, not per environment. What differs between environments (the account's email and password, a host) comes from `{{variables}}` — environment variables, project variables or the person's own overrides (ADR 036). Nothing new is stored per environment.

### 3. The active login is personal and remembered (owner preference 8, F18 precedent)

- `auth_login_selections` holds one row per person and area (`user_id`, `auth_area_id`, `auth_login_id`), like `environment_selections` (ADR 037 §1), so another browser or the desktop app starts on the same login. No row means the area's first login by position.
- Switching never changes a teammate's login.
- **Everyone on the project can switch and log in.** Creating, editing and deleting areas and logins needs edit rights (ADR 025, owner preference 9), enforced by the server like Default Auth today.

### 4. Tokens are per login, per person, per environment

- Each login has its own token variable (`token_variable_key`; default a slug of the name, `token_seller`; the migrated default login keeps `token`, so every existing `{{token}}` reference keeps working).
- A login's token is **always written to the logged-in person's own override for the active environment**, whatever their rights. Today an editor's refresh writes the shared environment variable, so one person's login changed what teammates send; with per-person roles that would leak one person's role into another's requests (owner preference 8). Existing shared `token` values are not removed: they stay as a fallback under the override, so nobody's next Send breaks.
- Because each login keeps its own token, switching back to a login whose token variable is filled is instant. Expiry isn't tracked (ADR 026, unchanged): a 401 triggers one fresh login and a retry, as today.

### 5. Switching logs in at once, and says when it fails

- Picking a login whose automation is set and whose token is empty for this environment logs in right away, through the client dispatcher like any Send (Phase 8 Guardrail 1).
- If that login fails (no token at the token path, a non-2xx, a network error), the person **stays on the previous login** and a message names the login, the status and the response's `message` field when it has one.
- An OAuth 2.0 login fetches its token on switch the same way; an Authorization Code login opens its sign-in window.

### 6. The switcher: top bar, beside the environment picker (user, 2026-10-26)

- A picker next to the environment picker shows the active login of the area that governs the endpoint in the active tab (else the first area with more than one login), labelled with its name (*Seller*).
- Its menu lists every area and its logins with a status for the active environment: **logged in** (token filled), **not logged in**, **failed** (last attempt this session), plus **Log in again** on the active one. This also gives a member without edit rights a way to log in now (it supersedes `UX-token-refresh-readonly`).
- The picker shows once the project has more than one login in total. A project with one login looks exactly as it does today.
- The command palette gets *Switch login: Buyer (Tenant API)* for each login (built in AUTH-AREAS-4 as one **Switch login** command that lists every login with its area, as **Switch environment** lists environments), and a keyboard shortcut cycles the logins of the current area, chosen on the same rules as the environment shortcut (owner preference 6: same on web and desktop, a key browsers don't reserve).
- Areas and logins are managed in **Project Settings → Auth**, which replaces today's Default Auth and Login Token Automation sections (the switcher's menu links there: *Manage logins…*). The endpoint's Auth tab says what **Inherit** means for it: *Inherits Tenant API · Seller*.

### 7. Workflows: "Run as" per step (user, 2026-10-26)

- `scenario_steps.auth_login_id` (nullable ULID FK, `nullOnDelete`, additive). Empty means "the runner's active login in the step's area", as a run behaves today.
- A step's **Run as** picker lists the logins of the step endpoint's area first, then the others; a custom-URL step lists all of them.
- Pre-flight logs in every login the run needs, once, before any thread fires (extending ADR 026's pre-flight), each to the runner's own override. A login that fails stops the run before it starts, naming the login.
- The step's stored run result records the login's name, so a run's view shows *Seller → Buyer → Admin*.
- As built (AUTH-AREAS-5): **Run as** applies only while the step's own Auth is **Inherit from Project** (any other auth is the step's own, and the client then saves no login). The picker shows once the project has more than one login, and a login that no longer exists reads as the active login. The run result stores `loginName` inside the run's `steps` JSON, and only when the project has more than one login and the login sends auth.

### 8. History says which login sent a request

`request_history_entries.auth_login_name` (nullable string, additive; a snapshot so it survives a renamed or deleted login) and the matching additive `RequestHistoryEntryResource` field. Shown on each History row, beside the sender that UX-history-no-sender (option A, user 2026-10-26) adds to new rows.

### 9. Storage

New tables (ULID keys, `after()` before `constrained()`):

| Table | Columns |
| :--- | :--- |
| `auth_areas` | `project_id`, `name`, `position`, `is_default` (one per project) |
| `auth_area_targets` | `auth_area_id`, `project_id`, `folder_id` (nullable), `endpoint_id` (nullable); exactly one of the two set; unique (`project_id`, `folder_id`) and (`project_id`, `endpoint_id`); cascade on folder, endpoint and area delete |
| `auth_logins` | `auth_area_id`, `name`, `position`, `auth_type`, `auth_config` (JSON, today's shape), and ADR 016's automation fields: `login_endpoint_id` (nullable, `nullOnDelete`), `login_endpoint_detached_from`, `token_path`, `username`, `password`, `username_field`, `password_field`, `token_variable_key` |
| `auth_login_selections` | `user_id`, `auth_area_id`, `auth_login_id`; unique (`user_id`, `auth_area_id`) |

A sync push that deletes a login endpoint switches that login's automation off with a warning, as ADR 037 §5 does today.

### 10. Migration of what exists (nothing changes for a project that adds nothing)

- Each project gets the default area *Everything else* with one login *Default*, built from its Default Auth and its Login Token Automation.
- Where environments have different automation values, the migration keeps one setup and turns each differing username or password into an environment variable (`login_username`, `login_password`, renamed with a suffix if the key is taken) that the login references, so every environment keeps logging in with its own account. If environments use **different login endpoints or token paths**, the one most environments use wins and the migration logs the project; the owner's projects are checked by a dry run before the migration runs on the dev database.
- **Old storage is deleted by the migration (user, 2026-10-26).** After copying, the migration drops `environment_auth_configs` and `projects.default_auth_type` / `default_auth_config`. Its `down()` recreates them and fills them back from each project's *Default* login (best effort: a username or password the migration turned into a variable comes back as that `{{variable}}` reference).
- **Dry run first.** The copy logic is also an artisan command, `postboy:migrate-auth-logins --dry-run`, that prints per project what it would create, which values become variables, and every project whose environments disagree on login endpoint or token path; it writes nothing. The slice runs it on the dev database before `migrate` and puts its summary in the commit's `Decisions:`. Deploying is the owner's call (CLAUDE.md §1a item 6): the run's final report tells them to run the dry run against production before deploying this commit.
- **The public API keeps its fields** (Rule 10): `ProjectResource.default_auth_type` / `default_auth_config` are computed from the *Default* login, and a project create or update that sends them writes the *Default* login. The `environments/{environment}/auth-config` endpoints are used only by Postboy's own frontend; they kept answering, reading from and writing to the *Default* login, until the owner approved their removal on 2026-11-14 (AUTH-CONFIG-LEGACY-REMOVE): both routes, their controller, resource, request and DTO are gone, and `PATCH auth-logins/{login}` on the Default login is the one way to write it.

### 11. Postman

Export: the collection's auth is the default area's first login; each folder that is an area target gets that area's first login as folder auth, which Postman supports. Import is unchanged: collection-root auth becomes the *Default* login. Logins aren't a Postman concept, so a round trip keeps one login per area.

## Consequences

- **Case 1 needs no switching**: tenant and landlord endpoints each send their own token, and a sync push's new endpoints in an area's folder are covered on arrival.
- **Case 2 is one action**: pick *Buyer* in the top bar; Postboy logs in or reuses Buyer's token; Seller's stays for switching back.
- **Behavior change people will notice:** an editor's login no longer updates the shared `{{token}}` for everyone. A teammate who relied on it logs in once with the shared test account's variables (automatic on their first Send, as today for members without edit rights).
- **Schema:** four new tables, one nullable FK on `scenario_steps`, one nullable column on `request_history_entries`, and the old login storage dropped (§10, approved by the user). **API:** additive only (Rule 10); the fields that read the dropped columns are computed from the *Default* login.
- **Slices** (for `batch-run`, in order):
  1. **AUTH-AREAS-1 Backend:** the tables, models, services, controllers, resources and policies for areas, targets, logins and selections; the migration of §10 with its dry-run command, the drop of the old storage and a `down()` that restores it; `ProjectResource`'s default-auth fields and the old auth-config endpoints served from the *Default* login; 4-tier tests. (L)
  2. **AUTH-AREAS-2 Settings:** Project Settings → Auth: areas with their folder/endpoint targets, each area's logins with today's auth editor and automation editor reused. (M–L)
  3. **AUTH-AREAS-3 Sending:** `inherit` resolves through area and active login; per-login token variable in the person's override; Send pre-flight and 401 retry per login; the Auth tab's *Inherits Tenant API · Seller*. (M)
  4. **AUTH-AREAS-4 Switcher:** top-bar picker with statuses, switch-logs-in with stay-on-failure, palette commands, shortcut. (M)
  5. **AUTH-AREAS-5 History and Workflows:** History's login name; a step's **Run as**, pre-flight per login, the run view's login per step. (M)
  6. Docs ship with each slice (Rule 11): handbook project-management §3a–3b, endpoints, Workflows, history; README; `features.md`.

## Confirmation

On **2026-10-26** the user decided, through `/product-owner`:

- **Structure (§1):** areas with logins, over a flat list of profiles whose grouping would be implicit.
- **Switcher (§6):** the top bar, beside the environment picker, over the Variables panel or each request's Auth tab.
- **Per environment (§2):** one setup per login, with per-environment values from variables, over a copy of every login per environment.
- **Workflows (§7):** **Run as** per step in this build, not later.
- **Tokens (§4):** always in the person's own override (*"Always personal"*), approving the behavior change in *Consequences*.
- **Old storage (§10):** deleted by the migration rather than kept as a backup, approving the destructive migration (CLAUDE.md §1a item 2). The dry-run command, the restoring `down()` and serving the public fields from the *Default* login are the agent's way of carrying that out safely under CLAUDE.md §1a.
- **History (§8):** also record the sender, with a Mine / Everyone filter (UX-history-no-sender option A; shipped 2026-10-29 as `request_history_entries.sent_by`, filter defaulting to Everyone).

Per-person selection, logging in on switch and staying on failure, everyone may switch while only editors manage, own auth or No Auth winning, and History recording the login come from the 2026-10-22 backlog entry and owner preferences 8 and 9. Table and column names, the target rule, migrating differing values into variables, the switcher's visibility rule and the Postman mapping are the agent's choices under CLAUDE.md §1a.
