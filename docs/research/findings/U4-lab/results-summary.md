| Case | Request mode | N | Runs | Postboy "spread" today (fire, ms) | Postboy serial warning fires (client durations, direct send) | ... (server durations, relay) | Send spread from Resource Timing (ms) | Peak in flight from Resource Timing | Peak from start/end only | Target saw: arrival spread (ms) | Target saw: peak inside handler | Winners ("exactly one" rule) | Distinct timing entries Postboy matched |
|:--|:--|--:|--:|--:|:--|:--|--:|--:|--:|--:|--:|--:|--:|
| same-origin h1.1 | get | 20 | 5 | 1.1 | 5 of 5 | 0 of 5 | 2874.3 | 1 | 20 | 2874.1 | 1 | 1 | 8 |
| same-origin h1.1 | get | 50 | 5 | 1.9 | 5 of 5 | 0 of 5 | 7408.5 | 1 | 50 | 7408.2 | 1 | 1 | 16 |
| same-origin h2 | get | 20 | 5 | 1.1 | 5 of 5 | 0 of 5 | 2880.2 | 1 | 20 | 2880.1 | 1 | 1 | 8 |
| same-origin h2 | get | 50 | 5 | 2.1 | 5 of 5 | 0 of 5 | 7430.2 | 1 | 50 | 7429.4 | 1 | 1 | 17 |
| cross-origin h1.1, no Timing-Allow-Origin | get | 20 | 5 | 1.3 | 5 of 5 | 0 of 5 | — | — | 20 | 2873.9 | 1 | 1 | 9 |
| cross-origin h1.1, no Timing-Allow-Origin | get | 50 | 5 | 2.3 | 5 of 5 | 0 of 5 | — | — | 50 | 7405.9 | 1 | 1 | 19 |
| cross-origin h1.1, target sends Timing-Allow-Origin | get | 20 | 5 | 1.3 | 5 of 5 | 0 of 5 | 2872.8 | 1 | 20 | 2873.0 | 1 | 1 | 9 |
| cross-origin h1.1, target sends Timing-Allow-Origin | get | 50 | 5 | 2.2 | 5 of 5 | 0 of 5 | 7408.1 | 1 | 50 | 7408.4 | 1 | 1 | 18 |
| cross-origin h1.1, TAO injected by webRequest (Postboy desktop main.js) | get | 20 | 5 | 1.2 | 5 of 5 | 0 of 5 | 2872.5 | 1 | 20 | 2872.6 | 1 | 1 | 8 |
| cross-origin h1.1, TAO injected by webRequest (Postboy desktop main.js) | get | 50 | 5 | 2.4 | 5 of 5 | 0 of 5 | 7409.2 | 1 | 50 | 7409.5 | 1 | 1 | 19 |
| same-origin h1.1 | no-store | 20 | 5 | 1.4 | 5 of 5 | 0 of 5 | 458.3 | 6 | 20 | 456.6 | 6 | 6 | 9 |
| same-origin h1.1 | no-store | 50 | 5 | 2.6 | 5 of 5 | 0 of 5 | 1218.1 | 6 | 50 | 1217.7 | 6 | 6 | 18 |
| same-origin h2 | no-store | 20 | 5 | 1.3 | 3 of 5 | 2 of 5 | 2.5 | 20 | 20 | 1.6 | 20 | 20 | 8 |
| same-origin h2 | no-store | 50 | 5 | 2.3 | 4 of 5 | 0 of 5 | 5.6 | 50 | 50 | 5.3 | 50 | 50 | 17 |
| cross-origin h1.1, no Timing-Allow-Origin | no-store | 20 | 5 | 1.2 | 5 of 5 | 2 of 5 | — | — | 20 | 457.8 | 6 | 6 | 9 |
| cross-origin h1.1, no Timing-Allow-Origin | no-store | 50 | 5 | 1.9 | 5 of 5 | 0 of 5 | — | — | 50 | 1221.8 | 6 | 6 | 16 |
| cross-origin h1.1, target sends Timing-Allow-Origin | no-store | 20 | 5 | 1.1 | 5 of 5 | 0 of 5 | 456 | 6 | 20 | 456.1 | 6 | 6 | 8 |
| cross-origin h1.1, target sends Timing-Allow-Origin | no-store | 50 | 5 | 2.5 | 5 of 5 | 0 of 5 | 1217.6 | 6 | 50 | 1217.8 | 6 | 6 | 20 |
| cross-origin h1.1, TAO injected by webRequest (Postboy desktop main.js) | no-store | 20 | 5 | 1.3 | 5 of 5 | 0 of 5 | 457.1 | 6 | 20 | 457.9 | 6 | 6 | 8 |
| cross-origin h1.1, TAO injected by webRequest (Postboy desktop main.js) | no-store | 50 | 5 | 2.3 | 5 of 5 | 0 of 5 | 1217.4 | 6 | 50 | 1217.6 | 6 | 6 | 19 |

Mode get = a plain fetch() as Postboy sends today; no-store = the same fetch with cache: 'no-store'. The web build's relay call is a POST, which the HTTP cache never serializes, so for the relay leg only the no-store rows apply. The relay column re-runs Postboy's heuristic on the target-measured durations, which is what the web build's relay hands back.

Runs with readable timing: 80. Page peak-in-flight equal to the target's peak: 80 of 80. |send spread - arrival spread|: median 0.16 ms, max 1.91 ms.
