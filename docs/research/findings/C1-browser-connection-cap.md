# C1 How many requests can a browser have in flight at once, and how do we raise that cap?

Research date: 2026-12-16. Every claim carries a label: **verified** (I read the source code, an official doc, or measured it myself), **reported** (someone else says so, I did not check it), **guess** (my judgement). Source numbers like [S3] point to the list at the end.

Measurements were made with `curl` and `h2load` against the probe and rig in [`C1-browser-connection-cap/`](C1-browser-connection-cap/), not with a real browser: this sandbox cannot download a browser. The page in that folder runs the same test in Chrome, Firefox or Safari in about an hour (see "Recommendation").

## Answer in five lines

1. The "six at a time" cap is Chromium's and Firefox's HTTP/1.1 limit per host; over HTTP/2 one connection carries up to 100 streams before the server speaks and up to 256 after, in Chromium (verified in source [S1][S2]).
2. Postboy's relay origin is served as HTTP/1.1 today (the DEPLOYMENT.md nginx block has no `http2`, and certbot does not add it [S20][S17]), so the web build is stuck at 6 parallel relay calls. One nginx line fixes that.
3. HTTP/2 alone is not enough: the next caps behind it are PHP-FPM's default `pm.max_children = 5` (measured: 50 parallel requests ran 5 at a time, 11.5 s instead of 1 s) and the relay's rate limit of 60 calls a minute per user (verified [S18][S21]).
4. With nginx on HTTP/2, `pm.max_children` raised to 64 and the throttle lifted, 50 parallel relay calls all started within 9 ms (measured with curl, not a browser). This keeps the client as the only dispatcher.
5. Nothing else in the browser lifts the cap cleanly: workers, keepalive and priority hints share the same pool; sharding works but costs DNS, certificates and CORS preflights; WebSocket or WebTransport fan-out would make the server the dispatcher, which the rules forbid.

## What I found

### 1. HTTP/2 and HTTP/3 to our own origin

| Fact | Value | Confidence |
|---|---|---|
| Chromium HTTP/1.1 sockets per group (scheme + host + port + privacy mode + partition key) | 6 | verified [S1] |
| Chromium sockets per pool (whole profile) | 256 | verified [S1] |
| Chromium HTTP/2 streams before the server's SETTINGS frame | 100 | verified [S2] |
| Chromium HTTP/2 stream ceiling after SETTINGS | min(server value, 256); extra requests queue, no second connection | verified [S2] |
| Firefox HTTP/1.1 per server | 6, pref `network.http.max-persistent-connections-per-server` (1 to 255) | verified [S9] |
| Firefox HTTP/2 streams | 100 until the server says otherwise, then the server's value | verified [S10] |
| nginx default `http2_max_concurrent_streams` | 128 | verified [S15] |
| Browsers speak HTTP/2 only over TLS (no `h2c`) | so `http://localhost` is always HTTP/1.1 | verified [S2], reported for Safari |

Measured (2026-12-16, Node 22 probe, curl 8.5 / nghttp2 h2load):

| Run | Client | In flight at once | TCP connections | Wall time for 50 × 1 s |
|---|---|---|---|---|
| Probe, HTTP/2, port 8443 | curl, 50 multiplexed | 50 | 1 | 1.02 s |
| Probe, HTTP/1.1 over TLS, port 8444, capped at 6 like a browser | curl `--parallel-max 6` | 6 | 6 | 9.04 s |
| nginx 1.24 HTTP/2 → Node | curl, 50 | 50 | 1 browser side | 1.02 s |
| nginx 1.24 HTTP/2 → Node, 200 streams on one connection | h2load `-c 1 -m 200`, 3 s each | 128 | 1 | 6.04 s (two waves: nginx default 128) |
| nginx HTTP/2 → PHP-FPM default (`pm.max_children = 5`) | curl, 50 | **5** | 1 | **11.52 s** |
| nginx HTTP/2 → PHP-FPM `pm = static`, 64 children | curl, 50 | 50 | 1 | 1.03 s |

