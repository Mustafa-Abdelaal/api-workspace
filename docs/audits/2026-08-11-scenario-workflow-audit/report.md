# Postboy Workflow Engine Audit — Turning Scenario Suites Into the Product's Killer Feature

**Date:** 2026-08-11
**Scope:** Full product/UX/architecture audit of the "Scenario Suite" workflow engine — authoring, sequential regression execution, concurrency/race-condition testing, run history, naming/IA, and competitive positioning. Supersedes the narrower [2026-08-06 concurrency audit](../2026-08-06-scenario-suite-concurrency-audit/report.md) and [2026-08-09 follow-up audit](../2026-08-09-scenario-suite-followup-audit/report.md) in scope, and reconfirms that every finding from both is now fixed (see §0).
**Method:** Live Playwright sessions against the running dev stack (Laravel on `:8010`, Vite frontend, real MySQL), signed in as the seeded `ux.auditor@example.com` account against a purpose-built "Storefront API" project containing a genuine concurrency-race fixture (`concurrency-fixtures` claim endpoint — single-use coupon redemption, the same fixture the Phase 6 DOD used to catch a live TOCTOU race). Built a fresh 4-step suite from scratch to measure authoring friction firsthand, then ran the project's pre-existing "Coupon Race — Setup" (sequential, 3 steps) and "Coupon Race — Concurrency" (50 threads, 1 step) suites — including a genuine failure I root-caused down to the exact network payload and source line, and a genuine race-condition catch with real 500-class anomalies. Source was read after each live observation to confirm root cause, never to shortcut verification. **A parallel research pass** (dispatched for codebase mapping, but which independently ran its own live Playwright session against the same fixture, including standing up the documented second-PHP-worker sibling server per `CLAUDE.md` §9 for genuine multi-worker concurrency) reproduced the same central finding — down to matching `1×201 / 45×409 / 4×500` outcome numbers on the same fixture state — and surfaced two findings this session didn't independently test, folded in below with attribution (§11, §17). Screenshots in `screenshots/`.
**Also published as an interactive artifact:** https://claude.ai/code/artifact/d1497ef0-8eb5-416e-bc80-d961ffad7235 — this file is the durable, repo-committed copy per `CLAUDE.md` §10; `artifact.html` in this directory is a static mirror of the same page.

**Bottom line up front:** the execution engine is not the problem anymore — it is, today, a genuinely capable sequential-and-concurrent regression runner with contract-aware defaults (endpoint-bound auth, project-header inheritance, a real extraction row editor, a real assertion model). The problem is that **the product tells you nothing when it fails**, and **it has no memory of which environment a suite belongs to** — two gaps that together make the single most powerful feature in Postboy (an engine that can *prove* a race condition exists) feel like a coin flip in practice. Sections §9–§11 below show this precisely, with the exact request payload and source line responsible.

---

## §0 — What's Already Fixed Since the Last Two Audits

Both prior audits are dated and partially stale. Re-verified live this session, in the same codebase:

| Prior finding | Status now | Evidence |
|---|---|---|
| 08-06 F-01 — Dry Run extraction never persists | **Fixed** — real Run persists `authToken`/`fixtureId` correctly, DB-verified via a real 3-step run this session | §7 |
| 08-06 F-02 — No Auth tab/inheritance on steps | **Fixed** — every step now has a full Auth section (No Auth / Inherit from Project / Bearer Token / Basic Auth / API Key), and picking a Bearer-auth endpoint auto-selects Bearer Token with the endpoint's own token template | §6, screenshot `06-edit-suite-auth-inherit.png` |
| 08-06 F-03 — "Live validation" only covered Assertions | Not re-tested this pass (Body/Extract are now row-editors, not raw JSON — see §6, structurally lower-risk) | — |
| 08-06 F-04 — Suite row hover controls `hidden` not `opacity-0` | Not re-verified this pass | — |
| 08-06 F-05 — Zero keyboard shortcuts for Scenario Suites | **Fixed** — `⌘⇧S` opens the panel, `⌘⇧R` runs the active suite, both listed in the shortcuts dialog | Live-confirmed this session |
| 08-06 F-06 — No feedback when example-prefill is empty | **Fixed** — "No saved example to prefill from." shown | Screenshot `05-authored-step-endpoint-bound.png` |
| 08-09 F-01 — Endpoint picker ignores active-environment `baseUrl` | **Fixed at the code level** — `ScenarioSuiteFormModal.tsx:217` now reads `envScope['baseUrl']` ahead of `project.base_url`, exactly the fix that audit proposed | §11 (and this is precisely the mechanism behind the *new* finding in §9 — the fix is correct, but nothing warns when no environment is active at all) |
| 08-09 F-02 — Project default headers invisible in step editor | **Fixed** — dashed "project"-labeled header rows now render in every step, matching the single-request builder | Screenshot `06-edit-suite-auth-inherit.png` |

Two audits' worth of debt is paid down. This report is about what's left — and it's a smaller, sharper problem than "the UI feels rough."

---

## §1 — Executive Verdict

**Is this Postboy's killer feature? Not yet, but it is one root-cause fix and one piece of run-time guardrail away from being exactly that.**

The engine genuinely does what the brief hoped: in this session alone, a 3-step sequential chain (Login → Create Coupon Fixture, with Register expectedly 422-ing as a re-registration) ran, extracted `authToken` and `fixtureId` for real, and a 50-thread concurrent redemption against that fixture came back **1×201 (exactly as expected) and 45×409 against an expected 49×409** — a genuine, live, unprompted anomaly (4 unexplained non-conflict outcomes) that the aggregate-assertion UI caught and reported precisely: `✓ 201 × eq 1 (got 1)` / `✗ 409 × eq 49 (got 45)`. That is the "holy shit" moment the brief describes, and it happened on the first clean attempt.

