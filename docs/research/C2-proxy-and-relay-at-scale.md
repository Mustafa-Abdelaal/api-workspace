# C2 Making Postboy's own relay carry 50 to 200 parallel requests

> **Read first:** `00-context.md`. **Goal:** a plan for a server-side relay that does not become the new bottleneck, and the safety rules it needs.

## Why it matters

The web build already sends single requests through `POST /api/proxy/dispatch` on a Laravel server (nginx and PHP-FPM in production). The owner wants a fallback where a big batch is sent from the server when the browser cannot hold enough connections. If the relay is PHP-FPM with a handful of workers, 50 simultaneous relays could queue behind each other and the "race" would be fake.

## Questions

1. **Capacity today.** In a standard nginx + PHP-FPM setup, how many simultaneous relays does a pool allow, and what decides it (`pm.max_children`, memory per worker, nginx `worker_connections`)? What does a relay held for 30 seconds cost?
2. **Better runtimes.** Compare, for "hold many open outbound HTTP requests at once": PHP-FPM, Laravel Octane (Swoole, RoadRunner, FrankenPHP), a PHP fiber/async client (Guzzle async promises, `curl_multi`, Amp, ReactPHP), or a tiny sidecar in Go or Node next to Laravel. Cost, deployment effort on a small team's server, and failure behaviour. Which fits a small team best?
3. **One batch call or many single calls?** A batch endpoint (client sends all 50 in one call, server fires them together and streams results back) versus 50 single relay calls. Effects on timing accuracy, memory, streaming results to the browser (SSE or chunked response), and cancellation.
4. **Timing quality.** How closely in time can a server release N outbound requests (microseconds to milliseconds)? Techniques: prepare all connections first and release the last byte together (see C3), HTTP/2 multiplexing on the outbound side, connection warm-up. What does the server's own jitter do to a race test?
5. **Safety.** Current best practice for an outbound relay (SSRF): blocking private, loopback, link-local and metadata addresses including after DNS resolution and redirects (DNS rebinding), IPv6 forms, port limits, response size and time caps, per-user rate limits, audit logging without secrets. A short checklist we can test against.
6. **What the target sees.** One source IP and many requests: any rate limiting or WAF behaviour that would distort the result (and a note for the user interface to explain it)?
7. **Honest framing.** When a result comes from the server, not the user's machine, what must the UI say so nobody mistakes it for a client send (target sees a different IP; `localhost` and VPN targets unreachable)?

## Already known

- The single-request relay exists and has SSRF guards, a 10 MB file and 20 MB total upload limit, and a fixed 30 second limit.
- The owner's backlog entry (`CONCURRENCY-SERVER-RELAY`) wants it opt-in and visible, never silent.
- This breaks the product rule "client is the only dispatcher" unless the owner records an exception; do not argue the rule, say what the exception must cover.

## Hand back

A recommendation (which runtime or approach, with the smallest change from today), a numbers-based estimate of how many parallel relays it holds on a modest server, and a test plan that proves 50 requests arrive within a stated window.
