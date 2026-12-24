# S3 lab: scripts and raw results

Scratch lab behind `../S3-security-review.md`, run on 2026-12-17 in a Linux container (Ubuntu 24.04). Everything talked to loopback servers this lab started. No live Postboy server, IdP or third-party system was contacted.

**Versions:** Electron 45.8.0 (Chrome 156.0.8078.149), PHP 8.3.6 CLI with curl, illuminate/http 12.77.0, guzzlehttp/guzzle 7.19.1, gitleaks 8.30.1 (built with `go install`), @secretlint/core 14.1.0 with the recommend preset 13.1.0, esbuild 0.28.2. All were installed into the scratch folder by exact name, not from Postboy's lockfiles.

## 1. Electron (`electron/`)

Runs Postboy's own `electron/main.js` and `electron/preload.js` **unchanged** (copied into `electron/app/`, sha256 checked against `main`). Because the app is not packaged, `main.js` loads `http://localhost:5173`, which `servers.js` serves as a stand-in app page. `lab-main.js` only adds observers and clicks links with a user gesture.

```bash
npm i electron@45.8.0
mkdir -p app && cp ../../../../electron/main.js ../../../../electron/preload.js app/
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj /CN=localhost -addext "subjectAltName=IP:127.0.0.1"
sed -i "s|FP_PLACEHOLDER|sha256/$(openssl x509 -in cert.pem -outform der | openssl dgst -sha256 -binary | base64)|" pages/evil.html
OUT=results/pages.jsonl node servers.js &
for m in markdown plain windowopen navigate navigatenocert; do OUT=results/results-$m.jsonl MODE=$m xvfb-run -a npx electron --no-sandbox lab-main.js; done
xvfb-run -a npx electron --no-sandbox filetest/main.js     # production-style file:// page
```

| Mode | What it does | Result (`results/`) |
|:--|:--|:--|
| `markdown` | clicks `<a target="_blank" rel="noopener noreferrer">`, the markup `InlineMarkdown` renders for a link in an endpoint description | new Electron window in the default session; **no** `electronAPI`; reads `http://127.0.0.1:18200/secret` (sends no CORS headers) → `INTRANET-SECRET-42`; notifications, geolocation, camera, microphone, clipboard-read all `granted`; `navigator.clipboard.readText()` returns the user's clipboard |
| `plain`, `windowopen` | `target="_blank"` without `rel`, and `window.open()` | same as above (`window.opener` set for `window.open`) |
| `navigate` | the main window itself goes to the outside page | the page **has** `electronAPI`; calls `acceptCertificate(fp)` then fetches a self-signed HTTPS server: succeeds with **no dialog**; calls `oauth2Authorize(<fake IAM>, loopback, 'iam')` with its own PKCE challenge and gets `code=FAKE-CODE-123` back |
| `navigatenocert` | control: same without `acceptCertificate` | the self-signed fetch waits on the Accept/Reject dialog and times out after 5 s |
| `filetest` | `file://` page with the production window's `webPreferences` | `fetch('file:///etc/passwd')` and XHR both return the file |

`results/results-pages-run1.jsonl` holds the page reports for the first five runs in order; `results-pages-control.jsonl` the control run; `results-filepage.jsonl` the file test. The `preload: null` in the observer lines is Electron hiding the field from `getLastWebPreferences()`, not a missing preload; `hasElectronAPI` in the page reports is the real answer.

## 2. Relay (`relay/`)

Runs `backend/app/Services/ProxyService.php` (with `CappedStream`, `ProxyRequestDTO`, `BaseDTO`, `SsrfViolationException` copied beside it) on real sockets. The only change is `lab-guard.diff`: 127.0.0.2 to 127.0.0.9 count as "public" so loopback can play the internet, while 127.0.0.1 stays private. A second copy, `ProxyServiceNoPin`, drops the `CURLOPT_CONNECT_TO` line as a control. `dns.py` answers the first A query for `*.rebind.test` with 127.0.0.2 and every later one with 127.0.0.1 (TTL 0); `/etc/resolv.conf` pointed at it for the run and was restored after.

