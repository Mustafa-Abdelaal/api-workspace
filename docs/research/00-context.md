# Context: what Postboy is

> **Read this first.** Everything a research agent needs to know about Postboy without opening the repo. Facts here were checked against the repo on 2026-12-15. If a brief and this file disagree, this file wins.

## The product in one paragraph

Postboy is a web app plus an Electron desktop app for working with HTTP APIs, used by the owner and a few coworkers on iSupply's own backends (not commercial). It looks like Postman (a tree of folders and endpoints, a request editor, environments, variables) but is **contract-first**: each endpoint has a declared request shape and response shape (its *contract*), every live response is checked against it, and a mismatch is shown as *drift*. It also has **Workflows**: an ordered chain of real endpoint requests, each step with a number of threads (parallel copies) and a delay, with assertions such as "exactly one of fifty simultaneous redemptions succeeds". That is how the team hunts race conditions.

## Who uses it

- The owner: backend lead on a multi-tenant Laravel API (about 120 endpoints) that pushes its OpenAPI file into Postboy on every deploy ("Source Sync").
- Backend developers (edit), frontend, mobile and QA members (mostly run and read). Most people are **switching from Postman** (a few from Apidog), and still have Postman set up, so any friction sends them back.
- Web is the majority. The desktop app exists for `localhost`, VPN and internal hosts.

## The stack

| Part | What |
|:--|:--|
| Backend | Laravel 12, PHP, Sanctum bearer tokens, MySQL. Production: nginx + PHP-FPM. Local: Docker, `php artisan serve`. |
| Frontend | React 19, TypeScript 6, Vite 8, TanStack Query (server data), Zustand (UI state), shadcn/ui on Base UI, Tailwind 4, lucide-react icons, dnd-kit, sonner toasts. Vitest + MSW + Playwright. |
| Desktop | Electron 45, wrapping the same built frontend. |
| Look | Two themes, a light "Wanderer" (desert, hand-drawn) and a dark "Duelist" (HUD, neon), plus an RGB gamer theme. A canvas particle engine ("Sakuga", about 5,000 lines in `frontend/src/lib/sakuga/`) plays optional anime-style effects. The sign-in screen is an animated stage. |
| How it is built | Mostly autonomous AI agents with mechanical gates (lint, types, tests, independent review). The owner decides product and UI. |

## How a request is sent today (matters for the concurrency briefs)

- The **client is the only dispatcher**: the browser or Electron sends requests; the backend normally never sends on its behalf. That is a deliberate rule, so a Workflow's timing is real and not scheduled by a server.
- **One narrow exception already exists**: `POST /api/proxy/dispatch` on Postboy's own server relays **one** request for the **web build**, because browsers block cross-origin calls to most APIs (CORS). It is a plain byte relay, with protection against calls to private addresses (SSRF).
- In the web build, requests to public targets go through that relay, so the browser's connections go to **Postboy's own origin**, not to the target. Requests to `localhost`/private hosts cannot go through the relay.
- In the desktop app, requests go straight from Electron's renderer (Chromium), with CORS switched off. It uses the relay only for a GET that carries a body to a public host (a browser engine cannot send that directly).
- Chromium (browsers and Electron) allows **6 simultaneous connections per host and port over HTTP/1.1**. A Workflow step set to 50 threads is therefore throttled. Whether the throttle applies to the Postboy origin (web) or to the target (desktop) differs, and nobody has measured the web case yet.
- Local dev gotcha: `php artisan serve` handles one request at a time unless started with `PHP_CLI_SERVER_WORKERS=N` and `--no-reload`, which makes a local concurrency test look serial.

## What the owner has already said about concurrency (2026-12-14)

- Wants the **desktop app** to send without the 6 cap, out of the box (*"I can't load-test an app locally"* otherwise).
- Prefers, for the web, a backend tool that takes over *"whenever required concurrent connections is more than the browser's capacity"*.
- Also floated a small standalone helper program (single file, no installs) that the web app talks to.
- The product docs say Workflows are for **correctness, not load benchmarking**. Anything that reads as a load-testing feature is outside the current scope and needs the owner's decision; report it, but label it.

## Hard limits (do not recommend as the answer)

These are product decisions, not oversights. You may name an idea that breaks one, but say which rule and put it last.

- No AI or copilot features, no auto-generated descriptions.
- No scripting engine (no pre-request/post-request scripts) and no programmable assertion language. Assertions are structured rows.
- No realtime multi-user collaboration or live sync, no plugin marketplace, no offline-first design.
- No GraphQL, gRPC, Kafka, SOAP, WebSocket testing (HTTP only).
- No backend-side orchestration of requests beyond the existing single-request relay, unless the owner approves a recorded exception.
- No Postman two-way sync. No mock server, cookie jar, client certificates, HAR/Insomnia import, public docs pages (the owner dropped these on 2026-12-07).
- Contracts and API fields are additive only. Every id is a ULID.

## The owner's taste, as rules

- Postman is the yardstick, not the template: a switcher must lose nothing they relied on, yet Postboy must not read as a "Postman clone".
- Dense, clean, IDE-like. Minimal on-screen text; explanations live in tooltips.
- Form first (typed rows), JSON only when the user asks; JSON is never the only view.
- Useful before impressive: a gap that sends people back to Postman beats polish.
- Effects should be obvious, never encourage sending more requests, and every animation must be cheap to draw in every browser. Smoothness beats a costly detail.
- Secrets are masked wherever others can read them.
- Every moment of friction is a reason to go back to Postman.

## Where to look, if you do have the repo

`PRODUCT.md` (positioning and non-goals), `docs/product/` (users, owner preferences, shipped features, ranked priorities), `docs/backlog.md` (open work), `DESIGN.md` (look, motion budget), `docs/rules/architecture.md` (the relay exception), `docs/decisions/` (design records), `docs/handbook/` (how each feature works).
