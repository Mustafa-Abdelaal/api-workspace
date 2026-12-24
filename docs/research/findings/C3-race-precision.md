# C3 How race-condition tools make requests land at the same instant

Researched 2026-12-16. Measured numbers come from the lab in [`C3-race-precision/`](C3-race-precision/README.md): nginx 1.24 and PHP-FPM 8.3 (64 workers) in one network namespace, senders in another, a 100 µs check-then-act coupon race, 15 runs per row, **spread = first to last moment PHP started a request** (what the target saw). Confidence labels: **verified** (ran it or read the code), **reported** (credible source, not checked), **guess**. Builds on C1 (relay limits) and C5 (desktop sender); it does not redo them.

## Answer in five lines

1. Every serious tool uses the same idea: **send almost all of each request early, hold back a tiny final piece, then release all the final pieces together**. Over HTTP/2 that release fits in one TCP packet (the "single-packet attack"); over HTTP/1.1 it is the last byte on each connection (verified, source code and lab).
2. Published best: single-packet 1 ms median spread for 20 requests across 17,000 km, against 4 ms for last-byte sync (reported, PortSwigger 2023). In the lab the single-packet release left the client in 0.15–0.24 ms and found the race in 15 of 15 runs at 20 and 50 requests, even with emulated per-connection jitter (verified).
3. **A browser can do a usable version today**: give each `fetch` a streaming body, send all but the last byte, then close every stream together. Against an HTTP/2 target this cut Chromium's spread from 6.3 to 1.4 ms (20 requests) and found the race in 14 of 15 runs instead of 3 (verified). It does not work on HTTP/1.1 and needs a request body.
4. The relay as it is now (fresh DNS, TCP and TLS per call) gives 16–41 ms spreads and finds the race in about half the runs; true single-packet and last-byte sync belong in the desktop sender C5 proposed (verified, lab).
5. Adopt in this order: make the timeline report what the target saw, then the browser streaming gate, then single-packet and last-byte modes in the desktop sender. Load tools (k6, Gatling, vegeta, oha, wrk2) offer nothing to copy here (verified, source).

## What I found

### 1. The state of the art

| Tool | What is sent early | What is held back | What releases it | Confidence |
|:--|:--|:--|:--|:--|
| Burp Repeater, "Send group in parallel" | HTTP/2: every request but its final frame. HTTP/1: all but the last byte, one connection per request | Final frame / last byte | Burp sends all held pieces at once. All requests must share host, port and protocol; HTTP/1 keep-alive must be off | reported (docs, updated 2026-12-15) |
| Turbo Intruder, `gate='race1'` + `openGate` | HTTP/1 engine: all but 1 byte (`withHold = 1`, `tcpNoDelay = true`). HTTP/2 (`Engine.BURP2`): headers and body minus the last byte | 1 byte per request | `openGate` writes them back-to-back; HTTP/2 batches them into one packet | verified (`ThreadedRequestEngine.kt` lines 353, 417–421) |
| Turbo Intruder HTTP/3 (added 2026-09-16) | QUIC streams minus a final piece; "single-datagram" or "QPACK blocked-stream" gate | Last datagram / a header-table update | One UDP datagram (~1,500 bytes) | verified (commit bb78515, `race-http3.py`) |
| Kettle's single-packet attack | Headers (no END_STREAM) and body minus last byte, wait 100 ms, Nagle on, a PING to warm | Final DATA frame of each stream | All final frames in one packet; "up to 20–30" requests per packet in his version | reported (2023-08-09) |
| Caido 0.58 Replay pipeline; plugin `amrelsagaei/race` | Sequential or last-byte sync; the plugin adds single-packet over HTTP/2 | Last byte / final frame | Pipeline release | reported (blog 2026-08-24; plugin page) |
| nuclei `race: true` | Copies Turbo Intruder's gate | Same | Same | reported (docs, undated) |
| h2spacex (Python, Scapy) | HTTP/2 single packet; GET by `Content-Length: 1` trick | Final frame | One packet | reported (repo 2026-06-14) |
| Flatt "first sequence sync" | 10,000 requests in IP fragments, first TCP segment withheld | First sequence number | One packet completes them all | reported (2024-08-02). Volume, raw sockets: out of scope |
| race-the-web | Nothing held: one goroutine and a **new connection per request** | Nothing | Goroutines start together | verified (`racer.go`, last commit 2019) |
| Gatling | Virtual users wait at `rendezVous(n)` | Whole requests | When n users arrive, all continue | verified (`RendezVous.scala`) |
| k6, vegeta, oha, wrk2 | Rate pacing only (`--batch` 20 / 6 per host in k6; `--burst-delay` in oha; constant rate with latency correction in wrk2) | Nothing | A timer | verified (source) |

