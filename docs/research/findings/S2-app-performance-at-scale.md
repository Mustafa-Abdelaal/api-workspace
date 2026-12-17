# S2 App performance at scale

Researched 2026-12-17 against `main` at 5f1a302. Confidence labels: **verified** (I read the code or source, or measured it in the lab), **reported** (a source says so, I did not test it), **guess** (my inference). Lab numbers are from `S2-lab/` (plain DOM and synthetic data, no React, no real network or database), so they are floors, not user timings. I did not run the real app: installing the frontend's packages from its lockfile needs the owner's yes (the same blocker S1 hit).

## Answer in five lines

1. The first things to break at scale are on the server, not in React: saved Scenario runs keep every thread's full response body and the run list returns the 50 newest runs whole, and the source-environments call decodes every stored contract on every request (5,000 endpoints × 3 environments took 372 ms and 288 MB in PHP, over the Docker image's 256 MB limit).
2. The documented production nginx has no `client_max_body_size` (default 1 MB) and no `gzip_types` for JSON, so history saves over 1 MB and a 200-thread run over 1 MB would get 413, and every endpoint-list refetch travels uncompressed.
3. In the browser, a sidebar of 1,000 rows is about 30,000 elements and 130 ms of plain layout before React; `content-visibility` cuts that to about 40 ms (S1 already recommends it); one scratchpad response over about 5 MB makes the journal's localStorage write throw.
4. The importer creates endpoints one at a time with several awaited requests each, so a 2,000-request collection is bounded by round trips, not CPU (guess, needs one timed import).
5. Nothing guards performance today; the cheapest guard that cannot flake is a gzip byte budget on the first-load bundle (draft script in `S2-lab/check-bundle-size.mjs`), then count-based e2e checks (DOM nodes, request count), never timing thresholds.

## What I found

### 1. What to measure and how

Run everything against a production build (`vite build` then `vite preview`, or the Electron build), never the Vite dev server: dev serves unbundled modules, so first-load and parse numbers mean nothing there (verified: the release-gate e2e uses `baseURL` `http://localhost:5173`, `playwright.config.ts:38`, and `PLAYWRIGHT_BASE_URL` can point elsewhere). Seed data with the existing factories (`EndpointFactory`, `ScenarioRunFactory`, `RequestHistoryEntryFactory` exist, verified).

| Scenario | How | Budget (source) |
|---|---|---|
| First load | Lighthouse on the preview build, mobile throttling off for a desktop tool, 3 runs, median | LCP ≤ 2.5 s, INP ≤ 200 ms at p75 (web.dev, reported); first-load JS gzip ≤ 360 kB, today 348 kB (backlog 2026-10-16, cited by S1) |
| Sidebar 100 / 1,000 / 5,000 | Seed a project, open it, read CDP `Performance.getMetrics` `Nodes`, `LayoutCount`, `RecalcStyleCount`, `JSHeapUsedSize` (Puppeteer `page.metrics()` or Playwright `newCDPSession`); time one filter keystroke and one folder expand with a Playwright trace | Filter and expand under 100 ms, the "instant" limit (Nielsen, reported) |
| 5 MB and 50 MB response | Serve the lab's generated bodies from a local server (`big-response.mjs` has one); Send, then time to the body view's first paint; heap after | Keep the 300 KB "Show full response anyway" gate; peers: Insomnia hides over 5 MB and refuses over 100 MB, Bruno previews up to 10 MB by default (verified in their source) |
| Import 2,000 requests | A generated Postman collection; total time, number of HTTP calls, long tasks in the trace | Progress visible within 1 s; over 10 s needs a progress bar with an estimate (Nielsen; NN/g skeleton guidance) |
| 200-thread Workflow run | Count bytes of the run POST and of `GET …/runs` | Under the server's request limit, see §4 |
| Memory after an hour | Script tab switches and sends, sample `JSHeapUsedSize`, `Nodes`, `JSEventListeners` every 5 min | Flat after the first 10 minutes (guess, no published budget found) |
| Electron | `app.getAppMetrics()` per process after launch and after an hour; time from launch to first paint | No published budget found; record a baseline |

Lighthouse's DOM-size audit warns at about 800 body elements and errors at about 1,400; since Lighthouse 13 it is an insight that only fails when a style or layout recalculation passes 40 ms (developer.chrome.com, verified). A 1,000-row sidebar is 30,005 elements in the lab, so it will be flagged; use the 40 ms rule as the real signal.

### 2. Known slow spots in the frontend

Ranked by how likely they are to hurt at the brief's sizes. Each line ends with its cheapest test.

