# docs/archive/

Completed phase documentation. These files are read-only historical records.

## Convention

| Rule                | Detail                                                                                                   |
|:--------------------|:---------------------------------------------------------------------------------------------------------|
| **When to archive** | When all DOD items are verified and the project moves to the next phase                                  |
| **Naming**          | Keep original filename: `phase-N.md`                                                                     |
| **Content**         | Never modify archived files — they are a permanent record                                                |
| **Loading**         | Never load these files during active development — they contain completed work and no active constraints |

## Contents

| File           | Phase                                  | Archived        | Notes                        |
|:---------------|:---------------------------------------|:----------------|:-----------------------------|
| `phase-1.md`   | Backend Foundation                     | Phase 2 start   | 146 tests / 558 assertions   |
| `phase-2.md`   | Web Application Foundation             | Phase 3 start   | 150 tests / 578 assertions   |
| `phase-3.md`   | Runtime Execution & Automation         | Phase 4 start   | All DOD items complete       |
| `phase-4.md`   | UX/UI Hardening & Developer Experience | Phase 5 start   | 362 tests / 1232 assertions  |
| `phase-5.md`   | Polish, Import Fix & Desktop App       | Phase 5.5 start | All DOD items complete       |
| `phase-5.5.md` | Pre-Launch Hardening                   | Phase 5.6 start | 398 tests / 1370 assertions  |
| `phase-5.6.md` | Post-Launch UX Hardening               | Phase 5.7 start | All DOD items complete       |
| `phase-5.7.md` | Request Power Tools & UX Correctness   | Phase 5.8 start | All DOD items complete       |

## When Transitioning Phases

When a phase completes, run `phase-complete`, then:
1. Move `docs/phase-N.md` → `docs/archive/phase-N.md`
2. Update the table above
3. Update all phase references in the instruction system (see CLAUDE.md Section 7)
