# Skill: phase-complete

## When to Use
When you believe all DOD items for the current phase are done.
Run once at the end of a phase — not per feature.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before running any checks. These files are the authoritative source for phase DOD.

- `CLAUDE.md` — active phase reference
- `docs/phase-3.md` — DOD checklist and deliverables

## Minimum Rules
- 100% test suite pass is mandatory for PHASE CLOSED
- Every DOD item must be confirmed COMPLETE — no partial credit
- Any unresolved CRITICAL finding from a quality-gate run blocks phase close
- Contract drift on any existing public endpoint blocks phase close
- All implemented items must have ticked DOD checkboxes (docs-sync must have run)

## Execution Steps
1. **DOD Audit** — Read the phase file. For every DOD item, state COMPLETE or INCOMPLETE with evidence.
2. **Test Suite** — Run `docker compose exec app php artisan test`. State pass/fail count.
3. **Open Findings** — Are there any unresolved CRITICAL or IMPORTANT items from recent quality-gate runs?
4. **Contract Drift** — Do all implemented resources match their documented contracts? No field renames, nullability changes, or missing keys?
5. **Docs Completeness** — All DOD checkboxes ticked? Any implemented architectural decisions missing an ADR?
6. **Verdict** — PHASE CLOSED or PHASE INCOMPLETE with a prioritized blocker list.

## Output Format

**Phase Complete: [Phase Name]**

**DOD Checklist**
| Item | Status | Evidence / Blocker |
|:-----|:-------|:-------------------|
| [item] | COMPLETE / INCOMPLETE | [test name / PR / or blocker] |

**Test Suite:** [N passed / N total] — PASS / FAIL
**Open Findings:** [None / list]
**Contract Drift:** [None / list of mismatches]
**Docs:** [All ticked / list of unticked items]

**Verdict:** PHASE CLOSED / PHASE INCOMPLETE
- [If INCOMPLETE: prioritized blocker list]
