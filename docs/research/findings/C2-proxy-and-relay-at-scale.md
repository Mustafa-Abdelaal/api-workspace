# C2 Making Postboy's own relay carry 50 to 200 parallel requests

Research date: 2026-12-16. Repo read at commit `81bc4ef` (2026-12-16). Lab, scripts and 888 raw runs: [`C2-proxy-and-relay-at-scale/`](C2-proxy-and-relay-at-scale/). Confidence labels: **verified** (read in source or measured), **reported** (a source says so, not checked), **guess**.

## Answer in five lines

1. Today one held relay call holds one PHP-FPM worker for up to 30 s, and the stock pool has 5, so 5 held relays stall the whole API (measured: an ordinary request waited 4.5 s) [R1][S1][L].
2. Fifty single relay calls can never arrive tightly: even with a big pool and HTTP/2 they spread 25 ms on loopback and need 50 workers; 200 do not fit a modest server [L][C1].
3. One `POST /api/proxy/batch` call that takes one request plus `copies: N`, run by curl_multi inside one FPM worker, released 50 copies within **0.6 ms** (p50, loopback) and 200 within 2.8 ms, using about 24 to 36 MB (bare PHP) [L].
4. No new runtime is needed: Go did no better than PHP (0.9 ms), Node was worse (51 ms), and Octane or a sidecar adds a second thing to deploy and a second SSRF guard [L].
5. Any server-side batch breaks "the client is the only dispatcher", so it needs the owner's recorded exception first; the exception's scope is listed under the recommendation [R4][R5].

## What I found

### 1. Capacity today

| Item | Value | Confidence |
|:--|:--|:--|
| Relay limits | 30 s timeout, 10 MB response, 5 redirects, one Guzzle/cURL call per FPM request | verified [R2] |
| Throttle | `throttle:proxy` = 60 a minute per user (or IP) | verified [R3] |
| `pm.max_children` | 5 by default on Ubuntu's php8.3-fpm (dynamic, start 2) | verified [S1][C1] |
| nginx `worker_connections` | 768 in Ubuntu's nginx.conf; counts upstream connections too | verified (lab file), [S2] |
| FPM worker memory | 19 to 22 MB bare PHP (measured); 30 to 80 MB for Laravel | verified [L] / reported [S20] |
| Cost of one relay held 30 s | One worker blocked 30 s. `max_execution_time` counts CPU time on Linux, so waiting on the network is not cut off by it | verified [L][S3] |
| Pool starvation | 5 relays held 5 s on the stock pool: an ordinary `ping` took 4.51 s. With relays in their own pool: 0.006 s | verified [L] |
| Throughput today | 50 relays through the stock pool on the wan profile: 611 ms spread, 687 ms wall | verified [L] |

### 2. Runtimes

| Runtime | Release spread, N=50, loopback / wan (p50 ms) | Memory | Deploy effort | Failure behaviour |
|:--|:--|:--|:--|:--|
| PHP-FPM, one call per worker (C1 config) | 25.4 / 21.5 | one worker per request | 3 config lines [C1] | a slow target eats the pool |
| PHP-FPM, curl_multi in one worker (batch) | 0.6 (last-byte pause) / 5.7 | 23.8 MB at 50, 36.4 MB at 200 | one route + one pool | one worker per batch; caps bound the damage |
| Octane + Swoole | not measured | workers stay resident | whole app moves runtime; state leaks between requests; workers restart every 500 requests by default | reported [S4] |
| FrankenPHP / RoadRunner worker mode | no async outbound client built in, so same as FPM for this job | resident | whole app moves runtime | reported [S4][S5] |
| amphp / ReactPHP inside FPM | not measured; curl_multi already gives concurrency | similar | new Composer dependency | reported [S6] |
| Go sidecar | 0.9 (last-byte) / 5.5 | 14 MB at 50, 32 MB at 1,000 | new service, second SSRF guard | verified [L] |
| Node sidecar (fetch) | 51.2 / 50.2 | 77 MB at 50, 108 MB at 200 | new service | verified [L] |

For a small team the batch route inside the existing Laravel app wins: same deploy, same SSRF code, precision equal to Go (guess for the team-cost part).

### 3. Batch endpoint vs 50 single calls

