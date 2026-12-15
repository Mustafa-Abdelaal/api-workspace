# S1 Should any piece of the frontend stack change

> **Read first:** `00-context.md`. **Goal:** an honest review of each piece of the frontend stack against 2026 alternatives, with a clear *keep* or *change* and the cost, so we change only when the gain is large.

## Why it matters

The owner asked whether changing the stack could improve the app. The app is large (hundreds of components, a 5,000-line effect engine, a big test suite), built mostly by AI agents under strict rules. A rewrite costs weeks and risks regressions; a targeted swap may be cheap. Rule of the repo: *existing architecture wins* unless there is strong evidence.

## Current stack

React 19, TypeScript 6, Vite 8, TanStack Query 5, Zustand 5, shadcn/ui on Base UI, Tailwind 4, lucide-react, dnd-kit, sonner, react-router 7, Vitest 4 plus MSW plus Playwright, ESLint 10. Electron 45 for desktop.

## Questions

1. **React compiler and 19.x features.** Would the React Compiler (automatic memoisation) help screens with large trees and live runs? What breaks, what the adoption cost is, and what measured gains others report.
2. **Rendering big lists and trees.** TanStack Virtual versus alternatives for the sidebar tree, History lists, run results and JSON viewers: when does virtualisation start to pay, and what does it cost in accessibility and find-in-page?
3. **State.** Zustand for UI and TanStack Query for server data: any known pain at our scale (selectors causing re-renders in long runs, persistence)? Is Jotai or signals a real step up for fine-grained updates in a live-run screen?
4. **A different framework?** Solid, Svelte 5, Vue, Preact or Qwik for a dense desktop-like tool: measured runtime and bundle differences, ecosystem gaps (shadcn-like component sets, accessibility primitives, test tools), and the rewrite cost at our size. Say plainly if the answer is "not worth it".
5. **Heavy work off the main thread.** Web Workers for JSON parsing, diffing, schema validation, drift checks and the concurrency timeline. Libraries (Comlink), cost of copying data, and how others (VS Code's extension host, Figma) split work.
6. **Build and bundle.** Vite 8 (Rolldown) status, code splitting of the effect engine and sign-in stage so they cost nothing until used, an analysis method for finding the heaviest dependencies, and a target for first load.
7. **Styling and components.** Tailwind 4 is fine; is there anything in Base UI versus Radix versus React Aria that would improve keyboard behaviour or reduce bundle? Is lucide-react tree-shaken properly?
8. **Testing speed.** Vitest runs take 5 to 11 minutes under load. What do teams do (sharding, `--pool` options, browser mode, test impact analysis)? Cheap wins that do not weaken any gate.
9. **Monorepo and tooling for AI-built code.** Anything about type-checking speed (TypeScript native compiler previews), lint speed (Oxlint, Biome) that would shorten the agents' feedback loop without dropping rules.

## Limits

No change that breaks the non-negotiables: server state only in TanStack Query, UI state only in Zustand, Tailwind and shadcn only, no CSS files.

## Hand back

A table (piece, verdict *keep* or *change*, evidence, cost in team-weeks, risk), then the top three changes worth doing, each with the cheapest proof.
