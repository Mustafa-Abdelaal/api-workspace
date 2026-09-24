---
name: quality-gate
description: Pre-merge / pre-DOD-tick gate for a change in this repo — runs the full mechanical verification (scripts/verify.sh --full), then an independent reviewer subagent against the review-checklist rule IDs, and returns APPROVED or CHANGES REQUESTED. Use after implementing, before marking a DOD item complete, before a release, or when asked to "review", "gate", or "check" work.
---

# Skill: quality-gate

The author of a change does not grade it. This gate is two independent halves: tooling (mechanical, deterministic) and a fresh `reviewer` subagent (judgment). You orchestrate and fix; you don't self-certify.

## Scope protection

If a check fails in code unrelated to the change under review: confirm it is pre-existing (`git stash push -u` → run the exact failing command, not `verify.sh` → `git stash pop`; skip the stash if the tree holds work you didn't create and report it as unverified), report it, and do not fix it inside this change.

## Pass 1 — Mechanical (tooling)

```bash
scripts/verify.sh --full
```

Runs, and fails on any of: Pint · Larastan (level 5 + baseline) · PHPUnit · ESLint · `tsc -b` (frontend) · vitest (full) · `tsc` (e2e release-gate). Never substitute bare `tsc --noEmit` in `frontend/` — it is a composite root and checks nothing (CLAUDE.md §9).

For a quick gate on just the current change, `scripts/verify.sh` (changed files only) is acceptable; a DOD tick or release requires `--full`.

## Pass 2 — Independent review

Launch the `reviewer` subagent (`subagent_type: "reviewer"`) with the task statement, the scope (uncommitted diff, or a commit range such as `<base>..HEAD`), and the touched areas. It walks `docs/rules/review-checklist.md` and CLAUDE.md §2 and returns verified findings with rule IDs.

Fix Critical/Important findings, re-run Pass 1, re-review if fixes were non-trivial (max 2 rounds).

## Pass 3 — Contract & docs (when applicable)

- A backend Resource changed → run `contract-drift-check`.
- User-visible behavior changed → `docs-sync` must have run; the reviewer's DOC block covers whether it did.

## Severity

- `[CRITICAL]` security issue, data leak, auth failure, contract break, feature doesn't work
- `[IMPORTANT]` architecture violation, missing coverage, failing check, docs now false
- `[SUGGESTION]` non-blocking

## Output

### Quality Gate: [Feature]

| Check | Status |
|---|---|
| Pint · Larastan · PHPUnit | pass / fail (counts) |
| ESLint · tsc (frontend) · vitest | pass / fail (counts) |
| tsc (e2e) | pass / fail |
| Reviewer verdict | APPROVE / CHANGES REQUESTED (N findings, N fixed) |
| Contract drift | clean / drift / n/a |
| Docs sync | done / missing / n/a |

**Findings** — Critical / Important / Suggestions, each with rule ID and `file:line`.

**Pre-existing failures (not introduced here):** list or "none".

**DOD Status:** Satisfies / Partial / Fails — reason

**Verdict:** APPROVED / CHANGES REQUESTED
