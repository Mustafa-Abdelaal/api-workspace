# Phase 5.8 — Cross-Origin Request Execution

## Milestone Goal

Postboy's core promise is "send any request to any API." Today that promise silently breaks for the browser build whenever a target API doesn't send permissive CORS headers — which is most APIs, since CORS is opt-in on the server side and third-party APIs a developer is testing usually weren't configured with `localhost:5174` in mind. Desktop tools (Postman desktop, curl) don't have this problem because they aren't running inside a browser sandbox. Postboy's browser build currently does `fetch()` directly from the page (`frontend/src/lib/requestDispatcher.ts:23`), so it inherits every browser CORS restriction with no escape hatch — surfaced live in testing against `rx-dev.isupply.tech`, which has no `Access-Control-Allow-Origin` for the app's dev origin.

Phase 5.8 closes this gap on both builds:

**Track A — Backend Proxy (browser build):** A Laravel endpoint that relays the outbound request server-side. Server-to-server HTTP isn't subject to browser CORS, so routing through Postboy's own backend lets the browser build hit any API regardless of that API's CORS policy — matching what Postman's web client does via its own proxy infrastructure.

**Track B — Electron CORS Passthrough Widening:** The desktop build already has a CORS-bypass mechanism (`electron/main.js:104` `installLocalhostCorsHeaders`), but it's scoped only to `localhost` / `127.0.0.1` requests (the bundled backend). It was assumed this made the desktop build immune to the browser-build's CORS problem; testing during Phase 5.7 close-out showed it does not — the same `rx-dev.isupply.tech` request failed identically in the local Electron build. Track B widens the existing passthrough to cover arbitrary targets, which is what actually gives Electron parity with desktop Postman/curl.

When Phase 5.8 closes: a request that works in `curl` works in Postboy, in both the browser build and the desktop build, regardless of the target API's CORS configuration.

---

## 🛑 Critical Phase Gate Rule

Phase 5.7 must be fully completed and verified before Phase 5.8 work begins. (Verified: commit `cf7fe47`, "Phase Complete: Phase 5.7 — Request Power Tools & UX Correctness".)

---

## 🎯 Phase 5.8 Deliverables

---

### Track A — Backend Proxy for Browser Requests

#### 1a. Request Proxy Endpoint

**Current state:** `dispatch()` in `frontend/src/lib/requestDispatcher.ts` always calls the browser's native `fetch(request.url, init)` directly against the target URL. There is no server-side relay anywhere in `backend/app`.

**Target state:** An authenticated endpoint that accepts a request spec (method, URL, headers, body) and executes it server-side via Laravel's `Http` facade, returning status, headers, body, and duration in the same shape `dispatch()` already produces. The browser build calls this endpoint instead of doing a direct `fetch()` when the target is cross-origin; the response shape is transparent to every caller of `dispatch()` (`useExecuteRequest.ts`, `CurlImportDialog.tsx`) — no changes needed above the dispatcher.

