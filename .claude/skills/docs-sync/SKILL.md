# Skill: docs-sync

## When to Use
- Completing a phase DOD item
- Implementation departed from documented rules
- A permanent workspace rule needs to be committed to `CLAUDE.md`

## Minimum Rules (fallback if files unavailable)
- Documentation changes require the same precision as a code patch
- Only correct factual errors, check off completed items, or record permanent constraints
- No rewriting stable philosophy sections or cosmetic rewording
- No speculative documentation for unstarted features
- Apply one targeted patch; do not modify neighboring text

## Active Documents

| File                          | Update Condition                                                        |
|:------------------------------|:------------------------------------------------------------------------|
| `CLAUDE.md`                   | Append permanent global directives or workspace quirks only             |
| `docs/phase-6.md`             | Toggle DOD checkboxes `[ ]` → `[x]`; update route inventory if modified |
| `docs/decisions/NNN-title.md` | Create when an architecture decision is detected (see below)            |
| `README.md` (Feature Guide / user-manual section) | A user-visible flow, option, keyboard shortcut, or default changed, was added, or was removed |
| `docs/handbook/user-guide/*.md`   | Same module's user-visible behavior changed (new option, changed default, renamed label, added/removed step) |
| `docs/handbook/user-guide/visual-guide-*.md` + `images/**/*.png` | A screenshotted screen's layout, labels, or steps changed — retake the affected screenshot(s), don't just edit prose |
| `docs/handbook/technical/*.md`    | Same module's underlying mechanism changed (what's enforced server- vs. client-side, state ownership, a documented algorithm/decision rule) — including correcting a doc whose claim the change falsifies |
| `docs/handbook/README.md`         | A module gains/loses handbook coverage, or its one-line summary goes stale |
| `docs/handbook/changelog/*.md` + `docs/handbook/changelog/README.md` | A new tag is cut — add a new `vX.Y.Z.md` patch-notes doc (What's New / Fixes & Improvements, `⚙ Technical note` where warranted, Previous/Next footer nav) and a row in the index table |

## ADR Detection — Create `docs/decisions/` entry when:
1. MySQL schema definition changes (new table, index, isolation change)
2. DTO/Resource inheritance strategy changes
3. ID strategy changes (ULID, UUID, autoincrement)
4. Eloquent relationship or polymorphism structure changes
5. Runtime boundary changes (client ↔ backend execution model)
6. Theme system changes (light/dark mode implementation strategy)
7. New Zustand store shape or state ownership decisions

## Execution Steps
1. List every file touched in the implementation.
2. Identify the minimum characters/checkboxes needed to reflect new state.
3. Check ADR eligibility and CLAUDE.md ledger eligibility.
4. Apply targeted patch only.

## Output Format

**Docs Sync Report**
- Changes Detected: [structural changes list]
- Doc Updates: [file → what changed]
- ADR: [path or "None"]
- Skipped: [files unchanged + reason]
