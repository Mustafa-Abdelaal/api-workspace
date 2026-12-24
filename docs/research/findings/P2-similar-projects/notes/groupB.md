# Group B — API client survey notes (HTTPie, Thunder Client, Requestly, Kreya, Apidog)

Access date for every source: **2026-12-17** (unless a "stored copy" date from the fetch service is noted, in which case that is the date the page snapshot was taken).
Labels: **verified** = primary source read (official site/docs/repo file); **reported** = credible secondary (third-party article, Q&A, competitor page); **guess** = my inference.
Clones (read-only, shallow) are in `(lab clone) `: `httpie_cli`, `httpie_desktop`, `thunderclient_thunder-client-support`, `requestly_requestly`, `requestly_desktop`, `riok_kreya`. Nothing was built, installed or run.

Fetch-service limits: the WebFetch service hit its hourly cap twice during this session, and GitHub release pages were rate-limited once. Where a page could not be read it is marked "not read".

---

## 0. Quick comparison and surprises

| | HTTPie Desktop / CLI | Thunder Client | Requestly API Client | Kreya | Apidog |
|---|---|---|---|---|---|
| Licence | Desktop proprietary; CLI BSD-3 | Proprietary EULA | **Closed-source since 2026-05** (shell AGPL) | Proprietary | Proprietary |
| Stack | Electron (reported) + web; CLI Python | VS Code / JetBrains ext + npm CLI | Electron 43 (verified) + web | .NET + Angular in SpiderEye webview (2021 blog) | Electron (22.3.5 per scan) + web |
| Storage | Cloud sync (offline-first), JSON export | JSON in `thunder-tests/` (v3 per collection / v4 per request); git use is paid | Local Projects = JSON files per request + git UI; Team Projects cloud; self-host Ent. | JSON `.krop` + sidecar body files, git-friendly, no cloud | Cloud; desktop "Offline Space"; Git = OpenAPI file backup only |
| Paid from | unclear (no pricing page) | Starter $3/u/mo (annual) | Team $10/u/mo (annual) | Pro (amount not published in text) | Basic $9/u/mo (reported) |
| Spec response validation | No | JSON-schema test (user-supplied) | `jsonSchema` (Ajv, user-supplied) | No (schema → typings only) | **Yes, automatic vs endpoint spec, default on** |
| Concurrency | No | No | No (sequential runner) | No | Perf test ≤100 VUs (Beta); scenario threads (Beta). No "exactly-one-wins" assertion |
| Latest release | Desktop 2025.2.0 (2025-03-14); CLI 3.2.4 (2024-11-01) | tags to v3.2.7 (date n/f) | desktop 26.12.16 (2026-12-16) | 1.22.0 (2026-11-20) | ≥2.8.49 (2026-09-29); 2.8.56 per scan |
| Community | CLI 38.8k★, desktop 4.1k★ | 7.66M installs, 767 ratings | 6.8k★ (legacy OSS stars) | n/f | G2 4.8 (236) |

**Surprises**
1. **HTTPie is dormant, not officially dead:** no desktop release since 2025-03-14, no CLI release since 2024-11-01, the planned "Teams" release never came, and "is this alive?" issues (Nov 2025–Apr 2026) have no maintainer reply. The org shows one human member.
2. **Requestly's API client went closed-source in May 2026**, a year after BrowserStack's acquisition PR promised an "independent, open-source tool"; the GitHub repo is now a community hub only. Its README ("free for up to 10 collaborators") and pricing page (no free tier) disagree.
3. **Thunder Client's git-sync paywall dates to Aug 2023 (v2.7.0), not 2024**; the bigger recent change is v3.0.0 (Oct, probably 2025) making a free account mandatory with request/collection caps, partly walked back in v3.1.0.
4. **Apidog is the only one of the five with automatic spec-driven response validation**, but nothing in any of the five asserts cross-request outcomes for race testing.
5. Kreya is the only non-Electron desktop app here (per its own 2021 blog), and does not publish price amounts in its page text.

---

## 1. HTTPie (CLI + Desktop/Web app)

### 1.1 What / who / licence / price
- **What:** HTTPie CLI = "modern, user-friendly command-line HTTP client for the API era" (repo description). HTTPie for Web & Desktop = GUI API client (REST, GraphQL, HTTP). **verified** [S1][S2]
- **Who:** HTTPie, Inc. (footer "© 2025 HTTPie, Inc." on httpie.io/download) **verified** [S3]. Creator Jakub Roztocil (copyright holder in CLI LICENSE) **verified** [clone httpie_cli/LICENSE]. The GitHub org lists only two people: `@jkbrzt` and `@pie-release-bot` (org page snapshot 2026-10-14) **verified** [S4].
- **Licence:**
  - CLI: **BSD-3-Clause** ("Copyright © 2012-2022 Jakub Roztocil") **verified** [clone httpie_cli/LICENSE; S1].
  - Desktop: proprietary. `LICENCE` file in httpie/desktop says only "Copyright © 2021– HTTPie, Inc. … See https://httpie.io/terms" **verified** [clone httpie_desktop/LICENCE]. Flathub lists licence "Proprietary" **verified** [S5]. The desktop repo contains only README + LICENCE (it is a release-binary repo, no source) **verified** [clone].
  - So: open-source CLI, closed-source GUI (not open-core in one repo; two separate products).
- **Price:** No official pricing page could be read (`httpie.io/pricing` returned a client error) **verified (absence)**. httpie.io/desktop does not mention pricing; it says the app can be used offline "without needing an account" **verified** [S6]. Changelog #0017 (public beta): incognito mode = all features except sync and creating new spaces; no pricing mentioned **verified** [S7]. Changelog #0027 calls 2025.2.0 "one more pre-Teams release" — i.e. a paid Teams tier was planned but never shipped as far as I can find **verified** [S8].
  - A third-party review (MakerStack, 2026-03-21) claims desktop is $5/user/mo or $50/yr with a limited free tier and a $5 Team plan **reported, low confidence** — not corroborated by any official HTTPie page I could read [S9].

