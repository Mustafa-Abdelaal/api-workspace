# P2 Other tools, their selling points, what to copy

Researched 2026-12-15 to 2026-12-17. 22 tools surveyed from their own sites, docs, licence files and source (public repos were cloned read-only; nothing from them was built except two CLIs installed from npm for the lab). Measured results come from the lab in [`P2-similar-projects/`](P2-similar-projects/README.md). Per-tool evidence, with every fact labelled and sourced, is in [`P2-similar-projects/notes/`](P2-similar-projects/notes/). Confidence labels: **verified** (read the primary source or ran it), **reported** (credible secondary source, not checked), **guess**. Star counts are GitHub page snapshots from 2026-09 to 2026-11 (the GitHub API was not reachable from the lab), so treat them as approximate. This report runs past 1,500 words because the brief asks for a 22-row comparison; the prose is kept short.

## Answer in five lines

1. **No surveyed tool can assert a race.** Every collection runner is sequential or "parallel files"; the few concurrency features are load tests that check latency only. Postboy's "exactly one of N wins" is unique (verified across all 22 tools; lab: Bruno CLI 4.4.0 sent 6 requests 300 ms apart, one after another).
2. **Only two tools check responses against the API contract on their own**: Apidog (automatic, against its spec) and Step CI (a `schema` check, `$ref` into an OpenAPI file). Both let **undeclared extra fields pass by default**, and so does Postboy's drift check today (verified: docs, Step CI run, Postboy source).
3. **The selling points that move users are about trust, not features**: no forced account, data that stays local, readable files in git, and no price rug-pull. Insomnia (2023), Thunder Client (2023), Postman (2023 and March 2026) and Postman's October 2026 plugin incident each lost goodwill on exactly these (verified).
4. Postboy already has most of the UI ideas others sell: command palette, split panes, timing breakdown, response search, code snippets. **The gaps worth copying are a diff-friendly file export, an "undeclared field" drift switch, a CI runner, and a JSONPath filter.**
5. Three honest pitches are possible (section 7); "no account" and "lives in git" are not, today.

## What I found

### 1. The survey

