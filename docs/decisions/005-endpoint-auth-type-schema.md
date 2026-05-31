---
name: 005-endpoint-auth-type-schema
description: Replace endpoints.auth_required boolean with auth_type enum + auth_config JSON; add project-level default auth columns
metadata:
  type: project
---

# 005 — Endpoint Auth Type Schema

**Date:** 2026-05-31

## Decision

Replace the `endpoints.auth_required boolean` column with:
- `auth_type varchar(20) NOT NULL DEFAULT 'inherit'` — one of `inherit | none | bearer | basic | api_key`
- `auth_config json NULL` — type-specific credential config (e.g., `{ "variable": "token" }`)

Add to `projects` table:
- `default_auth_type varchar(20) NOT NULL DEFAULT 'none'`
- `default_auth_config json NULL`

## Rationale

A boolean `auth_required` could only express "auth on/off" with no way to encode the auth scheme or credential source. The new model supports multiple auth types per endpoint and lets endpoints inherit the project default instead of duplicating config.

## Data Migration

Existing rows migrated deterministically:
- `auth_required = true` → `auth_type = 'inherit'` (endpoint will resolve from project default)
- `auth_required = false` → `auth_type = 'none'`

## `inherit` Resolution (runtime)

When `auth_type = 'inherit'`, the request dispatcher resolves the project's `default_auth_type`/`default_auth_config`. Until the Project Settings Tab is implemented (Phase 4), `inherit` falls back to `bearer` in `useExecuteRequest.ts` as a safe default.

## Consequences

- `auth_required` is fully removed from all layers: DTO, Form Requests, Resource, Eloquent model, frontend types, and tests.
- `AuthType` PHP enum (`App\Enums\AuthType`) is the single source of valid values for both columns.
- `EndpointAuthType` TypeScript union mirrors the enum on the frontend.
