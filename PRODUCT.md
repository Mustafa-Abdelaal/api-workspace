# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Four developer-tool audiences, treated as co-equal — no single primary persona:

- **Backend Developer** — defines the contract once (Request DTO + Response Resource) to eliminate repetitive verbal API explanations to other teams.
- **Frontend Developer** — inspects contracts, understands field shapes, runs live tests against the real API.
- **Mobile Developer** — needs predictable, type-safe structures and transparent nested object trees.
- **QA Engineer** — triggers requests, validates responses against schema definitions, and runs deterministic concurrency/race-condition scenario suites to catch transaction leakage, lock contention, and duplicate-prevention flaws before they reach production.

All four read from the same shared contract instead of maintaining isolated mental models of the same endpoint.

## Product Purpose

Postboy is a contract-first API workspace with a built-in deterministic concurrency QA engine. It exists to close two gaps that generic REST clients (Postman, Insomnia) leave open:

1. **Contract drift** — backend, frontend, mobile, and QA each maintain a separate, silently-diverging mental model of the same endpoint (inconsistent field naming, broken nullable assumptions, fragile test suites, no single source of truth). Postboy makes every endpoint's Request DTO structure, Response Resource shape, authentication requirements, and validation behavior explicit — human-readable, machine-executable, testable, and shareable — then checks every live response against that declared contract automatically.
2. **Untested concurrency correctness** — race conditions, duplicate-prevention bugs, and lock contention that only surface under real simultaneous load, which a single-request tool has no way to reproduce. Postboy's Scenario Suites fire ordered, multi-threaded batches of real requests against the live API and evaluate the outcome with structured per-thread and batch assertions (e.g. "exactly one of fifty concurrent redemptions should succeed") — deterministic, reproducible, and entirely client-driven.

Success means a team can point at one endpoint and have backend, frontend, mobile, and QA all agree both that its contract is current and that its behavior under real concurrent load is proven — not trusted on word-of-mouth, stale docs, or a QA engineer manually mashing a button in five browser tabs.

## Positioning

The contract (Request DTO / Response Resource) is a first-class, always-visible, executable artifact — not incidental metadata bolted onto a request. Every open endpoint shows its Request Schema, Response Resource, Authentication, and Contract Health without navigating away from the Run view, and every live response is automatically checked against the linked contract for drift. Run = Discovery; Contract = Editing — the two are deliberately separate views over the same object.

Concurrency correctness gets the same first-class treatment, not a bolted-on load-testing add-on. A Scenario Suite chains real, endpoint-backed requests — not a second, hand-typed request format — into ordered steps, gives each step its own thread count and delay, shares variables extracted mid-run across threads deterministically (never by non-reproducible network-arrival order), and reports pass/fail against declared assertions alongside a millisecond-accurate concurrency timeline. It stays entirely client-driven by design: the client is always the sole dispatcher, and Laravel never proxies, schedules, or orchestrates a request on the client's behalf, for a single send or a fifty-thread batch alike.

A generic REST client lets you fire requests and inspect JSON, but has no notion of a declared, versioned contract to test against, and no way to declaratively assert "N threads race this endpoint, exactly one should win." Both mechanisms are Postboy's, not theirs.

## Operating Context

- **Workspace hierarchy:** Projects → Folders (nested up to 20 levels deep, server-enforced) → Endpoints, with a request-runner center pane and a right-side variables panel — an IDE-style, density-first layout, not a marketing dashboard.
- **Ships two ways:** a web app, and an Electron desktop app (branded **Postboy** in the UI) wrapping the same built frontend, for localhost/VPN/internal-network access. Same design language in both — the desktop shell does not get native OS chrome or a separate visual system.
- **Requests run client-side, always.** Whether in the browser or the Electron renderer, requests execute directly against the real target API — a single request or a multi-threaded Scenario Suite batch alike. Laravel is persistence and schema storage only — it never proxies or sits between the request builder and the API under test.
- **Contract-first core workflow:** define an endpoint's contract → build a request against it (Params/Headers/Body/Auth/Extractions) → send it live → inspect the Drift Report comparing the response to the linked Resource → save as a named Example → chain variables extracted from one response into a later request.
- **Concurrency QA core workflow:** chain endpoint-backed steps into a Scenario Suite → set per-step thread count/delay (setup steps can run once while only the final step races at volume) → run → variables extracted mid-run are persisted into the real environment/project/global variable store, not just displayed → per-thread and batch assertions evaluate automatically → a concurrency timeline and pass/fail run history persist per suite.
- **Environments & variables:** project-level, environment-level, and global variables, substituted into requests, with resolved/unresolved state shown inline as you type. The same precedence and substitution engine backs both workflows above — a Scenario Suite is not a separate variable system.
- **Auth model:** Bearer token only (Sanctum) — no sessions, no cookies. Registration is invite-only by default; admins provision users under Admin → Users.

