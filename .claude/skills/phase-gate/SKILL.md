# Skill: phase-gate

## Purpose

Run before implementing any feature.

Ensures:

* phase alignment
* DOD alignment
* scope validation
* minimal implementation planning
* deferred-work awareness

Prevents:

* scope creep
* future-phase leakage
* premature architecture

---

## When to Use

* Before starting a feature
* Before introducing a new model or pattern
* When scope feels unclear
* Before adding dependencies
* Before architectural changes

---

## Steps

### 1. Identify the Current Phase

Read:

* `CLAUDE.md`
* relevant `docs/phase-*.md`

State the active phase explicitly.

---

### 2. Classify the Task

Determine:

* whether the task belongs to the current phase
* whether it introduces future-phase concerns
* whether any part should be deferred

Stop if the task primarily belongs to a future phase.

---

### 3. Check Scope Boundaries

Confirm the task does NOT introduce:

* runtime execution systems
* concurrency tooling
* realtime/websocket infrastructure
* plugin/extensibility systems
* speculative abstractions
* unrelated adjacent features

---

### 4. Recommend the Smallest Viable Slice

Recommend the smallest implementation that:

* satisfies the relevant DOD item
* is maintainable
* is testable
* does not block future phases

Do not partially implement deferred systems.

---

### 5. List Likely Files

List:

* migrations
* models
* requests
* controllers
* resources
* routes
* tests
* docs

Only include files likely to change.

---

### 6. Identify Risks and Assumptions

State:

* architectural risks
* unclear domain assumptions
* irreversible decisions
* dependency concerns

Flag anything requiring confirmation before coding.

---

### 7. Check DOD Alignment

List:

* DOD items this task advances
* DOD items intentionally untouched

---

### 8. Final Verdict

State one:

* APPROVED
* APPROVED WITH RESTRICTIONS
* NEEDS CLARIFICATION
* REJECTED

Explain briefly.

Wait for approval before coding.
