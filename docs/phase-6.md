# Phase 6 — Desktop Application

## Milestone Goal

Provide a native desktop runtime for local API execution, localhost development, and internal network access. The desktop application extends the existing web application — it does not replace or fork it.

---

## 🛑 Critical Phase Gate Rule

Phases 1–5 must be fully completed before beginning desktop support.

---

## 🎯 Phase 6 Deliverables

- [ ] **Electron application wrapper** — Thin Electron shell wrapping the existing React SPA
- [ ] **Shared React frontend** — Zero divergence from the web frontend codebase
- [ ] **Native runtime packaging** — Installer builds for macOS and Windows
- [ ] **Localhost API access** — Requests to `localhost` and `127.0.0.1` work reliably
- [ ] **VPN/internal network support** — Requests to internal hostnames and self-signed TLS certs work
- [ ] **Persistent desktop sessions** — Auth tokens and workspace state persist across restarts
- [ ] **Cross-platform builds** — macOS and Windows. Linux optional initially.

---

## Desktop Philosophy

The desktop application exists to solve runtime accessibility limitations that browsers cannot solve:
- localhost access
- internal network access
- VPN compatibility
- self-signed certificate handling
- native execution stability

**NOT goals:**
- Native UI rewrite
- Offline-first sync
- Local database replication
- Separate desktop feature divergence

---

## Architecture Rules

### Shared Frontend

The desktop application must reuse:
- React frontend (zero changes)
- Zustand state layer
- TanStack Query integration
- shared UI system (Tailwind + shadcn/ui)

Forbidden:
- Maintaining separate frontend codebases
- Desktop-only business logic forks

### Runtime Execution

Requests continue executing directly from the desktop runtime.

```
Correct:   Desktop Client → External API
Forbidden: Desktop Client → Laravel → External API
```

---

## Packaging Constraints

Initial target platforms: macOS, Windows. Linux support is optional.

---

## Deferred Features (Phase 6+)

- local-first synchronization
- offline workspace merging
- realtime collaborative editing
- distributed execution agents
- desktop plugin systems

---

## 🎯 Phase 6 Definition of Done

- `[ ]` Desktop application matches full web application functionality
- `[ ]` Local APIs (`localhost`, Docker containers) are reachable reliably
- `[ ]` VPN/internal services work correctly
- `[ ]` Self-signed TLS certificates are handled
- `[ ]` Builds are stable on macOS and Windows
- `[ ]` Runtime behavior matches browser execution expectations
- `[ ]` Auth sessions persist across desktop app restarts
