---
name: phase-gate
description: Scope check of a task against the active phase's DOD and hard stops (CLAUDE.md §1) — classifies in/out of scope and the minimal slice. Use when scope is unclear or a task may belong to a future phase; feature-development runs it inline.
---

# Skill: phase-gate

## When to Use
Before implementing any feature, introducing a new model/pattern, or when scope feels unclear.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. These files are the authoritative source for phase scope and DOD.

- `CLAUDE.md` — active phase, scope boundaries
- `docs/phase-8.md` — current DOD and deliverables

## Minimum Rules (fallback if files unavailable)
- Current phase is Phase 8 — Auth, Interop & Scripting, see `docs/phase-8.md`. Phase 9+ entities are out of scope.
- Hard stops for Phase 8: backlog items not yet promoted (`docs/backlog.md`), Track C (OAuth2) or Track D (scripts) implementation before its ADR (C1/D1) is confirmed by the user, permission grain finer than "may edit this project" (ADR 025), distributed cloud worker fleets/remote cluster coordination, enterprise performance benchmarking or DDoS-style volume generation, real-time multi-user collaborative execution sync loops, backend-side request orchestration (client stays the only dispatcher, OAuth2 token requests included), assertion DSLs or scripting beyond D1's confirmed ADR, plugin engines, WebSocket/realtime sync, offline-first sync, speculative abstractions (repositories, CQRS, event sourcing).
- No speculative abstractions. Implement the smallest viable slice that satisfies the DOD item.
- Irreversible decisions (schema drops, public contract changes) are on CLAUDE.md's *Escalate Only When* list — ask for those, nothing else.
- Do not partially implement deferred systems.

## Execution Steps
1. **Identify phase** — State the active phase from CLAUDE.md.
2. **Classify task** — Belongs to current phase? If primarily future-phase, STOP and explain.
3. **Scope check** — Does it introduce: concurrency engine · realtime/websocket · plugin systems · speculative abstractions · Electron packaging · unrelated features? If yes, STOP or defer the offending part.
4. **Minimal slice** — Smallest implementation satisfying the DOD item without blocking future phases.
5. **File list** — List only files likely to change.
6. **Risk flags** — Architectural risks, unclear domain assumptions, irreversible decisions requiring confirmation.
7. **DOD mapping** — Which DOD items does this advance? Which are intentionally untouched?
8. **Verdict** — State one: APPROVED / APPROVED WITH RESTRICTIONS / NEEDS CLARIFICATION / REJECTED. APPROVED or APPROVED WITH RESTRICTIONS → proceed immediately (no approval wait). NEEDS CLARIFICATION only when an *Escalate Only When* item applies. REJECTED → report it as deferred and move on.

## Output Format

**Phase Gate: [Task]**
- Phase: [active phase]
- Classification: [In scope / Out of scope / Partial — deferred items listed]
- Scope risks: [list or "None"]
- Minimal slice: [description]
- Files affected: [list]
- DOD items advanced: [list]
- Verdict: [APPROVED / APPROVED WITH RESTRICTIONS / NEEDS CLARIFICATION / REJECTED]
- [Brief justification if not APPROVED]
