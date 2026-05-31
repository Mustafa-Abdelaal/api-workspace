---
name: 006-project-default-headers-entity
description: New project_default_headers table seeded on project creation; new endpoints /api/projects/{id}/default-headers (shallow) and /api/users?q=
metadata:
  type: project
---

# 006 — Project Default Headers Entity

**Date:** 2026-05-31

## Decision

New `project_default_headers` table:
- `id ULID PK`, `project_id FK cascade`, `key varchar(500)`, `value varchar(2000)`, `order int DEFAULT 0`
- Full CRUD via shallow `Route::apiResource('projects.default-headers', ...)`: `GET/POST /api/projects/{id}/default-headers`, `PUT/DELETE /api/default-headers/{headerId}`

New `GET /api/users?q=<min2>` endpoint (requires auth, max 20 results) for member invite combobox.

## Rationale

Every new project is seeded with `Content-Type: application/json` and `Accept: application/json` headers — these are the standard defaults for a JSON API workspace. Users can add, edit, or delete them in Project Settings → Headers. New endpoint drafts pick these up via `initDraft` header seeding.

## Role Gating

Write access (`store`, `update`, `destroy`) is restricted to `owner` and `backend` roles. Any project member can read (`index`). Enforcement is in `ProjectDefaultHeaderService::enforceEditAccess()` — returns 404 (not 403) to preserve the hide-existence pattern.

## Consequences

- `ProjectService::create()` injects `ProjectDefaultHeaderService` and calls `seedDefaults()` after project + owner member creation.
- `ProjectService::list()` and `findForUser()` eager-load `members` relation to support `my_role` and `member_count` in `ProjectResource` without extra queries.
- `UserController` is a thin orchestration layer backed by `UserService::search()` — follows the service DB monopoly rule even for a single-method controller.
- Frontend: `initDraft` extended with optional `headers` parameter; `FolderTreePanel.handleModalSaved` seeds draft headers from `useProjectDefaultHeaders` on new endpoint creation only.