1. **Endpoint and source-environments refetching** (verified code, cost guessed). `useEndpointList` and `useSourceEnvironments` use `staleTime: 0`, and TanStack Query refetches stale queries when a new observer mounts, on window focus and on reconnect (TanStack docs, verified). Source-environments is keyed under the endpoint list, so every endpoint save, create, delete or move refetches both, and expanding a folder mounts new imported-endpoint rows that refetch it again (rows mounted together share one request). The endpoint list returns about 40 fields per row (body, headers, notes, docs, chain rules) when the sidebar needs about 8: 1,343 kB raw at 1,000 synthetic rows against 285 kB for sidebar fields (lab). Test (hour): seed 1,000 endpoints, count network calls for "rename one endpoint, switch window away and back, expand three folders".
2. **Sidebar DOM** (verified lab, plain DOM). Insert and layout: 100 rows 16 ms, 1,000 rows 132 ms, 5,000 rows 746 ms; a theme restyle 2 / 22 / 97 ms. With `content-visibility: auto`: 5 / 41 / 258 ms and 0.4 / 3.3 / 24 ms. Folders start collapsed, which helps, but a filter forces folders open and ungrouped endpoints all render. Each `EndpointRow` is unmemoised and runs five mutation hooks, `useSortable`, and store selectors such as `favoriteEndpoints.some(...)` per row (verified code). S1 already covers `content-visibility` and why virtualisation is not justified yet; I do not repeat it. Test (hour): React Profiler commit count and duration for one filter keystroke at 1,000 rows.
3. **Journal overflow** (verified pieces, outcome guessed). The scratchpad journal persists up to 50 full response bodies to localStorage through zustand `persist`. Chromium's quota measured at 5,240,832 characters per origin; a 5 MB body throws `QuotaExceededError` (lab). zustand v5's `createJSONStorage` does not catch a `setItem` error, so it reaches the caller of `set` after memory has already changed (zustand source, verified). In `useExecuteRequest` the journal write comes after the response is shown and before chain rules run, so a big scratchpad response would skip the rest of the send and leave the journal unsaved until the entry rolls off (guess). Test (hour): one scratchpad Send to a 6 MB body with a chain rule.
4. **Big responses** (verified lab). For 5 MB: fetch as text 38 ms, byte count 16 ms (the app does it twice: `ResponseBodyView.tsx` and `ResponseViewer.tsx:80`), parse 18 ms, five mask passes 26 ms, but one `<pre>` with the pretty text took 1,091 ms to lay out. For 50 MB: parse 283 ms, mask passes 1,262 ms, layout 13.2 s, heap 249 MB. The existing 300 KB gate keeps the layout cost away until the user asks; the parse and mask passes still run on every saved-endpoint Send. 50 MB only reaches the app in Electron or for private hosts, since the web build's proxy caps bodies at 10 MB (`ProxyService`, verified). Test (hour): Send to a 9 MB body in the web build, read the trace's long tasks.
5. **Import progress log** (guess from code). `ImportPreviewDialog` appends a line per step to state and re-renders every line (unmemoised, unkeyed by id, each plays an effect) plus a smooth scroll each time, which is quadratic over 2,000 items. Test: React Profiler during the 2,000-item import in §1.
6. **Workflow runs in memory** (verified code). `scenarioRunStore` copies the steps and threads arrays on every thread status and keeps each thread's body until the run is cleared. Cost at 200 threads is likely small; measure with the 200-thread scenario before touching it.
7. **dnd-kit with many sortables**. Issues about every `useSortable` re-rendering during a drag (#943, #1379) were closed in February 2026 as "opened against a previous version" after the rewrite, not fixed one by one (GitHub, verified). Postboy's installed version decides whether they apply; check it in the 1,000-row drag test.

JSON parsing in a worker is not worth it: S1 measured the clone back costing about twice the parse.

### 3. Electron

C5 decided to stay on Electron: a move to Tauri buys install size and memory, not speed of sending. I did not measure memory per window (no real-app run). This adds only startup items (verified in `electron/main.js`):

- The window is created without `show: false` and `ready-to-show`, which Electron's docs recommend to avoid a visual flash (reported). Cheapest test: launch 10 times with and without it and watch for the white frame.
- The app loads `file://` pages. Chromium only persists V8 code cache for http(s) unless a custom scheme is registered with `standard: true` and `codeCache: true` (Electron issue #27075 and PR #40544, verified). A custom `app://` scheme could speed second launches (guess); measure launch-to-ready before and after on a cold and a warm start.
- `webRequest` listeners on all URLs inject CORS headers for every request. Electron's docs do not state a cost; that each request takes a hop through the main process is my inference. Test: time 200 parallel sends to a local server with and without the listeners.
- The Electron performance checklist (careful module loading, no blocking the main process, bundle the code, `Menu.setApplicationMenu(null)` when unused) applies; the renderer is already a Vite bundle.

### 4. Backend

1. **Scenario runs** (verified code and lab). `StoreScenarioRunRequest` accepts every thread's `responseBody` with no size limit, and `ScenarioSuite::runs()` returns the 50 newest runs with their full `steps` JSON. Nothing prunes old runs (only Sanctum tokens, local environments and deleted suites are scheduled). A 200-thread run with 10 kB bodies is 2.5 MB of JSON; with 100 kB bodies 24.8 MB (lab). So: the save fails above 1 MB behind the documented nginx (413, nginx default), above 8 MB on a stock `php.ini-production`, and above MySQL's 64 MB `max_allowed_packet`; the list can reach hundreds of MB and pass PHP's `memory_limit` (128 MB stock, 256 MB in `backend/docker/php.ini`). Wildcard validation of `steps.*.threads.*` used to be quadratic but was fixed in Laravel 12.67 and the app is on 12.75 (laravel/framework changelog and `composer.lock`, verified).
2. **Source-environments** (verified code and lab). `IntegrationContractService::listForProject` loads every contract row with its full JSON to emit only a key and `compare_hash` per endpoint. PHP decode with three environments: 120 endpoints 5 ms and 7 MB, 1,000 endpoints 74 ms and 59 MB, 5,000 endpoints 372 ms and 288 MB. At 5,000 that is over the Docker limit, so the call would fail; the field shape I used is smaller than the real one.
3. **Endpoint list** has no pagination and builds full resources (verified). At 1,000 rows this is fine for the database; the cost is serialising about 40 fields per row on every refetch. Indexes: `project_id` and `(project_id, source_key)` exist.
4. **Request history** is capped at 50 per endpoint and pruned on insert (verified), but each Send POSTs the masked full body, then invalidates the history list, which returns up to 50 full request and response bodies.
5. Laravel's own tools fit these fixes: `cursorPaginate`, `chunk`/`lazy`/`cursor` for exports, `MassPrunable` with a scheduled `model:prune`, and `Model::preventLazyLoading()` in non-production (Laravel 12.x docs, verified).

Thresholds I would start with (guess, to tune after the §1 runs): keep 50 runs per suite and prune the rest daily; store at most 64 kB of each thread body with a "truncated" flag; return run summaries in the list and one run's steps on open.

### 5. Caching

- **Static assets**: Vite emits hashed file names, so `/assets/` can be cached for a year with `immutable`; the documented nginx sets no cache headers and leaves `gzip_types` at its default, which compresses only `text/html`. Ubuntu 24.04's packaged `nginx.conf` turns `gzip on` but leaves the `gzip_types` line commented out (nginx docs and the `nginx-common` 1.24.0 package, verified). Our endpoint list compresses from 1,343 kB to 27 kB with gzip in the lab, but synthetic rows repeat more than real ones.
- **API JSON**: Laravel's `cache.headers` middleware with `etag` hashes the body and answers 304 when it has not changed (framework source, verified). It saves bytes, not server work, because the response is still built.
- **TanStack Query**: raising `staleTime` on the endpoint list and source-environments from 0 to something like 30 s, and invalidating only what a save changed, removes most refetches. The trade-off is that a teammate's edit shows later; realtime collaboration is a non-goal, so refetch on focus is how shared edits arrive today. Persisting the query cache (`persistQueryClient`, 24 h `maxAge` by default) to localStorage would run into the same 5 MB quota as the journal.
- **Service worker for assets**: with immutable cache headers it adds little for the web build and nothing for Electron, which loads from disk. I would not add one.

### 6. Perceived speed

NN/g: no indicator under 1 s, a skeleton for full-page loads under 10 s, a spinner for one module in the 2 to 10 s range, a progress bar with an estimate past 10 s (Skeleton Screens 101, 2023, verified). Nielsen's limits: 0.1 s feels instant, 1 s keeps the flow, 10 s keeps attention. TanStack Query supports keeping old data on screen (`placeholderData: keepPreviousData`) and optimistic updates through `onMutate` (docs, verified). For Postboy that means: keep the previous response visible while a new Send runs, show the importer's estimate once it passes 10 s, and keep the existing optimistic `setQueryData` on endpoint saves but drop the full-list refetch behind it.

### 7. Regression guard

Nothing exists today: `scripts/verify.sh`, `azure-pipelines.yml` and the 19 release-gate specs have no bundle or performance check (verified). For a repo where AI agents make most changes, the guard must be deterministic:

1. **Bundle byte budget** (cheapest). `S2-lab/check-bundle-size.mjs` reads `dist/index.html`, gzips what it loads up front and exits 1 over a budget; tested on a fake `dist` (pass at 360, fail at 100). Add it after `vite build` in `verify.sh` with a 360 kB budget. size-limit does the same with more features (reported).
2. **Count checks in e2e**, against the preview build: with 1,000 seeded endpoints and folders collapsed, assert the sidebar's DOM node count stays under a fixed number, and that "rename one endpoint" makes at most two requests. Counts do not flake the way milliseconds do.
3. Later, Lighthouse CI with `resource-summary` size assertions; leave timing assertions out until the counts have held for a month.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|---|---|---|---|---|
| Bundle byte budget in `verify.sh` | Stops first-load growth on every change | An hour | Budget too tight blocks work | None |
| nginx: `gzip_types` for JSON/CSS/JS, immutable `/assets/`, `client_max_body_size 50m`; FPM ini matching Docker | Smaller transfers, saves stop failing at 1 MB | An hour plus a deploy | Server config drift | None |
| Run list as summaries, cap stored thread bodies, prune old runs | Removes the largest payloads | A day | Contract change; old runs lose bodies | None (contract-first: update the contract first) |
| Precompute the presence map on contract save | Removes per-call decode of every contract | A day | Migration for stored contracts | None |
| `staleTime` 30 s and narrower invalidation | Far fewer refetches | Hours | Teammates' edits show later | None |
| Sidebar-only endpoint fields | 4–5× smaller list | A day | Every consumer of the full row must refetch one | None |
| Cap or guard the journal body | No quota exception | An hour | Old long bodies not kept | None |
| `content-visibility` on rows (S1) | About 3× faster layout in lab | An hour | Scroll jumps if sizes are wrong | None |
| Importer with 4 requests in flight, or a batch endpoint | Import bounded by bandwidth | Hours to a day | Ordering of `order` values | Batch endpoint is new API surface |
| `app://` scheme with code cache, `ready-to-show` | Faster second launch, no white flash | Hours | Path and CSP changes | None |
| Count-based e2e checks | Catches render and request regressions | A day | Seeding time in CI | None |
| Virtualised sidebar | Constant DOM | Days | Keyboard tree nav relies on rendered rows | Rule 9 (no speculative abstractions) until measured |
| Persisted query cache or a service worker | Faster cold start | A day | 5 MB quota, stale data | Leans toward offline-first, a non-goal |

## Recommendation and the cheapest test to prove it

1. **Fix the server payloads first.** Return run summaries in the run list, store at most 64 kB per thread body, prune runs beyond 50 per suite, and precompute the presence map. Cheapest test (an hour): seed one suite with 50 runs of 200 threads × 10 kB with `ScenarioRunFactory`, then time `GET …/runs` and watch PHP memory; seed 5,000 imported endpoints in 3 environments and call `GET projects/{id}/source-environments`.
2. **Correct the documented deployment.** Add `gzip_types`, an immutable cache block for `/assets/`, `client_max_body_size 50m`, and FPM values matching `backend/docker/php.ini` to `DEPLOYMENT.md`. Cheapest test (an hour): `curl -sI -H 'Accept-Encoding: gzip'` on the live endpoint list and one asset, and a 2 MB history save.
3. **Add the bundle byte budget to `verify.sh`.** Cheapest test (an hour): build, run the script, then add a large dependency on a branch and see it fail.
4. **Then cut refetches** (`staleTime` and invalidation) and **guard the journal**. Cheapest test: the request count in §2 item 1, and the 6 MB scratchpad Send in §2 item 3.

## What I could not find out

- Real-app timings: not run, because installing the frontend's packages from its lockfile needs the owner's yes. Every browser number is plain DOM without React.
- Whether the production server's nginx and PHP-FPM really match `DEPLOYMENT.md`, or set the limits elsewhere.
- How large real contracts, run bodies and endpoint rows are; my synthetic data compresses better than real data.
- Postman's default maximum response size: its docs describe the setting but give no default.
- Whether Electron's `webRequest` listeners cost anything measurable; its docs say nothing.
- A published memory-after-an-hour budget from any developer tool.

## Sources

All read 2026-12-17.

| Link | Used for |
|---|---|
| [S1 findings](S1-frontend-stack.md) | content-visibility, virtualisation, worker parse cost, 348 kB bundle |
| [C5 findings](C5-desktop-sending-engine.md) | Stay on Electron; Tauri trade-off |
| Repo files at 5f1a302 (paths in text) | All code claims |
| [S2-lab results](S2-lab/results/) | All lab numbers |
| [web.dev Web Vitals](https://web.dev/articles/vitals) | LCP, INP, CLS thresholds |
| [Lighthouse DOM size](https://developer.chrome.com/docs/lighthouse/performance/dom-size), [DOM size insight](https://developer.chrome.com/docs/performance/insights/dom-size) | 800 / 1,400 elements; 40 ms rule in Lighthouse 13 |
| [NN/g response times](https://www.nngroup.com/articles/response-times-3-important-limits/) | 0.1 / 1 / 10 s |
| [NN/g Skeleton Screens 101](https://www.nngroup.com/articles/skeleton-screens/) | Skeleton vs spinner vs progress bar |
| [TanStack important defaults](https://tanstack.com/query/v5/docs/framework/react/guides/important-defaults), [persistQueryClient](https://tanstack.com/query/v5/docs/framework/react/plugins/persistQueryClient), [paginated queries](https://tanstack.com/query/v5/docs/framework/react/guides/paginated-queries), [optimistic updates](https://tanstack.com/query/v5/docs/framework/react/guides/optimistic-updates) | Refetch triggers, `maxAge`, keep previous data |
| [zustand persist.ts](https://github.com/pmndrs/zustand/blob/main/src/middleware/persist.ts) | `setItem` errors are not caught |
| [Puppeteer page.metrics](https://github.com/puppeteer/puppeteer/blob/main/docs/api/puppeteer.page.metrics.md), [Playwright tracing](https://playwright.dev/docs/api/class-tracing) | Metrics and traces for the recipe |
| [size-limit](https://github.com/ai/size-limit), [Lighthouse CI config](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md) | Guard options |
| [dnd-kit #943](https://github.com/clauderic/dnd-kit/issues/943), [#1379](https://github.com/clauderic/dnd-kit/issues/1379) | Sortable re-render reports and their closure |
| [Electron performance](https://www.electronjs.org/docs/latest/tutorial/performance), [BrowserWindow](https://github.com/electron/electron/blob/main/docs/api/browser-window.md), [custom scheme](https://github.com/electron/electron/blob/main/docs/api/structures/custom-scheme.md), [#27075](https://github.com/electron/electron/issues/27075), [#40544](https://github.com/electron/electron/pull/40544), [webRequest](https://github.com/electron/electron/blob/main/docs/api/web-request.md) | Startup items |
| [nginx core](https://nginx.org/en/docs/http/ngx_http_core_module.html), [gzip](https://nginx.org/en/docs/http/ngx_http_gzip_module.html), [headers](https://nginx.org/en/docs/http/ngx_http_headers_module.html) | 1 MB body default, `gzip_types` default, `expires` |
| Ubuntu 24.04 `nginx-common` 1.24.0-2ubuntu7.23 package, `/etc/nginx/nginx.conf` | `gzip on`, `gzip_types` commented |
| [php.ini-production](https://raw.githubusercontent.com/php/php-src/master/php.ini-production) | 128M, 8M, 2M defaults |
| [MySQL packet too large](https://dev.mysql.com/doc/refman/8.4/en/packet-too-large.html) | 64 MB `max_allowed_packet` |
| [Laravel Eloquent 12.x](https://laravel.com/docs/12.x/eloquent), [pagination](https://laravel.com/docs/12.x/pagination#cursor-pagination), [relationships](https://laravel.com/docs/12.x/eloquent-relationships#preventing-lazy-loading), [SetCacheHeaders](https://github.com/laravel/framework/blob/12.x/src/Illuminate/Http/Middleware/SetCacheHeaders.php) | Chunking, pruning, cursor pagination, ETag |
| [laravel/framework #60908](https://github.com/laravel/framework/pull/60908), [#61232](https://github.com/laravel/framework/pull/61232), [12.x changelog](https://github.com/laravel/framework/blob/12.x/CHANGELOG.md) | Wildcard validation fix in 12.67 |
| [Postman settings](https://learning.postman.com/docs/getting-started/installation/settings/general-settings), [Insomnia constants](https://github.com/Kong/insomnia/blob/develop/packages/insomnia/src/common/constants.ts), [Bruno constants](https://github.com/usebruno/bruno/blob/main/packages/bruno-common/src/constants.ts) | Peer response-size limits |