HTTP/3 adds nothing for this problem: it has the same kind of stream cap (nginx `http3_max_concurrent_streams` 128), and nginx's HTTP/3 module is still marked experimental and not built by default (verified [S16]). **Verdict: HTTP/2 works; HTTP/3 not needed.**

Postboy-specific (verified in the repo at `796172a`):
- The relay route is `throttle:proxy`, which is `Limit::perMinute(60)` per user [S21]. A 50-thread step spends 50 of the 60 calls in one burst; two such steps in a minute get 429s.
- The web build sends to private hosts straight from the browser and everything else through the relay [S22]. So HTTP/2 on the relay origin helps public targets only.
- The production nginx block in DEPLOYMENT.md listens on port 80 and leaves TLS to certbot, which writes `listen 443 ssl;` without `http2` [S20][S17]. Ubuntu 24.04 ships nginx 1.24, where the switch is `listen 443 ssl http2;` (on 1.25.1+ it is `http2 on;`) [S15].

### 2. Other ways inside the browser

| Idea | Lifts the cap? | Client still decides each send? | Notes | Confidence |
|---|---|---|---|---|
| Domain sharding (`r1.` … `rN.` relay hosts) | Partly: N × 6 on HTTP/1.1 | Yes | Each host needs DNS, a certificate and CORS; the `Authorization` header forces a preflight per host. Pointless once HTTP/2 is on, because Chromium coalesces hosts that share an IP and certificate. | verified for the grouping [S1], guess for coalescing payoff |
| Mixing `credentials: 'omit'` and `'include'` | Partly: 2 × 6 | Yes | Privacy mode is part of the socket group key, so the two kinds use separate sockets. A hack, and the relay needs the cookie or token on every call. | verified [S1] |
| `fetch(…, {keepalive: true})` | No | Yes | Same socket pool; adds its own caps (256 per frame, 512 KiB total body) | verified [S6] |
| Service Worker or Shared Worker | No | Yes | Requests from a worker go through the same network service and the same per-host pool | verified [S1], probe has a "from a Worker" switch to confirm |
| Priority hints (`priority: 'low'`) | No, worse | Yes | `fetch()` is high priority by default; below MEDIUM it becomes "delayable" and Chromium's scheduler holds it to 6 per host even on HTTP/2 servers without priority support | verified [S4] |
| Per-renderer ceiling | n/a | n/a | Chromium stops a renderer at 2,700 outstanding loads, far above our need | verified [S5] |
| WebSocket or SSE fan-out (one socket, server fires the requests) | Yes | **No**: the server becomes the dispatcher | Breaks "client stays the only dispatcher" and "No realtime/WebSocket" in CLAUDE.md §1 | verified (rules) |
| WebTransport | Yes | **No**, same reason | Chrome 97+, Firefox 114+, Safari 26.4+ | reported [S19] |

### 3. What the target sees with HTTP/2 plus the relay (browser side only)

The browser sends N streams on one connection; nginx opens one upstream connection per stream to PHP-FPM (measured: 50 upstream connections for 50 streams), and each PHP worker opens its own cURL connection to the target. So the target sees N separate TCP connections from the server's IP, with arrival spread set by how many PHP workers are free (9 ms first-to-last start with 64 workers, 10.5 s with 5). Timing fairness, retries and target-side rate limits are C2/C3's to judge. Confidence: verified up to PHP; the target side is a guess from ProxyService.php using one Guzzle call per request [S23].

### 4. Direct browser → target

