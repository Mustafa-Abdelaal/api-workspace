# Skill: phase-complete

## When to Use
When you believe all DOD items for the current phase are done.
Run once at the end of a phase — not per feature.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before running any checks. These files are the authoritative source for phase DOD.

* `CLAUDE.md` — active phase reference
* `docs/phase-5.12.md` — current phase DOD checklist and deliverables

## Minimum Rules
* 100% backend, frontend, and release-gate test pass is mandatory for PHASE CLOSED
* Every DOD item must be confirmed COMPLETE — no partial credit
* Any unresolved CRITICAL finding blocks phase close
* Contract drift on any existing public endpoint blocks phase close
* All implemented items must have ticked DOD checkboxes (docs-sync must have run)

## Execution Steps
1. **DOD Audit** — Read the phase file. For every DOD item, state COMPLETE or INCOMPLETE with evidence.
2. **Backend Tests** — Run `docker compose exec app php artisan test`. State pass/fail count.
3. **Frontend Tests** — Run project frontend test suite (`npm run test` or equivalent). State pass/fail count.
4. **Release Gate** — Run `npx playwright test e2e/release-gate`. State pass/fail count.
5. **Open Findings** — Are there any unresolved CRITICAL or IMPORTANT items from recent quality-gate, security, or browser audits?
6. **Contract Drift** — Do all implemented resources match documented contracts? No field renames, nullability changes, or missing keys?
7. **Docs Completeness** — All DOD checkboxes ticked? Any implemented architectural decisions missing an ADR?
8. **Verdict** — PHASE CLOSED or PHASE INCOMPLETE with a prioritized blocker list.

## Output Format

**Phase Complete: [Phase Name]**

### DOD Checklist
| Item   | Status                | Evidence / Blocker |
|:-------|:----------------------|:-------------------|
| [item] | COMPLETE / INCOMPLETE | [evidence]         |

**Backend Tests:** [N passed / N total] — PASS / FAIL
**Frontend Tests:** [N passed / N total] — PASS / FAIL
**Release Gate:** [N passed / N total] — PASS / FAIL
**Open Findings:** [None / list]
**Contract Drift:** [None / list of mismatches]
**Docs:** [All ticked / list of unticked items]

**Verdict:** PHASE CLOSED / PHASE INCOMPLETE
* [If INCOMPLETE: prioritized blocker list]
