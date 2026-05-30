# Skill: phase-gate

## When to Use
Before implementing any feature, introducing a new model/pattern, or when scope feels unclear.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. These files are the authoritative source for phase scope and DOD.

- `CLAUDE.md` — active phase, scope boundaries
- `docs/phase-4.md` — current DOD and deliverables

## Minimum Rules (fallback if files unavailable)
- Current phase is Phase 4. Phase 5+ entities (distributed cloud worker fleets, remote cluster coordination, real-time multi-user collaborative execution sync) are out of scope.
- No speculative abstractions (repositories, CQRS, plugin systems, websockets, realtime).
- Implement the smallest viable slice that satisfies the DOD item.
- Irreversible decisions (schema drops, public contract changes) require explicit confirmation.
- Do not partially implement deferred systems.

## Execution Steps
1. **Identify phase** — State the active phase from CLAUDE.md.
2. **Classify task** — Belongs to current phase? If primarily future-phase, STOP and explain.
3. **Scope check** — Does it introduce: runtime execution systems · realtime/websocket · plugin systems · speculative abstractions · unrelated features? If yes, STOP or defer the offending part.
4. **Minimal slice** — Smallest implementation satisfying the DOD item without blocking future phases.
5. **File list** — List only files likely to change.
6. **Risk flags** — Architectural risks, unclear domain assumptions, irreversible decisions requiring confirmation.
7. **DOD mapping** — Which DOD items does this advance? Which are intentionally untouched?
8. **Verdict** — State one: APPROVED / APPROVED WITH RESTRICTIONS / NEEDS CLARIFICATION / REJECTED. Wait for approval before coding.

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