| Target | Cap per host:port | Confidence |
|---|---|---|
| Public HTTPS target that speaks HTTP/2 | 100 to 256 streams on one connection, as in §1 | verified [S2] |
| Public HTTPS target on HTTP/1.1 only | 6 | verified [S1] |
| `http://localhost:8000` and other plain-HTTP local targets | 6 (no `h2c` in browsers) | verified [S2] |
| The same local server under aliases `localhost`, `127.0.0.1`, `[::1]`, `api.localhost` | 6 each, so 24 with four aliases | verified in Chromium [S1][S7], Firefox resolves `*.localhost` to loopback [S12]; Safari only from macOS 26 [S13] |

Aliases change the `Host` header and the origin, so the target app must accept them and CORS must allow them (guess: most local dev servers do). Since Chrome 142 (2025-10-28) a public site calling a loopback address needs the user's Local Network Access permission (reported [S14]); Postboy's web origin hits that prompt for every local target already.

### 5. Browser differences, Electron, policies and flags

| Browser | What an end user can change | Confidence |
|---|---|---|
| Chrome / Edge | Nothing for direct connections. Policy `MaxConnectionsPerProxy` (6 to 256, default 128 in Edge) applies only through a proxy. | verified [S1], reported [S8] |
| Firefox | `about:config` or `policies.json` → `network.http.max-persistent-connections-per-server` up to 255 | verified [S9][S11] |
| Safari | Nothing found; CFNetwork is closed source. Six per host on HTTP/1.1 reported in 2019 | reported [S13b] |
| Electron (Postboy desktop, Electron 45.8.0 = Chromium 156) | `app.commandLine.appendSwitch('ignore-connections-limit', 'localhost,127.0.0.1')` routes matching requests through Electron's proxying loader, which sets `MAXIMUM_PRIORITY` and `LOAD_IGNORE_LIMITS` | verified in docs and source [S24][S25], not run |
| Electron or Chrome launched with flags | `--enable-features=HappyEyeballsV3:max_stream_per_group/64` raises the per-group cap in the new stream pool (feature off by default in 156; I could not see whether Google turns it on remotely) | verified in source [S3], not run |

Brave, Arc and Opera: I found nothing that changes the Chromium numbers (guess: they inherit them).

### 6. Smallest test page and server

Done: [`C1-browser-connection-cap/c1-probe.mjs`](C1-browser-connection-cap/c1-probe.mjs), one file, Node 20+, no packages. `node c1-probe.mjs` serves HTTP/1.1 on `http://localhost:8080`, HTTP/2 on `https://localhost:8443` and HTTP/1.1-only TLS on `https://localhost:8444`. Open any of them, pick N and delay, press Run; the page reports the peak in-flight count the server saw, the TCP connection count, the protocol from Resource Timing, and total time against the ideal. Switches cover priority, worker, credentials mix and sharding across host aliases. The nginx + PHP-FPM rig that reproduces the relay is in [`nginx-fpm-rig/`](C1-browser-connection-cap/nginx-fpm-rig/).

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule | Verdict |
|---|---|---|---|---|---|
| HTTP/2 on the relay origin + `pm.max_children` ≥ 64 + relay throttle raised | 50 to 128 relay calls in flight from one tab (256 with `http2_max_concurrent_streams 256`) | 3 config lines on the server, RAM for each FPM child (guess: tens of MB each under Laravel), more upstream load | A burst of N cURL calls from one server IP; the throttle exists for abuse control, so raise it per user, not remove it | none | **works** (measured, non-browser) |
| Electron `ignore-connections-limit` for local hosts | No per-host cap for desktop direct sends | One line in the main process | Flag is Electron-specific, could change between majors | none | **partly** (desktop only, not run) |
| Host aliases for local targets | 6 × number of aliases | Docs plus a dispatcher option | Host header changes; Safari before macOS 26 | none | **partly** |
| Domain sharding of the relay | N × 6 over HTTP/1.1 | DNS, certs, CORS, preflights | Wasted once HTTP/2 is on | none | **partly**, only if something forces HTTP/1.1 (guess: a TLS-inspecting corporate proxy) |
| Credentials-mode mix | 12 instead of 6 | Dispatcher change | Fragile, auth-dependent | none | **partly**, not worth it |
| Firefox pref | Up to 255 per host | User changes a pref | Only Firefox users who do it | none | **partly** (document it) |
| Keepalive, workers, priority hints | nothing | n/a | n/a | none | **no** |
| HTTP/3 | Same as HTTP/2 here | Experimental nginx build, UDP 443 | Build and ops risk | none | **no** (not needed) |
| Server-side batch relay (backlog CONCURRENCY-SERVER-RELAY) | Any N | New endpoint | Server decides timing | "client stays the only dispatcher" (CLAUDE.md §1) | **no** under current rules |
| WebSocket / SSE / WebTransport fan-out | Any N | New realtime stack | Same | "No realtime/WebSocket" and the dispatcher rule (CLAUDE.md §1) | **no** under current rules |

