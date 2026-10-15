# ADR 035 — Workflow-Scoped Extract Variables

**Status:** Accepted (direction from the user's WF-06 backlog item and the batch coordinator, 2026-10-16).
**Date:** 2026-10-16
**Phase:** 8

---

## Context

A Workflow step's **Extract Variables** rule had a scope dropdown (`env`/`project`/`global`, default `env`), and every run and every Edit-view **Send** wrote the extracted value into that real variable store. The user's view (backlog WF-06): a value pulled out mid-workflow, such as a login token or a created order id, has no business outside the Workflow. It cluttered the Variables panel, overwrote shared environment values, and leaked into unrelated request tabs.

Postman's collection-run variables are the precedent: they live for the run, later requests in the run see them, and nothing else does.

## Decision

1. **New scope value `workflow`** — added to the accepted values of a step's `extract.*.scope` (`HasScenarioStepRules`) and to the client's `VariableExtractionScope`. Additive (Rule 10): the column is the existing JSON `scenario_steps.extract`, so no migration; the Resource passes the rules through unchanged.
2. **Legacy rules keep their scope.** A stored `env`/`project`/`global` rule, or one with no scope (read as `env`, as before), behaves exactly as it did. No data migration.
3. **No dropdown; the name is select-or-type.** Typing a name makes the rule `workflow`. Picking an existing Environment, Project or Global variable from the name's list makes the rule write to that scope; the scope then shows read-only beside the name, as it does for a legacy rule. Typing over a picked name makes it `workflow` again. The list starts with nothing highlighted: only the arrow keys highlight an option, and `Enter` with none highlighted keeps the typed name, so a new name that matches an existing variable can't silently become a write to it. No separate "promote to env" control: picking an existing variable covers that need.
4. **Where workflow values live.** A run keeps using its run-local Shared Thread Variables pool (highest priority, so a workflow value beats a Session override and every stored scope inside the run), and starts empty, like a Postman collection run. In addition, `scenarioRunStore.workflowVariables[suiteId]` (in memory, client only, keyed by the suite id or a new Workflow's temp tab id) keeps the latest value of each `workflow`-scoped name, written by both runs and Edit-view Sends. Only the Edit view's Send reads it, ahead of every other scope, so step 1's Send feeds step 2's — and only for the names an *earlier* step still extracts into `workflow` scope, the same rule as the chips and the run's pre-flight. It is never sent to the server, never persisted, and never shown in the Variables panel. Because it holds extracted tokens, logout and login clear the whole store (`clearSessionOnLogout`/`loadUIStoreForUser` call `resetScenarioRunStore`), which also aborts every run in flight and bumps a session epoch; a run step or Edit-view Send that was in flight writes what it extracted only if the epoch is unchanged. Deleting a Workflow drops its entry.
5. **Editor awareness.** In the Edit view, each step's `{{variable}}` autocomplete and chips include the `workflow` names *earlier* steps extract (the same rule as the run's pre-flight check), labelled **This workflow**; a same-named stored variable is dropped from that step's list, since the workflow value wins there. A workflow chip shows the latest value or "set by an earlier step of this workflow", and offers no Session override, which would not win inside the workflow.

## Consequences

- New rules no longer touch the Variables panel. A user who wants the old behaviour picks the variable from the list.
- A workflow value survives switching tabs and Edit ↔ Run, but not a page reload or the end of the session; re-running or re-sending the step recreates it.
- Saving a brand-new Workflow re-opens it under its real id, so values from Sends made before the first save are not carried over.
- The run history still records the run's Shared Thread Variables, workflow values included, as before.