## Capabilities and Constraints

- **ULIDs exclusively** for every PK/FK across the system — no auto-increment integers, no UUIDs.
- **Additive contracts only** on existing public API resources — no field renames, removals, or nullability changes once shipped.
- **Resource inheritance is single-level.** A child Resource may extend exactly one parent; no deeper chains, no mixins.
- **Icons, not symbols.** All interactive elements use `lucide-react`; no UTF-8 character buttons (`✎`, `✕`, `▾`).
- **Concurrency tooling targets correctness, not scale.** Scenario Suites exist to expose race conditions, transaction leakage, lock contention, and duplicate-prevention flaws through genuine, unforced timing gaps — not to benchmark infrastructure or generate load at volume. No distributed worker fleets, no remote cluster coordination, no DDoS-style volume generation.
- **No programmable assertion DSL.** Per-thread and batch assertions are structured type/operator/value rules authored through row editors — never free-text expressions or a scripting/expression engine.
- **Strict non-goals (v1):** no GraphQL/gRPC/Kafka/SOAP; no realtime WebSocket multi-user collaboration or live state sync (a Scenario Suite run belongs to the tab that started it, not a shared live session); no third-party plugin marketplace or extension hooks; no AI/copilot features or automated description generation; no enterprise multi-tenant/distributed-cloud governance or massive-scale performance benchmarking; no automated client SDK codegen; no offline-first local state or distributed background execution agents; no backend-side request orchestration (the client is always the sole dispatcher, for one request or a concurrent batch alike).
- **Terminology:** "Contract" = the paired Request DTO + Response Resource declared for an endpoint. "Drift" = a live response diverging from its linked Resource contract. "Contract Health" = the always-visible indicator of whether an endpoint's live behavior still matches its declared contract. "Scenario Suite" = an ordered sequence of endpoint-backed steps, each with its own thread count/delay, executed as a batch to test concurrent behavior. "Race Condition Detection" = the product's stated concurrency-QA outcome — a Scenario Suite run whose assertions catch a system allowing more concurrent success than it should.

## Brand Commitments

- Product/UI name: **Postboy** (the repo and API-level name is "API Workspace"; end users see "Postboy").
- Voice/positioning explicitly rejects being described as "API tester" or "Postman clone" — it must read as "Contract-First API Workspace."
- Visual identity is developer-centric, density-first, IDE-style — not a consumer or marketing aesthetic.

## Evidence on Hand

- Real product screenshots exist at the repo root (e.g. `01-login-page.png` through `43-resized-700x600.png`, plus named captures like `chip-hover-tooltip.png`, `variables-project-env-row.png`) documenting actual shipped UI states across auth, endpoint creation, environments/variables, extraction rules, scenario suites, and concurrency-run results.
- Further live-session evidence exists under `docs/audits/*/screenshots/` (product-feel/UX audit, core-feature audit, scenario-workflow audit, scenario-suite-concurrency audits) — Playwright-captured screenshots and DOM/accessibility-tree evidence from real sessions against the running dev stack, each paired with a `report.md`. These are dated snapshots of what worked and what didn't as of the audit date, not a live status board — cross-check `docs/archive/phase-6.2.md` and recent commits before treating a finding as still open.
- No testimonials, customer names, case studies, or press exist — do not fabricate any.

## Product Principles

1. **Explicitness over magic** — explicit, hardcoded schemas over dynamic reflection or magic methods, in the contract layer and in the UI that surfaces it.
2. **Maintainability over abstraction** — direct, visible data pipelines; no premature abstractions or speculative wrappers.
3. **Iteration speed over extensibility** — stability for the current phase's scope beats building hooks for a future one.
4. **Semantic clarity over ORM/storage modeling** — contracts (and the UI presenting them) model how information is communicated between teams, not how it happens to be persisted.
5. **The contract is always visible** — never bury Request Schema, Response Resource, Auth, or Contract Health behind extra navigation from the Run view.
6. **Concurrency correctness is deterministic, not simulated** — race conditions are exposed by firing real simultaneous requests at a real backend and asserting on real outcomes, never by timing shims, retries, or synthetic smoothing that could mask — or fake — a race.

## Accessibility & Inclusion

No accessibility standard or specific need has been established for this project.
