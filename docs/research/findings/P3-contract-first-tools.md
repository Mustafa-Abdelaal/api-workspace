# P3 Tools that check a live API against its contract

> Researched 2026-12-17 against repo `main` at `5f1a3022`; the mapper and drift code are unchanged at `61f06a5b`. Every source was read on 2026-12-17; the date beside a source is when the source itself was written or released. **Verified** = I read the primary page, code or registry entry, or measured it. **Reported** = a secondary source or a summary of a page. **Guess** = my judgement. Measured numbers come from the lab in [`P3-lab/`](P3-lab/README.md): a small API with 6 planted bugs, run through oasdiff, Schemathesis, Prism, Spectral and Postboy's own mapper and drift code.

## Answer in five lines

1. **Postboy's own drift check raises two false alarms today.** An integer-backed enum (`status: 2`) is always reported as a type mismatch, and the second branch of a `oneOf` is reported as missing fields (verified, lab). Every other tool tested was silent on both. Fix these first, because a check that cries wolf gets ignored.
2. **Yes, show "this deploy changed the contract: N breaking, M additive".** Postboy already shows "added · changed · removed" endpoint counts per push. A prototype that runs on Postboy's stored contract found all 10 changes planted between two versions, matching oasdiff (verified, lab). This needs no history table, because the old contract is still in the row when a push arrives.
3. **A fixed "Try bad inputs" list fits the rules and finds real bugs.** 17 cases built from the stored request fields found the same three crashes and four wrongly accepted inputs that Schemathesis's 76-case coverage phase found on the same endpoint (verified, lab).
4. The shared vocabulary across Prism, Schemathesis, Optic, Pact and Postman is: **missing required, extra (undocumented) property, wrong type, null not allowed, value not in enum, undocumented status code**. Postboy has the first four and lacks the last two.
5. Scramble's own enum label switch writes `x-enumDescriptions` as a map, which Postboy's importer ignores (verified). Generated types and mock servers stay out of scope. Dredd and Optic are archived.

## What I found

### 1. Survey

| Tool | What it checks | When it runs | How it reports | Status (Dec 2026) |
|:--|:--|:--|:--|:--|
| **oasdiff** | Two specs against each other: 815 checks (375 breaking, 24 "can't tell", 416 non-breaking) | CI, CLI | `ERR` / `WARN` / `INFO` per change, 9 formats incl. GitHub annotations, JSON with file and line | v1.46.0, 2026-12-16, Apache-2.0 (verified) |
| **openapi-diff** (Java) | Two specs: 42 named incompatibility rules | CI, CLI | `COMPATIBLE` / `INCOMPATIBLE`, text, Markdown, HTML, JSON | 2.1.7, 2026-01-26 (verified) |
| **Schemathesis** | Live API: generated requests in 4 phases (examples, coverage, fuzzing, stateful), 14 checks | CI, CLI | Failure codes such as `ST101 Server error`, `ST201 Schema-violating request accepted`; JUnit, HAR, VCR | 4.36.3, 2026-12-17, MIT (verified) |
| **Prism** (proxy mode) | Live traffic through a proxy: request and response against the spec | A person's screen or CI | `sl-violations` header: `location`, `severity`, `code`, `message` | 5.16.0, 2026-07-17 (verified) |
| **Spectral** | The spec document only (style and validity), 52 rules | CI, editor | Lint list, 12 formats | 6.17.1, 2026-11-06 (verified) |
| **Specmatic** | Live API from examples, plus generated negative cases and a backward-compatibility check | CI | Console totals, JUnit, HTML | 2.58.0, 2026-12-02 (verified) |
| **Pact / PactFlow** | Consumer's recorded expectations against the provider; PactFlow also compares a pact with an OpenAPI file | CI | "Computer says yes/no" with `can-i-deploy`; codes like `response.body.incompatible` | OSS active; spec comparison is PactFlow-only, paid (verified) |
| **Portman** | Turns OpenAPI into Postman tests: status, content type, schema; simple fuzzing of required fields and min/max | CI via Newman | Postman test names such as "Schema is valid" | 1.35.3, 2026-11-25 (verified) |
| **Postman** | API Builder is deprecated for Spec Hub; Spec Hub's changelog is an edit log with no breaking or non-breaking flag | A person's screen | Changelog of edits | Live response validation in v12 not verified (reported) |
| **Dredd** | Live API against the spec's examples | CI | pass/fail per transaction | Archived 2024-11-08, last release 2021 (verified) |
| **Optic** | Spec diff with breaking-change rules; traffic capture | CI | PR comment | Bought by Atlassian 2024-04-29, archived 2026-01-12 (verified) |
| **Stoplight** | Hosted design, mocks, governance | A person's screen | Web UI | Bought by SmartBear 2023-08-22; reported slowing (reported) |
| **Redocly CLI** | Spec lint; `respect` sends real requests; `diff` and `drift` are experimental | CI | Formats incl. SARIF; `drift` exits 1 on error-level drift (reported) | 2.95.0, 2026-12-17 (verified) |
| **Scramble** | Produces the spec from Laravel code (what PMS uses) | Build | OpenAPI 3.1, written as `openapi: 3.1.2` | v0.13.55, 2026-11-16 (verified) |
| **L5-Swagger** | Produces the spec from annotations | Build | Swagger UI | 12.0.1, 2026-11-28 (verified) |
| **Spectator, gesso, kirschbaum validator** | Laravel tests: each test response against the spec | PHPUnit | Failed assertion with field path; gesso has JSON issues with `expected` and `actual` | Spectator v3.0.4; gesso v2.12.0, 2026-12-17; kirschbaum 3.0.0 (verified) |

