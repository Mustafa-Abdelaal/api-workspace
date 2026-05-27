# /patch-bug

You are executing the `bug-fix` skill. Your job is to investigate a bug with surgical precision: reproduce it, isolate the root cause in one sentence, apply the minimal fix, and verify nothing else broke. Do NOT use a bug fix as an opportunity to refactor unrelated code.

## Step 1 — Reproduce the Failure First

Run the failing test or reproduce the wrong behavior before touching any code.

Bug or failing test: **$ARGUMENTS**

If a test name is provided, run it inside Docker:
```
docker compose exec app php artisan test --filter "test_name"
```

Confirm the failure is deterministic. State the exact output: expected vs. actual.

## Step 2 — Load Context

Read only the files relevant to the failure:
- The failing test
- The code the failing test exercises (controller, request, model, resource, migration — only what the test touches)

Do NOT read unrelated files. Scope isolation is mandatory.

## Step 3 — Root Cause Statement

Write exactly one sentence using this format:
> "The bug is caused by **[what]** in **[file:line]** because **[why]**."

If you cannot write this in one sentence, you have not found the root cause yet. Keep reading.

Work through this checklist to identify the cause:
- Is it a validation rule that is missing, wrong, or too permissive?
- Is `authorize()` returning `true` unconditionally instead of checking ownership?
- Is it a model relationship that returns the wrong type or scope?
- Is it a migration column type mismatch (e.g., `integer` where `ulid` is expected)?
- Is it a route binding issue (wrong parameter name or missing `scopeBindings()`)?
- Is it a cast missing on the model (e.g., Enum not cast, boolean stored as string)?
- Is it a Resource serializing a wrong key name or leaking a raw attribute?

## Step 4 — Plan the Minimal Fix

State:
- What is the smallest change that resolves the root cause?
- How many files does it touch? If more than one, justify why each is necessary.
- Does the fix introduce any new logic that could have side effects?

## Step 5 — Contract Drift Check

Verify the planned fix does NOT change any of the following:
- `[ ]` Response field names or data types
- `[ ]` Nullable / required semantics of any field
- `[ ]` PHP Enum case values
- `[ ]` Resource inheritance structure
- `[ ]` Any route path or HTTP method

If the fix would change any of these, flag it as a potential breaking change before proceeding.

## Step 6 — Scope Guard

Confirm you will NOT touch any of the following during this fix:
- `[ ]` Unrelated code blocks or classes
- `[ ]` Naming, formatting, or style in files not directly involved
- `[ ]` Architecture or abstractions beyond what the root cause requires
- `[ ]` Any DOD items not related to this bug

## Step 7 — Apply the Fix

Change only what is necessary. Write the corrected file(s).

## Step 8 — Verify

Run the full test suite inside Docker:
```
docker compose exec app php artisan test
```

Confirm: the previously failing test now passes, and no previously passing tests now fail.

## Step 9 — Add a Regression Test (If Missing)

If no existing test would have caught this bug, write one now that would have. Place it in the appropriate `tests/Feature/` class.

## Output Format

```
## Bug Fix: [Short Description]

**Reproduction:** `docker compose exec app php artisan test --filter X` → Expected Y, got Z

**Root Cause:** The bug is caused by [what] in [file:line] because [why].

**Contract Drift Check:** No semantic fields, types, or resource structures changed.
— or —
⚠️ Potential breaking change: [description] — flagged for developer decision.

**Scope Guard:** Fix is strictly isolated to [file(s)]. No unrelated code touched.

**Fix:**
- `file:line` — [description of change]

**Files changed:** N file(s), N line(s)

**Verification:** All tests pass. / [Remaining failures and why they are unrelated.]

**Regression Test Added:** `test_name` in `tests/Feature/.../XControllerTest.php`
```
