# C1 How many requests can a browser have in flight at once, and how do we raise that cap?

Research date: 2026-12-16 (two passes the same day). Labels: **verified** (I read the source or an official doc, or measured it), **reported** (credible source, not checked), **guess** (my judgement). [S#] points to the sources at the end.

**Second pass:** every number below was measured in a real Chromium (158.0.8127.0 headless shell from the `@sparticuz/chromium` npm package [S36], Linux, loopback) unless marked. It corrected the first pass in four places: the probe's HTTP/1.1-over-TLS port was serving HTTP/2 (fixed), the 256-socket total is a randomized soft cap, HTTP/2 coalescing is now verified, and production runs PHP 8.2. Raw results: [`browser-run/`](C1-browser-connection-cap/browser-run/).

## Answer in five lines

1. Measured in Chromium 158: 6 in flight per host over HTTP/1.1 (plain or TLS), but 50, 100 and then 256 over HTTP/2 on one connection. Chromium never opens a second HTTP/2 connection to the same host; extra requests wait.
2. Postboy's relay origin is HTTP/1.1 today (DEPLOYMENT.md has no `http2`; certbot does not add it), so the web build is held at 6. One nginx line moves it to 128 (nginx's default stream limit), or 256 with a second line.
3. Behind HTTP/2 the next caps are PHP-FPM's default `pm.max_children = 5` (measured with curl: 50 requests ran 5 at a time) and the relay's 60-calls-a-minute throttle. All three are config, and the client stays the only dispatcher.
4. For the desktop app, two launch switches lift the cap: Electron's `--ignore-connections-limit` (named hosts; run in C5) or Chromium's `--enable-features=HappyEyeballsV3:max_stream_per_group/64` (every host; measured 64 and 256 in Chromium 158, not yet run in Electron).
5. Nothing else in the page helps: Workers, iframes of every kind, `keepalive` and priority hints stay at 6. Host aliases and the credentials-mode split multiply it (24 and 12 measured), and WebSocket or WebTransport fan-out makes the server the dispatcher, which the rules forbid.

## What I found

### 1. HTTP/2 and HTTP/3 to our own origin

Measured in Chromium 158, each request held 1 s by the server ([results](C1-browser-connection-cap/browser-run/results-chromium158.jsonl)):

| Case | Peak in flight | TCP conns | First-to-last arrival | Wall time |
|---|---|---|---|---|
| HTTP/1.1 plain, 50 requests | 6 | 6 | 8,021 ms | 9.0 s |
| HTTP/1.1 over TLS, 50 | 6 | 6 | 8,028 ms | 9.0 s |
| HTTP/2, 50 | 50 | 1 | 12 ms | 1.0 s |
| HTTP/2, 100 | 100 | 1 | 22 ms | 1.0 s |
| HTTP/2, server allows 128 (nginx default), 300 | 128 | 1 | 2,089 ms | 3.1 s |
| HTTP/2, server allows 256, 300 | 256 | 1 | 1,030 ms | 2.0 s |
| HTTP/2, server allows 1,000, 300 | 256 | 1 | 1,053 ms | 2.1 s |

This matches the source: 100 streams before the server's SETTINGS, then the server's value up to 256 [S2] (verified). Firefox also starts at 100 [S10] (source, not run). `http://` origins stay at 6, since browsers speak HTTP/2 only over TLS. HTTP/3 adds nothing: nginx also caps it at 128 and its module is experimental [S16]. **Verdict: HTTP/2 works; HTTP/3 not needed.**

In the repo at `81bc4ef` (verified): the relay is limited to 60 calls a minute per user [S21]; public targets go through it, private ones go straight from the browser [S22]; DEPLOYMENT.md leaves TLS to certbot, which writes `listen 443 ssl;` without `http2` [S20][S17]; production runs PHP 8.2-FPM on an unnamed nginx version [S37], so use `listen 443 ssl http2;` (warns on 1.25.1+, where `http2 on;` replaces it) [S15].

### 2. Other ways inside the browser

