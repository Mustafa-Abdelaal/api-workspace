# Architecture Rules

## Full Domain Model (Phase 3 Target State)

```text
User
 └── Project (Owned by User — created_by)
      ├── Resource (Owned by Project — supports self-referential single inheritance)
      │    └── Field (polymorphic — fieldable_type = Resource)
      ├── Folder (Owned by Project — max 2 levels deep)
      │    └── Folder (Sub-folder — parent_id points to parent Folder)
      └── Endpoint (Owned by Project — optional folder_id)
           ├── RequestDTO (1:1 with Endpoint)
           │    └── Field (polymorphic — fieldable_type = RequestDTO)
           ├── ResponseResource Reference (soft-linked via resource_id → Project Resource)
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

## Folder Rules

* Display-only grouping
* No inherited behavior
* Max depth = 2 levels
* Enforced in service layer
* Endpoint `folder_id` nullable
* Folder deletion never deletes endpoints

## Endpoint Examples

* Multiple examples per endpoint
* Raw JSON snapshots
* No schema validation
* Ordered via integer `order`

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

Projects owned via:

```text
projects.created_by
```

Authorization currently scoped through ownership.

## Phase 3 Target

Tables:

* teams
* team_members
* project_members

Project roles:

* owner
* backend
* frontend
* qa

Constraints:

* No Spatie
* No nested teams
* No permission inheritance
* Owner non-transferable
* Services never call `auth()`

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

## BaseULIDModel

All models extend:

```text
App\Models\BaseULIDModel
```

Exceptions:

* User
* PersonalAccessToken

These use `HasUlids` directly.

---

# Database Philosophy

* Optimize for readability
* Avoid premature normalization
* Polymorphism requires explicit justification

````