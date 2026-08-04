# ADR 016 — `environment_auth_configs`: Per-Environment Login-Token Automation

**Status:** Accepted
**Date:** 2026-08-04
**Phase:** 5.13 (Track 5)

---

## Context

The Project Auth tab (`AuthTab.tsx`) only ever edited `Project.default_auth_type` / `default_auth_config` — a single flat config with no concept of a linked login endpoint, no per-environment scoping, and no independent username/password pair. The founder asked for: picking an existing project endpoint as "the login API," picking (or typing) the response path that holds the token, independent username/password fields decoupled from that endpoint's own request body, a one-click "Refresh Token" action, and all of the above scoped per-environment — switching environments and back must restore each environment's own saved values.

`EnvironmentVariable` (`environment_id`, `key`, `value`) already gives per-environment storage for the *resulting* token — writing the refreshed value into a variable (e.g. `access_token`) means every existing `{{access_token}}` reference picks it up automatically, no new resolution path needed. There was no existing per-environment table for the *configuration* itself (which endpoint, which response path, the independent credentials).

## Decision

Add a new `environment_auth_configs` table, one row per `environment_id` (unique FK, cascadeOnDelete), holding:

- `login_endpoint_id` — nullable FK → `endpoints`, `nullOnDelete`
- `token_path` — nullable string, a dotted response path (e.g. `data.user.token.access_token`)
- `username` / `password` — nullable strings, independent of the login endpoint's own draft/body state
- `token_variable_key` — string, default `access_token`; the `EnvironmentVariable` key that "Refresh Token" writes into

`Environment::authConfig(): HasOne` is the relation. `EnvironmentAuthConfigService::findForEnvironment()` auto-vivifies the row on first access (`firstOrCreate`) so the frontend always has something to bind to — this singleton-per-environment shape mirrors how `EnvironmentVariable` already behaves for ordinary variables (each environment's row is independent state; switching away and back is a plain refetch, no snapshot/restore logic).

**Refresh mechanism (client-side only, per `docs/rules/architecture.md`):** "Refresh Token" builds its request from the login endpoint's first saved `EndpointExample` (method/url/headers/body — already a persisted snapshot), so the endpoint's own placeholders (`{{username}}`/`{{password}}`) stay intact, and interpolates with the auth config's own `username`/`password` at the highest-priority scope (ahead of session/env/project/global) — this is what decouples the refresh flow from the endpoint's normal draft. It dispatches through the same client-side `dispatch()` every other request uses, extracts `token_path` via the existing `resolveJsonPath` utility (`frontend/src/lib/jsonPath.ts`, built for Phase 6's Shared Thread Variables — reused as-is, no new dotted-path utility), and upserts the result into `token_variable_key` via the existing `EnvironmentVariableService`.

## Consequences

- New table, additive only — no existing schema, resource, or relationship changed. `Project.default_auth_type`/`default_auth_config` is untouched; this is a materially different, per-environment shape, not an overload of it.
- `password` is stored and returned as plain text, matching the existing precedent of `Project.default_auth_config.password` (Basic Auth) and `environment_variables.value` — no new encryption-at-rest pattern introduced.
- `EnvironmentAuthConfigResource`'s `wasRecentlyCreated` flag is explicitly reset after `firstOrCreate` (and the model refreshed) so the singleton's auto-vivification on first `GET`/`PUT` doesn't leak Laravel's automatic 201-on-recently-created-model behavior into what is semantically an idempotent config read/write.
- Automatic/silent refresh on 401 is explicitly out of scope — this is a manual "Refresh Token" button only, per the founder's own wording; auto-refresh-on-failure is a materially different, riskier feature (retry loops, request queuing) and was not asked for.
