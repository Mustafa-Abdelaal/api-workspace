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

## UI/UX Identity (established Phase 4)

The product must communicate **"Contract-First API Workspace"** — not "API tester" or "Postman clone".

### Identity Principles

- **The contract is always visible.** Every open endpoint shows its Request Schema, Response Resource, Authentication method, and Contract Health in the Run view — without navigating to another tab.
- **Run = Discovery. Contract = Editing.** The Run view surfaces what the contract says; the Contract tab is for changing it.
- **Icons, not symbols.** All interactive elements use `lucide-react` icons. UTF-8 character hacks (`✎`, `✕`, `▾`) are banned.
- **Density-first.** Developer-oriented interface. Postman-like execution workspace. IDE-style layout. Not a marketing dashboard.

### Established UI Patterns

| Pattern | Description |
|:---|:---|
| **EndpointSummaryCard** | Persistent 3-pillar strip in Run view: Request Schema · Response Resource · Authentication + Contract Health |
| **View mode tabs** | Run (▶) \| Contract (</>) \| Examples (📖) \| History (🕐) — always visible when a tab is open |
| **Tab execution dot** | 6px status dot per open tab: green 2xx / yellow 4xx / red 5xx / pulsing loading |
| **Validation sub-tab** | Body \| Headers \| Validation in the response section — Validation only when resource is linked |
| **Contract inheritance tree** | ResourceContractTree in Contract view shows full ancestor chain with field groups per level |
| **Feature-card empty state** | "Contract-First API Workspace" + three feature cards (Schemas / Drift / Examples) when no project is selected |

---

## Product Feel & Target Users

**Interface:** Contract-first execution workspace. IDE-style layout: workspace tabs, dense sidebars, contract/schema panels. Developer-centric, low friction, optimized for Laravel/React engineers.

| Role | Key Need |
|:---|:---|
| **Backend Developer** | Define a contract once; eliminate repetitive verbal API explanations |
| **Frontend Developer** | Inspect contracts, understand field shapes, run live tests |
| **Mobile Developer** | Predictable type-safe structures and transparent nested object trees |
| **QA Engineer** | Trigger requests, validate against schema definitions, run concurrency scenarios |

---

## Full Feature Roadmap

These features drive the multi-phase build plan. Consult `docs/phase-N.md` for phase-specific breakdowns.

1. **Project Workspaces** — Centralized spaces to catalog and isolate API endpoints by project.
2. **Endpoint Definitions** — Method, path, auth state, request DTO, and response Resource schema.
3. **Folder Organization** — Nested folder tree (up to 20 levels deep) within projects for grouping endpoints. Endpoints may exist at project root.
4. **Request Examples** — Named snapshots of a request (headers, params, body) paired with expected response (status + raw JSON). Multiple per endpoint.
5. **Request DTO System** — Laravel-style validation signatures mapping explicit incoming payloads.
6. **Response Resource System** — Semantic, client-facing serialization layouts for outbound data.
7. **Resource Inheritance** — Single inheritance: child resources transparently extend base contracts.
8. **Structured Response Viewer** — Typed visual schema tree alongside raw JSON, with real-time status codes, timing, and contract validation.
9. **Variable Environment Engine** — Project-level, environment-level, and global variable state for request substitution.
10. **Authentication Presets** — Bearer tokens, Basic Auth, and custom API Keys configured rapidly per request.
11. **Request Chaining** — Extract variables from responses and auto-inject into subsequent requests.
12. **Runtime Response Validation** — Automated engine that catches contract drift by checking live API payloads against saved definitions.
13. **Concurrency Load Testing** — Local, deterministic client-side workers for race-condition simulation and QA batch assertions.
14. **Desktop Application** — Native Electron wrapper for localhost, VPN, and internal network access.

---

## Phase Map

| Phase | Name | Status |
|:---|:---|:---|
| 1 | Backend Foundation | ✅ Complete |
| 2 | Web Application Foundation | ✅ Complete |
| 3 | Runtime Execution & Automation | ✅ Complete |
| 4 | UX/UI Hardening & Developer Experience | 🔄 Active |
| 5 | QA & Concurrency Tooling | 📋 Planned |
| 6 | Desktop Application | 📋 Planned |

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

| Layer | Technologies |
|:---|:---|
| **Backend** | Laravel 12 · Thin controllers · Service/Action separation · MySQL |
| **Identifiers** | ULIDs exclusively — all PKs and FKs. No UUIDs, no auto-increments. |
| **Frontend** | React 18 · TypeScript · Vite · Tailwind CSS · shadcn/ui · Zustand · TanStack Query |
| **Icons** | lucide-react exclusively. No UTF-8 character buttons. No competing icon libraries. |
| **Desktop** | Electron wrapping the React SPA (Phase 6) |

**Runtime Rule:** API requests execute directly from the client browser or desktop socket layer. They are never proxied through the Laravel backend. Laravel is strictly a schema storage and persistence layer.
