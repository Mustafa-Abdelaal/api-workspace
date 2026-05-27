# Skill: frontend-scaffold

## Purpose

Scaffold a complete, vertical frontend feature slice using a strict bottom-up sequence.
Enforces state separation, Postman-like visual density, component boundaries, and prevents
CSS sprawl, over-abstraction, and server-state mismanagement.

## When to Use

* When introducing a new UI feature (a page, a panel, a manager, a form).
* When wiring a new domain's API data into the workspace for the first time.
* When building a new workspace panel, editor, or viewer from scratch.

---

## The Visual Target

Every surface in this workspace must feel like **Postman** — not a marketing site, not a
dashboard template. That means:

* **Dense and information-rich.** No hero sections, no decorative gradients, no generous
  whitespace. Pack the interface tightly. Developers are comfortable with density.
* **IDE-like chrome.** Sidebar, tab bar, split panels — all compact (`h-9` tabs, `h-8`
  inputs, `text-xs` or `text-sm` labels). Think VS Code + Postman hybrid.
* **Dark by default.** The app lives in `.dark` class mode permanently. All component
  choices must look correct against a `zinc-950`-range background.
* **Monospace where it matters.** URLs, HTTP method labels, header names/values, JSON blobs,
  status codes — all rendered in a monospace font (`font-mono`). Prose is sans-serif only.
* **Semantic color coding.** HTTP methods and status codes carry consistent meaning across
  every surface:

  | HTTP Method | Color class family |
  |-------------|--------------------|
  | GET         | `text-blue-400`    |
  | POST        | `text-green-400`   |
  | PUT         | `text-yellow-400`  |
  | PATCH       | `text-orange-400`  |
  | DELETE      | `text-red-400`     |

  | Status range | Color class family |
  |--------------|--------------------|
  | 2xx          | `text-green-400`   |
  | 3xx          | `text-blue-400`    |
  | 4xx          | `text-yellow-400`  |
  | 5xx          | `text-red-400`     |

  These mappings are **non-negotiable** — never invert or reinvent them per feature.

---

## Architectural Guardrails & Rules

### 1. State Separation — Absolute Rule

Two state systems exist. They must never overlap.

| System             | Owns                                                                              | Examples                                                                             |
|--------------------|-----------------------------------------------------------------------------------|--------------------------------------------------------------------------------------|
| **Zustand**        | UI structural state — anything that survives a page reload but is not server data | Active tab ID, open/collapsed panels, sidebar width, selected project ID in the tree |
| **TanStack Query** | All server-originated data — fetched, cached, mutated via the API                 | Project list, endpoint list, resource fields, DTO fields, auth user                  |

**Violations:**
* Putting fetched data into Zustand (`useState`/Zustand to hold an API response) — **banned**.
* Putting tab open/closed state into a TanStack query — **banned**.
* Using `useEffect` to fetch data — **banned**. Use `useQuery`.
* Using `useState` to hold a list that came from the API — **banned**. Use `useQuery`.

When in doubt: *did this value come from the server?* → TanStack Query. *Is this purely
about the UI's shape?* → Zustand.

### 2. Tailwind-Only Styling

* **No CSS files** beyond `src/index.css` (which owns only the Tailwind import + shadcn
  theme variables). Never create `Feature.css`, `Panel.module.css`, or any feature-level
  stylesheet.
* **No inline `style={{}}`** props. If Tailwind cannot express it, reach for a CSS variable
  already defined in the theme before reaching for `style`.
* **No competing UI libraries.** shadcn/ui is the component source. Do not install
  Radix primitives directly, MUI, Ant Design, Chakra, or any other component library.
  Use `npx shadcn add <component>` to pull in what you need.

### 3. TypeScript Strictness

* **No `any`.** If the shape is genuinely unknown at the boundary (e.g., raw API response
  body the user is testing), type it as `unknown` and narrow explicitly.
* **All API response shapes must be typed.** Define an interface or type alias in
  `src/types/[domain].ts` for every resource returned by the backend. Mirror the backend
  `Resource` contract exactly — no guessing.
* **No non-null assertions (`!`) except where TypeScript cannot see a guard that is
  structurally guaranteed.** Explain with a comment when used.

### 4. Component Size Threshold

* A component file that exceeds **~150 lines** is a signal to extract sub-components.
* Extract when a block has a clear, nameable responsibility (e.g., `RequestHeaderRow`,
  `ResponseStatusBadge`, `EndpointTreeItem`).
* Do not extract for extraction's sake. Three similar lines is better than a premature
  abstraction.

### 5. Anti-Patterns — Absolutely Banned

* Drag-and-drop schema builders or canvas/SVG node graphs.
* Visual block workflow tools or floating graph layout components.
* Routing API requests for external endpoint testing through Laravel (the browser must call
  the target URL directly — see architecture notes).
