# C4 The small helper program pattern, and how others make it safe

> **Read first:** `00-context.md`. **Goal:** decide whether a tiny local program the web app talks to is a good idea, which language and format to ship it in, and how to stop any website from abusing it.

## Why it matters

The owner floated *"a small helper app like a cross-platform script (most compatible setup possible where user can just run it without installing additional stuff)"* so web users without the desktop app can also send a big parallel batch from their own machine. That also reaches `localhost`, VPN and internal hosts, which the server relay cannot. Others have done this: Postman's Desktop Agent, Hoppscotch's browser extension and agent, Insomnia, Requestly's desktop app, and the many "local companion" tools.

## Questions

1. **What exists.** How do Postman Desktop Agent, Hoppscotch (extension and agent), Bruno, Requestly and Yaak solve "web UI, local sending"? Which pieces are open source and readable? What do users complain about?
2. **Browser rules that decide feasibility** (state the current behaviour of Chrome, Edge, Brave, Firefox and Safari in 2026): an `https` page calling `http://127.0.0.1` or `localhost` (mixed content exceptions), Chrome's Private Network Access and Local Network Access permission prompts, CORS preflight to loopback, WebSocket to `ws://127.0.0.1` from an `https` page, Safari's stricter rules. Which browsers can use it with no extra setup?
3. **Security design.** A checklist for a loopback server that can send arbitrary requests: pairing token shown by the helper, origin check, binding to `127.0.0.1` only, rejecting DNS-rebinding (Host header checks), token rotation, what a hostile web page could still try. Real incidents of local helper servers abused by web pages (name a few, with dates) and what fixed them.
4. **Shipping.** Single binary in Go versus Rust versus Node/Bun/Deno compiled executables versus Python (PyInstaller): size, start-up, cross-compiling for Windows, macOS (Intel and Apple Silicon) and Linux, and the cost and process of code signing and macOS notarization for a non-commercial team. What happens to unsigned binaries today on Windows (SmartScreen) and macOS (Gatekeeper)?
5. **Alternatives that avoid a download**: a browser extension (Manifest V3 limits), a PWA with special permissions, `navigator.connection`-style APIs, Chrome's Direct Sockets (Isolated Web Apps). Are any real in 2026?
6. **One protocol for two senders.** If the desktop app and the helper speak the same small protocol (batch in, streamed results out, over one WebSocket), what should that protocol contain (request list, concurrency, release timing, abort, timing data per request)?

## Already known

- Our notes say Safari blocks an `https` page calling `http://127.0.0.1` and Firefox is stricter: confirm or correct this for 2026.
- Order in our backlog: desktop sender first, helper after, and only if the helper can reuse the desktop code.

## Hand back

A go/no-go on the helper with the reasons, a recommended language and packaging, a security checklist ready to become test cases, and the browsers where it would work with no setup.