| Idea | Measured in Chromium 158 | Client still decides each send? | Verdict |
|---|---|---|---|
| Host aliases (`localhost`, `127.0.0.1`, `a.localhost`, `b.localhost`) | 24 in flight, 24 conns | Yes | **partly**: 6 per name |
| Sharding over HTTP/2, three names | 60 in flight on **1** connection with a trusted certificate (3 with an untrusted one) | Yes | **no**: names sharing an IP and certificate are coalesced, so 256 stays the ceiling |
| 60 or 120 subdomains on HTTP/1.1 | 360 and 452 in flight | Yes | **partly**: total is no longer a fixed 256, see below |
| `credentials: 'omit'` mixed with `'include'` | 12 | Yes | **partly**, a hack |
| Dedicated Worker | 50 on HTTP/2, 6 on HTTP/1.1 | Yes | **no** (same pool) |
| Four iframes: same-origin, cross-site, `credentialless`, sandboxed | 6 in every mode | Yes | **no** ([results](C1-browser-connection-cap/browser-run/results-iframes-chromium158.jsonl)) |
| `fetch(…, {keepalive: true})` | 6 | Yes | **no** |
| `priority: 'low'` | 50 on HTTP/2, 6 on HTTP/1.1 | Yes | **no** gain |
| WebSocket or SSE fan-out | not run | **No**: the server fires the requests | **no** under current rules |
| WebTransport | not run | **No**, same reason | **no** under current rules |

The total is no longer a fixed 256: since a 2025 privacy change the pool may grow past its 256 soft cap by a random amount, up to 512 (`TcpSocketPoolLimitRandomization`, on by default in 156 and 158) [S26][S27][S28] (verified in source; 360 and 452 measured). Nothing above 256 can be counted on. A related experiment (513 per profile, 256 per top-level site) [S29] may or may not have shipped (reported).

### 3. What the target sees (browser side only)

Over one HTTP/2 connection the browser hands our origin all requests within 12 ms (50) or 22 ms (100). Opening 100 new TLS connections instead (HTTP/1.1 with the §5 flag) spread them over 125 ms, and 305 ms in an earlier run, because each needs a handshake. After that PHP-FPM decides: starts spread 10.5 s with 5 workers, 9 ms with 64 (curl, first pass). The rest is C2 and C3.

### 4. Direct browser to target

| Target | Cap per host and port | Confidence |
|---|---|---|
| Public HTTPS target that speaks HTTP/2 | 100, then up to 256, one connection | verified, measured |
| HTTPS target on HTTP/1.1 only | 6 | verified, measured |
| `http://localhost:8000` and other plain-HTTP dev servers | 6, no `h2c` in browsers | verified, measured |
| One local server under several names | 6 per name (24 for four names) | verified, measured |
| A local TLS reverse proxy speaking HTTP/2 in front of the dev server (for example Caddy with a local certificate) | same as the HTTP/2 rows, 50 to 256 | browser side verified with the probe on `https://localhost`; Caddy itself not run |

Names change the `Host` header and the origin, so the target app and CORS must accept them (guess: most dev setups do). Since Chrome 142, a public page calling a loopback address needs the user's Local Network Access permission [S14] (reported).

### 5. Browser differences, Electron, policies and flags

