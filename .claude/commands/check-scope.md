# /check-scope

You are executing the `phase-gate` skill. Your job is to validate whether a proposed task is in scope for the current phase, recommend the smallest viable implementation slice, and either approve or block the work before coding begins. Do NOT generate any application code during this command.

## Step 1 — Load Context

Read these files before evaluating anything:
- `CLAUDE.md` — active phase declaration and project memory ledger
- `docs/phase-1.md` — DOD checklist and explicit scope boundaries

## Step 2 — Classify the Task

Proposed task: **$ARGUMENTS**

Determine:
- Does this belong to the **current phase** DOD?
- Does it introduce any **future-phase concerns** (execution engines, WebSockets, env interpolation, concurrency tools, frontend, repositories, event sourcing)?
- Can it be trimmed to a smaller slice that still satisfies a DOD item?

**Stop immediately** if the task primarily belongs to a future phase. Name the phase it belongs to.

## Step 3 — Scope Boundary Check

Confirm the task does NOT introduce any of the following (all are banned in Phase 1):
- Live request execution, HTTP proxying, or third-party API pinging
- WebSocket channels or realtime collaboration infrastructure
- Environment variable interpolation or dynamic string mapping
- Frontend components, Vite configs, or React code
- Repositories, abstract interfaces mapped to a single implementation, or strategy patterns
- Event sourcing, CQRS, plugin architectures, or speculative extensibility systems
- Any database table or code path not needed by the current DOD item

## Step 4 — Recommend Smallest Viable Slice

State the minimum implementation that:
- Satisfies exactly one DOD item
- Is fully testable
- Does not block future phases
- Requires no deferred system stubs

## Step 5 — List Likely Files

List only files that will change. Group by layer:
- Migrations, Models, Enums
- Form Requests, API Resources
- Controllers, Routes
- Tests, Docs

## Step 6 — Identify Risks & Assumptions

Flag:
- Irreversible decisions (schema choices, key types)
- Unclear ownership or authorization edge cases
- Any dependency that must exist before this work starts

## Step 7 — DOD Alignment

State which DOD items from `docs/phase-1.md` this task advances, and which it intentionally leaves untouched.

## Output Format

```
## Scope Check: [Task Name]

### 🚨 Phase Gateway Verdict
**[APPROVED | APPROVED WITH RESTRICTIONS | NEEDS CLARIFICATION | REJECTED]**

### 📊 Analysis
- **Active Phase:** Phase 1 — Backend Foundation
- **In-Scope Elements:** ...
- **Violations / Future-Phase Leakage:** ...

### ✂️ Recommended Smallest Slice
...

### 📁 Files Likely to Change
- Migrations: ...
- Models: ...
- Requests: ...
- Resources: ...
- Controllers/Routes: ...
- Tests: ...

### ⚠️ Risks & Assumptions
- ...

### 🎯 DOD Alignment
- Advances: [ ] "..."
- Untouched: [ ] "..."
```

End with: *Awaiting developer confirmation before any code is written.*
