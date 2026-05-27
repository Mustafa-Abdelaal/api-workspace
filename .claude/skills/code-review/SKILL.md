# Skill: code-review

## Purpose

Perform a strict, second-pass architectural and contractual review of a completed feature before it is marked done. Prevents code rot, enforces Laravel conventions, and guarantees zero contract drift.

## When to Use

* When a feature is functionally complete but not yet merged.
* When preparing to mark a phase Definition of Done (DOD) item complete.

## Review Dimensions

### 1. Correctness & Security

* **Auth & Access:** Are all routes behind auth middleware? Do Form Requests strictly check ownership (`authorize()`), preventing cross-user data leakage?
* **Data Integrity:** Is all user input validated? Are there missing null checks, unsafe raw queries, or off-by-one loops?

### 2. Contract Integrity

* **Explicitness:** Do Laravel API Resources return explicit, hardcoded arrays? (Strictly no `$this->resource->toArray()` shortcuts).
* **Schema Alignment:** Do response structures, field names, data types, and nullable semantics perfectly match the documented contract?
* **Inheritance Check:** Does Resource inheritance remain semantically sound and simple?

### 3. Laravel Conventions & Maintainability

* **Thin Layers:** Are controllers clear of business logic? Are models slim? Are heavy tasks delegated to explicit Service/Action classes?
* **Cognitive Load:** Is the complexity proportional to the problem? Would another developer understand this in 60 seconds? Are abstractions genuinely justified or premature?

### 4. Test Quality & DOD Alignment

* **Robust Assertions:** Do tests verify the JSON response structure and field types, or just status codes? Do they cover unauthorized (403) and validation failure (422) paths?
* **DOD Metric:** Does the code demonstrably satisfy the current phase's Definition of Done?

## Finding Severity Classifications

To prevent review fatigue, all code review findings must be classified under exactly one of these labels:

* **[CRITICAL]**: Security vulnerabilities, data leaks, contract-breaking changes, or missing test coverage for core logic. **Must be fixed immediately.**
* **[IMPORTANT]**: Architectural deviations, fat controllers, unoptimized queries, or confusing code structures. **Should be fixed before merging.**
* **[SUGGESTION]**: Minor structural improvements or stylistic preferences. **Optional; does not block completion.**

## Output Format

```markdown
## Code Review: [Feature Name]

### 🚨 Critical Findings
- **[CRITICAL] Security:** `UpdateEndpointRequest@authorize` returns true unconditionally. Cross-user modification is possible; must explicitly check if the authenticated user owns the parent project.
- **[CRITICAL] Contract Integrity:** `EndpointResource` uses `$this->resource->toArray()`. This exposes raw database columns and causes contract drift. Must map array keys explicitly.

### ⚠️ Important Findings
- **[IMPORTANT] Architecture:** `EndpointController@store` contains inline transaction logic and schema parsing. Move this logic to an isolated `CreateEndpointAction` service class.
- **[IMPORTANT] Test Quality:** Missing a 403 authorization failure test for `EndpointController@show`.

### 💡 Suggestions
- **[SUGGESTION] Maintainability:** Variable `$epData` in the service provider could be renamed to `$endpointPayload` for immediate readability.

### Phase DOD Alignment
- **DOD Status:** ⚠️ Partials. Satisfies database persistence constraints, but fails contract stability until critical findings are resolved.
- **Deferred Work:** Bulk schema import logic is intentionally deferred to Phase 2.

### Verdict
❌ **Changes Requested.** Resolve the 2 CRITICAL findings and the 1 IMPORTANT test deficiency before moving to Phase completion.

```