| Browser | Limits and what a user can change | Confidence |
|---|---|---|
| Chrome / Edge (160 in early stable since 2026-12-09 [S31]) | 6 per host for direct connections. Launch flag `--enable-features=HappyEyeballsV3:max_stream_per_group/64` measured **64** (256 with `/256`). HEv3 on without the parameter stayed at **6** (measured), so the `chrome://flags` switch and the `HappyEyeballsV3Enabled` policy, which only turn it on [S30], should not help (inference). `MaxConnectionsPerProxy` applies only through a proxy. | measured [S26], verified [S1][S8][S30] |
| Firefox | 6 per server, 900 total, plus 3 extra connections per host for requests marked "urgent start" (pref comment; I did not check what earns the mark). `network.http.max-persistent-connections-per-server` can go to 255 in `about:config` or `policies.json`. | verified in source [S9][S34][S11], not run |
| Safari | Apple documents 6 per host for HTTP/1.1 in URLSession, ignored on HTTP/2 [S33]. WebKit holds low-priority loads to **2 per host**, but only while the page is still loading; after the load event it sends directly [S32][S39], so a Workflow run is not affected. HTTP/2 stream limit: not found. | verified in docs and source, not run |
| Electron 45.8.0 (Chromium 156) | `--ignore-connections-limit=<hosts>`: measured in C5 [C5]. The HEv3 parameter exists in 156 too [S38], so `app.commandLine.appendSwitch('enable-features', 'HappyEyeballsV3:max_stream_per_group/64')` should work there. | C5 verified; HEv3 in Electron is a **guess** until run |
| Brave, Arc, Opera | Nothing found that changes Chromium's numbers. | guess |

The HEv3 feature is off by default in 156 and 158 and absent from the 158 field-trial test config [S35], so Chrome users do not get it unless they launch Chrome with the flag (verified for the code; whether Google turns it on for some users remotely: not found).

### 6. Smallest test page and server

[`c1-probe.mjs`](C1-browser-connection-cap/c1-probe.mjs): one file, Node 20+, no packages, serving `http://localhost:8080` (HTTP/1.1), `https://localhost:8443` (HTTP/2) and `https://localhost:8444` (HTTP/1.1 over TLS). Set N and delay, press Run; the server reports peak in flight, TCP connections, arrival spread and the protocol it saw. **Fixed:** 8444 used Node's HTTP/2 server with `ALPNProtocols: ['http/1.1']`, which still negotiated HTTP/2; it now uses `node:https`. The page's "browser says protocol" line was empty for `fetch` entries in Chromium 158; trust the server's column. [`browser-run/`](C1-browser-connection-cap/browser-run/) drives the page headlessly.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule | Verdict |
|---|---|---|---|---|---|
| HTTP/2 on the relay origin + `pm.max_children` ≥ 64 + relay throttle raised per user | 128 relay calls in flight from one tab (256 with `http2_max_concurrent_streams 256`) | Three config changes; RAM per FPM child (guess: tens of MB under Laravel) | Bursts of cURL calls from one server IP | none | **works** (browser side measured; FPM measured with curl) |
| Desktop: `--ignore-connections-limit` | No per-host cap for named hosts | One line in `main.js` | Host list fixed per session | none | **works** (C5) |
| Desktop: HEv3 `max_stream_per_group` | 64 or 256 per host for every host, no list | One line in `main.js` | Swaps in Chromium's newer connection code, off by default; params may change between versions; an `enable-features` switch may clash with features Electron sets itself (guess) | none | **works in Chromium 158**, Electron run pending |
| Local HTTP/2 proxy for web-build tests against localhost | 50 to 256 per host | Dev setup (certificate, proxy) | Each developer has to set it up | none | **partly** |
| Host aliases for local targets | 6 per alias | Docs, alias list | Host header and CORS | none | **partly** |
| Domain sharding of the relay | 6 per name on HTTP/1.1 | DNS, certificates, CORS preflights | Coalesced away once HTTP/2 is on | none | **partly**, only if something forces HTTP/1.1 |
| Credentials-mode mix | 12 instead of 6 | Dispatcher change | Fragile | none | **partly**, not worth it |
| Firefox pref / Chrome launch flag for end users | 64 to 255 per host | Each user changes a setting | Only users who do it | none | **partly** (document only) |
| Workers, iframes, keepalive, priority hints, HTTP/3 | nothing | n/a | n/a | none | **no** |
| Server-side batch relay or WebSocket/WebTransport fan-out | Any N | New endpoint or realtime stack | Server decides timing | "client stays the only dispatcher"; "no realtime/WebSocket" | **no** under current rules |

## Recommendation and the cheapest test to prove it