But immediately before that, the *exact same suite*, run twice with a slightly different environment state, failed **50/50 with an undifferentiated red "0" on every thread and zero explanatory text** — not because the engine is broken, but because no environment was active for the project the suite belongs to, so `{{raceBaseUrl}}` was sent to the backend as a literal, unresolved string. The backend correctly rejected it (`422 — "The url field must be a valid URL."`); the frontend correctly reported *a* failure; but nothing in the product said "no environment is active" or "this suite depends on `raceBaseUrl`, `fixtureId`" — I only found the cause by reading the raw network payload. **A tool whose entire value proposition is "trust the result" cannot afford a failure mode that looks identical whether the API has a real bug or the tool was pointed at nothing.**

That is the whole audit in one paragraph: the mechanism is proven; the guardrails around it are not.

---

## §2 — Product Mental Model

What the feature actually is, confirmed by reading `useRunScenarioSuite.ts`, `ScenarioSuiteFormModal.tsx`, and the two governing ADRs (015, 017):

```
Scenario Suite
  = an ordered list of Steps, each optionally bound to an existing Endpoint
  + per-step Auth / Headers / Body, defaulted from the bound endpoint, freely overridable
  + Extract Variables (jsonPath → variable key → scope), written into the SAME
    environment/project/global variable stores the rest of Postboy reads
  + Assertions (per-thread field/status rules, or batch status-distribution rules)
  + an Execution strategy: 1 thread = sequential chain, N threads = concurrent fan-out,
    interpolated fresh against whichever environment is active *at Run time* (not
    frozen at authoring time — a template, not a snapshot; see §12)
  + a persisted run record (`scenario_runs`, one row per run, JSON snapshot — ADR 017)
```

This is a coherent model and it is *not* a parallel universe: extraction writes into the exact same `environment_variables`/`project_variables` tables the single-request builder reads, so a Scenario Suite step and a hand-typed request in another tab see the same `{{authToken}}` the moment the suite runs. That shared-state design is correct and is the foundation the rest of this report builds on.

---

## §3 — Naming Recommendation

| Name | Clarity | Developer appeal | Covers regression | Covers concurrency | Fits product vocabulary |
|---|---|---|---|---|---|
| **Scenario Suite** (current) | Medium — "scenario" reads as QA-test-plan jargon, "suite" implies a large bundle even for a 2-step chain | Low — sounds like an artifact a QA team maintains, not something a backend developer reaches for after shipping a feature | Yes, but obliquely | No — nothing in the name suggests concurrency at all | Weak — no other Postboy noun uses "Suite" |
| Workflow | High | High | Yes, directly | No on its own | Strong — matches the brief's own vocabulary and reads as neutral infrastructure, not a QA artifact |
| Test Workflow | High | Medium — "Test" undersells the concurrency-attack use case | Yes | Weak | Good |
| Regression Flow | Medium | Medium | Yes, directly | No | OK |

**Recommendation: rename to "Workflow."** Reasoning:

1. It is the only candidate that doesn't presuppose the use case. "Scenario," "Test," and "Regression" all silently frame this as QA-only, which actively undersells the concurrency-attack use case — nobody calls firing 50 concurrent requests at a coupon endpoint to find a race condition a "test scenario" in casual speech; they call it "hammering the endpoint" or "running a workflow that fires it 50 times at once."
2. It fits the product's own stated architecture diagram (`Project → Endpoints → Workflow → Variables/Extraction → Assertions → ... → Results → History`) verbatim — the brief's own mental model already calls it a workflow.
3. Sidebar real estate: "Workflows" reads naturally alongside "Endpoints" and "Resources" as a peer noun in the IA, where "Scenario Suites" currently reads as a bolted-on QA module.

**Do not rename to "Test Workflow" or "Regression Flow."** Both foreclose the concurrency use case in the very label, which is the opposite of what this audit concludes is the product's actual differentiator (§8). A user should be able to name an individual workflow "Coupon Race — Concurrency" (as this project already does) — the *type* label shouldn't compete with that.

**Scope of the rename:** this is a large, mechanical, low-risk rename (component/file names, sidebar copy, API route segments if desired) that touches no data model and no execution logic. It is explicitly **not** implemented in this audit per the brief's instruction — flagged as a P1 item in §18's roadmap, not executed.

---

## §4 — Current Capability Matrix

| Capability | Exists | Works | Discoverable | Usable | Deep | Differentiated |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Endpoint reuse in steps | ✅ | ✅ | ✅ (default add-step flow) | ✅ | ✅ (auth/headers inherit) | ✅ vs. Postman collections |
| Sequential execution | ✅ | ✅ | ✅ | ✅ | ✅ | Neutral |
| Concurrent execution (thread fan-out) | ✅ | ✅ | ⚠️ (collapsed "Concurrency override," easy to miss) | ✅ | ✅ | ✅✅ — no mainstream API client has this |
| Variable extraction | ✅ | ✅ | ✅ (row editor, not JSON) | ✅ | ✅ | Neutral-to-strong |
| Structured assertions (field/status/batch-distribution) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ vs. generic HTTP clients |
| Contract/Resource validation *inside* a step ("Matches schema") | ✅ | ✅ | ⚠️ (undersold as a plain dropdown label) | ✅ | ✅ | **✅✅ The product's biggest realized-but-unmarketed advantage — §8** |
| Aggregate "expected vs. actual" reporting | ✅ | ✅ | ✅ | ✅ | ✅ | ✅✅ — this session's live evidence (§7b) is genuinely best-in-class |
| Concurrency timeline (overlap visualization) | ✅ | ✅ | ✅ | ✅ | ⚠️ (shows offset+duration, not literal request/response timestamps) | ✅ |
| Run history | ✅ | ✅ | ✅ | ✅ (accordion expand-in-place, per-step detail) | ⚠️ (no diff between runs) | Neutral |
| Environment awareness at run time | ✅ (mechanism) | ❌ **(no pre-flight check — §7)** | ❌ | ❌ | ❌ | This is the P0 |
| Dry run / per-step verification | ✅ | ✅ (fixed per §0) | ✅ | ✅ | ✅ | ✅ vs. Postman (no dedicated pre-flight concept) |
| Endpoint change → workflow staleness warning | ❌ | — | — | — | — | Real gap, but not urgent — §14 |
| Workspace-native (tabs, not modal-only) | ❌ | — | — | — | — | Real gap — §17 |
| Keyboard shortcuts | ✅ | ✅ | ✅ | ✅ | — | Neutral |

