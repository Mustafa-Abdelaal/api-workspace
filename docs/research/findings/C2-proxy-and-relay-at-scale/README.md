# C2 lab: releasing 50 to 200 requests from the server

This folder holds everything behind the numbers in `../C2-proxy-and-relay-at-scale.md`.
It was run on 2026-12-16 in a Linux sandbox (4 vCPU Xeon 2.1 GHz, 16 GB, Ubuntu 24.04,
PHP 8.3.6 with curl 8.5.0, nginx 1.24.0, Go 1.27.5, Node 22.23.5). Bare PHP was used, not
Laravel: the project's Composer packages were not installed.

**Lab only.** The senders skip TLS certificate checks because the target uses a self-signed
certificate. Never copy that into Postboy.

## What is here

| Path | What it is |
|:--|:--|
| `target/main.go` | HTTPS (HTTP/1.1 and HTTP/2) target on 127.0.0.1:9443, plain HTTP on 9080. Records when each request's headers and body finish arriving, grouped by batch id (`?b=` or `X-B`). `/stats?b=` returns the spread. `?hold=ms` holds the reply and counts cancelled requests, `?size=KB` sends a large reply. |
| `delay/main.go` | TCP forwarder 9444 → 9443 that adds 15 ms ± 3 ms one-way delay to every chunk (the "wan" profile). `tc netem` was not available. |
| `gosend/main.go` | Go sender: `fresh`, `warm`, `lastbyte`, `h2` modes. |
| `php/batch.php` | One PHP process sends N copies with curl_multi: `fresh`, `warm`, `h2`, `h2cold` (HTTP/2 with PIPEWAIT, no warm-up), `pause` (curl last-byte via read-callback pause), `lastbyte` (raw sockets). |
| `php/batchstream.php` | Prototype batch endpoint: streams one NDJSON line per finished request, heartbeat, stops all outbound requests when the caller disconnects, batch-wide response cap. |
| `php/relay.php` | One request per FPM call, like today's relay. |
| `php/ping.php` | Ordinary endpoint for the pool-starvation test. |
| `node/nodesend.mjs` | Node built-in fetch, N requests in the same tick after a JIT warm-up. |
| `conf/fpm.conf`, `conf/nginx.conf` | FPM pools `relay` (static 220) and `today` (Ubuntu stock dynamic, max 5); nginx with HTTP/2. Replace `/path/to/C2-proxy-and-relay-at-scale`. |
| `ssrf/guardcheck.php` | Replays the relay's address check (Symfony IpUtils 7.4.25 + the relay's extra subnets) against tricky addresses. |
| `bench.py`, `summarize.py` | Runs every sender R times for N = 50, 100, 200 on both profiles, then makes the table. |
| `starve.sh` | Holds 5 relays on the stock pool and times an ordinary request. |
| `results.jsonl`, `results-summary.md` | 888 raw runs and the summary table. |

## How to run

```sh
# 1. Build and start the target and the delay proxy
(cd target && go build -o target . && ./target &)
(cd delay && go build -o delay . && ./delay &)
(cd gosend && go build -o gosend .)

# 2. Self-signed cert for nginx, then start FPM and nginx with the configs in conf/
openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj /CN=localhost \
  -keyout conf/relay.key -out conf/relay.crt
php-fpm8.3 -y conf/fpm.conf -F &
nginx -c "$PWD/conf/nginx.conf"

# 3. Run and summarise
python3 bench.py          # writes results.jsonl
python3 summarize.py results.jsonl > results-summary.md
```

`spread` = time from the first to the last request body finishing at the target, on the
target's own clock. `middle-90%` drops the first and last 5 %.

## Known limits of this lab

- Loopback and a synthetic delay, not the real internet. The wan profile's ± 3 ms jitter sets a
  floor of about 6 ms on the spread.
- Bare PHP workers use about 20 MB. Laravel workers are reported at 30 to 80 MB, not measured here.
- No real WAF or CDN in front of the target.
