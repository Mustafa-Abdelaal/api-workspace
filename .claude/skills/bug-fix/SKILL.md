---
name: bug-fix
description: Reproduce-first bug fixing in this repo — reproduce, isolate, state the root cause in one sentence, minimal fix, regression test, contract-drift check. Use for any failing test, wrong API behavior, broken UI behavior, or reported bug.
---

# Skill: bug-fix

## When to Use
Failing test · wrong API behavior · migration/model misbehavior · contract drift.

## Load — Read These Files Before Proceeding
> Identify the affected layer, then use the Read tool on the corresponding file(s) before touching any code. Rules in these files are authoritative.

- Controller/Service → `docs/rules/backend.md`
- Migration/Model → `docs/rules/laravel-12.md` + `docs/rules/architecture.md`
- Frontend → `docs/rules/frontend.md`
- Test → `docs/rules/testing.md`

## Minimum Rules (fallback if files unavailable)
- Reproduce the failure before touching any code
- State the root cause in one sentence before patching
- Fix only the root cause — no scope creep, no refactoring
- Verify no contract drift (field names, nullability, types, enum values)
- Run `scripts/verify.sh` after applying the fix

## Execution Steps
1. **Reproduce** — Run the exact failing test or reproduce manually. Confirm deterministic.
2. **Isolate** — Read failing test + the code it exercises. Find the smallest wrong component. Check: validation? auth? model relationship? migration column type? route binding?
3. **State root cause** — "The bug is caused by X in Y because Z." If you can't state it in one sentence, keep investigating.
4. **Plan minimal fix** — Smallest change to fix root cause. Justify multi-file changes. Flag side-effect risks.
5. **Contract drift check** — Confirm fix does NOT alter: response structure · nullability · field names · enum values · resource inheritance.
6. **Scope guard** — Do NOT refactor unrelated code, rename unrelated files, or introduce abstractions.
7. **Apply fix**
8. **Verify** — Rerun the failing test, then `scripts/verify.sh`. Confirm no regressions. User-visible bug → reproduce the original report in the live app and confirm it's gone (test against the user's exact example, not a stand-in).
9. **Regression test** — If no existing test caught this bug, add one — written before the fix and seen failing.
10. **Ship** — independent review, docs-sync and commit per `feature-development` §6–§8.

## Output Format

**Bug Fix: [Description]**
- Reproduction: `[exact command or UI steps]`
- Failure: [expected vs actual]
- Root Cause: [one sentence: "caused by X in Y because Z"]
- Contract Drift: [None / description]
- Fix: `[file:line]` — [what changed]
- Scope: [N files, N lines]
- Verification: [pass / regressions found]
- Regression Test: [test name or "existing coverage sufficient"]
