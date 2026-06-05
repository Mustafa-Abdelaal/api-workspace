# Phase 5 — Polish, Import Fix & Desktop Application

## Milestone Goal

Elevate the web application from "functional" to "production-quality" — fixing the Postman import pipeline, applying a targeted UI polish pass to close the gap between the current shadcn-default feel and the professional tool aesthetic of apps like Postman and Bruno, then package the result as a native Electron desktop application. The desktop app unlocks localhost development, VPN/internal network access, and self-signed certificate handling that browsers cannot provide.

---

## 🛑 Critical Phase Gate Rule

Phase 4 must be fully completed before Phase 5 development begins.

---

## 🎯 Phase 5 Deliverables

### Import Fix

- [x] **Postman collection detection fix** — `detectFileType` in `src/lib/importPostman.ts` now accepts collections that have `info` + `item` arrays regardless of whether the `schema` field is present or well-formed. Fixes user-reported "No Postman Collection v2.1 file found" error on valid Postman exports.
- [x] **Multi-version support** — `buildImportPlan` accepts both Postman Collection v2.0 and v2.1 schema URLs. Shows the detected schema version in error output when the file is genuinely unrecognised, so users can diagnose without guessing.

---

### UI Targeted Polish

8 surgical fixes. No color palette overhaul — only changes required to close the "college-project" gap. Each fix is independently verifiable.

- [x] **Login page proportions** — Reduce dead vertical space; center card at `pt-[15vh]` rather than full vertical center; strengthen brand wordmark above the card; primary Sign In button uses accent color (blue/indigo) instead of shadcn default white.
- [x] **Top bar visual grouping** — Right-side controls split into three visual zones with `border-r border-border` separators: `[Environment selector] | [Import · Theme · Contract] | [email · Log out]`. "Log out" becomes a ghost/text button, not bare text.
- [x] **Sidebar section headers** — `PROJECTS` and `ENDPOINTS` labels gain `tracking-widest text-muted-foreground/60` + a `border-b border-border/30` rule beneath them, visually separating labels from list items.
- [x] **URL bar input group** — Method dropdown and URL field share a unified 1px `border border-border` container so they read as one composed control against the dark background.
- [x] **Metadata bar typography** — In the REQUEST SCHEMA / RESPONSE RESOURCE / AUTHENTICATION strip: category labels use `text-xs text-muted-foreground/50 uppercase tracking-wide`; values use `text-xs font-medium text-foreground`. Currently both use the same weight.
- [x] **Empty response area** — Replace plain "Send a request to see the response." text with a `SendHorizonal` lucide icon (large, muted) above the text, vertically centered in the response pane.
- [x] **Feature card hover states** — Home-screen feature cards (Request Schemas / Drift Detection / Examples) gain `hover:border-border/60 hover:bg-muted/30 transition-colors` so they feel intentional rather than static.
- [x] **Auth layout proportions** — `AuthLayout.tsx` centering changed from full vertical to `items-start pt-[15vh]` giving more visual weight to the top of the page.

---

### Electron Desktop Application

Thin Electron shell wrapping the existing React frontend. Zero frontend code changes.

- [x] **Electron package scaffold** — New `electron/` directory at repo root with `package.json`, `main.js`, `preload.js`. Sibling to `frontend/` and `backend/`.
- [x] **BrowserWindow configuration** — `contextIsolation: true`, `nodeIntegration: false`. Dev mode loads `http://localhost:5173`; prod loads bundled `frontend/dist/index.html`.
- [x] **Localhost API access** — Desktop app can reach `localhost` and `127.0.0.1` APIs without CORS blocking. Achieved via `session.webRequest.onHeadersReceived` injecting CORS headers in `electron/main.js`; backend CORS policy is not modified. See ADR 008.
- [x] **Self-signed TLS support** — `app.on('certificate-error', ...)` handler with user-confirmation dialog before accepting an untrusted cert.
- [x] **Auth session persistence** — Auth uses Bearer tokens stored in `localStorage` (not cookies); tokens survive desktop restarts natively. `withCredentials` intentionally omitted — not needed for token-based auth.
- [x] **Build targets** — electron-builder configured for: macOS (DMG + zip) and Windows (NSIS installer + portable). Linux AppImage is optional.
- [x] **Build integration** — Root `package.json` gains `"electron:build"` script: `cd frontend && npm run build && cd ../electron && npm run dist`. CI-friendly, single command.

---

## 🚧 Scope Boundaries

**In Scope:**
- Import detection/parsing improvements (client-side only, `importPostman.ts` + `ImportPreviewDialog.tsx`)
- Targeted UI fixes listed above — no new components, no layout restructuring beyond the 8 items
- Electron shell wrapping existing React SPA — zero frontend divergence
- macOS + Windows build pipelines

**Out of Scope (Phase 6+):**
- QA & Concurrency Tooling (scenario suites, batch dispatchers, assertion engine)
- Offline-first sync, local database replication
- Desktop-only feature forks from the web frontend
- OAuth2 full implementation (backlog)
- Realtime / WebSocket features
- Plugin systems

---

## 🎯 Phase 5 Definition of Done

- `[x]` Import fix: a valid Postman collection export (any version) imports cleanly with no false "v2.1 not found" error
- `[x]` Import fix: unrecognised files show an actionable error that includes the detected schema value
- `[x]` All 8 UI polish items visually verified in browser (dark and light mode)
- `[x]` Login page, top bar, sidebar, URL bar, metadata bar, response empty state, feature cards — all updated
- `[x]` Electron app opens via `cd electron && npm start` and loads the workspace correctly
- `[x]` Localhost API request succeeds from the desktop app
- `[x]` Self-signed cert dialog appears and allows user to accept or reject
- `[x]` Auth session persists across desktop restart
- `[x]` `npm run electron:build` pipeline is error-free (Linux AppImage verified locally; macOS DMG + Windows NSIS require their respective OS — target for GitHub Actions matrix in CI)
- `[x]` All checks pass: `pint --test`, `npm run lint`, `tsc --noEmit`
- `[x]` Backend test suite: no regressions
