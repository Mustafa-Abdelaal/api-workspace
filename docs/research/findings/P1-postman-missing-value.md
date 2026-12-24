# P1 The most valuable Postman features we still lack

> Researched 2026-12-17 against repo `main` at `5f1a3022`. Every source was read on 2026-12-17 unless noted; the date beside a source is when the source itself was written. **Verified** = I read the primary page, code or registry entry, or measured it. **Reported** = a secondary source or a page title only. **Guess** = my judgement. The lab is in [`P1-lab/`](P1-lab/README.md).

## Answer in five lines

1. Postboy already covers most of what switchers say they can't leave Postman without: collections, environments, team sharing, login chaining, cURL and Postman import, examples, history and run export (verified, `docs/product/features.md`). The real gaps are smaller: **what a Workflow can extract, check and generate**, plus **running a Workflow outside the app**.
2. The most-read Postman script questions are about saving values, building dates and random values, and checking responses: 330k views for "current date", 238k for "save a value from the body", 65k for "read a response header" (verified, Postman forum view counts). Four kinds of new row would answer most of them without a script engine.
3. **Build a minimal headless runner: a CLI is a client.** In the lab, 83 lines of glue around Postboy's own `frontend/src/lib` modules ran a 50-thread Workflow from Node, caught a double-redeem bug, and wrote the app's own JUnit with the token masked. The exit codes were 0, 1, 2 or 3, and the bundle was 41 KB (verified, lab).
4. None of the seven CLI runners checked has per-step threads, and their most common complaint is that "the CLI behaves differently from the app" (verified, source and issue trackers). Postboy avoids that only if run logic moves out of the React hook into one module that both the app and the CLI use.
5. Postman's weak spots are cloud dependence, a 2025 outage, AI plugins that installed themselves in November 2026, and the Free plan cut to one user in March 2026 (verified). Postboy can't claim "no account" because it has a server too. Its honest claims are "your own server", contract-first and no AI.

## What I found

### 1. Postman's 2026 feature set

