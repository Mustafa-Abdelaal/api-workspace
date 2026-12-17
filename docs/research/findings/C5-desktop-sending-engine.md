# C5 Sending from the desktop app without the 6 cap

Second pass, researched 2026-12-17 (first pass 2026-12-16). Measured numbers come from two labs: [`C5-lab/`](C5-lab/README.md) (first pass, Electron 45.8.0) and [`C5-lab/pass2/`](C5-lab/pass2/README.md) (Electron 45.8.1 = Chrome 156.0.8078.157 + Node 24.24.0, undici 8.14.1, Go 1.27.5; Linux, loopback, a multi-core Go target that holds each request 500 ms). Labels: **verified** (ran it, or read the code or the primary page), **reported** (credible source, not checked), **guess**. Over the 1,500-word guide because six questions each needed numbers; claims from the first pass that changed are marked *corrected*.

## Answer in five lines

1. The 6 cap only bites HTTP/1.1. One line, `--ignore-connections-limit=<hosts>`, lifts it for listed hosts in today's page code (50 and 200 in flight with the app's real CORS handlers). Chromium's `HappyEyeballsV3:max_stream_per_group/N` setting lifts it for every host, but it is an experimental feature (**verified**).
2. For Workflow and folder runs, build **undici in a `utilityProcess`**: 500 in flight to any host, 3–31 ms arrival spread, main-process delay ≤6 ms, and real per-request phases (DNS, connect, TLS, wait, download), which the packaged app cannot show today (**verified**).
3. Electron's own `net.fetch` in a utility process is the fallback for corporate-proxy parity (PAC, NTLM). It reaches 500 with the switch plus a session, or with the `HappyEyeballsV3` setting, but its spread is 5–8× wider and it gives no phases (**verified**).
4. Stay on Electron. Every API client checked sends outside its webview, so any shell needs a native sender. A move costs about 8–12 team-weeks (**guess**) and buys size, not concurrency. Electron 45 reaches end of life on Apr 27, 2027†, so plan the move to 46 or 47 anyway (**verified**).
5. Updates: `electron-updater` from an Azure Blob feed. Windows signing: Azure Artifact Signing is **not open to Egypt** for public trust. For a few internal users, Certum cloud OV (€209 gross) or managed trust via Intune are the options, and EV no longer skips SmartScreen (**verified**).

## What I found

### 1. Electron route

**Peak in flight, 500 ms hold, loopback HTTP/1.1** (verified; first-pass `results-burst/switch`, pass-2 `results-switch-app-handlers`, `results-utility-net`, `results-go-sidecar`, `results-feature-params`):

| Sender | 50 | 200 | 500 | Arrival spread 50 / 200 / 500 | Main-loop max | Sender RSS at 500 |
|:--|:--|:--|:--|:--|:--|:--|
| Page `fetch`, today | 6 | 6 | not run | 4.0 / 16.6 s | ≤5 ms | n/a |
| Page `fetch` + switch, app's CORS handlers on | 50 | 200 | not run | 6–9 / 29–45 ms | 2–8 ms | n/a |
| Page `fetch` + `HappyEyeballsV3`, group and pool raised | 50 | 200 | 500 | not measured | not measured | n/a |
| `net.fetch` in utility, **no session** + switch | 6 | 6 | 6 | 4.0 / 16.6 / 41.7 s | ≤6 ms | 137 MB |
| `net.fetch` in utility, session or partition + switch | 50 | 200 | 500 | 12–14 / 40–56 / 152–166 ms | ≤6 ms | 141–145 MB |
| `net.fetch` in utility, no session + `HappyEyeballsV3` | not run | 200 | 500 | — / 61 / 85 ms | ≤7 ms | 135 MB |
| **undici in utility** | 50 | 200 | 500 | 3–4 / 9–17 / 21–31 ms | ≤5 ms | 130–132 MB |
| Go sidecar (child process, stdio) | 50 | 200 | 500 | 18 / 34 / 35 ms | ≤7 ms | 25 MB |

