# Product Vision — Contract-First API Workspace

## Core Problem: Contract Drift

Teams building against REST APIs constantly suffer from **contract drift**. Backend, frontend, mobile, and QA engineers each maintain a completely disjointed, isolated mental model of the exact same API endpoint:

* **Backend** ships a database-driven `UserResource`.
* **Frontend** assumes and names it a `BuyerResource`.
* **Mobile** expects a flat `Customer` object structure.
* **QA** documents arbitrary, undocumented fields by trial and error.

The resulting downstream fallout includes inconsistent field naming across repositories, missing handling for nullable data types, broken integration assumptions, fragile frontend test suites, and ambiguous API ownership.

---

## The Solution

A unified, **shared executable API contract** that every single team reads from, runs against, and universally trusts.

Every registered endpoint explicitly declares its:

* **Request DTO Structure:** Fields, strict types, required states, nullable parameters, default fallbacks, and realistic example values.
* **Response Resource Structure:** Fields, explicit data types, single inheritance relationships, and clear computed fields.
* **Authentication Requirements:** Hard constraints for token validation.
* **Expected Validation Behavior:** Predictable error responses for schema violations.

This contract definition is explicitly designed to be **human-readable, machine-executable, testable, and shareable**.

---

## Design Philosophy

The technical and functional architecture of this platform adheres strictly to these four pillars:

1. **Explicitness Over Magic:** Prefer explicit, readable code arrays and hardcoded schemas over dynamic reflection or magic methods.
2. **Maintainability Over Abstraction:** Build direct, visible data pipelines. Reject premature abstractions or speculative wrappers.
3. **Iteration Speed Over Extensibility:** Deliver absolute stability for the immediate feature scope before designing hooks for future expansion.
4. **Semantic Clarity Over ORM-Centric Modeling:** Contracts model how information is communicated, completely decoupled from how data is physically persisted in MySQL tables.

The simplest, most direct code implementation that satisfies the active development phase is always preferred.

---

## Product Feel & Target User Matrix

### Interface & Experience Look

* Feels significantly closer to an active **Postman** execution workspace than to a static Swagger UI document.
* Utilizes an **IDE-like** structural layout: responsive workspace tabs, dense navigation sidebars, and dedicated code/schema validation panels.
* Developer-centric: optimized for speed, ultra-low execution friction, explicit typing, and completely familiar to Laravel/React engineers.

### Primary User Needs

| Role | Key Operational Need |
| --- | --- |
| **Backend Developer** | Define a contract once; eliminate repetitive verbal API structure explanations forever. |
| **Frontend Developer** | Swiftly inspect contracts, understand precise component field shapes, and execute live tests. |
| **Mobile Developer** | Rely on completely predictable, type-safe structures and transparent nested object trees. |
| **QA Engineer** | Instantly trigger requests, validate outputs against schema definitions, and run heavy concurrency stress scenarios. |

---

## Core Targeted Features

1. **Project Workspaces:** Centralized spaces to catalog and isolate API endpoints by project boundaries.
2. **Endpoint Definitions:** Explicit routing mappings containing methods, paths, auth states, request DTOs, and resource schemas.
3. **Folder Organization:** A lightweight, purely organizational folder tree (up to two levels deep) within each project that lets developers group related endpoints — mirroring Postman's collection folder structure. Endpoints may also exist at the project root level with no folder assigned.
4. **Request Examples:** Named, saved snapshots of a specific request (headers, query params, body) paired with the expected response (HTTP status code and raw JSON body). Multiple examples can be attached to a single endpoint to document happy paths, error cases, and edge scenarios.
5. **Request DTO System:** Laravel-style validation signatures mapping explicit incoming client payloads.
6. **Response Resource System:** Semantic, client-facing serialization layouts modeling strict outbound data.
7. **Resource Inheritance:** Single inheritance support allowing child resources to transparently extend base contracts.
8. **Computed / Virtual Fields:** Explicitly declared, runtime-derived metadata values that are fully visible to clients.
9. **Structured Response Viewer:** An interactive interface layout displaying a typed visual schema tree right alongside raw JSON.
10. **Variable Environment Engine:** Project-level, environment-level, and global environment state variables.
11. **Authentication Presets:** Rapid, out-of-the-box configurations for Bearer tokens, Basic Auth, and custom API Keys.
12. **Request Chaining Operations:** The ability to extract variable strings from a response, store them, and auto-inject them into subsequent requests.
13. **Runtime Response Validation:** Automated validation engines that catch contract drift by checking real API payloads against saved definitions.
14. **Concurrency Load Testing:** Local, deterministic background workers built to run simultaneous race-condition simulation tests.

---

## Strict Non-Goals (Version 1)

The following architectures and systems are explicitly out of scope. Do **NOT** install packages or draft code paths preparing for:

* GraphQL, gRPC, Kafka, or SOAP protocols.
* Realtime WebSocket multi-user collaboration or live state synchronization.
* Third-party developer plugin marketplaces or extension hooks.
* AI integration features, copilot assistants, or automated description generation.
* Complex enterprise governance matrices or multi-tenant distributed cloud infrastructure platforms.
* Automated client SDK code generation engines.
* Local-first offline state databases or distributed request-execution background agents.

---

## Foundation Technology Stack

| Layer | Core Architecture Technologies |
| --- | --- |
| **Backend Engine** | Laravel (Thin controllers, Service/Action separation) + MySQL. |
| **Identifier Strategy** | **Strictly utilize the ULID pattern.** Primary and foreign keys must exclusively configure and resolve as ULIDs project-wide. No UUIDs or auto-incrementing integers. |
| **Frontend Interface** | React + TypeScript + Vite + Tailwind CSS + shadcn/ui + Zustand + TanStack Query. |
| **Desktop Client** | Electron wrapping the unified React single-page application (Deferred to a later phase). |

> **Absolute Runtime Execution Rule:** API requests execute **directly from the client browser or desktop native socket layer**—they are never proxied or relayed through the Laravel backend instance. Laravel acts strictly as the secure repository for schema configuration storage and persistence.