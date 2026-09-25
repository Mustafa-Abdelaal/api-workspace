# ADR 019 — Additive FK: `scenario_steps.endpoint_id`

**Status:** Accepted
**Date:** 2026-08-05
**Phase:** 6

---

## Context

The Scenario Suite Runner's UI/UX audit (`docs/archive/phase-6.md`, Finding 1) found that every step's `method`/`url`/`headers`/`body` had to be hand-typed from scratch, with no relationship to the Project's existing Endpoint catalog — the platform's core "define once, reuse everywhere" model didn't extend to scenario authoring. Renaming or moving an Endpoint also silently orphaned any Scenario Step that had copied its URL by hand.

## Decision

Add a nullable `endpoint_id` ULID FK to `scenario_steps` pointing to `endpoints.id`, with `nullOnDelete` (sibling pattern to the existing `assertions`/`extract`/`thread_count`/`delay_ms` additive columns — see ADR 002). The step's own `method`/`url`/`headers`/`body` remain the fields actually executed: `endpoint_id` is a **reference used at authoring time to pre-fill those fields**, not a live join resolved at run time. A step that references an Endpoint is a snapshot, not a foreign-key-driven proxy — deleting or renaming the Endpoint later does not change already-authored steps.

`ScenarioSuiteService::validateStepEndpoints` (called from both `create` and `update`, before `syncSteps` persists) validates `endpoint_id` with `Rule::exists('endpoints', 'id')->where('project_id', $project->id)`, mirroring `EndpointService::validateBeforeCreate`/`validateBeforeUpdate`'s existing scoped-FK pattern for `resource_id`/`folder_id`/`request_schema_id`. A cross-tenant or nonexistent `endpoint_id` fails with a 422 (`Illuminate\Validation\ValidationException`), consistent with that established precedent — not a 404, since this is a payload-field reference check (service-layer `validateBeforeCreate`-style guarding per `docs/rules/backend.md`), not a `findForUser` resource lookup.

On the frontend, `ScenarioStepPayload`/`ScenarioStep` gained `endpoint_id`. `ScenarioSuiteFormModal`'s `StepDraft` gained a `mode: 'endpoint' | 'custom'` field — `'endpoint'` (default) renders the new `EndpointPicker` combobox (`features/scenarios/components/EndpointPicker.tsx`, backed by the existing `useEndpointList(projectId)`); `'custom'` is an explicit opt-in that keeps the original freeform method/URL inputs for endpoints with no saved catalog entry. Selecting an Endpoint auto-fills `method` and `url` (`combineBaseAndPath(project.base_url, endpoint.path)` — the same resolution the single-request builder's `URLBar` uses) and best-effort pre-fills `headers`/`body` from that Endpoint's lowest-`order` Example, if one exists. All pre-filled fields stay directly editable afterward.

## Consequences

- `scenario_steps` now carries an optional pointer into the Endpoint catalog alongside its own copied request fields — additive, no change to existing step semantics or the dispatch/assertion/extract engine.
- `ScenarioStepResource` exposes `endpoint_id` in all responses.
- Freeform step authoring (no saved Endpoint) remains fully supported via the `'custom'` mode toggle — not removed, only demoted from "the only option" to an explicit escape hatch.
- Deferred (Findings 2–7 of the same audit, remediation steps 5–10): raw-JSON-textarea → row-editor replacement for headers/body/assertions/extract, per-field live validation, step reorder/collapse, resizable run dialogs, variable-autocomplete for `extract.jsonPath`, and single-step dry run. None of these require further schema changes.
