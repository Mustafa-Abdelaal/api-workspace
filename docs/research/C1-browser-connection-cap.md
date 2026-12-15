# C1 Every way past the browser's 6 connections per host

> **Read first:** `00-context.md`. **Goal:** a ranked list of ways to get a browser page to have 50 or more requests in flight at once, with proof each one works.

## Why it matters

A Workflow step with 50 threads should hit the target API with 50 requests at the same moment. Chromium holds a limit of 6 connections per host and port on HTTP/1.1, so the rest queue and the race never happens. The owner accepted a smaller vision because no way past it was found. In the web build the browser talks to **Postboy's own server** (which relays the request), so the cap applies to that hop, and the hop's protocol decides the limit.

## Questions

1. **HTTP/2 and HTTP/3 to our own origin.** With HTTP/2 on the Postboy origin, how many requests can a Chromium page keep in flight (the server's `SETTINGS_MAX_CONCURRENT_STREAMS`, the browser's own limits)? Does `fetch()` really multiplex 50 or 100 requests over one connection in Chrome, Firefox and Safari? Is there any cap we would still hit (per-connection stream limit, per-page limit, the "6 per host" counted even for HTTP/2 in some cases, proxy settings)? Measure, don't assume.
2. **Other ways in the browser**: several hostnames pointing at the same server (domain sharding, `a.postboy.example`, `b.postboy.example`), `fetch` with `keepalive`, Service Worker or Shared Worker fetches, `WebTransport`, WebSocket or SSE carrying many requests inside one connection (the page sends one message, the server fans it out), `Request` priority hints. For each: does it lift the cap, and is it still the *client* dispatching in a way the product rules accept?
3. **What the target sees.** With HTTP/2 to our origin and our server relaying, does the target get 50 requests at the same moment, or do they arrive staggered by the relay? (Overlaps with C2 and C3: only note the browser-side part here.)
4. **Direct browser to target (no relay)**: does the cap apply per target host? What changes when the target speaks HTTP/2 or HTTP/3 itself (many local dev servers are HTTP/1.1 only)?
5. **Browser differences.** Chrome, Brave, Firefox, Safari, and Electron's Chromium: the same, or different, limits and behaviours? Any enterprise policy or flag that raises the cap, and is it usable by an end user?
6. **How to measure it**: the smallest test page and server a developer can run to see how many requests are truly in flight (a server that counts open connections and logs arrival times).

## Already known

- Chromium allows 6 per host and port on HTTP/1.1 (the owner knows this; confirm the exact current numbers and any per-process or global caps, and say if they changed recently).
- Electron has the same cap in the renderer, and Electron's own `net` module has it too (stated in our notes, unverified: confirm). Electron's Node side (`http`, `undici`) has none; that is C5.
- A proposal to serve the proxy origin over HTTP/2 is already in our backlog as "cheaper, no rule broken". Nobody has measured it.

## Limits

The client stays the one that decides when each request is sent. A solution where the server decides timing is a different brief (C2).

## Hand back

A table of options with a verdict on each (*works, partly, no*), a measured result for HTTP/2 if you can run it, and the cheapest spike the team should run first.