- `[x]` **`ProxyRequestDTO`** — `backend/app/DataTransferObjects/ProxyRequestDTO.php`. Fields: `method`, `url`, `headers` (assoc array), `body` (nullable string).
- `[x]` **`ProxyRequestRequest` Form Request** — `backend/app/Http/Requests/Proxy/ProxyRequestRequest.php`. Validates `method` against the standard HTTP verb enum, `url` as `required|url`, `headers` as `array`, `body` as `nullable|string`. Rejects non-`http`/`https` schemes at validation time (see 1b).
- `[x]` **`ProxyService`** — `backend/app/Services/ProxyService.php`. Single method, e.g. `execute(ProxyRequestDTO $dto): array`. Performs the outbound call via `Http::withHeaders(...)->send(...)`, measures duration, catches connection/timeout exceptions and returns them as a normal (non-throwing) response shape — mirroring `requestDispatcher.ts`'s existing "never throw, return status 0" contract so the frontend doesn't need two error-handling paths.
- `[x]` **`ProxyController`** — `backend/app/Http/Controllers/ProxyController.php`. Single `dispatch` action. Follows the standard pipeline: Authorize (implicit — route is inside `auth:sanctum`) → Validate (`ProxyRequestRequest`) → DTO → `ProxyService` → JSON response. No model, no Resource (response isn't a domain entity) — return a plain structured array matching `{ status, statusText, headers, body, durationMs }`.
- `[x]` **Route** — `POST /api/proxy/dispatch`, inside the existing `auth:sanctum` group in `backend/routes/api.php`.
- `[x]` **Frontend: `requestDispatcher.ts` proxy path** — When running in the browser build (see 1c for the Electron/browser branch), POST the request spec to `/api/proxy/dispatch` instead of calling `fetch(request.url, init)` directly. Map the JSON response back into the existing `DispatchResult` shape unchanged.
- `[x]` **Frontend: `useExecuteRequest.ts` / `CurlImportDialog.tsx`** — No changes expected; both call `dispatch()` and consume `DispatchResult` as they do today. Verify this holds once 1c lands. *(Verified — no changes needed; full frontend suite of 1100 tests passes unchanged.)*

---

#### 1b. SSRF Guardrail (mandatory, not optional hardening)

**Why this is in scope, not gold-plating:** An authenticated user can already type any URL into Postboy's URL bar — but today that request only ever leaves the *browser*. Once the backend makes the request on the user's behalf, the backend's network position becomes reachable: an attacker (or a malicious/compromised team member) could point the proxy at internal services, cloud metadata endpoints (`169.254.169.254`), or loopback addresses that the *server* — not the browser — can reach. This is a standard SSRF vector for any "fetch this URL for me" server feature and must ship with the endpoint, not follow later.

**Target state:**
- `[x]` **Scheme allowlist** — Only `http` and `https` are accepted; reject `file://`, `gopher://`, `ftp://`, etc. at Form Request validation.
- `[x]` **Resolved-IP blocklist** — Before dispatching, resolve the target host's DNS and reject if the resolved IP falls in a private/reserved range: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (covers cloud metadata endpoints), `::1`, `fc00::/7`. Re-check the resolved IP (not just the hostname string) to close DNS-rebinding — a hostname can resolve to a public IP at validation time and a private one at request time only if re-resolved separately, so resolve once and reuse the resolved connection (Guzzle's `curl.resolve` / Laravel `Http::withOptions(['curl' => [CURLOPT_RESOLVE => ...]])`, or equivalent) rather than trusting a second DNS lookup.
- `[x]` **Response size cap** — Abort and return an error if the response body exceeds a fixed cap (e.g. 10MB) to prevent the proxy being used to exhaust server memory.
- `[x]` **Timeout** — Fixed request timeout (e.g. 30s) so a slow/hanging target can't tie up a worker indefinitely.
- `[x]` **Rate limiting** — Standard Laravel throttle middleware on the proxy route, scoped per-user, to prevent the endpoint being used as a general-purpose anonymized request cannon.
- `[x]` **Test coverage** — Feature tests: request to a private-range IP is rejected (422/403, not silently proxied), request to `169.254.169.254` is rejected, oversized response is truncated/rejected, request to a normal public URL succeeds.

---

#### 1c. Browser-vs-Electron Dispatch Branch

**Current state:** `dispatch()` has one code path for every build target.

**Target state:** `dispatch()` (or a thin wrapper around it) checks whether it's running inside the desktop build via the existing `window.electronAPI` bridge (`frontend/src/electron.d.ts`, `electron/preload.js`). If `window.electronAPI` is present (Electron), keep the current direct `fetch()` path — Track B makes that path CORS-safe at the Electron layer, so no proxy round-trip is needed and desktop keeps its lower-latency direct connection. If absent (browser build), route through the Track A proxy endpoint.

- `[x]` **Branch in `requestDispatcher.ts`** — `const isElectron = Boolean(window.electronAPI)`; direct `fetch()` when true, proxy POST when false. Keep the existing try/catch → status-0 contract identical on both paths so callers never need to know which path executed.
- `[x]` **Unit tests** — `requestDispatcher.test.ts` covers both branches (mock `window.electronAPI` present/absent).

---

### Track B — Electron CORS Passthrough Widening

#### 2a. Widen `installLocalhostCorsHeaders` to Arbitrary Targets

**Current state:** `electron/main.js:104-124` intercepts `onHeadersReceived` only for `http://localhost/*`, `http://127.0.0.1/*`, `https://localhost/*`, `https://127.0.0.1/*` — i.e. only traffic to Postboy's own bundled backend. Any other target (e.g. `rx-dev.isupply.tech`) gets no header injection and hits the same CORS wall as the browser build, defeating the point of a desktop build.

