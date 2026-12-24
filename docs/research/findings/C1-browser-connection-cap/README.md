# C1 probe and rig

Companion files for [../C1-browser-connection-cap.md](../C1-browser-connection-cap.md). Scratch tools only, not part of the app.

## c1-probe.mjs (test page + server)

```bash
node c1-probe.mjs            # Node 20+, no packages. MAX_STREAMS=256 by default
```

- `http://localhost:8080` HTTP/1.1, `https://localhost:8443` HTTP/2, `https://localhost:8444` HTTP/1.1 over TLS.
- Makes a self-signed cert with openssl on first run, or uses `cert.pem`/`key.pem` here (mkcert is easiest for a trusted one).
- Open a port in the browser, set N and delay, press Run. `/stats` returns peak open requests, TCP connections and arrival spread; `/reset` clears them. All host names that reach one port share one counter.
- 2026-12-16, second pass: port 8444 now uses `node:https`. Before, it used Node's HTTP/2 server with `ALPNProtocols: ['http/1.1']`, and browsers still got HTTP/2 there.
- The "Browser says protocol" line can be empty (it was in Chromium 158 for `fetch` entries); the server's "server saw" column is the reliable one.

## browser-run (the probe in a real browser)

```bash
npm i puppeteer-core @sparticuz/chromium      # in a scratch folder; or set CHROME_PATH to a local Chrome
node ../c1-probe.mjs &
node drive.mjs '[{"label":"h2 100","origin":"https://localhost:8443","n":100,"ms":1000}]'
node drive.mjs '[{"label":"h1 100","origin":"http://localhost:8080","n":100,"ms":1000}]' --enable-features=HappyEyeballsV3:max_stream_per_group/64
node iframes.mjs & node frames.mjs 'k=4&n=48&ms=1000&mode=credentialless'    # modes: same, cross, credentialless, sandbox
```

- `results-chromium158.jsonl`: every probe case of the report, run 2026-12-16 in Chromium 158.0.8127.0 (headless shell, Linux, loopback, each request held by the server for the given ms). The keepalive line was measured with a one-off script and has no arrival spread.
- `results-iframes-chromium158.jsonl`: the iframe cases.
- The coalescing case needs a certificate the browser trusts (a local CA added to the NSS store, or mkcert) and `INSECURE=0`. With the self-signed default, Chromium keeps one connection per name.
- The many-subdomain cases (`h1.localhost` … `s120.localhost`) rely on Chromium sending `*.localhost` to loopback.

## nginx-fpm-rig (stands in for the relay)

Replace `RIG_DIR` with the folder holding these files and `PROBE_DIR` with the folder holding the probe's `cert.pem`/`key.pem`, then:

```bash
php-fpm8.3 -y fpm.conf            # Ubuntu default pool: pm dynamic, pm.max_children 5 (production uses php8.2-fpm, same default)
nginx -c "$PWD/nginx.conf"        # https://localhost:9443, HTTP/2; /relay -> PHP, /node/ -> probe
curl -sk --http2 --parallel --parallel-max 50 "https://localhost:9443/relay?ms=1000&[1-50]" -o /dev/null
python3 fpmconc.py arrivals.log   # max concurrent in PHP, first-to-last start spread
```

For the 64-worker run change `fpm.conf` to `pm = static` and `pm.max_children = 64`.

## Rig results, first pass 2026-12-16 (curl 8.5, h2load, nginx 1.24, PHP 8.3, Node 22; no browser)

| Run | Peak in flight | Connections | Wall time, 50 × 1 s |
|---|---|---|---|
| probe 8443 HTTP/2, curl 50 multiplexed | 50 | 1 | 1.02 s |
| probe 8444, curl capped at 6 by `--parallel-max 6` (the port itself was serving HTTP/2 then, see above) | 6 | 6 | 9.04 s |
| nginx HTTP/2 → probe | 50 | 1 | 1.02 s |
| nginx HTTP/2 → probe, h2load 200 streams × 3 s | 128 | 1 | 6.04 s |
| nginx HTTP/2 → PHP-FPM, max_children 5 | 5 | 1 | 11.52 s |
| nginx HTTP/2 → PHP-FPM, static 64 | 50 | 1 | 1.03 s |