Planted-bug results (verified, [`P3-lab/README.md`](P3-lab/README.md)): oasdiff found all 10 contract changes. Schemathesis's default run found 2 of the 4 request bugs, because it stops at the first failure per operation. Its coverage phase found all 4. Prism flagged the null `paid_at` and two bad requests. Spectral found none of the bugs, only 14 style warnings, as expected for a linter. No tool reported the undocumented `internal_note`, because the spec did not close the object. Postboy's drift check caught the null `paid_at`, plus the two false alarms in line 1.

### 2. Breaking-change detection

Postboy already shows "N added · N changed · N removed · N unchanged" endpoints for the last push on the Integrations tab ([`IntegrationsTab.tsx:88`](../../../frontend/src/features/projects/components/tabs/IntegrationsTab.tsx)) (verified). "Changed" also counts description-only edits, because `source_hash` covers descriptions and examples ([ADR 031](../../decisions/031-source-sync-per-environment.md)) (verified). So the count can't tell a typo fix from a removed field.

How others present it (verified unless marked):

- **oasdiff**: a headline "11 changes: 11 error, 0 warning, 0 info", then one line per change with a rule id and plain text, such as "added the new required request property `branch_id`".
- **Bump.sh**: one changelog entry per release with a red **Breaking** tag at the top, "N structure changes including:" with counts, then Added and Removed groups. Consumers get an email digest at most weekly, plus RSS, Slack and webhooks (reported). It was the only product I found that tells consumers.
- **Optic**: a PR comment with operations marked "(changed)" or "(removed)". It is archived.
- **Redocly** `diff`: major, minor or patch.

Nobody printed "N breaking, M additive" verbatim; Bump's "N structure changes including:" is closest (verified).

The prototype [`classify.ts`](P3-lab/postboy/classify.ts) compares two plans from Postboy's real mapper and printed **"This deploy changed the contract: 9 breaking (4 endpoints), 2 to check, 4 additive"**. It found all 10 planted changes, matching oasdiff's 11 errors and 5 notices (verified, lab). Two differences:

