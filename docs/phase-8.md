# Phase 8 — Auth, Interop & Scripting

## Milestone Goal

V1 shipped as v1.2.0 at the end of Phase 7, and the product-vision roadmap has nothing left on it. Phase 8 promotes the four features that were waiting in `docs/backlog.md`: emailed team invites, Postman collection export, an OAuth2 auth type and pre-/post-request scripts. On 2026-09-28 the user added a fifth, Source Sync Phase 1 (Track F): a Laravel backend pushes its OpenAPI contract into a Postboy project. On 2026-09-30 the user simplified it to one OpenAPI importer shared by that push and a manual OpenAPI file import (ADR 028).

Scope was set by the user on 2026-09-26, when Phase 7 closed: all four backlog items are in. The design notes for each item stay in `docs/backlog.md` until it ships, and each entry is removed in the commit that ships it.

**When Phase 8 closes:** a newly provisioned member gets an email with their temporary password and a link to sign in; a project can be exported as a Postman v2.1 collection that the importer reads back into the same tree; an endpoint or project can use OAuth2 (Client Credentials and Authorization Code + PKCE) and the token is fetched before Send; endpoints can run a sandboxed pre-request and post-response script; a Laravel backend holding an integration token can push its OpenAPI contract into a project, and an OpenAPI file can be imported by hand; both update the project's endpoints, request DTOs, Resources and folders by key instead of duplicating them and report what was added or changed, and the push also reports what was removed; and the release is tagged.

---

## 🛑 Phase Gate Rule

Phase 7 is closed; see `docs/archive/phase-7.md` § Phase Closeout. Nothing blocks Phase 8.

---

## 🎯 Phase 8 Deliverables

Tracks run in order A → B → C → D → E, with Track F inserted before E (it may run before or after D). Tracks C and D each start with a design ADR that the user confirms before any implementation; Track F's ADR 027 records the design the user agreed on 2026-09-28 and the three points they confirmed; ADR 028 records the simplification they chose on 2026-09-30. The C and D ADRs can be drafted while Track A or B is in progress, so waiting for a confirmation doesn't block the phase.

### Track A — Email Delivery for Team Invites

- [x] **A1 — Email the temporary password to a newly provisioned member.** When `ProjectMemberService::create()` provisions a new account (`UserService::createPending`), send a `Mailable` with the member's temporary password and a link to the app's login page. A mail failure is logged but does not fail the member creation, and the owner's existing view/copy of the pending member's password in `MembersTab.tsx` stays available as the fallback. Mail goes through Laravel's configured mailer: `log` in dev and CI (`.env.example`); the production transport and its credentials are the user's to set (CLAUDE.md §1a item 5), and the deployment docs list the `MAIL_*` variables that need to be set. `QUEUE_CONNECTION` is `sync` today, so the slice either sends after the response or documents the worker requirement, and records the choice in `Decisions:`. Adding an existing account to a project sends no mail (outside the backlog's design intent). Shipped in the commit after `15c41aa`: `MemberInvitationMail`, sent through `defer()` after the response (no queue worker needed), a new `FRONTEND_URL` key (`config('app.frontend_url')`) for the link, and the `MAIL_*`/`FRONTEND_URL` production setup in `DEPLOYMENT.md`.

### Track B — Postman Collection Export

- [x] **B1 — Export a project as a Postman v2.1 collection.** Built client-side, like the importer (`frontend/src/lib/importPostman.ts`). The export covers folders (nested), endpoints (method, URL with Base URL, `:name` path params, query, headers, body in every body mode, auth including `inherit`), examples (as Postman saved responses), and project variables as collection variables. The importer (`importPostman.ts`) maps only `bearer`, `noauth` and inheritance today, so this slice also teaches it Postman's `basic` and `apikey` auth. A round-trip test then checks that the importer reads an exported file back into an equivalent tree, with every auth type included. The app has no secret flag on variables, so variable values are exported only when the user ticks **Include variable values**, which is off by default. Environments are not part of the collection file; exporting them separately is a follow-up only if the user asks for it. Shipped in the commit after `6a06f55`: `lib/exportPostman.ts` plus **Export Postman collection** in Project Settings → Overview. For the round trip to hold, the importer also maps collection-root auth to a new project's Default Auth, `url.query` to Query Params, and a `baseUrl` collection variable to the Base URL (it was left as a hidden reserved variable before). A Form body exports as raw JSON (what Send sends), so it comes back in Raw mode.

### Track C — OAuth2 Auth Type

- [x] **C1 — Design, then confirm.** An ADR covering: the config shape inside the existing `auth_type`/`auth_config` columns (no new columns, per the backlog design); how the token request is dispatched. It goes through the same client dispatcher as any request (including the `POST /api/proxy/dispatch` relay in the browser build), never a backend-side fetch. It also covers where the Authorization Code redirect lands in the browser build and in the desktop build; where the fetched token lives (the backlog proposes writing it to a variable through session overrides); how client secrets are referenced (variables, never literal secrets in `auth_config`); whether the token request and its response are recorded in History or Examples, and how the `client_secret` in the form body and the returned `access_token` are masked there (History redacts only headers today); and token expiry (the backlog defers tracking it). OAuth2 handles credentials and adds an auth option users see (CLAUDE.md §1a items 3 and 5), so the ADR is shown to the user and confirmed **before** C2 starts. Confirmed on 2026-09-26: `docs/decisions/026-oauth2-auth-type.md`. The token goes to the user's personal override, not session overrides. The user chose to allow a literal `client_secret` (like Basic's password), which supersedes "never literal secrets" above. The token request is recorded in History with its secrets masked, marked by a new additive `request_history_entries.kind` column. A Workflow run fetches one Client Credentials token in pre-flight. Expiry isn't tracked; a 401 refetches once for Client Credentials.
- [x] **C2 — Client Credentials grant.** Per the confirmed ADR: the new `oauth2` auth type on endpoints and project Default Auth, its editor, token fetch before Send when no token exists, and inherit/tree behavior matching the other auth types. The auth editor, request execution and the Postman importer/exporter all handle the new type. Shipped in three commits: d4ab97b (backend `oauth2` type, `request_history_entries.kind`), 12b883a (editor, Send pre-flight and 401 retry, personal-override storage, masked token rows in History) and the commit after it (Workflow run pre-flight, step auth editor, Postman export/import). Authorization Code imports from Postman as Inherit with a warning until C3 adds it.
- [x] **C3 — Authorization Code + PKCE grant.** Per the confirmed ADR, in both the browser and desktop builds. Shipped in two commits: fe00240 (the grant in the editor with its Auth URL and Callback URL; Send signs you in through a popup and `/oauth2/callback` in the browser build, or a sandboxed sign-in window intercepting the `http://127.0.0.1/oauth2/callback` loopback redirect on desktop; an Authorization Code 401 offers **Get new token**; a Workflow run with no Authorization Code token is blocked) and the commit after it (Postman import/export of the grant, with a non-PKCE Postman grant imported as PKCE, and the backlog entry removed). The browser build can't trust `popup.closed` once a provider sends COOP, so a waiting sign-in ends on the callback, on **Cancel sign-in** or after 10 minutes. The desktop path was covered by unit tests only and wasn't walked live, so E1's release gate should include one desktop sign-in.

