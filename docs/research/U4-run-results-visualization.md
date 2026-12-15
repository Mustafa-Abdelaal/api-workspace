# U4 Showing concurrent runs and failures

> **Read first:** `00-context.md`. **Goal:** better ways to show what happened when 50 requests raced, and what a developer should read first after a failure.

## Why it matters

A Workflow run produces many threads, per-thread and whole-batch assertions, a concurrency timeline with millisecond marks, a pass or fail verdict and a run history. The point is to see *why* "exactly one should win" failed. If the picture is unclear, the feature's main promise is wasted. The screen already leads with the verdict, a first-failure jump and a timeline.

## Questions

1. **Survey visual languages for concurrent activity**: Chrome DevTools Network waterfall, Chrome and Firefox performance flame charts, Playwright Trace Viewer, Jaeger and Zipkin trace views, k6 and Grafana dashboards, Gatling reports, Postman Runner results, Burp Turbo Intruder, Cypress and Jest result views, GitHub Actions and Azure Pipelines run pages. What does each show first? Links with screenshots.
2. **The race-specific picture**: for N simultaneous requests, what shows "who won"? A swimlane per thread with start, first byte and end; a dot per response coloured by status; a histogram of response times; an arrival-order strip. Which is easiest for a person to read in five seconds?
3. **Failure triage**: patterns for "what failed, where, and why" (grouped failures, a diff of the expected and actual, "first failing step" focus, grouping 49 identical failures into one row with a count, showing the one odd response out). How do test runners group repeated failures?
4. **Comparing runs**: earlier versus later (we already have a compare and a flaky banner). How do tools mark flaky tests, trends over several runs, and differences between runs (Datadog, BuildPulse-style, Allure)?
5. **Timing breakdown per request**: DNS, connect, TLS, first byte, download, as DevTools shows. In a browser, the Resource Timing API limits this for cross-origin responses (`Timing-Allow-Origin`): what is actually available in the web build versus a Node sender, and what must the UI say when it is missing?
6. **Sharing a result**: copy a bug report (shipped for single requests), export JUnit and JSON (shipped), a link to a run (shipped). What do people want in a failed-race report to paste into a ticket?
7. **Honesty cues**: how do tools show that a result is not trustworthy (a run throttled by the browser's 6-connection cap, a relay that staggered arrivals)? A "requests actually in flight" meter, an "arrival spread" number. Is that standard anywhere?

## Already known

- No streak or score that rewards volume (owner rule). A reward may mark quality instead.
- Per-thread colours: green when the step's rules held, red when a thread failed, orange when a whole-batch rule failed.
- No load-test dashboards (percentile charts and so on) while Workflows stay correctness-focused; the owner may revisit.

## Hand back

Three layouts for the run result (words and links), the single most useful "honesty" indicator, and a ranked list of small additions to the existing screen.
