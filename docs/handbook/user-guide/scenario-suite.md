# Workflows — User Guide

> Prefer pictures? [Workflows & the Concurrency Fixture — A Visual Walkthrough](visual-guide-workflows.md) builds one of these end to end with real screenshots, including what genuine multi-worker parallelism catches that a single-worker dev server can't.

> The feature is called **Workflow** everywhere in the app. Only its API routes and database tables still use the older name `scenario-suites`, which you'd see in raw API responses.

A Workflow does two related jobs:

1. **Chains several requests together** into a repeatable sequence — register, then log in, then create something, then verify it — the way you'd naturally test a multi-step flow by hand, except saved and re-runnable.
2. **Fires the same request from many threads at once**, to hunt for **race conditions** — bugs that only show up when two things happen at the exact same moment (double-spending a coupon, over-booking a seat, two requests both thinking they "won" a limited resource).

That second job is the reason this feature exists. A single request can never expose a race condition — you need genuine, simultaneous concurrency, and that's exactly what a Workflow gives you.

---

## The mental model

A Workflow is an **ordered list of steps**. Each step is one HTTP request — either bound to one of your project's saved Endpoints (the normal, recommended path) or a hand-typed custom URL for something you haven't saved as an Endpoint yet.

Every step has its own **thread count**. A thread count of `1` makes it behave like a completely normal, single-shot step. Anything higher fires that many *identical, simultaneous* copies of that step's request, all at once — genuinely racing each other against your API, not queued one after another.

```mermaid
flowchart LR
    subgraph Step1["Step 1 — thread count 1"]
        A1["1 request"]
    end
    subgraph Step2["Step 2 — thread count 1"]
        A2["1 request"]
    end
    subgraph Step3["Step 3 — thread count 50"]
        B1["thread 1"]
        B2["thread 2"]
        B3["..."]
        B4["thread 50"]
    end
    Step1 --> Step2 --> Step3
```

Steps always run **in order**, top to bottom. Threads *within* one step always fire **together, at the same instant** — that simultaneity is the entire point.

---

## Creating and authoring a Workflow

1. Sidebar → **Workflows** section → **+** (or `Cmd/Ctrl+Shift+S`). This opens a small menu: **Blank workflow**, or one of two starter templates — **Race a single endpoint** (one step, thread count preset high) and **Login → setup → race** (a 1-thread setup step plus a high-thread-count race step). Templates only pre-fill structure — name, step count, thread-count presets — never a real Endpoint; you still pick the endpoint for each step yourself. You can also start a blank workflow pre-filled with a specific endpoint already added as a step, by opening that endpoint's Contract tab and clicking **Add to Workflow**. Any of these opens the Workflow as its own tab, right alongside your endpoint tabs — not a popup dialog — so you can switch away to check something else and come back to find your in-progress edits exactly as you left them. Deleting a Workflow (from the sidebar row's hover actions, after confirming) shows a toast with an **Undo** button that re-creates it, steps included.
2. Each Workflow tab has its own small **Run / Edit** toggle at the top, matching the Run-first order an endpoint tab uses. **Edit** is the authoring surface described below; **Run** is where you fire the workflow and read results (see "Reading the results"). A brand-new, not-yet-saved Workflow stays on Edit until you save it — Run is disabled until then. A saved Workflow with no steps can't run either: its Run view says "No steps yet" and offers **Edit steps** to jump to Edit. Every project member can create, edit, duplicate and delete Workflows, edit rights or not: the sidebar's **New workflow** menu and each Workflow's Edit, Duplicate and Delete buttons, and an endpoint's **Add to workflow**, are there for everyone, QA included. When the Workflow's environment is production-like (it carries a **PROD** tag in the top bar), every Run asks **Run on a production environment?** first, whether it starts from the Run button, the Run shortcut or **Re-run failed step(s)**. Confirm with **Run on production**, and nothing asks again until you log out, log in again or reload the page; **Cancel** sends nothing. A run or re-run that unresolved values would block sends nothing, so it doesn't ask. A step's own **Send** in the Edit view is a real request too: for anything but GET, HEAD or OPTIONS it asks **Send to a production environment?** under the same once-per-login rule.
3. Give it a name and description, and set the suite-level defaults — every step starts out inheriting these unless you override them individually:
   - **Thread count** — how many simultaneous copies of a step's request fire by default.
   - **Delay (ms)** — a pause *before a step's threads fire*, applied between steps (never before the very first one — there's nothing to wait after). Good for giving a downstream system a moment to settle between, say, a "create" step and a "verify" step. It does **not** stagger the threads within a step — they always fire together, no spacing between them.