- **New enum values.** oasdiff 1.46.0 calls a new response enum value breaking. The prototype calls it "to check", because the backend adding a status is normal (guess).
- **Lost detail.** Postboy's stored contract keeps min, max and format only as description text ("max 100"), and keeps inline nested objects without fields. So the prototype sees less than oasdiff's 815 checks (verified, mapper).

### 3. Generated bad inputs

Schemathesis's coverage phase is deterministic. Per field it tries each wrong type (`{}`, `[null, null]`, `"AAA"`, `null`, `false`, `0`), a missing required field, a value outside the enum, and min−1, min, max, max+1 and over-long strings (verified, source). On `POST /invoices` that was 76 requests: 48 got 201, 24 got 422 and 4 got 500. They found:

- the crash on a missing `customer_id`;
- the crash on a text `customer_id`;
- the accepted negative `amount`.

Elsewhere it found the crash on `per_page=0` (verified, lab). The stateful phase follows OpenAPI links between operations; the lab spec had none, so it is untested.

A fixed list fits the rules: it is a list of rows, not a script, and the browser sends each case. The prototype [`bad-inputs.ts`](P3-lab/postboy/bad-inputs.ts) builds one valid body, then changes one thing per case:

- an empty body, and a body that is not an object;
- each required field missing;
- each field with the wrong type, or null where null isn't allowed;
- a value outside the enum;
- a number below the minimum or above the maximum;
- a string over the maximum length.

On the same endpoint, 17 cases gave 3 server errors, 4 bad inputs accepted and 10 correctly refused. That is the same bug set Schemathesis found with 76 cases (verified, lab).

There is one risk. Accepted bad inputs create real rows: the lab API created 4 invoices from bad inputs (verified, lab).

### 4. Drift vocabulary

| Concept | Prism | Schemathesis | Optic | Postman (o2p) | Postboy today |
|:--|:--|:--|:--|:--|:--|
| Missing required | `required` | ST108 + message | `MissingRequiredProperty` | `MISSING_IN_REQUEST` | Missing Required |
| Extra property | `additionalProperties` | unexpected property | `AdditionalProperty` | `MISSING_IN_SCHEMA` | **none** |
| Wrong type | `type` | ST108 | `UnmatchedType` | `INVALID_TYPE` | Type Mismatch |
| Null not allowed | `type` | ST108 | `UnmatchedType` | `INVALID_TYPE` | Nullable Violation |
| Not in enum | `enum` | ST108 | `MissingEnumValue` | `INVALID_VALUE` (reported) | Enum Breach |
| Undocumented status | "Unable to match the returned status code" | ST103 | none | none | **none** |

All of them give a path, an expected value and the actual value. Prism's message reads "Response body property data.paid_at must be string" (verified). Postboy's types are in [`types/drift.ts`](../../../frontend/src/types/drift.ts) (verified).

An "extra field" check must be info only. With it switched on in the patched validator, a correct list response reported `meta` as undocumented, because the mapper models only Laravel's own paginator (verified, lab). [P2](P2-similar-projects.md) proposes the same check as a switch, off by default, from Apidog; this lab measured the noise it expects.

### 5. Consumers

- **Generated types** are the usual way elsewhere: openapi-typescript 7.13.0 (reads OpenAPI 3.0 and 3.1), orval 8.53.0 and @hey-api/openapi-ts 0.99.0 (verified, npm and READMEs). They are a non-goal here.
- **Mock servers** are dropped.
- **Change feeds** are what Bump.sh sells. Postman's Spec Hub changelog has no breaking flag and no notifications (reported).
- Postman's 2024 survey: "44% of developers rely on chat tools or email for API development, but critical updates can easily get lost" (reported). I found no data on what breaking changes cost a frontend team.