**Target state:** The same header-injection strategy — inject `access-control-allow-origin: *` (and the existing credentials/headers entries) only when the response doesn't already send one — applied to all outbound traffic from the renderer, not just localhost. This is low-risk: it never overrides an explicit CORS decision from the real server (the `if (!headers['access-control-allow-origin'])` guard already in place stays), it only unblocks the *browser-side* check for a request the user explicitly typed into the URL bar and clicked Send on.

- `[x]` **Broaden `urls` filter** — Change the `onHeadersReceived` `urls` array from the four localhost patterns to `['<all_urls>']` (or `['http://*/*', 'https://*/*']`), in `electron/main.js`.
- `[x]` **Keep the existing absent-header guard** — Do not inject when the target already sends its own `access-control-allow-origin` (unchanged behavior — don't clobber a real CORS policy, just fill the gap when there isn't one).
- `[ ]` **Manual verification** — Rebuild Electron locally, repeat the `rx-dev.isupply.tech/.../auth/login` request that failed during Phase 5.7 close-out, confirm it now succeeds with a real response instead of a CORS-blocked `net::ERR_FAILED`. *(Not run in this session — no Electron/GUI runtime available. `installCorsHeaders()` syntax-checked via `node --check`; needs a real rebuild + manual click-through.)*
- `[ ]` **Regression check** — Confirm existing localhost/bundled-backend traffic (login to Postboy's own API, all existing Electron E2E flows) is unaffected by the widened filter. *(The absent-header guard is unchanged, so localhost traffic behavior is unaffected in principle — but this needs the same manual Electron run to confirm live.)*

---

## 🚧 Scope Boundaries

**In Scope:**
- All items in Track A and Track B above.
- Proxy endpoint handles the same request shape `dispatch()` already sends (method, URL, headers, body) — no new frontend request-building logic.
- SSRF guardrails (§1b) are mandatory ship-blocking items, not a follow-up.

**Out of Scope (Phase 6+ or explicit backlog):**
- Streaming / chunked responses through the proxy (large file downloads) — proxy is request/response only, matching current `dispatch()` semantics.
- Response caching at the proxy layer.
- Per-project or per-environment proxy on/off toggle, or a user-facing setting to disable the proxy and force direct-from-browser — always-proxy-when-browser is the v1 behavior.
- WebSocket / SSE proxying.
- Any change to the `examples`, cURL import/export, or Params/Auth tab behavior shipped in Phase 5.7 — this phase only changes *how* a request physically leaves the process, not how it's built.

---

## 🎯 Phase 5.8 Definition of Done

**Track A — Backend Proxy**
- `[x]` `POST /api/proxy/dispatch` exists, authenticated, follows Authorize → Validate → DTO → Service → Response pipeline
- `[x]` Browser build routes cross-origin requests through the proxy; `DispatchResult` shape is unchanged for all existing callers
- `[x]` SSRF guardrails in place and tested: scheme allowlist, resolved-IP blocklist (incl. `169.254.169.254`), response size cap, timeout, rate limiting
- `[ ]` The exact request from this phase's motivating bug report (`rx-dev.isupply.tech/.../auth/login` from `http://localhost:5174`) succeeds through the browser build *(not run — would require live network access to a third-party dev host from this session; covered by an equivalent `Http::fake()`-backed feature test instead)*

**Track B — Electron Passthrough**
- `[x]` `installLocalhostCorsHeaders` (renamed to `installCorsHeaders`) covers arbitrary targets, not just localhost
- `[ ]` The same motivating request succeeds in a locally rebuilt Electron app without needing the Track A proxy *(not run — no Electron/GUI runtime in this session; needs a manual rebuild + click-through)*
- `[ ]` No regression in existing Electron-to-bundled-backend traffic *(guard logic unchanged, so unaffected in principle; needs the same manual run to confirm live)*

**Code Quality**
- `[x]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit`
- `[x]` `ProxyService` / `ProxyController` covered by feature tests at 4-tier coverage (2xx, 401, SSRF-rejected as a validation/403 case, 422 malformed spec)
- `[x]` `requestDispatcher.test.ts` covers both the Electron-direct and browser-proxy branches
