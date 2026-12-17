# U4 Showing concurrent runs and failures

Researched 2026-12-17. I measured the numbers in the lab in [`U4-lab/`](U4-lab/README.md). The lab ran Electron 45.8.0 (Chromium 156), the version Postboy pins, with a page that sends exactly as `useRunScenarioSuite.ts` and `requestDispatcher.ts` do at commit 5f1a302. The target is a loopback server that logs each arrival and runs a 150 ms check-then-act coupon race. There were 100 runs: 5 cases × 2 request modes × N = 20 and 50 × 5 runs each.

Confidence labels:
- **verified**: I ran it or read the code.
- **reported**: a credible source says so, but I did not check it.
- **guess**: my own judgement.

[S#] refers to the sources at the end. This report builds on C1 (the 6-connection cap), C3 §4 (an "honest timeline") and C5 (desktop send lag). It does not redo them.

## Answer in five lines

1. **Before any picture, fix one bug.** Postboy's desktop build, and the web build's direct sends to local hosts, run the threads of a same-URL GET step **one at a time**. Chromium's HTTP cache lets only one request per URL go to the network [S1, S2]. In the lab, 50 "simultaneous" GETs reached the target over 7.4 s, never more than one at once, and "exactly one should win" **passed** for the wrong reason (verified). One option fixes it: `cache: 'no-store'` (verified [S3]).
2. **The most useful honesty indicator is "in flight at once: P of N".** It is computed from Resource Timing `requestStart`/`responseStart` and matched the target's own count in **80 of 80** runs (verified). It should read "unknown" when the target hides timing, and the "sent within X ms" figure belongs beside it. Today's "Xms spread" badge read 1–3 ms in every case, including the 7.4 s queue (verified).
3. **Three layouts, in order:**
   - (A) a verdict line plus outcome groups, with the odd one out first
   - (B) race lanes sorted by arrival, with time spent waiting in the client drawn dashed
   - (C) a compact arrival strip with run-history squares
4. **For triage and runs over time:**
   - Group by status plus body (with ids and timestamps removed), smallest group first. race-the-web and Burp's HTTP Anomaly Rank do this [S16, S14b].
   - Call a workflow flaky only when it both passed and failed on the same version and environment. Datadog, Azure, BuildPulse and Buildkite all use this definition [S21, S19c, S29].
5. **No tool I surveyed shows an in-flight meter or an arrival spread.** The nearest are k6's "Insufficient VUs" warning, Burp's receive order and Turbo Intruder's negative timestamps (verified/reported). Postboy would be first, so it should keep the claim narrow and never guess.

## What I found

### 1. How other tools draw concurrent work

| Tool | What it shows first | What to borrow | Source |
|:--|:--|:--|:--|
| Chrome DevTools Network | A waterfall with one row per request; the timing tab names "Queueing" reasons, including "six TCP connections … the limit" | Name *why* a request waited | [S6] 2024-07-16, screenshots on page |
| Chrome/Firefox performance | Flame chart: time across, stack depth down | Nothing for 50 flat requests (guess) | [S7] 2025-04-03 |
| Playwright | HTML report filtered to Passed / Failed / Flaky / Skipped; Trace Viewer timeline with actions and network | Failed and flaky filters; one timeline for one test | [S8a–c] undated |
| Jaeger / Zipkin | A trace as nested spans on a time axis; Jaeger highlights the **critical path** by default | Highlight the request that decided the outcome | [S9] 2026-11-06, [S10] screenshot in README |
| k6 | End-of-test summary in text; checks as ✓/✗ counts; web dashboard of charts | ✓/✗ counts; warnings printed with results | [S11a–d] |
| Gatling | HTML report of response-time charts, with details of failed requests in a bottom panel | Failed requests listed beside the charts | [S12] 2026-12-16 |
| Postman Runner | Results live, request by request, with pass/fail per test | Nothing race-specific (reported) | [S13] |
| Burp Repeater send group / Turbo Intruder | Each tab shows its **receive order** ("1/3"); HTTP Anomaly Rank sorts the rarest response first; Turbo Intruder flags negative timestamps | Receive order; rarest first | [S14a] 2026-12-17, [S14b] 2025-11-11, [S15] |
| race-the-web | JSON of unique responses with a `Count` and the targets that got each | Group identical answers | [S16] sample 2017 |
| Cypress Cloud | Run page with Failed, Flaky and Modified tests "for review"; flaky management | A "needs a look" list | [S17] 2026-12-15 |
| GitHub Actions | Job graph; the failed step's log is open by default; annotations capped at 10 per step and 50 per job, with no notice when cut | Open the failure; say when you cut anything | [S18a], [S18b] |
| Azure Pipelines | Tests tab shows failures first; flaky tests are tagged and kept out of the pass rate | Keep flaky separate from failed | [S19a–c] 2025-10-27, 2025-05-28 |

Every result view in the list leads with **the verdict and the failures**, not the picture of time (reported, from the Playwright, k6, Cypress, GitHub and Azure pages above). Time pictures (waterfall, spans) are for drilling down. Postboy's run view already leads with the verdict and a first-failure jump (`RunVerdictBar.tsx`, verified).

### 2. The race picture: who won, read in five seconds

Lab pictures, each drawn from one real run:

- [Figure 1](U4-lab/figures/fig-1-get-same-url-serialized.png): a GET to one URL, sent as the desktop app sends it today. The target got them one at a time.
- [Figure 2](U4-lab/figures/fig-2-http11-six-at-once.png): HTTP/1.1 with the cache bypassed, six at a time. Panel A uses the target's own durations, as the web relay reports them.
- [Figure 3](U4-lab/figures/fig-3-http2-all-at-once.png): HTTP/2 with the cache bypassed, all 50 at once.

What each candidate shows (verified from these runs; the reading speed is a **guess**, since no one was tested):

| Picture | Tells you who won? | Tells you they raced? | Notes |
|:--|:--|:--|:--|
| Today's timeline (bar from fire time, width = duration) | Only by colour | **No.** A staircase in Figure 1 also fits a slow server, and with relay durations Figure 2 looks simultaneous while only 6 ran at once | Needs the chip below to be honest |
| Race lanes sorted by arrival, queue time dashed | Yes: winners are the top rows | Yes: waves of 6 and the single-file queue show plainly | Needs per-request send time |
| Arrival strip, one tick per request, tall = won | Yes, at a glance | Partly: it shows spread, not overlap | Fits in one line |
| Dot per response coloured by status | Yes | No | Same as the strip, less compact |
| Response-time histogram | No | No | A load-test chart; the brief rules these out for now |
| Outcome groups ("1 × 201 Created, 49 × 409") | **Yes, in one line** | No | Postboy has half of this (`ThreadDetail` "N × this response") |

The 5-second read is the verdict plus "in flight at once: P of N" plus the smallest outcome group (guess). Lanes are what you open when P < N.

Threads cannot be named on a lane from Resource Timing alone. Entries carry only the URL, so 50 identical URLs cannot be told apart (verified). Peak and spread do not need names, only the set of intervals (verified, `peakInFlight` in the lab). The lab names lanes from a `Server-Timing` arrival header, which only a cooperating target can send.

### 3. Failure triage

Postboy already:
- groups identical responses ("N × this response")
- groups failed rules as "label · N of M threads", capped at 5 lines
- jumps to the first failure (verified, `ScenarioStepRunView.tsx`)

What others add:
- **Odd one out first.** HTTP Anomaly Rank "scores every response based on how different it is from the others" [S14b]. race-the-web lists unique responses with counts [S16]. In a race the winner *is* the rare response, so sort groups smallest first and mark the group that won (verified in `outcomeGroups`, lab tests).
- **Group on a fingerprint, not raw bytes.** Sentry groups events "with the same fingerprint" and lets you choose the fingerprint [S23]. Without dropping volatile fields (ids, timestamps), 49 identical 409s with different `requestId`s become 49 groups (verified in the lab tests). The volatile keys should be user-editable per step (guess).
- **Diff the odd one against the majority.** No surveyed race tool does this (reported). It is cheap once groups exist (guess).
- **Say when a list is cut.** GitHub caps annotations silently [S18b]. Postboy's "+N more distinct failures" already does the right thing (verified).

### 4. Comparing runs and flaky tests

| Tool | "Flaky" means | Source |
|:--|:--|:--|
| Datadog, BuildPulse | passed and failed on the same commit | [S21a], [S29c] |
| Azure Pipelines, Buildkite | different results with no change | [S19c], [S29a] |
| Playwright, Cypress | failed, then passed on retry | [S8c], [S17] |
| Allure | five marks: Flaky, Retried, Fixed, Regressed, Malfunctioned | [S20a] |
| Maven Surefire | writes `flakyFailure` / `rerunFailure` into JUnit XML; `failOnFlakeCount` | [S22] 2026-12-10 |

Postboy's banner needs 3 runs per environment (`MIN_RUNS_FOR_FLAKY`, verified, `scenarioFlakiness.ts`).

Two race-specific points (guess):
- A run where P < N is not evidence either way. It should not count toward "flaky".
- For races, the history worth showing is the **winner count per run** (1, 1, 6, 1), not only pass/fail, as a row of small squares under the verdict. It must stay a record, not a score (the owner's rule).

### 5. Timing per request, and what is missing

Lab findings (verified, [`results-summary.md`](U4-lab/results-summary.md)):

| Fact | Lab result |
|:--|:--|
| Peak from `[requestStart, responseStart]` equals the target's peak | 80 of 80 readable runs (1, 6 and 50) |
| Send spread from `requestStart` vs the target's arrival spread | median difference 0.16 ms, max 1.91 ms |
| Cross-origin without Timing-Allow-Origin | `requestStart`/`responseStart` are 0 [S4]; only start and end are left, which always gave "N in flight" even in the 7.4 s queue, so **never** compute from them |
| Desktop: TAO injected by `onHeadersReceived`, as `electron/main.js` does | full timing readable |
| Postboy's per-thread matching (`clearResourceTimings()` per send + match by URL) | only 8–20 distinct entries for 20–50 threads: each thread wipes the others' entries |

Where each build stands:
- **Desktop**: full timing is available today, if it is collected once per step with a `PerformanceObserver` and not cleared per thread (verified in the lab).
- **Web build, direct to a local host**: available only if the API sends `Timing-Allow-Origin` [S5]. Otherwise the UI must say "in flight at once: unknown, this API hides timing from the browser".
- **Web build, through the relay**: the server already measures each send with curl (dns, connect, tls, wait, download) (verified, `ProxyService.php`). It does not return a start timestamp, so the relay's own overlap cannot be shown. The browser-to-relay leg is capped at 6 on HTTP/1.1 [C1]. Postboy's heuristic run on relay durations missed that cap in 10 of 10 runs (verified).
- **Planned Node sender** (backlog CONCURRENCY-DESKTOP-SENDER): undici's diagnostics channels carry no timestamps, so the sender must stamp `performance.now()` itself at socket write and first byte (reported, Node docs; not run).

### 6. Sharing a failed race

Postboy ships JSON (`postboy-workflow-run` v1) and JUnit export, and a run link (verified). What a ticket needs, from the triage pages above (guess, assembled):

1. The verdict and the failed rule in words: "Expected exactly one 201, got 6".
2. Outcome groups with counts, smallest first.
3. **How it was sent**: build (desktop/web), path (direct/relay), protocol, thread count, peak in flight, send spread. Without these, a reader cannot tell a real race from a queue.
4. The request line and headers with secrets masked, plus the environment name.
5. Wall-clock time and the run link.
6. In JUnit, failures as today, plus Surefire-style `flakyFailure` when the history shows both outcomes [S22].

### 7. Honesty cues

Nothing standard exists. No surveyed tool shows "requests actually in flight" or an arrival spread (reported, Q7 survey). The closest cues:
- k6 prints "Insufficient VUs, reached %d active VUs and cannot initialize more" and counts `dropped_iterations` [S11c–d].
- wrk2 reports corrected and uncorrected latency [S24].
- Lighthouse opens with "There were issues affecting this run of Lighthouse" [S25].
- JMH prints "REMEMBER: The numbers below are just data" [S30].
- hyperfine 1.x warned about statistical outliers [S26].
- Turbo Intruder reads a negative timestamp as "the server responded before the request was fully sent" [S15].

All of them put the warning **next to the result, in words**, rather than in a separate panel.

Why peak beats spread as the one indicator (verified, lab):
- Spread alone does not say whether requests overlapped. With a 150 ms handler, a 1.2 s spread meant six at a time; the same 1.2 s spread against a 2 s handler would mean every request overlapped (guess, arithmetic).
- Peak answers the question the user is asking.
- The two together are best, but only peak has a natural "P of N".

Postboy's current cues, tested:
- **The "Xms spread" badge** measures the JS loop before `fetch`. It read 1.1–2.6 ms in every case, including the 7.4 s queue (verified). C3 and C5 found the same. Retire it.
- **The serialization warning** (Pearson r > 0.6 on duration vs thread index):
  - It fired correctly on every serial and six-at-once run. But it blames "single-worker mode" of the dev server, which was never the cause here.
  - It also fired on 3 of 5 (N=20) and 4 of 5 (N=50) runs where all requests really were in flight together.
  - On relay-style durations it never caught the 6-cap.
  
  (All verified, lab.) Replace it with the peak, and keep it only as a fallback, worded without blame, when peak is unknown.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| `cache: 'no-store'` on thread sends | GET steps actually race (1 → 6 on HTTP/1.1, → 50 on HTTP/2) | One line plus a test | Skips the browser cache for these sends; an API tester rarely wants it (guess) | None |
| "In flight at once: P of N" chip + "sent within X ms" | The one honest number; "unknown" when hidden | Small: an observer per step plus `peakInFlight` (lab code) | Wrong if computed from start/end; must be null-safe | None. It counts against N, so it is not a volume score |
| Layout A: verdict + outcome groups, smallest first | Who won, in one line | Small: re-sort existing groups, add a fingerprint | Volatile-key list needs a sensible default | None |
| Layout B: race lanes by arrival | Why it failed (waves, queue) | Medium: needs per-request send times; names only from the target | Lanes without names may confuse (guess) | None |
| Layout C: arrival strip + history squares | Compact; trend over runs | Small | History squares could read as a streak | Must not reward volume or runs |
| Keep today's timeline and spread badge | Nothing new | None | Misleads (Figures 1–2) | None |
| Response-time histogram | Distribution | Small | Says nothing about the race | "No load-test dashboards" |
| Relay returns a per-send start timestamp | Peak and spread for web relay runs | Small backend field (additive) | Server clock only | None |

## Recommendation and the cheapest test to prove it

Ranked small additions to the existing screen:

1. **Send thread fetches with `cache: 'no-store'`** in `dispatchDirect` (at least for Workflow threads). *Test (10 min):*
   ```sh
   MODE=no-store CASES=4 NS=50 K=1 xvfb-run -a electron --no-sandbox main.cjs
   ```
   This gives target peak 6, not 1. Then add a unit test that `fetch` is called with `cache: 'no-store'`.
2. **Replace the "Xms spread" badge with "in flight at once: P of N · sent within X ms".** Collect the step's entries with one `PerformanceObserver`, stop clearing the buffer per thread, and show "unknown" when `requestStart` is 0. *Test:* `node --test proposal/raceSummary.test.mjs` (7 pass, including page peak = target peak on all lab runs). Then run one 20-thread step from the desktop app against `U4-lab/server.mjs` and compare with `/stats`.
3. **Sort outcome groups smallest first and mark the winning group**, with a default volatile-key list (`id`, `uuid`, `createdAt`, `updatedAt`, `requestId`, `timestamp`; guess). *Test:* the `outcomeGroups` cases in the lab tests.
4. **Retire or reword the serialization warning**: show it only when peak is unknown, and say "requests may not have run at the same time" without naming a cause. *Test:* rerun `summarize.py`; the warning must not appear on the h2 no-store rows.
5. **Add race lanes (Layout B) behind the chip**, opened when P < N. *Test:* show Figures 1–3 to two developers and ask "did these requests race?" (5 minutes, guess at value).
6. **Relay: return each send's start time** so the web build gets peak and spread. *Test:* a backend unit test plus a 20-thread relay run against the lab target.
7. **Winner count per run in history, and the flaky rule "both outcomes on the same version and environment, ignoring runs with P < N"**, with JUnit `flakyFailure` on export. *Test:* fixture runs through `scenarioFlakiness.ts`.
8. **A "Copy failed-race report"** with the fields in §6. *Test:* paste one into a ticket and ask whether someone else can tell it was a real race.

## What I could not find out

- Whether desktop **Chrome** (not Electron), Firefox and Safari serialize same-URL GETs the same way. I expect it in Chrome from the shared network stack [S1, S2], but did not run it.
- How fast people really read each layout. No one was tested, so every reading-speed claim is a guess.
- The relay path end to end (browser → Laravel → target). Case 0 covers only the first leg; C1 and C2 cover the server.
- Whether `no-store` changes anything for users who set `If-None-Match` themselves (guess: it does not strip their headers, untested).
- Embedded third-party screenshots. I link to the pages that hold them instead, and the lab figures are our own.

## Sources (link, date, what it was used for)

All checked 2026-12-17. "Undated" means the page shows no date.

| # | Link | Page date | Used for |
|:--|:--|:--|:--|
| S1 | https://www.chromium.org/developers/design-documents/network-stack/http-cache/ | undated | "only one network request for the same resource is in flight at any given time" |
| S2 | https://groups.google.com/a/chromium.org/g/net-dev/c/bfmJbqSUODI/m/fvsTUSaaAgAJ | 2022-07-13 | Matt Menke: the cache "will serialize requests whose responses may potentially be used for each other" |
| S3 | https://developer.mozilla.org/en-US/docs/Web/API/Request/cache | 2025-06-23 | `no-store` skips the cache |
| S4 | https://w3c.github.io/resource-timing/ ; https://w3c.github.io/server-timing/ | ED 2026-12-11; 2026-11-02 | Zeroed attributes without TAO; `serverTiming` gating |
| S5 | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Timing-Allow-Origin | 2026-10-27 | What TAO opens |
| S6 | https://developer.chrome.com/docs/devtools/network/reference | 2024-07-16 | Waterfall, queueing reasons, 6 connections |
| S7 | https://developer.chrome.com/docs/devtools/performance/reference | 2025-04-03 | Flame chart |
| S8a | https://playwright.dev/docs/trace-viewer | undated | Trace timeline |
| S8b | https://playwright.dev/docs/running-tests | undated | Report filters incl. flaky |
| S8c | https://playwright.dev/docs/test-retries | undated | Flaky = failed then passed on retry |
| S9 | https://www.jaegertracing.io/docs/latest/frontend-ui/ | 2026-11-06 | `criticalPathEnabled`, on by default |
| S10 | https://github.com/openzipkin/zipkin | undated | Trace view screenshot |
| S11a | https://grafana.com/docs/k6/latest/results-output/end-of-test/ | undated | Text summary |
| S11b | https://grafana.com/docs/k6/latest/results-output/web-dashboard/ | undated | Dashboard |
| S11c | https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/arrival-rate-vu-allocation/ | undated | `dropped_iterations` |
| S11d | https://github.com/grafana/k6/blob/master/lib/executor/constant_arrival_rate.go | source | "Insufficient VUs" warning |
| S12 | https://docs.gatling.io/reference/stats/reports/oss/ | 2026-12-16 | Report charts, failed-request panel |
| S13 | https://learning.postman.com/docs/tests-and-scripts/running-collections/intro-to-collection-runs/debug-run-results | undated | Runner results |
| S14a | https://portswigger.net/burp/documentation/desktop/tools/repeater/send-group | 2026-12-17 | Parallel send group, receive order |
| S14b | https://portswigger.net/research/introducing-http-anomaly-rank | 2025-11-11 | Rarest response first |
| S15 | https://github.com/PortSwigger/turbo-intruder/blob/master/docs/race-conditions.md | undated | Negative timestamps |
| S16 | https://github.com/TheHackerDev/race-the-web | sample 2017 | Unique responses with `Count` |
| S17 | https://docs.cypress.io/cloud/features/flaky-test-management | 2026-12-15 | Flaky definition and review list |
| S18a | https://docs.github.com/en/actions/how-tos/monitor-workflows/use-the-visualization-graph | undated | Run graph |
| S18b | https://github.com/actions/toolkit/blob/main/docs/problem-matchers.md | undated | 10 per step / 50 per job annotation caps |
| S19a | https://learn.microsoft.com/en-us/azure/devops/pipelines/test/review-continuous-test-results-after-build?view=azure-devops | 2025-10-27 | Tests tab |
| S19b | https://learn.microsoft.com/en-us/azure/devops/pipelines/test/test-analytics?view=azure-devops | 2025-10-27 | Top failing tests |
| S19c | https://learn.microsoft.com/en-us/azure/devops/pipelines/test/flaky-test-management?view=azure-devops | 2025-05-28 | Flaky definition |
| S20a | https://allurereport.org/docs/test-stability/ | undated | Five instability marks |
| S20b | https://allurereport.org/docs/categories/ | undated | Failure categories |
| S21a | https://docs.datadoghq.com/tests/flaky_tests/ | undated | Flaky = pass and fail on the same commit |
| S21b | https://docs.datadoghq.com/tests/flaky_tests/early_flake_detection/ | undated | Early Flake Detection |
| S22 | https://maven.apache.org/surefire/maven-surefire-plugin/examples/rerun-failing-tests.html | 2026-12-10 | `flakyFailure`, `failOnFlakeCount` |
| S23 | https://docs.sentry.io/concepts/data-management/event-grouping/ | 2026-11-05 | Fingerprint grouping |
| S24 | https://github.com/giltene/wrk2 | undated | Corrected vs uncorrected latency |
| S25 | https://github.com/GoogleChrome/lighthouse/blob/main/report/renderer/report-utils.js | source | Run-issues banner |
| S26 | https://github.com/sharkdp/hyperfine/blob/v1.21.0/src/output/warnings.rs | v1.21.0 | Outlier warning (gone in 2.x) |
| S27 | https://doi.org/10.1080/01621459.1984.10478080 | 1984 | Cleveland & McGill, JASA 79(387):531–554: position on a common scale reads most accurately, which supports lanes and the strip over colour alone (reported) |
| S28 | https://www.electronjs.org/docs/latest/api/web-request | undated | `onHeadersReceived`, used to inject TAO |
| S29a | https://buildkite.com/docs/test-engine/flaky-test-management | undated | Flaky definition |
| S29b | https://docs.trunk.io/flaky-tests/detection | undated | Detection over time |
| S29c | https://docs.buildpulse.io/flaky-tests/overview | undated | Flaky definition |
| S30 | https://github.com/openjdk/jmh/blob/master/jmh-core/src/main/java/org/openjdk/jmh/runner/format/TextReportFormat.java | source | "The numbers below are just data" |
| Code | `frontend/src/lib/requestDispatcher.ts`, `hooks/useRunScenarioSuite.ts`, `lib/detectSerializedExecution.ts`, `lib/scenarioFlakiness.ts`, `features/scenarios/components/*`, `backend/app/Services/ProxyService.php`, `electron/main.js` | commit 5f1a302 | Current behaviour |