| | 50 single relay calls | One batch call |
|:--|:--|:--|
| Spread at target (loopback, p50) | 25.4 ms (pool of 220, HTTP/2 to nginx) | 0.6 ms |
| Memory | 50 workers (1 to 4 GB under Laravel, guess) | one worker, ~0.08 MB per extra request, measured 22.9 MB at 50 and 34.7 MB at 200 |
| Streaming | each call returns alone | NDJSON line per finished copy plus a 200 ms heartbeat line, `X-Accel-Buffering: no`; verified through nginx HTTP/2 [L] |
| Cancellation | browser abort per call | caller gave up after 1.5 s: target counted 50 of 50 outbound requests cancelled. PHP only notices a gone client when it writes, hence the heartbeat [L][S7] |
| Big replies | 10 MB each | needs a batch-wide cap: 200 × 512 KB without one killed the worker at 128 MB after ~92 replies; with a 20 MB cap it finished at 37 MB RSS [L] |

Use `fetch` and read the stream; `EventSource` cannot POST with a bearer token (reported [S8]). Workflow threads already send one identical built request per step, so `copies: N` fits (verified [R6]); `thread_count` is capped at 50 today, so 200 needs that rule raised (verified [R7]).

### 4. Timing quality

| Release method (PHP curl_multi) | N=50 lo / wan | N=200 lo / wan | Notes |
|:--|:--|:--|:--|
| Fresh connections | 23.5 / 31.7 | 96.0 / 117.0 | grows ~0.5 ms per request (one TLS handshake at a time) |
| Warm connections | 1.1 / 6.1 | 4.9 / 12.7 | warm-up sends one extra request per connection to the target |
| HTTP/2 multiplex, no warm-up (`PIPEWAIT`) | 2.0 / 2.6 | 8.5 / 40.3 | only when the target speaks h2; at 200 curl opened 2 connections |
| Last-byte pause (`CURL_READFUNC_PAUSE`) | **0.6 / 5.7** | **2.8 / 8.6** | needs a body; PHP has no `CURLOPT_POSTFIELDSIZE`, so use `CURLOPT_UPLOAD` + `CUSTOMREQUEST POST` + `INFILESIZE` |

All verified [L], 12 runs each, every request arrived in every run. With a 100 KB body last-byte mattered more (loopback warm 10 to 18 ms vs last-byte 0.8 to 1.8 ms) [L]. On the wan profile the floor is the added jitter (± 3 ms per packet gives ~6 ms): **the server can release within about 1 ms, but the target sees whatever the network adds** [L]. For comparison, PortSwigger measured last-byte 4 ms median (sd 3) vs single-packet 1 ms (sd 0.3) over 20 requests Melbourne to Dublin (reported, 2023) [S9]; single-packet scales to 20 to 30 requests (reported, 2023) [S10]. I did not get curl to pack streams into one packet (not tested).

### 5. Safety (SSRF)

| Check | Today | Gap | Confidence |
|:--|:--|:--|:--|
| http/https only, host syntax | yes | | verified [R2] |
| Private, loopback, link-local, CGNAT, 0/8, multicast after DNS (A and AAAA, every address, fail closed) | yes, Symfony IpUtils + extra subnets | | verified [R2][L] |
| Connect to the checked IP (DNS rebinding) | pinned with `CONNECT_TO`, connected IP re-checked | | verified [R2] |
| Redirects | each hop re-checked, max 5, auth and cookies dropped cross-origin | | verified [R2] |
| IPv6 forms (`::ffff:7f00:1`, `::127.0.0.1`, NAT64, 6to4) and `2130706433` | blocked | | verified [L] |
| Cloud metadata | AWS 169.254.169.254 and fd00:ec2::254, Alibaba 100.100.100.200 blocked | `192.0.0.0/24` (incl. 192.0.0.192, used for Oracle classic metadata) and Azure 168.63.129.16 allowed | verified [L][S11][S12] |
| Ports | any port | no policy | verified [R2] |
| The server's own public IP | allowed | reaches services on that host | verified (code) / guess (impact) |
| Size and time | 10 MB, 30 s per call | a batch needs one batch-wide cap and one deadline | verified [R2][L] |
| Per-user limits | 60 a minute | no in-flight cap per user or server | verified [R3] |
| Audit log | none | log user, host, IP, method, status, count, never headers or bodies | verified [R2] |
| Egress firewall | none in DEPLOYMENT.md | OWASP recommends network-level blocking too | verified [R8] / reported [S13] |

### 6. What the target sees

