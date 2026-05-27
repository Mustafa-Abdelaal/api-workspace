# Phase 2 — Web Application Foundation

## Milestone Goal

Build a high-performance, developer-centric, Postman-like web interface on top of the Phase 1 backend platform. This phase focuses entirely on UI layout, fast workspace interaction, reactive state handling, and direct client-side request execution.

---

## 🛑 Critical Phase Gate Rule

Phase 2 development **cannot initiate** until the Phase 1 Definition of Done (DOD) is fully satisfied, verified, and committed to the main branch repository.

---

## 🎯 Phase 2 Deliverables

### Backend API Additions (Prerequisites for UI)

* [x] **Field Listing Endpoints:** Add `GET /api/dtos/{dto}/fields` and `GET /api/resources/{resource}/fields` — required by the Schema Manager and Inheritance Visibility Matrix. The Phase 1 route inventory omitted these read-only list routes; they must exist before any field-display UI can function.

### Workspace Architecture & State

* [ ] **Interface Core:** Bootstrap the web runtime layer utilizing Vite, TypeScript, Tailwind CSS, and shadcn/ui.
* [ ] **Identity Flow:** Interface mapping for registration, login, logout, and client-side token persistence.
* [ ] **Multi-Workspace Tab System:** An IDE-style reactive tab system allowing developers to keep multiple endpoints open concurrently without losing uncommitted request state.

### Explorers & Builders

* [ ] **Project Navigation Panel:** Left-hand workspace sidebar displaying project directories with reactive create, update, and deletion controls.
* [ ] **Endpoint Directory Tree:** Nested list view filtering endpoints per selected project, with quick-action creation portals. Endpoint editor must include a selector for assigning or changing the linked Resource schema (`resource_id`).
* [ ] **Interactive Request Panel:** Full HTTP request engine supporting real-time method manipulation (GET, POST, etc.), direct URL input, header arrays, and structural JSON payload builders.

### Visualizers & Editors

* [ ] **Dual-Mode Response Viewer:** A fast response analyzer displaying real-time execution status codes, millisecond timing metrics, raw JSON blobs, and a typed interactive schema tree view.
* [ ] **Form-Driven Schema Managers:** Specialized data entry suites to visually assign and modify Endpoint Request DTOs and Project Resource schema configurations.
* [ ] **Inheritance Visibility Matrix:** Inline rendering within the resource schema panel displaying fields inherited from parent resources to ensure absolute contract visibility.

---

## 🚧 Scope Boundaries & Guardrails

**Strictly IN Scope:**

* Local single-page application execution using Vite.
* **Client UI State:** Managed exclusively via **Zustand** (e.g., active workspace tab selection, panel sizing, sidebar toggles).
* **Server Cache State:** Managed exclusively via **TanStack Query** (e.g., project indices, cached endpoint payloads, field definitions).
* **Authorization Presets:** Standard Authorization header injection (Bearer token).

**Strictly OUT of Scope:**

* Environment variable substitution or runtime interpolation blocks.
* Response payload validation engines checking server data against the DTO definition.
* Complex scripting hooks, pre-request setup functions, or automated request chaining.
* Native desktop framework packaging (Electron/Tauri).
* **Nested object/array field references:** Fields of type `object` or `array` that reference another DTO or Resource via a foreign key (`nested_dto_id` / `nested_resource_id`). The architecture notes document this pattern, but it is explicitly deferred beyond Phase 2. In Phase 2, the schema editor must disable or visually mark nested-reference assignment for `object` and `array` field types.

---

## 🛠️ UI Design & UI Architecture Guardrails

### 1. Form-Driven UI Constraint (No Visual Node Graphs)

* **Strict Rule:** Schema editors and DTO/Resource configuration workflows must be **strictly form-driven** (e.g., interactive text inputs, explicit select selectors, list add/remove tables, and explicit toggle buttons).
* **Absolutely Banned:** Do **NOT** design or implement drag-and-drop schema builders, custom HTML5 canvas node connections, visual block workflow tools, or floating graph layout components. Keep the user experience dense, fast, and structured like an IDE.

### 2. Runtime Execution Boundaries

* **Absolute Mirror Rule:** API requests execute **directly from the client browser runtime or desktop socket layer**—they are never proxied or routed through the Laravel server layer.
* **No CSS Churn:** Use Tailwind CSS combined with shadcn/ui. Writing custom CSS files, injecting competing UI components, or building custom theme compilation frameworks is banned.

---

## 🎯 Phase 2 Definition of Done (DOD)

Do not mark Phase 2 complete or transition the project to Phase 3 until all of the following functional requirements pass user evaluation:

* `[ ]` **Zero-Proxy Network Loop:** The network tab demonstrates that outbound HTTP execution payloads bypass the Laravel instance entirely, pinging target external endpoints directly from the browser window.
* `[ ]` **Tab State Persistence:** Switching between independent endpoint tabs preserves uncommitted header fields, body texts, and URL parameter mutations without flushing or redrawing data destructively.
* `[ ]` **State Separation Sanity:** Server responses and database resource lists are successfully cached by TanStack Query, leaving Zustand to handle UI structural state changes exclusively.
* `[ ]` **Visual Fields Mutator:** Developers can fully populate and alter field rows, select backed Enums via forms, and successfully commit schema definitions to the database.
* `[ ]` **Daily Driver Stability:** The interface operates fluidly without memory leaks, crash cycles on empty/null responses, or breaking rendering states, proving itself reliable enough for daily developer usage as a Postman replacement.