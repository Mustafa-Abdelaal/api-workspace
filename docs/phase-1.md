Here is the refactored, high-impact `docs/phase-1.md`. It locks down your exact architectural boundaries, implements the cleaner project-level Resource ownership design, establishes explicit deferred decisions to eliminate scope creep, and enforces the mandatory project-wide **ULID strategy**.

---

# Phase 1 — Backend Foundation

## Milestone Goal

Establish the core contract definition engine and persistence architecture. This phase focuses entirely on building a rock-solid, deterministic backend REST API layer. There is **no frontend UI layout**, **no live request execution**, and **no third-party API proxying** in this phase.

---

## 🎯 Phase 1 Deliverables

### Foundation & Authentication

* [x] **Token Security Platform:** Sanctum-based token management system covering registration, secure login, self-identification (`/me`), and active token destruction (logout).

### Workspaces & Contracts

* [x] **Project Management:** Project workspaces acting as the core ownership boundary for all data contracts.
* [x] **Endpoint Blueprints:** Full endpoint CRUD scoped to projects, tracking routing parameters (HTTP methods, path strings, auth requirements, and description tags).
* [x] **Request DTO Layer:** Request validation structural layouts mapped on a strict 1:1 basis directly underneath individual endpoints.
* [x] **Semantic Resource Repository:** Schema-definition resource catalogs managed at the **Project** level to enable seamless reuse, mapping explicit response layouts.

### Inheritance & Field Metasystems

* [x] **Single Inheritance Engine:** Self-referential single inheritance lookup paths on Project Resources (e.g., `BuyerResource` extends `UserResource`), allowing property structures to cascade cleanly.
* [x] **Unified Field Metadata Matrix:** Complete field-level schema mapping support (name, data type, required boolean, nullable boolean, fallback defaults, sample values, and string-backed Enum lists).

---

## 🚧 Scope Boundaries & Guardrails

**Strictly IN Scope:**

* Thin Laravel Controllers, custom Form Request validation layers, hardcoded API Resource serializers, and isolated domain Models.
* **Identifier Strategy:** Every generated primary and relational foreign key must configure and resolve exclusively as a **ULID**. Auto-incrementing integers or UUID structures are banned.
* Pure MySQL relational persistence verifying cascade-deletion safety across nested child records.
* Robust, isolated automated Feature testing hitting a real test database layer.

**Strictly OUT of Scope:**

* Frontend single-page application interfaces, workspace sidebars, or layout components.
* Live client-side request execution hooks, external server pinging, or API socket execution blocks.
* Multi-tenant shared infrastructure platform logic.

---

## 🛑 Deferred Architectural Decisions

To prevent premature over-engineering or code bloating, these features are explicitly deferred. **Do NOT write code pathways or establish database tables for:**

* Variable interpolation engines or dynamic environment-string mapping.
* Live response schema verification systems or on-the-fly automated drift detection.
* Background worker orchestration or deterministic concurrency/race-condition stress simulations.
* Pre-compiled client SDK generation engines.
* Frontend layout electron packaging or desktop cross-compilation hooks.

---

## 📐 Refined Domain Model Blueprint

To maximize contract reuse and prevent duplicate object schema configurations, resources are owned directly by the **Project**, allowing multiple **Endpoints** to dynamically point to the same structural response resource.

```
User
 └── Project (Owned by User)
      ├── Resource (Owned by Project — Supports Self-Referential Parent Single Inheritance)
      └── Endpoint (Owned by Project)
           ├── RequestDto (Owned 1:1 by Endpoint)
           │    └── Field (Belongs to RequestDto via polymorphic morphTo relationship)
           └── ResponseResource Reference (Soft-linked via resource_id to Project Resources)
                └── Field (Belongs to Resource via polymorphic morphTo relationship)

```

---

## 📍 API Route Inventory (Expected REST Design)

All routes require authentication via Sanctum tokens passed in the request header (`Authorization: Bearer <token>`).

### Identity & Token Gateways

```http
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/auth/me

```

### Project Workspaces

```http
GET    /api/projects
POST   /api/projects
GET    /api/projects/{project_id}
PUT    /api/projects/{project_id}
DELETE /api/projects/{project_id}

```

### Endpoint Schemas (Scoped to Projects)

```http
GET    /api/projects/{project_id}/endpoints
POST   /api/projects/{project_id}/endpoints
GET    /api/endpoints/{endpoint_id}
PUT    /api/endpoints/{endpoint_id}
DELETE /api/endpoints/{endpoint_id}

```

### Request DTO Components (1:1 Binding to Endpoints)

```http
GET    /api/endpoints/{endpoint_id}/dto
POST   /api/endpoints/{endpoint_id}/dto
PUT    /api/dtos/{dto_id}
DELETE /api/dtos/{dto_id}

```

### Project-Wide Reusable Resources (Scoped to Projects)

```http
GET    /api/projects/{project_id}/resources
POST   /api/projects/{project_id}/resources
GET    /api/resources/{resource_id}
PUT    /api/resources/{resource_id}
DELETE /api/resources/{resource_id}

```

### Polymorphic Field Metadata Configurations

```http
POST   /api/dtos/{dto_id}/fields
POST   /api/resources/{resource_id}/fields
GET    /api/fields/{field_id}
PUT    /api/fields/{field_id}
DELETE /api/fields/{field_id}

```

---

## 🎯 Phase 1 Definition of Done (DOD)

Do not check off Phase 1 or transition the project to future milestones until all of the following constraints are functionally verified:

* `[x]` **ULID Domain Domination:** Every model generated implements the `HasUlids` trait and writes valid lexicographically sortable strings to the database primary keys.
* `[x]` **Relational Integrity Pass:** Removing an Endpoint or a Project triggers a clean, database-enforced cascade delete that wipes nested DTOs, resources, and field rows out of MySQL without leaving orphaned rows.
* `[x]` **Contract Explicitness:** Every API Resource class maps output values array keys explicitly. Under no circumstances is the raw `$this->resource->toArray()` method or unfiltered Eloquent attributes exposed to the JSON array.
* `[x]` **Inheritance Resolution:** Inherited child resources cleanly reference their parent resource definitions without looping structures.
* `[x]` **Metadata Accuracy:** The `Field` model supports and casts type properties (including booleans, arrays, and string-backed PHP enums) explicitly.
* `[x]` **Test-Suite Stability:** Total automated feature test coverage exists for every single listed endpoint route, validating the **Happy Path (200/201)**, **Unauthenticated Rejection (401)**, **Cross-Tenant Theft Prevention (403)**, and **Input Structure Violations (422)**. — 134 tests / 490 assertions, all green.