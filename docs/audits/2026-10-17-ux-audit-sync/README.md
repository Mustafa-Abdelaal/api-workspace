# UX Audit — 2026-10-17 (deep, scope `sync`)

**Mode:** `deep` (read-only; no product code changed). **Scope:** Source Sync as a Postman user lives with it: synced endpoints in the Run, Contract and Examples views; the Postman import onto a synced project; and what the PMS sender (`pharmacy-management-system/app/Console/Commands/PostboySyncCommand.php`, Scramble) puts in the spec.
**Baseline:** the [2026-10-11 full round](../2026-10-11-ux-audit/README.md). Its queue was cleared by 2026-10-16, so no sync rows were carried over.
**Files:** [`findings.md`](findings.md) (every finding in full) · [`screenshots/`](screenshots/) (4 cited images)

## ⚑ Needs your decision

| ID | Sev · Size | What | Decision needed (recommendation) |
|---|---|---|---|
| [UX-sync-override-wipes-human-values](findings.md#ux-sync-override-wipes-human-values--every-deploy-resets-what-people-typed-into-a-synced-endpoint--) | P1 · L | Every deploy push resets body values, descriptions and params people typed (ADR 033 default). That's why bodies stay empty, and why any Postman import would be wiped. | **Two layers**: a read-only source layer the sync owns, and a team layer it never touches. Needs an ADR amending 033. |
| [UX-sync-no-examples](findings.md#ux-sync-no-examples--synced-endpoints-never-have-an-example--) | P1 · L | 0 examples on all 120 PMS endpoints. | **Generate a read-only "From contract" example** (request, response, and 422) per push, plus imported and saved ones. |
| [UX-sync-postman-enrich-import](findings.md#ux-sync-postman-enrich-import--importing-a-postman-collection-into-a-synced-project-duplicates-everything--) | P1 · XL | A Postman import into a synced project duplicates every endpoint, because dedupe is by folder and name. | **"Enrich synced endpoints"** mode: match by method + right-aligned path, import only examples, values and descriptions into the team layer, and never create endpoints. |
| [UX-run-body-no-field-hints](findings.md#ux-run-body-no-field-hints--the-run-view-hides-everything-the-contract-knows-about-each-body-field--) | P1 · M | Body rows show type + required only. Descriptions, allowed values and examples are hidden in Contract. | **Build it** (frontend only): helper text, an enum select, example placeholders. |
| [UX-sync-enum-labels](findings.md#ux-sync-enum-labels--allowed-values-are-bare-numbers-one-of-1--2--) | P2 · L | "one of 1 \| 2" with no meaning. | **Structured labels**: PMS emits `x-enum-varnames`/`x-enum-descriptions`, Postboy stores additive `enum_labels`, read-only. |
| [UX-run-query-params-no-metadata](findings.md#ux-run-query-params-no-metadata--query-params-arrive-as-bare-keys--) | P2 · L | Query params have no description, type or allowed values (0 of 27). | **Additive source metadata on param rows** + a Description column. |
| [UX-sync-no-base-url](findings.md#ux-sync-no-base-url--every-synced-environment-starts-with-no-base-url--) | P2 · M | First Send after a sync has no host. The sender's `app_url` is ignored. | **Seed the environment's `baseUrl` from `source.app_url` once, never overwriting.** Confirm scope vs "no per-environment base URL". |

## Executive summary

Sync gets the **shape** of every endpoint right, but leaves out almost everything that makes an endpoint usable. A Postman user opens a synced endpoint and finds:
- keys with empty values;
- no examples;
- allowed values as bare numbers;
- query params with no hint of type;
- three descriptions in 120 endpoints;
- a first Send that fails with "No base URL".

Each gap has two halves.
1. **What the sender sends.** The PMS spec has 0 examples, 0 enum labels and very few doc comments. Fixes on that side are cheap: PHPDoc summaries, enum labels in the command's transformer, `app_url`.
2. **What Postboy does with metadata and edits.** It shows the metadata it has only in Contract, never in the Run view. Worse, the default override wipes anything a person adds on every deploy.

The second half is structural, and it's the main finding: **there is no safe place for human-written metadata on a synced endpoint.** Your proposal is right: sync-written facts should be read-only, and examples, values and Postman-imported notes should live in a layer the sync never touches. With that in place, the rest becomes additive, small and clash-free:
- generated examples;
- Run-view hints;
- enum labels;
- the Postman enrich import with URL matching.

13 findings: 4 P1 (all ⚑), 7 P2 (3 ⚑), 4 P3. Of the P1s, one is M (Run-view hints); the other three are L/XL and need the two-layer decision first.

## How the run went

- **Method: degraded on purpose.** This is a feature-gap audit of one flow, not a visual redesign pass. So the impeccable `critique`/`audit` sub-agents were **not run** (decision recorded). The parent did the live walk, measured the PMS data directly in the dev DB, read both PMS payloads, read the sender's code and confirmed every finding in source. Run `/ux-audit deep endpoints` with the full engine for a visual pass.
- **Browser:** Playwright MCP Chromium, headless, 1280×900, dark (Duelist) and light (Wanderer).
- **Environment:** Docker was down at the start; the audit started it and Vite on 5174, and stopped all three, plus the browser, at the end.
- **Data:** no seeding. It used the existing dev copy "PMS Sync Check" (120 synced endpoints, last pushed 2026-10-04) and the untracked `postboy-payload*.json` (two real PMS pushes, read-only).

**Journeys covered:** synced POST endpoint (Run → Body Form, Contract, Examples), synced GET endpoint (Params), the Postman import path into an existing project (source), and the sync override and ownership rules (docs/ADRs).
**Skipped:** the Integrations tab UI (audited 2026-10-11, unchanged since), Workflows built from synced endpoints, mobile/QA role walls (no role-gated change in scope), and keyboard walks.

## Scorecard (scope `sync`, first run of this scope, so no deltas)

| Dimension | Score | Why |
|---|---|---|
| Beginner clarity | 1 | Fields are named but never explained where you fill them; "1 \| 2" enums. |
| Beginner discoverability | 2 | Contract holds the metadata, but nothing in Run points there. |
| Power-user efficiency | 1 | No examples, no values, edits wiped on deploy, Postman import duplicates. |
| Keyboard & a11y | 3 | Not re-walked; one light-theme contrast miss on the base-URL chip. |
| Feedback & states | 2 | "No base URL" is clear but avoidable; "0 fields" flash. |
| Look & feel (Wanderer) | 3 | Consistent; one contrast miss. |
| Look & feel (Duelist) | 3 | Consistent; clean scan. |
| Consistency | 2 | Contract knows things Run doesn't; the docs contradict ADR 033 on ownership. |

## Beginner experience

They can see *that* a field is required and its type, but not what to put in it: no description, no example and no allowed values next to the input. Enums are numbers. The first Send fails on a missing base URL, and the fix is in Settings.

## Power-user experience (Postman lens)

What they miss most, in order:
1. examples;
2. pre-filled realistic values;
3. per-param descriptions;
4. their own edits surviving;
5. bringing their existing Postman collection's knowledge in without duplicating the project.

Folder fragmentation (18 single-endpoint folders out of 39) adds clicks across 120 endpoints.

## Look & feel

- **Duelist (dark):** Run view, 124 text elements, 0 real failures.
- **Wanderer (light):** 124 elements, 1 failure. "No base URL" is 4.37:1; use amber-800.
- The URL field's 1:1 result is the known overlay false positive.
- Synced surfaces look like the rest of the instrument; the problem is content, not chrome.

## What's working

- **Sync gets the shape right.** 120 endpoints, their methods, paths, request fields, required flags and response Resources (74), from one command, with folders placed automatically.
- **The mapper already keeps rich metadata**: descriptions, formats, min/max/pattern, enums, examples, defaults. It's ready for a richer sender.
- **Contract view** presents fields cleanly (type, required/nullable, "one of" details). The Run view should borrow from it.
- **Form-first body** (Rule 14): even a raw JSON spec body opens as typed rows.
- **Examples, history and extraction rules already survive an override.** That's the seed of the team layer.

## Resolved since last run

None in scope. The 2026-10-11 queue was fully cleared by 2026-10-16 (see `docs/backlog.md`).

## Recommended next sessions (dependency order)

1. **Decide and write the two-layer ADR** (UX-sync-override-wipes-human-values), together with the ENV-01 ADR (F17). Both amend the sync ownership rules.
2. **Run-view field hints** (UX-run-body-no-field-hints). Frontend only, so it can ship before the ADR.
3. **Sender upgrades in PMS**: enum labels, PHPDoc summaries, `app_url`. No Postboy change needed to start.
4. **Generated examples + sample values** (UX-sync-no-examples, UX-sync-sample-values).
5. **Enum labels and query-param metadata** in Postboy (UX-sync-enum-labels, UX-run-query-params-no-metadata).
6. **Postman enrich import** (UX-sync-postman-enrich-import). Last, because it writes into the team layer.

The S rows (contrast, "0 fields", docs contradiction, stale-copy check) fit one `/ux-audit fix` session.
