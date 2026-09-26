---
name: phase-complete
description: End-of-phase audit — every DOD item with evidence, full backend/frontend/release-gate suites, open findings, contract drift, docs completeness; then the phase-transition checklist. Use once, when the current phase's DOD looks done.
---

# Skill: phase-complete

## When to Use
When you believe all DOD items for the current phase are done.
Run once at the end of a phase — not per feature.

## Load — Read These Files Before Proceeding
> Use the Read tool on every file below before running any checks. These files are the authoritative source for phase DOD.

* `CLAUDE.md` — active phase reference
* `docs/phase-8.md` — current phase DOD checklist and deliverables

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
7. **Docs Completeness** — All DOD checkboxes ticked? Any implemented architectural decisions missing an ADR? `docs/stale-screenshots.md` empty? If not, recapture the listed images in one batch with the `visual-guide` skill and clear the rows.
8. **Workflow check** — Audit the review-skip rule (`feature-development` §6) against the phase's commits: the phase starts at the commit that added its DOD file (`START=$(git log --diff-filter=A --format=%h -- docs/phase-N.md | tail -1)`). List skipped reviews with `git log -E --grep='^Verification:.*review: n/a' --format='%h %s' $START..HEAD` (anchored to the report line — an unanchored grep also matches commits that merely mention the phrase); for each, check whether a later commit had to fix behavior in the same files (`git log --format='%h %s' <skip>..HEAD -- <file>`). Any such miss → tighten §6 (and CLAUDE.md §1a) in a reviewed commit and say so in the report; none → state "review skips: N, misses: 0".
9. **Verdict** — PHASE CLOSED or PHASE INCOMPLETE with a prioritized blocker list.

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

**Workflow check:** review skips: N, misses: M [list]

**Verdict:** PHASE CLOSED / PHASE INCOMPLETE
* [If INCOMPLETE: prioritized blocker list]

## Phase Transition Checklist (run after PHASE CLOSED)

All locations that must be updated when the active phase closes and the next begins (moved here from CLAUDE.md so it doesn't load on every turn):

| File | What to Change |
|:-----|:---------------|
| `CLAUDE.md` §1 Phase / Phase DOD / Scope Boundary rows | New phase number, name, DOD file, and out-of-scope entities |
| `CLAUDE.md` §3 Task Matrix | Phase-file path in the "Phase or DOD alignment" row |
| `CLAUDE.md` §4 Workflow ALIGN step | Phase number |
| `.claude/skills/project-planning/SKILL.md` | Load section + Phase Validation: phase number and hard-stop entity list |
| `.claude/skills/quality-gate/SKILL.md` | Phase file path, if referenced |
| `.claude/skills/phase-gate/SKILL.md` | Load section + Minimum Rules: phase number and entity list |
| `.claude/skills/phase-complete/SKILL.md` | Load section: phase reference |
| `.claude/skills/docs-sync/SKILL.md` | Active Documents table: phase file path |
| `docs/archive/README.md` | Contents table: add the closed phase row; move the phase file into `docs/archive/` |

Verify with `grep -rn "phase-<old>" CLAUDE.md .claude/skills` — zero hits outside history.

