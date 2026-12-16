# C5 Sending from the desktop app without the 6 cap

Researched 2026-12-16. Every measured number comes from the lab in [`C5-lab/`](C5-lab/README.md) (Electron 45.8.0 = Chrome 156 + Node 24.24.0, undici 8.14.1, Linux, loopback, server holds each request 500 ms). Confidence labels: **verified** (ran it or read the code), **reported** (credible source, not checked), **guess**.

## Answer in five lines

1. Electron already ships a switch, `--ignore-connections-limit=<hosts>`, that lifts the 6 cap for the named hosts in the page's own `fetch` and in `net`. One line in `main.js` gave 50 and 200 requests in flight from today's renderer code (**verified**).
2. For Workflow and folder runs, build the sender as **undici in a `utilityProcess`**, not in the main process: same 500-at-once throughput, but the main process stays free (event-loop delay ≤5 ms against 81–185 ms) and the timing is the most exact (**verified**).
3. Stream results to the page over a **MessagePort straight from the utility process**. Across processes every body is copied once (about 2 ms per MB). Send bytes, never base64, and cap or chunk anything above a few MB (**verified**).
4. Stay on Electron. Every API client checked (Tauri ones included) sends outside its webview, so a native sender is needed in any shell; moving costs about 8–12 team-weeks (**guess**) and buys size, not concurrency.
5. For updates add `electron-updater` with a generic HTTPS feed; for Windows signing, Azure Artifact Signing is the cheap route if iSupply is eligible.

## What I found

### 1. Electron route

**Peak requests in flight / wall time, server holding each request 500 ms** (verified, `results-burst.jsonl`, `results-switch.jsonl`):

| Sender | 50 | 200 | 500 | Arrival spread at 50 / 200 |
|:--|:--|:--|:--|:--|
| Page `fetch` (today) | 6 / 4.5 s | 6 / 17.1 s | not run | 4,021 / 16,570 ms |
| Electron `net.fetch`, main | 6 / 4.5 s | 6 / 17.1 s | 6 / 42.2 s | 4,020 / 16,569 ms |
| Page `fetch` + switch | 50 / 0.52 s | 200 / 0.54 s | not run | 11.5 / 37.7 ms |
| `net.fetch` + switch | 50 / 0.53 s | 200 / 0.59 s | 500 / 0.71 s | 10.9 / 62.3 ms |
| Node `http.Agent` (`maxSockets` ∞), main | 50 / 0.53 s | 200 / 0.53 s | 500 / 0.57 s | 1.7 / 7.3 ms |
| undici `Agent`, main | 50 / 0.52 s | 200 / 0.53 s | 500 / 0.58 s | 1.3 / 6.5 ms |
| undici in `utilityProcess` | 50 / 0.53 s | 200 / 0.54 s | 500 / 0.58 s | 2.9 / 9.4 ms |
| undici in worker thread | 50 / 0.53 s | 200 / 0.53 s | 500 / 0.57 s | 1.9 / 10.7 ms |

