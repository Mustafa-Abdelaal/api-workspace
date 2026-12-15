# S2 Big projects, big responses, startup time

> **Read first:** `00-context.md`. **Goal:** find where Postboy will slow down as projects, histories and responses grow, and what the cheapest protections are.

## Why it matters

The owner's main backend has about 120 endpoints today. Other teams may bring 1,000 or more, import big Postman collections (the importer has had to handle "100+ top-level keys" and large imports), keep long History and run records, and test endpoints that return megabytes. Postman's best-known complaint is slowness; Postboy's promise includes speed. There are no measurements on file.

## Questions

1. **What to measure and how.** A small, repeatable benchmark set for a web app of this type: first load time and size, time to interactive, sidebar render with 100, 1,000 and 5,000 endpoints, opening a 5 MB and 50 MB response, importing a 2,000-request collection, a 200-thread Workflow run, memory after an hour of use. Tools: Lighthouse, Web Vitals, DevTools memory snapshots, Playwright traces. Budgets other developer tools publish.
2. **Known slow spots in apps like ours**: huge DOM trees, unvirtualised lists, JSON parse on the main thread, re-render storms from a store updated per response, long-lived query caches, large `localStorage` use, dnd-kit with thousands of sortable items.
3. **Electron-specific**: memory per window, start-up time (V8 snapshots, lazy requires, `asar`), idle CPU from animations, comparison with Tauri (see C5).
4. **Backend side**: Laravel list endpoints with big result sets (pagination and `chunk`), N+1 queries, MySQL indexes for History and run records that only grow, and an automatic clean-up policy. Evidence-based thresholds when History needs archiving.
5. **Caching and offline behaviour inside our rules**: HTTP caching of the contract and large static JSON, TanStack Query persistence and stale times, service worker for assets (not for offline-first, which is a non-goal).
6. **Perceived speed**: skeletons versus spinners, optimistic updates, preloading the likely next endpoint, keeping the previous response while the next loads. Research on what users notice (latencies of 100 ms, 1 s, 10 s).
7. **Regression guard.** How do teams keep performance from slipping when AI agents ship many changes a day: bundle-size checks in CI, a render-count test, a performance budget in the end-to-end suite? A minimal design that does not flake.

## Already known

- Run and edit views redraw only the changed step; the effect canvas pauses on hidden tabs (scene loops) and caps its pixel ratio; the importer reports progress and limits screen-reader chatter.
- Local development hits Docker and a shared CPU, so timings there are not user timings.

## Hand back

A benchmark recipe the team can run, a ranked list of likely slow spots to test first, and the cheapest regression guard.