Plain words: the network adds a different delay to each connection, and connection set-up adds more. Holding back a few bytes means the slow part (set-up and most of the sending) is over before the clock starts, and the release is so small that it arrives almost at once. Putting every request on **one** HTTP/2 connection removes the "different delay per connection" problem entirely.

### 2. Which techniques work from where

| Technique | Browser `fetch` (web build, renderer) | Desktop (Node in Electron) | Helper or raw sockets |
|:--|:--|:--|:--|
| Loop of `fetch` (today) | Yes | Yes | — |
| Pre-warmed connections, then send all | HTTP/2 yes (one connection); HTTP/1.1 capped at 6 (C1) | Yes | — |
| **Streaming-body gate** (hold the last byte of each body) | **Yes on HTTP/2**, Chromium 105+, needs `duplex: 'half'`, a body (not GET), a CORS preflight cross-origin. Fails on HTTP/1.1 ("Failed to fetch") | Yes (renderer) | — |
| Last-byte sync, HTTP/1.1 | No (a browser cannot hold an HTTP/1.1 body) | Yes, plain `tls` sockets | — |
| Single-packet, HTTP/2 | Close but not exact: Chromium decides framing | Yes, Node `http2` with own socket; one write | — |
| HTTP/3 gates | No | No stable QUIC in Node (guess) | Yes |
| First-sequence sync | No | No | Root and packet filtering |

`keepalive: true` only lets a request outlive the page and caps the body at 64 KB; it does not help timing (guess, not tested). Chrome's own article (written 2020-07-22, still current for Chromium 156 in this lab) says streaming bodies need HTTP/2+, always preflight, and that Safari has the API on `Request` but not `fetch`; Firefox is not mentioned (reported). Verified in the lab: the gate held behind nginx because nginx reads the whole body before handing it to PHP-FPM (`fastcgi_request_buffering` on by default), so PHP never starts early.

### 3. How tight is tight

Published (all reported): Kettle, 20 requests Melbourne to Dublin: last-byte median 4 ms (σ 3 ms), single-packet 1 ms (σ 0.3 ms), "4 to 10 times more effective"; replicating a race took ~30 s instead of >2 h (2023-08-09). Flatt: 10,000 requests in ~166 ms at ~250 ms latency (2024-08-02). Turbo Intruder's HTTP/3 code notes the single-datagram gate failed to hold on 21 of 94 hosts and the QPACK gate on none of 93 (2026). I found no other published spread numbers.

Measured here, median spread in ms [min–max], "found" = runs of 15 where more than one request won (verified):

