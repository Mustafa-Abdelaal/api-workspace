# C3 How race-condition tools make requests land at the same instant

> **Read first:** `00-context.md`. **Goal:** learn the best known techniques for firing N requests so close in time that a race condition shows up, and say which ones Postboy can use inside its rules.

## Why it matters

Postboy's whole concurrency promise is "exactly one of fifty simultaneous requests should win". Sending 50 requests in a loop is not simultaneous: network jitter and connection set-up spread them out, and a real race may stay hidden. Security testers have studied exactly this problem.

## Questions

1. **The state of the art.** What do Burp Suite's Turbo Intruder and Repeater (the "single-packet attack" for HTTP/2, "last-byte sync" for HTTP/1.1), Caido, `race-the-web`, k6, Gatling, `vegeta`, `oha`, `wrk2` and similar tools do to line requests up? Explain each technique in plain words: what is sent early, what is held back, what releases them.
2. **Which techniques work from where.** For each: does it need raw sockets (so no browser), or can a browser `fetch()` do it (HTTP/2 multiplexing, `ReadableStream` request bodies held open then closed together, `keepalive`)? Which need control of TCP packets (desktop app or helper only)?
3. **How tight is tight.** Published measurements of the spread between the first and last request for each technique (milliseconds or microseconds), over HTTP/1.1 and HTTP/2. How does a PHP-FPM or Node target handle them (does the server serialize before the race window)?
4. **What a good race test reports.** How do these tools show the result: arrival spread, response order, which request "won"? What would make Postboy's concurrency timeline more trustworthy?
5. **Pitfalls that fake or hide a race**: connection warm-up, TLS handshake cost, DNS, a gateway that serializes per connection or per session, Laravel's session or cache locks, database isolation levels. A checklist the user could read before trusting a "no race found" result.
6. **A learning path** for the team: which one or two papers or talks to read first.

## Already known

- Postboy's principle: concurrency correctness is *deterministic, not simulated*. No timing shims, retries or smoothing that could mask or fake a race.
- Workflows share variables extracted mid-run deterministically (never by network arrival order).
- Workflows are for correctness, not volume. A technique that needs 10,000 requests is out of scope; one that needs 50 well-aligned ones is the target.

## Limits

A scripting engine and a load-test dashboard are out of scope. Techniques are in scope if they live inside the existing Workflow step settings (threads, delay).

## Hand back

A comparison table of techniques (works in browser, needs desktop, needs helper), the tightest spread each can reach, and a ranked suggestion of what Postboy should adopt first.
