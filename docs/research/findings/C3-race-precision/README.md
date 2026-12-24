# C3 lab: how close together do requests land?

Scratch lab behind [`../C3-race-precision.md`](../C3-race-precision.md). Run on 2026-12-16.

## What it measures

`rig/race.php` is a coupon endpoint with a real check-then-act race: it reads a state file, sleeps
`w` microseconds (the race window, 100 µs in every result here), then marks the coupon used. Each
request logs `hrtime()` at the moment PHP starts running it. For each run the bench reads that log:

- **spread** = last PHP start minus first PHP start, in ms. This is what the target saw, not what
  the client thinks it sent.
- **wins** = how many requests got 200. More than 1 means the race was found.
- **client release span** = time the sender itself took to let the batch go.
- **replies before release** = a reply that came back while the gate was still shut (the gate did
  not hold). Zero in every run here.

Each row is 15 runs; p50, min and max are over the runs.

## Set-up

| Part | Version |
|:--|:--|
| Host | Linux 6.18, 4 vCPU (a cloud container) |
| Path | veth pair between two network namespaces (`rig/netns.sh`), 10.77.0.1 to 10.77.0.2 |
| Target | nginx 1.24 (HTTP/2 on :443, HTTP/1.1 only on :8443) to PHP-FPM 8.3.6, `pm = static`, 64 children |
| Node senders | Node 22.23.5, `client/senders.mjs` |
| Browser senders | Electron 45.8.0 renderer (Chromium 156), `browser/main.js` loading `rig/page.html` same-origin |
| Long-path stand-in | `client/jitterproxy.mjs`: delays each client-to-server chunk by 20 ms + 0 to 5 ms, per connection, in order. `tc netem` is not in this kernel |

Senders (`client/senders.mjs`):

| Name | What it does |
|:--|:--|
| `h1Cold` | New TLS connection per request, request written as soon as it connects |
| `h1Six` | 6 keep-alive connections, requests queue behind them (a browser on HTTP/1.1) |
| `h1Warm` | N connections opened and warmed with one request first, then all N requests written in one loop |
| `h1LastByte` | Warm connections, all but the last byte written, wait 100 ms, then all last bytes written |
| `h2Burst` | One warmed HTTP/2 connection, N full requests in one tick |
| `h2SinglePacket` | One warmed HTTP/2 connection, N streams with headers and body minus last byte, wait 100 ms, PING, then every last DATA frame in one write |

Browser senders (`rig/page.html`): `burst` is today's Postboy pattern (N `fetch` calls in a loop);
`streamGate` gives each `fetch` a `ReadableStream` body with `duplex: 'half'`, sends all but the last
byte, waits 300 ms, then pushes the last byte and closes every stream in one loop. `relayBurst` and
`relayGate` do the same through `rig/relay.php`, a stand-in for `POST /api/proxy/dispatch` that makes
a fresh cURL HTTP/1.1 connection to the target per call, as `ProxyService` does today.

## How to rerun

Needs root (network namespaces), nginx, php8.3-fpm, Node 22+, and for the browser part xvfb.

```sh
sh rig/netns.sh && sh rig/up.sh          # up.sh makes a self-signed cert on first run
cd client
node bench.mjs 20 15 100 direct          # all Node senders, N=20, 15 runs, 100 µs window
node bench.mjs 50 15 100 direct
ip netns exec srv node jitterproxy.mjs 10.77.0.2 9443 443 20 5 &
ip netns exec srv node jitterproxy.mjs 10.77.0.2 9444 8443 20 5 &
node bench.mjs 20 15 100 jitter
cd ../browser && npm install
env -u NODE_OPTIONS K=15 VIA=direct xvfb-run -a ./node_modules/electron/dist/electron --no-sandbox main.js
```

`VIA` takes `direct`, `jitter` or `relay`. `node onepacket.mjs` sends one single-packet release so
`tcpdump -i veth-c` can show the release is one write (222 bytes at N=20, 522 at N=50, 2,022 at
N=200, each after a 39-byte PING).

## Results

`results/res-direct.jsonl`, `results/res-jitter.jsonl`, `results/res-browser.jsonl`,
`results/res-relay.jsonl`. One line per sender and N. A first jitter run was spoiled by two benches
running at once and is not kept.

## Limits of this lab

- One machine, 4 cores. With 50 PHP workers on 4 cores the CPU is oversubscribed, which stretches
  the race window and makes wins easier to get than on a real server. Compare senders with each
  other, not with production.
- About 1 ms at N=20 and 2.3 ms at N=50 is this box's own floor (nginx and FPM handing out the
  work), so the best senders all hit it on the direct path.
- The jitter proxy delays whole chunks in order. It models "each connection has its own path delay"
  but not packets being reordered or split, so `h2Burst` looks as good as `h2SinglePacket` here,
  which a real long path may not repeat.
- No real long-distance path was tested.