```bash
composer require illuminate/http:^12 illuminate/container:^12 guzzlehttp/guzzle:^7.9
mkdir src && cp <backend>/app/Services/{ProxyService,CappedStream}.php <backend>/app/DataTransferObjects/{ProxyRequestDTO,BaseDTO}.php <backend>/app/Exceptions/SsrfViolationException.php src/
patch src/ProxyService.php lab-guard.diff   # then make ProxyServiceNoPin.php without the CURLOPT_CONNECT_TO line
python3 servers.py & sudo python3 dns.py &   # and nameserver 127.0.0.1 in /etc/resolv.conf for the run
php run.php all > results/cases.jsonl
```

| Case | Result (`results/cases.jsonl`) |
|:--|:--|
| DNS rebinding, real code | one A lookup (127.0.0.2), the POST reached only the public stand-in |
| DNS rebinding, pin removed | curl looked the name up again, got 127.0.0.1, **the POST reached the private service**, and only then `guardConnectedIp` threw. The after-check hides the response; it does not stop the write |
| Cross-origin redirect (302 to another host) | `Authorization` and `Cookie` dropped; `X-API-Key`, `Api-Key`, `X-Auth-Token` and `PRIVATE-TOKEN` **arrived at the third-party host** |
| Same-origin redirect | all headers kept (expected) |
| Private target, closed port 1 | blocked; any port accepted |

## 3. Shared-data scanning (`redaction/`)

`entry.ts` re-exports Postboy's own `redactSharedResponseBody` (bundled from `frontend/src` with esbuild, alias `@`). `corpus.mjs` builds 17 response bodies holding a **fake, random** credential in a real format, 200 ordinary bodies (UUIDs, commit hashes, pagination cursors, CSRF and request ids, small images, public keys, prose, already-masked values) and 3 with personal data. The corpus is generated at run time and **not committed**, so no credential-shaped string sits in the repo. `evaluate.mjs` runs Postboy's masking (with no sent values, i.e. secrets the response itself returns), gitleaks with its default 222 rules, and secretlint's recommend preset.

```bash
npm i esbuild @secretlint/core @secretlint/secretlint-rule-preset-recommend
GOBIN=$PWD/bin go install github.com/zricethezav/gitleaks/v8@v8.30.1
npx esbuild entry.ts --bundle --platform=node --format=esm --alias:@=<repo>/frontend/src --outfile=postboy-redaction.mjs
openssl genrsa 2048 > fake_rsa.pem && node corpus.mjs && node evaluate.mjs
```

| Detector | Secrets caught (of 17) | Ordinary bodies flagged (of 200) |
|:--|:--|:--|
| Postboy masking today (field names) | 3 | 0 real false alarms (it rewrote 20 already-masked or `{{var}}` placeholders, harmless) |
| gitleaks, all rules | 14 | **50** (all `generic-api-key`: 30 pagination cursors, 20 publishable keys / client ids) |
| gitleaks without `generic-api-key` | 9 | 0 |
| secretlint recommend | 9 | 0 |
| Postboy + gitleaks without generic | 12 | 0 |
| Postboy + gitleaks without generic + secretlint | 14 | 0 |
| any of them, personal data (email, phone, card, national id) | 0 of 3 | n/a |

Missed by everything: an opaque token under `"sid"`, a bearer token inside a returned `headers` object, and (except gitleaks' generic rule) `token=` in a plain-text body. Per-case table: `redaction/results.md`.

## 4. Dependency audits (`audit/`)

See `audit/audit-2026-12-17.md`.

## Limits

Loopback only; one Linux machine; Electron run in dev mode (the production window differs only in loading `file://`, tested separately); permissions were read through `navigator.permissions` and `Notification.requestPermission()`, and camera and microphone were not opened (no devices in the container); the IAM step used a fake IdP that approves at once, so whether the real IdP asks the user again is not known; Windows and macOS not run; `npm audit signatures` not run.