| Sender | 20, direct | 50, direct | 20, jitter | 50, jitter |
|:--|:--|:--|:--|:--|
| HTTP/1.1 new connection each | 5.0, 9 found | 15.7, 10 | 9.2, 7 | 16.8, 9 |
| HTTP/1.1, 6 connections (browser model) | 2.8, 15 | 6.5, 15 | 72.9, 6 | 191.3, 8 |
| HTTP/1.1 warmed connections | 1.0, 15 | 2.4, 15 | 5.1, 12 | 5.4, 12 |
| HTTP/1.1 last-byte sync | 1.2 [0.6–1.9], 15 | 2.9, 15 | 4.4 [2.1–6.1], 10 | 5.0, 14 |
| HTTP/2 burst, one warm connection | 0.9, 15 | 2.5, 15 | 1.0, 15 | 2.1, 15 |
| **HTTP/2 single packet** | **0.9 [0.6–1.3], 15** | **2.3, 15** | **0.9, 15** | **2.2, 15** |
| Browser `fetch` loop, HTTP/2 | 6.3, 3 | 17.7, 3 | 4.7, 8 | 10.9, 7 |
| Browser `fetch` loop, HTTP/1.1 | 7.8, 4 | 20.3, 2 | 73.8, 4 | 198.1, 9 |
| **Browser streaming gate, HTTP/2** | **1.4 [0.9–2.0], 14** | **5.3, 14** | **2.6, 15** | **7.1, 12** |
| Relay as today (via a stand-in) | 16.0, 7 | 41.0, 9 | — | — |
| Relay + streaming gate | 8.9, 8 | 28.6, 10 | — | — |

"Jitter" = an emulated long path, 20 ms + 0–5 ms random delay per connection. The single-packet release was one client write: 222 bytes at 20 requests, 522 at 50 (verified, tcpdump), so Postboy's 50-thread maximum fits one packet. About 1 ms (20) and 2.3 ms (50) is this 4-core box's own floor, which is why the best senders tie on the direct path. On a real long path, multi-packet bursts can split, so the HTTP/2 burst may not keep up with single-packet as it did here (guess).

How targets take it: PHP-FPM gives each request its own worker, so the race reaches PHP only if there are enough free workers (default `pm.max_children` is 5, per C1). With PHP's file sessions, requests sharing a session ID run one after another (reported, PHP manual notes; Kettle). Node runs one request at a time per process but still interleaves at every `await`, so check-then-act code with an `await` between is open to races (reported, Kettle; guess for detail).

### 4. What a good race test reports

Burp shows a send order indicator and each response; Turbo Intruder's benchmark scripts compute best, mean, median and range of the **server-reported** spread, and its HTTP/3 engine counts gates that did not hold and the client's own release time; Caido's plugin lists status and round-trip time per request; race-the-web groups identical responses with counts (verified/reported as in §1).

Postboy's timeline today records `firedAtMs` **before** `fetch` returns control, so it shows all threads starting together even when they left seconds apart (C5 found up to 4 s) (verified, `useRunScenarioSuite.ts`). To make it trustworthy:

1. Show **what the target saw**: if the response carries a start time (for example a `Server-Timing` entry or a header the user names), plot it and print the spread. This is the only number that proves alignment (guess, design).
2. Show the client's **release span** and the **protocol and connection** each request used (`nextHopProtocol`; Resource Timing gives `requestStart`, but cross-origin values are 0 without `Timing-Allow-Origin`) (reported, MDN 2026-10-27).
3. Count **replies that arrived before release**: the gate did not hold, so the result is not a race test.
4. Show **winners count and response order**, grouped by status and body, as race-the-web does.
5. Say "no race found" only with the spread next to it, and link the checklist in §5.

### 5. Pitfalls that fake or hide a race: checklist before trusting "no race found"

- **Cold connections**: DNS, TCP and TLS per request added 5–16 ms here. Warm first (one throwaway request per connection) (verified).
- **The 6-connection cap on HTTP/1.1** turns 50 threads into waves: 73–191 ms on the jitter path (verified; C1).
- **The relay** reopens a connection per call and allows 60 calls a minute per user, so two 50-thread runs in a minute hit 429 (verified, `ProxyService.php`, `AppServiceProvider.php`).
- **Too few server workers**: PHP-FPM default 5, `php artisan serve` one unless `PHP_CLI_SERVER_WORKERS` (C1, 00-context).
- **Gate that does not hold**: a redirect, a static file, a 405 or a server that answers before reading the body replies early (reported, Turbo Intruder code). Postboy should detect this, not hide it.
- **Same session or token**: PHP's native sessions lock per session ID; Laravel locks only when a route uses `->block()`, which needs a cache driver with atomic locks (reported, Laravel 12 docs). Use separate sessions when testing a per-user limit, the same one when testing per-session state.
- **Cache locks and `throttle`** middleware on the target can serialize by design: that is a fix working, not a missed race.
- **Database snapshot reads**: InnoDB's default REPEATABLE READ reads a snapshot taken at the first read; a check that uses `SELECT ... FOR UPDATE` or READ COMMITTED behaves differently (reported, MySQL 8.4 manual).
- **Gateways** that route per connection or per session to different back-ends; warm the connection with harmless requests first (reported, Kettle).
- **A tiny test server** with more workers than cores stretches the window and finds races that production may not have (verified, lab caveat).
- **Body-less requests**: the browser gate needs a body; a GET cannot use it (verified).