### Track D — Pre-/Post-Request Scripts

This track relaxes the Phase 6/7 guardrail that forbids scripting environments (see Guardrails below). The user chose to promote the script engine on 2026-09-26, knowing it needed that guardrail relaxed.

- [ ] **D1 — Design, then confirm.** An ADR covering: the sandbox (Web Worker or sandboxed iframe; no DOM, no network, no access to app state or tokens beyond the API surface; a time limit); the script API surface (a `pm`-style subset: read/set variables, read/modify the outgoing request before Send, read the response after it); whether `pm.test`-style assertions are in, and if so how their results display (the flat-assertions guardrail forbids them today, so the ADR proposes and the user confirms); storage (new endpoint columns plus a migration, and whether folders or projects can carry scripts); how scripts interact with chain rules and the "Extract token from response" template; whether Workflow steps run them; how the Postman importer maps `event` scripts; how secrets are kept out of script console output; the script editor (the frontend has no code-editor or syntax-highlighting dependency today, so choosing one is a new-dependency decision); and which existing "no scripting" statements are amended if Workflow steps run scripts or `pm.test` ships (`docs/rules/postman-ui.md`, `docs/decisions/002-scenario-suite-step-schema.md`, `PRODUCT.md`, `docs/handbook/technical/scenario-suite.md`). Security-sensitive and costly to reverse, so the ADR is shown to the user and confirmed **before** D2 starts.
- [ ] **D2 — Script storage and editor.** Migration, model, DTO/Resource fields (additive), and a script editor in the request panel's Scripts tab alongside the existing chain rules.
- [ ] **D3 — Sandboxed runtime.** Pre-request and post-response scripts execute in the sandbox around Send per the ADR, with errors and console output shown to the user.

### Track F — Source Sync, Phase 1

Design of record: `docs/source-sync.md` (the wire contract) with `docs/decisions/027-source-sync-phase-1.md` (integrations, credential, transport) and `docs/decisions/028-source-sync-simplified.md` (the importer, which supersedes the snapshot/diff/folder-algorithm parts of both). Phase 1 only: `environment` is always `null`. Phase 2 (per-environment contracts) is out of scope and would need a new design.