### 1.2 Stack
- CLI: Python (`setup.py`, `httpie/` package) **verified** [clone httpie_cli].
- Desktop: Electron — not provable from source (closed); a user issue is titled "HTTPie uses old Electron causing performance issues on macOS 26" (#258, 2025-11-07) **reported** [S10]; Linux build ships as AppImage **verified** [clone httpie_desktop/README.md]. Also runs as a web app at httpie.io/app **verified** [README].

### 1.3 Storage model
- Desktop/web: **cloud sync account** (HTTPie cloud, AWS RDS, AES at rest; sensitive data additionally encrypted server-side) with offline-first local cache; "incognito" mode without account; local-only environments whose values "never leave your device" **verified** [S7]. New field-level merge sync protocol in changelog #0025 (v2024.1.1), last-write-wins on same field **verified** [S11].
- Not plain files in git. Export/import as versioned JSON (with a published schema + TS types — repo `httpie/schema`) arrived in 2025.2.0 **verified** [S8][S4].
- CLI: no collections; "sessions" are JSON files in the config dir (well known; not re-verified here) **guess**.

### 1.4 Tagline / lead features
- Desktop page headline: "All the user-friendliness of our Terminal version, now wrapped up in a sleek graphical interface." **verified** [S6]. Lead features: spaces/collections/tabs, variables & environments, auto-save + sync, build/preview without sending, offline without account, "AI-assisted work" **verified** [S6].
- CLI repo description quoted above **verified** [S1].

### 1.5 Known weaknesses / status (the 2025–2026 story)
- **Desktop app has had no release since 2025.2.0 (2025-03-14).** Release list: 2025.2.0 (14 Mar 2025), 2025.1.0 (18 Jan 2025), 2024.1.2 (6 Jan 2024) … **verified** [S12 snapshot 2026-09-24; S3 download page shows 2025.2.0 dated 2025-03-14; Homebrew cask current version 2025.2.0, S13; Flathub 2025.2.0, S5]. Last commit in httpie/desktop: 2025-03-20 ("Update README.md") **verified** [clone git log].
- **CLI last release 3.2.4 on 2024-11-01**; last commit on master 2024-12-17 ("Fix `https` behaviour in fish") **verified** [clone httpie_cli/CHANGELOG.md + git log]. Prior: 3.2.3 (2024-07-10), 3.2.2 (2023-05-19).
- Users asking whether it's dead: issues #260 "Is the project alive?" (2025-11-12), #263 "Is this project still being maintained?" (2026-01-08), #270 "Is this project being manitained?" (2026-04-21) — **no maintainer reply visible** in snapshots **verified** [S10][S14][S15][S16]. A commenter in #260 notes jkbrzt is the only org member and calls the GUI/CLI "abandonware for now" — **reported (user speculation)** [S14].
- Other open bugs: Windows 11 not working (#264), old Electron perf on macOS 26 (#258), only GitHub login (#263) **verified (issue titles)** [S10].
- Company: I found **no announcement** of an acquisition, shutdown, pivot or Teams launch on httpie.io/blog or elsewhere; the blog's newest post is still Changelog #0027 (2025.2.0) **verified (absence)** [S17]. Homebrew cask installs fell to 1,780/365 days, 43/30 days **verified** [S13]. Best description: **de facto dormant since March 2025 (desktop) / Dec 2024 (CLI), with no official statement** — not "discontinued" officially. **guess (characterisation)**.

### 1.6 Community / releases
- CLI: **38.8k stars**, 4.2k forks (snapshot 2026-12-02) **verified** [S1]; org page snapshot 2026-10-14 shows 38,756 **verified** [S4]. Latest 3.2.4 (2024-11-01).
- Desktop repo: **4.1k stars** (4,046 on org page), 63 forks **verified** [S2][S4]. Latest 2025.2.0 (2025-03-14).
- `http-prompt` 9.1k stars (last updated 2024-05-21) **verified** [S4].
- Flathub: ~291 downloads/month **verified** [S5].

### 1.7 Validation / concurrency
- No built-in OpenAPI/JSON-schema response validation found in any page read; no test runner/assertions at all in desktop changelogs read **verified (absence in pages read)**; CLI has `--check-status` only (well known) **guess**.
- No parallel/load/race testing **verified (absence)**.

### 1.8 Feature presence (desktop)
| Feature | Present? | Source |
|---|---|---|
| Command palette | Not found | — |
| Tabs / split panes | Tabs yes (UI refresh 2025.1.0; "methods in tabs" #0022); "split view" mentioned in user issue #265 ("Save Rename in Split View") | [S18], [S10] — verified/reported |
| Response filter | **JSONPath** (JSON) and **XPath** (XML/HTML), ⇧⌘F, since v2022.15.0 | [S19] verified |
| Environment compare | Not found | — |
| Timing breakdown | Not found | — |
| Network console / raw log | Not found | — |
| Tests from OpenAPI | No (OpenAPI import via "Advanced import" #0021 only) | [S17] titles |
| Visual chaining | No | — |
| Code generation | "Copy as command" → cURL / HTTPie CLI (2025.2.0) | [S8] verified |
| Other | IDE-like variable autocomplete/rename/go-to-definition (2025.1.0); HTTPie AI (natural-language → request; #0022) | [S18], [S17] |

### 1.9 Pricing/licence history
- 2021: desktop app announced (Changelog #0004). 2022–2023: public beta + cloud sync (#0017). 2025-01-18: 2025.1.0. 2025-03-14: 2025.2.0, "one more pre-Teams release". No Teams tier, no pricing page found afterwards. **verified** [S8][S12]
- (Older event, for context only: in 2022 the CLI repo lost its ~54k stars after being made private by accident — not re-verified here.) **reported from memory, not re-checked → treat as guess**

---

## 2. Thunder Client (VS Code / JetBrains extension)

### 2.1 What / who / licence / price
- **What:** "lightweight REST API client for VS Code and JetBrains, designed with a focus on simplicity, clean design, and local storage" **verified** [clone thunder-client-support/README.md].
- **Who:** Thunder Client Limited (Company Reg No 731760, Ireland); creator Ranga Vadhineni (marketplace publisher `rangav`) **verified** [S20][S21].
- **Licence:** **Proprietary EULA** (LICENSE.txt in support repo = "End User Licence Agreement … Thunder Client Limited"). Free edition for "individual internal business or non-business purposes"; "A subscription is required to use the Thunder Client CLI in the CI and CD build pipelines"; no reverse engineering; no use of Premium Features without a key **verified** [clone LICENSE.txt]. The GitHub repo is a support/issue tracker only, not source.
  - Note: the EULA text in the repo (CLI-in-CI needs subscription) predates/conflicts with the pricing page today, which lists "CLI and CI/CD" in Free (added v3.1.0) **verified both** [clone; S22].
- **Price (official pricing page, today, USD, per user/month, billed annually)** **verified** [S22]:
  - **Free $0** — account required (since v3.0.0); 50 requests per collection; 50 collection-runner runs/user/month; CLI & CI/CD; WebSocket/SSE/gRPC; MCP server; report generation CLI-only; no Git Sync, no Global Environments, no custom scripting, no data-driven testing.
  - **Starter $3** — + Global Environments, Custom Scripting, Data-Driven Testing, **Git Sync**, VS Code Web/Remote/WSL; unlimited requests per collection; 250 runs/mo.
  - **Business $7** — + user management, centralised billing; 500 runs/mo.
  - **Enterprise $16** — + offline activation, SSO (extra cost), secrets manager (Azure/AWS), audit logs, licence API; unlimited runs.
  - USD/EUR toggle; only USD shown. 14-day team trial (business e-mail).

### 2.2 Stack
- VS Code extension (+ JetBrains plugin beta since v2.41.0, + `@thunderclient/cli` npm CLI) **verified** [clone README; S23]. Source closed.

### 2.3 Storage model
- Local JSON storage by default (extension storage dir); "Save to Workspace" puts data in `thunder-tests/` at workspace root with `collections/` and `environments/` subfolders **verified** [S24].
- Two DB layouts: **v3 (default) = one JSON file per collection**; **v4 = one JSON file per request** (better for git merges; risk of long paths). Switch via palette command "Thunder Client: Upgrade Database to v4" **verified** [S24]. No example file shown in docs.
- Git Sync (= saving to workspace for team use) is a **paid** feature (Starter+) **verified** [S22].

### 2.4 Tagline / lead features
- Homepage tagline: "Fast, lightweight API testing for VS Code and JetBrains." **verified** [S20]. The H1 text extracted as "The API client built for your agents.IDE.IDE and agents." (animated rotating words; exact visible wording uncertain) **verified-ish**. Lead features: local-first, git-friendly collaboration, free to start, no context switching, MCP server for AI agents **verified** [S20].
- README "firsts": GUI API client in VS Code, 100% local storage, "Scriptless Testing" (GUI assertions), advanced CLI **verified** [clone README].

### 2.5 Known weaknesses
- Paywall resentment is the dominant complaint: Stack Overflow Q "Thunder Client subscription Git sync capability" (2023) — answers say git sync became paid on **2023-08-18 with v2.7.0**, a commenter objects to long-time users losing a feature **reported** [S25]. Dev.to posts (Nov 2024; EchoAPI-affiliated) "suddenly started charging money… couldn't access my collections without paying" **reported, biased** [S26]. Dev.to "collections paywall" post claims collections moved behind a paywall on **2025-08-03** **reported, biased, undated** [S27].
- v3.0.0 made a **free account mandatory** and capped free use at 3 collections / 30 requests each; v3.1.0 relaxed to 50 requests per collection **verified** [S23] (year not shown on page; stored copy 2026-10-28; JetBrains beta v2.41.0 in "25 Jun" → most likely v3.0.0 = 2025-10-17 and v3.1.0 = 2025-10-27, **guess on year**).
- Competitor pages (Bruno, Apidog) highlight: proprietary format, git sync paid, free version "only for non-commercial use" (Bruno's claim) **reported, competitor** [S28][S29]. Note the actual EULA says free is for "individual internal business or non-business purposes" — Bruno's wording overstates **verified** [clone LICENSE.txt].
- Issue tracker size: 334 issues total per ecosyste.ms (top labels: feature request 112, bug 108) **reported** [S30]. I could not read individual high-reaction issues (GitHub rate limit).

### 2.6 Community / releases
- VS Code Marketplace: **7,660,851 installs**, **767 ratings** (average not extractable) (snapshot 2026-10-26) **verified** [S21]. Rating average **not found**.
- Milestones: launched 2021-03-31; 500K downloads 2021-12-20; 1M 2022-07-13 **verified** [clone README].
- Latest version: support-repo tags go up to **v3.2.7** (all tags point at the same commit dated 2026-06-04, so tags don't date releases) **verified** [git ls-remote]. Releases page snapshot (2026-10-28) showed v3.1.0 (27 Oct) as newest; `docs/version.json` says `"vsc": "2.21.19"` (stale) **verified**. Exact date of v3.2.7 **not found** (GitHub releases/latest was rate-limited).

### 2.7 Validation / concurrency
- "Scriptless testing": GUI dropdown assertions — "Tests can be done for strings, numbers, count, and type checking" — plus **"JSON schema validation"** listed as a test type (there is a separate docs page `/testing/schema`, not read) **verified** [S51]. That is a schema you supply per request; **no automatic validation against an OpenAPI spec** found **verified (absence)**.
- Collection runner with data-driven iterations (paid). **No load/performance/parallel testing found.** **verified (absence on pricing page)** [S22].

### 2.8 Feature presence
| Feature | Present? | Source |
|---|---|---|
| Command palette | Uses VS Code's palette for its commands (e.g. DB upgrade) | [S24] verified |
| Tabs / split | VS Code editor tabs (inherent) | guess |
| Response filter | Not verified this session (Thunder Client has a JSON filter box historically — guess) | guess |
| Environment compare | Not found | — |
| Timing breakdown | Not verified | — |
| Network console / raw log | Not verified | — |
| Tests from OpenAPI | Not found | — |
| Visual chaining | No (chaining via set-env-var test actions — guess) | guess |
| Code generation | Yes, "code snippet" (image `images/code-snippet.png` in support repo) | [clone images/] verified-ish |
| MCP server for AI agents | Yes (Free since v3.1.0) | [S22][S23] verified |

### 2.9 Pricing/licence history (dates)
- 2021-03-31 launch, free **verified** [README].
- **2023 (deadline 2023-08-18), v2.7.0 "Announcing Subscription Plans"**: businesses must buy a subscription; team features/**Git Sync** paid; free "for personal/individual business use"; prices Startup $5/mo ($3 yearly), Business $10/mo ($7 yearly), Enterprise $16/mo yearly **reported** (newreleases.io mirror of GitHub release notes) [S31]. → The brief's "2024" for the git-sync paywall appears to be **off by a year**: the primary-mirrored release note dates it to **Aug 2023**.
- 2024: complaint posts (dev.to, Nov 2024) **reported** [S26]. I did not find a distinct 2024 pricing event in a primary source.
- **v3.0.0 (17 Oct, probably 2025)**: free plan now requires account; 3 collections × 30 requests **verified** [S23].
- **v3.1.0 (27 Oct, probably 2025)**: CLI + CI/CD and MCP server v2 added to Free; 50 requests/collection **verified** [S23].
- Today: Free/Starter $3/Business $7/Enterprise $16 (see 2.1) **verified** [S22].

---

## 3. Requestly API Client

### 3.1 What / who / licence / price
- **What:** desktop (and web) API client: "Design, Build & Test APIs all in one place." with REST/GraphQL, pre/post scripts, Git sync, local workspaces; part of a product family that started as the Requestly HTTP Interceptor browser extension **verified** [clone requestly_requestly/README.md].
- **Who:** **BrowserStack** (acquired Requestly, announced **2025-05-06**, Dublin; founder Sachin Jain; "200,000+ developers from 10,000+ companies"; BrowserStack said it would keep Requestly "as an independent, open-source tool") **verified** [S32]. Site footer © 2026 BrowserStack, Inc.; "A BrowserStack product" **verified** [S33].
- **Licence — big change in 2026:**
  - The repo `requestly/requestly` was **restructured on/after 2026-05-21** (tag `v26.5.22-pre-restructure` = last full-source commit, 2026-05-21, 4,081 files incl. `app/`, `browser-extension/`, `ee/`). HEAD now holds only README, LICENSE, CoC, CONTRIBUTING **verified** [clone + git tag].
  - README now: "**The Requestly API Client application is closed-source.** The community, bugs, and roadmap live here in the open." and "The Requestly API Client application is proprietary software and is not covered by that license." The interceptor code moved to `requestly/interceptor` (open source) **verified** [clone README].
  - LICENSE: "Copyright (c) 2025-present BrowserStack Inc."; AGPLv3 for content outside `ee/`, `ee/` under its own licence (open-core split) **verified** [clone LICENSE].
  - The Electron desktop shell `requestly/http-interceptor-desktop-app` is still **AGPLv3**, version 26.12.16, last commit 2026-12-16 **verified** [clone requestly_desktop].
  - Earlier marketing (search-engine snippet of requestly.com) said "Requestly API Client – Free Forever & Open Source" **reported (search snippet only; current page no longer says it)** [S34].
- **Price (official pricing page today; "$", billed annually, per user/month)** **verified** [S35]:
  - **Team $10**, **Team Pro $15** (recommended), **Enterprise** add-on (contact sales; self-hosting, data residency). Monthly/annual toggle "save 17%"; only annual prices shown. 30-day trial with Team Pro entitlements, no card.
  - **No free plan shown on the pricing page**, yet the repo README says "**Free for up to 10 collaborators**" — conflicting official statements **verified (both)** [S35][clone README].

### 3.2 Stack
- Desktop = **Electron** (electron 43.8.4, electron-builder 26.18.0, electron-updater in `package.json` of the desktop repo) **verified** [clone requestly_desktop/package.json]. UI (React/Vite web app, `@requestly/app`) is loaded into it; the pre-restructure source shows a Vite web app **verified** [tag v26.5.22-pre-restructure:app/package.json]. Also a web app (app.requestly.io) and browser extension.

### 3.3 Storage model
- Three modes: **Local Projects** (files on disk), **Team Projects** (cloud, real-time), **self-hosted** (Enterprise) **verified** [S36][S35][clone README].
- Git integration is **desktop-only** and requires a local project; uses the user's own `git` binary; collections/requests live under `apis/`; project marker `__requestly.json` **verified** [S37].
- On-disk format, read from the AGPL desktop shell's `local-sync` code (2026-12-16): `requestly.json` (workspace config, version 0.0.3), per-collection `auth.json`, `vars.json`, `README.md` (description); environments in `environments/` with `global.json`; global config at `~/.config/requestly/config.json`. Each request is an `ApiRecord` JSON `{name, rank?, request:{type:"http"|"graphql", url, method, headers[], queryParams[], body, bodyContainer, contentType, auth:{currentAuthType, authConfigStore}, scripts:{preRequest, postResponse}, pathVariables[]}}` — i.e. **one JSON file per request** (file-naming not confirmed) **verified (from source)** [clone requestly_desktop/src/renderer/actions/local-sync/constants.ts, schemas.ts]. Tiny example (constructed from the schema, **guess** for exact key order/ids):
  ```json
  {"name":"Get user","request":{"type":"http","method":"GET","url":"{{base}}/users/1",
   "headers":[],"queryParams":[],"auth":{"currentAuthType":"INHERIT","authConfigStore":{}},
   "scripts":{"preRequest":"","postResponse":""}}}
  ```
- No backup of local projects by Requestly **verified** [S36].

### 3.4 Tagline / lead features
- Homepage H1: "AI-first API Platform designed for Enterprises" **verified** [S33]. API-client page: "Design, Build and Test APIs, Built for Teams" / "The Git-native API client for teams that design, build, and test APIs." **verified** [S38].
- Leads with: git-native, data sovereignty (local / team / self-host), flat pricing, "Switch from Postman in 1 click", AI test case generator, Vault, SOAP & gRPC, MCP server (upcoming) **verified** [clone README][S38][S35].
- Users: "300,000+ developers" (meta) **verified (vendor claim)** [S33].

### 3.5 Known weaknesses
- Licence/positioning whiplash: "open source" (2025 BrowserStack PR, earlier "Free Forever & Open Source") → closed-source API client + no visible free tier on pricing page (2026) **verified** [S32][clone][S35].
- Collection runner is **sequential only** **verified** [S39]. No timing breakdown **verified** [S40].
- I could not read high-reaction GitHub issues (rate limits). Reddit/HN: none found. **not found**

### 3.6 Community / releases
- `requestly/requestly`: **6.8k stars**, 684 forks (read 2026-12-17) — note the stars mostly accrued when it was the open-source interceptor **verified** [S41].
- Desktop app version **26.12.16**, last commit 2026-12-16 **verified** [clone]. Tags in main repo end at v26.5.14 / v26.5.22-pre-restructure **verified** [ls-remote].
- Chrome Web Store: 4.3 from 1,200+ reviews (May 2025, for the interceptor extension) **verified (as stated in press release)** [S32].

### 3.7 Validation / concurrency
- **JSON Schema assertion:** `rq.response.to.have.jsonSchema(schema, ajvOptions?)` (Ajv) — inline schema you pass in **verified** [S42]. **No validation against the OpenAPI spec of the endpoint** found **verified (absence in docs page)** [S42]. OpenAPI import/export exists; mock server from OpenAPI **verified (index)** [S43].
- **Concurrency:** none — runner "execute[s] … sequentially", iterations + delay + CSV/JSON data file; no load test **verified** [S39].

### 3.8 Feature presence
| Feature | Present? | Source |
|---|---|---|
| Command palette | Not found in docs index | [S43] |
| Tabs / split | Tabs (guess); split not found | guess |
| Response filter | **JSONPath** ("The filter uses standard JSONPath.") | [S44] verified |
| Environment compare | Not found | — |
| Timing breakdown | **No** — DevTools network log shows a single total response time; Info tab has TLS version/cipher/cert, no per-phase timing | [S40] verified |
| Network console / raw log | **Yes, DevTools**: Console (script logs + system events), Network log (method/status/URL/time/size), Headers side-by-side, Payload, Response (pretty-printed, not raw bytes) | [S40] verified |
| Tests from OpenAPI | AI "Test Authoring Agent" generates test cases; not specifically from an OpenAPI spec | [S43] verified (existence) |
| Visual chaining | Not found | — |
| Code generation | Yes, "Generate Client Code" | [S43] verified (existence) |
| Git UI | Full: commit, push/pull, branches, history/diffs, stash, conflict resolution, remotes | [S43] verified |

### 3.9 Pricing/licence history
- 2018 start as redirect tool; open source (AGPL) browser extension + web app **verified** [clone README "since 2018"; S32].
- **2025-05-06** BrowserStack acquisition, promise of "independent, open-source tool" **verified** [S32].
- 2025: API Client marketed as "Free Forever & Open Source" **reported** [S34].
- **2026-05-21/22**: repo restructured; API client declared **closed-source/proprietary**; interceptor moved to `requestly/interceptor` **verified** [clone].
- 2026-12: pricing page shows only paid Team $10 / Team Pro $15 (annual) + Enterprise; README still says free up to 10 collaborators **verified** [S35][clone].

---

## 4. Kreya

### 4.1 What / who / licence / price
- **What:** "GUI client for gRPC, REST and WebSocket APIs" (repo README); homepage: "The API client built for developers" + "privacy-first desktop client that lets your team explore, test, and automate API workflows…" **verified** [clone riok_kreya/README.md][S45]. Supports gRPC (unary/client/server/duplex streaming, server reflection, proto files/descriptor sets), REST, GraphQL, WebSocket, SSE; HTTP/1.1, /2, /3; Unix sockets, Windows named pipes **verified** [S45][S46].
- **Who:** **riok GmbH**, Switzerland ("Made with ❤️ in Switzerland") **verified** [S45].
- **Licence:** proprietary freemium; GitHub `riok/kreya` is only README + example project (issue tracker), no LICENSE file **verified** [clone].
- **Price:** tiers **Free** ("Free forever plan"), **Pro** ("For individuals"), **Enterprise** ("For companies"); monthly/yearly toggle; 10-day trial; Pro pays by credit card, Enterprise by card/PO/invoice; Enterprise offers offline licence and "Unlimited users / flat rate pricing" (contact us) **verified** [S46]. **No price amounts or currency are rendered in the page text** (likely injected client-side; direct HTTP fetch of kreya.app is blocked from this sandbox). Toolradar (checked 2026-12-12) and FreeTier.co (2026-08-14) also list no amounts **reported** [S47][S48]. → **Amounts: not found.**
  - Free limits: request history "Only latest request"; scripting, tests, snapshot tests, collections, timing details, customer portal are "not included in the Free version" **verified** [S46].

### 4.2 Stack
- **Native-ish webview, not Electron**: C# / .NET backend, Angular UI, rendered via a fork of **SpiderEye** (cross-platform .NET WebView library); Electron rejected, AvaloniaUI abandoned (blog 2021-06-22) **verified** [S49]. Current stack may have changed since 2021 — not re-checked **guess that it's unchanged**. Flathub package exists (1.20.3 notes mention Flathub metadata) **verified** [S50].

### 4.3 Storage model
- **Plain files in a project folder, git-friendly, no cloud** ("Kreya stores the files locally in JSON format for easy git-syncing") **verified** [clone README][S45].
- Layout (from `riok/kreya/example-project`, updated for 1.19.0 on 2026-02-25) **verified** [clone]:
  - `example-project.krproj` (project), `*.krenv` (environments, JSON), `directory.krpref` (directory-level settings),
  - per operation: `<Name>.krop` (JSON metadata) + sidecar body files `<Name>-request.json` / `-request-N.json` (streaming), `.graphql`, `-variables.json`, `.txt` (WebSocket).
  - Example `REST/Create book.krop`:
    ```json
    {"details":{"path":"/v1/books","method":"POST","importedOperationId":"POST /v1/books",
      "headers":[{"key":"Content-Type","value":"application/json"}],"pathParams":[]},
     "requests":[{"location":"Create book-request.json","contentType":"json"}],
     "operationType":"unary","invokerName":"rest","typeHint":"POST",
     "importStreamId":"3173a966-…"}
    ```
    and `Create book-request.json`: `{"name": "{{ faker.commerce.product_name }}"}`.
- Secrets: 1.22.0 adds HashiCorp Vault, Azure Key Vault, .NET user secrets; vault integrations require Enterprise **verified** [S50][S45].

### 4.4 Tagline / lead features
- "The API client built for developers"; privacy-first ("all data stays on your device"), git-diffable storage, snapshot + scripted tests, CLI (`kreyac`) in CI with JUnit reports, API definition sync (watch OpenAPI/GraphQL/protobuf), broad auth (OAuth2/OIDC, mTLS, AWS SigV4, Kerberos/NTLM, JWT profile), imports (Postman, Insomnia, HAR, cURL, gRPCurl) **verified** [S45][S46].

### 4.5 Known weaknesses
- Free tier is thin (no tests/scripts/collections/timing, history = last request only) **verified** [S46].
- Prices not transparent on page text **verified (absence)**.
- Smaller community (issue tracker repo only: 25 commits, 4 contributors; star count not rendered in the page text) **verified** [S72]; star count **not found**. No Reddit/HN threads found in this session **not found**.

### 4.6 Community / releases
- Latest: **1.22.0 (2026-11-20)**; 1.21.0 (2026-08-31); 1.20.3 (2026-07-07); 1.20.2 (2026-06-15); 1.20.1 (2026-06-11) **verified** [S50].
- "Loved by thousands of developers" (no figures) **verified** [S45]. GitHub stars: **not found**.

### 4.7 Validation / concurrency
- Snapshot tests + scripted tests (Pro+) **verified** [S46]. 1.22.0 "uses response schemas for REST response typings in scripting" and respects OpenAPI constraints in example generation — this is typing/IntelliSense, **not** automatic response validation against the spec **verified (wording) / interpretation guess** [S50]. No explicit "validate response against OpenAPI schema" feature found.
- Concurrency: none found; no performance/load row in pricing table; release notes mention only non-blocking `kreya.wait` and invocation cancellation **verified (absence)** [S46][S50].

### 4.8 Feature presence
| Feature | Present? | Source |
|---|---|---|
| Command palette | Not confirmed; "keymap support" added 1.21.0 | [S50] verified |
| Tabs / split | Not verified this session | — |
| Response filter (JSONPath/jq) | Not found | — |
| Environment compare | Not found | — |
| Timing breakdown | **"View timing details"** (Pro+); timing tab improved in 1.21.0 (axis labels, response durations) — implies a phased timing chart, phases not confirmed | [S46][S50] verified |
| Network console / raw log | "Operation traces" mentioned in 1.22.0 perf notes | [S50] verified (mention) |
| Tests from OpenAPI | No; OpenAPI import + watch/sync of definitions | [S45] |
| Visual chaining | No | — |
| Code generation | Not found | — |

### 4.9 Pricing/licence history
- No pricing change events found in release notes **verified (absence)** [S50]. 2021-06-22 build blog **verified** [S49].

---

## 5. Apidog

### 5.1 What / who / licence / price
- **What:** all-in-one API platform — design (OpenAPI-first), debug, mock, automated tests, docs ("All-in-one API platform: design, debugging, mock, testing, documentation" — paraphrase of the Korean About page) **verified** [S52].
- **Who:** Apidog, Inc.; offices in the US and Singapore; "began its journey in 2020" **verified** [S52]. Initial release 2022-08-30 (Wikipedia) **reported** [S53]. Widely described as the international edition of China's Apifox — **not verified** (the About page does not mention it) → treat as **guess/unverified**.
- **Licence:** proprietary (Wikipedia: Proprietary) **reported** [S53]; no public source repo found (`github.com/apidog/apidog` does not exist — `git ls-remote` asked for credentials) **verified (absence)**.
- **Price:** the official pricing page renders client-side; the text fetch got only metadata **verified (unreadable)** [S54]. Official docs: billing is **per member** (members + guests count; doc readers free); monthly or annual by card, annual fixed-seat by bank transfer; **free plan "only supports up to four users"** **verified** [S55, stored 2026-12-13].
  - Toolradar (verified against vendor page 2026-12-16): **Free; Basic $9/user/mo; Professional $18/user/mo (added 2026-12-08); Enterprise $27/user/mo; Enterprise On-premises: contact sales** **reported** [S56]. Currency shown as "$" (USD likely). Annual prices not captured.
  - Changelog 2.8.49: Enterprise trial without credit card (Global Edition) **verified** [S57].

### 5.2 Stack
- Desktop (Win/macOS/Linux) + web app **reported** [S53]. **Electron** — a third-party binary scan reports Electron **v22.3.5** in app 2.8.56 ("scanned 3 weeks ago") **reported** [S58]. Not verifiable from source (closed). Note that Electron 22 is long out of support if accurate **guess (implication)**.
- CLI (`apidog-cli`, npm) for CI; MCP server (`apidog-mcp-server` on npm) **verified (existence via docs/npm listings)** [S59].

### 5.3 Storage model
- **Cloud-first** team projects (account-based). **verified (implied by per-member billing and docs)** [S55]
- **Offline Space** (desktop only): "All data is kept on your local device", "never uploaded to the cloud"; can be put under git; storage format (DB vs files) **not stated** **verified** [S60] (modified 2026-07-17).
- **Git Connection**: **one-way backup of each module's OpenAPI/Swagger files** to GitHub/GitHub Enterprise Cloud/GitLab (incl. self-managed)/Bitbucket Cloud/Azure DevOps; plus scheduled import of OAS from repos — not request-level files **verified** [S61] (modified 2026-10-16).
- Self-hosting: "Enterprise On-premises" tier **reported** [S56].

### 5.4 Tagline / lead features
- English homepage could not be read (JS-rendered; only metadata) **verified (unreadable)** [S54]. Korean About headline translates to "The Apidog journey of API development innovation"; mission "make API development easy and collaborative for everyone" (translated) **verified** [S52].
- Leads with: design-first single source of truth → auto-validated debugging, AI test-case generation, visual test scenarios, mocks, docs, code generation **verified (across docs)**.

### 5.5 Known weaknesses
- G2: **4.8/5 from 236 reviews** (page modified 2026-11-11); cons text not extractable **verified** [S62].
- Performance testing and multi-thread scenario runs are both **Beta** per docs; threads unsupported in CLI; performance tests record no per-request error detail **verified** [S63][S64].
- Old Electron runtime (if the scan is right) **reported** [S58].
- Apidog publishes large volumes of SEO "alternative to X" content about competitors (e.g. its Thunder Client paywall article) — relevant when weighing secondary sources in this survey **verified (observed)** [S29].
- Reddit/HN threads with concrete complaints: **not found** in this session.

### 5.6 Community / releases
- No public GitHub repo → **no star count**. G2 236 reviews **verified** [S62].
- Latest version: changelog page (stored copy 2026-10-19) shows **2.8.49 (2026-09-29)**, 2.8.48 (2026-09-20), 2.8.47 (2026-09-15) **verified** [S57]; search results list changelog pages up to **2.8.52**; binary scan shows **2.8.56** **reported** [S58]. Exact date of the newest release **not found**.
- User-count claims on the English homepage: **not read**.

### 5.7 Validation / concurrency (precise)
- **Response validation against the spec — yes, built in, on by default** [S65] (docs page "Validating Responses", modified 2026-07-17) **verified**:
  - Checks **HTTP status code**, **response data format** (JSON/XML/HTML/Raw/Binary/No-Content/MsgPack/Event-Stream), and for JSON/XML the **schema**: required keys, value types, non-null, enums, numeric ranges/multiples, string length/pattern, array item counts — "the actual API return values are consistent with the API documentation specification."
  - "Validate Response Content" setting chooses **HTTP Status / Header / Body** (header-rule detail not documented).
  - **additionalProperties allowed by default**; deny per object (advanced settings) or project-wide via Settings → Response Validate Settings ("Allow Objects to Have additionalProperties" off).
  - By default validates "**the first response in the endpoint, typically a 200 response**"; you can pick another defined response. Project-level setting; per-endpoint toggle; doesn't change saved Endpoint Cases.
- **Contract testing** page also exists [S66] (not read).
- **Concurrency:**
  - **Performance test (Beta):** up to **100 virtual users**, duration, ramp-up minutes, data matching (random/sequential); one perf test per project at a time; metrics = total requests, avg throughput, avg/max/min response time, errors per API; "Detailed error information and request details for each API are not recorded." **verified** [S63].
  - **Test scenario "Threads" (Beta):** "Execute all steps in multiple threads where data between threads remains isolated"; "Threads are not supported in the CLI"; no max stated **verified** [S64].
  - **Neither feature asserts a cross-request outcome** such as "exactly one of N simultaneous requests wins" — threads are isolated and perf tests only aggregate counts. A race-condition check would have to be inferred from error counts or done in scripts **verified (absence) / guess for workaround**.

### 5.8 Feature presence
| Feature | Present? | Source |
|---|---|---|
| Command palette | Not found | — |
| Tabs / split | Not verified | — |
| Response filter | JSONPath used for **extracting variables/assertions** (docs "Extract variable", "JSONPath" pages exist); a viewer filter box not documented on the response-viewer page | [S67] (titles) / [S68] verified absence on viewer page |
| Environment compare | Not found | — |
| Timing breakdown | Response time & size "with detailed breakdowns available on hover"; local/remote IP shown; **phases (DNS/TCP/TLS/TTFB) not documented** | [S68] verified |
| Network console / raw log | **"Actual Request" tab** (shows the request as sent, used for code snippets); Raw body view; Cookies; console via scripts | [S69][S68] verified |
| Test generation from OpenAPI spec | **Yes** — AI generates up to 80 cases per run from "your current API specs", categories Positive / Negative / Boundary / Security, BYO LLM provider | [S70] verified (modified 2026-07-17) |
| Visual chaining editor | **Test scenarios**: add steps from endpoints/cases/cURL, drag-to-reorder, if/for/foreach, automatic data passing between steps | [S71] verified |
| Code generation | **Yes** — request snippets (cURL, HTTPie, wget, PowerShell, JS, Java, Go, Python, C#…), client SDKs + server stubs via OpenAPI Generator (openapi-generator-cli 7.13.0; "130+" languages), data-model classes and SQL DDL | [S69] verified (modified 2026-07-01) |
| Mock server, docs publishing, MCP server | Yes | [S59] |

### 5.9 Pricing/licence history
- 2022-08-30 initial release **reported** [S53].
- 2026-09-29 (2.8.49): no-card Enterprise trial **verified** [S57].
- 2026-12-08: Professional tier $18 added, Enterprise priced $27, Enterprise On-premises added (per Toolradar change log) **reported** [S56].
- Earlier pricing history: **not found**.

---

## Sources (accessed 2026-12-17)
- [S1] https://github.com/httpie/cli (stored copy 2026-12-02)
- [S2] https://github.com/httpie/desktop
- [S3] https://httpie.io/download
- [S4] https://github.com/httpie (stored copy 2026-10-14)
- [S5] https://flathub.org/apps/io.httpie.Httpie
- [S6] https://httpie.io/desktop
- [S7] https://httpie.io/blog/changelog-0017 (stored 2026-10-13)
- [S8] https://httpie.io/blog/changelog-0027
- [S9] https://makerstack.co/reviews/httpie-review/ (published 2026-03-21)
- [S10] https://github.com/httpie/desktop/issues (stored 2026-09-23)
- [S11] https://httpie.io/blog/changelog-0025
- [S12] https://github.com/httpie/desktop/releases (stored 2026-09-24)
- [S13] https://formulae.brew.sh/cask/httpie-desktop
- [S14] https://github.com/httpie/desktop/issues/260 (stored 2026-09-27)
- [S15] https://github.com/httpie/desktop/issues/263
- [S16] https://github.com/httpie/desktop/issues/270
- [S17] https://httpie.io/blog
- [S18] https://httpie.io/blog/changelog-0026 (stored 2026-11-10)
- [S19] https://httpie.io/blog/changelog-0020 (stored 2026-11-02)
- [S20] https://www.thunderclient.com/ (stored 2026-12-17)
- [S21] https://marketplace.visualstudio.com/items?itemName=rangav.vscode-thunder-client (stored 2026-10-26)
- [S22] https://www.thunderclient.com/pricing
- [S23] https://www.github.com/thunderclient/thunder-client-support/releases (stored 2026-10-28)
- [S24] https://docs.thunderclient.com/team
- [S25] https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/76698804/thunder-client-subscription-git-sync-capability (SO archive, 2023)
- [S26] https://dev.to/patrick_61cbc6392b72286f6/its-time-to-ditch-the-thunder-client-vscode-extension-4fco (2024-11-07)
- [S27] https://dev.to/lazyasscoder/thunder-clients-collections-paywall-move-your-projects-to-echoapi-effortlessly-lkf (undated)
- [S28] https://www.usebruno.com/compare/bruno-vs-thunderclient (undated, competitor)
- [S29] https://apidog.com/blog/thunder-client-pro-paywall-alternatives/ (2026-04-22, competitor)
- [S30] https://issues.ecosyste.ms/hosts/GitHub/repositories/thunderclient%2Fthunder-client-support
- [S31] https://newreleases.io/project/github/rangav/thunder-client-support/release/v2.7.0
- [S32] https://www.browserstack.com/press/browserstack-acquires-requestly-a-ycombinator-startup-for-http-interception-mocking-debugging-network-requests (2025-05-06)
- [S33] https://requestly.com/
- [S34] https://requestly.com/?p=53832 (search-result title only)
- [S35] https://requestly.com/pricing
- [S36] https://requestly.com/features/local-projects/ ; https://docs.requestly.com/collaboration/local-workspace
- [S37] https://docs.requestly.com/api-client/git/overview.md
- [S38] https://requestly.com/products/api-client
- [S39] https://docs.requestly.com/api-client/collection-runner.md
- [S40] https://docs.requestly.com/api-client/devtools.md
- [S41] https://github.com/requestly/requestly
- [S42] https://docs.requestly.com/api-client/tests.md (stored 2026-10-07)
- [S43] https://docs.requestly.com/llms.txt
- [S44] https://docs.requestly.com/api-client/send-api-request/filter-json-response.md
- [S45] https://kreya.app/ (stored 2026-12-17)
- [S46] https://kreya.app/pricing/ (stored 2026-12-17)
- [S47] https://toolradar.com/tools/kreya/pricing (checked 2026-12-12)
- [S48] https://freetier.co/directory/products/kreya (checked 2026-08-14)
- [S49] https://kreya.app/blog/how-we-built-kreya/ (2021-06-22)
- [S50] https://kreya.app/docs/release-notes/
- [S51] https://docs.thunderclient.com/testing (stored 2026-12-09); also https://docs.thunderclient.com/testing/advanced
- [S52] https://apidog.com/kr/about/
- [S53] https://en.wikipedia.org/wiki/Apidog (stored 2026-09-04)
- [S54] https://apidog.com/ and https://apidog.com/pricing/ (JS-rendered; only metadata readable)
- [S55] https://docs.apidog.com/overview-616932m0 (stored 2026-12-13)
- [S56] https://toolradar.com/tools/apidog/pricing.md (verified by Toolradar 2026-12-16)
- [S57] https://apidog.com/changelog (stored 2026-10-19)
- [S58] https://desktopinsights.com/apps/apidog (scan "3 weeks ago")
- [S59] https://docs.apidog.com/apidog-mcp-server ; https://www.npmjs.com/package/apidog-mcp-server (search listings only)
- [S60] https://docs.apidog.com/en/offline-space-1302680m0 (modified 2026-07-17)
- [S61] https://docs.apidog.com/git-connection-1369507m0 (modified 2026-10-16)
- [S62] https://www.g2.com/products/apidog/reviews (modified 2026-11-11)
- [S63] https://docs.apidog.com/performance-testing-603638m0 (modified 2026-07-17)
- [S64] https://docs.apidog.com/run-a-test-scenario-602063m0.md
- [S65] https://docs.apidog.com/validate-responses-541768m0 (modified 2026-07-17) — the "exact docs page" for response validation
- [S66] https://docs.apidog.com/contract-testing-1792227m0 (not read)
- [S67] https://docs.apidog.com/extract-variable-588468m0 ; https://docs.apidog.com/en/jsonpath-645606m0 (titles only)
- [S68] https://docs.apidog.com/en/viewing-api-responses-629663m0 (modified 2026-07-17)
- [S69] https://docs.apidog.com/generate-code-541770m0 (modified 2026-07-01)
- [S70] https://docs.apidog.com/generate-test-cases-1624860m0 (modified 2026-07-17)
- [S71] https://docs.apidog.com/create-a-test-scenario-599311m0 (modified 2026-07-17)
- [S72] https://github.com/riok/kreya
- Not read (fetch limits): https://github.com/thunderclient/thunder-client-support/releases/latest (two tries rate-limited), GitHub star count of riok/kreya, Apidog English homepage/pricing (client-rendered), kreya.app pricing amounts (not in page text; direct HTTP to kreya.app blocked by this sandbox's proxy).
- Repos cloned (git, 2026-12-17): github.com/httpie/cli, httpie/desktop, thunderclient/thunder-client-support, requestly/requestly (+ tag v26.5.22-pre-restructure), requestly/http-interceptor-desktop-app, riok/kreya
