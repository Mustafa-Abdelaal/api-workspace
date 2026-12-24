# Group A: git-native / local-file API clients — research notes

Compiled 2026-12-17. Labels: **verified** = read the primary source (official site/docs/repo files/release page); **reported** = credible secondary source; **guess** = inference, not checked.

Method notes (read before relying on numbers):
- Repos shallow-cloned read-only into (lab clone) <name> on 2026-12-17 (HEAD commit dates: bruno 2026-12-17, hoppscotch 2026-11-27, yaak 2026-12-15, insomnia 2026-12-17, voiden 2026-12-15). Nothing was built or run.
- Release versions/dates come from `git ls-remote --tags` plus the commit date of the tagged commit (fetched with `git fetch --depth 1 origin tag`), read 2026-12-17. That date is the tagged commit's date, which normally equals or slightly precedes the GitHub release date.
- WebFetch often returned a **stored copy** of a page with an older retrieval date. Where so, the retrieval date is given ("snapshot YYYY-MM-DD"). GitHub star counts are therefore NOT all from today.
- The WebFetch hourly quota ran out at ~12:55 UTC; some follow-ups (Voiden OpenAPI-validation doc page, Insomnia issues #7184 / discussion #7362) could not be read. Marked "not read".
- Repo code greps are evidence of presence/absence in the open-source repo, not of what ships in paid builds.

---

## 1. Bruno

**What / who.** Desktop API client that stores collections as plain files in your repo. Built by Bruno Software Inc. (founder Anoop M D). verified — repo license headers ("Copyright (c) 2022 Anoop M D, Anusree P S and Contributors"; packages/bruno-sqlite: "Copyright (c) 2026 Bruno Software Inc."), blog byline.

**Licence.** MIT for the whole open-source repo, including newer packages (bruno-filestore, bruno-io, bruno-sqlite). verified — `license.md`, `packages/*/LICENSE.md`. Open-core in practice: paid Pro/Ultimate/Enterprise licences unlock features in the official build (private Git providers, unlimited workspaces/OpenAPI syncs, SSO/SCIM, audit logs). verified — pricing page.

**Price (pricing page, snapshot 2026-12-17).** verified — https://www.usebruno.com/pricing
- Open Source: $0 (2 workspaces, public Git providers only, 5 OpenAPI syncs/month, community support).
- Pro: $6 per user/month, billed annually.
- Ultimate: $11 per user/month, billed annually (14-day trial, no card).
- Enterprise: $18 per user/month, billed annually (PO/invoicing, SSO, SCIM, audit logs, AI governance, 24-h SLA).
- Currency shown only as "$" (guess: USD).

**Stack.** Electron (packages/bruno-electron depends on `"electron": "~43.8.4"`; electron-builder scripts). CLI `@usebruno/cli` (bruno-cli v1.16.0 in repo). verified — repo package.json.

**Storage.** Plain files on disk, one file per request, in a folder you put in git. Two formats:
- `.bru` (Bruno's own markup language, original format). Example from repo `packages/bruno-lang/example/request.bru`:
  ```
  type http-request
  name Send Bulk SMS
  method GET
  url https://api.textlocal.in/bulk_json?...
  headers
    1 content-type application/json
  /headers
  ```
- YAML following the "OpenCollection" spec (`opencollection.yml` at collection root + one `.yml` per request):
  ```yaml
  info:
    name: Get Users
    type: http
    seq: 1
  http:
    method: GET
    url: https://api.example.com/users
  ```
  New collections default to YAML: `DEFAULT_COLLECTION_FORMAT = 'yml'` in bruno-app/src/utils/common/constants.js. verified. App has a "MigrateCollectionToYmlModal" component. verified.
- Also a local SQLite DB (Node built-in `node:sqlite`) used as a cache/index: runner responses, file index, recent collections, request logs, search index, GitHub discovery cache. Not the source of truth for requests. verified — packages/bruno-sqlite/README.md & SCHEMA.md.
- No cloud sync; landing page: "No cloud sync, account, or login" (paraphrase). verified.

**Headline / lead features.** Landing page (snapshot 2026-12-16) H1 "The Git-native API client"; sub: "Collections stored as code. Works with Git, your IDE, and your agents." Leads with plain-text OpenCollection YAML, Git branching/review, local-only data, enterprise fit (inherits device/repo controls), IDE/terminal/agent use. verified — https://www.usebruno.com/

**Community.** GitHub 48.4k stars, 3.1k forks (repo page snapshot 2026-11-12). Landing page claims "4M users", "46K stars", "500+ contributors" (official, unaudited). verified (as stated). Open issues: 1,356 (issues page snapshot 2026-11-02).
Latest release: tag **v4.4.0**, tagged commit 2026-11-24 (git ls-remote, read 2026-12-17). verified. v4.3.0 published 22 Oct 2026 (release page snapshot 2026-10-28): OAuth2 converter fixes, runner payloads in file store, OpenAPI-spec modal revamp, folder-level tags, themes; fix "response time is measured as total time instead of TTFB". v4.1.0 (20 Aug 2026) added a **mock server**; v4.0.0 (23 Jul 2026) added `bru.ctx` API, AI chat sidebar, variable data types. verified — /releases snapshots.

**Weaknesses (evidence).**
- Open issues sampled 2026-11-02 include: auto-update runs despite setting off (#9657), cannot rename collections (#9590), slash in path param not encoded (#9579), JS code snippet missing quotes on inherited header (#9594), status bar Search ignoring keybindings (#9687). verified (titles only; reaction counts not visible — GitHub reaction-sorted search is robots-blocked).
- HN thread (Milkman, ~Nov 2026, id 50362993): commenters worry Bruno is VC-funded and "slowly heading" toward lock-in; one Golden Edition buyer stopped using it; others call it "the best tool in this category". reported — https://news.ycombinator.com/item?id=50362993
- No parallel run option in CLI (see §7). verified.
- Note: dev.to "Bruno limitations" (May 2026) is Apidog-promotional and partly wrong (claims no mock server, no gRPC); don't rely on it. reported/low-trust.

**Schema validation / concurrency.**
- No built-in OpenAPI/JSON-schema response validation found. `ajv` is bundled for use inside scripts (packages/bruno-js/src/sandbox/bundle-libraries.js; assert-runtime.js), so schema checks are possible by writing a test script. verified (repo).
- OpenAPI: "OpenAPI Sync" tab (sync collection with a spec; free tier 5/month) and collection→OAS generation. verified (repo components OpenAPISyncTab, pricing page).
- Concurrency: `bru run` options include `--delay`, `--bail`, `--tags`, reporters; **no parallel/concurrency flag**. verified — packages/bruno-cli/src/commands/run.js. Nothing for race assertions found.

**Feature matrix.**
| Feature | Status | Evidence |
|---|---|---|
| Command palette | Global search modal, Cmd/Ctrl+K ("Search collections, requests, or documentation...") — search-style, not full command runner | verified: bruno-app GlobalSearchModal, providers/Hotkeys/keyMappings.js |
| Tabs / split panes | Request tabs yes; response layout toggle (vertical/horizontal), no multi-pane split found | verified: components RequestTabs, ResponseLayoutToggle |
| Response filter | JSONPath (JSON) and XPath (XML) | verified: ResponsePane/QueryResult/QueryResultFilter ("Filter with JSONPath") |
| Environment compare | not found | repo grep |
| Timeline / timing breakdown | Timeline tab; docs: "Network Timing - Breakdown of connection, DNS, SSL, and transfer times" | verified: https://docs.usebruno.com/debugging/timeline.md (snapshot 2026-09-28) |
| Network console / raw log | Timeline "Network Logs" tab; "Devtools" component exists; raw wire dump not confirmed | partial |
| Tests from OpenAPI | Not spec-driven; AI Assist "Generate Tests" (LLM) | verified: AIAssist component, ipc/ai/chat-prompts.js |
| Visual chaining editor | not found | |
| Code generation | yes (httpsnippet; "code generation" on pricing page) | verified |

**Pricing/licence history.**
- Golden Edition = one-time perpetual licence with 2 years of updates, renew at 60% (perpetual fallback page; mentions $19 price). verified — https://www.usebruno.com/perpetual-fallback-license (undated).
- 2024-12-09 "Bruno update" blog: Golden Edition sunset; replaced by annual subscriptions Pro $6/mo ($72/yr) and Ultimate $11/mo ($132/yr); existing GE holders keep perpetual access + 2 yrs updates; promise to move gRPC, WebSocket, SocketIO, MQTT, global envs, custom themes into open source. verified — https://blog.usebruno.com/bruno-update
- Enterprise $18/user/mo tier now on pricing page (date added: not found).

---

## 2. Hoppscotch

**What / who.** Open-source API development platform: web app (hoppscotch.io), desktop app, CLI, self-hostable server. Built by Hoppscotch (company; founder Liyas Thomas — guess, not checked this session). Repo description "Open-Source API Development Ecosystem". verified (repo page snapshot 2026-10-05).

**Licence.** Root LICENSE: MIT. verified. Self-hosted Enterprise Edition is "open-core in nature", some advanced features need a commercial licence. verified — https://docs.hoppscotch.io/documentation/self-host/enterprise-edition/getting-started.md. Note: `packages/hoppscotch-backend/package.json` declares `"license": "UNLICENSED"` while the root LICENSE is MIT (inconsistency; verified — repo).

**Price.** verified — https://hoppscotch.com/pricing (snapshot 2026-12-17):
- Free: $0 forever (personal workspace, collections, scripts/tests, runner, code snippets).
- Business: $6 per user/month billed annually (team workspaces, docs publishing, mocking, MCP server, admin dashboard).
- Enterprise (cloud): $11 per user/month billed annually (SSO SAML/OIDC, SCIM, RBAC, audit logs, AI agent features).
- Self-host page toggle shows no price in the fetched text. Third-party tracker: Business $8 / Enterprise $14 monthly-billed; **Enterprise Self-Host $190/user/year ($19/user/month monthly)**; "Organization" renamed "Business" and Enterprise $11 added week of 2026-09-28. reported — https://pricingsaas.com/companies/hoppscotch (checked 2026-12-14).

**Stack.** Web app = Vue/TypeScript (hoppscotch-common). Desktop = **Tauri 2** (`packages/hoppscotch-desktop/src-tauri`, Cargo `tauri = "2"`, desktop v26.11.1). Also a Tauri "agent" (local helper to bypass CORS). CLI `@hoppscotch/cli` v0.31.4. Backend NestJS + Prisma on **PostgreSQL**. verified — repo.

**Storage.** Not git-native. Web: browser `localStorage` (hoppscotch-kernel/src/store/impl/web/v/1.ts). Desktop: Tauri store plugin (`tauri-plugin-store`). Signed-in: synced to Hoppscotch cloud or your self-hosted backend (Postgres). verified — repo. No file-per-request or git sync feature found in repo. (A "workspace as local folder" feature: not found.)

**Headline.** "Make Better APIs" / "Trusted by millions of developers to build, test and share APIs." Leads with workspaces, roles, real-time collaboration, on-prem deployment. Claims "5M+ requests every month" and "Most popular API development tool on GitHub". verified — https://hoppscotch.com/

**Community.** 80.6k stars, 6.1k forks (repo snapshot 2026-10-05). Latest release tag **2026.11.1**, tagged commit 2026-11-27 (git ls-remote, 2026-12-17). verified. Release page snapshot (2026-11-10): 2026.10.1 (05 Nov), 2026.10.0 (30 Oct: system trust store on desktop, self-host default secrets hardened).

**Weaknesses.** Not git/file based (data in browser storage or server DB). Browser version needs a proxy/agent/extension for CORS (agent package exists — verified repo). Timing breakdown not found. Issue-reaction data not collected (GitHub sorted search robots-blocked). (Reddit/HN-specific criticism: not found in this session.)

**Schema validation / concurrency.**
- No built-in OpenAPI response validation found. Scripting sandbox implements Postman-compatible `pm.response.to.have.jsonSchema()` / chai `jsonSchema` (hand-written validator in hoppscotch-js-sandbox/src/cage-modules/utils/chai-helpers.ts). So: JSON-schema assertion via test script. verified.
- OpenAPI: import/export (OpenAPI 3.1 export in 2026.5.0). verified — docs changelog.
- Concurrency: CLI options `--iteration-count`, `--iteration-data`, `--reporter-junit`, `--token`, `--server`; no parallel flag. verified — packages/hoppscotch-cli/src/index.ts.

**Feature matrix.**
| Feature | Status | Evidence |
|---|---|---|
| Command palette | "Spotlight" | verified: hoppscotch-common/src/services/spotlight |
| Tabs / split | Tabs yes; split panes not confirmed | repo (services/tab) |
| Response filter | **jq** (jq-wasm), added 2026.1.0 | verified: JSONLensRenderer.vue, docs changelog |
| Environment compare | not found | |
| Timing breakdown | not found | |
| Network console | not found | |
| Tests from OpenAPI | not found | |
| Visual chaining | not found | |
| Code generation | yes (Codegen.vue; "code snippets" on Free plan) | verified |

**History.** New pricing plans announced ~Nov 2026 (pricing page banner links to a "v2026-11-0" blog post; post not read). verified (banner) / details reported via pricingsaas. Self-hosted Enterprise Edition exists with commercial licence. verified.

---

## 3. Yaak

**What / who.** "Offline-first" desktop API client (REST, GraphQL, SSE, WebSocket, gRPC). Built by Gregory Schier (creator of Insomnia) under Mountain Loop Labs. verified — README, Cargo authors, docs footer "© 2024-2026 Mountain Loop Labs".

**Licence.** Source MIT ("Copyright (c) 2024 Yaak"). verified — LICENSE. Prebuilt binaries are commercially licensed: free for personal use, licence required "when using Yaak at work" (honour system; 30-day trial). verified — https://yaak.app/pricing (snapshot 2026-10-27), https://yaak.app/blog/commercial-use (2024-12-03, updated 2026-09-22). Repo contains `crates-tauri/yaak-license`.

**Price.** Official pricing page fetched without amounts (JS-rendered). Plans: Individual (annual or lifetime one-time), Business (annual only, transferable seats, SSO). PPP discounts; 1 licence = 3 devices. verified (structure). Amounts: Individual **$79/year**, Lifetime **$399** one-time, Business **$149/user/year** ("prices verified Dec 12, 2026") — reported — https://toolradar.com/tools/yaak/pricing ; price rise from $50→$79 and $90→$149 on 2026-02-23 — reported — https://pricetimeline.com/data/price/yaak

**Stack.** **Tauri 2 + Rust + React** (`tauri = "2.12.7"`, crates-tauri/*, `@tauri-apps/api`). verified. CLI `yaak-cli` (tags up to yaak-cli-0.7.1). Repo also contains `crates-server/yaak-web` ("The server behind Yaak in the browser", stateless executor, `docker run ghcr.io/mountain-loop/yaak-web`) and a `yaak-proxy` app — release status of browser version not confirmed (guess: in development/beta). verified (repo files).

**Storage.** Primary store is a local **SQLite** DB (rusqlite + r2d2 in crates/yaak-models). Optional **directory sync**: mirrors a workspace to a folder, one YAML file per resource named `yaak.<MODEL_ID>.yaml`; environments excluded unless marked "sharable"; built-in Git menu (branch/commit/push/pull/history, request diffs). verified — crates/yaak-sync/src/sync.rs (`format!("yaak.{}.yaml", m.id())`), https://yaak.app/docs/using-yaak/local-directory-git-sync. Example file content not shown in docs. Secrets: encrypted, OS keychain. verified README.

**Headline.** "The local-first API client" / "Your requests on your machine, versioned with Git. Interact with any API using the app or agent-friendly CLI." Leads with performance ("Manage 3,286 requests with no lag"), chaining without scripts, full redirect/header visibility, plugins. Claims 156k downloads. verified — https://yaak.app/ (snapshot 2026-10-21). README: "No telemetry, no VC funding, and no cloud lock-in."

**Community.** 19.3k stars / 831 forks (repo snapshot 2026-10-15; landing page said 19,340). Latest stable tag **v2026.9.1** (tagged commit 2026-10-30; release page "01 Nov"); newest pre-release **v2026.10.0-beta.4** (tagged commit 2026-12-14). verified. 2026.10.0-beta.2 moves the MCP server from the app into the CLI; 2026.9.1 patches a bundled-Node/HTTP-engine Brotli CVE. verified — /releases snapshot 2026-12-13.

**Weaknesses.**
- Paid for work use; binaries not free for commercial use — friction raised on Show HN (Feb 2025, 147 points): licence split "unusual", landing page unclear about paid trial. reported — https://hn.svelte.dev/item/43185836
- **No test/assertion feature** found in repo (no tests UI/runtime); HN commenter: Bruno has tests and CLI that Yaak lacks (2025). verified (repo absence) / reported.
- SQLite is the source of truth; git is a mirror (sync confirmations on directory changes). verified docs.
- Feedback board shows YAML sync errors (e.g. "after setting up sync to folder there is a yaml error"). reported (title only) — https://yaak.app/feedback/posts/after-setting-up-sync-to-folder-there-is-a-yaml-error

**Schema validation / concurrency.** No response schema validation found (jsonschema code is for gRPC reflection and MCP params). "Send All" folder action sends requests **sequentially** (`for ... await ctx.httpRequest.send`). No load/parallel feature found. verified — plugins/action-send-folder/src/index.ts.

**Feature matrix.**
| Feature | Status | Evidence |
|---|---|---|
| Command palette | yes | verified: apps/yaak-client/components/CommandPaletteDialog.tsx |
| Tabs / split panes | split layout component (request/response) yes; multi-tab: not confirmed | repo SplitLayout |
| Response filter | JSONPath and XPath | verified: README |
| Environment compare | not found (has RequestVersionDiff for request history) | repo |
| Timeline / timing | HttpResponseTimeline event log: settings, redirects, headers up/down, chunks, **DnsResolved** timing; no TLS/TTFB breakdown found | verified: crates/yaak-models HttpResponseEventData |
| Network console | timeline is effectively a wire-event log ("Shows every redirect, header") | verified |
| Tests from OpenAPI | no (OpenAPI importer only) | verified plugins/importer-openapi |
| Visual chaining | no visual editor; chaining via template functions (response/request functions) | verified plugins/template-function-response |
| Code generation | only "Copy as curl" / "Copy as grpcurl" actions | verified plugins/action-copy-* |

**History.** Commercial-use licence introduced 2024-12-03 ($8/mo individual, $12/user/mo company). Consolidated to $50/yr on 2025-03-08. Reported increase to $79 / $149 on 2026-02-23. Lifetime option now offered. verified (blogs) / reported (2026 amounts).

---

## 4. Insomnia (Kong)

**What / who.** Cross-platform API client and design tool (REST, GraphQL, WebSockets, SSE, gRPC, MCP), owned by Kong Inc. verified — repo description, docs footer.

**Licence.** Apache-2.0. verified — LICENSE. Commercial plans (Pro, Enterprise) for collaboration/governance; Enterprise features (Konnect integration, SSO, SCIM, vault integrations) are paid.

**Price.** verified — https://insomnia.rest/pricing (fetched 2026-12-17, no snapshot date shown):
- Essentials: $0 per user/month (Git Sync free for up to 3 users; unlimited Cloud/Local projects; 1,000 mock requests/month).
- Pro: $12 per user/month (unlimited users, RBAC, 10,000 mock requests). Monthly or annual (annual "save 17%" toggle vs "15%" on card — inconsistent on page).
- Enterprise: $45 per user/month (self-serve to 50 users; SSO, SCIM, Konnect, storage mandates).
- Mock add-on $10 per 25,000 requests. Currency "$".
- "Scratch Pad: local-only and free forever, no login".

**Stack.** **Electron** (`"electron": "43.2.0"` in packages/insomnia/package.json, app v13.5.0). CLI: `inso`. verified.

**Storage.** Local DB is **NeDB** (`@seald-io/nedb` in packages/insomnia-data). verified. Four modes: Scratch Pad (local, no account), Local Vault (local), Cloud Sync (E2EE, Insomnia Cloud on Google Cloud), Git Sync (third-party Git over HTTPS). verified — https://developer.konghq.com/insomnia/storage/ . Git Sync in 12.6+: standard `.git/` repo, workspace metadata at `version-control/git/<id>/insomnia.<project-id>.yaml` (YAML; schema not documented on that page). verified — https://developer.konghq.com/insomnia/upgrade/git-sync-12.6/ . So: files-in-git exist but per-workspace YAML, not one file per request (guess based on path naming; not confirmed).

**Headline.** "AI-ready APIs Built Smarter. Tested Faster. Governed Better." / "An AI-native API collaboration platform with native Kong Konnect integration." Leads with AI-native, design, CLI, mocking, collaboration, testing; "local, Git, or cloud workflows". verified — https://insomnia.rest/ (snapshot 2026-12-16).

**Community.** 40.0k stars, 2.4k forks (repo snapshot 2026-10-08). (Landing page shows "4,500" beside GitHub link — inconsistent/stale widget; verified as displayed.) Latest stable tag **core@13.5.0**, tagged commit 2026-11-25. verified (git). 13.4.0 (29 Oct 2026): confidential environments, Git Diff engine, Konnect fixes. verified — /releases snapshot 2026-11-03.

**Weaknesses.**
- Trust damage from 8.0 forced login (see history). verified.
- 2026 HN thread (Milkman): "held local configuration hostage to force a cloud account"; "now seems to require an account". reported — https://news.ycombinator.com/item?id=50362993
- Pricing page inconsistency (17% vs 15%). verified.
- Git Sync limited to 3 users on free tier. verified.
- Issue #7184 and discussion #7362 "Remove Forced Login to Access APIs to Unrelated Server" exist (search results) — not read.

**Schema validation / concurrency.** No built-in response validation found; ajv is vendored in the templating/script sandbox (templating/sandbox/vendored/ajv.generated.ts) → schema checks via scripts. OpenAPI: design editor with linting (inso `lint spec`), generate requests from spec. Runner: iterations, delay, iteration data (CSV/JSON), bail; inso `run collection` has `--iteration-count`, `--delay-request`, `--iteration-data`, `--bail` — **no parallel option**. verified — packages/insomnia-inso/src/cli.ts, runner route.

**Feature matrix.**
| Feature | Status | Evidence |
|---|---|---|
| Command palette | yes | verified: ui/components/command-palette.tsx |
| Tabs / split | request tabs (collection-tab.tsx); split pane not confirmed | repo |
| Response filter | JSONPath (jsonpath-plus) and XPath | verified: modals/filter-help-modal.tsx |
| Environment compare | Visual diff (environment-diff-card) in Git diff modal; not a side-by-side env compare tool | verified: modals/visual-diff |
| Timeline / timing | Timeline viewer (libcurl-style debug log); DNS/TLS/TTFB breakdown not found in repo grep | verified (timeline exists) |
| Network console / raw log | Timeline shows raw request/response text | verified: viewers/response-timeline-viewer.tsx |
| Tests from OpenAPI | generate requests from spec; test generation: not confirmed | |
| Visual chaining | no; chaining via response template tags | guess (long-standing feature) |
| Code generation | yes (httpsnippet) | verified repo grep |

**History.**
- 2023-09 (8.0): account required; local-only projects removed except Scratch Pad; HN "Insomnia REST client now requires an account" (2023-09-27, 180 pts, 157 comments). verified — https://news.ycombinator.com/item?id=37680126
- 2023-10-03 discussion #6626 "Local-only projects are back in Insomnia 8.3": Local Vault returns in 8.3 (released ~2023-10-16). Reactions on post: 👎 181 vs 👍 8. verified — https://github.com/Kong/insomnia/discussions/6626
- 12.6: Git Sync moved to standard git layout. verified.

---

## 5. Voiden

**What / who.** Offline, Git-native API workspace where requests, tests and docs live in Markdown-based `.void` files. Built by ApyHub ("Voiden Copyright 2026 Apyhub" in NOTICE; site footer © ApyHub). verified — NOTICE, https://voiden.md/

**Licence.** Apache-2.0. verified — LICENSE. Plugins (incl. core plugins) are downloaded from separate release repos at runtime (apps/electron/src/main/ipc/coreExtensions.ts) — their licences not checked.

**Price.** $0 per seat, "No enterprise tier"; optional paid services (custom plugins, SLA support, rollout help). verified — https://voiden.md/enterprise

**Stack.** **Electron** (`"electron": "44.9.3"`, apps/electron, app v2.5.0); headless CLI `voiden-runner` (Node 18+); `voiden-mcp` package. verified — repo.

**Storage.** Plain `.void` files = Markdown with YAML front-matter and fenced ```void blocks containing YAML request blocks; blocks reusable across files. Example (repo apps/electron/src/playground-project/1-first-request.void, trimmed; uid attrs omitted):
~~~~
---
version: 2.4.0
generatedBy: Voiden app
---
# 1. Your first request
```void
---
type: request
content:
  - type: method
    content: GET
  - type: url
    content: "{{baseUrl}}/?name={{user}}"
---
```
~~~~
Environments in YAML (v1.2.0). No accounts, no required cloud sync. verified.

**Headline.** H1 "API work, treated like code."; "Design, test and document APIs in one place." Leads with Git-native .void storage, reusable blocks ("LEGO for HTTP"), executable docs, MCP/agent support, offline. Claims "17k+ installs". verified — https://voiden.md/ (fetched 2026-12-17). README: "No telemetry, no VC funding, and no cloud lock-in."

**Community.** 1.8k stars / 89 forks (repo snapshot 2026-11-13). Latest stable tag **v2.5.0** (tagged 2026-12-07); pre-release v2.5.1-beta.1 (2026-12-15). verified (git). Release cadence ~weekly. Show HN "Voiden, an offline, Git-native API tool built around Markdown": 48 points, 6 comments (~early 2026; exact date not shown). reported — https://hacker-news-clone.nuxt.dev/item/46846697

**Weaknesses.**
- Young/small (1.8k stars). HN: Markdown notebook format "too freeform"; doubts about commercial motive / astroturfing. reported.
- Repo hygiene: `changelog.md` on main contains unresolved git merge-conflict markers (`<<<<<<< HEAD` … `>>>>>>> origin/main`). verified — repo file, 2026-12-15 HEAD.
- Core protocols are plugins fetched from the network at runtime. verified (repo).

**Schema validation / concurrency.** An "openapi-validation-results" response panel type exists in the UI code (responseStore.ts, ResponseViewer.tsx) and docs have an "OpenAPI validation" page — behaviour not read (fetch quota). Runner ("Stitch") executes .void files **sequentially** (README: "Batch-execute multiple .void files sequentially"); voiden-runner flags include --bail, --stop-on-failure, --env, --csv, --mail; no parallel flag. verified.

**Feature matrix.**
| Feature | Status | Evidence |
|---|---|---|
| Command palette | yes | verified: apps/ui/src/core/components/CommandPalette.tsx |
| Tabs / split panes | split view references present; not confirmed in UI | repo grep |
| Response filter | not found in core repo | |
| Environment compare | not found | |
| Timeline / timing | not found | |
| Network console | not found | |
| Tests from OpenAPI | not found (OpenAPI/Swagger import yes) | README |
| Visual chaining | no; chaining via runtime variables | README |
| Code generation | httpsnippet lib present | verified: apps/ui/src/core/lib/httpsnippet |

**History.** Started as an ApyHub product, open-sourced later (creator comment on HN, reported). No paid tier.

---

## 6. Other git-native / local-file clients noticed (2025–2026)

- **Yasumu** — "open-source API laboratory"; Tauri 2 app, AGPL-3.0, collections as `.ysl` files in a `yasumu/` folder with a rebuildable SQLite cache; status Beta; last commit 2026-08-21. verified — repo clone (LICENSE, README, src-tauri/Cargo.toml); https://www.mintlify.com/neplextech/yasumu/features/git-integration
- **Requestly API Client** — markets "Modern git-based API Client. No login required"; local projects "files on your machine, in your Git", Git Sync. reported (vendor page, format not stated) — https://requestly.com/?p=70991
- **Postman Native Git (v12)** — keeps collections/specs/environments as files in a `postman/` folder in your repo and syncs with Postman Cloud. verified — https://learning.postman.com/docs/use/native-git/sync (launch date not stated).
- **Milkman** — Java desktop Postman alternative discussed on HN (~Nov 2026, 85 pts). reported — https://news.ycombinator.com/item?id=50362993 (storage model not checked).
- Already cloned in /home/claude/p2-lab/clones by others (likely group B): ATAC, httpyac, hurl, kulala.nvim, posting, slumber, stepci — not covered here.

---

## Sources (accessed 2026-12-17; "snapshot" = WebFetch stored copy date)

Bruno
- https://github.com/usebruno/bruno (snapshot 2026-11-12)
- https://github.com/usebruno/bruno/releases (snapshot 2026-09-23); /releases/latest (snapshot 2026-10-28)
- https://www.usebruno.com/ (snapshot 2026-12-16)
- https://www.usebruno.com/pricing (snapshot 2026-12-17)
- https://blog.usebruno.com/bruno-update (published 2024-12-09)
- https://www.usebruno.com/perpetual-fallback-license (undated)
- https://docs.usebruno.com/debugging/timeline.md (snapshot 2026-09-28)
- https://www.github.com/usebruno/bruno/issues (snapshot 2026-11-02)
- https://dev.to/preecha/bruno-limitations-what-it-cant-do-and-what-to-use-instead-18cf (May 2026, promotional)
- Repo files: license.md, packages/bruno-sqlite/{README,SCHEMA}.md, packages/bruno-lang/example/request.bru, packages/bruno-cli/src/commands/run.js

Hoppscotch
- https://github.com/hoppscotch/hoppscotch (snapshot 2026-10-05); /releases (snapshot 2026-11-10)
- https://hoppscotch.com/ ; https://hoppscotch.com/pricing (snapshot 2026-12-17)
- https://docs.hoppscotch.io/documentation/changelog
- https://docs.hoppscotch.io/documentation/self-host/enterprise-edition/getting-started.md
- https://pricingsaas.com/companies/hoppscotch (checked 2026-12-14)
- Repo files: LICENSE, packages/hoppscotch-desktop/src-tauri/Cargo.toml, hoppscotch-kernel/src/store/impl/web/v/1.ts, hoppscotch-cli/src/index.ts, hoppscotch-js-sandbox chai-helpers.ts

Yaak
- https://github.com/mountain-loop/yaak (snapshot 2026-10-15); /releases (snapshot 2026-12-13)
- https://yaak.app/ (snapshot 2026-10-21); https://yaak.app/pricing (snapshot 2026-10-27)
- https://yaak.app/blog/commercial-use (2024-12-03, upd. 2026-09-22); https://yaak.app/blog/simplifying-pricing (2025-03-08, upd. 2026-09-22)
- https://yaak.app/docs/using-yaak/local-directory-git-sync
- https://toolradar.com/tools/yaak/pricing ; https://pricetimeline.com/data/price/yaak (upd. 2026-02-24)
- https://hn.svelte.dev/item/43185836 (Show HN, Feb 2025)
- Repo files: LICENSE, README.md, Cargo.toml, crates/yaak-sync/src/sync.rs, crates/yaak-models, crates-server/yaak-web/README.md, plugins/action-send-folder

Insomnia
- https://github.com/Kong/insomnia (snapshot 2026-10-08); /releases (snapshot 2026-11-03)
- https://insomnia.rest/ (snapshot 2026-12-16); https://insomnia.rest/pricing
- https://developer.konghq.com/insomnia/storage/ ; https://developer.konghq.com/insomnia/upgrade/git-sync-12.6/
- https://github.com/Kong/insomnia/discussions/6626 (2023-10-03)
- https://news.ycombinator.com/item?id=37680126 (2023-09-27)
- Repo files: LICENSE, packages/insomnia/package.json, packages/insomnia-data/package.json, packages/insomnia-inso/src/cli.ts

Voiden
- https://github.com/VoidenHQ/voiden (snapshot 2026-11-13); /releases (snapshot 2026-11-23)
- https://voiden.md/ ; https://voiden.md/enterprise
- https://hacker-news-clone.nuxt.dev/item/46846697
- Repo files: LICENSE, NOTICE, README.md, changelog.md, apps/electron/package.json, playground .void files, packages/voiden-runner/README.md

Other
- https://news.ycombinator.com/item?id=50362993 (Milkman thread, ~Nov 2026)
- https://www.mintlify.com/neplextech/yasumu/features/git-integration ; github.com/neplextech/yasumu (clone)
- https://requestly.com/?p=70991
- https://learning.postman.com/docs/use/native-git/sync (snapshot 2026-12-16)
