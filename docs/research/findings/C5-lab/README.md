# C5 lab: scripts and raw results

Scratch lab behind `../C5-desktop-sending-engine.md`. Run on 2026-12-16 in a Linux container (Ubuntu 24.04, 4 vCPU, 15 GB), loopback only, under `xvfb-run`.

The second pass (2026-12-17: TLS and HTTP/2 targets, phases, Electron `net` in a utility process, file-descriptor limits, a Go sidecar, Chromium's HappyEyeballsV3 setting) is in [`pass2/`](pass2/README.md).

**Versions:** Electron 45.8.0 (Chrome 156.0.8078.149, Node 24.24.0, bundled undici 7.30.4), undici 8.14.1 from npm. Self-signed `key.pem`/`cert.pem` are not committed: make them with `openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj /CN=localhost -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"`.

## How to rerun (about 10 minutes)

```bash
npm i electron@45.8.0 undici@8          # in the folder above this one
node server.js 18080 &                  # HTTP/1.1 target: holds each request ?ms=, counts peak in flight, records arrival times
node h2server.js 18443 &                # HTTP/2 target (TLS), for parity.js
xvfb-run -a npx electron --no-sandbox main.js                    # 7 senders x 50/200/500 (results-burst.jsonl)
SIZE=262144 NS=500 MS=200 ONLY='undici|global fetch|node http' xvfb-run -a npx electron --no-sandbox main.js   # 125 MB of bodies
xvfb-run -a npx electron --no-sandbox main2.js                   # body delivery to the page (results-ipc.jsonl)
ICL=127.0.0.1 ONLY='renderer|net.fetch' xvfb-run -a npx electron --no-sandbox icl.js   # --ignore-connections-limit
xvfb-run -a npx electron --no-sandbox icl2.js                    # the switch picked up by a new session at run time
ELECTRON_RUN_AS_NODE=1 npx electron timing.js                    # wire timings vs naive timings
ELECTRON_RUN_AS_NODE=1 npx electron release.js                   # how close together requests arrive
xvfb-run -a npx electron --no-sandbox parity.js                  # GET body, HTTP/2, self-signed, proxy, system CAs
```

On a desktop OS drop `xvfb-run -a` and `--no-sandbox`.

## What the columns mean

- `serverPeakInflight`: most requests the server held at once. 6 means the cap applied.
- `arrivalSpreadMs`: first to last request arrival at the server.
- `mainLoopDelayMaxMs` / `P99`: Electron main-process event-loop delay during the burst (`perf_hooks.monitorEventLoopDelay`). The main process routes window input and IPC, so a long delay is felt as a stalled app.
- `rendererFrameGapMaxMs`, `framesOver50ms`: longest gap between animation frames in a page running a canvas animation.
- `ttfb*` (main.js): time from the call to response headers, as JS sees it. `wireWait*` (timing.js): from undici's `undici:client:sendHeaders` to `undici:request:headers`, which excludes queueing.

## Limits of this lab

Loopback only (no real network latency or TLS handshakes in the burst tests), one Linux machine, a single-threaded Node test server (which sets the floor for arrival spread), no Windows or macOS run, IPv6 not testable in the container.