Postboy already has half a feed: Contract Health puts a blue dot on rows "Changed since you last viewed this project's Contract Health tab" ([`ContractHealthTab.tsx:270`](../../../frontend/src/features/projects/components/tabs/ContractHealthTab.tsx)) (verified). It doesn't say what changed or whether it breaks anything. What would bring a frontend developer in daily is that dot saying "breaking" (guess). It would need to sit where they work, on the endpoint and in the tree, not on a settings tab.

### 6. OpenAPI gaps (verified unless marked)

- **Nullable.** In 3.0.3, `nullable: true` adds null "only if `type` is explicitly defined within the same Schema Object". In 3.1, null goes in the type list. Scramble writes `type: [x, 'null']` and appends `null` to enums. Postboy maps both forms correctly. It also marks `type: [string, null]` with `enum: [a, b]` as nullable, though the enum forbids null. That is lenient and harmless.
- **oneOf and discriminator.** 3.1 calls the discriminator a "hint". The mapper keeps the first branch and writes "or: WalletMethod" into the description. Drift then flags every response from the other branch. 3.2.0 (2025-09-19) adds `defaultMapping` and `itemSchema` for streamed items; Scramble can write 3.2.
- **Enum labels.** Scramble's built-in options write `x-enumDescriptions` as a value-to-label map, or `x-enum-varnames` and `x-enumNames` as lists. Postboy reads only lists ([`OpenApiMapper.php:1275`](../../../backend/app/Services/SourceSync/OpenApiMapper.php)), so the map form gives no labels. The sender guide asks PMS for `x-enum-varnames`, which works.
- **Integer enums.** The mapper stores `[1,2,3]` as strings, and drift then requires a JSON string ([`driftValidator.ts:24`](../../../frontend/src/lib/driftValidator.ts)).
- **Mixed types.** `[integer, string]` keeps integer only, so a string value would be flagged.
- **Examples.** 3.1 deprecates `example` for `examples`; the mapper reads both.
- **Other gaps.** `readOnly` is ignored, and maps (`additionalProperties: {…}`) become an object with no fields.

## Options compared

| Option | What it gives | Cost | Risk | Breaks which rule |
|:--|:--|:--|:--|:--|
| A. Fix integer-enum and `oneOf` drift, read `x-enumDescriptions` maps | Drift you can trust | S (enum), M (store `oneOf` alternatives as a new additive field) | Low | None |
| B. Classify each push as breaking, to check or additive | "2 breaking" on the push and per endpoint | M | Detail is lost where the stored contract keeps text only | None; keeps ADR 028's "no history" |
| C. oasdiff in PMS's CI (`--fail-on ERR`) | Breaking changes caught before merge | S, in the PMS repo | Blocks a deliberate change unless overridden | None |
| D. Fixed "Try bad inputs" list per endpoint | Crashes and lax validation found without writing tests | M | Creates junk rows | None if kept to fixed rows |
| E. Undocumented-field and undocumented-status checks, info level | Lines up with every other tool | S | Noise from paginator `meta` | None |
| F. "Breaking since you last looked" on the endpoint | A reason for frontend developers to open Postboy | M, after B | Only the last push's diff is kept | None |
| G. Keep every past contract | Diff any two deploys | L | Reverses ADR 028 | Owner decision |
| H. Schemathesis random or stateful runs | Deeper fuzzing | M | Many requests; reads as load testing | Scope, as for load testing |
| I. Generated client types | What other teams use daily | M | Off-brief | Non-goal |
| J. Mock server from the contract | Frontend works before the backend exists | M | Dropped 2026-12-07 | Dropped feature |

## Recommendation and the cheapest test to prove it

Ranked by value for effort.

1. **Make drift trustworthy (A, then E).**
   - Compare enum values as text, and accept numbers for `enum` fields.
   - Store `oneOf` alternatives in a new nullable field, and pass if any branch matches.
   - Read `x-enumDescriptions` maps.
   - Add undocumented fields and undocumented statuses as info.

   **Cheapest test:** send one PMS endpoint whose response has an integer-backed enum and watch for "Type Mismatch" in the Drift Report. **What would change my mind:** if PMS returns every enum as a string, this falls to a code-hygiene fix.