4. **Add a step** for each request in your sequence:
   - **Endpoint mode** (the default) — pick one of the project's saved Endpoints from a picker. Postboy auto-fills the method, the endpoint's path, the endpoint's enabled query params, and best-effort headers/body from that endpoint's saved Example. With no Example, it uses the endpoint's own saved headers and JSON body (what its Send uses), and failing that the body from its Request DTO. Anything pre-filled stays fully editable. If the URL has `:name` path params (e.g. `/cart/:cart/items`), the step card shows a **Path Params** row for each, pre-filled from the endpoint — set one to `{{cartId}}` to use an id an earlier step extracted, so step 1 can create a cart and step 2 can add items to it.
   - **Query Params** — the URL's query string as name/value rows, under the URL, with **Add Param**. An endpoint step has no URL field to type into, so this is where a GET's inputs go — a search endpoint's `keyword`, for example. They're saved as part of the step's URL.
   - **Custom mode** — for a URL you haven't saved as an Endpoint. Type it directly.
   - **Body** — a key/value row editor by default; each row has a **Sent as** menu (Text, Number, True/false, Empty (null), List or Object), so `qty: 2` or `vip: true` goes out as a number or a boolean; a List or Object row opens under its arrow into indented rows — its fields, or its items in order with no number (as in Postman) — each with its own type, with **Add field** / **Add item** at the end, and a saved or example body opens in the rows with its types kept. Every new step starts in the rows, even after you've switched another step to Raw. Switch to **Raw** only for what rows can't hold, such as a JSON array body (`[{...}, {...}]`) for a bulk endpoint that takes a list of records at once. Raw's **Readable | JSON** toggle shows what you've typed as labelled rows, so a nested body can be checked without reading braces. In the rows, what you see is what's sent: a disabled row or one without a name is left out. A body the rows can't hold (a list, `{}`) stays in Raw — the Form tab is off for it and says why — and is sent as written. A GET or DELETE step sends no body; type rows into one and the step tells you they aren't sent, and to use Query Params instead.
   - **Variables** — every field you can type a `{{variable}}` into (URL, path and query params, headers, body, and the Auth fields: Bearer token, Basic, API key, OAuth 2.0) shows it as a chip: green when it resolves, amber when it exists but is empty (it is sent as an empty value; hover says where it has no value), red when it doesn't. Hover a chip for its value and a field for your own value: it saves your personal override in this Workflow's project, for the active environment or for all of them (see the Variables guide). A value an earlier step sets has no such field. A literal Bearer token or Basic password in a step is tagged **Shared** because the whole team reads it; hovering it suggests using a `{{variable}}` instead.
   - **Concurrency override (optional)** — a per-step Thread count / Delay that overrides the suite-level defaults just for this one step. Every step's header, collapsed or open, shows how many threads it fires ("1 thread", "50 threads"); a step with its own override says so ("50 threads (own)") and is shown in bold. This is the key to building a real test: most steps stay at thread count 1 for clean, one-time setup, and only the one step you actually want to race gets bumped up.
   - **Continue on failure** — see below, it's more specific than it sounds.
   - **Skip in runs** — leaves the step out of every run without deleting it, like unticking a request in Postman's Runner: Run sends nothing for it. The Run plan shows it struck through with a **skipped** tag, the summary counts it ("3 steps · 1 skipped · 4 requests"), and the request totals leave it out; a collapsed step card says **skipped**. If a later step uses a `{{variable}}` that only the skipped step extracts, the pre-flight blocks the run and names that step: "`{{cartId}}` is set only by skipped step 1 (Create cart). Turn it back on in Edit to run it." With every step skipped, Run is disabled and the Run view offers **Edit steps**. The step's own **Send** in Edit still works.
   - **Run as** (per step, only once the project has more than one login, and only while the step's Auth is **Inherit from Project**) — picks which login the step sends. Left on **Active login**, the step sends your active login in its endpoint's area, as before; picking a login sends that one whichever login is active and whoever runs it, so a single run can play Seller, then Buyer, then Admin. The step endpoint's own area is listed first, then the others; a custom-URL step lists every login. The pre-flight logs in every login the run needs once, each into the runner's own override, and a login that fails blocks the run before anything is sent, naming it. With more than one login, the Run plan tags every Inherit step with its login (*as Buyer* when picked, *as Seller (active)* when it follows your active login), a collapsed step card shows *as Buyer* for a picked login, and the run view and a reopened run in History show the login each step sent (its name as it was when the step ran). A step with its own auth or its own Authorization header is not tagged, and its Auth section says to set Inherit from Project to pick a login. If the login is later deleted, the step goes back to the active login. A step that sent no login and got 401 on every thread is tagged **No login**; hovering it explains how to fix it (set Auth to Inherit from Project and pick one under Run as, or use a `{{token}}` variable).
   - Per-step **Send** — a quick dry run of just this one step with the edits on screen (saved or not), useful while you're authoring, to sanity-check its URL/headers/body before committing to running the whole Workflow. When the step's endpoint has a Request DTO, Send stays off until every required body field has a value (an empty text, `null` or an empty list doesn't count), and the step names the fields still empty — the server would only answer 422.
   - **Run sends the saved workflow.** If the Edit view still holds unsaved edits, the Run tab says so and offers **Open Edit**; save there to run your changes.
   - **Ctrl/Cmd+Shift+R** runs the Workflow in the tab on screen. From any other tab it runs the Workflow you last picked in the sidebar or Search everywhere. A new Workflow that isn't saved yet can't run, so the shortcut does nothing in its tab.
   - Drag a step's handle to reorder it, or use the keyboard: Tab to the handle, press Space to pick the step up, move it with the arrow keys and press Space to drop it (Escape puts it back). A screen reader announces each move by step number and label, for example "Step 2, Log in moved to position 3". Click a step's header to collapse it to a one-line summary once you're done editing it.
   - **Headers and Body** sit side by side when the step card is wide. In a narrow pane, for example with the Variables panel open on a small screen, Body moves under Headers so its rows stay usable.
   - A bound step stores the endpoint's **path**, not a host. The project's Base URL is filled in when the step is sent or the Workflow runs, from the environment selected at that moment — the same way an endpoint's own Send works — so one Workflow runs on dev, staging and prod unchanged. The step card and the Run plan show the URL resolved for your current environment (a Session value included), the way the run will send it; a URL whose variable already holds a full host, such as `{{apiHost}}/users`, is shown as written and gets no Base URL.
   - If a step is bound to an endpoint whose method, URL, or auth type has changed since you added it, you'll see a small warning naming exactly what diverged — informational only, nothing auto-syncs for you.
   - **Steps from before this change** still carry the host of the environment that was active when they were picked, and send there whichever environment you select. They show that warning (URL) with "Sends to `https://dev.example.com` whichever environment is selected" and a **Use the environment's Base URL** button: it takes the host off and keeps the path, so the step follows the selected environment again. Nothing is converted for you; click it on each step you want to change, then Save. The button appears only when the host is the Base URL of one of the project's environments.

### "Continue on failure" — what it actually controls

The checkbox reads *"Continue on failure — don't fail the run if this step fails."* The important nuance: **every step always runs, in the order you defined, no matter what happened in an earlier step.** There is no "stop the whole run" behavior anywhere in a Workflow, checked or not.

What this toggle really decides is narrower: whether *this step's own* failures are allowed to drag down the *overall run's* pass/fail badge. Turn it on for a step you expect might legitimately fail sometimes (a "register" call that 422s because the test account already exists, say) without wanting that to paint the whole run red.

---

## Assertions — telling a Workflow what "correct" looks like

Add assertions to a step (all optional) to turn "I ran some requests" into "I proved something."

The step's assertion editor has two sections, named for what they check: **Each thread must…** (per-thread rules) and **Whole batch must…** (batch rules). A worked example under them shows the difference: with 5 threads redeeming one coupon, "Each thread must: status is 200" fails as soon as one thread is refused, while "Whole batch must: exactly 1 response with status 200" passes when one wins and four are refused. A step that fires more than one thread and has no Whole-batch rule shows an amber warning — "Nothing checks how many of the N threads may succeed" — because it would pass however many threads won. In **Raw** mode, the same two lines are read back under the JSON ("Each thread must: … · Whole batch must: …"), so the batch rules are never hidden behind the JSON.

### Per-thread assertions ("Each thread must…")
Checked against **each individual thread's own response**, separately:

| Rule | Checks |
|---|---|
| **status** | The response's status code, equals or not-equals a value you pick |
| **field** | A value at a JSON path (e.g. `data.id`) exists, equals, or doesn't equal something. The expected value keeps its type across an edit-and-re-save: a string that looks like a number, a boolean, or `null` (`"0"`, `"true"`) is shown quoted in the row editor so it stays a string, and `eq ""` stays a real assertion rather than being dropped. |
| **arrayLength** | An array at a JSON path has a length that's equal to / at most / at least some number |
| **schema** | The response body matches a Resource's declared fields. When the step is bound to an endpoint and you pick that endpoint's own Resource, the body is checked the way the endpoint returns it (see [Endpoints](endpoints.md)): under `data`, as a list or a paginated list with `links` and `meta`, with the endpoint's additional response fields beside it. Any other Resource, or any Resource on a custom step, is checked at the root of the body. If the contract can't be loaded, the rule fails with "contract not loaded" |

### Batch assertions ("Whole batch must…") — the actual race-condition detector

Checked against the **whole group of threads in a step together**, not any single one. Right now there's one type: **statusDistribution** — "exactly / at least / at most N threads returned status X."

This is the mechanism that actually proves a race exists or doesn't. The canonical example: you're testing a "redeem coupon" endpoint that should only let exactly one request win.

```
Batch assertion:
  exactly 1  thread → status 201
  exactly 49 threads → status 409
```

Fire that step with 50 threads. If your API is correctly guarded, you get exactly one `201` and forty-nine `409`s — assertion passes. If two threads both slipped through with a `201`, the assertion fails — **you've caught the race**, with a precise, reproducible count of how badly it failed.

Assertion failures never stop a run early — they're a report, not a gate — so you always get the complete picture of every thread's outcome, not just the first failure.

---

## Extracting variables

Per step, pull a value out of a response by JSON path into a named variable. The path is dot-notation (`data.token`, `items.0.id`); a leading `$.` and bracket indices (`items[0].id`) are accepted too. This is what lets you chain "log in → grab the token → use it as the next step's Authorization header."

The variable name is select-or-type. Clicking it lists what you can write to, grouped as **This workflow** (names other steps already extract), **Environment**, **Project** and **Global**; typing narrows the list, and `ArrowUp`/`ArrowDown` then `Enter` pick one. `Enter` without an arrow-key pick keeps exactly what you typed, even when it matches an existing variable.

- **Type a new name** and the value stays inside this Workflow. Later steps can use `{{yourVariableName}}`, and their fields show it as a resolved (green) variable, but nothing outside the Workflow sees it: it never appears in the Variables panel and is never saved to any environment, the project or your global variables. Inside the Workflow it wins over a Session override, an Environment, Project or Global variable of the same name. A run starts with none of these values and builds them up step by step. Each step's **Send** in the Edit view also keeps what it extracts for the session, so sending step 1 and then step 2 hands step 1's token to step 2 (a step's Send only reads names that an earlier step still extracts into the Workflow). Logging out clears these values.
- **Pick an existing variable** and the rule also saves the value to that variable, as every rule did before. Its scope (`env`, `project` or `global`) shows beside the name, so you can see where it writes. Rules saved before this change keep their scope and work exactly as before. Typing over a picked name makes the rule workflow-only again.

A value saved to a variable genuinely persists to your real variable store: a later Workflow run, or an unrelated request tab, can reference `{{yourVariableName}}` and get the value the last run extracted.

**Members who can't edit the project** (QA and Frontend by default) can run every Workflow end to end, extraction included. Their `env` and `project` values are saved as **their own personal value** instead of the shared variable: an `env` value to their override for the Workflow's environment, a `project` value to their override for all environments (see *Overriding a shared variable just for you* in the Variables guide). It resolves for them exactly as the shared variable would, on later steps, later runs and Send, and nobody else sees it; the shared variable keeps the team's value. Such a rule's scope reads `env · personal` or `project · personal`, with a note under the rules, and the run's **Shared Thread Variables** list marks those values **personal**. `global` values are personal anyway and save as before.

The path has to land on a single value. A path that stops on an object or an array is reported as not found and nothing is saved, rather than storing a stringified object that would then be sent as if it were a real token.

---

## The setup-then-race pattern

Because thread count is set per-step, the standard way to build a real concurrency test is one Workflow mixing low- and high-concurrency steps:

| Step | Thread count | Purpose |
|---|---|---|
| 1. Register | 1 | Set up a clean account |
| 2. Log in | 1 | → extract `{{authToken}}` |
| 3. Create a fixture (e.g. a coupon with 1 use left) | 1 | → extract `{{fixtureId}}` |
| 4. Redeem the coupon | **50** | Batch assertion: exactly 1×201, exactly 49×409 |

Steps 1–3 run once each, in order, building the exact state the race needs. Step 4 is the only one that actually fires concurrently — 50 simultaneous requests, all racing to claim the same limited resource.

---

## Reading the results

- **What the run checks** — the Run tab shows the Workflow's description under its name, and every step says what it checks in one line: "Each thread must: status is 200 · Whole batch must: exactly 1 response with status 200" (the Whole-batch half appears on a step with more than one thread or with batch rules). The line is shown in the step plan before you run and above each step's live results after. A multi-thread step with no Whole-batch rule carries the amber "Nothing checks how many of the N threads may succeed — add a Whole batch rule." warning in both places, since a **Passed** badge on it says nothing about how many threads won.
- **Concurrency timeline** — a millisecond-accurate horizontal bar per thread, positioned by exactly when it fired and sized by how long it took to respond, colored by status family (green 2xx, blue 3xx, yellow 4xx, red 5xx+). Hover any bar for the *literal wall-clock* time it fired and responded (e.g. "fired at 14:32:07.418") — not just a relative offset — so you can genuinely confirm two requests overlapped in real time, rather than just looking "close" in a list.
- **Serialization warning** — if a step's thread durations line up suspiciously with the order threads were sent (a tell that they were actually processed one-at-a-time rather than truly in parallel), an amber notice appears under the timeline. In local development this almost always means your backend server is running in a single-worker mode — see the note at the bottom of this guide.
- **Failed assertions** — under the timeline, each per-thread assertion that failed is listed once with its reason (for example "Expected status to be 201 — got 200 · 5 of 5 threads"), so you don't have to hover a thread's red ✗ to learn why it failed. When every thread fails with its own message (a different id each time), the first five are listed and the rest are summarised as "+N more distinct failures". Click a thread for its own.
- **A thread's request and response** — every thread chip (`401 · 15ms`) is a button. Click it to open what that thread sent and got back, under the chips: the request line the step sent (`GET https://api.example.com/me`), that thread's failed rules in full, and the response body (Readable first, the exact JSON one click away). A thread that got no response says so. When several threads got the identical status and body, the detail says how many ("4 × this response (threads 2, 3, 4, 5)"), so a race that returned four identical `409`s reads as one answer. Click the chip again to close it. It works the same in the live run and in a History run; runs saved before this have no request line. A step that sent no login and got 401 on every thread is tagged **No login**.
- **Credentials stay masked** — a run variable that holds a credential is shown as `session=••••••••` in **Shared Thread Variables**, with an eye button that reveals that one value. A variable counts as a credential when its name looks like one (`token`, `secret`, `password`, `passwd`, `auth`, `key`, `credential`), when it is extracted from such a path (`data.access_token`), or when a step sends it as its Bearer token, Basic password, API key or OAuth 2.0 secret, or in its `Authorization` header. Every project member can read History, so a run is saved with such a variable as `[redacted]`, and its value, the credentials the steps sent, and credential fields in a JSON response (`token`, `access_token`, `refresh_token`, `id_token`, `auth_token`, `session_token`, `password`, `client_secret`, `api_key`, `secret`, in any case and in camelCase such as `accessToken`) are replaced with `[redacted]` in the saved response bodies, request URLs and assertion messages. A value shorter than 6 characters is redacted as a variable but not searched for in bodies. The live run keeps the real values (later steps send them): a thread's detail shows them masked, with **Show credentials** to reveal them. Runs saved before this were masked the same way on 2026-10-26: their credential-named variables, credential fields in responses and those values wherever else the run holds them now read `[redacted]`.
- **Run outcome badge** — one of four states:

  | Badge | Meaning |
  |---|---|
  | **Passed** | Every blocking step's assertions passed |
  | **Assertions failed** | At least one blocking step had a failed assertion |
  | **Run error** | The run was blocked before it even started (an unresolved `{{variable}}` somewhere), or a blocking step failed to get any response at all |
  | **No assertions** | The run completed cleanly, but nothing was configured to check — deliberately not shown as "Passed," since nothing was actually verified |

  History also shows a per-step "N of M steps passed" breakdown, so a passing race step doesn't get lost inside an overall "failed" run caused by an unrelated setup step.

- **Stop** — while a run is in flight the Run button becomes **Stop**. Stopping cancels the threads still waiting (they read "Request cancelled" in the live view), the steps after them never start, and the run counts as a **Run error**; in History the cancelled threads are listed as dispatch errors. A request sent straight from your machine also gives up after 2 minutes ("Timed out after 120s").
- **Unsaved edits** — a Workflow tab with unsaved edits in its Edit view shows a filled dot where its close × usually is, like an endpoint tab (hover or focus the tab to get the × back). Closing it (×, `Alt+W`, "Close others"/"Close all") asks, naming the Workflow, whether to discard, and logging out or reloading the page warns first. Edit it back to what is saved and the dot goes away.
- **Pre-flight check** — before a single thread fires, Postboy simulates every step's variable resolution ahead of time. If anything would resolve to an unfilled `{{variable}}`, the whole run is blocked up front — zero requests sent — and the missing variable names are shown to you directly, instead of quietly sending a literal `{{token}}` string as your Authorization header. The Run tab also always tells you which environment is governing the run. Before you run, it lists every step with its method, label, and effective thread count and delay ("1 thread", "delay 100ms"; a step's own override is marked "(own)" and shown in bold), totals how many requests the run will fire, and warns up front when a `{{variable}}` or path param is already unresolved. Click a path param in the blocked banner to jump to the Edit tab, where its value is set.
- **OAuth 2.0 steps** — a step can use OAuth 2.0 auth, set in the step's Auth **More** menu or inherited from the project. A run can't sign in for you, so with the Authorization Code grant, get a token first (**Get new token** in the step's or the project's auth settings, or Send the endpoint once); without one, the run is blocked before anything is sent. With Client Credentials, if you have no token yet, the run fetches one before any thread fires. It fetches once per run, however many threads a step has, and saves the token to your own override like Send does. If that token request fails, the run is blocked with the provider's error and nothing is sent. A run doesn't fetch a new token when a step gets a `401`; use **Get new token** in the step's or the project's auth settings, or Send the endpoint once, and run again. A step's own **Send** dry run never fetches a token.
- **Login Token Automation** — when a login has Login Token Automation set up (Project Settings → Auth), a run uses it for every area whose active login it is. If a step sends a login's token variable (as its Bearer token, inherited, in a header, in the URL or in the body) and that variable is empty, the run logs that login in once before any thread fires, however many threads the steps have, and writes the token where its **Refresh Token** writes it: your own override. A run whose steps are in two areas logs in both logins, so each step sends its own area's login. A login a step is set to **Run as** is logged in too, even when it is not its area's active login. The empty token then doesn't block the run up front. If a login fails, the run is blocked and nothing is sent: "Run blocked — Login Token Automation couldn't get a token for `{{access_token}}`: Login request failed (422): The provided credentials are incorrect." (the login response's own `message` follows the status when it has one; naming the login, as in *Login Token Automation of "Seller"*, once the project has more than one). A step set to **Inherit from Project** sends your active login in its endpoint's area; a custom-URL step uses *Everything else*. A Workflow with its own login step (one that extracts the token variable) keeps using it, and the run doesn't log in for it. A run never retries a thread, since a retry would change a race's timing: when every thread of a step that sent the token gets a `401`, the step says "The token was rejected. Refresh it with Login Token Automation, then run again." with a **Refresh token** button. It logs in again ("Token refreshed. Run again to use it.") and re-runs nothing. The automation's token counts as a credential: it is masked in the run and in History wherever a response or URL shows it.
- **Run History** — every completed run is saved (the latest 50), each row labelled with the environment it ran in and who ran it (runs recorded before this showed it read "No environment recorded"), reopenable to the exact same timeline/assertion view you'd see live. Select two past runs (checkboxes next to each row) and click **Compare selected** to open a side-by-side diff. The button is always shown and stays disabled until exactly two runs are picked; the hint beside it says what's next ("Select 2 runs to compare", "Select 1 more run to compare", or "2 selected — unselect one to pick a different run" — the other checkboxes are disabled then). With only one run recorded, the checkbox is shown disabled and the hint reads "Compare needs 2 runs — run again to get a second". The diff highlights only what changed between the two: a step whose outcome flipped, or an assertion that used to pass and now fails. Steps are matched by identity, so a suite edited between the two runs (a step added or removed) shows "step not present in this run" instead of misaligning. Each side names its run's environment and runner; any two runs can be compared, and when they ran in different environments a note says a difference may come from the environment.
- **Re-run failed steps only** — expanding a run that has a failed step reveals a **Re-run failed step(s)** button; clicking it replays only those steps and records the result as its own new run, rather than the whole suite. Only available for suites with no `extract` rule on any step — a partial replay skips whatever earlier steps would have populated the Shared Thread Variables pool with, so it's restricted to suites that don't depend on that. The button stays visible but disabled with an explanatory tooltip on a suite that does extract variables, rather than disappearing without explanation. A failed step you have since set to **Skip in runs** is left out of the re-run and of the count ("1 skipped failed step is left out."); when every failed step is skipped, the button is disabled and the row says "Every failed step is now skipped in runs. Turn one back on in Edit to re-run it."
- **Export a run** — an expanded History run has **Export JSON** and **Export JUnit**. The JSON file is the run as Postboy recorded it (steps, threads, response bodies, rule results, run variables), with the workflow name, environment, runner, times and outcome. The JUnit XML file is a CI test report: one test case per step that ran, named "1. Log in", with how long it took; a failed rule is a `<failure>`, a thread that got no response an `<error>`, and a step the run stopped before is `<skipped>`. Each test case's output has the request line and the response statuses ("Responses: 4 × 409, 1 × 201"). A **Continue on failure** step's failed rules go in its output only, so the report fails exactly when the run did. Both files are masked like History: credentials, credential fields in responses and credential-like variables come out as `[redacted]`, also in a run saved before History masked them. The file is named after the workflow and the run's start time, e.g. `checkout-run-2026-10-21T09-30-00.xml`.
- **Flaky assertions** — once at least two runs are recorded, an amber banner above the history list names any assertion rule whose pass/fail outcome hasn't been consistent across your recent runs, quoting its most recent *failing* result (for example "got 409") even when the latest run passed, with a dot-per-run history (green = passed, red = failed) so you can see the actual flip pattern, not just that one exists. A rule that has always passed or always failed isn't flagged. Runs are only compared with runs from the same environment, so a rule that passes on staging and fails on your local environment isn't called flaky; a flaky rule names its environment in brackets.

- **Steps whose endpoint was deleted by sync** — when a push from the backend (or removing a contract on the Integrations tab) deletes an endpoint a step was bound to, the step keeps working: it still sends exactly the method, URL, headers, body, auth and assertions it had, just no longer linked to the endpoint. In Edit, the step shows "Its endpoint `DELETE /v1/reasons/:id` was deleted by sync. This step now sends its own request." Dismiss it with its **×**: that is saved at once, for everyone, and the note becomes one muted line naming the endpoint and who dismissed it — dismissing doesn't hide the fact that the step is detached. The Run plan shows a **detached** tag on the step, and so does each History run in which the step ran detached. Binding the step to an endpoint again (Endpoint mode → pick one, then Save) clears all of it. A push's dry run lists which steps it would detach, and the contract-removal confirmation counts them.

- **Steps bound to someone's private endpoint** — a step can be bound to an endpoint that exists only in a teammate's private local environment (pushed with their personal code). Everyone sees the step labelled "Private to <name>, removed when their local environment expires", and its endpoint picker shows "Private to <name>" for members who can't open that endpoint. In your own picker, your private endpoints say "Private to you". Only your own private endpoints, or one the Workflow was already bound to, can be picked.

---

## Trying it without hunting for a real bug first

Postboy ships a small built-in practice target specifically for this: a **Concurrency Fixture** — a counter with a starting number of "slots" — and a claim action that's *intentionally* built without any protection against simultaneous claims. Seed a fixture with 1 slot remaining, point a Workflow step at its claim endpoint, fire 50 threads, and assert `exactly 1×201 / exactly 49×409`. You'll watch the detection pipeline catch a real, live race end-to-end without needing an actual production bug to test against first.

---

## Testing concurrency locally

If you're running the backend locally via the default dev server, it silently processes one request at a time by default — meaning every thread in a step will look artificially serialized, even against a perfectly race-safe endpoint (this is exactly what the Serialization warning above is watching for). To see genuine overlapping execution locally, start a second local server configured for multiple workers and point your Endpoint at that instead. Ask your team's engineering docs for the exact local command if you need to set this up.