### 6. Learning path

1. James Kettle, "Smashing the state machine" (paper and Black Hat USA 2023 talk, 2023-08-09): the method (predict, probe, prove) and both sync techniques. Read first.
2. Turbo Intruder's `race-single-packet-attack.py` and `benchmark-h2-race.py` (current to 2026-11-13): short, readable, and measure what Postboy should measure. Optional third: "QUIC-er Races" (Springer, 2026) for where HTTP/3 is going.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| A. Honest timeline (§4) | Users see real spread and gate failures | Small (guess: 2–4 days) | Needs target to expose a timestamp for the best number | None |
| B. Browser streaming gate, HTTP/2 targets | 3–4× tighter, race found 14/15 vs 3/15 (lab) | Small (guess: 2–3 days), inside the step's thread setting | HTTP/2 and body only; servers that need `Content-Length` may refuse (guess); cross-origin preflight on web | None |
| C. Desktop sender: single-packet (HTTP/2) and last-byte with warm connections (HTTP/1.1) | Burp-level alignment, 0.15–0.24 ms release (lab) | Medium, on top of C5's sender (backlog CONCURRENCY-DESKTOP-SENDER) | Own HTTP/2 framing code to maintain | None |
| D. Relay connection reuse (PHP 8.5 `curl_share_init_persistent`) + HTTP/2 relay origin + gate | Somewhat tighter web runs to public targets | Small–medium; needs PHP 8.5 (app allows ^8.2) | Reuse is per FPM worker, so cold connections remain (guess) | None, still one request per call |
| E. Batch relay: server receives all N and fires them single-packet | Tightest from the web build | Medium | Server-side load, abuse | **Backend orchestration beyond single-request relay** |
| F. Local helper with raw packets, HTTP/3 gates | Edge cases | Large | Install, permissions | Helper is backlog P3; first-sequence sync is volume |

## Recommendation and the cheapest test to prove it