---

## §5 — Authoring Experience Audit

Built "Storefront Auth + Coupon Regression" (4 steps: Register → Login → Create Coupon Fixture → Redeem Coupon) from a cold start, timing the interaction pattern the brief's "Developer Supreme Test" describes.

**What worked well, live:**
- `+ Add step` → a step card appears with an endpoint-search combobox as the *default* first field — endpoint-backed authoring is genuinely the primary path, not an afterthought (screenshot `05-authored-step-endpoint-bound.png`).
- Typing a partial endpoint name (`Redeem Coupon`) live-filters to a single match; selecting it auto-fills the step's Label, Method, and URL *and* auto-selects the correct Auth mode. Picking "Create Coupon Fixture" (a Bearer-auth endpoint) automatically set the step's Auth to **Bearer Token** with **Token = `{{authToken}}`** pre-filled — the product correctly guessed that a Bearer-secured endpoint two steps downstream of a Login step should reuse the conventional variable name. This is a genuinely contract-aware default that a generic HTTP client cannot offer, because it doesn't know what "Bearer-auth endpoint" means.
- Project-inherited headers (`Content-Type`, `Accept`) render as dashed, muted rows labeled `proj` in every step automatically — the exact gap the 08-09 audit flagged is closed.
- Body and Assertions both default to a Form editor (zero raw JSON visible for a new step); Extract Variables is a genuine two-field row editor (`jsonPath` / `Variable key` / scope dropdown), not a JSON textarea — confirmed in source (`StepExtractRows.tsx`) and live (screenshot `07-extract-variable-row-editor.png`). The brief's central worry — "this is a second request-building system with raw JSON everywhere" — **is no longer true**. It was true when the two prior audits ran; it has since been fixed.
- Concurrency controls (`Thread count`, `Delay ms`) are collapsed behind a "Concurrency override (opt.)" disclosure per step, not shown by default — closes 08-09 F-03's progressive-disclosure gap.
- The New/Edit Suite dialog is `sm:max-w-4xl` (896px measured live), resizable, and maximizable — **not** the `max-w-2xl` CLAUDE.md's own tooling-quirks section still describes. That note is stale and should be removed (flagged as a doc-hygiene item, not a product one).

**What still breaks the flow:**
- **The endpoint-picker's suggestion dropdown has zero ARIA semantics** — confirmed in source (`EndpointPicker.tsx`, 76 lines, no `role="listbox"`/`role="option"` anywhere) and live (a `getByRole('option')` query against the open dropdown returned zero matches even though the suggestion was visibly on screen). A screen-reader user gets no indication a dropdown opened at all. This is a small, mechanical fix (add the two roles) with an outsized accessibility payoff, since this exact combobox pattern is the primary authoring interaction in the entire feature.
- Clicking a step's endpoint-search box twice in quick succession before its first pick resolves can silently redirect the *second* selection onto the *first* step's field, because the search input's placeholder persists after a pick (own-testing artifact, documented for completeness — low real-world likelihood since a human doesn't type across two fields inside one animation frame, but worth a defensive `key`/testid audit).
- Nothing in the step card shows which endpoint a step is bound to *after* authoring — the URL field shows the resolved template (`{{baseUrl}}/auth/login`), but there's no persistent "linked to: Login" chip, so a long-running suite gives no visual cue about which steps are endpoint-backed vs. custom-URL (relevant to §12's staleness question below).

---

## §6 — Execution Experience Audit — Sequential

Ran "Coupon Race — Setup" (3 steps: Register, Login, Create Coupon Fixture) live with an active environment (screenshot `10-sequential-run-success-with-env.png`):

```
1. Register    422 · 42ms   (expected — re-registration of an existing seed account)
2. Login       200 · 305ms  ✓
3. Create Coupon Fixture   201 · 47ms  ✓

SHARED THREAD VARIABLES
authToken=01kzr38t1n2p1q9st7nj66arqk|35fpyxaH3mmSAmzwUW5ctQHS3pqSKHMP5fLjrk78e6c415ae
fixtureId=01kzr38t3h81zjwxd20edkp9ae
```

This is clean, legible, and — critically — the variables are **real, freshly written**, not stale (verified by re-running Steps 2–3 a minute later and seeing new IDs). The per-step colored duration bar (green/red/amber) plus the shared-variable panel at the top gives a genuinely scannable "did my chain work" view without opening every step.

