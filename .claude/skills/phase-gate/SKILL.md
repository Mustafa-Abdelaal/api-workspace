# Skill: phase-gate

## When to Use
Before implementing any feature, introducing a new model/pattern, or when scope feels unclear.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before doing any work. These files are the authoritative source for phase scope and DOD.

- `CLAUDE.md` — active phase, scope boundaries
- `docs/phase-5.11.md` — current DOD and deliverables

## Minimum Rules (fallback if files unavailable)
- Current phase is Phase 5.11 (Deep UI/UX Polish & Power-User Efficiency Roadmap). Phase 6+ entities are out of scope.
- Phase 6 is QA & Concurrency Tooling.
- Hard stops for Phase 5.11: concurrency batch dispatchers, scenario suite execution engine, multi-thread assertion engine, distributed workers, WebSocket/realtime sync, offline-first sync, plugin systems, speculative abstractions (repositories, CQRS, event sourcing), full CodeMirror/Monaco migration (highlighting-only per phase doc), History IA redesign beyond filter/relabel.
- No speculative abstractions. Implement the smallest viable slice that satisfies the DOD item.
- Irreversible decisions (schema drops, public contract changes) require explicit confirmation.
- Do not partially implement deferred systems.

## Execution Steps
1. **Identify phase** — State the active phase from CLAUDE.md.
2. **Classify task** — Belongs to current phase? If primarily future-phase, STOP and explain.
3. **Scope check** — Does it introduce: concurrency engine · realtime/websocket · plugin systems · speculative abstractions · Electron packaging · unrelated features? If yes, STOP or defer the offending part.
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
