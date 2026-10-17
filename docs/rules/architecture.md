# Architecture Rules

## Full Domain Model (Phase 4 Target State)

```text
User
 └── Project (Owned by User — created_by; members via project_members)
      ├── ProjectMember (pivot — user_id, role: owner|backend|frontend|qa)
      ├── ProjectDefaultHeader (ordered key-value rows; seeded with Content-Type + Accept on create)
      ├── Resource (Owned by Project — supports self-referential single inheritance)
      │    └── Field (polymorphic — fieldable_type = Resource | RequestDTO | Endpoint)
      ├── Folder (Owned by Project — max 20 levels deep, cycles rejected server-side)
      │    └── Folder (Sub-folder — parent_id points to parent Folder)
      └── Endpoint (Owned by Project — optional folder_id)
           ├── RequestDTO (1:1 with Endpoint)
           │    └── Field (polymorphic — fieldable_type = RequestDTO)
           ├── ResponseResource Reference (soft-linked via resource_id → Project Resource; response_shape/response_wrapped say how it is returned, ADR 030)
           ├── Response extra fields (Field, fieldable_type = Endpoint — keys returned beside the resource)
           └── EndpointExample (multiple per Endpoint — named request/response snapshots)
```

Phase 1 delivered:

* User
* Project
* Resource
* Endpoint
* RequestDTO
* Field

Phase 3 adds:

* Folder
* EndpointExample
* Teams
* ProjectMember

Phase 4 adds:

* ProjectDefaultHeader
* `projects.base_url`, `projects.default_auth_type`, `projects.default_auth_config`
* `endpoints.auth_type`, `endpoints.auth_config` (replaces `auth_required`)

---

# Runtime Execution Philosophy

API requests execute directly from the client.

```text
Client App → External API       ✅
Client App → Laravel → API      ❌
```

Why:

* Accurate runtime behavior
* Zero backend relay overhead
* Local/VPN/private network access
* Deterministic concurrency behavior

**Narrow exception (Phase 5.8 — `ProxyController`/`ProxyService`):** The browser
build has no CORS escape hatch — unlike the desktop build, it cannot bypass a
target API's CORS policy from inside the renderer. `POST /api/proxy/dispatch`
opaquely relays one outbound request server-side (mirroring how Postman's own
web client works) so the browser build isn't limited to whatever APIs happen
to allow `localhost:5174` as an origin. This does not reopen the door to
runtime relaying generally: the endpoint is a single opaque byte-relay (no
response parsing, no domain modeling, no caching), gated by SSRF guardrails
(`docs/phase-5.8.md` §1b), and the desktop build still uses the direct path
via its own CORS passthrough (`docs/rules/architecture.md` still applies
there without exception). Do not generalize this into other backend-mediated
runtime features.

---

# Response Shape Philosophy

Resources model semantic contracts, not storage.

```text
UserResource  → users table
BuyerResource → users table
AdminResource → users table
```

Rules:

* Never mechanically mirror DB schemas
* Never leak internal FK structures
* Single inheritance only
* Max inheritance depth = 1

Allowed:

```text
BuyerResource extends UserResource
```

Forbidden:

```text
SpecialBuyerResource extends BuyerResource
```

No traits/interfaces/mixins at contract level.

---

# Domain Entity Rules

## Request DTO Cardinality

* Exactly one RequestDTO per endpoint
* No DTO negotiation/version arrays
* No multi-content-type negotiation systems

## Resource Ownership

* Resources belong to Projects
* Endpoints reference Resources
* Prevent duplicate schema structures

## Field Topology

* No recursive field trees
* Flat fields only
* Nested object references deferred to Phase 3+

---

# Ownership & Membership

## Current State

Projects are owned via `projects.created_by` and accessed via `project_members`.

Authorization is scoped through membership (`whereHas('members', fn ($q) => $q->where('user_id', $user->id))`). The owner is always the `created_by` user and holds `ProjectRole::Owner` in `project_members`. All other roles are assigned by the owner.

`ProjectResource` includes `my_role` (the authenticated user's role in that project), `my_can_edit` (their effective edit right) and `member_count`. These are resolved from the eager-loaded `members` relation — no extra queries.

`ProjectRole` enum values: `owner` · `backend` · `frontend` · `qa`.

Edit rights (ADR 025) — the one definition is `ProjectMember::canEdit()`: the `owner` always edits; anyone else follows `project_members.edit_override` when set, else `ProjectRole::editsByDefault()` (`owner`/`backend` → yes, `frontend`/`qa` → no). Only the project owner sets the override (`PATCH /api/members/{member}` `can_edit`); the server stores it only while it differs from the role default.
- **Edit right** — write access to endpoints, folders, contracts (DTOs/Resources/Fields), environments (variables, Login Token Automation), project variables, `project_default_headers`, and the project's `base_url`/`default_auth_type`/`default_auth_config`.
- **Owner only** — the project's `name`/`description`, membership management (roles and edit overrides), and project deletion.
- **Any member** — execute requests, view/copy/inspect responses, create/update endpoint examples, Workflows and their runs, request history, personal variable overrides, switch the active environment. Members without the edit right cannot mutate the edit-gated content above — including via the one-click "Generate from body"/"Save as Resource" inference actions, which call the same gated create endpoints as manual authoring.

Every edit-gated service (`EndpointService`, `FolderService`, `ResourceService`, `RequestDTOService`, `FieldService`, `EnvironmentService`, `EnvironmentVariableService`, `EnvironmentAuthConfigService`, `ProjectVariableService`, `ProjectDefaultHeaderService`, and `ProjectService::update` for `base_url`/`default_auth_*`) calls `ProjectMemberService::assertCanEdit($project, $user)` before mutating — never an inline role list. A denied attempt gets `ModelNotFoundException` (404), matching the hide-existence pattern. `EndpointExampleService` and `EnvironmentService::activate()` are intentionally ungated (activation writes only the caller's own `environment_selections` row, ADR 037 §1). The one exception with no user at all is the Source Sync push with the **project code** (ADR 027 §3): it authenticates as a project integration and writes through integration-path service methods that take a `ProjectIntegration` instead of a `User` and skip `assertCanEdit` — the owner creating the integration is the grant. A push with a **personal code** (ADR 037 §2) is not that exception: it acts as the code's member and `ProjectService::lockForPersonalCode` re-runs `assertCanEdit` for them at push time (403 on the push route, since the code already identified who is pushing). Integrations themselves are owner-managed (create, rotate token, delete) and visible to every member. Personal codes are generated, rotated and revoked by their own member (generate and rotate need the edit right); the owner lists every member's code (never the secret) and may revoke any.

---

# Contract Stability Rules

* Prefer additive changes
* Avoid breaking renames/removals
* Field meaning must remain stable
* Nullability changes are breaking
* Enum semantics must remain stable

---

# Persistence Philosophy

## ULID Only

All PKs/FKs use ULIDs.

Forbidden:

* auto increments
* UUIDs

See `docs/rules/laravel-12.md` for `BaseULIDModel` and `HasUlids` implementation details.

---

# Database Philosophy

* Optimize for readability
* Avoid premature normalization
* Polymorphism requires explicit justification

````