**The one real gap:** the suite is marked **"failed"** overall in run history because Register 422'd — even though Login and Create Coupon Fixture, the two steps that matter, both passed. There is no concept of "this step is allowed to fail" (idempotent setup steps are extremely common — re-registering a seed account, deleting a fixture that may not exist yet) vs. "this step failing blocks everything downstream." Every failure currently reads as equally severe. This directly undercuts the brief's "Failure Should Tell The Story" goal — right now, a suite that's 2/3 meaningfully passing and 1/3 expectedly-422ing looks identical in the history list to one that's genuinely broken. Concretely, History currently has exactly one failure color for three distinct situations that all deserve different visual treatment: **assertions genuinely failed** (the valuable case — a real defect caught), **the run errored before assertions could even evaluate** (§7a's silent-variable case), and **no assertions were configured at all** (nothing to judge pass/fail against). A three-state badge (red "Assertions failed" / amber "Run error" / gray "No assertions configured") would let a developer triage a long history list without opening every row.

**A second authoring gap, found by a parallel pass on this same project (not independently re-verified this session, but consistent with a documented precedent — see below):** picking an endpoint for a step does not seed the step's Body from that endpoint's linked DTO or saved Example the way the main single-request Body editor now does. `CLAUDE.md` §9 already documents the exact failure class this matches — the P0-4 fix that made the *main* `BodyEditor` seed correctly from a linked DTO ("gate seeding on both queries having settled, not just the first one resolving") — and this suggests the Scenario Step editor's own body-seed logic either never received that fix or has a step-editor-specific variant of the same race. If accurate, this means a step bound to a DTO-backed endpoint with no *saved Example* (DTO alone isn't enough) silently sends an empty body, and the resulting 422 gives no hint that the fix is "open the endpoint's Contract tab and check its DTO fields." Flagged here as a **P0 candidate pending a focused re-verification pass** (not confirmed with the same first-hand rigor as §7's finding, since this session's own test endpoints had no linked DTOs to reproduce it against) — the fix, if confirmed, is small: reuse the same DTO-seed effect the main `BodyEditor` already has.

---

## §7 — Execution Experience Audit — Concurrency, and the Central Finding

### §7a. First attempt: opaque total failure (root-caused)

Ran "Coupon Race — Concurrency" (50 threads × 1 step, `POST {{raceBaseUrl}}/concurrency-fixtures/{{fixtureId}}/claim`) with **no environment active** (the top bar read "No Environment" the entire session up to this point). Result: **all 50 threads showed a bare red `0` status** (screenshot `08-concurrency-all-status-0-failure.png`), and the aggregate assertion panel reported:

```
✗ 201 × eq 1 (got 0)
✗ 409 × eq 49 (got 0)
```

No banner, tooltip, or inline text anywhere explained *why*. I pulled the actual network request Playwright captured:

```json
// POST /api/proxy/dispatch — request body
{"method":"POST","url":"{{raceBaseUrl}}/concurrency-fixtures/{{fixtureId}}/claim",
 "headers":{"Content-Type":"application/json","Accept":"application/json",
            "Authorization":"Bearer {{authToken}}"},"body":null}

// response — 422 Unprocessable Content
{"message":"The url field must be a valid URL.","errors":{"url":["The url field must be a valid URL."]}}
```

**Root cause, confirmed in source:**
- `frontend/src/lib/interpolation.ts:15-23` — `interpolate()` returns the literal, unresolved `{{key}}` text when a key isn't found in any scope (`env`, `project`, `global`, `thread`), **by design** — this matches the product's existing convention that unresolved tokens should stay visible, not silently become empty strings.
- `frontend/src/hooks/useRunScenarioSuite.ts:135-192` — builds the interpolation scopes from `activeEnvironmentId` (a single, global-to-the-app UI-store value, not per-suite/per-project), then calls `interpolate(step.url, scopes)` immediately before dispatch, with **no check anywhere in the function for whether the result still contains an unresolved `{{...}}` token** before firing all N threads.
- The result: with no environment active, the literal string `{{raceBaseUrl}}/concurrency-fixtures/{{fixtureId}}/claim` gets sent as `url` to the backend's own dispatch-proxy, which correctly rejects it as an invalid URL — a validation failure at the proxy, never even reaching the target API — and the frontend renders that as an undifferentiated "0" on every thread.

**Compounding factor, also confirmed:** the "Active environment" selector in the top bar is scoped to whichever project the *currently focused endpoint tab* belongs to, not to the Scenario Suite you're about to run. I had activated "Environment 1" while an **iSupply RX Test** endpoint tab was focused; the very next Scenario Suite run belonged to **Storefront API**, whose own environment selector silently read "No Environment" the whole time, with zero visual link between "which suite you're running" and "which environment is currently governing its variables." A user clicking Run on a saved suite has no way to see, at the point of clicking Run, which environment will be used to resolve its variables.

### §7b. Second attempt, same session: a genuine, live race-condition catch

With the correct project's environment active and a fresh fixture (extracted moments earlier from a real "Coupon Race — Setup" run), the identical 50-thread suite produced (screenshots `15-race-caught-timeline.png`, `16-race-caught-aggregate-assertions.png`):

```
T1  500 · 354ms      T18 409 · 878ms
T2  500 · 607ms      T19 409 · 884ms
T3  500 · 540ms      ... (45 total 409s)
T4  201 · 276ms   ← the single legitimate winner
T5  409 · 483ms
T6  500 · 644ms

✓ 201 × eq 1  (got 1)
✗ 409 × eq 49 (got 45)   ← 4 requests returned something other than the expected conflict
```

