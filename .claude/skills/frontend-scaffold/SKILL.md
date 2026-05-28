# Skill: frontend-scaffold

## When to Use
Introducing a new vertical workspace surface or integrating a new backend domain into the frontend.

## Load
- `docs/rules/frontend.md` — state ownership tiers, component architecture, Tailwind/shadcn constraint, asset location
- `docs/rules/postman-ui.md` — sizing, color semantics, dark-mode, typography
- `docs/rules/testing.md` — 5-state coverage, MSW, cache reactivity
- `docs/rules/naming.md` — hook/component/type naming patterns

## Minimum Rules (fallback if files unavailable)
- Server state → TanStack Query exclusively. UI state → Zustand exclusively. Component state → `useState` only.
- Tailwind + shadcn/ui only. No CSS files, no inline styles.
- No `any`. Untrusted boundaries use `unknown` with explicit narrowing.
- `key={index}` is forbidden. No React Context or `useReducer` for remote state.
- Components > 150 lines → extract into single-responsibility subcomponents.

## Directory Blueprint
```text
src/
├─ types/[domain].ts         ← Backend contract interfaces (mirrors Resource exactly)
├─ features/[domain]/
│  ├─ queries/               ← useQuery (read) & useMutation (write) hooks
│  └─ components/            ← Panels and atom subcomponents
├─ components/ui/            ← shadcn/ui primitives ONLY
├─ lib/                      ← queryClient.ts, store.ts (Zustand UI-only)
└─ pages/[Domain]Page.tsx    ← Thin, logicless route layout wrappers
```

## Execution Order (bottom-up)
1. **Types** — `src/types/[domain].ts` — mirrors backend Resource field-for-field
2. **Hooks** — `src/features/[domain]/queries/` — array key hierarchies (`['projects', id, 'endpoints']`), `useMutation` with invalidation on success
3. **Zustand slice** — add to `src/lib/store.ts` only if state must survive panel unmounts
4. **Atom primitives** — prop-driven only; no server queries or store selectors inside atoms
5. **Composite panel** — assemble atoms; shadcn `Skeleton` for loading; inline warnings for errors
6. **Route wiring** — mount in `[Domain]Page.tsx`, register path in `App.tsx`

## Output Format

### Frontend Slice Plan: [Feature]

**Files**
| Layer | Path |
|:------|:-----|
| Types | `src/types/[domain].ts` |
| Queries | `src/features/[domain]/queries/use[Name]List.ts`, `use[Name]Mutations.ts` |
| Zustand | `src/lib/store.ts` — [fields added or "none"] |
| Atoms | `src/features/[domain]/components/[Name]Row.tsx` |
| Panel | `src/features/[domain]/components/[Name]Panel.tsx` |
| Page | `src/pages/[Name]Page.tsx` |

**State Boundaries**
| Data | Destination | Reason |
|:-----|:------------|:-------|
| API payload | TanStack Query | Server source of truth |
| Active tab / selection ID | Zustand | Survives panel unmounts |
| Modal / form draft | `useState` | Transient, component-local |

**Anti-Pattern Check**
- `[ ]` No new CSS files or inline style attributes
- `[ ]` No `any` types or standalone Context Providers
- `[ ]` Postman chrome compliant (h-9 tabs, font-mono for URLs/JSON/headers)

*Await approval before coding.*
