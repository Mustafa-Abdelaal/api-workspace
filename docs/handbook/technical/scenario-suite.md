# Workflows — Technical Deep-Dive

Companion to the [Workflow user guide](../user-guide/scenario-suite.md). The product calls this feature "Workflow". Its API routes, tables and class names keep the older name "Scenario Suite" (a public-contract rename is not allowed, Rule 10), so this document uses that name only where it points at a route, table or class.

**A permissions note, since it stands out from the rest of the app:** creating, editing, and running a Workflow has no role restriction at all — every project member can do it, regardless of role. That's notably looser than Endpoints/Resources/Environments, where authoring is restricted to members with edit rights — Owner and Backend by default (see the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely)). Worth knowing if you're relying on roles to keep less-trusted members from firing large concurrent request batches against a target.

---

## The architectural boundary: the client is the only dispatcher

The single most important design fact about this module: **the backend never runs, schedules, or orchestrates any part of a Workflow.** Every thread of every step is fired directly from the browser or desktop app itself — the exact same request-dispatch mechanism described in the [Endpoints technical guide](endpoints.md#direct-vs-proxied-dispatch--the-actual-decision-logic) (direct or proxied, decided the same way), just fired many times at once via a standard "wait for a batch of things to finish" primitive rather than one at a time.

The backend's only involvement is passive: once a run finishes, the client sends the finished results over to be *saved* for history. The backend is a filing cabinet for this feature, not a driver of it.

This is a deliberate, explicit architectural rule for this codebase, not an accident of how it happened to get built — the project's own scope guardrails explicitly forbid backend-side request orchestration for this feature, specifically to prevent Workflows from organically growing into a full server-side job-scheduling/worker system, which is intentionally out of scope. Keeping execution entirely client-side also has a nice side effect for the feature's actual purpose: it's testing *your* target API's concurrency safety, not testing anything about Postboy's own backend, so there's no reason for Postboy's backend to sit in the middle of that measurement at all.

---

## Fan-out mechanics, precisely

- **Thread count is a per-step property**, not a per-suite one, even though a suite-level default exists. When a run executes, step 1 fires its own thread count, and the run *waits for every thread in that step to fully finish* (responses received, assertions evaluated, extractions applied) before step 2 begins. Steps never overlap with each other — only threads *within* one step are simultaneous.
- **Delay is a between-steps pause**, applied immediately before a step's threads fire (and never before the very first step, since there's nothing to wait after). It does not stagger threads within a step apart from each other — every thread in a step is launched in the same batch, at the same moment, deliberately, since staggering them would defeat the purpose of testing genuine simultaneity.
- **Concurrency override resolves per-step, falling back to the suite default.** If a step leaves its own thread count or delay blank, it inherits whatever the suite-level default is at run time (not baked in at authoring time) — so changing the suite-level default retroactively affects any step that hasn't explicitly overridden it.
- Every thread within a step sends the **exact same, already-interpolated request** — same URL, same headers, same body. There's no per-thread variation of the request's own inputs; what does vary per thread is *which slot in a batch it occupies* (used for the timeline visualization and the deterministic variable-merge order described below).

---

## "Continue on failure," precisely

The underlying stored value is inverted from the checkbox's label — checking "Continue on failure" sets a "this step is non-blocking" flag internally. What that flag controls is scoped tightly:

- **It never affects whether a step executes.** Every step in a Workflow always runs, in order, regardless of any earlier step's outcome. There's no "abort the rest of the run" behavior at all, on or off — a common assumption to walk in with, and worth correcting explicitly.
- **What it actually gates is inclusion in the run's overall outcome computation.** A step marked non-blocking can dispatch-fail or fail its own assertions freely without those failures counting toward the headline "Passed / Assertions failed / Run error" badge for the whole run. Its own per-step result is still recorded and shown — it's excluded from the *aggregate*, not hidden from the *report*.

---

## The assertion engine: a closed set, deliberately not a scripting language

This codebase's scope rules explicitly forbid building a programmable assertion DSL or scripting engine for this feature, and the implementation reflects that constraint directly: assertions are a **fixed, small set of structured rule shapes**, each with a defined set of operators, not an expression language and not arbitrary code. You compose instances of these five rule types — you cannot define a new one:

| Rule | Scope | Checks |
|---|---|---|
| `status` | Per-thread | Response status code, equals/not-equals |
| `field` | Per-thread | A JSON-path value exists / equals / not-equals |
| `arrayLength` | Per-thread | A JSON-path array's length, equals/at-most/at-least |
| `schema` | Per-thread | Response body against a Resource's contract, using `validateDrift`. `useRunScenarioSuite`'s `loadSchemaContracts` pre-fetches it per step: for the bound endpoint's own Resource, the root from `buildResponseRoot` (under `data`, list, paginator `links`/`meta`, the endpoint's extra fields — ADR 030) with the Resource and the built-in paginator lists for nested checks; for any other Resource, or on a custom step, the Resource's own fields at the body's root. A contract that fails to load fails the rule as "contract not loaded" instead of rejecting the run |
| `statusDistribution` | Batch (whole step) | Count of threads returning a given status, equals/at-least/at-most |

A `field` rule's expected value is genuinely typed — `42` and `"42"` are different assertions, compared with a strict equality check that does no coercion. Because the row editor is a text field, the form's two directions have to be exact inverses of each other: text is parsed as JSON with a fall-back to the raw string, and a stored *string* is therefore re-emitted **quoted** whenever its bare text would parse back as something other than a string (`"42"`, `"true"`, `"null"`, `""`). Without that, opening a suite and re-saving it untouched would silently retype the assertion and it would fail from then on.

The batch-level `statusDistribution` rule is what makes this feature capable of race-condition detection at all — a per-thread rule alone can only make a claim about one response in isolation; only an aggregate check across every thread in the step can express "exactly one of these fifty requests should have won."

---

## Pre-flight blocking — a dry run before the real one

Before any thread fires, a run performs a full dry pass over every step, simulating the same interpolation logic the real run will use, and collects every `{{variable}}` reference that still can't be resolved. This check considers not just the current Session/Environment/Project/Global scopes, but also any variable a *later* step is configured to extract — so a step that references a variable an *earlier* step in the same run will produce isn't incorrectly flagged as broken.

If anything remains unresolved anywhere across the whole suite, the entire run is blocked before a single request goes out — surfaced as its own distinct status, separate from a run that genuinely executed and then failed. This exists specifically to prevent a batch of concurrent threads from firing with a literal, un-substituted `{{token}}` string baked into a URL or header, which would otherwise produce a whole batch of confusing, misleading failures instead of one clear "you're missing a variable" message up front.

The same pre-flight fetches OAuth 2.0 tokens (ADR 026 §3). For every step whose effective auth is the Client Credentials grant and whose token variable is empty in every scope, it collects one config per token variable. It fetches each once, writes the token to the user's own override and then starts the run with that override in scope. That makes one token request per run, however many threads fan out, so a shared `401` can never set off a token request per thread. A failed fetch blocks the run with the provider's error, the same way an unresolved variable does. An Authorization Code step with an empty token variable blocks the run before any fetch, naming the token variable: a run never opens a sign-in. The token requests go to the browser-only journal, since they belong to no single endpoint. A run's persisted snapshot stays step results only. Runs never refetch on a `401`, and a step's dry run never fetches.

---

## Run outcome computation

A run that wasn't blocked pre-flight resolves to exactly one of four states, computed from every *blocking* (i.e. not "continue on failure") step's results:

- **`run_error`** — at least one blocking step never got a real HTTP response at all (a genuine dispatch failure — network, CORS, DNS, or similar — distinct from any actual status code the target server returned). This takes priority over an assertion-failure outcome: if a step never got a meaningful response, there was nothing for its assertions to meaningfully evaluate in the first place.
- **`assertions_failed`** — every blocking step got a real response, but at least one blocking step's assertions failed.
- **`passed`** — every blocking step's assertions (wherever configured) all passed.
- **`no_assertions`** — the run completed with real responses throughout, but no step anywhere configured any assertions at all — deliberately kept distinct from `passed`, since nothing was actually verified and reporting it as a pass would be misleading.

Non-blocking steps are entirely excluded from this computation — their dispatch failures and assertion failures cannot, by themselves, produce `run_error` or `assertions_failed` for the overall run. A secondary count of "how many steps had a failed assertion" is tracked alongside the primary outcome specifically so a genuine assertion failure in one step doesn't get silently swallowed just because an unrelated step's dispatch error already claimed the headline `run_error` badge for the run.

---

## Variable extraction: shared pool + persistent write, together

Each rule carries a `scope`: `workflow` (what a typed-in name gets, and the default for new rules), or `env`, `project` or `global` (what picking an existing variable gives, and what every rule saved before workflow scope existed keeps — a rule with no scope at all is `env`). The scope is part of the step's stored `extract` rules; adding `workflow` was an additive change, so no stored rule changed.

An extraction rule on a step does this when a thread's response comes back:

