# Workflows & the Concurrency Fixture — A Visual Walkthrough

Picks up once you already have a project with at least one Endpoint — for signing in, registering,
or being invited to a project, see [Getting Started](visual-guide-getting-started.md); for creating
Endpoints and the API contract, see
[Endpoints & the API Contract](visual-guide-endpoints-and-contract.md). This walkthrough covers
building a **Workflow** end to end — chaining requests, racing one of them across many threads, and
reading the results — using the built-in **Concurrency Fixture** practice target so there's a real
race to catch without needing a production bug first. For the complete written reference, see the
[Workflows (Scenario Suites) guide](scenario-suite.md) and its
[Technical Deep-Dive](../technical/scenario-suite.md).

> **How to read this page:** Every screenshot is followed by a plain-language explanation of what to
> click and why. Some steps also have a collapsed **⚙ Technical note** right under them — that's for
> engineers who want to know what's happening under the hood. If you're not that person, just skip past
> the little arrow and keep reading normally; nothing after it is required to finish the walkthrough.

---

## 1. The mental model, in one picture

A Workflow is an ordered list of steps. Each step is one HTTP request. Every step has its own thread
count — `1` behaves like a normal single request; anything higher fires that many identical,
*simultaneous* copies of it, genuinely racing each other against your API. Steps always run in order,
top to bottom; threads within one step always fire together. See
[the full mental-model section](scenario-suite.md#the-mental-model) (with the flow diagram) if you
haven't read it yet — this page jumps straight into building one.

The example built below is the **setup-then-race pattern** the written guide recommends: a few
low-concurrency setup steps that establish state, followed by one high-concurrency step that actually
races:

1. **Login** (1 thread) → extracts `{{authToken}}`
2. **Create Fixture** — seeds a Concurrency Fixture with 1 slot (1 thread) → extracts `{{fixtureId}}`
3. **Race: claim the fixture** — 50 threads, all racing to claim the same single slot

---

## 2. The practice target: three plain Endpoints

The Concurrency Fixture isn't a special UI feature — it's just three ordinary backend routes that ship
with every install, exercised the exact same way you'd exercise any other API. Before building the
Workflow, they're saved as regular Endpoints in a project (**Base URL** set to the backend's own
address) so the Workflow's Endpoint picker can find them:

| Endpoint name | Method | Path | Auth |
|---|---|---|---|
| Login | POST | `/auth/login` | Inherit from Project |
| Create Fixture | POST | `/concurrency-fixtures` | Inherit from Project |
| Claim Fixture | POST | `/concurrency-fixtures/{{fixtureId}}/claim` | Inherit from Project |