## Recommendation and the cheapest test to prove it

Turn on HTTP/2 for the relay origin and raise the two caps behind it, before building any batch relay. Concretely, on the server:

```nginx
listen 443 ssl http2;            # nginx 1.24 (Ubuntu 24.04); on 1.25.1+: listen 443 ssl; http2 on;
http2_max_concurrent_streams 256; # optional, default 128
```
```ini
; /etc/php/8.x/fpm/pool.d/www.conf
pm = static            ; or dynamic with a high ceiling
pm.max_children = 64   ; size to RAM; the default 5 is the real cap after HTTP/2
```
and in `AppServiceProvider` raise `Limit::perMinute(60)` for the `proxy` limiter to fit the largest scenario step (for example `perMinute(600)`), keeping it per user.

For the desktop build, add `--ignore-connections-limit` for loopback names, since its local targets are plain HTTP and HTTP/2 cannot help there (C5 overlap).

Cheapest tests:
1. **One hour, no deploy:** run `node c1-probe.mjs` on a laptop, open `https://localhost:8443` (accept the certificate or use mkcert) in Chrome, Firefox and Safari, run N = 50, delay 1000. Expect peak 50 and ~1 s on 8443, peak 6 and ~9 s on 8444 and 8080. That gives the real-browser numbers this report could not.
2. **One hour on staging:** apply the nginx and FPM lines above, run a 50-thread scenario step, and check the serialization warning from `detectSerializedExecution.ts` disappears and DevTools shows protocol `h2`.
3. **Thirty minutes, desktop:** add the Electron switch in dev, point a 50-thread step at `http://localhost:8080/slow?ms=1000`, and check the probe's `/stats` shows 50 open at once.

## What I could not find out

- Real-browser numbers: browser downloads are blocked in this sandbox, so every measurement used curl or h2load, which do not apply browser caps by themselves. The probe page is ready for the one-hour test above.
- Safari's HTTP/2 stream limit and per-host cap today: CFNetwork is closed source, and I found no current primary source.
- The production server's real nginx, FPM and PHP versions and settings; I used DEPLOYMENT.md and Ubuntu 24.04 defaults.
- Whether Chrome stable turns on `HappyEyeballsV3` through field trials; the 156 testing config does not list it.
- Brave, Arc or Opera changes to these limits: nothing found.

## Sources

All checked 2026-12-16. Chromium files are at tag 156.0.8078.149 unless noted.

