---
name: docs-sync
description: Keep user-facing and technical docs in sync with code (CLAUDE.md Rule 11) — diffs from the last synced commit recorded in docs/sync-state.md, updates README Feature Guide, docs/handbook, phase DOD checkboxes, ADRs. Use after any user-visible or behavioral change, and before every agent commit that has one.
---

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
| `CLAUDE.md`                   | Append permanent global directives only. Tooling quirks go in `frontend/CLAUDE.md` / `backend/CLAUDE.md` (root only if cross-cutting) |
| `docs/sync-state.md`          | Advance `last_synced_commit` after every sync pass (see below)          |
| `docs/rules/review-checklist.md` | A new defect class was found in review/audit — add a rule ID (never renumber) |
| `docs/phase-8.md`             | Toggle DOD checkboxes `[ ]` → `[x]`; update route inventory if modified |
| `docs/decisions/NNN-title.md` | Create when an architecture decision is detected (see below)            |
| `README.md` (Feature Guide / user-manual section) | A user-visible flow, option, keyboard shortcut, or default changed, was added, or was removed |
| `docs/handbook/user-guide/*.md`   | Same module's user-visible behavior changed (new option, changed default, renamed label, added/removed step) |
| `docs/handbook/user-guide/visual-guide-*.md` | A screenshotted screen's labels or steps changed — fix the prose, caption and alt text in the same commit |
| `docs/stale-screenshots.md` | A visual-guide screenshot no longer matches the app — add a row (image, guide, what changed, commit) instead of retaking it in the slice. Recaptured as one batch with the `visual-guide` skill before a release tag and at phase close; remove the rows it clears. A slice whose whole purpose is a guide (e.g. `/visual-guide`) retakes its own images directly |
| `docs/handbook/technical/*.md`    | Same module's underlying mechanism changed (what's enforced server- vs. client-side, state ownership, a documented algorithm/decision rule) — including correcting a doc whose claim the change falsifies |
| `docs/handbook/README.md`         | A module gains/loses handbook coverage, or its one-line summary goes stale |
| `docs/product/features.md`, `feedback.md`, `priorities.md` | A user-visible capability shipped (a `features.md` line), something the owner asked for shipped (its `feedback.md` outcome), or a ranked item shipped or was added (`priorities.md`); see the `product-owner` skill |
| `docs/handbook/changelog/*.md` + `docs/handbook/changelog/README.md` | A new tag is cut — first clear `docs/stale-screenshots.md` (batch recapture), then add a new `vX.Y.Z.md` patch-notes doc (What's New / Fixes & Improvements, `⚙ Technical note` where warranted, Previous/Next footer nav) and a row in the index table |

## ADR Detection — Create `docs/decisions/` entry when:
1. MySQL schema definition changes (new table, index, isolation change)
2. DTO/Resource inheritance strategy changes
3. ID strategy changes (ULID, UUID, autoincrement)
4. Eloquent relationship or polymorphism structure changes
5. Runtime boundary changes (client ↔ backend execution model)
6. Theme system changes (light/dark mode implementation strategy)
7. New Zustand store shape or state ownership decisions

## Sync Bookmark — `docs/sync-state.md`

`last_synced_commit` records the newest commit whose docs impact has been checked. It is what makes Rule 11 hold across sessions instead of depending on whether one session remembered.

## Execution Steps
1. **Collect the change set:** `git log --oneline <last_synced_commit>..HEAD` plus the uncommitted working tree (`git status --short`). Commits in the range whose message carries a `Docs:` line that names files were already synced in-tree — only re-check those that say `Docs: none` while touching user-visible code, and commits with no `Docs:` line at all.
2. For each change, map touched files to the docs that own them (Active Documents table; `docs/handbook/README.md` lists module coverage).
3. Identify the minimum characters/checkboxes needed to reflect new state — including correcting any doc claim the change made false.
4. Check ADR eligibility and CLAUDE.md ledger eligibility.
5. Apply targeted patches only.
6. **Advance the bookmark** to the current `HEAD` (`git rev-parse HEAD`) only after every needed edit is written, and stage `docs/sync-state.md` in the same commit as the doc edits.

## Output Format

**Docs Sync Report**
- Changes Detected: [structural changes list]
- Doc Updates: [file → what changed]
- ADR: [path or "None"]
- Skipped: [files unchanged + reason]
- Bookmark: [old → new `last_synced_commit`]
