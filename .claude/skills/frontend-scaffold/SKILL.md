---
name: frontend-scaffold
description: Directory blueprint, state-ownership boundaries and bottom-up order for a new frontend surface in this repo (types, TanStack Query hooks, Zustand UI state, atoms, panel, route, tests). Use when a slice adds a new panel, page or domain to the frontend.
---

# Skill: frontend-scaffold

## When to Use
Introducing a new vertical workspace surface or integrating a new backend domain into the frontend.

## Required reads:
- docs/rules/frontend.md

## Conditional reads:
- docs/rules/postman-ui.md
- docs/rules/testing.md
- docs/rules/naming.md

Read conditional files only when they apply to the requested change.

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

## Validation
Run `scripts/verify.sh` (ESLint, `tsc -b`, related vitest). For user-visible surfaces, do the live UI check in `feature-development` §5 (one theme; light + dark only when styling/theme changed). Then continue with review → docs → commit.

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

State this plan in your reply, then implement it — no approval wait (CLAUDE.md *Operating Mode*).