Postman 12 shipped on 2026-03-02 as "Git-native". Collections, environments, specs, tests and mocks can live as files in your own Git repository ("Local View") and sync to Postman's cloud ("Cloud View") (verified, [staff post](https://community.postman.com/t/a-new-postman-is-here/88914), [Native Git](https://learning.postman.com/latest-v-12/docs/use/native-git/overview)). Collections are now format 3.0: several YAML files on disk, which Newman can't run (verified, [schemas](https://learning.postman.com/latest-v-12/docs/use/use-collections/collections-schemas)). The plans changed in March 2026:

| Plan | Price | Users | What changed |
|:--|:--|:--|:--|
| Free | $0 | 1 | Was up to 3 users; no team |
| Solo | $9/month | 1 | New |
| Team | $19/user/month | Any | Replaces Basic |
| Enterprise | Ask sales | Any | Governance, private API network, Insights |

The Runner and local mock servers are unlimited on every plan. Data files, run-result exports and the multi-protocol runner need Solo or higher (verified, [pricing](https://www.postman.com/pricing/), [about plans](https://learning.postman.com/docs/billing/about-plans)).

What it does, area by area (all verified on learning.postman.com v12 pages, undated, unless marked):

- **Requests:** 11 request types (HTTP, GraphQL, gRPC, WebSocket, MQTT, Kafka, SOAP, MCP, AI requests, database, webhooks), and code snippets in 21 languages ([protocols](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/protocols.md), [snippets](https://learning.postman.com/latest-v-12/docs/use/send-requests/create-requests/generate-code-snippets)). The no-login "Lightweight API Client" replaced Scratch Pad, which went in v10.18 ([API client](https://learning.postman.com/latest-v-12/docs/getting-started/basics/using-api-client)).
- **Variables:** five scopes. Values are local by default and shared on purpose ([variables](https://learning.postman.com/latest-v-12/docs/use/send-requests/variables/variables.md)). The Local Vault is on every plan; the Shared Vault needs Solo or higher ([vault](https://learning.postman.com/docs/use/postman-vault/postman-vault-secrets.md)).
- **Runner:** iterations, delay, data files, "datasets" from SQL, stop on error, and `setNextRequest` loops. Performance tests have ramp, spike and p95 thresholds ([runner](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/running-collections/intro-to-collection-runs/configure-collection-run.md), [performance](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/performance-testing/performance-test-configuration)).
- **Scripts:** the `pm.*` sandbox. `pm.require` loads exact npm and JSR package versions; Newman doesn't support it ([packages](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/write-scripts/packages/external-package-registries)).
- **Everything else:** Flows (visual programming), monitors (1,000 requests a month on Free), Spec Hub, governance (Enterprise), forks and pull requests, a console, the visualizer and the Interceptor.
- **AI:** Agent Mode, an MCP client and server, and Context Graph. Postbot is legacy ([Agent Mode](https://learning.postman.com/latest-v-12/docs/getting-started/basics/about-agent-mode)). Postman bought Fern (docs and SDKs) on 2026-01-08 ([blog](https://blog.postman.com/postman-acquires-fern/)).
- **Command line:** the Postman CLI is closed source and is "the recommended command-line tool"; Newman runs only v2.1 JSON ([migrate](https://learning.postman.com/latest-v-12/docs/reference/newman-cli/migrate-to-postman-cli)).

I couldn't read the release-notes page or confirm the exact desktop version, but issue titles show 12.33 and 12.34 builds in October 2026 (reported).

### 2. Usage and value evidence

Postman publishes no figures on how much each feature is used. The State of the API surveys cover activities, not features (verified, [2025](https://www.postman.com/state-of-api/2025/)). Reddit was blocked from this environment, and I couldn't read the Stack Overflow or JetBrains surveys. The evidence below is Hacker News threads, Postman forum threads and reaction counts on issues in Bruno, Insomnia and Hoppscotch. I counted each independent source once.

| Need | Sources | Mostly | Strongest single item |
|:--|:-:|:--|:--|
| Works locally, no forced account or cloud | 8 | Both | Insomnia #6577, 346 reactions (2023) |
| Share collections with the team | 7 | Team | HN 2025-10: "sharing collections is kind of must" |
| Environments and variables | 7 | Both | Insomnia #203 per-request variables, 139 (2018) |
| Scripts, chaining, saving tokens | 6 | Both | Bruno #334 folder scripts, 42 |
| Collections | 5 | Individuals | — |
| Import and export (OpenAPI, cURL) | 4 | Both | Bruno #81, 132 |
| Auth helpers, OAuth2 | 4 | Individuals | Bruno #1003, 130 |
| Run tests in CI or from a CLI | 4 | Team | HN 2026-11: "our CI test suite ran Postman" |
| Code snippets | 4 | Individuals | — |
| Monitors, visualizer, console, bulk edit, device sync | 0 | — | Not named by anyone |

Survey figures (verified): testing is 81% of API work, 75% use CI/CD, contract testing is 17%, and 84% of teams have 1 to 9 people ([2025](https://www.postman.com/state-of-api/2025/)). In 2026, 49.7% named incomplete or outdated docs as the top blocker, and 18,000 Postman CLI installs were run by AI coding agents in one November week ([2026](https://blog.postman.com/the-2026-state-of-the-api-report-agents-are-in-production-and-most-apis-arent-ready/), 8,953 respondents). **Individuals** mostly name local use, collections, auth helpers, snippets and cURL. **Teams** name sharing, CI runs and documentation.

### 3. Filtered by Postboy's rules

I checked each candidate against `features.md`, the backlog and the code. Already shipped, so not ranked: Postman import and export, cURL import and copy, fetch and Python snippets, examples, history, Login Token Automation (logs in before a run and again after a 401), personal overrides (Postman's "local values"), the secret flag, split view, tabs, response download, Matches-schema rows, skip step, Continue on failure, run export to JSON and JUnit, and project headers. The dropped and planned lists in the brief are left out too.

The top 10 is in the Recommendation section. Its effort ratings come from the code: extraction is `jsonPath` only (`types/scenario.ts:64`), and assertions are status eq/neq, field eq/neq/exists, array length and schema (`types/scenario.ts:5-41`) (verified).

### 4. The CLI and CI question

**How others do it** (verified from source or official docs, versions from npm and GitHub):

| Tool, latest | Reads from | Concurrency | Exit codes | Secrets and uploads |
|:--|:--|:--|:--|:--|
| Newman 6.2.3 (2026-10-09) | File, URL, Postman API | None | 0/1 | No masking found in the code |
| Postman CLI 1.102.0 (2026-12-16) | File or cloud, with API key | Load tests only | Not documented | Uploads results by default when signed in |
| Bruno CLI 4.4.0 (2026-11-24) | Local files | Data rows in parallel | 1 to 13 and 255, each with a meaning | Masked in reports |
| Hurl 8.1.0 (2026-10-28) | Local files | Files in parallel | 1 options, 2 parse, 3 runtime, 4 assert | `--secret` blanked everywhere |
| Inso 13.5.0 (2026-11-25) | Local files and app data | None | 0/1 | Sends analytics on each run |
| Hoppscotch CLI 0.31.4 (2026-08-28) | File or server, with token | None | 0/1 | Prints the token in errors |

None has per-step threads. The same complaint recurs in Inso #3366, Hoppscotch #4957 and Postman CLI #11480: the CLI behaves differently from the app (verified, issue titles).

**Does Postboy need one?** Yes for the team, but not urgently. The deploy pipeline already pushes the contract. A runner would let the same pipeline fail a deploy when a Workflow fails, including a race Workflow. That is the "CI runner" need in the table above. Nothing in the rules stops it: a CLI is one more client, and the server already has `GET /api/projects/{p}/scenario-suites/{suite}` and a client-written `POST /api/scenario-suites/{suite}/runs` (verified, `backend/routes/api.php:163-174`, `StoreScenarioRunRequest`).

**The lab** (verified, [`P1-lab/`](P1-lab/README.md)): a toy coupon server with a deliberate read-then-write gap, and a two-step Workflow (log in and extract the token, then 50 threads redeem). The batch rule is "exactly one 200".

| Run | Result | Exit |
|:--|:--|:-:|
| Bug present | 50 × 200, rule failed; 50 requests open at once | 1 |
| Bug fixed | 1 × 200, 49 × 409, passed | 0 |
| Variable missing | Stops before sending, `run_error` | 3 |
| No arguments | Usage line | 2 |

It reused `buildExecutionRequest`, both assertion evaluators, `mergeThreadVariables`, `computeRunOutcome` and the JUnit and JSON exporters unchanged. The only obstacle was one React import in `lib/multipartFiles.ts`, which I stubbed.

**Three things the lab exposed:**

- **Run logic lives in a hook.** Login Token Automation, auth areas and default headers live in `hooks/useRunScenarioSuite.ts` (821 lines, React and TanStack). A real CLI needs those in a plain module first, or it will drift from the app.
- **SSO blocks the obvious token.** While SSO is on, linked accounts can't sign in with an access token (verified, `features.md:9`). CI needs a token that isn't a person's, which is a backend and ADR decision.
- **It sends from Node, like the C5 sender.** The desktop sender C5 recommends is undici in a utility process (verified, [C5](C5-desktop-sending-engine.md)). The CLI and that sender could share one Node sending module.

**Minimal shape:** `postboy run <workflow-id> --server URL --env Staging --junit out.xml`, with the token from `POSTBOY_TOKEN`, a local `--file` mode, `--env-var k=v`, `--bail`, and the exit codes above. Sending the run back to the server with `--report` should be opt-in and labelled as a CLI run. Ship it as an npm package or a single-file bundle. It is a correctness gate, not a load tester. Threads above the 6-per-host browser limit make it good at races, which the owner may also read as load (guess).

### 5. Script use cases without a script engine

View counts are Postman forum totals (verified). They measure search interest, not how many collections use the pattern.

| What people script | Evidence | No-script answer in Postboy | Status |
|:--|:--|:--|:--|
| Log in before each request, refresh when expired | 336,633 | Login Token Automation | Shipped |
| Save a value from the JSON body | 238,499 | Extraction rule, JSON path | Shipped |
| Current date, formats, offsets | 330,417; 41,532; 32,052 | `{{$date format="YYYY-MM-DD" offset="+1d"}}` (Yaak has the same idea) | New, extends planned dynamic variables |
| Random number of a given length or prefix | 246,077; 33,206 | `{{$randomInt min max}}`, `{{$digits 9 prefix="07"}}` | New, extends planned |
| Reuse one generated value later | 35,997 | A "Set variable" row before Send that saves it once | New, S |
| JSON body from variables, typed values | 249,247; 115,320 (booleans) | Form-first typed rows | Check that `{{var}}` in a boolean or number row is sent unquoted |
| Run with different data | 256,276 | Threads for repeats; data files dropped | Partly |
| Save a response header | 64,815; 43,577 | Extraction source: header | New, S |
| Save part of a text response | 33,406 | Extraction source: regex with one group | New, S |
| Save a cookie value | No top topic | Header source on `Set-Cookie`, where the sender can see it | Check; cookie jar dropped |
| Check status | Universal | Status row | Shipped |
| Check fields, arrays, contains, types | 30,000 to 87,000 each | Operators: contains, not contains, >, <, matches, is type, every item | New, S to M |
| Check response time | 31,371 | "Responds within N ms" row | New, S |
| JSON Schema | Postman docs (Ajv) | Matches-schema row | Shipped |
| Skip or stop on a condition | 32,000 to 38,000 each | Skip step, Continue on failure | Shipped; branching stays out |
| Retry or poll until done | 45,975 (all-time top list) | Per step: retry up to N times every X ms until the rules pass (as in Hurl) | New, M |
| Wait between requests | Quick Reference Guide | Pause before (ms) and the planned wait time | Shipped and planned |
| Headers for a whole folder | 187,405 | Project headers shipped; folder headers not found | Check |
| Pick a random item from a list | Several threads, views not read | Extraction option "pick: random" (no peer has it) | New, S |
| Clear variables | Several threads | Workflow-scoped variables (WF-06) | Shipped; whether they reset each run not checked |
| Logic per environment | 46,770 | Per-environment values | Shipped |
| HMAC signing | 36,187 | Auth helpers; AWS and other auth types dropped | Out |
| Print to the console | 39,000 to 65,000 | History, "What changed", run timelines; copy bug report planned | Mostly covered |
| Visualizer, database calls, loops over a response | — | None without code | Out (needs scripts) |

One warning (verified, [Insomnia #6242](https://www.github.com/Kong/insomnia/discussions/6242)): Insomnia relied on template tags for years, then added pre-request scripts in 9.0 and after-response scripts in 9.3 (2024). Users wanted several requests to write the same token variable. Rows that let any step write a shared variable remove that pressure.

### 6. Hidden gems

The cheap things Postman users like are mostly shipped already: cURL import, preview tabs, response download, search everywhere, keyboard shortcuts with an "In Postman" column, and the variable chip popover. What is left:

- **Laravel `Http::` and Guzzle snippets.** The team is on Laravel, Postman has 21 languages, and Postboy has cURL, fetch and Python. Cheap, and seen every day.
- **Prompt for unresolved variables at Send.** Bruno #1033, 66 reactions.
- **Bulk edit rows as text** (`key: value`). Postman has it, but nobody in the threads named it.
- **Headers per folder or area.** Postman threads draw 187k views, but project headers probably cover most of it.
- **Watch Postman v3 YAML.** v12 users can still export v2.1 today (verified), so no work yet.

### 7. Where Postman is weak and Postboy is strong

| Postman weakness | Proof | Postboy's claim, if true |
|:--|:--|:--|
| Cloud dependence | Outage thread, 537 points ([HN](https://news.ycombinator.com/item?id=45645172), 2025-10-20); forced-login thread, 21,413 views ([forum](https://community.postman.com/t/postman-version-10-no-more-offline-mode-renders-postman-useless-for-many-developers/48812), 2023, old) | Runs on a server the team controls (guess: iSupply's own). Not "offline", which is a non-goal |
| Unasked AI and data sharing | AI plugins installed into coding agents, 1,533 points ([HN](https://news.ycombinator.com/item?id=50354960), 2026-11-03) | No AI, by rule |
| Price and plan changes | Free cut to one user ([staff post](https://community.postman.com/t/free-user-access-and-team-admin-role-adjustments-in-postman/89149), 2026-03-06) | Internal, no seats |
| Bloat | "800MB of RAM" ([HN](https://news.ycombinator.com/item?id=50362993), 2026-11) | Measure it before claiming it |
| CLI uploads, drifts and is closed | Postman CLI uploads by default; Newman is in maintenance | One engine for app and CLI, opt-in reporting |
| Docs go stale | 49.7% name it the top blocker (2026) | The contract is pushed on every deploy |

Per-step threads are something none of the tools checked can do (verified for the seven CLIs).

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| A. Row upgrades: header and regex extraction, more operators, response time, dynamic values with arguments | Answers the most-read script questions | S to M | Low; more choices in the editor | None |
| B. Headless runner, after moving run logic out of the hook | Deploys can fail on a Workflow; real 50-thread races in CI | M, plus a CI token ADR | Drift if the hook isn't refactored | None, a CLI is a client |
| C. Request settings (timeout, redirects, TLS check) | Matches every CLI's `-k` and timeout | S to M | TLS off must stay desktop-only (guess) | None |
| D. Retry or poll until the rules pass | Async jobs without scripts | M | Could read as load; needs caps | None, but talk to the owner |
| E. Monitors run by the server on a schedule | Uptime checks | L | Server sends requests | Backend orchestration (last) |
| F. A script sandbox | Everything in section 5 | L | Security, support | No scripting engine (last) |
| G. Agent Mode style help | Generated tests | L | — | No AI (last) |

## Recommendation and the cheapest test to prove it

**Top 10, ranked** (value is 1 to 5; effort is S, M or L):

| # | Feature | Who uses it | Evidence | Value | How often | Effort | Fits the rules? |
|:-:|:--|:--|:--|:-:|:--|:-:|:--|
| 1 | Extraction from headers and by regex | Everyone who chains | 64,815 and 33,406 forum views; Hurl, Bruno and Yaak have it | 4 | Weekly | S | Yes |
| 2 | More assertion operators, response time, header checks | QA, backend | 30,000 to 87,000 views per topic; Bruno and Hurl operator lists | 4 | Every Workflow | S–M | Yes, rows |
| 3 | Dynamic values with arguments, and "set variable once" | Everyone creating data | 330,417 date, 246,077 random number, 35,997 reuse | 4 | Daily | S on top of the planned item | Yes |
| 4 | Headless Workflow runner | Team, CI | 4 sources; 75% use CI/CD; lab passes | 4 | Every deploy | M | Yes |
| 5 | Per-request timeout, redirects, TLS check | Backend | 72,468 views (timeout); backlog `PM-GAP-request-settings` | 3 | Occasional | S–M | Yes |
| 6 | Retry or poll until the rules pass | Backend, QA | 45,975 views plus 22,774 (async) | 3 | Async APIs | M | Yes; ask the owner |
| 7 | Prompt for missing variables at Send | Individuals | Bruno #1033, 66 | 3 | Weekly | S | Yes |
| 8 | Laravel/PHP and more code snippets | Developers | 4 sources; Postman has 21 languages | 2 | Weekly | S | Yes |
| 9 | Headers on a folder or area | Team | 187,405 views (Postman) | 2 | Setup | S–M | Yes; check first |
| 10 | Bulk edit rows as text | Power users | No user evidence; Postman has it | 2 | Occasional | S | Yes |

Rule-breakers, last: monitors (backend orchestration), Flows, the visualizer and `pm.require` (scripting), Agent Mode (AI), other protocols (HTTP only), and performance testing (needs the owner's decision).

**Order:** ship 1 to 3 as one Workflow-rows bundle, then 4. Each has a cheap test:

- **Rows (1 to 3):** take the owner's five most-used Postman collections and count the script lines that rows 1 to 3 would replace. Target: 80% or more. About 1 hour.
- **CLI (4):** with an access token from Profile (from an account not linked to SSO), fetch one real staging Workflow with `curl` from `GET /api/projects/{p}/scenario-suites/{suite}`. Run it through the `P1-lab` bundle and compare the outcome and status counts with the same Workflow run in the app. They should match exactly. Pick a Workflow without a login, project headers or Form-data, because the lab doesn't handle those yet. About 2 hours.
- **Request settings (5):** ask the backend team how often a 30 s timeout or a redirect has blocked them.

## What I could not find out

- Reddit was blocked from this environment, and I didn't go round the block. I didn't read the Stack Overflow 2024/2025 or JetBrains surveys, or Stack Overflow vote counts (rate limit and blocks).
- How much each Postman feature is used: Postman doesn't publish it. Forum views measure interest, not use.
- Postman's release-notes page didn't render, so the exact desktop version is unknown. Bulk edit, tabs and history were confirmed from page titles only.
- The Postman CLI's exit codes, because it is closed source and undocumented.
- Whether the web relay and the desktop sender let extraction read `Set-Cookie` and every other response header. Browsers hide `Set-Cookie` from page code (guess for Postboy's paths).
- Whether `POST …/runs` should record a CLI runner; the request has no field for it today. Whether iSupply's CI can hold a non-personal token under SSO.
- Whether a `{{var}}` in a boolean or number Form row is sent unquoted. I didn't run the app.

## Sources

All read on 2026-12-17.

| Source | Date | Used for |
|:--|:--|:--|
| [Postman pricing](https://www.postman.com/pricing/) | Page dated 2026 | Plans, plan limits |
| [About plans](https://learning.postman.com/docs/billing/about-plans) | v12 page, undated | March 2026 plan change, Free cut to 1 user |
| [A new Postman is here](https://community.postman.com/t/a-new-postman-is-here/88914) | 2026-03-02 | v12, Native Git |
| [Coming in March](https://blog.postman.com/new-capabilities-march-2026/) | 2026-01-31 | 2026 roadmap |
| [Postman acquires Fern](https://blog.postman.com/postman-acquires-fern/) | 2026-01-08 | Fern |
| [Native Git](https://learning.postman.com/latest-v-12/docs/use/native-git/overview), [collection schemas](https://learning.postman.com/latest-v-12/docs/use/use-collections/collections-schemas) | v12, undated | YAML collections, Newman limit |
| [Protocols](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/protocols.md), [code snippets](https://learning.postman.com/latest-v-12/docs/use/send-requests/create-requests/generate-code-snippets), [API client](https://learning.postman.com/latest-v-12/docs/getting-started/basics/using-api-client) | v12, undated | Request types, 21 languages, Scratch Pad replacement |
| [Variables](https://learning.postman.com/latest-v-12/docs/use/send-requests/variables/variables.md), [Vault](https://learning.postman.com/docs/use/postman-vault/postman-vault-secrets.md) | v12, undated | Scopes, local values, Vault |
| [Runner options](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/running-collections/intro-to-collection-runs/configure-collection-run.md), [performance](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/performance-testing/performance-test-configuration), [packages](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/write-scripts/packages/external-package-registries) | v12, undated | Runner, load tests, `pm.require` |
| [Agent Mode](https://learning.postman.com/latest-v-12/docs/getting-started/basics/about-agent-mode), [Postman CLI options](https://learning.postman.com/latest-v-12/docs/postman-cli/postman-cli-options), [migrate from Newman](https://learning.postman.com/latest-v-12/docs/reference/newman-cli/migrate-to-postman-cli) | v12, undated | AI, CLI commands, Newman status |
| [State of the API 2025](https://www.postman.com/state-of-api/2025/), [2026 report](https://blog.postman.com/the-2026-state-of-the-api-report-agents-are-in-production-and-most-apis-arent-ready/) | 2025; about 2026-11 | Survey figures |
| HN [39653718](https://news.ycombinator.com/item?id=39653718), [45645172](https://news.ycombinator.com/item?id=45645172), [42895108](https://news.ycombinator.com/item?id=42895108), [50354960](https://news.ycombinator.com/item?id=50354960), [50362993](https://news.ycombinator.com/item?id=50362993), [41648918](https://news.ycombinator.com/item?id=41648918), [39702610](https://news.ycombinator.com/item?id=39702610), [37792690](https://news.ycombinator.com/item?id=37792690) | 2023-10 (old) to 2026-11 | What users name and why they leave |
| Postman forum [forced login](https://community.postman.com/t/postman-version-10-no-more-offline-mode-renders-postman-useless-for-many-developers/48812), [run caps](https://community.postman.com/t/250-collection-runs-per-month-on-professional/43946), [Free one user](https://community.postman.com/t/free-user-access-and-team-admin-role-adjustments-in-postman/89149) | 2023 (old); 2023 (old); 2026-03-06 | Complaints |
| [Forum topics by views](https://community.postman.com/latest?order=views), pages 0 to 7, and [top topics of all time](https://community.postman.com/top?period=all) | Live counts | Script use-case evidence |
| GitHub issues sorted by reactions: [Bruno](https://github.com/usebruno/bruno/issues?q=sort%3Areactions-%2B1-desc), [Insomnia](https://github.com/Kong/insomnia/issues?q=sort%3Areactions-%2B1-desc), [Hoppscotch](https://github.com/hoppscotch/hoppscotch/issues?q=sort%3Areactions-%2B1-desc); [Insomnia #6242](https://www.github.com/Kong/insomnia/discussions/6242) | Counts as of 2026-12-17 | Switchers' asks; the template-tag warning |
| npm registry (registry.npmjs.org) for newman, postman-cli, @usebruno/cli, @orangeopensource/hurl, httpyac, @hoppscotch/cli; GitHub releases API for Kong/insomnia core@13.5.0; shallow clones of newman, bruno, hurl, insomnia, httpyac and hoppscotch | 2026-08 to 2026-12 | CLI versions, flags, exit codes, secrets |
| [Hurl capturing](https://hurl.dev/docs/capturing-response.html), [asserting](https://hurl.dev/docs/asserting-response.html), [request options](https://hurl.dev/docs/request.html); [Bruno assertions](https://docs.usebruno.com/testing/tests/assertions); [Yaak template functions](https://yaak.app/docs/templating/template-function-reference) | Live docs | No-script designs |
| Postboy repo: `docs/product/features.md`, `docs/backlog.md`, `frontend/src/types/scenario.ts`, `backend/routes/api.php`, `StoreScenarioRunRequest.php`, [C5](C5-desktop-sending-engine.md) | `5f1a3022` | What is shipped, API shape, sender |
| [`P1-lab/`](P1-lab/README.md) | Run 2026-12-17 | CLI feasibility |
