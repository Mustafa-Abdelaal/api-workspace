# ADR 037 — Personal Environments, Personal Sync Codes, 24-Hour Expiry, and Sync That Deletes

**Status:** Accepted (decided by the user on 2026-10-17; see *Confirmation*).
**Date:** 2026-10-17
**Phase:** 8 (Track F, item F17)
**Amends:** ADR 001 (the active environment), ADR 027 §3 (who the push acts as), ADR 028 §1, §2, §4 and §6 (removals are marked, never deleted), ADR 031 §1, §3, §4, §6 and §7 (which contracts count, removal, the active environment) and ADR 033 (an override from a local push). Supersedes `docs/source-sync.md` §8 and the parts of §10 noted there.
**Source:** `docs/backlog.md` § ENV-01, with the 2026-10-17 amendments from ⚑ UX-workflow-env01-gaps and ⚑ UX-workflow-step-host-frozen.

---

## Context

Dev, staging and prod are shared environments, and the deploy pipeline pushes each one's contract (ADR 031). The user wants "deleted in git" to mean "deleted on deploy", and wants local development to stop colliding between developers. Today (verified 2026-10-17):

- environments are one shared list per project;
- the **selected** environment is project-wide: `EnvironmentService::activate` flips `environments.is_active` for everyone (ADR 001);
- there is one integration token per project (`project_integrations.project_id` is unique, ADR 028 §1);
- removed endpoints are only marked (`source_removed_at`, the "Removed from source" badge) and never deleted (ADR 028 §2, `docs/source-sync.md` §8);
- `scenario_steps.endpoint_id` and `environment_auth_configs.login_endpoint_id` are `nullOnDelete`; request DTOs, examples and request history cascade with their endpoint; saved chain rules (ADR 034) are a column on `endpoints`;
- `routes/console.php` schedules `sanctum:prune-expired` daily, so deployments already need `schedule:run`.

Local testing collides across developers, stale local environments pile up, and QA should never see someone's local work.

## Decision

### 1. The selected environment belongs to each account

Each member picks their own active environment. Switching no longer changes it for anyone else.

- New table `environment_selections`: ULID PK, `project_id`, `user_id`, `environment_id`, unique on (`project_id`, `user_id`), cascade on all three FKs.
- The migration backfills: every member of a project starts on the environment that is active today, if there is one. **Then it drops `environments.is_active`** (user-approved). `down()` re-adds the column (nullable, default `false`).
- `EnvironmentResource.is_active` keeps its name and type (Rule 10). Its meaning changes to "active for the viewer": a semantic change the user approved under CLAUDE.md §1a item 3.
- **"No Environment" is a selection too (ENV-NONE-SERVER-SELECTION, 2026-11-22).** `environment_id` is nullable: a row with a null `environment_id` records that the account chose no environment, written by `POST /api/projects/{project}/environments/deselect` (`EnvironmentService::deactivate`, any member who can see the project) and replaced by the next `activate`. A project with no row at all is "never chose" and still starts on the default pick. The environment list reports the viewer's choice additively as `meta.no_environment_selected`; `is_active` is unchanged. Deleting an environment removes the selection rows that name it, so those accounts fall back to the default.
- Everything that read the project-wide flag reads the viewer's selection: the Run view, variable resolution, the governing environment for presence (ADR 031 §7, F12), the production-write confirmation, Workflows, Login Token Automation, the Postman export, search and the Integrations tab.

This supersedes ADR 001's *Single-active environment invariant*: there is no project-wide active environment any more, and `EnvironmentService::activate` writes the caller's selection row. The resolution order (environment → project → global) is unchanged; "Active Environment" in it is the viewer's.

### 2. Two kinds of sync code, both on the Integrations tab

