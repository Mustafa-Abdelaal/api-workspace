# Frontend Rules

## Scope

These are the frontend implementation rules for the React workspace. Keep this file terse, enforceable, and non-overlapping with `CLAUDE.md`.

---

## State & Data Ownership Heuristics

* **Server State:** Belongs *exclusively* to TanStack Query.
* *Collapses:* No server data in Zustand/useState, no `useEffect` fetching, no manual cache patching (prefer invalidation), no `getQueryData()` in render, and no Context/useReducer for server state.


* **Global UI State:** Belongs *exclusively* to Zustand via selectors (`useUIStore(s => s.x)`).
* *Collapses:* Used only for UI structures, active tabs, panel layouts, and selection IDs. No `getState()` in render paths.


* **Local UI State:** Belongs *exclusively* to local `useState`.
* *Collapses:* Used only for form drafts, modal toggles, and short-lived, component-scoped flags.



---

## Type & Contract Heuristics

* **Boundary Trust:** `unknown` at untrusted boundaries; explicit, backend-mirrored contract types in `src/types/[domain].ts`.
* **Strict Safety:** Strict `no-any` and no non-null assertions unless structurally guaranteed.

---

## Code Architecture Heuristics

* **Constants:** Single source of truth in `src/lib/constants.ts`. No inline duplicated arrays, Sets, or mappings.
* **Runtime:** Direct API calls from frontend to backend. Use `globalThis`, not `global`.
* **Hooks:** Predictable state transitions over effect-driven synchronization. Treat `set-state-in-effect` as a bug.
* **Components:** Thin and reactive. Split components when data loading, rendering, and interaction logic mix in one file.
* **Styling & UI:** Tailwind + shadcn/ui exclusively. No inline styles, feature-level CSS files, or competing UI libraries.
* **DOM:** Treat direct DOM manipulation as an anti-pattern. Always use a stable `key` (never array index) for lists.
* **Asset Location:** The sole source of truth for frontend paths is `frontend/src/`. Delete any CLI-generated `frontend/@/` directories immediately.

---

## Testing

See `docs/rules/testing.md` for all frontend testing doctrine (5-state coverage, network-level mocking, cache reactivity verification, multi-entity isolation).

---

## Execution Priority

1. Read the contract from the backend / resource shape.
2. Implement server state via TanStack Query.
3. Implement UI layout state via Zustand.
4. Keep components thin and reactive.
5. Add explicit tests for transitions and multi-entity isolation.