| Tool | Who | Licence, price (per user/month unless noted) | Stack | Storage | Standout | Known weakness | Stars, last release |
|:--|:--|:--|:--|:--|:--|:--|:--|
| **Bruno** | Bruno Software Inc. | MIT core; Pro $6, Ultimate $11, Enterprise $18 (annual) | Electron | One file per request in your repo; new collections default to YAML (`.bru` still read) | "Git-native" files; README promises no cloud sync "ever" | Advanced git UI, data-driven runs and reports are paid; no schema check outside scripts | 48.4k; v4.4.0, 2026-11-24 |
| **Hoppscotch** | Hoppscotch | MIT (self-hosted Enterprise is commercial); Business $6, Enterprise $11 | Vue web app, Tauri 2 desktop | Browser storage, cloud or self-hosted server; not files | Web-first, open source, self-hostable; jq filter since 2026.1 | Not git-friendly | 80.6k; 2026.11.1, 2026-11-27 |
| **Yaak** | Gregory Schier (Insomnia's creator) | Source MIT; official binaries need a paid licence for work use (amounts reported, not on page) | Tauri 2, Rust + React | SQLite, optional mirror to one YAML file per item with a Git menu | Fast native-feeling app, timeline event log | No tests or assertions; "Send All" is sequential | 19.3k; v2026.9.1, ~2026-11-01 |
| **Insomnia** | Kong | Apache-2.0; Essentials free (Git Sync up to 3 users), Pro $12, Enterprise $45 | Electron | Local NeDB; Scratch Pad, Local Vault, Cloud Sync, Git Sync | Design-first spec editor plus client; very active | 2023 forced-account backlash still cited in 2026 | 40.0k; 13.5.0, 2026-11-25 |
| **Voiden** | ApyHub | Apache-2.0; free, no seat price | Electron | `.void` Markdown files with YAML request blocks | Docs and requests in one file | Small community; runner is sequential | 1.8k; v2.5.0, 2026-12-07 |
| **HTTPie** | HTTPie, Inc. | CLI BSD-3; desktop proprietary, price not published | CLI Python; desktop Electron (reported) | Desktop: cloud sync; CLI: none | The CLI's readable syntax | **Dormant**: last desktop release 2025-03-14, last CLI release 2024-11-01; users asking if it is alive | CLI 38.8k, desktop 4.1k |
| **Thunder Client** | Thunder Client Ltd | Proprietary; free tier needs an account (50 requests per collection); Starter $3, Business $7, Enterprise $16 | VS Code extension | JSON files in `thunder-tests/`, git sync paid | Lives inside the editor | Git sync paywalled since 2023-08-18 | 7.66M installs (marketplace) |
| **Requestly** | BrowserStack (since 2025-05-06) | API client now **closed source**; Team $10, Team Pro $15 (page shows no free tier, README says free to 10 users) | Electron desktop + web | Local projects: one JSON file per request; team projects in cloud | Git UI for local projects | Repo emptied after 2026-05-21; pricing pages disagree | 6.8k (mostly the old interceptor) |
| **Kreya** | riok GmbH | Proprietary; Free / Pro / Enterprise, amounts not on page | .NET + Angular in a webview, not Electron | JSON files (`.krop`, `.krenv`) meant for git, no cloud | gRPC first, REST too; HTTP/3 | Free tier lacks tests, collections and timing | n/a; 1.22.0, 2026-11-20 |
| **Apidog** | Apidog, Inc. | Proprietary; free to 4 users; Basic $9, Professional $18, Enterprise $27 (reported) | Electron (reported) | Cloud first; git connection backs up OpenAPI files only | **Automatic response validation against the spec**; visual test scenarios | Cloud lock-in; parallel features are Beta | no public repo; G2 4.8 (236 reviews) |
| **Posting** | Darren Burns | Apache-2.0, free | Python Textual TUI; 3.x is a Go rewrite in beta | One `*.posting.yaml` per request | Terminal UI with a command palette | No assertions at all | ~12.7k; 2.11.2, 2026-10-05; 3.0 beta 2026-10-15 |
| **ATAC** | Julien Caposiena | MIT, free | Rust TUI | JSON or YAML collection files | Terminal client, many code exports | OpenAPI import self-described as bug-prone | 3.8k; v0.24.0, 2026-10-11 |
| **Hurl** | Orange | Apache-2.0, free | Rust on libcurl | Plain-text `.hurl` files | Requests and asserts as text; DNS/connect/TLS/TTFB timings; JUnit/HTML reports | No JSON Schema check (issue #543 open) | 19.3k; 8.1.0, 2026-10-27 |
| **Step CI** | Step CI | MPL-2.0, free | Node CLI | YAML workflows | `schema` check against OpenAPI; test generation from a spec | **Dormant** since 2024-06 release; telemetry on by default | 1.9k; 2.8.2, 2024-06-10 |
| **Slumber** | Lucas Pickering | MIT, free | Rust TUI | One `slumber.yml` | Pipe the body through any shell command (`jq`) | Total time only, no breakdown | ~1.2k; v5.4.5, 2026-12-13 |
| **`.http` files** (JetBrains HTTP Client, VS Code REST Client, httpyac, kulala.nvim) | various | Mostly MIT; kulala's engine went closed and needs a licence token | Editor plugins + CLIs | `.http` text files | A shared plain-text format across editors | REST Client no release since 2022; httpyac since 2025-03 | REST Client 6.1k |
| **Scalar** | Scalar | MIT; client free on every plan, hosted docs from $150/month | Electron desktop, web | IndexedDB, works without an account; watches an OpenAPI file | API reference and client in one | No automatic schema check; team sync "coming soon" | 16.3k; near-daily releases |
| **Stoplight** | SmartBear (since 2023) | Prism, Spectral, Elements Apache-2.0; hosted from $52/month for 3 users | — | Hosted platform | `prism proxy` validates live traffic against OpenAPI | Studio Desktop dropped (last tag 2022-09-20) | Prism 5.1k; v5.16.0, 2026-07-17 |
| **RapidAPI for Mac (Paw)** | Nokia (bought Rapid 2024-11-13) | Proprietary, free | Native macOS | not found | Was the native Mac client | **Abandoned**: macOS 27 unsupported (reported 2026-09-16); last update 2024-10-09 | — |
| **Firecamp** | Firecamp | AGPL-3.0 | — | — | — | **Abandoned**: last code 2024-07-30; a 2026 "restarting soon" commit only | 2.6k |
| **Restfox** | flawiddsouza (mostly one maintainer) | MIT, free | Web PWA, Docker, Electron | IndexedDB; folder workspaces on desktop | Offline-first, very light | Sequential runner, no schema check | 2.8k; v0.42.0, 2026-10-29 |
| **ApiArk** (new) | berbicanes | MIT, free | Tauri 2 | YAML files | Markets "no login, no cloud, ~60 MB RAM" | Young (v0.4.6, 2026-03-25) | 1.3k |

Postman, the yardstick, is in sections 6 and 7. Sources: notes A (Bruno, Hoppscotch, Yaak, Insomnia, Voiden), B (HTTPie, Thunder Client, Requestly, Kreya, Apidog), C (terminal and CLI), D (the rest).

### 2. Selling points that win users

| Claim on landing pages or in threads | Who makes it | Can Postboy say it? |
|:--|:--|:--|
| Collections are plain files in git | Bruno, Voiden, Kreya, Posting, Hurl, ApiArk | Not today; partly with copy item 2 |
| No account, no cloud | Bruno, Scalar, Restfox, ApiArk | No: Postboy is a team server with sign-in. It can say "one company login, no vendor account" |
| Free, no seat price | Voiden, Scalar client, open-source CLIs | Yes, for iSupply (internal tool) |
| Light and fast (Tauri, native, RAM figures) | Yaak, ApiArk, Kreya | Not measured; do not claim |
| Checks responses against your spec | Apidog | Yes, and more precisely (field by field, per environment) |
| Tests races | nobody | **Yes, alone** |

What users repeat, from 10 threads read (HN, GitHub, Postman forum, Stack Overflow; notes D §8): a forced login is the top reason to switch; company rules forbidding third-party storage; readable files in git; fear that a pricing page means a future paywall; and, new in 2026, anger at silent behaviour after Postman desktop 12.33.4 installed AI plugins and a startup hook into other tools (issue #14370, 387 reactions; HN 1,533 points). Electron memory comes up, but less often (reported, opinion).

### 3. Storage and sharing models

Three models exist: **files are the truth** (Bruno, Voiden, Kreya, Posting, Hurl), **a database or cloud mirrored to files** (Yaak SQLite to YAML; Insomnia NeDB to a git repo; Postman 12, shipped 2026-03-02 as "Git-native", keeps collections as files in your repo and syncs them to its cloud, per P1's findings), and **a server or cloud only** (Hoppscotch, Apidog, Postboy). Even Postman moving to files shows where the market went. Users gain review in pull requests, history and offline use from files; they lose shared live state, permissions and secrets handling, which is why Bruno and Thunder Client put team git features behind paid plans (verified, pricing pages).

The lab measured what Postboy's current export (Postman v2.1, one JSON file, `JSON.stringify(…, null, 2)`, read from `exportPostman.ts`) does under git, against one YAML file per endpoint, for a 120-endpoint project (verified, `export-diff/results.txt`):

| Change | One Postman JSON | One YAML file per endpoint |
|:--|:--|:--|
| Rename one body field | 1 line, but it is the whole body as an escaped string (216 characters) | 1 readable line |
| Example gains a field | 1 escaped line (335 characters) | 1 line added |
| Move an endpoint to another folder | 90 lines | a rename plus 1 line |
| Swap two endpoints' order | 16 lines | 2 lines in 2 files |
| Two people each add an endpoint to the same folder, then merge | **conflict** | clean merge |

Postboy's export is already deterministic (sorted by order, no generated ids or timestamps; verified, source), so the problem is the format, not the code. A one-way "export to files" keeps the server as the truth and gives the git benefits for review and backup; two-way git sync would be a second source of truth, close to the dropped Postman two-way sync.

### 4. Feature ideas, and where Postboy stands

| Feature | Best example | Postboy today |
|:--|:--|:--|
| Command palette | Posting `ctrl+p`, Insomnia, Yaak, Hoppscotch "Spotlight" | Has it (Search everywhere) |
| Tabs and split panes | Postman, Insomnia | Has it (split view, 2026-12-07) |
| Response filter by query | JSONPath in Bruno, Yaak, Insomnia, HTTPie, Requestly, Posting; jq in Hoppscotch and Slumber | Search with "Only matches", Copy JSON path; **no query filter** |
| Environment compare | none found as a standalone feature (Insomnia only diffs in its git view) | Compare view for variables; response compare planned (UX-compare-environments) |
| Timing breakdown | Hurl (namelookup, connect, TLS, start transfer), Bruno timeline, Step CI asserts them | Has it (Redirects, DNS, Connect, TLS, Wait, Download) |
| Raw "as sent" log | Insomnia timeline, Yaak event log, Apidog "Actual Request" | Copy as cURL and History; check whether a single view shows injected auth and redirect hops |
| Test generation from a spec | Step CI `generate` (status, examples, schema); Apidog (AI, out of scope) | "From contract" examples, Make Workflow from folder, Check folder |
| Visual chaining editor | Apidog test scenarios | Workflows |
| Code generation | ATAC (cURL, PHP Guzzle, Axios, reqwest), Apidog (OpenAPI Generator) | cURL, fetch, Python; **no PHP** although the backend team writes Laravel |
| CLI for CI | `bru run`, `inso`, Hurl `--test`, Step CI, Thunder Client CLI | JUnit/JSON export of a finished run; **no headless runner** |

Links for each are in the notes.

### 5. Contract-first and concurrency angle

- **Contract**: Apidog validates on by default (status, format, required keys, types, enums, ranges) but allows extra fields by default and checks the first defined response unless told otherwise (verified, docs page modified 2026-07-17). Step CI's `schema` check fails a drifted response with a single "JSON Schema" cross, without naming the field, and passes an extra field (verified, lab). Prism's proxy validates traffic against OpenAPI (verified, docs). Bruno, Hoppscotch, Insomnia, Thunder Client, Requestly and Scalar offer only a JSON-schema call inside a script (verified). Postboy names each failing field (`missing_required`, `type_mismatch`, `nullable_violation`, `enum_breach`) but has no "undeclared field" kind (verified, `types/drift.ts`).
- **Concurrency**: Hurl runs whole files in isolated workers; Step CI and Apidog have load tests that report latency or aggregates; Apidog's "Threads" are Beta and not in its CLI; httpyac has `--parallel`. **None asserts an outcome across simultaneous requests** (verified from docs and source; "none exists" is absence of evidence). This confirms the niche; race tooling proper lives in security tools (brief C3).

### 6. Pricing and licence lessons

- **Insomnia 8.0 (Sept 2023)** required an account; Kong's fix announcement drew 181 thumbs-down to 8 up; local projects came back in 8.3 but still behind a login (verified, Discussion #6626).
- **Postman** removed offline Scratch Pad in 2023 (verified, Postman blog 2023-05-14) and in **March 2026** cut the Free plan to one user with no team; Team is $19, Solo $9 (verified, Postman docs and pricing page).
- **Thunder Client** made git sync paid on 2023-08-18 (the brief's 2024 is wrong; reported via release-notes mirror and the author's Stack Overflow answer) and later required an account on Free.
- **Bruno** kept "no cloud", but moved from a one-time Golden Edition to per-seat yearly plans (verified, blog 2024-12-09); HN users already call it "the same paid route" (opinion).
- **Requestly** went closed source a year after its acquisition despite a promise to stay open source; **Yaak** is MIT source with paid binaries; **kulala** closed its engine (verified, READMEs).
- What users expect now: no forced login, data they control, readable files, a price that will not move, and no silent changes to their machine (reported, threads). For Postboy, which charges nothing, the lesson is the last one: be explicit about what it never does.

### 7. Three pitches no listed tool can also say

1. "Fire fifty real requests at once and check that exactly one wins." (No surveyed tool asserts a race; verified.)
2. "The endpoint you check against its contract is the same one you race: one request, two kinds of proof." (Apidog has spec checks and Beta threads, but no race assertion; verified.)
3. "Your deploy pushes the contract for each environment, so Postboy shows what Staging returns that Production doesn't." (Per-environment contracts are shipped, ADR 031; none found elsewhere, absence of evidence.)

## Options compared (the copy list, ranked)

| # | Copy | Gives | Effort | Risk | Breaks which rule |
|--:|:--|:--|:--|:--|:--|
| 1 | **"Undeclared field" drift switch** (Apidog's extra-field toggle) | Catches a response leaking fields the contract lacks, e.g. an internal flag | S–M | Noisy on loose contracts; off by default | none |
| 2 | **Export to files**: one YAML file per endpoint, named by slug and ULID, bodies as nested YAML (Bruno, Kreya) | Reviewable diffs, clean merges, backup in git (lab table above) | M | Two formats to keep in step with the Postman export | none if one-way; two-way sync would be a second source of truth |
| 3 | **Headless runner** for Check folder and Workflows in CI, JUnit out (`bru run`, Hurl `--test`). P1 already built a working prototype in its lab; this survey only adds that every other runner is sequential or per-file | "Did the deploy break a contract or a race?" in the pipeline, right after Source Sync | L | A CLI is a second client to maintain; needs an ADR | none (a client, not backend orchestration), but CI runs can drift toward load testing |
| 4 | **JSONPath filter** in response search (Bruno, Yaak, Insomnia) | Reads one slice of a big list response | S–M | Another syntax to learn; keep it optional | none (a viewing filter, not an assertion language) |
| 5 | **Copy as PHP (Laravel `Http::`)** snippet (ATAC's Guzzle export) | Backend devs paste a call into tests | S | Little | none |
| 6 | **"As sent" view** in the timing popover: final headers after auth injection and each redirect hop (Insomnia timeline, Apidog Actual Request) | Answers "what did Postboy really send?" | S | May already be covered; check first | none |
| 7 | **"What Postboy never does" line** in Coming from Postman: no telemetry, no installs outside the app, secrets masked | Answers 2026's main trust worry for switchers | S | Must stay true | none |
| 8 | **Export contracts as OpenAPI** (the reverse of Source Sync) | Hand-made endpoints usable by Prism, Scalar, Step CI | M | Lossy for Postboy-only rules | none; not public docs pages |
| 9 | Load test with virtual users (Apidog, Step CI) | Throughput numbers | L | Off mission | "correctness, not load benchmarking" |
| 10 | AI test generation (Apidog, Bruno) | More tests from a spec | M | — | "no AI features" |

Already shipped, so not on the list: command palette, split panes, timing breakdown, response search, cURL/fetch/Python snippets, History, variable compare.

## Recommendation and the cheapest test to prove it

Build **1, 2 and 7 first**; they are small, sharpen the contract-first story, and answer what switchers say they want. Decide **3** with the concurrency ADR, since it shares the "who sends" question.

- **1, undeclared fields** (an hour): run the drift validator's logic over saved Examples in the official Postboy API project and count fields the Resources don't declare. Many hits on correct endpoints kill the default-on idea; a few real leaks prove it.
- **2, export to files** (a day): add a prototype that writes the YAML layout from `buildPostmanCollection`'s input, export the PMS project twice with one real change between, and show the owner the pull-request diff next to today's JSON diff. Kill it if nobody would open the PR.
- **7, trust line** (an hour): confirm in the code that there is no telemetry or outside install, then write the line. Kill it if any claim is not provably true.
- **3, CI runner** (a day): P1's lab runner already exists; put it, or `bru run`, in the PMS pipeline against one folder after a deploy. If the team ignores the result for a week, a supported Postboy runner will not do better.
- **4, JSONPath** (an hour): watch two people find one nested value in a 2,000-line response with today's search; if both manage in under 10 seconds, drop it.

## What I could not find out

- Exact star counts on 2026-12-17 (GitHub API blocked; page snapshots used).
- Yaak, Kreya and Apidog prices from their own pages (rendered by script or not shown); HTTPie's price.
- Whether Apidog's validation report names each failing field, and how Voiden's OpenAPI validation panel works (pages not readable).
- Reddit threads (search refused); Hacker News "best Postman alternative" thread (rate-limited).
- Startup time and memory of each app: not measured, so no speed claim is made.
- The year of Thunder Client's v3.0.0 account change (page shows day and month only; late 2025 is a guess).

## Sources

All accessed 2026-12-15 to 2026-12-17; dates in brackets are the source's own. Full lists (about 280 entries) are at the end of each notes file.

| Link | Date | Used for |
|:--|:--|:--|
| https://github.com/usebruno/bruno (README, `constants.js`, licence) | HEAD 2026-12-17 | Bruno licence, YAML default, no-cloud promise |
| https://www.usebruno.com/pricing | snapshot 2026-12-17 | Bruno prices |
| https://blog.usebruno.com/bruno-update | [2024-12-09] | Golden Edition retired |
| https://docs.usebruno.com/debugging/timeline.md | snapshot 2026-09-28 | Bruno timing timeline |
| https://hoppscotch.com/pricing, https://docs.hoppscotch.io/documentation/changelog | 2026-12-17 | Hoppscotch prices, jq filter |
| https://github.com/mountain-loop/yaak (README licence section) | HEAD 2026-12-17 | Yaak binaries paid for work |
| https://yaak.app/docs/using-yaak/local-directory-git-sync | undated | Yaak YAML mirror |
| https://insomnia.rest/pricing, https://insomnia.rest/changelog | 2026-12-17 | Insomnia prices, 13.x |
| https://github.com/Kong/insomnia/discussions/6626 | [2023-10-03] | Insomnia account backlash |
| https://news.ycombinator.com/item?id=37680126 | [2023-09-27] | Insomnia account thread |
| https://github.com/VoidenHQ/voiden | HEAD 2026-12-17 | Voiden licence, format |
| https://github.com/httpie/desktop/releases, https://github.com/httpie/cli | snapshots 2026-09 to 2026-12 | HTTPie dormancy |
| https://www.thunderclient.com/pricing | 2026-12-17 | Thunder Client prices |
| https://newreleases.io/project/github/rangav/thunder-client-support/release/v2.7.0 | [2023] | 2023 paywall (mirror) |
| https://marketplace.visualstudio.com/items?itemName=rangav.vscode-thunder-client | snapshot 2026-10-26 | installs |
| https://www.browserstack.com/press/browserstack-acquires-requestly-a-ycombinator-startup-for-http-interception-mocking-debugging-network-requests | [2025-05-06] | Requestly acquisition |
| https://github.com/requestly/requestly (README) | HEAD 2026-12-17 | Requestly closed source |
| https://requestly.com/pricing | 2026-12-17 | Requestly prices |
| https://kreya.app/docs/release-notes/, https://kreya.app/pricing/ | 2026-12-17 | Kreya release, tiers |
| https://docs.apidog.com/validate-responses-541768m0 | [2026-07-17] | Apidog validation defaults |
| https://docs.apidog.com/performance-testing-603638m0 | [2026-07-17] | Apidog load test |
| https://toolradar.com/tools/apidog/pricing.md | [2026-12-16] | Apidog prices (reported) |
| https://github.com/darrenburns/posting (docs, CHANGELOG) | HEAD 2026-12-17 | Posting format, 3.0 rewrite |
| https://github.com/Julien-cpsn/ATAC | HEAD 2026-12-17 | ATAC |
| https://hurl.dev/docs/response.html, https://hurl.dev/docs/asserting-response.html | 2026-12-17 | Hurl timings, asserts |
| https://github.com/Orange-OpenSource/hurl/issues/543 | snapshot 2026-09-27 | no JSON Schema check |
| https://docs.stepci.com/guides/contract-testing.html | undated | Step CI schema check |
| https://github.com/stepci/stepci | HEAD 2024-08-03 | Step CI dormancy, telemetry |
| https://github.com/LucasPickering/slumber | HEAD 2026-12-17 | Slumber |
| https://github.com/mistweaverco/kulala.nvim (README) | HEAD 2026-12-17 | kulala engine closed |
| https://scalar.com/pricing, https://github.com/scalar/scalar | 2026-12-16 | Scalar |
| https://smartbear.com/blog/smartbears-api-development-hub-with-stoplight/ | [2023-08-22] | Stoplight acquisition |
| https://github.com/stoplightio/prism | snapshot 2026-12-08 | Prism proxy |
| https://techcrunch.com/2024/11/13/nokia-acquires-rapid-the-api-company-once-valued-at-1b/ | [2024-11-13] | Paw owner |
| https://www.macg.co/logiciels/2026/09/nokia-annonce-labandon-immediat-de-rapidapi-pour-mac-ex-paw-311089 | [2026-09-16] | Paw abandoned (reported) |
| https://github.com/firecamp-dev/firecamp | snapshot 2026-12-10 | Firecamp dormant |
| https://github.com/flawiddsouza/Restfox | snapshot 2026-12-01 | Restfox |
| https://github.com/berbicanes/apiark | snapshot 2026-10-29 | ApiArk |
| https://blog.postman.com/announcing-new-lightweight-postman-api-client/ | [2023-05-14] | Scratch Pad sunset |
| https://learning.postman.com/docs/billing/about-plans | snapshot 2026-12-17 | March 2026 plan change |
| https://www.postman.com/pricing/ | snapshot 2026-12-17 | Postman prices |
| https://github.com/postmanlabs/postman-app-support/issues/14370 | [2026-10-25] | plugin incident |
| https://news.ycombinator.com/item?id=50354960 | [~2026-11] | plugin incident thread, user themes |
| https://news.ycombinator.com/item?id=39653718 | [2024-03-09] | Bruno thread, user themes |
| Postboy repo: `frontend/src/lib/exportPostman.ts`, `downloadPostmanExport.ts`, `driftValidator.ts`, `types/drift.ts`, `docs/product/features.md`, `docs/backlog.md` | main, 2026-12-17 | what Postboy already does |
| Lab: `P2-similar-projects/` | run 2026-12-17 | export diffs, Step CI checks, Bruno runner timing |