- **Project code**: the existing `pbi_` token, used by deployments. A push with it that names `local`, or the name of any local environment, is **rejected with 422**. Without `environment` it is still the Manual push (ADR 031 §1).
- **Personal code** (new): each member who may edit the project (ADR 025: Owner and Backend by default) can generate one for themselves, so Postboy knows exactly who pushed. A personal code syncs **only** to its owner's local environment: `environment` may be omitted or `local`; anything else is a 422.
- Storage: new table `integration_user_tokens` (ULID PK, `project_integration_id`, `user_id`, a hashed token with its own prefix so the two kinds are distinguishable, `last_used_at`; unique on (`project_integration_id`, `user_id`)). Hashing, show-once and copy work the same way as the project code.
- Each member generates, rotates and revokes **their own** code. The Owner sees every member's code row (never the secret) and can revoke any of them. Removing a member from the project revokes their code and deletes their local environment (through the §5 delete path).
- The push route authenticates either kind. **With a personal code it acts as that user**, and it re-checks `ProjectMemberService::assertCanEdit` at push time, so a member whose edit right is withdrawn (for example demoted to QA) can no longer push with a code they generated earlier. This amends ADR 027 §3 and CLAUDE.md §1: the sync route is no longer only a write path without a user. With the project code it still acts as the integration.

### 3. Local environments are private

- A personal push lands in the pusher's **local** environment for that project, named `local`, created on first push, one per user per project. New nullable column `environments.owner_id`: `null` means shared, set means local to that user.
- A local environment is visible **only** to its owner. It is hidden from everyone else everywhere: environment lists and the picker, presence chips, the Contract view's differences, the Integrations tab's contract rows, the Postman export, search and Workflows.
- **Local contracts never write shared rows.** The materialized Endpoint, request DTO, Resource and Field rows (ADR 031 §4, `docs/source-sync.md` §10.3) take only **shared** contracts into account. **Shared contracts** are every non-local environment's contract plus the Manual push, which comes from the project code. A local push that changes a shared endpoint shows its owner the difference through the existing per-environment overlay while their local environment is selected; nobody else's view changes. An `override` (ADR 033) from a local push never resets edits on shared rows.
- Endpoints and generated Resources that exist **only** in someone's local contract are created with a nullable `local_owner_id` (on `endpoints` and `resources`) and are visible to that owner only. When a shared contract includes them, `local_owner_id` is cleared and they become normal shared rows.
- **Local-only rows are exempt from §5's shared-contract rule.** No shared contract has them by definition, so the rule would delete them on every push. A row with `local_owner_id` set is deleted only: when its owner's local environment expires (§4); when its owner is removed from the project (§2); or when the owner's own local contract no longer has its key after a personal push. A personal push never deletes a shared row and never trips the §5 safety net.

### 4. Local environments expire 24 hours after their last push

- `environments.last_pushed_at` (nullable) is set on every push into that local environment.
- An **hourly** scheduled command in `routes/console.php`, next to `sanctum:prune-expired`, permanently deletes every local environment idle for 24 hours or more. That covers its variables, auth config, personal overrides scoped to it (ADR 036), its contract and every member's selection of it (they fall back to no selection), plus its local-only endpoints and Resources, through the §5 delete path.
- It is data housekeeping like `sanctum:prune-expired`. It sends no request and schedules no work for the client, so the client stays the only dispatcher (Phase 8 Guardrail 1). The deploy docs say that `schedule:run` must run.

### 5. Sync deletes for real

A **shared** endpoint (no `local_owner_id`) with a `source_key` that is absent from **every current shared contract** is permanently deleted. Deletion is checked after each project-code push, and after a contract is removed on the Integrations tab. Local-only rows follow §3's rule instead (expiry, member removal, or the owner's own local contract dropping them). Deleting an environment drops its contract through the FK and deletes nothing (ADR 031 §6); the next project-code push or contract removal does.

