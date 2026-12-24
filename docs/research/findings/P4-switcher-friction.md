# P4 Why people leave Postman, and what keeps them in or sends them back

Research date 2026-12-17. Lab: [P4-switcher-friction/](P4-switcher-friction/README.md). Labels: **verified** (I read the source or ran it), **reported** (a source says so, not checked further), **guess** (my judgment). Sources are numbered `[S#]` and listed at the end.

## Answer in five lines

1. People leave Postman over terms, not features: forced sign-in (2023), the Free plan cut to one user (March 2026), cloud-only storage that failed in the October 2025 outage, secret leaks and unwanted plugins. **verified** [S1–S19]
2. They stay or drift back for what doesn't move with them: the team standard, scripts, network quirks (certificates, cookies, proxies) and habits. Only one public post says "switched back to Postman"; most go on to another tool. **verified** [S20–S35]
3. Import is where trust is won. Bruno's converter kept every case of my 25-case test collection; Postboy's "What changes" report is the most honest of the five, but four things still change without a line in it. **verified** (lab)
4. The best first-run evidence favours one obvious action (import) and help at the moment of need over tours; short checklists are finished, long tours are not. **verified** [S41–S49]
5. Recommendation: close the four silent import gaps, add Postman's tab keys on desktop, and run the one-hour cold test below with every new switcher. **guess**, cheapest tests listed.

## What I found

### 1. Why people leave Postman (2024–2026)

| When | What changed | Evidence |
|---|---|---|
| 2023-05-14 → 2023-09-15 | Scratch Pad removed (gone from v10.18); collections and environments need a signed-in account | [S1][S2]; "losing users" thread [S3] **verified** |
| 2024-05-01 | Free for teams of three or fewer; 25 collection runs per user per month | [S4] **verified** |
| 2026-03-01 | New plans; Free is one user, a multi-member Free team becomes read-only; Team $19 per user per month, billed yearly | [S5][S6][S7][S8] **verified** |
| 2025-10-20 | AWS outage took Postman down for about 15 hours; Postman then promised local files and native git (beta) | [S9][S10]; a user lost collections and moved to Bruno [S11] **verified** |
| 2026-03-02 | Postman 12 import broke for some ("blocking my team") | [S12] **verified** |
| 2024–2026 | Public workspaces leaking live credentials: 1,689 live secrets [S17], 30,000+ workspaces [S18], secret-typed values still in API JSON [S19] | **verified** |
| 2026-04 → 2026-11 | Slowness ("Awful performance") [S13]; 12.33.4 auto-installed coding-agent plugins (GitHub issue, 273 👍; one unreproduced macOS report per The New Stack) [S14][S15][S16] | **verified** |

Insomnia's forced login in 2023 shows the same pattern; Kong apologised and brought back local storage within weeks [S20][S21][S22]. Bruno, the main beneficiary, grew from about 250k to 600k monthly users in 2025 and names Postman as its most common source [S24]. **verified**

### 2. What makes people come back, or stay

My tally of distinct posts naming a reason, from about 40 threads, issues and write-ups [S20–S35, S61–S65]. Not a survey. **verified** that each post says it; the ranking is mine.

| # | Reason | Posts | Example |
|--:|---|--:|---|
| 1 | The team still uses Postman; collections are shared there | 8 | [S28][S29][S30] |
| 2 | Scripts (`pm.test`, pre-request) don't carry over | 7 | [S27][S30][S35] |
| 3 | The new tool changed its own terms (pricing, accounts) | 7 | Insomnia login [S21], Bruno pricing [S26][S29] |
| 4 | Network behaviour: self-signed certs, cookies, proxy, header case | 6 | Bruno #211, #3534, #4949, #224, #2012 [S33] |
| 5 | Familiar UX: history, tabs, beautify | 6 | Insomnia #6805, the one explicit "switched back" [S32]; Yaak's top requests are tabs (66), scripting (64), history (47) [S34] |
| 6 | The alternative was buggy | 5 | [S27][S28]; Bruno #2249 [S33] |
| 7 | Import or environment fidelity | 5 | [S35]; Bruno #1761 [S33] |
| 8 | Platform features: mocks, docs, monitors | 4 | [S28] |
| 9 | Other protocols | 4 | [S27] |
| 10 | Auth parity, or runner and CI | 3 each | Bruno #1704, #2730 [S33] |

Postboy's own owner went back to Postman once, for file uploads (`docs/product/users.md`, 2026-11-29), and a v2.1 export failed to import until 2026-12-06 (`feedback.md`). **verified**

### 3. Import quality