Web: serve the relay origin over HTTP/2 and raise the two caps behind it, before any batch relay.

```nginx
listen 443 ssl http2;             # or, on nginx 1.25.1+: listen 443 ssl; http2 on;
http2_max_concurrent_streams 256; # optional; default 128, Chromium stops at 256
```
```ini
; /etc/php/8.2/fpm/pool.d/www.conf
pm = static            ; or dynamic with a high ceiling
pm.max_children = 64   ; size to RAM; the default 5 is the real cap after HTTP/2
```
and raise the `proxy` limiter in `AppServiceProvider` (for example `perMinute(600)`), keeping it per user.

Desktop: use C5's `--ignore-connections-limit` now; test the HEv3 switch beside it, because it needs no host list.

Cheapest tests:
1. **One hour on staging:** apply the lines above, run a 50-thread step, and check DevTools shows `h2` and the serialization warning from `detectSerializedExecution.ts` is gone. If peak stays at 5, FPM was not reloaded.
2. **Thirty minutes, desktop:** in C5's lab, add `app.commandLine.appendSwitch('enable-features', 'HappyEyeballsV3:max_stream_per_group/64')`, send 100 to `http://127.0.0.1:18080`, and read the server's peak. 64 proves it; 6 kills it.
3. **One hour, other browsers:** run `node c1-probe.mjs` and open 8443 and 8444 in Firefox and Safari with N = 100. Expect 100 on 8443 and 6 on 8444; anything lower on 8443 in Safari is the stream limit this report could not find.

## What I could not find out

- Firefox and Safari were not run: neither could be downloaded here. Their numbers come from source and docs.
- Safari's HTTP/2 stream limit: CFNetwork is closed source; nothing current found.
- Whether Google enables HEv3 for some stable users remotely, and whether the per-site pool experiment [S29] shipped.
- The HEv3 switch inside Electron 45 was not run (I did not install Electron here).
- The nginx and PHP-FPM rig was not re-run from the real browser; its FPM numbers are the first pass's curl numbers.
- Production's real nginx version and FPM settings.

## Sources

All checked 2026-12-16. Chromium files at tag 156.0.8078.149 (Electron 45) unless "158" (the tested browser). The 158 files were read from the GitHub mirror `chromium/chromium`.