- **Deleted with it:** its request DTO and fields, examples, request history, saved chain rules (ADR 034) and open-tab state (the client already prunes tabs whose endpoint is gone). Generated Resources that no remaining endpoint references, and generated folders left empty, go too.
- **Never deleted:** hand-made endpoints, folders and Resources (`docs/source-sync.md` §6.3).
- **Endpoints a manual OpenAPI file import created** have a `source_key` but are in no push's contract, so the integration's next project-code push (or a contract removal) deletes them unless a shared contract holds their key. The user confirmed this on 2026-10-19: a sync from a project with an integration resets everything, so they are not exempt.
- **Workflows keep working.** A Workflow step stores its own method, URL, headers, body, auth and assertions, and `scenario_steps.endpoint_id` is `nullOnDelete`. A deleted endpoint leaves the step as a **custom request** that sends exactly what it sent before, just unlinked. New nullable `scenario_steps.detached_from` string (for example `DELETE /v1/reasons/{id}`) is set when sync deletion cuts the link. The editor shows a muted note: "Its endpoint `DELETE /v1/reasons/{id}` was deleted by sync. This step now sends its own request." The amendments in §6 below apply to this note.
- **Login Token Automation** whose login endpoint is deleted (`environment_auth_configs.login_endpoint_id` is `nullOnDelete`): the Auth tab shows "Its login endpoint was deleted by sync. Pick another." Automation stays off until someone picks one.
- **Safety net (user-approved):** a push that would delete **more than 25%** of the project's synced endpoints **and more than 10** is refused with **409** unless it sends `allow_mass_delete: true`. *(The absolute floor was 5 as first approved; the user raised it to 10 on 2026-10-19, see *Confirmation*. It is `SyncDeletionService::MASS_DELETE_MIN`.)* A `dry_run` always lists what would be deleted and which Workflow steps would be detached, and is never refused. Removing a contract on the Integrations tab uses the same threshold, and its confirm dialog shows the counts.
- **Existing "Removed from source" rows** are deleted on that project's next project-code push, or when a contract is removed. No migration deletes data.
- **Reply:** `removed` keeps ADR 031 §4's meaning: keys this source's previous contract had that the document drops, including keys another shared contract still holds (those rows stay). Real deletions are reported separately, in additive `summary.deleted` (a count) and `deleted` (the deleted endpoints, key and name). Also additive: `detached_steps` (a count plus the step list) and `refused` (set when the safety net trips, with the 409). The request gains optional `allow_mass_delete`. `source.removed_at` stays on `EndpointResource` and `ResourceResource` and is always `null` from then on. Deleting rows instead of marking them, and the new 409, are semantic changes the user approved under CLAUDE.md §1a item 3. `docs/source-sync.md` §4 (and its PMS copy) take these fields in F19 and F22, which ship them.

### 6. Workflow amendments (user, 2026-10-17)

From ⚑ UX-workflow-env01-gaps (option A) and ⚑ UX-workflow-step-host-frozen (option A):

1. **Hosts first.** UX-workflow-step-host-frozen ships **before F21**: endpoint steps store the path, and the Base URL resolves at run time from the run's environment, so a developer working on `local` can't publish `http://localhost…` into a shared Workflow. Old steps convert one click at a time from the divergence note.
2. **History says who and where (F21).** A Workflow run's snapshot gains a client-written, additive `environment_name`. Each History row shows the runner (`scenario_runs.created_by`, already stored) and the environment. Compare labels each run's environment, without restricting which runs can be compared, and flakiness is computed per environment, so local, staging and prod runs never mix unlabelled.
3. **Local-only endpoints in shared Workflows (F21).** A step may be bound to its author's local-only endpoint, but the picker and the step label it "private to <name>, removed when their local environment expires" for **everyone**, including members who can't open the endpoint. They see that label, not an empty picker. On expiry the step detaches through §5 like any other.
4. **The detach note (F22).** Dismissing the note no longer clears `detached_from`. It records who dismissed it and when (additive nullable `scenario_steps.detached_dismissed_by` and `detached_dismissed_at`). The editor then shows a one-line muted marker naming the original endpoint and who dismissed the note. The Run plan and History show a **detached** marker on the step while `detached_from` is set. Binding the step to an endpoint again clears all three columns.

## Slices (Phase 8 Track F)

Run as about three batch-run batches, in this order: **F17 → F18 → F19 + F20 → (UX-workflow-step-host-frozen) → F21 → F22 + F23.**

