# P3 Tools that check a live API against its contract

> **Read first:** `00-context.md`. **Goal:** learn how contract and drift checking is done elsewhere, and what Postboy's version (Contract Health, Drift Report, Source Sync from OpenAPI) should add.

## Why it matters

Postboy's pitch is that every endpoint has a contract, every live response is checked against it, and backend, frontend, mobile and QA share it. The contract arrives from the backend as an OpenAPI document pushed on each deploy. The team wants to know where the market is and what we could add cheaply.

## Questions

1. **Survey** the tools: Schemathesis, Dredd, Pact (consumer-driven), Optic, Spectral (linting), OpenAPI diff tools (oasdiff, openapi-diff), Prism, Portman (OpenAPI to Postman tests), Postman's own contract tests and schema validation, Stoplight, Specmatic, Laravel packages (for example, Scramble or L5-Swagger for producing the contract, and spec-validation test helpers). For each: what it checks, when it runs (CI or a person's screen), how it reports.
2. **Breaking-change detection.** After a deploy pushes a new contract, Postboy knows the old and the new. Tools such as `oasdiff` classify changes as breaking or not. Should Postboy show "this deploy changed the contract: 2 breaking, 5 additive" in the UI? How do others present it (Optic's changelog, GitHub checks)?
3. **Property-based and stateful testing from a spec**: how Schemathesis generates cases and finds server errors with no hand-written tests. Could a "try this endpoint with generated bad inputs" button (non-scripted, fixed list of cases such as missing field, wrong type, boundary value) fit our rules and help the QA persona? What does a minimal fixed set look like?
4. **Drift reporting design**: how do these tools show a mismatch (field path, expected vs actual, severity)? Is there a standard vocabulary (missing, extra, wrong type, nullable, enum violation) we should line up with?
5. **Consumers.** How do frontend and mobile teams use contracts elsewhere: generated types, mock servers (out of scope for us), a "changed since I last looked" feed? What would make a frontend dev open Postboy daily?
6. **Gaps in OpenAPI itself** that hurt contract-first tools (nullable semantics between 3.0 and 3.1, `oneOf` and discriminators, enum labels, examples). Anything our importer should handle that is commonly missed?

## Already known

- The importer reads OpenAPI 3.x, including enum labels from `x-enum-descriptions`, `x-enum-varnames` and `oneOf` with `const` and `title`.
- No code generation (a non-goal), no mock server (dropped).
- A deploy sends the contract per environment, and a shared synced endpoint missing from every contract is deleted behind a safety net.

## Hand back

A table of tools (what, when, how it reports), then up to 5 concrete additions for Postboy ranked by value and effort, each stated inside our rules.