2. **Breaking-change summary per push (B, plus C in PMS).** At push time, the environment's old `contract` row is still there. Classify old against new before replacing it, then store the list as a new key in the existing `summary` JSON. Show "2 breaking · 5 additive" in place of "N changed", with one line per change in oasdiff's words. Treat a new enum value as "to check".

   **Cheapest test:** run `classify.ts` on two real consecutive PMS pushes and compare the result with `oasdiff changelog` on the same two files. **What would change my mind:** if more than about 1 in 10 lines differ, shell out to oasdiff on the server instead.

3. **"Try bad inputs" (D).** Use a fixed list of cases built from the request fields, as in the prototype. Send them one at a time from the client. Show the result in three words: **Server error**, **Accepted**, **Refused**. Keep production blocked by default, behind the existing PROD guard, and say that accepted cases create records.

   **Cheapest test:** run `bad-inputs.ts` against PMS staging on five POST endpoints. **What would change my mind:** if it finds nothing a QA person didn't already know.

4. **Show the change where people work (F).** Upgrade the blue "changed since viewed" dot to "1 breaking change since you looked". Put it on the endpoint row and in the tree, built from item 2's list.

   **Cheapest test:** ask two frontend teammates whether last week's PMS deploys changed anything they use. Compare their answers with the classifier's output.

5. **Importer fixes for common gaps.** Keep `[integer, string]` as both types, and read `readOnly` so request forms skip it. This is lower value until PMS sends those shapes.

## What I could not find out

- Whether PMS really returns integer-backed enums and `oneOf` bodies. I had no access to the PMS repo or its spec; the sender guide's "1 — Deposit" example suggests so (guess).
- Whether Postman v12 checks live responses against a Spec Hub spec. learning.postman.com was blocked from this environment.
- Any dataset on the cost of breaking changes to frontend teams.
- Schemathesis's stateful phase on a real API. The lab spec had no links.
- Whether Spectator v3 handles 3.1 type lists.

## Sources