1. Writes the value into a **run-local "shared thread variables" pool** — visible immediately to any *later step in the same run*, and given the highest priority in the interpolation scope stack for the remainder of that run (freshest data wins over a Session override or whatever a persisted variable might already say).
2. A `workflow` rule stops there, apart from one client-only copy: the Workflow keeps the latest value of each workflow-scoped name for the browser session, in memory, so the Edit view's per-step **Send** can resolve it ahead of every other scope (one step's Send feeds the next). A Send reads only the names an *earlier* step still extracts into workflow scope, so a leftover value can't shadow a variable a rule now writes to, and a step can't read what only a later step extracts. The copy is cleared on logout and on login (which also stop any run in flight, and a response that lands afterwards writes nothing), and a deleted Workflow's copy is dropped. A run never reads that copy — it starts from an empty pool, like a Postman collection run — and nothing outside the Workflow does. The value is never sent to the server or shown in the Variables panel.
3. Any other rule also writes the value into its **real, persistent scope** (Environment, Project, or Global — except that an Environment/Project key the running user has personally overridden is written to their override instead, and that a member without the edit right writes every Environment value to their override for the governing environment (created if missing) and every Project value to their all-environments override (WF-ANY-01; `baseUrl` still needs the edit right), see the Project Settings technical guide's variable scope stack) — the actual variable store used everywhere else in the app, so the extracted value survives after the run finishes and even after you close the Workflow's tab, and is available to ordinary single requests too.

Inside the Edit view, a step's `{{variable}}` chips and autocomplete include the workflow-scoped names *earlier* steps extract, matching the pre-flight check above, so a name a step extracts doesn't show as unresolved in the steps after it.

When multiple threads within one step all extract the same variable key, the merge is deterministic: **the highest thread index wins**, not "whichever response happened to arrive first over the network." This matters because network response order is inherently non-deterministic between runs — using thread index instead means the same run configuration produces the same extracted-variable outcome every time, which matters if you're debugging a flaky test.

---

## The Concurrency Timeline: literal wall-clock anchoring

Each thread's fire and response moments are captured using a high-resolution, monotonic client-side timer. What makes the timeline genuinely useful for proving a race (rather than just looking suggestive) is that each thread's fire moment is anchored back to the run's real start moment — a genuine wall-clock timestamp captured once, right when the run began. That anchoring is what lets the hover tooltip show an absolute, literal time ("fired at 14:32:07.418, responded at 14:32:07.502") rather than only a relative offset that only means something inside one browser session. A literal wall-clock timestamp is portable — you can compare it against your target server's own logs, a database's `updated_at` column, or another observability tool entirely, which a purely relative number never lets you do.

---

## The Concurrency Fixture: an intentional, safe bug to practice on

The Concurrency Fixture is a tiny, purpose-built backend resource: a counter of remaining "slots," with a claim action that is **deliberately implemented without any locking or atomicity protection** — a genuine time-of-check-to-time-of-use (TOCTOU) race, left in on purpose. Multiple simultaneous claim requests can each read the same pre-decrement count before any of them has written back their own decrement, letting more requests succeed than the fixture's remaining slots should allow.

It exists purely as a safe, reproducible practice target — seed one with a known slot count, race its claim endpoint from a Workflow step with a `statusDistribution` batch assertion, and you get to see the entire detection pipeline (fan-out, timeline, batch assertion) prove a real race exists, without needing a genuine production bug on hand first, and without risking anything real.

---

## Frontend architecture for this module

- **Run state lives in its own dedicated client-side store**, separate from both the general authoring/UI store and the single-request execution store described in the Endpoints guide. A Workflow run's shape — steps × threads × assertions × extracted variables, tracked across an entire run's lifetime — is meaningfully more complex than either of those, so it gets isolated rather than bolted onto either existing store.
- **A Workflow is its own workspace tab, not a dialog** — the authoring draft (form fields, dry-run results, collapsed step state) lives in the general UI store, keyed per tab id exactly like an endpoint tab's request draft, so switching away to another tab and back leaves an in-progress edit untouched. The editor reports the draft's state to the tab as `saveStatus` (the draft's save payload compared, keys sorted, with the saved Workflow's), so the tab dot, the close prompt (discard only — `closeTab` keeps a draft, so Discard drops it explicitly), the logout prompt and the reload warning cover Workflow tabs like endpoint tabs. An unsaved new Workflow's tab id is a client-only temp id, swapped for the real persisted suite id once the create request succeeds; unlike endpoint/project tabs, Workflow tabs are excluded from cross-reload tab restoration, since an unsaved draft has nothing meaningful to resume after a refresh.
- **What a run saves is masked first** (UX-workflow-secrets-in-run-history). `useRunScenarioSuite` records each step's request line (`ScenarioStepRun.request`: method and the URL with the effective auth's credential query param masked by `redactSharedRequest`) and keeps the credential values each step sent on the live run (`sentCredentials`, from `sentCredentialValues`: the `Authorization` value with and without its scheme, the API-key header or query value; never saved). Before `POST /scenario-suites/{suite}/runs`, `redactRunForHistory` (`lib/scenarioRunRedaction.ts`) stores every secret run variable as `[redacted]` — a name `looksSecretLike` (`lib/headerDedupe.ts`, the Variables panel's heuristic) or a key `workflowSecretVariableKeys` finds in a step's auth fields, `Authorization`/API-key header or credential-like extract path — and replaces that value, the sent credentials and the string values of credential fields in JSON responses (names compared ignoring case, `_` and `-`: `access_token`/`accessToken`, `refresh_token`, `id_token`, `api_key`, `client_secret`, `token`, `password`, `secret`, `auth_token`, `session_token`) in every response body, request URL, assertion label and other variable. Every body is masked one string literal at a time (scanned with an unrolled regex, so a multi-MB literal can't overflow the stack): each literal is decoded, so any escaping (`\/`, `\u002b`) matches, and only a literal holding a secret is re-encoded; in valid JSON, numbers and every other byte stay as received. Credential fields are found by scanning `"key": "value"` pairs, so a body `JSON.parse` rejects (cut off at the size cap, NDJSON, a BOM) is covered too, and such a body also gets a plain-text pass. Labels are matched as plain text, a URL also in its percent-encoded spelling; values under 6 characters are not searched for. If masking a body fails, it falls back to the plain-text pass, so it never stops a run from rendering or saving. The Run view rebuilds its copy through a `RunRedactionCache`, re-masking only the steps the store replaced. The live store keeps the real values; the Run view builds the same masked copy History saves (same variables, same sent credentials), and a thread detail reveals the raw one. Its "N × this response" grouping compares the masked bodies. The backend validates `steps.*.request` (`method`, `url`) and stores it like the rest of the client-written snapshot; earlier runs are not rewritten.
- **Step reordering** is drag-and-drop, backed by a standard accessible sortable-list interaction pattern, persisting the new order as soon as you drop a step.
- **The same pure calculation logic powers both a live, in-progress run and historical replay.** Run outcome computation, assertion evaluation, and variable-merge logic are written as self-contained functions fed by whatever step/thread/response data they're given — the live Run tab view and the "reopen a past run from History" view call the exact same functions on the exact same underlying data shape. This guarantees the two views can never disagree about what a given run's outcome actually was, since there's only one implementation of "what does this data mean," not two that could drift apart from each other over time.
- **Pre-flight simulation and the real run share the same request-building logic** — the dry-run pass isn't a separate, simplified approximation of interpolation; it's the identical code path used for the real thing, just without actually sending anything. That's what makes the pre-flight check trustworthy: it can't miss something the real run would have hit, because it isn't a second, parallel implementation that could diverge from the first.
- **An endpoint step stores the endpoint's path, never a host** (UX-workflow-step-host-frozen, ADR 037 §6.1). Picking an endpoint copies `endpoint.path` into `scenario_steps.url` (an absolute endpoint path is kept as-is); the request builder shared by Send, the dry run and the real run puts the project's Base URL in front of any relative URL, resolved from the run's own governing environment. So one Workflow follows the environment that runs it, and a developer working on a private environment can't publish its host into a shared Workflow. The card and the Run plan show the URL resolved with the run's own scope list, Session included (`resolvedStepUrl`, `useWorkflowUrlContext`), deciding the host the way the builder does: absolute after substitution keeps its host, and the path keeps its `{{variables}}` as written; nothing about the stored shape changed (`url` was already any string up to 2048 characters, and custom steps could already be relative). Steps saved before this still hold the host of the environment active when they were picked: `stepEndpointDivergence` flags their URL, and `frozenStepHost` matches it against the Base URL resolved for each of the project's environments (`useEnvironmentBaseUrls`, one cached variable list per environment, fetched only while a bound step's URL is absolute, each base normalised the way `combineBaseAndPath` wrote it), so the divergence note offers **Use the environment's Base URL**, which writes the endpoint's path back (`unfreezeStepUrl`) into the draft and moves focus to the step's mode toggle. There is no migration and no bulk rewrite: saved data changes only when a member clicks it and saves.