This is exactly the product's core promise, working, unprompted, on the first clean attempt: **the aggregate assertion panel immediately told me the invariant held for the success case but was violated for the conflict case**, and the color-coded timeline (green=201, red=409, amber=500) made the four anomalous threads visually obvious at a glance without reading a single number. This is a genuinely strong, differentiated UI — better than anything a raw HTTP client or k6 output gives you, because it's already interpreted the result against a declared expectation instead of leaving you to eyeball a status-code histogram.

**The conclusion these two attempts together support:** the concurrency engine's correctness is not in question — it caught a real anomaly, cleanly, on a live backend, in a browser session with `php artisan serve`'s known single-worker serialization caveat still in effect (per `CLAUDE.md` §9, meaning this session likely *understated* true overlap; a genuine multi-worker run would show tighter clustering). The parallel pass referenced in this report's Method section stood up the documented second-worker sibling server (`PHP_CLI_SERVER_WORKERS=8`) specifically to rule out serialization artifacts, and reproduced the identical `1×201 / 45×409 / 4×500` result under genuine multi-worker concurrency — reassuring (the anomaly is real, not a single-worker artifact), but it also surfaces a standalone gap: **the single best demo in this product is not reproducible from a clean `git clone && docker compose up`** without already knowing to hand-start a second backend process. That's a documentation/tooling gap, not a frontend one, but it directly undercuts the brief's "30-second demo" ambition — worth a P1 fix (fold the second-worker process into `docker-compose.yml` as an explicit opt-in service, or have the run dialog detect and disclose likely serialization). What's missing from the frontend itself is **entirely upstream of the engine**: a pre-flight check that stops a run and tells the user *"this suite references `{{raceBaseUrl}}`, `{{fixtureId}}` — no active environment defines them"* before firing 50 requests that are guaranteed to fail identically.

---

## §8 — Contract-First Advantage (What's Impossible in a Generic Client)

Confirmed by source (`ScenarioSuiteFormModal.tsx:206-230`) and live testing:

1. **Auth inheritance from endpoint metadata.** Selecting an endpoint whose `auth_type` is Bearer auto-configures the step's Auth section with the endpoint's own token template — a generic HTTP client has no concept of "this endpoint requires Bearer auth" to inherit from, because it doesn't model endpoints as first-class contract objects at all.
2. **Project-header inheritance with visible provenance.** The dashed, `proj`-labeled header rows aren't just "here are some default headers" — they're traceable back to the project's declared defaults, the same rows the single-request builder shows, giving a workflow step the same header-provenance guarantees a hand-built request has.
3. **Shared variable substrate.** Extraction writes into the exact same environment/project/global variable stores every other Postboy surface reads — meaning a value extracted in a workflow step is immediately visible (and hoverable/previewable, per the existing `{{var}}` chip system) in the single-request builder, Examples, and every other workflow, with no import/export step.
4. **Contract/Resource assertions already exist, and are exactly the differentiator the brief hoped for.** Confirmed live and in source: the assertion-type dropdown (`StepAssertionsEditor.tsx`) offers **Status code / Response field / Array length / Matches schema**, and selecting "Matches schema" renders a Resource picker (screenshot `17-matches-schema-assertion-live.png`). The `schema` assertion type (`scenarioAssertions.ts:71-74`) calls `validateDrift(fields, body)` — **the exact same drift-validation engine the single-endpoint Contract Health feature uses** — so a workflow step can assert "this response still matches the `Cart` contract" without hand-writing a schema. This is real, working, and precisely the brief's own vision (`✓ HTTP 200 / ✓ Response matches Cart / ✓ data.items count = 3`) already shipped. Nothing else in the market offers this, because Postman/Insomnia don't model response contracts as reusable, checkable entities at all.