All N requests come from the Postboy server's one IP, shared by every Postboy user (verified [R2]). Per-IP limits shape the result: nginx `limit_req` without `nodelay` queues the excess, which serialises a race; with it, excess gets 503 by default (reported [S14]). Cloud WAFs count late: Cloudflare says counters can lag "up to a few seconds" (reported, page updated 2026-08-25 [S15]); AWS WAF windows are 60 to 600 s, minimum limit 10, and "does not guarantee an exact limit match" (reported [S16]). So a 1 ms burst often passes, but the next run, and other users, may then be blocked (guess). The UI should mark a batch whose replies include 429, 503 or `Retry-After` as "throttled, result not valid".

### 7. Honest framing in the UI

Say: "Sent from the Postboy server (IP shown), not from your computer. Local and VPN addresses can't be used. Requests left the server within X ms (server clock); arrival at your API also depends on the network." Opt-in per run, shown in History, with the same production confirmation as a client send (from backlog CONCURRENCY-SERVER-RELAY, verified [R5]).

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| A. C1 config only (HTTP/2, pool 64, throttle 600) | ~50 single relays started within 9 ms [C1] | 3 config lines | pool sized by RAM; no tight release | none |
| B. Batch route in Laravel, own FPM pool, last-byte release | 50 copies within ~1 ms on the server, 200 within ~3 ms | one controller + service, a pool, a limiter | one worker per batch; needs batch caps | client-only dispatch (00-context) |
| C. B on Octane/Swoole | same, resident workers | runtime migration | state leaks, new ops | same as B |
| D. Go sidecar | same precision, less memory | new service, duplicated SSRF | two guards drift apart | same as B |
| E. Node sidecar | worse spread (51 ms) | new service | as D | same as B |

## Recommendation and the cheapest test to prove it

1. **Do A first** (it is C1's fix and needs no exception), and move `/api/proxy/*` to its own FPM pool so relays cannot starve the API.
2. **If the owner records the exception, build B**, smallest change from today:
   - `POST /api/proxy/batch` with the same body as `dispatch` plus `copies` (≤ 200).
   - Resolve and check the address once, pin all copies to it, reuse `ProxyService`'s guard.
   - Release: last-byte pause when there is a body; HTTP/2 `PIPEWAIT` when the target speaks h2; otherwise fresh connections and show the measured spread.
   - Stream NDJSON, heartbeat, stop all copies on disconnect; one 30 s deadline, 20 MB batch-wide reply cap.
   - Limits: 1 batch in flight per user, a separate per-user limiter (e.g. 600 copies a minute), global cap = relay pool size.
   - Add: port policy (80, 443, ≥ 1024: guess), deny the server's own IPs and 192.0.0.0/24, audit log without secrets, egress firewall for the relay pool's Unix user (guess).
3. **The exception must cover:** Workflow steps above the browser cap only; public hosts only, localhost never leaves the client; opt-in per run; release only, no retries, pacing or scheduling on the server; the limits above; logging without secrets; production confirmation and History like a client send.

**Capacity estimate** (guess, for 2 vCPU / 4 GB with ~1 GB for relays): single relays at 30 to 80 MB each give 12 to 30 in flight; batches at ~40 MB plus a 20 MB reply cap give ~16 batches, so ~800 (50-copy) to ~3,000 (200-copy) requests in flight.

**Cheapest test:** put `php/batchstream.php` behind the existing nginx in a separate FPM pool (no Laravel change), run `target/main.go` on a separate small VM in the same region, send 20 batches of 50 POST copies. Pass if all 50 arrive in every batch, the target's p95 spread is ≤ 10 ms (the lab's wan p95 was 6.6 ms with ± 3 ms jitter), and worker RSS stays under 64 MB. Then the backlog's feature tests: a batch above the browser cap goes via the relay, private addresses are refused, localhost never leaves the client.

## What I could not find out

- The real server's size, RAM, PHP version, pool settings and whether HTTP/2 is on (only DEPLOYMENT.md was read).
- Laravel's real per-worker memory in this app: Composer packages were not installed (that needs the owner's yes).
- Real internet jitter and real WAF behaviour; the lab used a synthetic delay and no WAF.
- Whether a single-packet (h2) release can be made from PHP curl; not tested.
- Octane and amphp were judged from docs, not measured.
- Whether production has IPv6 egress, or runs on Azure or Oracle (which makes the metadata gaps matter).

## Sources

All read or measured 2026-12-16 unless noted.