- [x] **F1 — Design, then confirm.** ADR 027: owner-managed integrations visible to every member, the `pbi_` token stored hashed and shown once, the push acting as the integration through integration-path service methods (the one sanctioned bypass of ADR 025's edit check), additive link columns on `endpoints`/`resources`/`folders`, `fields.description`, and server-enforced read-only contract parts on synced rows. The three points the design left to the user (placement, permissions, `fields.description`) were confirmed on 2026-09-28; the rest is the agent's implementation detail (see the ADR's *Confirmation*).
- [x] **F2 — Integration management API.** `project_integrations`; list for members; create, rotate token and delete for the owner only; the token in the create/rotate response once. Shipped in the commit after `d39b6e2`: `ProjectIntegrationService`/`ProjectIntegrationController`, backend only; the tab is F3.
- [x] **F3 — Integrations tab.** Project Settings → Integrations: create with the token shown once and copyable, rotate, delete; read-only for non-owners. Shipped in the commit after `721d74f`; the README and the Project Settings handbook pages say the push itself is still being built.
- [ ] **F4 — OpenAPI importer and the push.** Re-scoped by ADR 028 (2026-09-30), which supersedes ADR 027 §6–§9. `OpenApiImportService` maps an OpenAPI 3.x document onto a project and updates existing endpoints by `source_key` (unique per project) instead of duplicating them. Change detection uses a per-endpoint `source_hash` over the contract parts only (method, path, path/query params, requestBody, the chosen 2xx response; `$ref`s resolved, `x-*` stripped — ADR 028 §2); removed keys get `source_removed_at`; dry run is the real import rolled back. Folders come from `tags[0]` (`/` nests), names from `summary` → `operationId`, and only 2xx-reachable components become Resources. Name, folder, auth and body are set on create only. It is exposed as `PUT /api/integrations/{key}/sync` with token auth, the 30/min throttle, the 10 MB cap and body validation, and the result goes into `project_integrations.last_*`. One integration per project (a second one is a 422, backed by a unique index on `project_integrations.project_id`, with **Add integration** hidden once one exists and README/handbook updated); only the push marks removals. No snapshots, run history, adoption or `x-postboy` reading.
- [ ] **F5 — Import an OpenAPI file.** `POST /api/projects/{project}/openapi-import` (edit rights, ADR 025) runs the same importer as the signed-in user. The Import dialog recognizes an OpenAPI 3.x file (bare, or the `postboy:sync --output` wrapper) next to Postman collections, previews it with a dry run as a readable list grouped by change (Rule 13), and imports into a new or an existing project. Importing again updates instead of duplicating. The Postman importer is unchanged.
- [ ] **F6 — Imported rows in the workspace.** An additive `source` object on `EndpointResource`/`ResourceResource`, a "From OpenAPI" badge and a "Removed from source" badge on endpoints, the field description in the field editors, and the last push (status, counts, source, error) on the Integrations tab, readable per Rule 13. No read-only guards (ADR 028 §3).

### Track E — Release

- [ ] **E1 — Release.** Stale screenshots recaptured (`docs/stale-screenshots.md` empty), full suites and the release gate green in both browsers, changelog written, version bumped and tagged. Bumping the version, tagging and pushing are on CLAUDE.md §1a item 6, so each happens only on the user's go-ahead at that time.

---

## 🚧 Scope Boundaries & Guardrails

**Guardrails carried over from Phase 7**, as amended for Phase 8:

1. **Client-side dispatch only.** Requests, including Workflow batches and OAuth2 token requests, are sent by the client (browser, or the desktop build). Laravel stores blueprints and results; it never routes, relays or orchestrates execution. The one sanctioned exception is the existing `POST /api/proxy/dispatch` relay for the browser build (`docs/rules/architecture.md`). No hidden retries, timing smoothing or worker scheduling.
2. **Flat assertions; scripts only as Track D defines them.** Allowed: status codes, key-value equality, payload length bounds, schema-drift checks, status distributions. Pre-/post-request scripts are allowed only in the sandbox and with the API surface that D1's confirmed ADR defines. Still forbidden: plugin engines, scripts with network or DOM access, and any assertion or scripting surface beyond what the ADR defines.
3. **Correctness, not benchmarking.** Workflows exist to expose race conditions and transactional bugs, not to load-test infrastructure. No distributed worker fleets, cluster coordination or DDoS-scale volume.

**Out of scope for Phase 8:**
- Organisation-wide roles, SSO, or permission grain finer than "may edit this project" (ADR 025).
- OAuth2 grant types other than Client Credentials and Authorization Code + PKCE (e.g. Password, Implicit, Device Code); automatic token refresh, unless C1's confirmed ADR includes it.
- Two-way Postman sync, or export formats other than Postman v2.1.
- Source Sync Phase 2 (per-environment snapshots, the active-environment overlay, environment find-or-create), an "Import OpenAPI file" UI action, and everything `docs/source-sync.md` §11 lists as out of scope.
- Email for anything other than a newly provisioned member's invite (no password-reset or notification mail).
- Realtime/WebSocket, multi-user live sync, plugin systems, offline-first sync, speculative abstractions (Rule 9).

---

## 🎯 Phase 8 Definition of Done

- [ ] Every Track A–F item above is ticked, with its commit hash.
- [ ] C1's, D1's and F1's ADRs exist and each records the user's confirmation.
- [ ] Full backend and frontend suites, `scripts/verify.sh --full`, and the release gate (Brave + Firefox) pass.
- [ ] `docs/backlog.md` no longer lists anything this phase shipped; README and handbook describe invite email, Postman export, OAuth2, scripts and source sync.