* Class-based React components.
* React Context API for server data (TanStack Query handles this).
* `useReducer` for server state (TanStack Query handles this).
* `key={index}` on lists with stable identity — always use the entity's `id`.

---

## File & Folder Conventions

```
src/
├─ types/
│   └─ [domain].ts          ← TypeScript interfaces matching backend Resource contracts
│
├─ features/
│   └─ [domain]/
│       ├─ queries/
│       │   ├─ use[Domain]List.ts        ← useQuery hooks (read)
│       │   ├─ use[Domain].ts            ← single-resource query
│       │   └─ use[Domain]Mutations.ts   ← useMutation hooks (write)
│       └─ components/
│           ├─ [Domain]Panel.tsx         ← top-level feature panel
│           ├─ [Domain]Form.tsx          ← create/edit form
│           └─ [Domain]Row.tsx           ← list row / tree item
│
├─ components/
│   └─ ui/                  ← shadcn/ui components only (never hand-write here)
│
├─ lib/
│   ├─ queryClient.ts       ← TanStack QueryClient singleton
│   ├─ store.ts             ← Zustand root store (UI state only)
│   └─ utils.ts             ← shadcn cn() utility
│
├─ pages/
│   └─ [Domain]Page.tsx     ← thin route-level component; wires panels together
│
└─ App.tsx                  ← React Router route definitions only
```

**Naming rules:**
* Query hooks: `use` + PascalCase domain + action — `useProjectList`, `useEndpointMutations`
* Feature panels: `[Domain]Panel` — `ProjectPanel`, `RequestPanel`, `ResponsePanel`
* Pages: `[Domain]Page` — `WorkspacePage`, `LoginPage`
* Types: singular, PascalCase — `Project`, `Endpoint`, `Field`, `Resource`

---

## Scaffolding Sequence (Bottom-Up)

Present a plan in this exact order and wait for approval before generating code.

### Step 1 — Types

Define TypeScript interfaces in `src/types/[domain].ts` that exactly mirror the backend
API Resource contract. Include all fields, nullable markers, and enum string unions.

```ts
// src/types/project.ts
export interface Project {
  id: string
  name: string
  description: string | null
  created_by: string
  created_at: string
  updated_at: string
}
```

### Step 2 — Query / Mutation Hooks

Create hooks in `src/features/[domain]/queries/`. Each hook wraps `useQuery` or
`useMutation`. Query keys must be arrays and follow a consistent hierarchy:

```ts
// Query key convention
['projects']                        // list
['projects', projectId]             // single
['projects', projectId, 'endpoints'] // nested list
```

Mutations must call `queryClient.invalidateQueries` on success to keep the cache fresh.
Never manually update the cache unless invalidation causes an unacceptable UX delay.

```ts
// src/features/projects/queries/useProjectList.ts
export function useProjectList() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<Project[]>('/api/projects'),
  })
}
```

### Step 3 — Zustand Slice (if needed)

Add state to `src/lib/store.ts` only when the feature requires UI state that:
* lives beyond a single component's lifecycle
* needs to be read from multiple disconnected components
* represents workspace structure (active tab, selected entity, panel layout)

Keep slices flat. No nested objects deeper than one level.

```ts
interface WorkspaceState {
  activeTabId: string | null
  setActiveTab: (id: string | null) => void
}
```

### Step 4 — Primitive / Atom Components

Build small, single-purpose components first:
* Status badges (`MethodBadge`, `StatusCodeBadge`)
* List row items (`EndpointTreeItem`, `ProjectNavItem`)
* Form field rows (`HeaderRow`, `FieldEditorRow`)

These receive all data via props. No queries, no store reads inside atoms.

### Step 5 — Feature Panel Components

Compose atoms into the feature's primary surface. The panel owns:
* Calling query hooks and passing data down
* Reading relevant Zustand state
* Dispatching mutations on user action
* Conditional rendering for loading / empty / error states

Loading states use shadcn `Skeleton`. Error states show a minimal inline message —
never a full-page error boundary for recoverable fetch errors.

### Step 6 — Page / Route Registration

Create a thin `src/pages/[Domain]Page.tsx` that:
* Has no logic of its own
* Composes one or more feature panels
* Is registered as a `<Route>` in `src/App.tsx`

---

## Output Format

When invoked, present the plan before writing code:

