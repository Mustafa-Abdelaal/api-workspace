# Deferred

## [P0 — structural] "Editor" capability is still a hardcoded two-role constant — QA can never edit anywhere

### Problem
Re-verified live and in source (2026-09-16): still open, unchanged since the 2026-08-24 role-based audit. `CAN_EDIT`/`assertRole` checks are collapsed to one shared frontend constant now (`frontend/src/lib/permissions.ts`'s `EDITOR_PROJECT_ROLES`), which closes the "6 independently-maintained copies could drift" risk — but the underlying capability model is still `['owner', 'backend']` on both frontend and backend (28+ inline `assertRole($project, $user, [ProjectRole::Owner, ProjectRole::Backend])` call sites in `backend/app/Services/*.php`), with no schema column or policy table for a per-project or per-user override. A `qa`-role member cannot edit endpoints in any project, full stop.

### User impact
QA/QC personas (explicitly named in prior audit requests) are structurally blocked from ever editing an endpoint. No per-project or per-user grant is possible today — it isn't a missing default, it's a missing column.

### Proposed direction
Not a quick command — needs real scoping (a `Policies`-style seam, or a per-project override table/column). Options worth considering when this is picked up: (a) a `project_members.can_edit_override` nullable boolean that, when set, takes precedence over the role default; (b) a proper policy/permission table if more granularity (per-resource-type) is ever needed. Prior audit's own recommendation stands: don't fix this with a quick command.

### Why not now
Requires a genuine backend schema change touching every one of the 28+ backend call sites plus the frontend gate, and changes a core authorization model — squarely outside this session's "minimal diff / no backend schema changes across multiple domains" bound.

### Rough complexity
Medium-large: 1 migration + touching ~30 call sites (mechanical once the schema exists) + Members tab UI to set the override + tests per touched service.

### Persona
QA/QC, Backend Developer (has to execute the change correctly)

### Dependencies
None blocking — could be scoped and built independently. Worth a dedicated planning session before implementation (per the prior audit's own recommendation).

---

## [Secondary/low-risk] Backend `[ProjectRole::Owner, ProjectRole::Backend]` allow-list still duplicated 28+ times

### Problem
Frontend already collapsed this to one constant (`frontend/src/lib/permissions.ts`). Backend has not — the identical literal array appears inline in `assertRole()` calls across 12+ services (`EndpointService`, `FolderService`, `FieldService`, `ResourceService`, `EnvironmentService`, `EnvironmentVariableService`, `ProjectVariableService`, `ProjectDefaultHeaderService`, `RequestDTOService`, `EnvironmentAuthConfigService`, etc.). Nothing enforces the copies stay in sync.

### User impact
None today (same-behavior-everywhere) — this is a latent drift risk, not a live bug: the first service that's edited without updating all sibling copies silently grants/denies incorrectly.

### Proposed direction
Extract a single `ProjectRole::editors()` static method (or a class constant) on the enum itself and call sites reference it instead of the inline literal — a same-behavior-today refactor, no schema change.

### Why not now
Touches 28+ call sites across 12 files for zero user-visible behavior change — real risk (typo introducing a behavior change in security-sensitive code) for a fix whose only benefit is future drift-prevention, not present correctness. Better done as its own focused, reviewable commit rather than folded into a friction-audit session touching many other files. Also becomes moot/needs redoing anyway the moment the P0 RBAC redesign above is scoped, since that will touch every one of these call sites regardless.

### Rough complexity
Small (mechanical), but wide (12+ files) — better as a dedicated PR.

### Persona
Backend Developer (maintenance risk only)

### Dependencies
Should probably be done together with, not before, the P0 RBAC redesign above — touching these 28 call sites twice (once to extract, once to redesign) is wasted motion.
