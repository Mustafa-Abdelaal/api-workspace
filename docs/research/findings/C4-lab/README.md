# C4 lab: reference helper, security tests, browser probes, build sizes

Scratch lab behind [`../C4-local-helper-and-agents.md`](../C4-local-helper-and-agents.md). Run on 2026-12-16 in a Linux container (Ubuntu 24.04, 4 vCPU, 15 GB). Not production code.

**Versions:** Node 22.23.5 and 26.15.0, `ws` 8.23.3, `undici` 8.14.1, Electron 45.8.0 (Chrome 156.0.8078.149), WebKitGTK 2.52.6, Go 1.27.5 (`github.com/coder/websocket` 1.8.16), Rust 1.97.0 (axum 0.8, reqwest 0.12), Bun 1.4.4, PyInstaller 6.22.3 on Python 3.12.3 (aiohttp 3.14.5). Deno could not be measured: `deno compile` needs a runtime download from a host this sandbox blocks.

## Files

| File | What it is |
|:--|:--|
| `helper.mjs` | Reference helper: one WebSocket on `127.0.0.1:47219/v0`, pairing code, hashed token, Host and Origin checks, batch in, results out, abort. `PB_BRIDGE=1` adds the `/bridge` tab for Safari. |
| `security.test.mjs` | 16 security cases (T1–T16) and 2 function cases (F1, F2). Uses `../C5-lab/server.js` as the slow target. |
| `results-security.txt` | 18 of 18 pass (Node 22). Against the Bun build: T1–T16 pass, F1–F2 fail (see below). |
| `pagesrv.mjs`, `page.html` | Stand-in for the Postboy web origin, served over https on the container's non-loopback address `192.0.2.2:8443`. The page tries `fetch` and `WebSocket` to loopback, then a 50-request batch through the bridge tab. |
| `electron-probe.cjs`, `webkit-probe.py`, `run-browsers.sh` | Load the page in Chromium 156 (Electron) and WebKitGTK 2.52.6. |
| `results-browsers.jsonl` | One line per engine. |
| `ship/` | The same minimal helper contract in Go, Rust and Python, `measure.mjs` (start-up, memory, 200 × 500 ms batch), `macho_sig.py` (checks a Mach-O for a code signature), `results-ship.jsonl`. |

## How to rerun (about 15 minutes)

```bash
npm i ws@8 undici@8                                   # here
node --test --test-concurrency=1 security.test.mjs    # 18 cases
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj /CN=lab -addext "subjectAltName=IP:<your LAN IP>"
# edit 192.0.2.2 in page.html / pagesrv.mjs / probes / run-browsers.sh to your LAN IP, then:
./run-browsers.sh env PERM=deny xvfb-run -a npx electron --no-sandbox electron-probe.cjs
./run-browsers.sh xvfb-run -a python3.12 webkit-probe.py 70
# sizes:
(cd ship/go && GOOS=windows GOARCH=amd64 go build -trimpath -ldflags='-s -w' -o out/w.exe .)   # and the other 5 targets
(cd ship/rust && cargo build --release)
bun build --compile --minify helper.mjs --outfile out/bun-linux-x64                          # add --target=bun-windows-x64 etc.
node26 --build-sea sea.json     # sea.json: {"main":"helper.cjs","output":"...","useCodeCache":true}; bundle helper.mjs with esbuild first
node ship/measure.mjs <name> <binary> <min|ref> <port>   # with ../C5-lab/server.js 18080 running
```

## Results in short

- **Browsers** (`results-browsers.jsonl`): Chromium 156 (Electron) allowed `fetch` and `ws://` to `127.0.0.1`/`localhost` from the https page, and did not ask for any permission (Electron is not Chrome: it did not show Local Network Access at all, so this says nothing about Chrome's prompt). WebKitGTK 2.52.6 blocked all three as mixed content (`[blocked] The page at https://… requested insecure content from ws://127.0.0.1:47219/v0`). In both engines the bridge tab ran 50 requests at 500 ms each in 531–546 ms.
- **Security:** all 16 cases pass. Tests send forged `Host` and `Origin` headers from Node, standing in for what a rebinding page, a hostile page or a local script would send.
- **Bun:** `bun build --compile` swaps `ws` and `undici` for its own built-ins. The security layer worked unchanged, but the sender crashed on `Agent.close()` (`TypeError: l.close is not a function`) after the batch had gone out (peak 200).
- **Node SEA cross-build:** injecting the blob into the Windows `node.exe` from Linux worked (101.6 MB) and printed `The signature seems corrupted!`: Node's own signature is broken and the file must be signed again. Not run on Windows.

## Limits

One Linux machine, loopback only. No real Chrome, Edge, Brave, Firefox or Safari (browser downloads are blocked in this sandbox); WebKitGTK shares WebKit's mixed-content code with Safari but is not Safari. No Windows or macOS run of any binary.
