# Product Vision — Contract-First API Workspace

## The Problem

Teams building REST APIs suffer from contract drift: backend, frontend, mobile, and QA engineers each maintain a separate mental model of the same endpoint. The result is inconsistent field naming, broken nullable assumptions, fragile test suites, and no single authoritative source of truth.

## The Solution

A unified, shared, executable API contract. Every endpoint explicitly declares its Request DTO structure, Response Resource structure, authentication requirements, and validation behavior. Human-readable, machine-executable, testable, shareable.

---

## Design Philosophy

These four pillars drive every implementation decision:

1. **Explicitness Over Magic** — Explicit arrays and hardcoded schemas over dynamic reflection or magic methods.
2. **Maintainability Over Abstraction** — Direct, visible data pipelines. No premature abstractions or speculative wrappers.
3. **Iteration Speed Over Extensibility** — Stability for the immediate phase scope before extensibility hooks.
4. **Semantic Clarity Over ORM Modeling** — Contracts model how information is communicated, not how it's persisted.

---

## Product Feel & Target Users

**Interface:** Postman-like execution workspace, not static Swagger UI. IDE-style layout: workspace tabs, dense sidebars, schema/code panels. Developer-centric, low friction, optimized for Laravel/React engineers.

| Role                   | Key Need                                                                         |
|:-----------------------|:---------------------------------------------------------------------------------|
| **Backend Developer**  | Define a contract once; eliminate repetitive verbal API explanations             |
| **Frontend Developer** | Inspect contracts, understand field shapes, run live tests                       |
| **Mobile Developer**   | Predictable type-safe structures and transparent nested object trees             |
| **QA Engineer**        | Trigger requests, validate against schema definitions, run concurrency scenarios |

---

## Full Feature Roadmap

These 14 features drive the multi-phase build plan. Features are not phase-assigned here — consult `docs/phase-N.md` files for phase-specific breakdowns.

1. **Project Workspaces** — Centralized spaces to catalog and isolate API endpoints by project.
2. **Endpoint Definitions** — Method, path, auth state, request DTO, and response Resource schema.
3. **Folder Organization** — Up to 2-level folder tree within projects for grouping endpoints (mirrors Postman collections). Endpoints may exist at project root with no folder.
4. **Request Examples** — Named snapshots of a request (headers, params, body) paired with expected response (status + raw JSON). Multiple per endpoint for happy paths, errors, and edge cases.
5. **Request DTO System** — Laravel-style validation signatures mapping explicit incoming payloads.
6. **Response Resource System** — Semantic, client-facing serialization layouts for outbound data.
7. **Resource Inheritance** — Single inheritance: child resources transparently extend base contracts.
8. **Computed / Virtual Fields** — Runtime-derived metadata values explicitly declared and visible to clients.
9. **Structured Response Viewer** — Typed visual schema tree alongside raw JSON, with real-time status codes and timing.
10. **Variable Environment Engine** — Project-level, environment-level, and global variable state for request substitution.
11. **Authentication Presets** — Bearer tokens, Basic Auth, and custom API Keys configured rapidly per request.
12. **Request Chaining** — Extract variables from responses and auto-inject into subsequent requests.
13. **Runtime Response Validation** — Automated engine that catches contract drift by checking live API payloads against saved definitions.
14. **Concurrency Load Testing** — Local, deterministic background workers for race-condition simulation.

---

## Strict Non-Goals (Version 1)

Do **NOT** install packages or write code paths preparing for:

- GraphQL, gRPC, Kafka, or SOAP protocols
- Realtime WebSocket multi-user collaboration or live state synchronization
- Third-party developer plugin marketplaces or extension hooks
- AI integration, copilot assistants, or automated description generation
- Complex enterprise governance or multi-tenant distributed cloud infrastructure
- Automated client SDK code generation
- Local-first offline state databases or distributed request-execution background agents

---

## Foundation Technology Stack

| Layer           | Technologies                                                                       |
|:----------------|:-----------------------------------------------------------------------------------|
| **Backend**     | Laravel 12 · Thin controllers · Service/Action separation · MySQL                  |
| **Identifiers** | ULIDs exclusively — all PKs and FKs. No UUIDs, no auto-increments.                 |
| **Frontend**    | React 18 · TypeScript · Vite · Tailwind CSS · shadcn/ui · Zustand · TanStack Query |
| **Desktop**     | Electron wrapping the React SPA (deferred to a later phase)                        |

**Runtime Rule:** API requests execute directly from the client browser or desktop socket layer. They are never proxied through the Laravel backend. Laravel is strictly a schema storage and persistence layer.
