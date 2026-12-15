# C5 Sending from the desktop app without the 6 cap

> **Read first:** `00-context.md`. **Goal:** pick the best way for the desktop app to send many parallel requests, and say whether the app shell itself should change.

## Why it matters

The owner said the desktop app MUST send without the cap out of the box, because without it he cannot load-test his own backend locally. The app is Electron 45 and the request code lives in the web page (renderer), where Chromium applies 6 per host. Our plan is to move sending into Electron's main process using Node's `http` or `undici`, and stream results to the page.

## Questions

1. **Electron route.** Compare, for sending 50 to 500 requests in parallel with accurate per-request timing: Node `http`/`https` agents (`maxSockets`), `undici` (`Pool`, `Agent`, HTTP/2 support, pipelining), Electron's `net` module, `utilityProcess` (a separate Node process), and a worker thread. Which keeps the UI smooth? How to stream response bodies to the page over IPC without copying large buffers (MessagePorts, structured clone, transferable)?
2. **Timing accuracy.** Does Node's event loop add jitter when 200 sockets open at once? How do you measure true time to first byte and total time (`performance.now`, `undici` diagnostics channel, socket events)? How close to simultaneous can the releases be (links to C3)?
3. **Feature parity** with what the page sends now: cookies, redirects, proxies and system proxy settings, corporate CA certificates and custom CAs, TLS options, HTTP/2 to the target, compression, multipart and binary bodies, request cancel, timeouts, large response limits. Which are free in Node and which need work? Anything Chromium gave us for free that we would lose (system proxy and certificate store are the usual ones)?
4. **Security.** The bridge between page and main process: what must the sender refuse (it is a request-sending service inside the app; only the app's own window may call it), preload and `contextIsolation` practice, sandboxing, what to log.
5. **Should the shell change?** Tauri 2 (Rust, `reqwest`/`hyper`), Wails (Go), Electrobun, Neutralino, a Chromium-less approach: what would moving cost for a small team with a React app that already works in Electron? What would it buy (size, memory, native networking without the cap, updates, security model), and what would it break (Chromium-only features the web app relies on, rendering differences, testing with Playwright)? A clear *stay or move* with the break-even.
6. **Updates and signing.** Auto-update and code signing options for each choice on Windows, macOS and Linux, for a team of a few people.

## Already known

- Current app version 1.4.0, Electron 45, a CORS passthrough in `electron/main.js`, a private bridge (`preload.js`) to the page.
- Desktop users reach `localhost`, VPN and internal hosts, which is why it exists.
- Load-test reporting (percentiles, charts) is out of the current scope; the owner decides later. The sender and a "how many at once" setting are in.

## Hand back

A ranked recommendation (probably "Node main process with undici" or something better you find), the numbers behind it, and a short stay-or-move verdict on the shell with the cost estimate in team-weeks.
