# Group D notes: Scalar, Stoplight, RapidAPI for Mac (Paw), Firecamp, Restfox, newcomers; pricing/licence lessons; user expectations

Access date for everything below: 2026-12-17 unless noted. Many WebFetch results came from the fetch service's stored copies; where it printed a retrieval date, that date is given as "read via cache <date>".

Labels: **verified** = primary source read (vendor page, repo, official post, the thread itself); **reported** = credible secondary source; **guess** = my inference, not sourced.

Method: WebSearch + WebFetch; `git ls-remote` and shallow/treeless `git clone --depth 1` of public repos into (lab clone)  (files read only, nothing built or run). Tag dates below are the commit dates of the tagged commit, which is usually but not always the release date.

---

## 1. Scalar (API client + API references)

- **What it is**: open-source "API platform": interactive OpenAPI references (`@scalar/api-reference`), an API client (web, embeddable modal, desktop app), mock server, SDK generator, OpenAPI parser/upgrader, hosted docs. **verified** [S1]
- **Who builds it**: Scalar (company, scalar.com). **verified** [S1][S2]
- **Licence**: MIT (repo root LICENSE; repo page). **verified** [S1]; client described as "MIT, fully open source" on Scalar's own compare page. **verified (vendor claim)** [S4]
- **Price**: the API client is free on every plan. Hosted platform: Free $0 (3 APIs, 1 editor seat, built-in API client), Pro $150/mo ($125/mo yearly), Business $600/mo ($500/mo yearly), Enterprise custom. **verified** [S2] (read via cache 2026-12-16)
- **Stack**: desktop app is **Electron** (`projects/scalar-app/electron.vite.config.ts`, `entrypoints/electron/...`), Vue/TypeScript monorepo. **verified** (source, HEAD 2026-12-17) [S1-clone]
- **Storage model**: local, "offline-first"; the client works without an account. The `workspace-store` package persists to **IndexedDB** (code comments: "persistence plugin writes events into IndexedDB"); the desktop app also reads/watches OpenAPI files on disk ("Watch Mode", `use-document-watcher`). No git sync; cloud/team sync described as "coming soon" on Scalar's own compare page. **verified** [S1-clone][S3][S4]
- **Tagline**: repo: "Scalar is an open-source API platform"; client page H1 "Open-source API client", subline "Send requests, organize collections, and test your APIs". **verified** [S1][S3]
- **Standout feature**: OpenAPI-native: the same document drives docs, client and mocks; OpenAPI 3.x import, Swagger 2.0 auto-upgrade, watch mode on a spec file; Postman-compatible `pm` scripting (pre-request + post-response tests). **verified** [S3][S5]
- **Known weakness**: no team/cross-device sync yet and no git-sync workflow (vendor's own admission "coming soon"); client is young compared with Postman (collection runner and scripts still receiving fixes in Dec 2026 changelog). **verified** [S4][S5]
- **GitHub**: scalar/scalar, 16.3k stars, 959 forks (read via cache 2026-10-21; may be higher now). **verified** [S1]. Releases are date-tagged; latest tag `release-2026-12-16-5031386`; API Client changelog lists 1.1.65 on 2026-12-16. **verified** [ls-remote][S5]
- **Response validation vs OpenAPI/JSON Schema**: **not automatic.** The response panel looks up the documented response schema for the returned status/content-type and uses it to show field descriptions (`getResponseSchema` → `getJsonPropertyDescriptions`), not to flag mismatches. Validation is possible manually in a post-response script (`pm.response.to.have.jsonSchema(schema)` appears in the built-in example scripts). Request-side parameter validation exists (`validate-parameter.ts`, `validate-path-parameters.ts`). **verified** (source read) [S1-clone]
- **Concurrency/race testing**: nothing found (collection runner exists; no parallel option found). **not found**

## 2. Stoplight (Studio / Elements / Prism / Spectral), now SmartBear

- **Ownership**: SmartBear announced a definitive agreement to acquire Stoplight on 2023-08-22. **verified** [S10]. SmartBear's 2024-04-17 blog says Spectral is integrated into Swagger, Elements is a rendering option in Swagger Portal, Prism (mocking + validation) is going into "Swagger Explore", and a Stoplight visual editor is "Coming soon" to Swagger. **verified** [S11]
- **Studio Desktop**: effectively end-of-life. Stoplight staff on the SmartBear forum, 2023-08-16: "supporting Studio Desktop long term is not currently part of Stoplight's plans" (users steered to Studio Web). **verified** [S12]. Last tag on stoplightio/studio is `v2.10.0-stable.9587…` whose commit is dated **2022-09-20**. **verified** [ls-remote + shallow fetch]. Forum users (2024-01-30 and ~early 2026) note no new Studio releases and an outdated bundled Spectral; no official reply. **verified** [S13][S14]
- **Hosted Stoplight platform**: still sold. Plans (per stoplight.io/compare-all-plans; fetch had no retrieval date, so treat as possibly stale): Free (1 user, 1 project), Basic $52/mo ($41 annual) for 3 users, Startup $137/mo ($105) for 8 users, Pro Team $423/mo ($338) for 15 users, extra users $10–25; Enterprise custom. **verified, date uncertain** [S15]. A 2025-10-30 dev.to post (promotional for a competitor) says customers are being pushed to SmartBear's API Hub at renewal. **reported (weak)** [S16]
- **Licences**: Prism Apache-2.0 (5.1k stars, read via cache 2026-12-08); Elements Apache-2.0 (2.5k stars, read via cache 2026-11-27); Spectral Apache-2.0 (3.3k stars, read via cache 2026-11-10). **verified** [S17][S18][S19]. Studio Desktop was free, closed-source. **guess** (from memory, not re-checked)
- **Activity**: open-source parts still maintained under SmartBear: Prism latest tag v5.16.0 (2026-07-17), HEAD 2026-12-14; Spectral HEAD 2026-12-16; Elements HEAD 2026-11-19, package version 9.0.30 (published via npm, git tags stale). **verified** [clones]
- **Stack**: Studio Desktop was Electron. **guess** (not re-verified). Elements = React/Web Components. **verified** [S18]
- **Standout / taglines**: Prism: "Turn any OpenAPI2/3 and Postman Collection file into an API server with mocking, transformations and validations." Elements: "Build beautiful, interactive API Docs with embeddable React or Web Components, powered by OpenAPI and Markdown." **verified** [S17][S18]
- **Response validation**: **yes, via Prism's validation proxy** (`prism proxy spec.yaml https://upstream`) which checks traffic against the OpenAPI document ("Contract Testing for API consumers and developers"). **verified** [S17 + README in clone]. This is the most direct "validate responses against OpenAPI" tool in group D.
- **Concurrency/race testing**: none found. **not found**
- **Known weakness**: Desktop Studio abandoned; git-local workflow users complained Studio Web forces commit-per-change and is slow (~20 s commits reported by a user, 2024-02-01). **verified (user reports)** [S12]

## 3. RapidAPI for Mac (formerly Paw)

- **History**: Paw (native macOS client, first released 2013 per MacG) acquired by RapidAPI, announced 2021-02-10. **reported** [S20][S21]. Renamed RapidAPI with v4.0 in Nov 2022, made free for individuals, Paw buyers since July 2022 refunded, teams >5 users $10/user/month. **reported** [S22] (ifun.de, 2022-11-16)
- **Owner now**: Nokia acquired Rapid (RapidAPI) "technology assets ... and its R&D unit" — TechCrunch 2024-11-13; price undisclosed (speculation ~$100M; Rapid was valued $1B in 2022). TechCrunch does not mention Paw specifically. **reported** [S23]. paw.cloud footer: "© 2026 RapidAPI for Teams". **verified** [S24]
- **Status (key finding)**: MacGeneration, 2026-09-16, reports Nokia "quietly announced" on the official site that RapidAPI for Mac is abandoned; app still runs on macOS 27 but macOS 27 is not officially supported and no fixes are expected; source cited is a Mastodon post by a developer. **reported** [S25]. The official site (read via cache 2026-12-14) shows a "PAW macOS Compatibility Notice": continues to operate on currently supported macOS versions, upcoming releases incl. macOS 27 "won't be officially supported"; it does **not** use the word discontinued. **verified** [S26]. Latest update page found: 4.2.6, 2024-10-09 (could not confirm it is the latest). **verified, incomplete** [S27]. Conclusion: maintenance-only/abandoned in practice since late 2024. **guess (well-supported)**
- **Licence / price**: proprietary; "free for personal and professional use"; team plans monthly/yearly, no figures shown. **verified** [S28]
- **Stack**: native macOS (Cocoa). **reported** (MacG calls it a lightweight native app vs Postman) [S25]
- **Storage**: local `.paw` documents + optional team cloud sync. **guess** (not re-verified)
- **Headline**: "The most advanced API tool for Mac." **verified** [S26]
- **Stars/releases**: closed source, no GitHub repo. Response schema validation / concurrency: not found.
- **Lesson**: an acquired, free-for-individuals native client was quietly left to rot after the parent changed hands; users got no direct notice (per MacG). Strong argument for open formats/export.

## 4. Firecamp

- **What**: "Open Source Postman Alternative" (README), multi-protocol (REST, GraphQL, WebSocket, Socket.IO), web app + desktop builds; site meta tagline "Firecamp, The API Campsite for Developers." **verified** [S30][S31]
- **Who**: Firecamp (Nishchit Dhanani is the main committer). **verified** [clone log]
- **Licence**: AGPL-3.0. **verified** [S32]
- **Stars**: 2.6k (read via cache 2026-12-10). **verified** [S32]
- **Releases**: tags v3.2.3 (commit 2023-10-20) and v3.3.0-beta.3 (commit 2024-01-23; commit message "v3.3.0-beta.3 released" 2024-03-04). No later release. **verified** [ls-remote/clone]
- **Activity**: last substantive commits 2024-07-30 ("feat: vault changes"). Only commit since: 2026-03-04 "restarting soon", which merely removed the commit-activity badge from the README. **verified** [clone]. Roadmap items (self-hosting, CLI/CI, test runner, docs publishing) never shipped. **verified** [S30]
- **Verdict**: dormant/abandoned for ~2.5 years with an unfulfilled "restarting soon" signal. **guess (well-supported)**
- **Stack/storage**: React/TypeScript web app with cloud workspace collaboration; desktop builds. Storage details not found. **guess** for stack.
- **Validation/concurrency**: not found.

## 5. Restfox

- **What**: "Offline-First Minimalistic HTTP & Socket Testing Client for the Web & Desktop". Web app (restfox.dev, PWA), desktop, Docker self-host; HTTP, WebSocket, GraphQL, gRPC (docs/grpc.md), plugins (JS). **verified** [S33][clone]
- **Who**: GitHub user flawiddsouza (repo owner; appears to be essentially a solo-maintained project with community PRs). **verified (owner) / guess (solo)** [S33]
- **Licence**: MIT. **verified** [S33]
- **Price**: free. **verified** (no paid tier found)
- **Stack**: Vue UI; desktop = **Electron** (packages/electron, electron ^44.4.3 at v0.42.0); an optional Tauri package also exists in the repo. **verified** [clone]
- **Storage**: browser/default workspaces in **IndexedDB via Dexie**; desktop supports **file-system workspaces** (`_type === 'file'`) watched with chokidar, with `.env` support → git-friendly. **verified** (source) [clone]
- **Import**: Postman, Insomnia, OpenAPI (file or URL) etc. **verified** [clone ImportModal.vue]
- **Standout**: tiny, fast, works fully in a browser tab or self-hosted, no account at all.
- **Weakness**: one-person project; no response schema validation found (no ajv/jsonschema in UI source); limited team features. **verified (absence in source) / guess (bus factor)**
- **Stars / release**: 2.8k stars, 148 forks (read via cache 2026-12-01) [S33]; latest tag v0.42.0, commit dated 2026-10-29; HEAD commit 2026-12-05. **verified**
- **Concurrency**: Collection Runner has Iterations and "Delay between requests (ms)" — appears sequential; no parallel option found. **verified (UI fields) / guess (sequential)**

## 6. Newcomer / notable scan (not in the excluded list)

- **ApiArk** (berbicanes/apiark): "Privacy-first API platform built with Tauri v2. No login, no cloud, ~60 MB RAM." MIT, 1.3k stars (read via cache 2026-10-29), requests stored as YAML files in directories (git-diffable), Spectral linting in an OpenAPI editor, assertions, iterations/data-driven runner, mock servers. Latest tag v0.4.6 (2026-03-25). No OpenAPI response validation or load testing stated. **verified** [S40][ls-remote]. Positioning is explicitly anti-Electron memory.
- **kulala.nvim**: Neovim client using the JetBrains `.http` format, HTTP/GraphQL/gRPC/WebSocket, assertions, OpenAPI explorer, MIT; latest tag v8.2.0 (2026-12-17). The fetched page showed only 37 stars, which looks wrong for this project; treat that count as unreliable. **verified (features), star count doubtful** [S41]
- **httpYac** (.http files, CLI + VS Code): latest tag 6.16.7 (2025-03-30) — slowing. **verified** [ls-remote]
- **Insomnium** (no-login fork of Insomnia 8): repo HEAD 2026-11-04 with commit message "insominum.zip"; maintenance unclear. **verified (commit) / guess (status)**
- Other names surfacing in 2025–2026 lists/Show HN: Vayu, Clinic, NativeRest, Cartero, API Dash, Yaade, Milkman, Pororoca, Echolon. Not researched further. **reported** [S42][S43]
- **Requestly** licence note: repo LICENSE now "Copyright (c) 2025-present BrowserStack Inc.", AGPLv3 with an `ee/` directory under a separate licence (open-core). **verified** [clone, HEAD 2026-12-10]

---

## 7. Pricing and licence lessons

### 7.1 Insomnia 8.0 forced account (2023) and reversal
- Insomnia 8.0 (Sept 2023) required an account; issue **Kong/insomnia#6577** titled "enshittification / needing an account" ("I would like to be able to use insomnia without an account"). **verified** [S50]. HN "Insomnia REST client now requires an account", 2023-09-27, 180 points, 157 comments. **verified** [S51]
- Kong announcement **Discussion #6626** (2023-10-03, maintainer subnetmarco): local-only projects return in 8.3 as "Local Vault"; an account still required for Local Vault, but Scratch Pad usable without one. Reactions on the post: 👎 181 vs 👍 8. 8.3 shipped local projects (update 2023-10-16); three storage modes: Cloud Sync (E2EE), Local Vault, Git Sync. Maintainer said the account requirement stays except Scratch Pad. **verified** [S52]
- Follow-up complaint **Discussion #7362** (2024-05-02) "Remove Forced Login to Access APIs to Unrelated Server"; maintainer reply 2024-05-07: app runs offline once a session is valid; 30-day session limit resets on reconnect. **verified** [S53]
- **Insomnia 2025–2026 state**: very active — 13.1.0 (2026-07-24) git-sync projects anywhere on disk; 13.4.0 (2026-10-29) visual git diff; 13.5.0 (2026-11-25) local encryption of sensitive fields, OpenAPI 3.1/3.2. **verified** [S54]. Pricing: Essentials $0 (unlimited local + cloud projects, Git Sync free for up to 3 users, Scratch Pad "free forever"), Pro $12/user/mo, Enterprise $45/user/mo (self-serve up to 50). **verified** [S55]
- Lesson: the account requirement cost enormous goodwill and was only partially reversed; "local" still meant "log in, then store locally". Git storage became the main collaboration path.

### 7.2 Postman
- **2023**: CEO Abhinav Asthana's post (2023-05-14) announced a "lightweight API client" (v10.14) and sunset of offline **Scratch Pad**: unavailable for new downloads from 2023-05-15, removed from the 2023-09-15 release; "You must migrate your data to a Postman account". **verified** [S56]. Community thread "Losing Users after sunsetting Scratch Pad" (2023-09-29): user says company policy forbids storing data on third-party servers; Postman reply (2023-10-02): lightweight client works offline but collections/environments need sign-in. **verified** [S57]
- **March 2026 plan change**: Postman docs: "Postman plan offerings changed in March 2026." New lineup Free / Solo / Team / Enterprise; Team replaces Basic; previously Free could invite up to three users; now "the Free plan is limited to one user and can't create a team". Legacy plans keep terms until renewal. **verified** [S58]
- **Current pricing page** (read via cache 2026-12-17): Free $0, 1 user, 100 AI credits, 25 Flows credits/mo, monitoring 1,000 requests/mo, 10,000 Postman API calls/mo, 1-day collection recovery, up to 5 integrations; Solo $9/mo billed annually (1 user, 400 AI credits); Team $19/user/mo billed annually; Enterprise contact sales; monthly billing toggle "Save up to 25%" but monthly prices not shown. **verified** [S59]
- Old prices (Basic $14/user/mo, Professional $29/user/mo, Enterprise $49 annual) and effective date 2026-03-01: **reported** by Apidog (a competitor), 2026-09-08 [S60]
- **Oct–Nov 2026 trust incident**: GitHub issue postmanlabs/postman-app-support#14370 (opened 2026-10-25): "[SEVERE] Desktop auto-installs Codex/Claude plugins; installer attempts to trust its own startup hook", 387 reactions on the post (read via cache 2026-11-04). **verified** [S61]. HN thread "Postman silently auto-installs AI plugins and attempts to share all API data": 1,533 points, 500 comments. **verified** [S62]. RuntimeWire: desktop 12.33.4 on macOS; Postman's head of product (2026-11-03) said opt-in will be made clearer; no timeline. **reported** [S63]

### 7.3 Thunder Client (correction to brief: the paywall was **2023**, not 2024)
- Release **v2.7.0 "Announcing Subscription Plans"**: business use requires a subscription; "Businesses have until August 18th, 2023 to purchase a subscription"; prices then Startup $5/$3, Business $10/$7, Enterprise $16 per user/month (monthly/yearly). **verified (release-notes mirror)** [S64]
- Git Sync behind subscription from 2023-08-18: stated by the author Ranga Vadhineni on Stack Overflow; user comment 2023-08-25 objecting. **verified (thread)** [S65]. Apidog (2026-04-22) also dates it "during 2023", without a primary citation. **reported** [S66]. I found no separate 2024 git-sync change; possibly the brief conflates later free-tier limits. **guess**
- **Current pricing**: Free $0 (50 requests per collection, 50 local runner runs/user/month, no scripting/global envs, commercial use allowed); Starter $3, Business $7, Enterprise $16 per user/month billed annually; Git Sync only on paid plans. **verified** [S67]. Licence: proprietary EULA (Thunder Client Limited). **verified** [clone LICENSE.txt]. Latest release v3.1.0 ("27 Oct", year not shown; presumably 2026). **verified/guess on year** [S68]

### 7.4 Bruno
- Promise (README at HEAD 2026-12-17): "Bruno is offline-only. There are no plans to add cloud-sync to Bruno, ever." Core licence MIT. **verified** [S70]
- Long-term-vision **Discussion #269** (2023-10-01, creator Anoop): "We don't want to add/support cloud sync"; "Everything that has been free and opensource will continue to be free and opensource"; Golden Edition (closed-source modules) proposed at $12/year (2023-10-08 update). Reactions ❤️ 241, 👍 213. Nov 2024 comment: Golden Edition no longer sold. **verified** [S71]
- **2024-12-09 blog "Bruno update"**: Golden Edition retired; two annual subscriptions Pro $6/mo ($72/yr) and Ultimate $11/mo ($132/yr); existing Golden licences keep perpetual features and two years of updates; gRPC, WebSocket, Global Environments moved to open source. **verified** [S72]
- **Current pricing** (read via cache 2026-12-17): Open Source $0 (HTTP/REST/GraphQL/gRPC, unlimited runner, 2 workspaces, public git providers only, OpenAPI import + 5 OpenAPI syncs/month); Pro $6, Ultimate $11, Enterprise $18 per user/month, billed annually only. Advanced git ops (push, branching, merge conflicts), data-driven testing, reports are paid. **verified** [S73]
- Lesson: "no cloud ever" has held, but the line moved from a one-time/perpetual "Golden" licence to per-seat annual subscriptions, and git UI features became the paywall. HN commenters in Nov 2026 already say "Bruno is going the same paid route as Postman" (user boobsbr). **verified (comment)** [S62]

### 7.5 Other licence/ownership changes
- **RapidAPI for Mac (Paw)**: closed-source app, owner chain Paw → RapidAPI (2021) → Nokia (2024); now unsupported on macOS 27 (2026). See §3.
- **Stoplight Studio Desktop**: free desktop app dropped after SmartBear deal (2023); OSS libraries kept. See §2.
- **Requestly**: now copyright BrowserStack Inc. (2025-present), AGPLv3 + `ee/` commercial directory. See §6.
- **Firecamp**: AGPL project gone dormant. See §4.
- Postman closed source throughout; Newman and collection schema remain open (Scalar compare page). **verified (vendor claim)** [S4]

---

## 8. What users say they expect now (from real threads)

Threads read:
1. HN "Insomnia REST client now requires an account" (2023-09-27; 180 pts, 157 comments) [S51]
2. GitHub Kong/insomnia Discussion #6626 (2023-10-03; 👎 181) [S52]
3. GitHub Kong/insomnia Discussion #7362 (2024-05-02) [S53]
4. Postman Community "Losing Users after sunsetting Scratch Pad" (2023-09-29) [S57]
5. HN "Bruno: Fast and Git-friendly open-source API client" (2024-03-09; 1,538 pts, 400 comments) [S74]
6. GitHub usebruno/bruno Discussion #269 (2023-10-01) [S71]
7. GitHub postmanlabs/postman-app-support#14370 (2026-10-25) [S61]
8. HN "Postman silently auto-installs AI plugins..." (Oct/Nov 2026; 1,533 pts, 500 comments) [S62] and a sub-thread comment page [S75]
9. Stack Overflow "Thunder Client subscription git sync capability" (2023) [S65]
10. SmartBear forum "Will Stoplight Studio continue to be updated?" (2023-08-15) [S12]
(HN "Ask HN: What's the Best Postman Alternative?" [S76] could not be read: fetch service rate limit, twice.)

Recurring themes:
- **No forced login / account**: the single most common trigger for switching. "Lately Postman suddenly required creating an account to their cloud." (Piisamirotta, [S74]); Insomnia users locked out "after the update" (RamblingCTO, [S51]); "for no reason" login to test local servers ([S53]); "I switched to Bruno when payment started requiring login" (tisdadd, [S62]).
- **Offline / local-first and data residency**: company policy forbids third-party storage ([S57]); "the simple ability to run everything offline without login" (hackernoteng, [S74]); "Bruno is a serviceable replacement that is local first" (tastyfreeze, [S75]).
- **Git-friendly, human-readable files**: Stoplight users preferred Desktop for local commits ([S12]); Bruno praised for "simple, human-readable text files" (hn_throwaway_99, [S74]) and "saves in human readable formats" (ehnto, [S62]); git sync is exactly where Thunder Client, Insomnia (>3 users) and Bruno (advanced ops) put the paywall.
- **Pricing per seat / fear of rug-pull**: repeated "cycle" of VC-funded tools getting worse (markcollin, [S51]); "the existence of a Pricing page tells me it's just a matter of time" (Waterluvian, [S75]); Bruno's own users wary of the Golden Edition and later subscriptions ([S74], [S62]); Thunder Client users objected to a free feature becoming paid ([S65]).
- **Trust and consent (new in 2026)**: silent behaviour (auto-installed AI plugins/hooks) is treated as a severe breach: "Silently installing hooks into your other tools... is not at all reasonable." (jodrellblank, [S62]).
- **Speed / memory of Electron**: present but secondary; e.g. "Discord the Electron app uses 1.2 GB of RAM" (Shorel, [S74]); newcomers market RAM directly (ApiArk "~60 MB RAM", Tauri) [S40]; MacG laments Postman is no longer a lightweight native app [S25].

---

## 9. Sources (accessed 2026-12-17; source dates in brackets where known)

- [S1] https://github.com/scalar/scalar (read via cache 2026-10-21); [S1-clone] shallow clone (lab clone) scalar, HEAD 2026-12-17
- [S2] https://scalar.com/pricing (cache 2026-12-16)
- [S3] https://scalar.com/products/api-client
- [S4] https://scalar.com/resources/compare/postman (vendor-authored)
- [S5] https://scalar.com/changelog/api-client (entries to 2026-12-16)
- [S10] https://smartbear.com/blog/smartbears-api-development-hub-with-stoplight/ [2023-08-22]
- [S11] https://smartbear.com/blog/elevating-api-development-with-stoplight/ [2024-04-17]
- [S12] https://community.smartbear.com/discussions/stoplight/will-stoplight-studio-continue-to-be-updated/263631 [2023-08-15 → 2024-02-01]
- [S13] https://community.smartbear.com/discussions/stoplight/is-stoplight-studio-support-officially-stopped/263628 [2024-01-30]
- [S14] https://community.smartbear.com/discussions/stoplight/stoplight-studio-and-arazzo/276497 [~early 2026, "11 months ago"]
- [S15] https://stoplight.io/compare-all-plans (retrieval date unknown); https://stoplight.io/pricing
- [S16] https://dev.to/arobakid/how-to-migrate-from-stoplight-a-complete-guide-to-better-api-documentation-alternatives-in-2025-202i [2025-10-30, promotional]
- [S17] https://github.com/stoplightio/prism (cache 2026-12-08)
- [S18] https://github.com/stoplightio/elements (cache 2026-11-27)
- [S19] https://github.com/stoplightio/spectral (cache 2026-11-10)
- [S20] https://venturebeat.com/2021/02/10/rapidapi-acquires-paw-to-help-developers-build-test-and-manage-all-their-apis/ [2021-02-10] (search result, not opened)
- [S21] https://devops.com/rapidapi-acquires-leading-api-design-solution-paw-extends-next-generation-platform-across-the-api-development-lifecycle/ (search result, not opened)
- [S22] https://www.ifun.de/aus-paw-wird-rapidapi-fuer-privatanwender-jetzt-kostenlos-198660/ [2022-11-16]
- [S23] https://techcrunch.com/2024/11/13/nokia-acquires-rapid-the-api-company-once-valued-at-1b/ [2024-11-13]
- [S24] https://paw.cloud/client
- [S25] https://www.macg.co/logiciels/2026/09/nokia-annonce-labandon-immediat-de-rapidapi-pour-mac-ex-paw-311089 [2026-09-16]
- [S26] https://paw.cloud/ (cache 2026-12-14)
- [S27] https://paw.cloud/updates/4.2.6 [2024-10-09]
- [S28] https://www.paw.cloud/pricing
- [S30] https://raw.githubusercontent.com/firecamp-dev/firecamp/main/README.md; clone (lab clone) firecamp
- [S31] https://firecamp.dev
- [S32] https://github.com/firecamp-dev/firecamp (cache 2026-12-10)
- [S33] https://github.com/flawiddsouza/Restfox (cache 2026-12-01); clone (lab clone) Restfox
- [S40] https://github.com/berbicanes/apiark (cache 2026-10-29)
- [S41] https://github.com/mistweaverco/kulala.nvim (cache 2026-10-23)
- [S42] https://dev.to/apilover/20-best-open-source-api-clients-postman-alternatives-for-2026-51mc (undated)
- [S43] HN search results: https://news.ycombinator.com/item?id=46764598 (Vayu), https://news.ycombinator.com/item?id=44997865 (Clinic), https://news.ycombinator.com/item?id=44318335 (NativeRest) — titles only, not opened
- [S50] https://github.com/Kong/insomnia/issues/6577 [Sept 2023]
- [S51] https://news.ycombinator.com/item?id=37680126 [2023-09-27]
- [S52] https://github.com/Kong/insomnia/discussions/6626 [2023-10-03]
- [S53] https://github.com/Kong/insomnia/discussions/7362 [2024-05-02]
- [S54] https://insomnia.rest/changelog (cache 2026-12-17)
- [S55] https://insomnia.rest/pricing
- [S56] https://blog.postman.com/announcing-new-lightweight-postman-api-client/ [2023-05-14]
- [S57] https://community.postman.com/t/losing-users-after-sunsetting-scratch-pad/52618 [2023-09-29]
- [S58] https://learning.postman.com/docs/billing/about-plans (cache 2026-12-17)
- [S59] https://www.postman.com/pricing/ (cache 2026-12-17)
- [S60] https://apidog.com/blog/postman-old-pricing-vs-new-pricing [2026-09-08, competitor]
- [S61] https://github.com/postmanlabs/postman-app-support/issues/14370 [2026-10-25]
- [S62] https://news.ycombinator.com/item?id=50354960 [~2026-11]
- [S63] https://runtimewire.com/article/postmans-head-of-product-says-it-will-make-ai-agent-plugin-o-7933b7 [2026-11-03]
- [S64] https://newreleases.io/project/github/rangav/thunder-client-support/release/v2.7.0 [2023]
- [S65] https://kiwix.lema.org/stackoverflow.com_en_all_2023-11/questions/76698804/thunder-client-subscription-git-sync-capability [2023, mirror of Stack Overflow]
- [S66] https://apidog.com/blog/thunder-client-pro-paywall-alternatives/ [2026-04-22, competitor]
- [S67] https://www.thunderclient.com/pricing
- [S68] https://www.github.com/thunderclient/thunder-client-support/releases (cache 2026-10-28)
- [S70] Bruno readme.md at HEAD 2026-12-17 (clone (lab clone) bruno; https://github.com/usebruno/bruno)
- [S71] https://github.com/usebruno/bruno/discussions/269 [2023-10-01]
- [S72] https://blog.usebruno.com/bruno-update [2024-12-09]
- [S73] https://usebruno.com/pricing (cache 2026-12-17)
- [S74] https://news.ycombinator.com/item?id=39653718 [2024-03-09]
- [S75] https://news.ycombinator.com/item?id=50355212 [~2026-11]
- [S76] https://news.ycombinator.com/item?id=41648918 (not read: fetch rate limit)