They're created exactly the way any Endpoint is (see
[Endpoints & the API Contract, §2](visual-guide-endpoints-and-contract.md#2-creating-an-endpoint)) —
the same New Endpoint dialog, nothing special about it:

![The empty New Endpoint dialog: Method and Path, an optional Name, and a closed More options section holding the other fields](images/workflows/00-new-endpoint-empty.png)

<details>
<summary>⚙ Technical note</summary>

`POST /concurrency-fixtures` creates a fixture owned by whoever's logged in (`created_by`), seeded from
a single required field, `slots_remaining` (1–1000). `POST /concurrency-fixtures/{id}/claim` is the
one built *deliberately* without protection against simultaneous claims — it re-reads the row, checks
`slots_remaining < 1`, and if not, calls a plain `decrement()` with no row lock in between the read and
the write. That gap is the entire point: it's a textbook TOCTOU (time-of-check to time-of-use) race,
left in on purpose as a safe, disposable thing for a Workflow to catch. `slots_remaining` is stored as
an *unsigned* integer, which matters later in this guide (§7).
</details>

The Claim Fixture path's `{{fixtureId}}` is typed directly into the Path field as a literal
`{{variable}}` token, the same variable-highlighting input used everywhere else in the app — Postboy
doesn't need this endpoint's fixture to exist yet to save it.

---

## 3. Starting a new Workflow

Sidebar → **Workflows** section → **+**. This opens a small menu — a blank workflow, or one of two
starter templates:

![The New Workflow creation menu, showing "Blank workflow" highlighted plus two starter templates: "Race a single endpoint" and "Login → setup → race", each with a one-line description](images/workflows/01-new-workflow-menu.png)

This guide builds from **Blank workflow** for full control over every field, but the **Login → setup →
race** template pre-fills exactly this shape (a 1-thread setup step, then a high-thread-count race
step) if you'd rather start from that. Either way, the Workflow opens as its own tab — not a popup —
with a **Run / Edit** toggle at the top (Run stays disabled until the first save):

![The empty New Workflow form: Workflow name and Description fields, Threads and Pause between steps (ms) fields, and an empty Steps section reading "No steps yet — add at least one request to run."](images/workflows/02-new-workflow-empty.png)

Name it, describe it, and leave the suite-level **Threads** at `1` — every step inherits this
unless overridden individually, and only the race step needs a higher number.

---

## 4. Step 1 — Login

**Add step**, then use the **Search endpoints** picker (not a plain dropdown — it's a live-filtering
combobox) to bind the step to a saved Endpoint. Type part of its name, path or `METHOD path`; the best
match is listed first, and an endpoint in a folder shows its folder path:

![The endpoint picker open beneath a step's Label field, showing a filtered list of three matching endpoints (Login, Create Fixture, Claim Fixture) each with method, path, and name](images/workflows/03-endpoint-picker-open.png)

Picking **Login** auto-fills the step's method and path (shown resolved for your environment) from the endpoint. Because this
endpoint has no saved Example yet, Postboy says so plainly rather than leaving the Body silently
empty:

![The fully authored Login step: method/URL auto-filled to POST http://localhost:8010/api/auth/login, "No saved example to prefill from," Auth set to "Inherit from Project," three Body rows (email, password, device_name) filled in, and one Extract Variable rule mapping jsonPath "token" to variable "authToken"](images/workflows/04-step-login-filled.png)

Fill in the three body fields by hand (`email`, `password`, `device_name` — the web app sends one
so each client keeps its own session; without it the server uses `postboy-login`) and add one **Extract Variable** rule: jsonPath
`token` → variable `authToken`. That's what lets step 3 send `Authorization: Bearer {{authToken}}`
without you ever touching the token yourself.

<details>
<summary>⚙ Technical note</summary>

A typed variable name like `authToken` stays inside this Workflow: no environment, project or global
variable is written. Picking an existing variable from the name's list instead also saves the value
there, and shows its scope beside the name. Either way, every value a run extracts lands immediately
in that run's own **Shared Thread Variables** pool, available to every later step — so this chain
works identically whether or not an Environment is active. See
["Extracting variables"](scenario-suite.md#extracting-variables) for the full rule.
</details>

---

## 5. Step 2 — Create Fixture

Collapse step 1 (click its header) and add a second step, bound to the **Create Fixture** endpoint —
one Body row, `slots_remaining` = `1` — with its own Extract rule (`data.id` → `fixtureId`), and its
Auth switched from the endpoint's own "Inherit from Project" to a per-step **Bearer Token** override
of `{{authToken}}`:

![Step 2 fully authored: label "Create Fixture (1 slot)", URL auto-filled to POST http://localhost:8010/api/concurrency-fixtures, a yellow "Step differs from current endpoint config" warning, Auth switched to Bearer Token with token "{{authToken}}", one Body row "slots_remaining" = "1"](images/workflows/05-step-create-fixture-filled.png)

That warning — **"Step differs from current endpoint config"** — is expected here. A
step snapshots its bound endpoint's method/URL/auth at the moment you pick it; overriding the auth
afterward (as just done) makes the step's own copy diverge from the endpoint's current settings. This
is not an error. The warning names the differing fields (here `auth`) and offers **Update from
endpoint**, which copies the endpoint's method, URL and auth onto the step if you want them back; your
body, headers, checks and extract rules stay. Nothing changes until you click it and save.

---

## 6. Step 3 — the actual race

The step that matters: bound to **Claim Fixture**, auth overridden to Bearer `{{authToken}}` the same
way, and a **Concurrency override** of 50 threads (leaving the suite-level default at 1 untouched):

![Step 3: label "Race: claim the fixture", URL POST http://localhost:8010/api/concurrency-fixtures/{{fixtureId}}/claim with the variable highlighted, Threads = 50 in the step's own override, Auth set to Bearer Token with token "{{authToken}}"](images/workflows/06-step-race-filled.png)

Notice the URL itself still reads `{{fixtureId}}` — the exact same literal token typed into the
endpoint's Path back in §2, now resolved at run time from what step 2 just extracted. On
the same step's **Checks** tab, the **batch assertion** is the actual race-condition detector — set to expect exactly
one `201` and exactly forty-nine `409`s across all 50 threads:

![The bottom of step 3: the Whole batch section with two rules — "Status 201 count = 1" and "Status 409 count = 49" — plus the Each thread must… and Extract Variables sections, both empty](images/workflows/07-step-race-assertions.png)

Save the Workflow with **Create** (pinned at the top right of Edit; it opens the new Workflow on its **Run** view). It's now listed in the sidebar under its full name (hover the row to see `1 thread · 3 steps` in its tooltip) — the workflow-level
thread count stays `1`; only step 3's own override is `50`.

---

## 7. Running it

Switch to the **Run** tab. Before firing anything, it already tells you the shape of what's about to
happen:

![The Run tab before any run: "Concurrency Fixture Race · Environment: No environment active" with the Workflow's description under it, "3 steps · 52 requests · peak 50 threads", a step plan listing Login and Create Fixture (1 slot) at "1 thread" and "Race: claim the fixture" at "50 threads (own)", each with its "Each thread must: …" line and the race step's "Whole batch must: exactly 1 response with status 201, exactly 49 responses with status 409", then "Click Run to fire this workflow's steps in order." and an empty History section](images/workflows/08-run-view-initial.png)

Nothing here mentions the `{{authToken}}`/`{{fixtureId}}` variables as unresolved, even though neither
exists yet in any Environment — because they're produced *by this same run*, the pre-flight check
correctly doesn't block on them. Click **Run**:

![A completed run: green "passed" badge, Shared Thread Variables showing authToken masked (with an eye button to reveal it) and the extracted fixtureId, Login (200, 294ms) and Create Fixture (201, 38ms) each as a single green thread bar, and the race step's 50 result dots — one green 201 and forty-nine red 409s, with a "22.20ms spread" note — each step's "Each thread must: … · Whole batch must: …" line sits above its results](images/workflows/09-run-result-passed.png)

One `201`, forty-nine `409`s — exactly what the fixture is supposed to guarantee. Scrolling down shows
the full 50-thread timeline, an amber warning, and the assertion verdicts:

![The bottom of the same run: a dense 50-row concurrency timeline with response times climbing in an almost perfectly linear staircase from 399ms to 1290ms, an amber "Responses may be serialized" warning, two green assertion lines both reading "got" the expected count, and the start of a History list showing one passed run](images/workflows/10-run-result-serialized-warning.png)

That staircase is real, and the warning underneath is exactly why: every request really was *sent* at
the same instant (about 20ms dispatch spread), but the 50 responses came back at steadily increasing
delays — a dev server processing them one at a time, not 50 truly-parallel executions. §8 below fixes
that and shows what genuine parallelism actually finds.

<details>
<summary>⚙ Technical note</summary>

Postboy's own single-worker heuristic (`docs/rules` calls this out explicitly) is one real cause of
this warning — Laravel's `php artisan serve` defaults to exactly one worker unless told otherwise. But
it isn't the *only* cause: a browser also caps how many simultaneous connections it will open to one
host (commonly six, per Chrome's own default), so even a genuinely multi-worker backend can still show
a staggered timeline if 50 threads are all fired from one browser tab. §8 demonstrates the difference
this actually makes to the *result*, not just the timeline shape.
</details>

---

## 8. Custom URL mode, and what genuine parallelism actually finds

Every step defaults to **Endpoint mode** (the picker used so far). Toggling **"Use custom URL
instead"** swaps it for a free-typed method + URL — useful for a request you haven't saved as an
Endpoint yet, or, as here, to point one step at a different host without touching the endpoint itself (the
URL box reads **/path or full URL**: a path starting with `/` gets the project's Base URL, a full URL is used as written):

![Step 3 switched to custom mode: a "Pick an existing endpoint instead" link, a Method dropdown reading POST, and a free-text URL field reading "http://localhost:8020/api/concurrency-fixtures/{{fixtureId}}/claim" (cut off at the field's edge) with the variable token highlighted](images/workflows/11-step-custom-url-mode.png)

Port 8020 here is a second, disposable backend process started specifically for this — same codebase,
same database, just launched with multiple PHP workers instead of one (see the callout at the bottom of
this guide for the exact command). Running the identical Workflow again, against that second process,
tells a very different story:

![A run against the multi-worker backend: the Workflow's description under its name, a red "assertions failed" badge, Shared Thread Variables with a fresh fixtureId and authToken (masked), each step's "Each thread must: … · Whole batch must: …" line above its results, and the race step's 50 result dots showing four red 500s mixed in among one green 201 and the 409s, with a "20.20ms spread" note](images/workflows/12-run-genuine-parallelism.png)

Four threads came back with a genuine `500`, not a clean `409`. Scrolling down confirms exactly what
failed and why:

![The bottom of the genuine-parallelism run: the full 50-thread timeline, the amber serialization warning still present, the 201 assertion line reading "Expected exactly 1 response with status 201 — got 1" in green but the 409 line reading "got 45" in red, and a History list showing this failed run above the earlier passed one](images/workflows/13-run-genuine-parallelism-assertions.png)

This is a **real bug**, not a fixture malfunction — the exact TOCTOU gap the fixture was built to
demonstrate (§2) finally had enough true overlap to be hit more than once in the same instant. Multiple
threads read `slots_remaining >= 1` as true *before any of them had written back*, so more than one
proceeded to decrement it. The backend's own log confirms it precisely:

```
PDOException: SQLSTATE[22003]: Numeric value out of range:
1690 BIGINT UNSIGNED value is out of range in
'(`concurrency_fixtures`.`slots_remaining` - 1)'
```

`slots_remaining` is an unsigned column — decrementing it below zero doesn't produce a negative number,
it makes the database reject the query outright, which the controller has no special handling for, so
it surfaces as a bare `500`. The single-worker run in §7 never triggered this at all: with requests
genuinely processed one at a time, the very first success already brought the count to `0` before a
second thread could ever read it, so every remaining thread correctly saw `409` and nothing ever raced.
**The Workflow tool did exactly its job in both runs** — it just needed real concurrency to have
anything to catch.

> **Testing concurrency locally.** By default, the local dev server processes one request at a time,
> which is why §7's timeline looked serialized. To get genuine overlapping execution, start a second
> local server configured for multiple workers and point a step at that instead (as done above) — ask
> your team's engineering docs for the exact local command if you need to set this up yourself. This
> is a local-development quirk only; a real staging/production server under a proper application
> server doesn't have this limitation.

---

## 9. Run History — comparing runs and re-running failures

Every completed run is kept, reopenable to its exact timeline and assertion view. Select two rows
(checkboxes) and **Compare selected** for a side-by-side diff that highlights only what changed. The
columns are labelled **Earlier** and **Later**, each side shows its status distribution and names a
failing rule with how many threads passed it (the screenshot predates these labels):

![The Compare runs dialog: two columns headed by timestamps, each showing "Login," "Create Fixture (1 slot)," and "Race: claim the fixture" with matching "assertions failed" outcomes and thread/avg-duration stats on both sides — no divergence flagged since both runs used the identical step configuration](images/workflows/16-run-compare-dialog.png)

<details>
<summary>⚙ Technical note</summary>

Steps are matched by their own persistent identity, not by position in the list. Comparing two runs
taken *between* an edit-and-resave of the Workflow — as would happen comparing a run from §7 against
one from §8, since the step was edited in between — shows "step not present in this run" on whichever
side the edited step's old identity doesn't exist, rather than misaligning the two lists. Comparing two
runs with no edit in between (as pictured above) aligns cleanly.
</details>

Expanding any run with a failed step reveals a re-run button. This suite has extract rules on two of
its three steps, so the button reads **Re-run from step 3** rather than **Re-run failed step(s)**.
(The screenshot below predates this: it still shows the old greyed-out button.)

Each step heading in an expanded run also carries a small restart icon (**Run from step N onward**)
that runs the Workflow from that step to the end as a new run, replaying the earlier steps that set
variables first. It is disabled while a run is in progress, and it is not shown for steps that are
skipped in runs or no longer in the Workflow.

![An expanded failed run: a grayed-out "Re-run failed step" button, the run's Shared Thread Variables, and its Login/Create Fixture/race-step detail below](images/workflows/17-history-rerun-disabled.png)

Re-running only the failed race step in isolation would mean racing against `{{fixtureId}}` — a fixture
a *previous* run already fully claimed, not a fresh one. So the button first replays the earlier steps
that set variables (Login and Create Fixture), once, then the failed race step, as a new run of its own.
Hovering it says how many earlier steps it replays: *"Replays 2 earlier steps that set variables, then
1 failed step, as a new run."* A suite with no extract rules keeps the plain **Re-run failed step(s)**.

Once at least three runs in the same environment have judged the exact same assertion rule with different outcomes, an amber
**Flaky assertions** banner appears above the history list, showing a dot-per-run pass/fail pattern for
that specific rule — this workflow's race step happened to fail consistently every time it ran against
the multi-worker backend, so no flakiness ever triggered here, but the mechanism is exactly the same
one used for a rule that only *sometimes* flips.

---

## 10. Who can do all of this

Unlike almost everything else in a project, Workflows have **no role restriction at all** — any
project member, regardless of role (Owner, Backend, Frontend, or QA), can create, edit, run, and
delete any Workflow. See [Project Settings, §5 — Members & Roles](project-management.md#5-members--roles)
for the full permissions table; Workflows and saved Examples are explicitly called out there as the one
deliberately looser area.

---

Back to [Endpoints & the API Contract](visual-guide-endpoints-and-contract.md) · on to the written
[Workflows (Scenario Suites) guide](scenario-suite.md) for the parts this walkthrough didn't need to
screenshot (starter templates in depth, per-thread assertion types, the "Continue on failure" nuance).
