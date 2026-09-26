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
| `phase-5.8.md` | Cross-Origin Request Execution         | Phase 5.9 start | Track B: 2 manual Electron-runtime verification items never signed off (no GUI runtime available); accepted as non-blocking |
| `phase-5.9.md` | Postman-Parity UX & First-Run Clarity  | Phase 5.10 start | Track E: 2 items unticked (header-overflow alignment recheck, hover-reveal regression check — both non-blocking, low risk) |
| `phase-5.10.md` | Team Integrity & Collaboration Onboarding | Phase 5.11 start | All DOD items complete; 475/475 backend, 1210/1210 frontend tests passing at closeout |
| `phase-5.11.md` | Deep UI/UX Polish & Power-User Efficiency Roadmap | Phase 5.12 start | All DOD items complete; 475/475 backend, 1292/1292 frontend tests passing at closeout |
| `phase-5.12.md` | Commercial Polish & Pre-Demo UX Audit | Phase 6 start | All DOD items complete (Electron themed-scrollbar item manually verified 2026-08-04 by founder) |
| `phase-5.13.md` | Contract Reuse, Auth Token Automation & Variable-Everywhere UX | Phase 7 start | All DOD items complete; archived late (left in `docs/` when Phase 6 opened) |
| `phase-6.md` | QA & Concurrency Tooling | Phase 7 start | All DOD items complete; 709/709 backend, 3060/3060 frontend, release gate Brave 82/82, Firefox 81/81 + 1 flaky-on-retry at closeout (see § Phase Closeout) |
| `phase-6.1.md` | Scenario Suite / Project Config UX Follow-Up | Phase 7 start | All findings F-01–F-04 remediated |
| `phase-6.2.md` | Product Feel, UX Polish & Core Feature Remediation | Phase 7 start | 34/34 tasks complete; Future Scope F-1–F-3 found already shipped at closeout (see phase-6.md § Phase Closeout); V-4 promoted to Phase 7 Track A2 |
| `phase-7.md` | V1 Hardening & Roles | Phase 8 start | All DOD items complete; released as v1.2.0; 746/746 backend, 3111/3111 frontend, release gate 166 passed / 0 flaky (Brave + Firefox) at closeout (see § Phase Closeout) |

## When Transitioning Phases

When a phase completes, run `phase-complete`, then:
1. Move `docs/phase-N.md` → `docs/archive/phase-N.md`
2. Update the table above
3. Update all phase references in the instruction system (see CLAUDE.md Section 7)
