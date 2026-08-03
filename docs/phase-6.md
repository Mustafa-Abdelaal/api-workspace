# Phase 6 — QA & Concurrency Tooling

## Milestone Goal

Introduce deterministic concurrency testing, execution grouping, and multi-request assertion tooling into the developer workspace. This phase transforms the platform into an advanced QA validation engine built specifically to expose race conditions, database transaction leakage, lock contentions, and endpoint duplicate-prevention flaws.

The focus is strictly on **system correctness validation**, NOT massive-scale distributed infrastructure performance benchmarking.

---

## 🛑 Critical Phase Gate Rule

Phases 1–5 must be fully completed before Phase 6 development begins.

---

## 🎯 Phase 6 Deliverables

### Scenario Orchestration & Configuration

- [x] **Scenario Suite CRUD** — Backend models, API endpoints, and frontend list/create/edit/delete for scenario suites (frontend half landed with the Scenario Suite Runner below — the backend was built first and this box was checked prematurely). A scenario suite groups an ordered sequence of endpoint requests for batch execution.
- [x] **Scenario Suite Runner** — A control layer to define, bundle, and trigger ordered batches of API requests under specific execution conditions. `ScenarioSuitePanel`/`ScenarioSuiteFormModal`/`ScenarioRunResultsPanel` (`frontend/src/features/scenarios/`) plus `useRunScenarioSuite` fire each step's `thread_count` threads via `Promise.all` against the existing client-side `dispatch()`, staggered by `delay_ms` between steps. Run results are ephemeral (`scenarioRunStore`, cleared on close) — no persistence, no assertion evaluation yet.
- [x] **Concurrency Control Panels** — `thread_count`/`delay_ms` form fields on `ScenarioSuiteFormModal`, backed by the existing validated suite columns.
- [ ] **Shared Thread Variables** — A runtime state coordinator that synchronizes environment variables across simultaneously executing request threads.

### Execution Engine & Interface

- [ ] **Simultaneous Batch Dispatcher** — A high-speed client-side execution loop optimized to fire multi-thread HTTP payloads instantly.
- [ ] **Concurrency Log Analyzer** — A dense, millisecond-accurate timeline viewer visualizing thread execution order, response timing overlapping, and precise status codes.
- [ ] **Historical Audit Log** — Persistent, inspectable scenario execution histories detailing previous run metrics, failed assertion steps, and raw payload footprints.

### Assertion & Validation Systems

- [ ] **Multi-Thread Assertion Engine** — A declarative validation matrix evaluating outcomes across an entire batch run (e.g., asserting that exactly one request succeeds out of fifty attempts).
- [ ] **Structural & Value Assertions** — UI configuration rules to verify status codes, field values, array count limits, and contract schema compliance simultaneously.

---

## 🚧 Scope Boundaries & Guardrails

**Strictly IN Scope:**
- Client-side batch orchestration, simultaneous multi-request firing, and localized concurrency reporting
- Cross-thread assertion tracking (e.g., validating transaction behavior across grouped endpoints)
- Zustand management for real-time runner states (e.g., volatile millisecond logs, active thread status loops)

**Strictly OUT of Scope:**
- Distributed cloud worker fleets, remote cluster coordination, or Kubernetes container provisioning
- Enterprise performance benchmarking, high-volume server stress testing, or DDoS-style volume generation
- Real-time multi-user collaborative execution sync loops

---

## ⚙️ Concurrency & Architecture Guardrails

### 1. Correctness Validation vs. Benchmarking

The single target of this feature layer is checking transactional integrity — not infrastructure limits.

- **Core Target Scenarios:** Inventory count double-allocations, coupon multi-redemptions, or account registration duplicates under load.
- **Example Case:** 50 users redeem the exact same coupon code at the same millisecond.
- **Expected Assertions:** Exactly 1 thread yields `201 Created`; 49 threads yield `422/409 Error`; database inventory states match contract constraints.

### 2. Client-Side Deterministic Execution (No Backend Nodes)

- Batch requests run natively from the client browser window or desktop socket manager directly to the target servers.
- The Laravel backend must **NOT** route requests, orchestrate distributed execution nodes, manage external socket workers, or act as a load-testing relay proxy.
- Laravel stores scenario blueprints; the client handles the network flight.
- The orchestration pipeline must prioritize deterministic reproducibility. Hidden retry logic, variable timing smoothing, or opaque worker scheduling layers are completely prohibited.

### 3. Flat Assertion Constraints (Anti-Overengineering Guard)

- **Allowed Assertions:** Status code matches, explicit key-value equalities, payload length boundaries, and strict Project Resource schema drift validation.
- **Absolutely Forbidden:** Programmable assertion DSLs, customized scripting execution environments, or third-party assertion evaluation plugin engines.

---

## 🎯 Phase 6 Definition of Done

- `[ ]` **True Simultaneous Firing** — Client-side network telemetry confirms batch threads are dispatched synchronously inside the same millisecond window.
- `[ ]` **Assertion Accuracy** — The assertion processor accurately evaluates collective run conditions (e.g., verifying a rule expecting 49 × `422` and 1 × `200` passes or fails correctly).
- `[ ]` **Race Condition Detection** — The tool successfully uncovers backend transactional race conditions on intentional local test endpoints.
- `[ ]` **Audit Timeline Clarity** — The Concurrency Log Analyzer accurately traces overlapping thread lifecycles with high-resolution timestamp reporting.
- `[ ]` **Zero Astronautics Check** — Orchestration uses simple, explicit execution loops. No background queuing systems or distributed engine abstractions.
