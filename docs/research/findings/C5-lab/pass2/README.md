# C5 lab, second pass

Run 2026-12-17 on Linux (container, 4 vCPU, loopback). It extends the first-pass lab in [`../README.md`](../README.md), which is left as it was.

**Versions:** Electron 45.8.1 (Chrome 156.0.8078.157, Node 24.24.0, bundled undici 7.30.4), undici 8.14.1 from npm, Go 1.27.5 with `golang.org/x/net` v0.65.0.

## Setup

```bash
npm i electron@45.8.1 undici@8.14.1      # in a scratch folder with these files
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 \
  -subj /CN=localhost -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
(cd gotarget && go build -o target . ) && cp cert.pem key.pem gotarget/
(cd gotarget && ./target -streams 250) &       # :18090 plain HTTP/1.1, :18453 TLS h1+h2, :18454 TLS HTTP/1.1 only
node delayproxy.js 18501 127.0.0.1:18454 10 &  # adds 10 ms each way (RTT 20 ms) for the phase tests
node delayproxy.js 18502 127.0.0.1:18453 10 &
(cd gosender && go build -o sender . )
```

The Go target is multi-core, so it does not set the floor for arrival spread the way the first pass's single-threaded Node server did. It holds each `/d?ms=500` request 500 ms and reports peak in flight, distinct connections, OPTIONS requests and protocols at `/stats` (`/reset` clears them). On a desktop OS drop `xvfb-run -a` and `--no-sandbox`.

## Experiments

| Id | Script | Run | Question | Results |
|:--|:--|:--|:--|:--|
| E1 | `app1.js` | `HANDLERS=1 ICL=127.0.0.1 xvfb-run -a npx electron --no-sandbox app1.js` | Does the switch still work with the app's real CORS handlers (copied from `electron/main.js`), and what do they cost the main process? | `results-switch-app-handlers.jsonl` |
| E1b | `app1b.js` | `xvfb-run -a npx electron --no-sandbox app1b.js` | Does a JSON POST send a CORS preflight from a `file://` page (production) and from an http page (dev mode)? | in `results-switch-app-handlers.jsonl` (`test: preflight`) |
| E3 | `phases.js` | `PORT=18501 N=4 DNS_DELAY=15 ELECTRON_RUN_AS_NODE=1 npx electron phases.js` (add `H2=1` and port 18502 for HTTP/2) | Can undici give DNS, connect, TLS, wait and download per request? Checked against a known 20 ms RTT and 200 ms server hold | `results-phases-undici.jsonl` |
| E3c | `app3c.js` | `xvfb-run -a npx electron --no-sandbox app3c.js` | Does the page see Resource Timing detail from a `file://` origin? | `results-resource-timing.jsonl` |
| E4 | `e4.js` | `STREAMS=250 ELECTRON_RUN_AS_NODE=1 npx electron e4.js` (target started with the same `-streams`) | undici over TLS: HTTP/2 streams per connection, fresh-TLS HTTP/1.1 bursts and their CPU | `results-undici-tls-h2.jsonl` |
| E5 | `app5.js` + `child3.js` | `ICL=127.0.0.1 NS=50,200,500 xvfb-run -a npx electron --no-sandbox app5.js` | Electron `net.fetch` inside a `utilityProcess` (no session, `defaultSession`, a partition) against undici in the same kind of process | `results-utility-net.jsonl` |
| E6 | `app6.js` | `ICL=127.0.0.1 xvfb-run -a npx electron --no-sandbox app6.js` | Is Chromium capped against an HTTP/2 target? Against an HTTP/1.1-only TLS target? | `results-chromium-tls-h2.jsonl` |
| E6b | `app6b.js` | target with `-streams 100`, then `xvfb-run -a npx electron --no-sandbox app6b.js` | What caps Chromium when the server allows only 100 streams? | `results-chromium-tls-h2.jsonl` (`streamsLimit: 100`) |
| E7 | `app7.js` + `child4.js` | `ulimit -Sn 256; ulimit -Hn 4096; xvfb-run -a npx electron --no-sandbox app7.js` | What file-descriptor limit do main and a utility process end up with, and do 500 sockets open? | `results-fd-limits.jsonl` |
| E8 | `app8.js` + `gosender/` | `xvfb-run -a npx electron --no-sandbox app8.js` | A Go sidecar sender (child process, JSON lines over stdio, `httptrace` timings) | `results-go-sidecar.jsonl` |
| E9 | `app9.js` | `xvfb-run -a npx electron --no-sandbox app9.js` | Can hosts be added to the switch at run time, without a restart? | `results-runtime-hosts.jsonl` |
| E10 | `app10.js`, `app5.js` | `FEAT='HappyEyeballsV3:max_stream_per_group/250/max_stream_per_pool/1000' NS=50,200 xvfb-run -a npx electron --no-sandbox app10.js` (and `app5.js` with the same `FEAT`) | Does Chromium's own pool setting lift the cap for every host, in the page and in a utility process with no session? | `results-feature-params.jsonl` |

## What the columns mean

- `serverPeakInflight`: most requests the server held at once. 6 means the cap applied.
- `arrivalSpreadMs`: first to last request arrival at the server.
- `conns`: distinct TCP connections the server saw. `protos`: HTTP versions it saw.
- `mainLoopDelayMaxMs`: Electron main-process event-loop delay during the burst (`perf_hooks.monitorEventLoopDelay`).
- `utilityPeakRssMB`, `sidecarPeakRssMB`: peak resident memory of the sending process.
- `clientCpuMs` (E4): user + system CPU of the sending process during the burst.
- Phases (E3): `dns` from the connector's `lookup` event, `connect` to `connect`, `tls` to `secureConnect`, `sentAfterCall` from the JS call to `undici:client:sendHeaders`, `wait` from there to `undici:request:headers`, `download` to `undici:request:trailers`.

## Limits

Linux only, loopback with a userspace delay proxy instead of a real network, no IPv6, no Windows or macOS run, no packaged build (the `file://` findings come from `loadFile` in a dev run). `cert.pem`, `key.pem` and the built Go binaries are not committed.