1. **A, honest timeline first.** Everything else is unprovable without it. *Test (1 hour):* run a 20-thread step from Postboy against `rig/race.php` (it returns `X-Arrive-Ns`) and compare the timeline with the arrivals log.
2. **B, streaming gate** whenever threads > 1, the method has a body and the connection is HTTP/2 (check `nextHopProtocol` on a warm-up request; fall back to today's loop otherwise). It adds no simulation, so it fits "deterministic, not simulated". *Test (1 day):* behind a flag in `useRunScenarioSuite.ts`, 15 runs against a staging Laravel endpoint on HTTP/2 with a known race; adopt if race-found rate beats today's by 2× and no gate failures show.
3. **C, desktop sync modes** as a step choice ("line up: off / last-byte / single packet", default automatic by protocol). *Test (1 day):* port `h2SinglePacket` from `client/senders.mjs` into C5's utility-process prototype and run it over a real long path (two cloud regions).
4. **D** only if web-build users test public targets a lot. *Test (half a day):* PHP 8.5 relay with a persistent share handle, rerun `VIA=relay`.
5. **E and F last**: E breaks the single-request relay rule and needs an owner decision.

## What I could not find out

- Any published spread for browser streaming bodies, for Caido, or for HTTP/3 gates; Burp's own measured numbers beyond Kettle's 2023 post.
- CyberArk's QuicDraw (HTTP/3 race tool): its pages refused automated reading and the clone failed.
- Real long-distance behaviour: the lab path is emulated, and only on one 4-core machine.
- Whether Electron with web security off skips the streaming preflight, and how Firefox and Safari behave (not tested).
- How many real targets refuse a body without `Content-Length` (HTTP/2 sends none until the end).

## Sources

| Link | Date (age) | Used for |
|:--|:--|:--|
| [Kettle, Smashing the state machine](https://portswigger.net/research/smashing-the-state-machine) | 2023-08-09, updated 2023-09-18 (3 years) | Technique, 1 ms vs 4 ms, pitfalls, method |
| [Black Hat USA 2023 slides](https://i.blackhat.com/BH-US-23/Presentations/US-23-Kettle-Smashing-the-state-machine.pdf) | 2023-08 | Learning path |
| [Kettle, single-packet follow-up](https://portswigger.net/research/the-single-packet-attack-making-remote-race-conditions-local) | 2023-10-18 | HTTP/3, pipelining, Repeater behaviour |
| [Burp Repeater: send group](https://portswigger.net/burp/documentation/desktop/tools/repeater/send-group) | read 2026-12-16, page updated 2026-12-15 | Repeater rules |
| [Turbo Intruder repo](https://github.com/PortSwigger/turbo-intruder) | head a6c9a49, 2026-11-13 | Gate code, HTTP/3 engine, benchmarks |
| [Caido v0.58.0](https://www.caido.io/blog/2026-08-24-release-v0-58-0/) | 2026-08-24 | Replay pipeline sync |
| [amrelsagaei/race plugin](https://github.com/amrelsagaei/race) | stored copy 2026-10-10 | Caido single-packet |
| [h2spacex](https://github.com/nxenon/h2spacex) | b7bd83e, 2026-06-14 | Python single-packet |
| [QUIC-er Races paper](https://link.springer.com/article/10.1007/s10207-026-01258-6) | 2026 | HTTP/3 learning path |
| [Flatt Security, first sequence sync](https://flatt.tech/research/posts/beyond-the-limit-expanding-single-packet-race-condition-with-first-sequence-sync) | 2024-08-02 | Volume technique |
| [race-the-web](https://github.com/TheHackerDev/race-the-web) | f727eb5, 2019-10-16 (7 years, unmaintained) | Connection-per-request baseline |
| [k6](https://github.com/grafana/k6) / [Gatling](https://github.com/gatling/gatling) / [vegeta](https://github.com/tsenart/vegeta) / [oha](https://github.com/hatoo/oha) / [wrk2](https://github.com/giltene/wrk2) | 2026-12-15 / 2026-12-11 / 2026-11-16 / 2026-12-15 / 2019-09-23 | Pacing and barriers, no withholding |
| [Chrome: streaming requests](https://developer.chrome.com/docs/capabilities/web-apis/fetch-streaming-requests) | 2020-07-22 (6 years; behaviour confirmed in lab) | Browser gate rules |
| [MDN: Resource timing](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API/Resource_timing) | modified 2026-10-27 | Cross-origin timing limits |
| [nginx fastcgi module](https://nginx.org/en/docs/http/ngx_http_fastcgi_module.html#fastcgi_request_buffering) | read 2026-12-16 | Why the gate holds |
| [Laravel 12 sessions](https://laravel.com/docs/12.x/session) | read 2026-12-16 | Session blocking |
| [PHP session_start](https://www.php.net/manual/en/function.session-start.php) | read 2026-12-16 | Native session locks |
| [PHP curl_share_init_persistent](https://www.php.net/manual/en/function.curl-share-init-persistent.php) | read 2026-12-16, PHP 8.5 | Option D |
| [MySQL 8.4 consistent reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-consistent-read.html) | read 2026-12-16 | Snapshot pitfall |
| Postboy code: `useRunScenarioSuite.ts`, `ProxyService.php`, `AppServiceProvider.php`, `HasScenarioStepRules.php` | 81bc4ef, 2026-12-16 | Today's behaviour, 50-thread max |
| [This lab](C3-race-precision/README.md) | 2026-12-16 | All measured numbers |