- **The switch.** Electron sets `LOAD_IGNORE_LIMITS` on any request whose host matches a listed domain by suffix (`localhost` also covers `sub.localhost`) ([source](https://github.com/electron/electron/blob/main/shell/browser/net/proxying_url_loader_factory.cc), commit `4dae4bf`, 2026-12-16; [docs](https://electronjs.org/docs/latest/api/command-line-switches)). It matches host text: `localhost` did nothing for `127.0.0.1` URLs. The list is read when a session is created, so a change after start reaches only new sessions (verified, `icl2.js`). Chromium's own defaults are 6 per host and 256 per pool, changeable only in tests ([source](https://chromium.googlesource.com/chromium/src/+/main/net/socket/client_socket_pool_manager.cc)).
- **Smooth UI.** No sender dropped a page frame (the page renders in its own process). The cost lands on the main process, which routes input and IPC: with 500 × 256 KB responses its event loop stalled up to 112 ms (`http`), 185 ms (`fetch`), 81 ms (undici), against 4.5 ms with undici in a utility process or worker (verified).
- **`utilityProcess` over a worker thread:** both kept main free, but a worker shares the main process's memory and crashes; a utility process can be killed, restarted and given a MessagePort to the page ([docs](https://github.com/electron/electron/blob/main/docs/api/utility-process.md)).
- **Bodies to the page** (verified, `results-ipc.jsonl`): `Uint8Array` 2.4 ms for 1 MB, 19 ms for 10 MB, 110 ms for 50 MB; base64 1.6× slower; utility process to page by MessagePort the same speed without touching main. A 50 MB body caused 50–83 ms frame gaps either way. `MessagePortMain` transfers only ports ([docs](https://github.com/electron/electron/blob/main/docs/api/message-port-main.md)), so there is no zero-copy across processes: send less.

### 2. Timing accuracy

- With undici's `diagnostics_channel` (`undici:client:sendHeaders` → `undici:request:headers`) the measured wait was 505 / 504 / 502 ms (p50, 50 / 200 / 500 at once) for a true 500 ms hold. Timing from the JS call read 512 / 513 / 526 ms, max 534 (verified, `timing.js`).
- With a 6-connection pool the JS-side time reached 4,516 ms while the wire time stayed 502 ms. **Today's desktop timeline is therefore misleading:** `firedAtMs` is taken before `fetch` (`useRunScenarioSuite.ts`), but threads 7–50 actually left up to 4 s later. Their durations grow with thread index in steps of 6, which is the pattern `detectSerializedExecution.ts` blames on `php artisan serve` (**guess**, not run against the app).
- DNS / connect / TLS phases are not in those [channels](https://github.com/nodejs/undici/blob/main/docs/docs/api/DiagnosticsChannel.md); timing the socket's `lookup`, `connect` and `secureConnect` events through a wrapped connector should give them (**guess**, not built).
- **Release precision (links to C3)**, server arrival spread, median of 5: 50 requests 1.41 ms cold, 0.70 ms with connections opened first, 0.65 ms raw sockets, 0.72 ms last-byte sync; 200 requests 4.75 / 2.82 / 2.28 / 4.24 ms. On loopback the single-threaded test server is the floor, so last-byte sync gains nothing here (verified, `release.js`).

### 3. Feature parity: what Node gives and what Chromium gave for free

| Feature | undici in Node | Work needed |
|:--|:--|:--|
| GET with a body | Works (`undici.request`, also Electron `net.request`); `fetch` refuses it (verified) | None. Removes today's detour through the relay |
| HTTP/2 to target | 200 requests on one connection, `allowH2` default on in undici 8 (verified) | None |
| Gzip / br / zstd, redirects | `interceptors.decompress`, `interceptors.redirect` (verified present) | Wire them in |
| System proxy, PAC | Not automatic | Ask Chromium: `session.resolveProxy(url)` returned the proxy (verified); feed it to `ProxyAgent`. NTLM/Kerberos proxy auth is lost ([net docs](https://electronjs.org/docs/latest/api/net)) |
| OS certificate store, corporate CA | `tls.getCACertificates('system')` returned 462 certs on Linux (verified); reads Windows stores and macOS keychains ([Node docs](https://nodejs.cn/api/cli/use_system_ca.html)) | Pass `ca` = default + system |
| Self-signed prompt | Fails with `DEPTH_ZERO_SELF_SIGNED_CERT` (verified) | On that error, prompt as `main.js` does now; for an accepted fingerprint, connect with `rejectUnauthorized: false` and compare the peer certificate's fingerprint yourself |
| Cancel, timeouts | `AbortSignal`, `headersTimeout` / `bodyTimeout` | Map the 120 s rule |
| Multipart, binary | `FormData`, bytes | Send file bytes from the page, never a path |
| Resource Timing phases | Gone | Rebuild from socket events (§2) |
| Cookies | Page `fetch` sends none today (file:// page, default `credentials`) | None (cookie jar is a non-goal) |
| Forbidden headers (`Host`, `Cookie`) | Allowed | A gain, not a loss |

### 4. Security

- Expose one function through `contextBridge` (for example `sendBatch`), never raw `ipcRenderer`, and check `event.senderFrame` is the app's own window and URL ([Electron checklist](https://electronjs.org/docs/latest/tutorial/security) items 17 and 20). The existing `onCertificateError` hands the raw IPC event to the page; flag for S3.
- The sender refuses: schemes other than `http`/`https`, batches above a hard ceiling (for example 1,000), bodies over a size limit, and file paths. Files arrive as bytes, so the page cannot make it read the disk (Insomnia guards this with `assertPathAllowed`, read in its source).
- Keep `contextIsolation`, set `sandbox: true` explicitly, keep `webSecurity`. Log batch size, method, host and status only; mask headers and bodies with the existing redaction rules.

### 5. Should the shell change?

What similar tools do (verified in their source, 2026-12-16): Insomnia sends with libcurl from Electron's main process, Bruno with axios from Electron's main process, Yaak (Tauri 2) with `reqwest`, Hoppscotch Desktop (Tauri 2) with libcurl in a Rust plugin. Postman's own runtime does its sending (**reported**). Everyone sends outside the webview, whatever the shell.

| | Electron (stay) | Tauri 2 | Wails v3 | Electrobun |
|:--|:--|:--|:--|:--|
| Page engine | Chromium, pinned | WebView2 / WKWebView / WebKitGTK ([docs](https://v2.tauri.app/reference/webview-versions/)) | System webviews, WebKitGTK 6 on Linux ([release](https://newreleases.io/project/github/wailsapp/wails/release/v3.0.0)) | Webview or bundled CEF, CEF "strongly recommended on Linux" ([docs](https://blackboard.sh/electrobun/docs/apis/bundling-cef)) |
| Cap fix | Switch, then undici sender | Rust sender to write | Go sender to write | Bun sender to write |
| Testing | Playwright as now | WebDriver on Windows and Linux only; macOS needs a third-party driver ([docs](https://v2.tauri.app/develop/tests/webdriver/)) | Not checked | Not checked |
| Size | 275 MB unpacked Electron runtime on Linux (measured) | Much smaller (**reported**) | Smaller | About 14 MB, or about 100 MB with CEF |
| Move cost | 0 | 8–12 team-weeks (**guess**): port `main.js` (CORS, cert prompt, OAuth windows), Rust sender, WebKit checks of Sakuga and 3 themes on 3 systems, CI, signing | Similar, in Go | Similar, younger |

**Verdict: stay.** A move buys size and memory, not concurrency, and costs pinned Chromium and macOS end-to-end tests. Break-even only if users raise install size or memory as a real problem.

### 6. Updates and signing

- **Today** (`azure-pipelines-release.yml`): macOS signed and notarized; Windows unsigned; no auto-update; installers are pipeline artifacts.
- **Electron:** `electron-updater` supports macOS (needs signing), Windows NSIS, and Linux AppImage, DEB, RPM, Pacman, from a generic HTTPS server ([electron-builder](https://www.electron.build/docs/features/auto-update)). An Azure Blob container fits the Azure setup; `update.electronjs.org` needs a public GitHub repo ([Electron](https://www.electronjs.org/docs/latest/tutorial/updates)).
- **Windows signing:** Azure Artifact Signing (formerly Trusted Signing) is "the cheapest option" and removes SmartScreen warnings, but is limited to some countries ([Electron](https://www.electronjs.org/docs/latest/tutorial/code-signing)); Basic is $9.99 a month (**reported**, [mirror of Microsoft Learn](https://dotnet.territoriali.olinfo.it/en-us/azure/trusted-signing/how-to-change-sku)). Apple: Developer Program $99 a year, already paid.
- **Tauri:** its updater requires its own signing key on top of OS signing; supports static JSON, NSIS, MSI and AppImage ([docs](https://v2.tauri.app/plugin/updater/)).

## Options compared

| Option | What it gives | Cost | Risk | Breaks a rule? |
|:--|:--|:--|:--|:--|
| A. `--ignore-connections-limit` for loopback + a hosts setting | No cap for listed hosts, all Chromium features kept, no code moves | ~1 day | Hosts fixed per session; spread 11–38 ms; little-documented switch | No |
| B. undici in `utilityProcess` for runs | No cap for any host, wire timings, 1–10 ms spread, GET body, main free | 2–3 team-weeks (**guess**) | Proxy and cert parity to rebuild | No |
| C. Same in main process | As B | 2 team-weeks | Main stalls 81–185 ms | No |
| D. `net` + switch on a new session per run | Chromium stack, any host at run time | ~1 week | Relies on unwritten "read at session creation" behavior; no phases | No |
| E. Move to Tauri | Smaller app | 8–12 team-weeks | WebKit differences, macOS testing | No |

## Recommendation and the cheapest test to prove it

1. **Now:** add `app.commandLine.appendSwitch('ignore-connections-limit', 'localhost,127.0.0.1,' + userHosts)` before `app.whenReady`, with a settings field (restart to apply). **Test, one hour:** a 50-thread Workflow against `localhost` with `PHP_CLI_SERVER_WORKERS=50` shows 50 in flight in the server log.
2. **Then build B**, the shape `CONCURRENCY-DESKTOP-SENDER` describes, moved from the main process to a utility process. **Test, one day:** the lab's `main.js` on a Windows and a Mac laptop at 500 at once; kill it if the utility process hits a file-descriptor limit (macOS limits are untested) or the main loop exceeds 20 ms.
3. Keep single sends on Chromium until B passes the parity table; then decide whether one engine sends everything.
4. Stay on Electron. Add `electron-updater` and Windows signing when the team grows past hand-installing.

## What I could not find out

- Windows and macOS numbers, real network and TLS, IPv6 (`::1` unreachable in the container).
- Whether iSupply (Egypt) is eligible for Azure Artifact Signing.
- Whether the switch's session behavior is a stable promise (not in the docs).
- macOS file-descriptor limits for a utility process at 500 sockets.

## Sources

| Source | Date | Used for |
|:--|:--|:--|
| This repo: `electron/main.js`, `preload.js`, `requestDispatcher.ts`, `useRunScenarioSuite.ts`, `docs/backlog.md`, `azure-pipelines-release.yml` | read 2026-12-16 | Current behavior |
| [`C5-lab/`](C5-lab/README.md) | run 2026-12-16 | All measurements |
| [Electron source, `proxying_url_loader_factory.cc`, `url_loader_factory_gate.cc`, `electron_browser_context.cc`](https://github.com/electron/electron) | commit of 2026-12-16 | How the switch works |
| [Electron command-line switches](https://electronjs.org/docs/latest/api/command-line-switches) | read 2026-12-16 | Switch documented |
| [Chromium `client_socket_pool_manager.cc`](https://chromium.googlesource.com/chromium/src/+/main/net/socket/client_socket_pool_manager.cc) | main, read 2026-12-16 | 6 / 256 defaults |
| [Electron `net`](https://electronjs.org/docs/latest/api/net), [utilityProcess](https://github.com/electron/electron/blob/main/docs/api/utility-process.md), [MessagePortMain](https://github.com/electron/electron/blob/main/docs/api/message-port-main.md), [security](https://electronjs.org/docs/latest/tutorial/security) | read 2026-12-16 | APIs, security checklist |
| [undici DiagnosticsChannel](https://github.com/nodejs/undici/blob/main/docs/docs/api/DiagnosticsChannel.md), undici 8.14.1 package docs | 2026-12-04 release | Timing hooks, interceptors, `allowH2` |
| [Node `--use-system-ca`](https://nodejs.cn/api/cli/use_system_ca.html) | Node 23.8+ | System certificates |
| Source of [Insomnia](https://github.com/Kong/insomnia), [Bruno](https://github.com/usebruno/bruno), [Yaak](https://github.com/mountain-loop/yaak), [Hoppscotch](https://github.com/hoppscotch/hoppscotch) | heads of 2026-11-27 to 2026-12-16 | What others send with |
| [postman-runtime](https://github.com/postmanlabs/postman-runtime) | read 2026-12-16 | Postman's runtime |
| [Tauri webviews](https://v2.tauri.app/reference/webview-versions/), [WebDriver](https://v2.tauri.app/develop/tests/webdriver/), [updater](https://v2.tauri.app/plugin/updater/) | read 2026-12-16 | Shell comparison |
| [Wails v3.0.0](https://newreleases.io/project/github/wailsapp/wails/release/v3.0.0), [Electrobun CEF](https://blackboard.sh/electrobun/docs/apis/bundling-cef) | late 2026, undated | Shell comparison |
| [Electron code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing), [updates](https://www.electronjs.org/docs/latest/tutorial/updates), [electron-builder auto-update](https://www.electron.build/docs/features/auto-update) | read 2026-12-16 | Signing and updates |
| [Artifact Signing SKUs (mirror)](https://dotnet.territoriali.olinfo.it/en-us/azure/trusted-signing/how-to-change-sku) | undated mirror | Price, reported only |
