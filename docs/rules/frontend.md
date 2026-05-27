# Frontend Rules

## Scope
These are the frontend implementation rules for the React workspace.  
Keep this file terse, enforceable, and non-overlapping with `CLAUDE.md`.

---

## State Ownership

Frontend components must subscribe to live state through hooks.

### TanStack Query owns
- Server data
- Cached resources
- Mutations
- Query reactivity

### Zustand owns
- UI structure state
- Selected IDs
- Active tabs
- Panel layout
- Sidebar open/closed state
- Other non-server workspace state

### Local `useState` owns
- Short-lived component state
- Form drafts
- Modal toggles
- Purely local UI flags

### Hard rules
- Do not store server data in Zustand.
- Do not read query snapshots in render.
- Do not use `queryClient.getQueryData()` inside render.
- Do not use `useStore.getState()` inside render.
- Do not use `useEffect` for fetching.
- Do not mirror the same state in multiple layers unless there is a clear boundary reason.

---

## TanStack Query Rules

Use:
- `useQuery`
- `useMutation`
- `useQueryClient`

Do not:
- import a singleton query client into components or hooks
- fetch data through `useEffect`
- manually move API responses into component state

### Query client usage
- `useQueryClient()` is the default in components and hooks.
- The singleton query client is allowed only at app bootstrap / provider setup.

### Query keys
- Query keys must be arrays.
- Use stable, domain-based hierarchy.

Examples:
```ts
['projects']
['projects', projectId]
['projects', projectId, 'endpoints']
````

### Mutation behavior

* Invalidate affected queries on success.
* Prefer invalidation over manual cache patching unless invalidation is clearly too slow for the UX.

---

## Zustand Rules

Use selectors only:

```ts
useUIStore((s) => s.value)
```

Do not:

```ts
useUIStore.getState()
```

inside render paths.

### Zustand should not hold

* server responses
* query cache copies
* derived server collections
* data already owned by TanStack Query

### Zustand should hold

* persisted UI state
* cross-component workspace state
* panel and selection state

---

## Type and Contract Rules

* No `any`.
* Use `unknown` at untrusted boundaries.
* All backend-facing frontend types must be explicit.
* Type shapes must mirror backend resources exactly, including nullability and field names.
* Prefer `src/types/[domain].ts` for contract types.
* Avoid non-null assertions unless the guard is structurally guaranteed.

---

## Shared Constants

Shared values used across more than one component belong in:

```text
src/lib/constants.ts
```

Do not duplicate inline Sets, arrays, or semantic mappings across files.

---

## Runtime Rules

* The frontend calls the API directly.
* Do not route browser requests through Laravel unless an explicit architecture decision requires it.
* Use `globalThis`, not `global`.

---

## React Hook Rules

* Respect `react-hooks/immutability`.
* Treat `react-hooks/set-state-in-effect` as a bug unless there is a documented reason it is safe.
* Prefer predictable state transitions over effect-driven synchronization.

---

## Component Boundaries

* Keep components small and single-purpose.
* Split when a file starts mixing data loading, rendering, and interaction logic.
* Do not extract trivial code just to create more files.
* Prefer local subcomponents over large monoliths when a responsibility is clearly nameable.

---

## Testing Rules

Every meaningful state transition needs explicit coverage.

### Required coverage examples

* collapse / expand
* edit mode toggles
* delete confirmation
* selection recovery
* cache reactivity
* Zustand reactivity
* multiple independent entity states

### Testing expectations

* One test file per component with logic or interaction.
* Keep test files adjacent to the component when practical.
* Prefer controlled promises over arbitrary delays in loading-state tests.
* Verify cache changes with `setQueryData()` followed by `waitFor(...)`.
* Verify Zustand updates by mutating store state after render and asserting the UI updates.

### Minimum behavior to cover

* loading
* empty
* error
* happy path
* state transitions
* independence between multiple active entities

---

## Multi-Entity State Guards

Independent UI states must remain independent.

Regression tests are required for:

* multiple expanded items
* multiple active rows
* multiple tabs
* any UI where one entity can be selected while another remains inactive

---

## Anti-Patterns

* Class components
* Context for server data
* `useReducer` for server state
* `key={index}` when a stable ID exists
* feature-level CSS files
* inline style objects when Tailwind can express the rule
* competing component libraries alongside shadcn/ui
* direct DOM manipulation from feature code
* premature abstraction
* duplicated policy text across docs

---

## Execution Priority

1. Read the contract from the backend / resource shape
2. Use TanStack Query for server state
3. Use Zustand only for UI structure state
4. Keep components thin and reactive
5. Add explicit tests for transitions and reactivity
6. Keep new code aligned with existing workspace conventions