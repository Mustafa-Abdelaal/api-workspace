# Phase 5 — Desktop Application

## Goal

Provide a native desktop runtime for local API execution, localhost development, and internal network access.

The desktop application extends the existing web application — it does not replace or fork it.

---

## Prerequisites

Phases 1–4 must be fully completed before beginning desktop support.

---

## Deliverables

- [ ] Electron application wrapper
- [ ] Shared React frontend
- [ ] Native runtime packaging
- [ ] Localhost API access
- [ ] VPN/internal network support
- [ ] Persistent desktop sessions
- [ ] Cross-platform builds

---

## Desktop Philosophy

The desktop application exists to solve runtime accessibility limitations that browsers cannot solve easily.

Primary goals:
- localhost access
- internal network access
- VPN compatibility
- native execution stability

NOT goals:
- native UI rewrite
- offline-first sync
- local database replication
- separate desktop feature divergence

---

## Architecture Rules

### Shared Frontend

The desktop application must reuse:
- React frontend
- Zustand state layer
- TanStack Query integration
- shared UI system

Avoid:
- maintaining separate frontend codebases
- desktop-only business logic forks

---

### Runtime Execution

Requests continue executing directly from the desktop runtime.

Correct:

Desktop Client → External API

Forbidden:

Desktop Client → Laravel → External API

---

## Native Access Goals

Desktop runtime should support:
- localhost APIs
- Docker container APIs
- VPN-only endpoints
- self-signed development certificates

---

## Packaging Constraints

Initial target platforms:
- macOS
- Windows

Linux support is optional initially.

---

## Deferred Features

The following remain intentionally deferred:

- local-first synchronization
- offline workspace merging
- realtime collaborative editing
- distributed execution agents
- desktop plugin systems

---

## Definition of Done

Phase 5 is complete when:

- [ ] Desktop application matches core web functionality
- [ ] Local APIs are reachable reliably
- [ ] VPN/internal services work correctly
- [ ] Builds are stable on supported platforms
- [ ] Runtime behavior matches browser execution expectations

---

## Scope Boundaries

### In Scope

- Electron wrapper
- Native runtime networking
- Cross-platform packaging
- Shared frontend reuse

### Out of Scope

- Native UI rewrite
- Offline-first architecture
- Local sync engines
- Realtime desktop collaboration
- Plugin marketplaces

---

## Technical Constraints

- Electron wraps the existing React application
- Runtime architecture remains client-direct
- Avoid desktop-specific divergence
- Keep desktop runtime thin and maintainable