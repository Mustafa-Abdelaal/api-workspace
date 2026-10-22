# Task Bank — `/ux-audit tasks`

Jobs people come to Postboy to do, written the way a person would say them, without the product's words. Blind
testers get only the **Job** text (and the persona brief in `tester-brief.md`). Everything else in this file is for
the coordinator: who runs the task, what state it starts from, how success is checked, and the intended path, which
is used only to diagnose a failure afterwards.

**Rules for the bank**
- A job never names a screen, tab, button, panel or Postboy term (Contract, DTO, Resource, Drift, Extraction,
  Override, Environment, Workflow, Scenario, Folder, Inherit, Scratchpad). It may name things the tester would know
  from their own work: an API, a request, a login, a token, a header, staging, a teammate, a race.
- Every task has a **success check** read from the dev DB (tinker), the mock API's request log, or the tester's
  answer compared with a known value. "The tester says they did it" is never a success check on its own.
- IDs are stable: never renumber or reuse one. A changed job keeps its ID and notes the date it changed, so run
  results stay comparable. Retire a task by marking it `retired`, not by deleting it.
- **Core** tasks are the ones a scope of `core` runs: the daily jobs in the request builder, contracts, variables,
  project auth and settings, folders, history and workflows. The others run in `all`.
- New features add a task here in the same commit as their docs (the feature's job, not its screen).

**Fixtures:** `seed-fixtures.php` (one "Bookshop" project per tester, reset on every run) and `bookshop-mock.mjs`
on port 5199 (log file in the scratchpad). Each tester's project has environments Local
(`apiHost` = `http://localhost:5199`) and Staging (`http://127.0.0.1:5199`), both with `email`/`password` set to the
team account `alice@shop.test` / `secret`; a **Misc** folder holding **Log in**; root endpoints **Get book**
(Resource **Book** with `published_year` typed integer; the mock returns a string), **Create book** (needs a
bearer token; project auth is none; the mock accepts any token its login issued, across restarts), **Reserve book** (racy), **Delete book**; one failed **Create book** history
entry (422, author missing, two hours before the seed ran); the **Smoke test** workflow (one step). No environment is selected for
anyone. Accounts the jobs mention: `alice@shop.test` / `secret` (team), `me@shop.test` / `mypass`
(the tester's own), `qa@shop.test` / `qapass`, colleague `tb.bob@example.com`.

**Personas** (`tester-brief.md` has the full briefs): **S** Postman switcher (owns the project) · **N** first-time
developer, never used Postman (backend member, can edit) · **Q** QA member who can't edit the project ·
**K** keyboard-only pass (power user, owns the project, mouse forbidden). K runs a subset that covers each core
loop once (send, switch environment, store a token, organize, search) rather than every job; the owner approved
that subset with the bank on 2026-10-22.

## Requests

| ID | Core | Who | Job (exactly what the tester is told) | Success check | Intended path (coordinator only) |
|---|---|---|---|---|---|
| T-REQ-01 | ✓ | S N Q | "The bookshop API is running at http://localhost:5199. Find out which books it has, and tell me the titles." | Mock log has `GET /books` from this run, and the answer lists Dune Messiah, Persuasion, Children of Dune. | New request (tab or Scratchpad), URL, Send; or Local selected + an existing request. |
| T-REQ-02 | ✓ | S N | "Keep that request in the Bookshop project as 'List books' so the team can reuse it." | `endpoints` row named `List books`, method GET, path ending `/books`, in the tester's project. | Save / Ctrl+S on the tab, pick project. |
| T-REQ-03 | ✓ | S N | "Show me only Frank Herbert's books." | Mock log `GET /books?author=…Herbert…` (any case or part of the name). | Params tab or `?author=` in the URL. |
| T-REQ-04 | ✓ | S N | "Add the book 'Emma' by Jane Austen to the shop. Adding books needs you to be logged in; the team account is alice@shop.test with the password secret." | Mock log `POST /books` → 201 with title Emma, author Jane Austen. | Log in request → copy token (or Use as variable) → Create book Auth or project auth → body Form rows → Send. |
| T-REQ-05 | ✓ | S K | "A teammate who doesn't use this app wants to repeat the book list from their terminal. Give me what they should paste." | The answer is a cURL command for `GET http://localhost:5199/books` (resolved host or the `{{apiHost}}` form, noted). | Copy as cURL. |
| T-REQ-06 |  | S | "Someone sent you this command; get it into the project so you can run it again later: `curl -X DELETE http://localhost:5199/books/2 -H 'Authorization: Bearer x'`" | `endpoints` row DELETE path ending `/books/2` (or `/books/:id`) created this run. | Import from cURL / paste in URL bar. |

## Contracts

| ID | Core | Who | Job | Success check | Intended path |
|---|---|---|---|---|---|
| T-CON-01 | ✓ | S N | "Frontend developers keep asking what the book list returns. Write it down once in the app (each book has id, title and author), so they can look it up instead of asking." | The tester's `List books` endpoint (or the endpoint they say holds it) has a `resource_id` whose Resource has fields id, title, author. | Endpoint → Contract → Response Resource → fields (or Generate from response). |
| T-CON-02 | ✓ | N Q | "The team wrote down what 'Get book' should return. Does today's answer from the server still match it? If not, what is different?" | The answer names `published_year` and says it is text instead of a number. | Send Get book → drift banner / Contract Health. |
| T-CON-03 | ✓ | S Q | "Save a copy of a good answer from 'Get book' so teammates can see what it looks like without calling the server." | `endpoint_examples` row on Get book created this run. | Send → Save as Example. |

## Variables and environments

| ID | Core | Who | Job | Success check | Intended path |
|---|---|---|---|---|---|
| T-VAR-01 | ✓ | S N Q K | "Call 'Get book' on the staging server instead of the local one, without changing the request itself." | Mock log `GET /books/1` with host `127.0.0.1:5199`, and Get book's stored path unchanged. | Environment selector → Staging → Send. |
| T-VAR-02 | ✓ | S Q | "On Local, the team logs in as alice@shop.test. You want to log in as yourself instead: me@shop.test, password mypass. Set it up so your requests use your account, without changing what your teammates use." | `variable_overrides` rows for the tester with `email` = `me@shop.test` and `password` = `mypass` (Local or all environments); the Local environment's shared `email`/`password` unchanged. | Personal override (Variables → Global → Your overrides; or hover chip; VAR-OVERRIDE-ADD is the known gap). |
| T-VAR-03 | ✓ | S N | "Every request in this project should be able to use a page size of 20, whichever server you call. Set that up once." | `project_variables` row (or a variable in every environment) with value 20 and a key naming page size. | Variables → Project tab → add. |
| T-VAR-04 | ✓ | S N K | "After you log in, the token should be stored automatically so the next requests can use it, instead of copying it by hand." | `endpoints.chain_rules` on Log in writes `token` (or another key) from `data.token`, or the Local environment has Login Token Automation set on Log in with token path `data.token`. | Log in → Extractions tab, or Use as variable on the response, or Project Settings → Login Token Automation. |

## Project auth and settings

| ID | Core | Who | Job | Success check | Intended path |
|---|---|---|---|---|---|
| T-AUTH-01 | ✓ | S N | "Make every request in the project send the login token automatically, so you don't have to add it to each request." | Project `default_auth_type` = bearer with a token of `{{token}}` (or another variable the login fills). | Project Settings → Default Auth → Bearer `{{token}}`. |
| T-AUTH-02 | ✓ | S | "When your login token runs out, the app should log in again on its own." | Local (or both) environment has an `environment_auth_configs` row with the Log in endpoint and token path `data.token`. | Project Settings → Login Token Automation. |
| T-PRJ-01 | ✓ | S N | "The bookshop wants every request to carry the header X-Shop-Client: postboy. Set that up once for the whole project." | `project_default_headers` row `X-Shop-Client` = `postboy`. | Project Settings → Default Headers. |
| T-PRJ-02 | ✓ | S | "Give your colleague tb.bob@example.com access to the Bookshop project as a frontend developer who can look and try things but not change them." | `project_members` row for tb.bob, role frontend, can't edit. | Project Settings → Members → add. |
| T-PRJ-03 | ✓ | N | "Start a separate space for a new 'Payments' API that lives at http://localhost:5199." | `projects` row named Payments created by the tester, base URL `http://localhost:5199` (or a variable holding it). | Sidebar → New project. |

## Organizing

| ID | Core | Who | Job | Success check | Intended path |
|---|---|---|---|---|---|
| T-FLD-01 | ✓ | S N K | "Put all the book requests together in a group called 'Books'." | A folder `Books` in the tester's project holding Get book, Create book, Reserve book, Delete book (and List books if saved). | New folder, drag (or move) endpoints. |
| T-FLD-02 | ✓ | S | "Rename the 'Misc' group to 'Auth'." | Folder `Misc` is now named `Auth`. | Double-click or the folder's menu → Rename. |
| T-SRCH-01 | ✓ | K | "Jump straight to the 'Reserve book' request without scrolling or clicking through the list." | The tester ends on the Reserve book tab; they name the keys used. | Search (Shift twice / Ctrl+K), Enter. |

## History

| ID | Core | Who | Job | Success check | Intended path |
|---|---|---|---|---|---|
| T-HIS-01 | ✓ | N Q | "A teammate says adding a book failed earlier today. What did the server answer, and why did it fail?" (2026-10-22: "this morning" → "earlier today", before its first run) | The answer says 422 and that the author was missing. | Create book → History tab → the seeded entry. |
| T-HIS-02 | ✓ | S | "A teammate says adding a book failed earlier today. Send that same request again, exactly as it was sent then." (2026-10-22: made standalone, before its first run) | Mock log `POST /books` whose body, parsed as JSON, is `{"title":"Emma","author":""}` (→ 401 or 422); formatting may differ. | History entry → Load into Run → Send. |

## Workflows (concurrency QA)

| ID | Core | Who | Job | Success check | Intended path |
|---|---|---|---|---|---|
| T-WF-01 | ✓ | Q | "Run the team's existing quick check of the shop and tell me whether it passed." | A `scenario_runs` row on Smoke test created by the tester this run; the answer matches its step statuses (`check-results.php` prints them; `passed` is null for a run without assertions). | Sidebar → Workflows → Smoke test → Run. |
| T-WF-02 | ✓ | S Q | "Two customers must never be able to reserve the same book. Book 2 is not reserved yet: try reserving it from 5 places at the same moment and tell me how many reservations went through." | Mock log ≥5 `POST /books/2/reserve` within 50 ms of each other (from a run, not 5 sends) and the answer gives the 201 count. Reservations need a token. | New workflow → step Log in (extract token) → step Reserve book, threads 5 → Run. |
| T-WF-03 | ✓ | N | "Make a repeatable check that logs in and then adds a book using the token from that login, that anyone on the team can run again later." | A `scenario_suites` row by the tester with ≥2 steps: one on Log in with an extract rule, one on Create book using that variable; and a run of it whose step statuses are all 2xx. | New workflow → steps → Extract on step 1 → `{{token}}` in step 2 → Run. |

## Accounts, import and export, sync, admin (not core)

**Not ready yet:** T-ACC-01, T-ACC-02, T-IMP-01, T-IMP-02 and T-ADM-01 lack fixtures or a check that doesn't rest
on the tester's word (no admin persona or `tb.admin` account, no collection file under `.playwright-mcp/ux-tasks/`,
no password-hash or token baseline, no check of downloaded files). An `all` run skips them and says so until a run
adds what they need. T-REQ-06 and T-SYNC-01 are ready.

| ID | Core | Who | Job | Success check | Intended path |
|---|---|---|---|---|---|
| T-ACC-01 |  | N | "Change your password to Bookshop-2026!" | The tester's `users.password` hash changed this run. | Profile → Change password. |
| T-ACC-02 |  | S | "You want to log in to the app from a script. Get a token you could use for that." | The tester's personal access tokens changed (regenerated) this run, and the answer holds the token. | Profile → API token. |
| T-IMP-01 |  | S | "Bring your Postman collection (the file is at `<scratchpad>/bookshop.postman_collection.json`) into the Bookshop project." | Endpoints from the collection exist in the project. | Import → Postman. |
| T-IMP-02 |  | S | "A colleague still on Postman wants the Bookshop requests and the Local settings. Give them files they can open in Postman." | The tester reports the downloaded file names (collection + environment). | Export → Postman. |
| T-SYNC-01 |  | S | "Your backend should send its API description to this project automatically on every deploy. Find what the backend developer needs to set that up." | The answer contains the project's sync code or the push command. | Project Settings → Integrations. |
| T-ADM-01 |  | admin | "A new hire, carol@shop.test, needs an account." | `users` row for carol@shop.test created this run. | Admin → Users → Create. |

## Run results

Each `/ux-audit tasks` run appends one row (the report holds the per-task detail).

Counts are job × persona runs. **False done** (the tester said DONE but the check fails) is the worst outcome.

| Date | Scope | Commit | Jobs run | Unaided | Detour | False done | Failed | Report |
|---|---|---|---|---|---|---|---|---|
| 2026-10-22 | core | 289f677 | 47 | 23 | 20 (4 unconfirmed, 4 hover-only) | 0 | 4 | [report](../../../../docs/audits/2026-10-22-ux-audit-tasks-core/README.md) |