| Source | Date | Used for |
|:--|:--|:--|
| [oasdiff module v1.46.0](https://proxy.golang.org/github.com/oasdiff/oasdiff/@latest), [BREAKING-CHANGES.md](https://raw.githubusercontent.com/oasdiff/oasdiff/main/docs/BREAKING-CHANGES.md), local run | 2026-12-16 | Levels, check count, output |
| [openapi-diff 2.1.7 on Maven Central](https://repo1.maven.org/maven2/org/openapitools/openapidiff/openapi-diff-core/) | 2026-01-26 | Rules, states |
| [Schemathesis 4.36.3 on PyPI](https://pypi.org/pypi/schemathesis/json) and its sdist docs | 2026-12-17 | Phases, checks, codes |
| [Prism CLI 5.16.0](https://registry.npmjs.org/@stoplight/prism-cli) and [prism-http-server source](https://registry.npmjs.org/@stoplight/prism-http-server/-/prism-http-server-5.16.0.tgz) | 2026-07-17 | `sl-violations` format |
| [Spectral CLI 6.17.1](https://registry.npmjs.org/@stoplight/spectral-cli) | 2026-11-06 | Rules, formats |
| [Specmatic contract testing](https://docs.specmatic.io/spec_driven_api_development/contract_testing), [backward compatibility](https://docs.specmatic.io/spec_driven_api_development/backward_compatibility) | undated | Generative tests, compatibility check |
| [Pact how it works](https://docs.pact.io/getting_started/how_pact_works), [PactFlow BDCT](https://docs.pactflow.io/docs/bi-directional-contract-testing) | undated | Pact model, error codes |
| [Portman 1.35.3](https://registry.npmjs.org/@apideck/portman) | 2026-11-25 | Contract tests, fuzzing limits |
| [Postman: migrate to Spec Hub](https://learning.postman.com/docs/design-apis/migrate-to-spec-hub), [Spec Hub changelog](https://learning.postman.com/docs/design-apis/specifications/collaborate-with-specifications) | stored copy 2026-12-04 | API Builder deprecated; changelog (reported) |
| [openapi-to-postmanv2 6.4.6](https://registry.npmjs.org/openapi-to-postmanv2/-/openapi-to-postmanv2-6.4.6.tgz) | 2026-12-02 | `reasonCode` vocabulary |
| [Dredd on GitHub](https://github.com/apiaryio/dredd), [npm](https://registry.npmjs.org/dredd) | 2024-11-08 | Archived |
| [Atlassian: Optic acquisition](https://www.atlassian.com/blog/announcements/optic-acquisition), [Optic repo](https://github.com/opticdev/optic) | 2024-04-29, 2026-01-12 | Acquired, archived |
| [SmartBear to acquire Stoplight](https://smartbear.com/news/news-releases/smartbear-to-acquire-stoplight/), [APIs You Won't Hate](https://apisyouwonthate.com/newsletter/goodbye-stoplight/) | 2023-08-22, 2025-10-16 | Stoplight status (reported) |
| [Redocly CLI 2.95.0](https://registry.npmjs.org/@redocly/cli), [drift docs](https://redocly.com/docs/cli/commands/drift) | 2026-12-17 | `respect`, experimental `drift` |
| [Scramble v0.13.55 config](https://raw.githubusercontent.com/dedoc/scramble/v0.13.55/config/scramble.php), [Type.php](https://raw.githubusercontent.com/dedoc/scramble/v0.13.55/src/Support/Generator/Types/Type.php) | 2026-11-16 | Enum label options, nullable form |
| [L5-Swagger on Packagist](https://packagist.org/packages/darkaonline/l5-swagger.json) | 2026-11-28 | Release |
| [Spectator README](https://raw.githubusercontent.com/hotmeteor/spectator/master/README.md), [gesso README](https://raw.githubusercontent.com/studio-design/gesso/main/README.md), [kirschbaum validator](https://raw.githubusercontent.com/kirschbaum-development/laravel-openapi-validator/main/README.md) | 2026 releases | Laravel test helpers |
| [Bump.sh changelog](https://docs.bump.sh/help/changes-management/changelog/), [integrations](https://docs.bump.sh/help/changes-management/integrations) | undated | Consumer feed (reported) |
| [openapi-typescript](https://registry.npmjs.org/openapi-typescript), [orval](https://registry.npmjs.org/orval), [@hey-api/openapi-ts](https://registry.npmjs.org/@hey-api/openapi-ts) | 2026 | Type generators |
| [Postman State of the API 2024 PDF](https://voyager.postman.com/doc/postman-state-of-the-api-report-2024.pdf) | 2024-10-15 | 44% chat or email (reported) |
| [OpenAPI 3.0.3](https://raw.githubusercontent.com/OAI/OpenAPI-Specification/main/versions/3.0.3.md), [3.1.1](https://raw.githubusercontent.com/OAI/OpenAPI-Specification/main/versions/3.1.1.md), [3.2.0](https://raw.githubusercontent.com/OAI/OpenAPI-Specification/main/versions/3.2.0.md) | 2020-02-20, 2024-10-24, 2025-09-19 | Nullable, discriminator, examples, `defaultMapping` |
| Postboy: [ADR 028](../../decisions/028-source-sync-simplified.md), [ADR 031](../../decisions/031-source-sync-per-environment.md), `OpenApiMapper.php`, `driftValidator.ts`, `IntegrationsTab.tsx`, `ContractHealthTab.tsx`, [sender guide](../../integrations/source-sync-sender-changes.md) | `main`, 2026-12-17 | What Postboy does today |
| [`P3-lab/`](P3-lab/README.md) | 2026-12-17 | Every measured number |