```markdown
## Frontend Slice Plan: [Feature Name]

### DOD Items Advanced
- [ ] List which Phase 2 DOD items this slice moves forward

### 1. Types
- **File:** `src/types/project.ts`
- **New interfaces:** `Project`
- **Mirrors:** `ProjectResource` from backend

### 2. Query Hooks
- **File:** `src/features/projects/queries/useProjectList.ts` — `useQuery(['projects'])`
- **File:** `src/features/projects/queries/useProjectMutations.ts` — create / update / delete

### 3. Store Slice
- **Change:** Add `selectedProjectId` + setter to `useUIStore` in `src/lib/store.ts`
- **Reason:** Sidebar selection must survive panel re-renders without a query re-fetch

### 4. Atom Components
- **File:** `src/features/projects/components/ProjectNavItem.tsx`

### 5. Panel Components
- **File:** `src/features/projects/components/ProjectPanel.tsx`

### 6. Page / Route
- **File:** `src/pages/WorkspacePage.tsx` (modified to include ProjectPanel)
- **Route:** Already registered at `/workspace`

### State Boundary Audit
| State | System | Reason |
|-------|--------|--------|
| Project list data | TanStack Query | Fetched from server |
| Selected project ID | Zustand | UI structural state |
| Create modal open | local `useState` | Scoped to one component |

### Banned Pattern Check
- [ ] No CSS files introduced
- [ ] No `any` types
- [ ] No `useEffect` for fetching
- [ ] No API calls routed through Laravel
- [ ] No drag-and-drop
```

Wait for approval. Then generate code bottom-up.

---

## Visual Specification Reference

When building any panel, follow these sizing and chrome defaults:

| Element               | Tailwind classes                                                    |
|-----------------------|---------------------------------------------------------------------|
| Sidebar width         | `w-60` fixed, `min-w-0` on content area                             |
| Tab bar height        | `h-9`                                                               |
| Tab item              | `px-3 text-xs font-medium`                                          |
| Input height (dense)  | `h-7` or `h-8`                                                      |
| Section header        | `text-xs font-medium text-muted-foreground uppercase tracking-wide` |
| Tree item row         | `h-7 px-2 text-sm flex items-center gap-1.5 rounded-sm`             |
| Panel divider         | `border-border` (1px)                                               |
| JSON / code text      | `font-mono text-xs`                                                 |
| Primary action button | `h-7 px-3 text-xs` (shadcn `Button size="sm"`)                      |
| Status code — 2xx     | `text-green-400 font-mono text-xs font-medium`                      |
| Status code — 4xx     | `text-yellow-400 font-mono text-xs font-medium`                     |
| Status code — 5xx     | `text-red-400 font-mono text-xs font-medium`                        |
| Method badge — GET    | `text-blue-400 font-mono text-xs font-bold w-14 shrink-0`           |
| Method badge — POST   | `text-green-400 font-mono text-xs font-bold w-14 shrink-0`          |
| Method badge — PUT    | `text-yellow-400 font-mono text-xs font-bold w-14 shrink-0`         |
| Method badge — PATCH  | `text-orange-400 font-mono text-xs font-bold w-14 shrink-0`         |
| Method badge — DELETE | `text-red-400 font-mono text-xs font-bold w-14 shrink-0`            |

**Layout shell (Workspace):**

```
┌─────────────────────────────────────────────────────────────────┐
│ [App title / logo]  [workspace controls]              [user]    │  h-9, border-b
├──────────────┬──────────────────────────────────────────────────┤
│              │  [Tab] [Tab] [Tab ×] [+]                         │  h-9, border-b
│   Sidebar    ├──────────────────────────────────────────────────┤
│   Projects   │                                                  │
│   nav tree   │          Active Panel Content                    │  flex-1 overflow
│              │         (Request / Response / Schema)            │
│   w-60       │                                                  │
│   border-r   │                                                  │
└──────────────┴──────────────────────────────────────────────────┘
```

* The top bar is always `h-9 border-b border-border bg-background`.
* The tab bar is `h-9 border-b border-border bg-muted/30 flex items-end`.
* The sidebar is `w-60 shrink-0 border-r border-border flex flex-col overflow-y-auto`.
* The content area is `flex-1 min-w-0 flex flex-col overflow-hidden`.
* The root layout uses `h-screen flex flex-col overflow-hidden` (no page scroll — panels
  scroll internally).

---

## Pre-Flight Checklist

Before declaring a frontend slice plan ready:

* `[ ]` **Phase Gate Verified:** Slice advances a current Phase 2 DOD item.
* `[ ]` **State Boundary Audited:** Every piece of state is explicitly assigned to Zustand or TanStack Query with a written reason.
* `[ ]` **Types First:** TypeScript interfaces are defined before hooks or components.
* `[ ]` **No CSS Files:** Only `src/index.css` carries styles; all feature styling is Tailwind classes.
* `[ ]` **No `any` Types:** All API response shapes are explicitly typed.
* `[ ]` **Postman Visual Compliance:** Sizing, color semantics, and density match the visual spec above.
* `[ ]` **No Direct Model Access:** No feature component reaches into `window`, manipulates the DOM directly, or bypasses React's rendering model.
* `[ ]` **Zero Astronautics:** No Context providers wrapping a single component, no abstract factory hooks, no premature generics.
* `[ ]` **Dark-Mode Correct:** All components are verified against the `.dark` class palette — no hardcoded light-mode colors.
