# Testing Rules

## Where Tests Run: Docker Only

PHP, Composer and Node tools (`php`, `artisan`, `composer`, `npm`, `npx`, `vitest`, `tsc`, `eslint`, `playwright`, `phpunit`, `pint`, `phpstan`) never run on the host. The host has a different API base URL, different packages and a different database, so its results are wrong: a host Vitest run once produced a false claim that 44 failures were pre-existing (2026-11-09). `.claude/hooks/guard.sh` denies these commands. Use instead:

| Job | Command |
| :--- | :--- |
| All checks for a change | `scripts/verify.sh --fix` (`--full` for the whole suite) |
| One backend test | `docker compose exec -T app php artisan test --filter=<TestClass>` |
| One frontend test | `docker compose run --rm --no-deps -T frontend-check npx vitest run <path from frontend/>` |
| Artisan or Composer | `docker compose exec -T app php artisan …` · `docker compose exec -T app composer …` |
| Playwright release gate | `docker compose run --rm e2e` |
| Anything inside a lane | `scripts/lane.sh run . php <command>` · `scripts/lane.sh run . fe <command>`, e.g. `scripts/lane.sh run . php php artisan test --filter=<TestClass>` · `scripts/lane.sh run . fe npx vitest run <path from frontend/>` |

Frontend tests also fail in the dev-server `frontend` container (its API base URL doesn't match the mock server), so they run only in `frontend-check`.

## Environment & Strategy Heuristics

* **High-Fidelity Integration:** Test against actual infrastructure boundaries, never simulated internals.
* *Collapses:* Backend prefers Feature tests against a real database using `RefreshDatabase`. No service mocking.


* **The 4-Fold Response Mandate:** Every API endpoint must explicitly verify four fundamental outcomes: Happy Path ($2xx$), Unauthorized ($401$), Cross-Tenant Isolation ($404$), and Validation Failure ($422$).
* *Cross-Tenant returns 404, not 403.* The architecture uses a hide-existence pattern: `findForUser → whereHas(project.created_by) → findOrFail`. An authenticated user who requests a resource they do not own gets a 404 (as if the resource doesn't exist), not a 403 (which would confirm existence). Tests must assert `assertStatus(404)` for cross-tenant cases, never `assertStatus(403)`.
* **Strict Component Isolation:** Every logical component must have an adjacent, dedicated `.test.tsx` file—no exceptions.

---

## State & Cache Reactivity Heuristics

* **Deterministic In-Flight Assertions:** Use controlled, manually-resolved promises to evaluate temporary UI states. Never use arbitrary timers like MSW `delay()`.
* *Lifecyle:* Trigger request $\rightarrow$ Assert loading state $\rightarrow$ Manually resolve promise $\rightarrow$ Wait for final UI completion.


* **Reactive Cache Verification:** Validate live state subscriptions explicitly by directly mutating the source of truth (`setQueryData()` for TanStack Query, store mutation for Zustand) and asserting the UI reacts accurately.
* **Multi-State Isolation Guards:** Regression tests must explicitly prove that mutating one entity (activation, selection, expansion) does not cross-contaminate or reset adjacent entities.

---

## Edge-Case & Code Guard Heuristics

* **Symmetrical Guard Coverage:** Every code guard (loading, null, or re-entrant protection) requires a two-pronged test suite: one blocked-path test and one allowed-path test.
* **Exhaustive Iterative Coverage:** Every member of a shared Set, array, or method mapping (e.g., testing `POST`, `PUT`, and `PATCH` variations) requires explicit, independent test coverage.
* **String Sanitization Triggers:** Any string logic implementing `.trim()` must be explicitly tested against both an empty string (`""`) and whitespace-only strings (`"   "`).

---

## Contract Synchronization Heuristics

* **Atomic Lifecycle Updates:** Any modification to a backend resource shape demands an atomic, multi-layered update across the ecosystem.
* *The Sync Chain:*
  $$\text{Backend Resource Update} \longrightarrow \text{TypeScript Interface Update} \longrightarrow \text{MSW Mock Update} \longrightarrow \text{Consumer UI Update}$$

---

## Frontend Testing

### Testing Strategy Heuristics

* **Behavior Over Implementation:** Assert against user-visible outcomes and actual integration boundaries, never internal code structures.
* *Collapses:* Test loading, empty, error, and conditional UI states, along with user interactions that trigger mutations. Do not test internal hook implementation details, private helpers, styling minutiae, or meaningless snapshot noise.


* **The Scale-to-Impact Strategy:** Choose the leanest testing tool that fits the logic:
* *Pure Helpers / Logic:* Unit Tests.
* *Meaningful UI Behavior:* Component Tests.
* *Feature Slices with Server Data:* Integration Tests.
* *Cross-Layer Workflows:* E2E Tests (reserved strictly for multi-layer journeys).



---

### Mocking & Data Heuristics

* **Network-Level Mocking:** Mock the network layer (server responses), never the state manager's internals.
* *Collapses:* Mock server responses instead of TanStack Query internals. Use small, realistic fixtures that mirror the explicit shapes of backend resources.



---

### Execution & Writing Priorities

* **Scenario-Driven Specs:** Write focused, single-behavior tests with descriptive names that read like user scenarios. Use accessible, robust queries (e.g., testing library accessible roles) instead of brittle DOM selectors.
* **The 5-State Coverage Blueprint:** Every critical component flow must provide explicit, non-negotiable test coverage for the following lifecycle states:
1. Core user flows (Happy path)
2. Error handling
3. Empty states
4. Disabled / Loading states
5. Boundary edge cases