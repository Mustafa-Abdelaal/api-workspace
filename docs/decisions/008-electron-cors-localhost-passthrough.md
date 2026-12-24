# ADR 008 — Electron CORS Localhost Passthrough via session.webRequest

**Status:** Accepted  
**Date:** 2026-06-05  
**Phase:** 5

---

## Context

In production the Electron renderer loads from `file://`, which causes outbound `fetch` requests to carry `Origin: null`. The backend CORS allow-list does not include `null`, so every API call fails with a CORS rejection before the request even reaches Laravel.

Two approaches were considered:

1. **Modify the backend** — add `null` or `*` to the Laravel CORS allow-list.
2. **Intercept at the Electron session layer** — use `session.defaultSession.webRequest.onHeadersReceived` to inject `Access-Control-Allow-Origin: *` on responses from `localhost`/`127.0.0.1`.

## Decision

Approach 2: inject CORS headers inside the Electron process via `installLocalhostCorsHeaders()` in `electron/main.js`.

- The backend CORS policy is not modified. The fix is entirely contained in the desktop process.
- `webSecurity: true` is preserved — no security downgrade.
- Headers are only injected when absent, so an explicit backend value is never overridden.
- Scope is restricted to `localhost` and `127.0.0.1` URL patterns via the `urls` filter.

## Consequences

- The web app and desktop app share one backend deployment with no CORS special-casing.
- If the backend ever starts sending its own `Access-Control-Allow-Origin` for localhost (e.g., via `APP_URL`), the injected header is skipped — no conflict.
- This technique is specific to Electron's `session.webRequest` API and does not apply to the web browser context.
- The deliverable description in `docs/phase-5.md` (line 45) references "Electron's native HTTP stack" — the more precise description is `session.webRequest` header injection; the ADR is the authoritative record.

## Update (2026-12-24)

The scope is no longer the `localhost`/`127.0.0.1` URL filter. The function is now `installCorsHeaders()` and covers every host, because the desktop app sends to any API. It is limited by who asks instead: only requests from the top frame of the main window are rewritten. Other windows and embedded frames keep the browser's CORS rules.
