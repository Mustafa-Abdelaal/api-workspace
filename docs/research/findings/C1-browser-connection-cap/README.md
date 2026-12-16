# C1 probe and rig

Companion files for [../C1-browser-connection-cap.md](../C1-browser-connection-cap.md). Scratch tools only, not part of the app.

## c1-probe.mjs (test page + server)

```bash
node c1-probe.mjs            # Node 20+, no packages. MAX_STREAMS=256 by default
```

- `http://localhost:8080` HTTP/1.1, `https://localhost:8443` HTTP/2, `https://localhost:8444` HTTP/1.1 over TLS.
- Makes a self-signed cert with openssl on first run, or uses `cert.pem`/`key.pem` here (mkcert is easiest for a trusted one).
- Open a port in the browser, set N and delay, press Run. `/stats` returns peak open requests, TCP connections and arrival spread; `/reset` clears them.

## nginx-fpm-rig (stands in for the relay)

Replace `RIG_DIR` with the folder holding these files and `PROBE_DIR` with the folder holding the probe's `cert.pem`/`key.pem`, then:

```bash
php-fpm8.3 -y fpm.conf            # Ubuntu default pool: pm dynamic, pm.max_children 5
nginx -c "$PWD/nginx.conf"        # https://localhost:9443, HTTP/2; /relay -> PHP, /node/ -> probe
curl -sk --http2 --parallel --parallel-max 50 "https://localhost:9443/relay?ms=1000&[1-50]" -o /dev/null
python3 fpmconc.py arrivals.log   # max concurrent in PHP, first-to-last start spread
```

For the 64-worker run change `fpm.conf` to `pm = static` and `pm.max_children = 64`.

## Results, 2026-12-16 (curl 8.5, h2load, nginx 1.24, PHP 8.3, Node 22; no real browser)

| Run | Peak in flight | Connections | Wall time, 50 × 1 s |
|---|---|---|---|
| probe 8443 HTTP/2, curl 50 multiplexed | 50 | 1 | 1.02 s |
| probe 8444 HTTP/1.1 TLS, curl capped at 6 | 6 | 6 | 9.04 s |
| nginx HTTP/2 → probe | 50 | 1 | 1.02 s |
| nginx HTTP/2 → probe, h2load 200 streams × 3 s | 128 | 1 | 6.04 s |
| nginx HTTP/2 → PHP-FPM, max_children 5 | 5 | 1 | 11.52 s |
| nginx HTTP/2 → PHP-FPM, static 64 | 50 | 1 | 1.03 s |