- **F17**: this ADR, plus the constraint-doc amendments (CLAUDE.md §1, ADRs 001/027/028/031/033 marked, `docs/source-sync.md` §8 and §10, `docs/phase-8.md`). Docs only.
- **F18**: the selected environment per account (§1). Migration with backfill, then the column drop; every consumer switches to the viewer's selection.
- **F19**: personal sync codes, the API part (§2), with 4-tier tests: 401 for a bad token, 404 across projects, 422 for the wrong environment for the code kind. Docs: `docs/rules/architecture.md`'s "no user at all" Source Sync exception (edit rights section) and `docs/source-sync.md` §4.
- **F20**: personal codes on the Integrations tab (§2, UI): "Your personal code" card (generate shown once, copy, rotate, revoke, push snippet with `environment: local`), the Owner's list with revoke.
- **F21**: private local environments (§3) plus §6.2 and §6.3. Tests: a second member and a QA member see nothing of it.
- **F22**: sync deletes for real (§5) plus §6.4: the delete path, Workflow detach and marker, Login automation warning, safety net, dry-run listing, contract-removal confirm, push response fields.
- **F23**: 24-hour expiry (§4): `last_pushed_at`, the hourly purge through the F22 path, deploy docs. Tested with `$this->travel(25)->hours()`.

Each slice updates README and the handbook for what it changes (Rule 11).

## Consequences

- **Destructive by design (user-approved):** dropping `environments.is_active` after the backfill, and permanently deleting synced endpoints (and everything hanging off them) on sync and on expiry. The safety net and dry run are the guard against a broken spec wiping a project.
- **API:** additive fields only (`allow_mass_delete`, `summary.deleted`, `deleted`, `detached_steps`, `refused`, and possibly an owner marker on `EnvironmentResource` for the local environment); `source.removed_at` stays and reads `null`. Three semantic changes the user approved under CLAUDE.md §1a item 3: `is_active` now means "active for the viewer", sync deletes rows instead of marking them, and a push can be refused with 409.
- **Permission grain is unchanged:** a personal code needs "may edit this project" (ADR 025); nothing finer is introduced.
- **ADR 038** (the two layers on synced endpoints, written alongside) applies to shared rows only. A local push never writes the team layer or the source layer of shared rows.
- **The sender (PMS)** needs nothing new for deployments. A developer's local run sends the personal code and `environment: local` (or none). The shared wire-contract text in the PMS repo takes the §5 fields when F22 ships; that edit is the user's, in the PMS repo.

## Confirmation

On 2026-10-15 the user described the problem (shared environments pushed by deploys, local collisions, QA seeing local work). On **2026-10-17** they decided every product call in `docs/backlog.md` § ENV-01, and explicitly approved the CLAUDE.md §1a escalation items it contains:

- dropping `environments.is_active` after the backfill;
- permanently deleting endpoints and everything hanging off them, on sync and on expiry;
- a second, per-user sync credential;
- amending the Phase 8 Scope Boundary, ADR 028 and ADR 031 to match.

The same day they accepted options A of ⚑ UX-workflow-env01-gaps (items 2–4 join F21/F22) and ⚑ UX-workflow-step-host-frozen (scheduled before F21). This ADR records those decisions; it does not wait for another confirmation.

**2026-10-19 (user, answering the F22 batch run's open questions):** "Keep it this way where a sync from an integrated project resets everything. Let's increase the safety tolerance to 10 instead of 5." So endpoints a manual OpenAPI file import created are deleted by the integration's next project-code push when no shared contract holds them, as shipped in F22 (the question is closed, §5), and the safety net's absolute floor is now **more than 10** deleted endpoints (still together with more than 25%), for the push, its dry-run `would_be_refused` hint and contract removal alike. Where an amendment left a choice open ("block or label" for local-only endpoints, "keep the note or show who dismissed it"), §6.3 and §6.4 record the agent's choice under CLAUDE.md §1a. So do keeping `removed` with ADR 031 §4's meaning and reporting real deletions in the additive `summary.deleted` and `deleted` (§5), deleting a local-only row when its owner's own local contract drops it (§3), the column names `detached_dismissed_by`/`detached_dismissed_at` and the reading of "ADR 028 §8" in the backlog as ADR 028's removal rules (§1, §2, §4, §6), since ADR 028 has no §8.