- **The switch** (verified in Electron source at main `d1d092e2`, 2026-12-16): `ProxyingURLLoaderFactory` sets `LOAD_IGNORE_LIMITS` plus `MAXIMUM_PRIORITY` on matching hosts (`DomainIs`, so `localhost` does not cover `127.0.0.1`). It dates from 2015 (commit `ca021d0`, v0.28.2), broke once in Electron 7 and was restored by PR #21286 (2019-11-26). Electron 45's PR #53115 (merged 2026-08-24) routes renderer requests through the main-thread proxy *only* when a webRequest listener or a switch host applies; the app has `<all_urls>` listeners, so all of its page requests already go that way. **No Electron spec tests the switch**, so an upgrade could break it silently again.
- **Which senders it reaches** (verified by source and lab): page `fetch`, main `net`, and utility `net` with a `session`/`partition`. Not utility `net` without one (system network context), not WebSockets, and not Node or undici, which need nothing.
- **Hosts at run time** (verified, E9): after `app.commandLine.appendSwitch` at run time, a *newly forked* utility process picked up the host (6 → 50 in flight) without a restart. The page's session still needs a restart.
- **Chromium's pool setting** (verified, E10, *new*): `--enable-features=HappyEyeballsV3:max_stream_per_group/N` gave N in flight for every host. The feature without the parameter stayed at 6, and above 256 it needs `max_stream_per_pool` too (`/1000` for the group alone stopped at 256). It also works in a utility process with no session. C1 measured the same in Chromium 158. `kHappyEyeballsV3` is disabled by default and changes how Chromium opens every connection, so it is a lever, not a foundation.
- **HTTP/2 targets are not capped** (verified, E6; *corrected*: the first pass implied the cap applies to every target). Over TLS with h2 the page sent 200 at once on one connection with no switch. The ceiling is the server's stream limit instead: with the server at 100 streams the page peaked at 100, and the switch did not help (E6b). nginx's default is 128 ([docs](https://nginx.org/en/docs/http/ngx_http_v2_module.html)). undici opens more connections at the limit: 500 requests used 5 connections at 100 streams and 10 at 50 (source: `pool.js` `kGetDispatcher`). An HTTP/1.1-only TLS target was capped at 6 like plain HTTP.
- **Smooth UI:** no sender dropped page frames (first pass). In every uncapped run the main process stayed under 10 ms with a utility or sidecar sender. Fresh TLS on HTTP/1.1 is CPU-heavy: 500 handshakes cost undici 363–389 ms of CPU (E4), one more reason to keep sending off the main process.
- **Bodies to the page:** unchanged from the first pass (verified). A cross-process copy costs about 2 ms per MB, so use a MessagePort straight from the utility process, send bytes not base64, and cap or chunk large bodies.

### 2. Timing accuracy

- **Phases are lost in the packaged app today** (verified in a dev run with `loadFile`, E3c; *new*). From a `file://` page, Resource Timing detail (`requestStart`, `responseStart`, `connectStart`) is 0 even with the `Timing-Allow-Origin: *` that `main.js` injects. From an http page (dev mode) it is visible. `readDirectTimings` in `requestDispatcher.ts` returns nothing when those are 0, so desktop users see no phase breakdown.
- **undici gives all phases** (verified, E3; the first pass's **guess**, now built). A wrapped `connect` with socket `lookup`/`connect`/`secureConnect` events plus `diagnostics_channel` measured a known 20 ms RTT and 200 ms hold: TLS 22–32 ms (one round trip plus crypto), wait 222–227 ms (hold plus RTT). `undici:request:create` fires when a connection takes the request, not at the call, so the sender must stamp the call time itself to show queueing.
- **Wire wait** (p50) stayed 501–510 ms for a 500 ms hold at 50–500 at once (first pass and Go sidecar). Today's `firedAtMs` is taken before `fetch`, so capped desktop runs blame the server for up to 4 s of queueing (first pass; matches C3).
- **Release precision** is C3's subject; it puts single-packet HTTP/2 and last-byte sync in this sender. Neither undici nor Chromium exposes frame-level control. Not tested here.

### 3. Feature parity

| Feature | undici in utility | Chromium `net` in utility (with session) |
|:--|:--|:--|
| Cap | None (file-descriptor limit only) | Switch or `HappyEyeballsV3` needed |
| Phases | Yes (§2) | No |
| GET with body, `Host`/`Cookie` headers | Yes (verified) | GET body yes (`net.request`) |
| HTTP/2 | Yes; more connections past 100 streams | Yes; one connection, capped by the server's stream limit |
| System proxy, PAC | `session.resolveProxy` then `ProxyAgent` (first pass); no NTLM/Kerberos | Native, through `app.setProxy` or the session ([docs](https://github.com/electron/electron/blob/main/docs/api/utility-process.md)) |
| OS / corporate CA | `tls.getCACertificates('system')` (462 certs on Linux) | Native |
| Self-signed prompt | Own fingerprint check (first pass) | Session `setCertificateVerifyProc` applies; `certificate-error` does not |
| 401/407 login | Code it | `respondToAuthRequestsFromMainProcess` (Electron 32+) |
| Decompress, redirects, cancel, timeouts | Interceptors, `AbortSignal` | Native |

What Chromium gave for free: the system proxy with NTLM/Kerberos, the OS store, and Resource Timing (in dev mode only).

**File descriptors** (verified, E7 and source). Node raises the soft limit to the hard limit at start-up in the main and utility processes, and Chromium raises the browser process to 8192; Electron passes no flag that stops either. Launched at soft 256 / hard 4096, 500 sockets opened. At hard 256, only 221 did, then `EMFILE`. The macOS kernel default is soft 256 with an unlimited hard limit ([xnu](https://github.com/apple-oss-distributions/xnu)). What launchd gives Finder-launched apps was not found, so macOS is probably fine (**guess**); still catch `EMFILE` and cap concurrency.

**Dev-mode preflights** (verified, E1b; *new*). From `http://localhost:5173`, 20 JSON POSTs sent 20 `OPTIONS` (concurrent requests are not deduplicated), so a 50-thread race becomes 100 requests. A `file://` page sent none. The main-process sender removes this; until then, race timing in dev mode is skewed.

### 4. Security

- New bridge: expose one `contextBridge` function, check `event.senderFrame` is the app's window and URL, accept only `http`/`https`, cap batch size, body size and concurrency, take file bytes and never paths, and log method, host, status and counts with the existing masking ([Electron checklist](https://electronjs.org/docs/latest/tutorial/security)). The utility process talks to the page only through its MessagePort.
- Existing issues to fix alongside (verified in `main.js` and `preload.js` at `05cac67`): `accept-certificate` lets the page add any fingerprint without checking that a prompt was shown for it; `onCertificateError` passes the raw IPC event to the page; the CORS passthrough rewrites every response on `defaultSession` for `<all_urls>`.

### 5. Should the shell change?

What others send with, read in their source on 2026-12-17 (verified): Insomnia (`eeaded6`) uses libcurl in the Electron main process through IPC `curlRequest`; Bruno (`9eb68fe`) uses axios in main (`send-http-request`, HTTP/1.1 by default); Yaak (`68523ad`) uses reqwest 0.13.5 in Tauri 2.12.7; Hoppscotch desktop (`f690151`) uses the Rust `curl` crate in a Tauri relay plugin. Nobody sends from the webview.

| | Electron (stay) | Tauri 2.13.1 | Wails v3.1.0 | Electrobun 2.0.8 |
|:--|:--|:--|:--|:--|
| Page engine | Pinned Chromium | System webviews; a CEF runtime exists only on the v3 alpha line (`tauri-runtime-cef` 3.0.0-alpha.8) | System webviews | Webview or bundled CEF |
| Sender | undici, built here | Rust, to write | Go; the lab's sidecar used 25 MB at 500 | Bun, to write |
| Tests | Playwright as now | No macOS WebDriver ([docs](https://v2.tauri.app/develop/tests/webdriver/)) | Not checked | Not checked |
| Move cost | 0 | 8–12 team-weeks (**guess**) | Similar | Similar, younger project |

**Verdict: stay.** Concurrency is solved inside Electron for about 3 team-weeks. A move buys install size and memory (Go 25 MB against undici's 130 MB at 500), not a better sender. Break-even: only if install size or memory becomes a user complaint. The Go numbers agree with C4: share the `postboy-helper/0` protocol, not the engine.

### 6. Updates and signing

- **Today** (`azure-pipelines-release.yml`): macOS signed and notarized, Windows unsigned, no auto-update.
- **Updates:** `electron-updater` reads a generic HTTPS feed, so an Azure Blob container fits the pipeline ([docs](https://www.electron.build/docs/features/auto-update), reported). macOS updates need the existing signing.
- **Windows signing for a company in Egypt** (verified, pages read 2026-12-17): Artifact Signing public trust is limited to the US, Canada, the EU, the UK, Australia, NZ, Japan, South Korea, Singapore, Switzerland, Norway and Israel ([quickstart](https://learn.microsoft.com/azure/artifact-signing/quickstart), updated 2026-05-21; agrees with C4). Private Trust has no country limit but works only where IT deploys the trust. EV no longer bypasses SmartScreen; that was removed in 2024 ([MS Learn](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), 2026-11-10). Certum cloud OV starts at €209 gross ([shop](https://shop.certum.eu/standard-code-signing-in-the-cloud.html)); SSL.com OV is $129 a year plus eSigner $20 a month or a $379 YubiKey ([buy](https://www.ssl.com/certificates/code-signing/buy/)). Trust deployed through Intune or Group Policy is documented for managed devices. electron-builder 26.18.0 has `azureSignOptions`.
- **Electron cadence:** 46 stable Jan 5, 2027† (M160, Node 26), 47 Mar 2, 2027†; the latest three majors are supported ([schedule](https://releases.electronjs.org/schedule), † tentative).

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule? |
|:--|:--|:--|:--|:--|
| A. `--ignore-connections-limit` for loopback plus a hosts setting | Page code uncapped for listed HTTP/1.1 hosts, all Chromium features | ~1 day | No spec in Electron; page hosts need a restart; 29–45 ms spread at 200 | None |
| A2. `HappyEyeballsV3` group and pool parameters | Every host, page and utility, no list | ~1 day | Experimental, off by default, changes all connection setup, may vanish | None |
| **B. undici in `utilityProcess`** | Any host, 500 at once, 3–31 ms spread, phases, GET body, main free | 2–3 team-weeks (**guess**) | Proxy/NTLM and cert parity to rebuild | None |
| C. undici in main | As B | 2 team-weeks | Main stalls 81–185 ms with big bodies (first pass) | None |
| D. `net.fetch` in utility with a session, plus A | Chromium proxy, OS store, cert verify | ~1 week | No phases, 152–166 ms spread at 500, depends on the switch | None |
| E. Go sidecar | 25 MB at 500, `httptrace` phases | 3–4 team-weeks (**guess**) | Second toolchain, a binary to sign per OS | None; C4 advises reusing the protocol, not the engine |
| F. Move to Tauri | Smaller app | 8–12 team-weeks | WebKit differences, macOS testing | None |

## Recommendation and the cheapest test to prove it

1. **Now, A:** append `ignore-connections-limit` with `localhost,127.0.0.1` plus a hosts setting before `app.whenReady` (restart to apply). **Test (one hour):** a 50-thread Workflow against `php artisan serve` with `PHP_CLI_SERVER_WORKERS=50` shows 50 in flight. Keep the check as a CI smoke test, so an Electron upgrade cannot silently undo it.
2. **Then B,** as `CONCURRENCY-DESKTOP-SENDER`, in a utility process, with phases from the connector (`phases.js`), the call time stamped in the sender, an `EMFILE` guard, `ProxyAgent` from `session.resolveProxy`, and the existing fingerprint prompt. **Test (one day):** pass 2's `app5.js` on one Windows and one Mac laptop at 500; it fails if peak is under 500, the main loop goes over 20 ms, or `EMFILE` appears.
3. Keep D in reserve for users behind an NTLM proxy; build it only if one appears.
4. Stay on Electron, and move to 46 before Apr 27, 2027. For Windows, choose between Certum OV and managed trust once more than a few people install the app.

**What would change our minds:** the CI check failing on 46 or 47 (then lean on A2 or B only); Windows showing file-descriptor or CPU limits (cap the default lower); users asking for a smaller app (reopen §5).

## What I could not find out

- Windows and macOS numbers, a real network, IPv6, and a packaged build (the `file://` results come from a dev run).
- Why a `file://` page sends no preflight (my guess is Electron's file-scheme privileges; no doc found).
- The launchd file-descriptor limit for Finder-launched macOS apps.
- Artifact Signing Premium and overage prices (the pricing page did not render).
- Whether Chromium keeps the `HappyEyeballsV3` parameters once the feature ships by default.

## Sources

| Source | Date | Used for |
|:--|:--|:--|
| This repo: `electron/main.js`, `preload.js`, `requestDispatcher.ts`, `docs/backlog.md`, `azure-pipelines-release.yml`, findings C1, C3, C4 | `05cac67`, read 2026-12-17 | Current behavior, consistency |
| [`C5-lab/`](C5-lab/README.md), [`C5-lab/pass2/`](C5-lab/pass2/README.md) | run 2026-12-16 and 2026-12-17 | All measurements |
| Electron source at [`d1d092e2`](https://github.com/electron/electron/tree/d1d092e2ecabb4b53cb78d03478d17bfde81f815): `proxying_url_loader_factory.cc`, `url_loader_factory_gate.cc`, `electron_api_utility_process.cc`, `node_bindings.cc`; commit [`ca021d0`](https://github.com/electron/electron/commit/ca021d030f81ffef979125ecc6657458c9ee2537); PRs #21286, #40017, #51279, #42631, #53115 | 2015-06-16 to 2026-12-16 | Switch, utility `net`, fd flags |
| [Electron utilityProcess docs](https://github.com/electron/electron/blob/main/docs/api/utility-process.md), [security checklist](https://electronjs.org/docs/latest/tutorial/security), [release schedule](https://releases.electronjs.org/schedule) | read 2026-12-17 | Sessions, bridge, support dates |
| Chromium [`156.0.8078.157`](https://github.com/chromium/chromium/tree/156.0.8078.157): `load_flags_list.h`, `client_socket_pool_manager.cc`, `http_stream_pool.h`, `net/base/features.cc`, `browser_main_loop.cc` | tag in Electron 45.8.1 | Limits, HEv3 parameters, fd raise |
| [Node `src/node.cc` v24.24.0](https://github.com/nodejs/node/blob/v24.24.0/src/node.cc), [xnu `bsd/sys/param.h`](https://github.com/apple-oss-distributions/xnu) | read 2026-12-17 | fd limits |
| [undici v8.14.1](https://github.com/nodejs/undici/tree/v8.14.1/lib/dispatcher) (`client.js`, `client-h2.js`, `pool.js`), `lib/core/connect.js` | release of 2026-12-04 | HTTP/2 streams, ALPN, pool |
| [nginx `http2_max_concurrent_streams`](https://nginx.org/en/docs/http/ngx_http_v2_module.html) | read 2026-12-17 | Default 128 |
| Source of [Insomnia](https://github.com/Kong/insomnia), [Bruno](https://github.com/usebruno/bruno), [Yaak](https://github.com/mountain-loop/yaak), [Hoppscotch](https://github.com/hoppscotch/hoppscotch) | heads of 2026-11-27 to 2026-12-17 | What others send with |
| [Tauri WebDriver](https://v2.tauri.app/develop/tests/webdriver/); crates.io `tauri` 2.13.1 and `tauri-runtime-cef` 3.0.0-alpha.8; Wails tag `v3.1.0`; npm `electrobun` 2.0.8 | 2026-10-26 to 2026-12-12 | Shells |
| [Artifact Signing quickstart](https://learn.microsoft.com/azure/artifact-signing/quickstart), [code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), [SmartScreen reputation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation) | updated 2026-05-06 to 2026-11-10 | Eligibility, EV, Basic at $9.99 a month |
| [Certum cloud OV](https://shop.certum.eu/standard-code-signing-in-the-cloud.html), [SSL.com OV](https://www.ssl.com/certificates/code-signing/buy/), [eSigner prices](https://www.ssl.com/guide/esigner-pricing-for-code-signing/) | read 2026-12-17 | Prices |
| [electron-builder auto-update](https://www.electron.build/docs/features/auto-update), npm `app-builder-lib` 26.18.0 | read 2026-12-16 and 2026-12-17 | Updates, `azureSignOptions` |
