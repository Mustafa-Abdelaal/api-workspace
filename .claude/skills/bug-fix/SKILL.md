# Skill: bug-fix

## Purpose

Structured bug investigation and minimal patch. Avoids overfix, prevents side-effect changes, guarantees schema consistency, and reproduces the failure first before patching.

## When to Use

* When a test is failing
* When behavior is inconsistent with the expected contract
* When a production/dev API response is wrong
* When a migration or model is behaving unexpectedly

## Steps

### 1. Reproduce First

Before touching any code:

* State the exact failing test name or the exact wrong behavior
* Run the test or reproduce the behavior manually
* Confirm the failure is deterministic

### 2. Isolate the Cause

* Read the failing test + the code it exercises
* Identify the smallest possible component that is wrong
* Do NOT look at unrelated code

Checklist:

* Is it a validation rule issue?
* Is it a controller logic issue?
* Is it a model relationship issue?
* Is it a migration column type issue?
* Is it a route binding issue?
* Is it a missing auth middleware issue?

### 3. State the Root Cause

Write one sentence: "The bug is caused by X in Y because Z."

If you cannot state it in one sentence, you don't know the root cause yet. Keep investigating.

### 4. Plan the Minimal Fix

* What is the smallest change that fixes the root cause?
* Does the fix touch more than one file? If yes, justify why.
* Does the fix introduce new logic that could have side effects?

### 5. Contract Drift Check

Verify that the planned fix does **NOT** unintentionally change the API contract. Ensure no breaking changes to:

* Response object structures
* Nullable / Required semantics
* Field names or data types
* PHP Enum values
* Resource inheritance behavior

### 6. Scope Guard

Do **NOT** use a bug fix as an opportunity to tidy up. You must strictly avoid:

* Refactoring unrelated code block or styling
* Renaming unrelated classes or files
* Introducing new helper methods or clever abstractions
* "Cleaning up" software architecture or debt during the patch

### 7. Apply the Fix

Change only what is necessary to satisfy the root cause.

### 8. Verify the Fix

* Re-run the failing test(s)
* Run the full test suite: `php artisan test`
* Confirm no regressions

### 9. Write a Regression Test (if missing)

If the bug was not caught by an existing test, add a test that would have caught it.

## Output Format

```
## Bug Fix: [Short Description]

**Reproduction:** php artisan test --filter test_user_cannot_access_other_project
**Failure:** Expected 403, got 200

**Root Cause:** The `authorize()` method in UpdateProjectRequest returns `true` unconditionally — it does not check if the authenticated user owns the project.

**Contract Drift Check:** No semantic fields changed. Field names, types, and resource structures remain exactly as previously declared.

**Scope Guard Compliance:** Confirmed. Fix is strictly isolated; no structural cleanups or refactoring attempted.

**Fix:**
- File: app/Http/Requests/UpdateProjectRequest.php
- Change: `return true` → `return $this->user()->id === $this->route('project')->user_id`

**Scope:** 1 file, 1 line change.

**Verification:** php artisan test → all tests pass.

**Regression Test Added:** test_user_cannot_update_another_users_project

```z