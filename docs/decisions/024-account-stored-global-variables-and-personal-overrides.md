# ADR 024 — Account-Stored Global Variables and Personal Variable Overrides

**Status:** Accepted — the `variable_overrides` key amended by ADR 036 (per-environment overrides)
**Date:** 2026-09-24
**Phase:** 6

---

## Context

Global variables lived only in one browser's `localStorage` (`postboy:global-variables`, a Zustand-owned list in `frontend/src/lib/store.ts`). The key had no per-user namespace, so `clearSessionOnLogout()` deleted it to stop the next person on a shared machine from seeing it. As a result, globals were lost on every logout, and they never followed the user between the browser build and the Electron desktop app, which each keep their own storage.

There was also no way for one member to use their own value for a shared variable. A project whose environments hold a shared `username`/`password` gave every member the same login. Changing it for yourself meant changing it for everyone.

## Decision

### Two per-user tables, not one table with a nullable `project_id`

```
global_variables
  id          ulid, PK
  user_id     ulid, FK → users, cascade delete
  key         string
  value       text, nullable
  unique (user_id, key)

variable_overrides
  id          ulid, PK
  project_id  ulid, FK → projects, cascade delete
  user_id     ulid, FK → users, cascade delete
  key         string
  value       text, nullable
  unique (project_id, user_id, key)
```

A single table with a nullable `project_id` would need uniqueness for the global case enforced in the application only, because MySQL treats NULLs in a composite unique index as distinct. Two tables keep a real database-level unique constraint on both shapes. The collation is case-insensitive (`utf8mb4_unicode_ci`, CLAUDE.md §9), so uniqueness is case-insensitive too, matching `project_variables`.

### Every read and write is scoped to the requesting user

- `GlobalVariableService::findForUser` filters by `user_id`.
- `VariableOverrideService::findForUser` filters by `user_id` and by current project membership.
- A teammate's row, or your own row in a project you've since left, returns 404 (hide-existence, Rule 8).
- Any project member may create overrides, including read-only roles. An override changes nothing anyone else sees.
- An override's key is not required to match an existing shared variable: shared keys can be renamed or removed later, and the UI flags such rows instead.

Routes: `apiResource('global-variables')` and shallow `apiResource('projects.variable-overrides')`, both without `show`.

### Resolution order: Session → Your overrides → Environment → Project → Global

Overrides sit directly under Session in every resolver:

- Send, auth-token pre-flight and retry
- Workflow runs and the pre-flight unresolved-variable check
- Step dry run
- Login Token Automation
- The Base URL chip preview
- The unresolved-variable badge
- Variable suggestions and chips

Session stays on top because it's the explicit, throwaway, per-tab value. An override with an empty value is skipped (`buildOverrideMap`), so a freshly created override falls through to the shared value until filled in.

### Write-backs follow the read order

`useUpsertEnvironmentVariable`/`useUpsertProjectVariable` write to the user's override when the key is overridden in that project (`upsertVariableOverride`). Resolution reads the override first, so writing the shared row would be invisible to that user and would publish their value to the whole team.

Login Token Automation also writes the refreshed token to the override when the configured username or password template references an overridden key. The login was made as that user, so a token issued for their personal account must never land in the shared environment variable other members send with.

### State ownership moves from Zustand to TanStack Query

Globals are now server state (Rule 5). `globalVariables`, `addGlobalVariable`, `updateGlobalVariable`, `removeGlobalVariable` and `upsertGlobalVariable` are removed from `useUIStore`. The shared per-render scope maps come from one hook, `usePersonalVariableScopes(projectId)`.

The old `localStorage` key is read once by `useImportLegacyGlobalVariables` (mounted in `WorkspacePage`): rows import into the account, and the account's copy wins on a key conflict. The key is then cleared, except after a non-422 failure, which retries on the next load. Logout still clears the key, so leftover legacy rows are only ever imported into the account of the user who was signed in when they were written.

## Consequences

- Globals now survive logout and follow the user across the web and desktop builds.
- Each save makes a network round trip. Rows commit on blur like environment variables do, not on every keystroke as before.
- Overrides are per project and apply in every environment of that project. A per-environment override is not supported. If ever needed, it would be a new nullable `environment_id` column, which this ADR does not add.