| # | Link | Date of source | Used for |
|---|---|---|---|
| S1 | https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.149/net/socket/client_socket_pool_manager.cc | 2026-12 (tag) | 6 per group, 255 WebSocket, 128 per proxy chain, 256 per pool |
| S2 | https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.149/net/spdy/spdy_session.h and spdy_session.cc (lines 383, 2354) | 2026-12 | HTTP/2 100 initial, 256 ceiling, queueing |
| S3 | https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.149/net/http/http_stream_pool.cc and net/base/features.cc (line 126) | 2026-12 | HappyEyeballsV3 params, off by default |
| S4 | https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.149/services/network/resource_scheduler/resource_scheduler.cc (lines 107, 110, 697) | 2026-12 | delayable requests, 6 per host |
| S5 | https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.149/services/network/network_context.h (line 1058) | 2026-12 | 2,700 per process |
| S6 | https://chromium.googlesource.com/chromium/src/+/refs/tags/156.0.8078.149/services/network/url_loader_factory.h (lines 111–113) | 2026-12 | keepalive caps |
| S7 | https://chromium.googlesource.com/chromium/src/+/main/net/base/url_util.cc (`IsLocalHostname`) | 2026-12 | `*.localhost` is loopback |
| S8 | https://learn.microsoft.com/en-us/deployedge/microsoft-edge-policies#maxconnectionsperproxy and https://chromeenterprise.google/policies/#MaxConnectionsPerProxy | 2026 | proxy-only policy |
| S9 | https://searchfox.org/mozilla-central/source/modules/libpref/init/all.js (lines 1132–1144) | 2026-12 | Firefox 6 per server, 900 total |
| S10 | https://searchfox.org/mozilla-central/source/modules/libpref/init/StaticPrefList.yaml (`network.http.http2.default-concurrent`) and netwerk/protocol/http/Http2Session.cpp | 2026-12 | Firefox HTTP/2 streams |
| S11 | https://mozilla.github.io/policy-templates/#preferences | 2026 | `network.` prefs allowed in policies.json |
| S12 | https://bugzilla.mozilla.org/show_bug.cgi?id=1220810 | 2020 (Firefox 84) | `*.localhost` loopback in Firefox |
| S13 | https://bugs.webkit.org/show_bug.cgi?id=160504 | 2025-09-19 | `*.localhost` in Safari from macOS 26 |
| S13b | https://bugs.webkit.org/show_bug.cgi?id=203423 | 2019, **old** | Safari six per host |
| S14 | https://developer.chrome.com/blog/local-network-access | 2025 | Chrome 142 local network permission |
| S15 | https://nginx.org/en/docs/http/ngx_http_v2_module.html | current | `http2` directive since 1.25.1, default 128 streams |
| S16 | https://nginx.org/en/docs/http/ngx_http_v3_module.html | current | HTTP/3 experimental, 128 streams |
| S17 | https://github.com/certbot/certbot/issues/3646 | closed 2024-12-06 | certbot does not add `http2` |
| S18 | https://github.com/php/php-src/blob/ed04c4c1b536becf4a53f76e9f6f876169fa2ad8/sapi/fpm/www.conf.in (line 127); Ubuntu 24.04 php8.3-fpm 8.3.6 www.conf | 2024–2026 | `pm.max_children = 5` default |
| S19 | https://caniuse.com/webtransport | 2026 | WebTransport support |
| S20 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/796172a53ea7c00737465141c93b2a3db4a597a9/DEPLOYMENT.md (lines 216–275) | 2026-12-15 | production nginx and FPM setup |
| S21 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/796172a53ea7c00737465141c93b2a3db4a597a9/backend/app/Providers/AppServiceProvider.php and backend/routes/api.php | 2026-12-15 | `throttle:proxy`, 60 per minute |
| S22 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/796172a53ea7c00737465141c93b2a3db4a597a9/frontend/src/lib/requestDispatcher.ts (line 220) | 2026-12-15 | which requests go via the relay |
| S23 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/796172a53ea7c00737465141c93b2a3db4a597a9/backend/app/Services/ProxyService.php | 2026-12-15 | one Guzzle call per relayed request |
| S24 | https://github.com/electron/electron/blob/v45.8.0/docs/api/command-line-switches.md | 2026-12-16 | `--ignore-connections-limit` |
| S25 | https://github.com/electron/electron/blob/v45.8.0/shell/browser/net/proxying_url_loader_factory.cc (lines 859–860) and https://github.com/electron/electron/blob/v45.8.0/DEPS | 2026-12-16 | `LOAD_IGNORE_LIMITS`, Chromium 156 |