One synthetic collection (25 cases: 3-level folders, every auth type, scripts at three levels, examples, dynamic variables, secrets; valid per Postman's own SDK) put through each importer. Detail in the lab.

| Tool | How tested | Scripts | Losses found | How the user is told |
|---|---|---|---|---|
| Bruno 0.26.0 | run | Translated `pm.`→`bru.`, 16 uses, 0 left over | none | Converter returns untranslated lines (none here); how the app shows them not checked |
| Insomnia | source traced | Kept, `pm.` renamed only | binary body, a disabled env value; disabled collection value turned on; OAuth2 client setting from the wrong field; secrets unmarked | First error only |
| Hoppscotch | source traced | Dropped unless experimental switch | Digest → inherit, so it sends the collection's Bearer token; OAuth2 forced to Auth Code; file row becomes empty text; binary dropped; `}}` in JSON bodies rewritten | Count summary; counts request scripts only |
| Yaak | source traced; docs | Dropped (docs say so) | Examples; OAuth2 header setting likely lost; disabled value turned on; secrets unmarked | Docs page only |
| Apidog | docs only (closed source) | Not stated | Not testable | Not stated [S38] |
| **Postboy** | run (planner) | Dropped; token lines become Extractions rules | **Dynamic `{{$guid}}`, `{{$isoTimestamp}}` become empty variables; two disabled variables left out; binary keeps the file name only; `baseUrl` renamed `apiHost`** | **"What changes" preview, 20 lines, before import** |

Postboy is the only one that shows a per-request list before importing, and it masks example credentials and keeps secrets as personal overrides. The four gaps in bold are not in that list. The dynamic-variable one bites at the first Send of any "create" request: the header goes out empty, and the amber note appears only after the send (`EmptyVariablesNote.tsx`). **verified** (lab, `importPostman.ts:1625`, `:2447`)

### 4. First-run patterns that people finish

| Pattern | Evidence | Postboy today |
|---|---|---|
| Up-front tutorial or tour | Mobile tutorials didn't raise task success (91% vs 94%) [S42]; tutorials help only complex games [S45]; NN/g prefers contextual help [S41] | None, rightly **verified** |
| Short checklist or tour | 3-step tours 72% completed, 7+ steps 16%; self-started tours finish more (vendor data) [S48] | None **reported** |
| Empty state with one action | Empty states should teach and offer the next step [S43] | Empty project: New endpoint, Import, New workflow **verified** |
| Help inside the task | People skip manuals and start doing [S44]; stencil tutorials 26% faster [S46]; VS Code walkthroughs [S49] | Coming from Postman word map, `?` shortcut list with an In Postman column **verified** |
| Shortcut hints | Showing the key on use raised hotkey use from 28.9% to 66–73% [S47] | Shortcut list only; no hint on mouse use **verified** |
| What's new panel | No study found | Planned (backlog) |

### 5. Time to first success, without analytics

No published benchmark for API clients exists that I could find. Postman's own number for a first call to a public API went from 17 to 10 minutes after workspace changes (vendor) [S50]. **reported**. My target: a switcher with their export in hand gets a working response in **5 minutes**, 10 if they must export first; over 15 minutes or any help is a fail. **guess**

Cheap testing: five users find about 85% of problems in Nielsen's model [S51], but real runs range 55–99% [S52], so small rounds repeated beat one big one. Use Krug's free think-aloud script [S53], write tasks as goals not instructions [S55], and ask the 7-point Single Ease Question after each task (average about 5.3–5.6) [S54]. **verified**

### 6. Postman habits to audit

Full table: [postman-habits-audit.md](P4-switcher-friction/postman-habits-audit.md). Same as Postman: Ctrl+Enter, Ctrl+S, Ctrl+K, Ctrl+L, Ctrl+O, Ctrl+1–9, preview tabs, unsaved dot, `{{x}}`, Send position, Save as Example. Different or missing: **Ctrl+W does nothing on desktop** (`electron/main.js:78`), no Ctrl+T, Ctrl+Shift+T, Ctrl+Tab or Ctrl+Alt+C, beautify is Ctrl+Shift+F, no console, no dynamic variables, no cookie jar. **verified** [S56–S60]

### 7. Team switching

| Need | Evidence |
|---|---|
| Import keeps folders and auth | [S61][S62][S63][S65] |
| A plan for secrets (not in exports, re-entered) | [S61][S65] |
| A report of scripts to rewrite | [S62][S63] |
| Run both tools in parallel for about two weeks, keep Postman exports 30 days | [S61][S64] |
| One champion, then peers | Tools spread through peer recommendation [S67]; Thoughtworks moved Bruno to Adopt [S66] |

Role mapping and formal training were rarely mentioned. **verified** (counts are mine). Postboy's case is small: about two coworkers, inside one company, still keeping Postman set up beside it (`users.md`).

## Ten biggest switching risks, mapped to Postboy

| # | Risk | Postboy has | Postboy lacks |
|--:|---|---|---|
| 1 | A "create" request fails at first Send because `{{$guid}}`-style values are empty | Amber note after Send | Dynamic variables (backlog P2); a "What changes" line |
| 2 | Scripts beyond token-saving are gone | Report lines; token lines → Extractions | Turning simple `pm.test` status and JSON checks into Checks |
| 3 | Something changes on import without a line | 20-line report | Lines for disabled variables, binary path, `baseUrl` rename, dynamic variables |
| 4 | Coworkers keep sharing in Postman | Shared projects, roles, Export to Postman | A short team switch guide (parallel run, secrets) |
| 5 | Postman keys do nothing | Most keys match; `?` list | Ctrl+W, Ctrl+T, Ctrl+Shift+T, Ctrl+Tab on desktop |
| 6 | First request hits the wrong host or no token | First non-production environment picked; collection auth → Default Auth; Login Token Automation | Nothing found |
| 7 | Can't see what was actually sent | History rows, Copy bug report | A console view |
| 8 | Secrets leak or vanish | Secrets → personal overrides, examples masked | Nothing found |
| 9 | Exporting from Postman 12 is itself hard | v2.0 and v2.1 import | Steps for exporting from Postman 12 in the import dialog |
| 10 | Network parity (cookies, certificates, proxy) | Desktop sends directly | Cookie jar, client certs (hard limits) |

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|---|---|---|---|---|
| A. Report the four silent gaps | Honest import, no surprises | S | None | None |
| B. Postboy's four dynamic variables (backlog) | Create requests work after import | M | Users expect Postman's full list | None |
| C. Postman tab keys on desktop | Muscle memory works | S | Browsers keep these keys, so web differs | None |
| D. Simple `pm.test` → Checks | Fewer rewrites | M | Wrong translation | None, if nothing runs as script |
| E. One-hour cold test per switcher | Real evidence | 1 h each | Few people | None |
| F. Script engine, cookie jar, client certs | Parity | L | Scope | `00-context.md` hard limits |

## Recommendation and the cheapest test to prove it

Do **E first**, then **A** and **C**, then **B**. **guess**, ranked by cost and risk 1, 3 and 5.

- **E:** hand a coworker their own Postman export and the checklist below. Proven if time to first success is 5 minutes or less with no help.
- **A:** import `fixtures/orders.postman_collection.json` and check the report names all four gaps.
- **C:** on desktop, Ctrl+W closes the tab and Ctrl+Shift+T reopens it.
- **B:** import the fixture, Send Create order twice; `Idempotency-Key` differs.

### One-hour first-use test checklist

| Min | Step | Record |
|--:|---|---|
| 0–5 | Consent, think-aloud warm-up (Krug script [S53]). Don't help until 3 minutes stuck | — |
| 5–10 | "Export the collection and environment you used this week." | Time; Postman 12 friction |
| 10–18 | "Bring them into Postboy." Then: "Anything in this list that would stop you?" | Time; which report lines worried them |
| 18–25 | **First success:** "Send the request you used most last week and get the same answer." | **Time to first success**; assists |
| 25–30 | Switch environment and send again | Wrong host? |
| 30–36 | Log in, then call a protected request | Token carried? |
| 36–41 | Create something (a POST that used `{{$guid}}` or similar) | Empty value? |
| 41–45 | Paste a curl, save it into a folder | — |
| 45–48 | Find yesterday's send in History and reopen it | — |
| 48–52 | Close, reopen and switch tabs "the way you normally do" | **Every key that did nothing** |
| 52–60 | SEQ (1–7) per task; "What would make you open Postman today?" | Quotes; each answer is a defect |

## What I could not find out

- A published time-to-first-success number for any API client.
- Counts from Reddit or the Wayback Machine (blocked here), so tallies lean on Hacker News and GitHub.
- How Yaak, Insomnia and Hoppscotch behave in the app: not allowed to run their code here; traced in source only.
- Apidog's script handling, and whether Postman 12 still exports v2.1 JSON by default.
- Primary sources for Postman's full shortcut table; I used Postman's docs plus Postboy's own "In Postman" column.

## Sources (link, date, what it was used for)

All links read 2026-12-17 unless noted.

| # | Link | Date | Used for |
|---|---|---|---|
| S1 | https://blog.postman.com/announcing-new-lightweight-postman-api-client/ | 2023-05-14 | Scratch Pad sunset |
| S2 | https://learning.postman.com/docs/getting-started/basics/using-scratch-pad/ | undated | Gone in v10.18+ |
| S3 | https://community.postman.com/t/losing-users-after-sunsetting-scratch-pad/52618 | 2023-09-29 | Users leaving; sign-in needed |
| S4 | https://blog.postman.com/postman-v11-plans-packaging-updates-2024 | effective 2024-05-01 (now redirects to pricing) | Free ≤3, 25 runs |
| S5 | https://blog.postman.com/new-capabilities-march-2026/ | 2026-01-31 | New plans March 2026 |
| S6 | https://learning.postman.com/docs/billing/about-plans | undated | Free one user |
| S7 | https://learning.postman.com/docs/administration/free-and-solo | undated | Free teams read-only |
| S8 | https://www.postman.com/pricing/ | 2026-12-17 | Team $19 |
| S9 | https://news.ycombinator.com/item?id=45645172 | 2025-10-20 | Outage reaction |
| S10 | https://blog.postman.com/10-20-outage-what-happened-and-whats-next/ | 2025-10-24 | Outage, local files promise |
| S11 | https://community.postman.com/t/how-about-a-fresh-start-aka-postman-just-deleted-all-my-work/85700 | 2025-10-20 | Lost work, moved to Bruno |
| S12 | https://community.postman.com/t/importing-collections-in-v12/88963 | 2026-03-02 | v12 import breakage |
| S13 | https://community.postman.com/t/awful-performance/89854 | 2026-04-13 | Slowness |
| S14 | https://thenewstack.io/postman-plugin-coding-agents/ | 2026-11-03 | Plugin auto-install |
| S15 | https://github.com/postmanlabs/postman-app-support/issues/14370 | 2026-10-25 | Same, 273 👍 |
| S16 | https://news.ycombinator.com/item?id=50354960 | 2026-11 | Same, reaction |
| S17 | https://trufflesecurity.com/blog/postman-carries-lots-of-secrets | 2024-04-25 | 1,689 live secrets |
| S18 | https://www.cloudsek.com/blog/postman-data-leaks-the-hidden-risks-lurking-in-your-workspaces | 2024-12-23 | 30,000+ workspaces |
| S19 | https://mongodb.github.io/kingfisher/blog/2026/04/29/scanning-postman-for-leaked-secrets--including-the-ones-the-ui-hides/ | 2026-04-29 | Secret values in API JSON |
| S20 | https://news.ycombinator.com/item?id=37680126 | 2023-09-27 | Insomnia login reaction |
| S21 | https://github.com/Kong/insomnia/discussions/6626 | 2023-10-03 | Kong apology |
| S22 | https://www.konghq.com/blog/product-releases/insomnia-8-3 | 2023-10-18 | Local projects back |
| S23 | https://konghq.com/blog/product-releases/migrate-to-insomnia-free-collaboration-for-unlimited-users | 2026-02-02 | Insomnia Cloud free |
| S24 | https://blog.usebruno.com/bruno-2025-from-idea-to-daily-driver | 2026-01-04 | Bruno growth, Postman source |
| S25 | https://github.com/usebruno/bruno | read 2026-12-17 | Offline-only promise |
| S26 | https://blog.usebruno.com/bruno-update | 2024-12-09 | Bruno pricing change |
| S27 | https://news.ycombinator.com/item?id=39653718 | 2024-03-09 | Bruno gaps (scripts, bugs, protocols) |
| S28 | https://news.ycombinator.com/item?id=42895108 | 2025-02-01 | Team standard, mocks, bugs |
| S29 | https://news.ycombinator.com/item?id=50362993 | 2026-11 | Team still on Postman; pricing |
| S30 | https://tildes.net/~tech/1qyk/is_there_a_postman_alternative_without_the_bloat | 2025-10-29 | Stays for team; scripts |
| S31 | https://club.ministryoftesting.com/t/postman-free-team-plans-are-going-away-what-postman-alternative-are-qa-teams-using/87088 | 2026-02-09 | QA teams moving |
| S32 | https://github.com/Kong/insomnia/issues/6805 | undated | "Switched back to Postman" |
| S33 | https://github.com/usebruno/bruno/issues/211 , /3534 , /4949 , /224 , /2012 , /2730 , /1704 , /1761 , /2249 | 2023–2025 | Certs, cookies, proxy, header case, CI, auth, env import, regression |
| S34 | https://yaak.app/feedback?sort=top | read 2026-12-17 | Top requests |
| S35 | https://github.com/hoppscotch/hoppscotch/discussions/3267 | 2023-08-20 | Scripts skipped on import |
| S36 | https://yaak.app/docs/migration/postman | undated | Yaak drops scripts, examples |
| S37 | https://docs.hoppscotch.io/documentation/features/importer | undated | Hoppscotch import |
| S38 | https://docs.apidog.com/import-postman-collections-635043m0 | modified 2026-08-31 | Apidog import |
| S39 | https://blog.usebruno.com/postman-to-bruno-migration-guide | 2025-06-04 | Bruno migration, dump import |
| S40 | https://www.npmjs.com/package/@usebruno/converters | 0.26.0 | Converter run in lab |
| S41 | https://www.nngroup.com/articles/onboarding-tutorials/ | 2023-02-12 | Contextual help over tutorials |
| S42 | https://www.nngroup.com/articles/mobile-tutorials/ | 2020-03-08 | 91% vs 94% |
| S43 | https://www.nngroup.com/articles/empty-state-interface-design/ | 2021-09-19 | Empty states |
| S44 | https://www.nngroup.com/articles/paradox-of-the-active-user/ | 1998-10-04 | Users skip manuals |
| S45 | https://grail.cs.washington.edu/projects/game-abtesting/chi2012/ | 2012 | Tutorials help complex games only |
| S46 | https://bibtex.github.io/CHI-2005-KelleherP.html | 2005 | Stencils 26% faster |
| S47 | https://www.dgp.toronto.edu/~ravin/papers/chi2007_learninghotkeys.pdf | 2007 | Hotkey hints |
| S48 | https://www.chameleon.io/blog/mastering-product-tours | 2025-04-10 | Tour completion by length |
| S49 | https://code.visualstudio.com/updates/v1_57 | 2021-05 | Walkthroughs |
| S50 | https://blog.postman.com/improve-your-time-to-first-api-call-by-20x/ | 2023-04-04 | 17 → 10 minutes |
| S51 | https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/ | 2000-03-18 | Five users |
| S52 | https://doi.org/10.3758/BF03195514 | 2003 | 55–99% spread |
| S53 | https://sensible.com/download-files/ | undated | Test script |
| S54 | https://measuringu.com/seq10/ | 2012-10-30 | SEQ average |
| S55 | https://www.nngroup.com/articles/task-scenarios-usability-testing/ | 2014-01-12 | Task wording |
| S56 | https://learning.postman.com/v11/docs/getting-started/basics/navigating-postman | undated | Preview tabs, Ctrl+T |
| S57 | https://learning.postman.com/v11/docs/getting-started/installation/settings | undated | Close prompt, autosave |
| S58 | https://learning.postman.com/v11/docs/use/send-requests/variables/variables and https://learning.postman.com/v11/docs/tests-and-scripts/write-scripts/variables-list | undated | Scopes, dynamic variables |
| S59 | https://learning.postman.com/v11/docs/use/send-requests/response-data/troubleshooting-api-requests | undated | Console, Ctrl+Alt+C |
| S60 | https://learning.postman.com/v11/docs/use/send-requests/create-requests/generate-code-snippets | undated | Code snippets |
| S61 | https://ashwch.com/from-postman-to-bruno-how-ai-changed-our-api-workflow.html | 2025-07-13 | Weekend switch, 30-day fallback |
| S62 | https://inspeerity.com/blog/migrating-postman-collections-bruno-apidog-and-insomnia-compared/ | 2025-09-29 | Tool comparison, script rewrites |
| S63 | https://nearform.com/digital-community/exploring-if-bruno-is-a-viable-alternative-api-testing-tool-to-postman | 2024-07-05 | Folder scripts lost |
| S64 | https://dev.to/bhogeshwar_jadhav_90aef51/postman-just-killed-our-free-workspace-mid-mvp-heres-what-were-doing-about-it-4kb6 | 2026-03-12 | Two-week parallel run |
| S65 | https://blog.nashtechglobal.com/saying-goodbye-to-postman-why-we-switched-to-bruno/ | 2026-07-29 | Secrets re-entered |
| S66 | https://www.thoughtworks.com/radar/tools/bruno | 2024-10 | Adopt |
| S67 | https://www.cs.ubc.ca/labs/edapt/papers/hill2015.pdf | 2015 | Peer tool discovery |
| Repo | `frontend/src/lib/importPostman.ts`, `EmptyVariablesNote.tsx`, `ShortcutsDialog.tsx`, `electron/main.js`, `docs/product/{users,feedback,features}.md`, `docs/backlog.md` at `5f1a302` | 2026-12-17 | Postboy today |
