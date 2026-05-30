# Skill: frontend-scaffold

## When to Use
Introducing a new vertical workspace surface or integrating a new backend domain into the frontend.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. Rules in these files are authoritative and override any inline guidance in this skill.

- `docs/rules/frontend.md` — state ownership tiers, component architecture, Tailwind/shadcn constraint, asset location
- `docs/rules/postman-ui.md` — sizing, color semantics, dark-mode, typography
- `docs/rules/testing.md` — 5-state coverage, MSW, cache reactivity
- `docs/rules/naming.md` — hook/component/type naming patterns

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

*Await approval before coding.*