| # | Link | Date of source | Used for |
|---|---|---|---|
| S1 | https://github.com/chromium/chromium/blob/158.0.8127.0/net/socket/client_socket_pool_manager.cc (lines 40–67) | 2026 (158) | 6 per group, 256 soft cap per pool, 128 per proxy chain |
| S2 | https://github.com/chromium/chromium/blob/158.0.8127.0/net/spdy/spdy_session.h (line 84) and spdy_session.cc (lines 383, 2359) | 2026 (158) | HTTP/2: 100 initial, 256 ceiling |
| S4 | https://github.com/chromium/chromium/blob/158.0.8127.0/services/network/resource_scheduler/resource_scheduler.cc (line 107) | 2026 (158) | delayable requests, 6 per host |
| S8 | https://chromeenterprise.google/policies/#MaxConnectionsPerProxy | 2026 | proxy-only policy |
| S9 | https://searchfox.org/mozilla-central/source/modules/libpref/init/all.js | 2026-12 | Firefox 6 per server (first pass) |
| S10 | https://github.com/mozilla-firefox/firefox/blob/main/modules/libpref/init/StaticPrefList.yaml (`network.http.http2.default-concurrent`, line 17285) | 2026-12 (164.0a1) | Firefox HTTP/2 default 100 |
| S11 | https://mozilla.github.io/policy-templates/#preferences | 2026 | `network.` prefs in policies.json |
| S14 | https://developer.chrome.com/blog/local-network-access | 2025 | Chrome 142 local network permission |
| S15 | https://nginx.org/en/docs/http/ngx_http_v2_module.html | current | `http2` directive (1.25.1+), 128 default streams |
| S16 | https://nginx.org/en/docs/http/ngx_http_v3_module.html | current | HTTP/3 experimental, 128 streams |
| S17 | https://github.com/certbot/certbot/issues/3646 | closed 2024-12-06 | certbot does not add `http2` |
| S18 | https://github.com/php/php-src/blob/ed04c4c1b536becf4a53f76e9f6f876169fa2ad8/sapi/fpm/www.conf.in (line 127) | 2024–2026 | `pm.max_children = 5` default |
| S20 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef6/DEPLOYMENT.md (lines 218–268) | 2026-12-16 | production nginx block, certbot |
| S21 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef6/backend/app/Providers/AppServiceProvider.php (lines 37–38) | 2026-12-16 | `proxy` limiter, 60 per minute |
| S22 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef6/frontend/src/lib/requestDispatcher.ts (lines 218–220) | 2026-12-16 | which requests use the relay |
| S26 | https://github.com/chromium/chromium/blob/158.0.8127.0/net/http/http_stream_pool.h (lines 96, 100, 139–142) and http_stream_pool.cc (lines 65–73, 181–188, 399–410) | 2026 (158) | HEv3 pool: per-group and per-pool params, soft and hard cap |
| S27 | https://github.com/chromium/chromium/blob/158.0.8127.0/net/socket/socket_pool_additional_capacity.h (lines 26–30) and net/base/features.cc (lines 132, 760–779) | 2026 (158) | randomized extra capacity on by default; HEv3 off by default |
| S28 | https://groups.google.com/a/chromium.org/g/blink-dev/c/6D-pO59I-WQ | 2025-10-15 | intent: randomize the 256 total up to 320/384/512 |
| S29 | https://groups.google.com/a/chromium.org/g/blink-dev/c/DStqis1UcXo | 2025-09-15 | intent: 513 per profile, 256 per top-level site |
| S30 | https://chromeenterprise.google/policies/happy-eyeballs-v3-enabled/ | undated, read 2026-12-16 | HEv3 policy only switches the feature on or off |
| S31 | https://borncity.com/news/chrome-160-google-startet-verteilung-windows-10-vor-1809-verliert-support/ | 2026-12-10 | Chrome 160 early stable, versions and dates (reported) |
| S32 | https://github.com/WebKit/WebKit/blob/main/Source/WebKit/NetworkProcess/NetworkLoadScheduler.cpp (lines 39, 54, 64–75, 260–298) | 2026-12 | Safari: low-priority loads held to 2 per host, only in prioritized mode |
| S39 | https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/Page.cpp (lines 2145–2149, 2198–2202, 3017–3047) | 2026-12 | prioritized mode is on while the page loads, off after `didFinishLoad` |
| S33 | https://developer.apple.com/documentation/foundation/urlsessionconfiguration/httpmaximumconnectionsperhost | 2026 | URLSession default 6 per host, HTTP/2 ignores it |
| S34 | https://github.com/mozilla-firefox/firefox/blob/main/modules/libpref/init/all.js (lines 1128–1149) | 2026-12 (164.0a1) | Firefox 6 per server, 900 total, +3 urgent-start, 32 per proxy |
| S35 | https://github.com/chromium/chromium/blob/158.0.8127.0/testing/variations/fieldtrial_testing_config.json | 2026 (158) | no HEv3 or pool-size study listed |
| S36 | https://www.npmjs.com/package/@sparticuz/chromium (version 158.0.1) | 2026 | the Chromium 158 build used for every measurement |
| S37 | https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef6/DEPLOYMENT.md (lines 79, 111, 243) | 2026-12-16 | production runs PHP 8.2-FPM |
| S38 | https://github.com/chromium/chromium/blob/156.0.8078.149/net/http/http_stream_pool.h (lines 100, 142) and net/base/features.cc (lines 126, 751) | 2026 (156) | same HEv3 params and randomization in Electron 45's Chromium |
| C5 | [C5-desktop-sending-engine.md](C5-desktop-sending-engine.md) | 2026-12-16 | `--ignore-connections-limit` measured in Electron 45.8.0 |