| Id | Link | Date of source | Used for |
|:--|:--|:--|:--|
| L | [lab](C2-proxy-and-relay-at-scale/) (`results.jsonl`, `results-summary.md`) | 2026-12-16 | all measurements |
| C1 | [C1-browser-connection-cap.md](C1-browser-connection-cap.md) | 2026-12-16 | HTTP/2, pool 64, 9 ms start |
| R1 | [backend/docker/nginx.conf.template](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/backend/docker/nginx.conf.template), [DEPLOYMENT.md](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/DEPLOYMENT.md) | commit 2026-12-16 | nginx and FPM setup |
| R2 | [ProxyService.php](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/backend/app/Services/ProxyService.php), ProxyController.php, ProxyRequestRequest.php | commit 2026-12-16 | relay limits and guards |
| R3 | [AppServiceProvider.php](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/backend/app/Providers/AppServiceProvider.php), routes/api.php | commit 2026-12-16 | throttle |
| R4 | [docs/rules/architecture.md](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/docs/rules/architecture.md), [00-context.md](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/docs/research/00-context.md) | commit 2026-12-16 | narrow relay exception, non-goals |
| R5 | [docs/backlog.md](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/docs/backlog.md) CONCURRENCY-SERVER-RELAY | owner's words 2026-12-14 | opt-in, visible, done-when |
| R6 | [frontend/src/hooks/useRunScenarioSuite.ts](https://github.com/Mustafa-Abdelaal/api-workspace/blob/81bc4ef/frontend/src/hooks/useRunScenarioSuite.ts), frontend/src/lib/requestDispatcher.ts | commit 2026-12-16 | one built request per step |
| R7 | StoreScenarioSuiteRequest.php, UpdateScenarioSuiteRequest.php | commit 2026-12-16 | `thread_count` max 50 |
| R8 | DEPLOYMENT.md | commit 2026-12-16 | no egress firewall described |
| S1 | https://www.php.net/manual/en/install.fpm.configuration.php | current | pool settings |
| S2 | https://nginx.org/en/docs/ngx_core_module.html#worker_connections | current | worker_connections |
| S3 | https://www.php.net/manual/en/function.set-time-limit.php | current | CPU time only |
| S4 | https://laravel.com/docs/12.x/octane | current (Laravel 12) | Octane servers, Swoole tasks, restarts |
| S5 | https://frankenphp.dev/docs/worker/ | current | worker mode |
| S6 | https://github.com/amphp/http-client (v5.3.8) | tag seen 2026-12-16 | async client, PHP ≥ 8.1 |
| S7 | https://www.php.net/manual/en/features.connection-handling.php | current | abort detected on write |
| S8 | https://laravel.com/docs/12.x/responses (event streams) | current | stream responses, EventSource GET |
| S9 | https://portswigger.net/research/smashing-the-state-machine | 2023-08-09 | last-byte vs single-packet |
| S10 | https://portswigger.net/research/the-single-packet-attack-making-remote-race-conditions-local | 2023-10-18 | 20 to 30 requests |
| S11 | https://www.iana.org/assignments/iana-ipv4-special-registry/iana-ipv4-special-registry.xhtml | updated 2026-12-08 | 192.0.0.0/24 not globally reachable |
| S12 | https://learn.microsoft.com/en-us/azure/virtual-network/what-is-ip-address-168-63-129-16 | 2025-07-25 | Azure WireServer is a public IP |
| S13 | https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html | no date shown | SSRF checklist |
| S14 | https://nginx.org/en/docs/http/ngx_http_limit_req_module.html | current | burst, nodelay, 503 |
| S15 | https://developers.cloudflare.com/waf/rate-limiting-rules/ | 2026-08-25 | counter delay, periods |
| S16 | https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-rate-based-high-level-settings.html | current | windows, minimum 10, not exact |
| S17 | https://curl.se/libcurl/c/CURLOPT_READFUNCTION.html, https://curl.se/libcurl/c/CURLOPT_PIPEWAIT.html, https://curl.se/libcurl/c/CURLMOPT_MAX_CONCURRENT_STREAMS.html | current | pause, multiplexing |
| S18 | https://github.com/symfony/symfony/blob/v7.4.25/src/Symfony/Component/HttpFoundation/IpUtils.php | v7.4.25 | private subnet list |
| S19 | https://github.com/stripe/smokescreen | current | egress proxy pattern |
| S20 | https://deploynix.io/blog/tuning-php-fpm-for-laravel-workers-memory-and-process-management | 2026-04-11 | 30 to 80 MB per worker |