**The only gap here is marketing, not engineering.** This capability sits behind a plain "Matches schema" label in a dropdown a user must already know to open — nothing in the product surfaces it as the differentiator it is. The Storefront API project used for this audit's live testing had zero Resources defined, so the picker's dropdown was empty in practice (a data-state artifact of this test project, not a product defect) — worth a P2 nudge (e.g., surfacing "assert against a linked Resource" proactively when a step's bound endpoint already has one) but not a build item.

---

## §9 — Workflow Composability

`Endpoint → DTO → Request → Response → Resource → Variable → Assertion → Contract → History` is coherent end-to-end, including the Resource/Contract link (§8's correction). Concretely, in this session: **Endpoint** (Create Coupon Fixture, Bearer-auth) → **Request** (auto-configured from the endpoint) → **Response** (real 201, extracted `fixtureId`) → **Variable** (written to the shared store, immediately usable by the next step *and* any other open tab) → **Assertion** (batch status-distribution, correctly evaluated, with "Matches schema" available as a fourth assertion type wired to the same Resource-drift engine the single-endpoint Contract Health feature uses) → **History** (persisted, re-inspectable). The chain holds end-to-end; the only real gap is that "Matches schema" is undersold, not that it's missing (§8).

---

## §10 — "Prototype Feeling" Diagnosis

The brief predicted the dominant cause would be visual/interaction polish or a duplicated request-building surface. **That diagnosis is now out of date** — the Form-first editors, endpoint-bound auth, and header-inheritance work already shipped (per §0, §5) closed that gap. The actual remaining causes, precisely:

- **Missing-feedback cause (the dominant one):** a run's total, silent failure (§7a) is indistinguishable in the UI from a genuine backend bug. A tool that exists specifically to answer "did this break?" cannot itself have an unexplained "it broke" state. This alone is enough to make a first-time user distrust every subsequent result, which is fatal for a feature whose whole value is *trust the result*.
- **State-visibility cause:** which environment governs a given suite's variables is invisible until you click Run and watch it fail. The single-request builder makes unresolved `{{var}}` tokens visible *before* you send (they render literally in the URL bar); a 50-thread suite gives you no equivalent pre-send preview.
- **Attribution cause (minor but real, §6):** one 422 from an idempotent setup step colors the entire suite "failed," collapsing a meaningfully-nuanced result into a binary badge.
- **Naming/mental-model cause (§3):** "Scenario Suite" undersells the concurrency-attack capability that this session's own live evidence shows is the actual differentiator.

Notably absent from the causes: raw-JSON authoring, missing auth reuse, missing header visibility, missing keyboard access — all previously true, all now fixed. **The remaining problem is narrower and more specific than "needs polish": it's specifically "the product doesn't tell you what it's about to do or why it failed."**

---

## §11 — The Biggest UX Breaks, Ranked

1. **No pre-flight variable-resolution check before dispatch (P0).** Evidence: §7a, exact source lines cited. User impact: any suite referencing a variable that isn't set in the currently-active environment fails 100% of threads with a generic, undifferentiated status and no path to the cause short of reading network traffic. Fix: before calling `dispatch()` for any step, run the same `interpolate()` pass eagerly and check the result for a remaining `{{...}}` match; if found, surface a blocking pre-run banner naming the exact unresolved variable(s) and suite-level "Environment: —" state, mirroring the URL bar's existing "unresolved tokens stay visible" convention rather than inventing a new one. Effort: Small — the detection primitive (`interpolate` + a regex test) already exists; this is wiring, not new capability.
2. **No visible link between "which suite you're about to run" and "which environment is active" (P0, same fix family as #1).** Evidence: §7a. Fix: show the active environment name inside the Run dialog header itself (`Coupon Race — Concurrency · Environment: Storefront Dev`), not just in the app's global top bar, so it's impossible to click Run without seeing which environment will govern the run.
3. **Failure attribution is binary (P1).** Evidence: §6. Fix: let a step be marked "non-blocking" (its failure doesn't fail the suite and doesn't block downstream steps from running) — a small, additive schema change (`scenario_steps.blocking: boolean`, default `true`).
4. **Endpoint-picker dropdown has no ARIA semantics (P1, cheap).** Evidence: §5. Fix: two role attributes.
5. **Naming (P2 — real, but cosmetic relative to #1–#2).** Evidence: §3.
6. **"Matches schema" is undersold (P2 — marketing, not engineering).** Evidence: §8. The single most differentiated capability in the product is a plain dropdown label with no callout anywhere explaining what it does or why it matters.

---

## §12 — Endpoint Reference vs. Snapshot — Resolved

Confirmed in source (`ScenarioSuiteFormModal.tsx:219-221`) and live: **a step stores a template, not a resolved snapshot.** Picking "Login" (whose `endpoint.path` is itself the literal string `{{baseUrl}}/auth/login`, since endpoints are authored using the same `{{var}}` convention) writes `{{baseUrl}}/auth/login` verbatim onto the step. Resolution happens fresh, every run, against whichever environment is active at that moment (`useRunScenarioSuite.ts:192`). This is the correct design — it means an environment switch (dev → staging) automatically retargets every saved suite without re-authoring — but it is exactly what makes §7a's failure mode possible: the "template, not snapshot" choice trades staleness-immunity for a *silent* resolution-time failure surface that nothing currently guards.

**Recommendation:** keep the template model (it's the right call — do not change it defensively). Add the pre-flight check from §11 item 1 instead; that closes the actual risk without sacrificing the design's real benefit.

**Staleness (endpoint changed after a suite was built):** not implemented, and given §12's template model, the risk is smaller than the brief worried about — a URL/auth change on the source endpoint has zero effect on an already-authored step (steps snapshot method/URL/auth/headers *values*, just as unresolved templates rather than fully-baked strings). A "this step's snapshot differs from the endpoint's current config" indicator is a reasonable P2, not urgent.

---

## §13 — Concurrency Zero-Configuration Path

Confirmed workable end-to-end this session: **Duplicate an existing endpoint-backed step → toggle "Concurrency override" → set thread count → Add rule under Batch status distribution → Run.** No thread-store, dispatch-internals, or telemetry-format knowledge required at any point — the "Add rule" flow for batch assertions is two dropdowns and a number field (`201 eq 1`, `409 eq 49`), not a JSON body. This zero-config path already works; it just needs the pre-flight guardrail from §11 sitting in front of it.

---

## §14 — Feature Is Modal-Only, Not Workspace-Native

Confirmed: every authoring/run/history surface for a Scenario Suite is a `Dialog` (resizable, maximizable, but still a dialog) layered over the workspace — there is no dedicated tab type alongside the existing Endpoint tabs. This is a real gap relative to the brief's IDE-mental-model vision, but it is explicitly **not** the dominant cause of the "prototype feeling" this audit found (§10) — the dialog itself is well-built (resizable, maximizable, scrolls cleanly, held up at 900×700 with zero overflow — screenshot `14-responsive-900-concurrency.png`). Recommended as a P2/Future item, not urgent: converting to a first-class tab type is a meaningful frontend investment that should follow the P0 fixes, not precede them.

**A more targeted IA fix than relocating the whole feature:** the existing placement — `Endpoints / Resources / Scenario Suites` as sibling sidebar sections within a project — is structurally correct and doesn't need to move. What's missing is a *cross-link at the moment of highest intent*: nothing on an Endpoint's own Contract tab currently invites "add this to a Workflow," even though picking an existing endpoint is already the primary authoring path (§5). A one-line "Add to Workflow" action on the Endpoint/Contract view, plus a small "Used in N Workflows" indicator on the Endpoint row itself, would surface the feature to exactly the developer who just finished defining a contract and is most likely to want a regression check for it — additive, no new data model, cheaper than any layout change.

---

## §15 — The "Holy Shit" Moment, As Actually Demonstrated This Session

The brief asked for a designed sequence; this session produced a real one, unscripted:

1. Build a suite: pick "Redeem Coupon" from existing endpoints, no typing beyond a name.
2. Flip Execution to concurrent, set 50 threads, add one batch rule: `409 eq 49`.
3. Click Run.
4. Within two seconds: a color-coded timeline where 45 bars are red, 1 is green, and **4 are amber** — visually obvious before reading a single label.
5. The assertion line makes it explicit: `✗ 409 × eq 49 (got 45)`.
6. Drilling into any amber thread shows its individual response.

That is a real "prove it" moment — a developer walks away knowing not just *that* something is wrong, but *how wrong* (4 of 50, not 1 of 50) and *where to look next*. No further design work is needed to make this moment land; it already lands. **The work needed is making sure the moment before it — clicking Run — never again produces the opaque all-red failure from §7a, which would make a first-time user quit before ever reaching this moment.**

---

## §16 — Postman / Test-Framework / Concurrency-Tool Comparison

**vs. Postman:** ahead on endpoint-bound contract inheritance (auth/headers auto-configure from data Postman's collections don't model), ahead on concurrency (Postman has no native concurrent-fan-out concept at all — Runner is sequential-only), ahead on contract-aware assertions ("Matches schema" reuses the product's own drift-validation engine — Postman's collections have no equivalent concept to reference at all, §8); behind only on workspace integration (tab-native vs. modal-only, §14).

**vs. PHPUnit/Pest/Playwright:** not a replacement, and shouldn't try to be — this is an *interactive authoring and debugging* layer for exactly the flows a developer would eventually encode into permanent tests. The realistic pitch: "reproduce and verify a multi-step regression interactively, against a real environment, before committing to writing (or while debugging) the equivalent PHPUnit test" — a genuinely different, complementary job.

**vs. k6/JMeter:** correctly out of scope, and the product correctly doesn't try to compete there — this session's 50-thread run cared about *which* status codes came back and in what distribution, not throughput/latency-percentile benchmarking. The "exactly 1 success, 49 conflicts" assertion model is a *correctness* tool wearing a load-tool's clothing, and that's the right positioning; nothing in this audit suggests blurring that line.

---

## §17 — Top 10 Changes That Would Make This "The Reason I Use Postboy"

**P0 — trust-breaking, fix first:**
1. Pre-flight unresolved-variable check before any dispatch, blocking with a specific message (§11.1).
2. Show the governing environment inside the Run dialog itself, not just the global top bar (§11.2).
3. Re-verify and, if confirmed, fix step Body not seeding from a bound endpoint's linked DTO/Example (§6, flagged pending re-verification).

**P1 — feature-defining:**
4. Three-state run/history badge — Assertions failed / Run error / No assertions configured — replacing the single generic "failed" (§6, §11.3).
5. Endpoint-picker ARIA roles (§11.4 — cheap, real accessibility fix).
6. Rename "Scenario Suite" → "Workflow" across UI copy and IA (§3).
7. Persistent "linked to: `<Endpoint>`" indicator on endpoint-bound steps, always visible, not just at authoring time (§5).
8. "Add to Workflow" cross-link from the Endpoint/Contract view, plus a "Used in N Workflows" indicator on the Endpoint row (§14).
9. Fold the second-worker concurrency-demo server into `docker-compose.yml` as an explicit opt-in service, or have the run dialog detect and disclose likely request serialization (§7b).

**P2 — polish/efficiency:**
10. Run-to-run diff view for a single suite's history — only if a real second data point justifies it; not fabricated here.
11. Concurrency-timeline overlap indicator using literal fire/response timestamps, not just offset+duration bars.
12. Workspace-native tab type for Workflows, replacing the dialog-only surface (§14) — biggest single engineering investment on this list; sequence last.
13. "Matches schema" discoverability nudge — surface it proactively when a step's bound endpoint already has a linked Resource (§8) — marketing, not engineering.

---

## §18 — Implementation Roadmap

**P0 — trust-breaking (do before anything else):**
- Pre-flight unresolved-variable check in `useRunScenarioSuite.ts`, reusing `interpolate()` + a post-interpolation `{{...}}` regex test already available in `frontend/src/lib/interpolation.ts`. Block the run, surface exact variable names.
- Governing-environment display in the Run dialog header (`ScenarioRunResultsPanel.tsx`/`ScenarioSuiteFormModal.tsx`).
- Re-verify the step-body DTO/Example seeding gap (§6) with a project whose endpoints have linked DTOs; if confirmed, extend the step editor's body-seed effect to match the main `BodyEditor`'s already-fixed "gate on both queries settling" pattern (`CLAUDE.md` §9, P0-4 precedent).

**P1 — feature-defining:**
- Three-state run/history badge (Assertions failed / Run error / No assertions configured), replacing the single "failed" state — `ScenarioRunHistorySection.tsx` and wherever run status is computed in `useRunScenarioSuite.ts`.
- `scenario_steps.blocking: boolean` (additive migration, defaults `true` — no contract break per `CLAUDE.md` rule 10); `useRunScenarioSuite.ts` skips the "mark suite failed" branch for non-blocking step failures, and stops treating them as blocking downstream steps either.
- `EndpointPicker.tsx`: add `role="listbox"` to the suggestion container, `role="option"` to each row — two-attribute fix.
- Rename sweep: component/file renames (`ScenarioSuite*` → `Workflow*`), sidebar copy, route segments if desired. Mechanical; no data-model change required (the underlying `scenario_suites` table name can stay as-is — only UI-facing copy needs to change, per `CLAUDE.md` rule 10's "additive contracts only").
- "Add to Workflow" entry point on the Endpoint/Contract tab, plus a "Used in N Workflows" indicator on the Endpoint row — additive, no new data model, reuses the existing `scenario_steps.endpoint_id` link.
- Fold the concurrency demo's second-worker server into `docker-compose.yml` as an explicit opt-in service (or add in-dialog detection/disclosure of single-worker serialization).

**P2 — polish:**
- Persistent endpoint-link chip on step cards.
- Concurrency timeline literal-timestamp overlap markers.
- Proactive "Matches schema" nudge when a step's bound endpoint already has a linked Resource.

**Future (only if justified by real usage, not speculative):**
- Workspace-native tab type for Workflows.
- Run-to-run diff view.

---

## §19 — Definition of "Truly Finished"

Not finished until, with zero documentation:

**Regression:** a developer can create a workflow from existing endpoints, arrange 5–10 steps, wire extraction via the row editor, add assertions, run it, get a result that correctly distinguishes "this step's failure was expected and didn't block anything" from "this step's failure broke the chain," save it, and rerun it after a code change — with the run dialog telling them, before they click Run, exactly which environment's variables will be used.

**Concurrency:** a developer can select an endpoint, flip to concurrent execution, set a thread count, declare an expected status distribution, run it, and — whether the result passes or reveals an anomaly — never once see an undifferentiated failure that gives no indication of cause. If a variable can't resolve, the product says so before firing a single thread, not after firing fifty.

This session's evidence shows the product is close on the first criterion and provably capable on the second (§7b) — the gap is specifically the pre-flight guardrail, not the underlying mechanism.

---

## §20 — Final Question

**If the P0 items in §17–§18 ship, does this become the feature that makes Postboy worth using even for a developer who already has Postman and automated tests?**

**Yes, conditionally on the P0 fixes landing — and the condition is narrow.** This session proved, on a live backend, that the engine can catch a genuine concurrency anomaly and report it in a way that's immediately actionable (§7b, §15) — that capability does not exist in Postman, Insomnia, or a hand-rolled PHPUnit concurrency harness without significant custom code. The only thing standing between "technically impressive" and "the reason I use this tool" is that the same engine, given a slightly different environment state, fails in a way indistinguishable from a real bug (§7a) — and that gap is a pre-flight check away from closed, not a redesign away. The naming and IA issues (§3, §14) matter for adoption but are not blocking; the trust gap is.

---

## Screenshot Manifest

Explicitly cited in this report:

| File | Caption |
|---|---|
| `03-existing-suite-editor.png` | Pre-existing "Coupon Race — Setup" run dialog, history list |
| `04-new-suite-empty-modal.png` | New Scenario Suite dialog, empty state — `sm:max-w-4xl` measured live |
| `05-authored-step-endpoint-bound.png` | All 4 steps of the freshly-authored suite, correctly bound to their endpoints; "No saved example to prefill from" hint visible |
| `06-edit-suite-auth-inherit.png` | Edit view — Auth section present on every step, project-header inheritance rows, "Uses the project's default auth configuration" |
| `07-extract-variable-row-editor.png` | Extract Variables row editor (jsonPath / Variable key / scope), and step 3's auto-selected Bearer Token + `{{authToken}}` |
| `08-concurrency-all-status-0-failure.png` | The opaque all-"0" failure — root cause in §7a |
| `09-concurrency-aggregate-assertion-failure.png` | Same run, scrolled — aggregate assertion panel reporting `got 0` against both expectations, and run history showing this as a recurring pattern |
| `10-sequential-run-success-with-env.png` | Real 3-step sequential run, environment active — real `authToken`/`fixtureId` extracted, per-step colored duration bars |
| `11-variables-panel-global.png` / `12-variables-panel-project-env.png` | Variables panel — Global vs. Project/Environment tabs, illustrating the per-project environment scoping that caused §7a |
| `13-responsive-1024.png` / `14-responsive-900-concurrency.png` | Run dialogs holding up cleanly at 1024×768 and 900×700 with no overflow |
| `15-race-caught-timeline.png` / `16-race-caught-aggregate-assertions.png` | The genuine live race catch — 1×201 (expected), 45×409 (expected 49), 4×500 (anomalous) — color-coded timeline plus precise aggregate-assertion delta |
| `17-matches-schema-assertion-live.png` | The "Matches schema" assertion type and its Resource picker, live — confirms §8's correction: contract/Resource assertions already exist and are fully wired |

Supplementary raw captures from the same live session (unnumbered narrative, included for completeness — not individually cited above): `01-coupon-race-setup-results.png`, `02-run-history-detail-failed.png`, `03-editor-auth-chain-race.png`, `04-new-suite-empty.png`, `05-new-suite-one-step.png`, `06-new-suite-reopened.png`, `07-endpoint-picker-dropdown.png`, `08-step1-endpoint-selected.png`, `09-full-draft-fullpage.png`, `10-after-create.png`, `11-run-result.png`, `13-concurrency-run-inflight.png`, `14-concurrency-run-done.png`, `15-env-dropdown.png`, `16-env1-selected.png`, `17-setup-rerun-with-env.png`, `18-concurrency-real-race.png`, `20-setup-fresh-fixture.png`, `21-real-race-result.png`, `22-real-race-scrolled-bottom.png`, `23-maximized.png`, `24-maximized-real.png` (maximized dialog state, confirming the resize/maximize interaction works cleanly at full width), `25-1024-width.png`, `26-900-width.png`.
