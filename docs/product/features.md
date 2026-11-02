# Shipped Features

What a user can do in Postboy today, in user terms, with the job each feature serves. One line per capability; the handbook (`docs/handbook/user-guide/`) and README Feature Guide hold the detail. Add a line when a slice ships a user-visible capability, and mark a line when a later change alters it.

## Accounts and projects
- **Invite-only accounts, password or raw-token login, long sessions** — get a team in without public sign-up. (auth-accounts)
- **Projects → folders (20 levels) → endpoints**, drag to reorder and re-nest, **Move to…** for endpoints and folders without dragging (UX-endpoint-move-no-visible), favorites, copy link, duplicate, delete with Undo, and **rename** an endpoint by double-clicking its name or via **…** / right-click → **Rename** (not on a synced endpoint); the open row always shows **…** (UX-row-actions-hover-only) — organize an API the way the backend is organized. (folders, endpoints)
- **Members and roles; edit right per member** (ADR 025) — everyone reads and runs; editing is the one gate. Adding a member needs an explicit role pick, so a quick Add never grants edit by accident (UX-member-role-default). (project-management)
- **Project Settings** (Overview, Auth, Headers, Members, Integrations, Contract Health) opens from a gear that stays visible on the selected project, and from links on a request's inherited Auth and Headers; its saves (Default Auth, Login Token Automation, Overview, headers, member roles, Base URL) confirm with a toast (UX-settings-entry-hidden, UX-settings-save-feedback). (project-management)
- **Admin: users and projects, Verified badge** — run an install. (admin)
- **Search everywhere** (Shift twice): endpoints, Resources, Workflows, variables, environments, projects, commands in one ranked list. (README Workspace)

## Requests
- **Run view**: Params, Headers, Body (Form first, Raw on request), Auth, Extractions; Send direct from the client, never proxied. (endpoints)
- **Token template picks the real token path and rules show their result** (UX-extract-template-path): **Templates → Extract token from response** inserts the detected token path (`data.token`, `access_token`, …) or `token` as fallback; after a Send each rule shows "Found in the last response" or "No value at …" (never the value). (endpoints)
- **Description line on every endpoint** (UX-sync-endpoint-descriptions): the endpoint's description sits above the request in the Run view, two lines with the rest on click, a lock on synced ones (the backend's operation description); the sender-side docblocks that fill it are the backend team's. (endpoints)
- **Save-as-example nudge on synced endpoints with no response shape** (UX-sync-missing-response-contracts): after a 2xx Send that returns a body, a dismissible note offers **Save as Example** (quiet once the team has one); members without edit rights get the same offer and a line saying shaping the response needs edit access, and Save as Resource is no longer offered where a sync would overwrite it. (endpoints)
- **Plausible sample values on synced endpoints**: a field the spec gives no example or default for opens with a made-up value from its format, name and limits (an email address, `15` for `per_page`, a date) instead of `""` or `0`, in the Form and in the "From contract" example alike; endpoints synced earlier get theirs on the next push. (UX-sync-sample-values)
- **Field hints in Form and Params**: type, required, description, example placeholder; enums as menus with labels like `Paid (2)`. (ENUM-INPUT, UX-run-query-params-no-metadata, a8c7ae8)
- **Base URL chip** per request, with per-tab off switch. (endpoints)
- **cURL**: edit as cURL, copy as cURL (in the Scratchpad too), import from cURL. (endpoints, UX-scratchpad-no-curl-copy)
- **Save a quick request**: the Scratchpad's Save as Endpoint asks for a name, project and folder, inherits the project's auth, keeps the path relative to the Base URL and selects the environment that resolves the host it was sent to. It leaves out the Scratchpad's own Authorization header (and says so), so the project's auth is what gets sent; a full URL off the project's Base URL is saved with no auth, so the project's credentials never go to another host. (UX-scratchpad-save-flow)
- **Readable responses**: JSON tree, non-JSON shown as-is with its type, response search. (endpoints)
- **Unsaved/Saved indicator**, tabs with dirty dots and close-tab focus kept. A body's whitespace alone no longer reads Unsaved; only a changed value, an added or removed key or a different key order counts (in Form mode; Raw compares the text exactly) (UX-phantom-unsaved). (endpoints)

## Auth
- **Auth types** (Bearer, Basic, API key, OAuth 2.0 Client Credentials and Authorization Code with PKCE) on each login and endpoint; Inherit sends your active login in the endpoint's area, and a project without areas sends the *Default* login of *Everything else* (the old Project Default Auth); bulk reassign. (project-management §3a)
- **Login Token Automation**, one setup for every environment, shared by everyone on the project (values that differ per environment, and your own, go in overridden `{{variables}}`; it lives on the project's *Default* login since AUTH-AREAS-1): log in, pull the token, store it; auto on first need and once on a 401; the token always goes to your own override (AUTH-AREAS-3); says so under its heading, confirms a Refresh with a toast naming your own variable, and an Extractions token rule points to it (UX-token-automation-silent). (project-management §3b)
- **Auth areas and logins** in Project Settings → Auth (AUTH-AREAS-2, ADR 039): areas with the folders and endpoints they cover (a fully picked folder covers what is added to it later), each with named logins that have their own auth and Login Token Automation; *Everything else* covers the rest; editors manage, everyone else sees them read-only; a new login starts like its area's first one, and a new login's Bearer token points at its own token variable. (project-management §3)
- **Sending through the active login** (AUTH-AREAS-3): `inherit` on an endpoint, a Workflow step and a step's Send sends your active login in the endpoint's area (the first login until you pick another); every login logs itself in on Send and after a 401, a run logs in every login its steps send, Refresh Token and OAuth Get new token on every login, tokens in your own override of each login's own variable; the Auth tab says *Inherits Landlord API · Admin*. (project-management §3)
- **Switch login from the Auth tab** (UX-auth-tab-switch-inline): the *Inherits Landlord API · Admin* name on an endpoint's Auth tab is a menu of that area's logins with statuses and **Log in again**, same behavior as the top-bar switcher. (project-management §3)
- **Summary strip follows the Auth tab** (UX-auth-strip-shows-saved): the endpoint summary's Authentication shows the auth type you picked on the Auth tab, marked *(unsaved)* until saved, the same one Send uses. (endpoints)
- **Owner labels in the area picker** (UX-area-picker-owner-labels): **Choose folders and endpoints…** names, in muted text beside a folder or endpoint, the other area that covers it today (*from …* once ticked), so ticking can't move it unseen. (project-management §3)
- **Login switcher** (AUTH-AREAS-4): top bar beside the environment picker, once a project has more than one login; per-environment status (logged in, not logged in, failed), picking a login logs in first and stays on the previous one if that fails, **Log in again** for every member, **Manage logins…**; palette **Switch login**, `Alt+Shift+L` cycles; the status reflects every login attempt this session, Send's and a Workflow run's included. (project-management §3)
- **History names the login, Workflows have Run as** (AUTH-AREAS-5): each History row shows the login the request was sent with (once a project has several; old rows show none), and a Workflow step set to Inherit has a **Run as** picker (its endpoint's area first, then the others; a custom-URL step lists all) that overrides the active login, with the pre-flight logging in every login the run needs and the plan, run view and run History tagging each step with its login. Deleting a login tells the editor that Workflow steps set to Run as it go back to the active login.
- **History names who sent it** (UX-history-no-sender): new rows record the member who sent them and show the name (*You* for your own) beside the login name once a teammate has sent to the endpoint, with a **Mine | Everyone** filter (default Everyone, since History is the team's shared record). The choice stays for the session. Rows from before show no sender and only appear under Everyone.

## Contracts
- **Request DTO and Response Resource** per endpoint, single-level Resource inheritance, Object/List/Paginated shapes. (endpoints)
- **Drift check** on every response, Contract Health on the summary card and per project. (endpoints)
- **Examples**: Save as Example with headers and text bodies, credentials in request and response headers, token fields in the response body (HIST-MASK) and credential fields and credential-named variables in the request body (HIST-MASK-REQ) masked (rows saved before then masked the same way on 2026-10-26, request headers and API keys included, HIST-MASK B), Open puts the endpoint's `{{password}}` back; stale flag when the contract changes; generated "From contract" examples on synced endpoints; opening an Example puts the endpoint's own value back for a masked request header (Cookie, X-Session-Key), as it does for body fields. (endpoints, f5afff0, 8643ff5)
- **History**: every send per endpoint, server-side, visible to members, credentials masked in requests and responses (headers, body token fields, echoed credentials; rows from 2026-10-22 on, HIST-MASK); request bodies mask credential fields and credential-named variables' values, and Load into Run puts the tab's `{{password}}` back (rows from 2026-10-24 on, HIST-MASK-REQ); rows saved before then masked the same way on 2026-10-26, request headers and API keys included (HIST-MASK B); new rows mask `Cookie` and credential-named request headers the same way (UX-request-header-masking-gap). A Send whose request still holds `[redacted]` stops and names the field, with **Send anyway** (UX-send-redacted-placeholder). (history)

## Environments and variables
- **Shared environments with synced keys, compare view, PROD guard** (confirm once per login before writes). (project-management)
- **Selected environment per person**, remembered across devices (F18). A member's first environment is picked for them (first non-production), so the first Send resolves. (UX-env-unselected-first-run) (project-management)
- **Global variables per account; personal overrides per environment or all** — use your own values without changing the team's; added from **Override a shared variable** or a row's **Use my own value**, by members without edit rights too. (VAR-01, ADR 036, VAR-OVERRIDE-ADD)
- **Inline `{{variable}}` chips**, resolved/empty/unresolved (amber when defined but empty, with a non-blocking note after Send, UX-variable-empty-resolves-green), combobox autocomplete; secret-like values masked in the hover popover, override field and suggestions, with click-to-reveal. (endpoints, UX-variable-chip-secret-shown)
- **Project variables**: one value per key for every environment, managed at the top of the Project tab; an expanded environment lists the project defaults it doesn't set (**Project default**, **Set for** the environment) and tags its own values **Custom here** with the default they replace and **Reset to project default**, which empties the value and never deletes the key (UX-project-variable-copies). (project-management)

## Workflows (concurrency QA)
- **Endpoint-backed steps with per-step threads and delay**; setup-then-race pattern; per-thread and batch assertions (structured rows). (scenario-suite)
- **Extraction chains** shared deterministically across threads; workflow-scoped variables (WF-06). (scenario-suite)
- **Run history with timelines, compare, flaky banner; failed step's request and response; tokens masked**. (UX-workflow-failed-step-no-response, UX-workflow-secrets-in-run-history)
- **Usable by every member**, personal values for those without edit rights (WF-ANY-01).
- **Login Token Automation in runs, skip steps, export runs as JSON/JUnit** (UX-workflow-login-automation-ignored, UX-workflow-postman-runner-parity).
- **Keyboard step reorder, narrow-width layout, Run shortcut on the active workflow**.

## Source Sync
- **Integration push** of an OpenAPI contract from the backend, per environment, with a host per environment (`{{apiHost}}`). (project-management Integrations)
- **Personal sync codes and private `local` environments** that expire 24 h after the last push (F19–F23).
- **Real deletion** of endpoints removed from every contract, behind a mass-delete net of 10 (F22).
- **Two layers on synced endpoints**: sync owns contract, name, description, folder (locked with a reason); the team owns values, notes, auth, examples; try sync's fields in the Run view without saving (ADR 038, F24a–c, F24-RUN).
- **Manual OpenAPI file import**, same importer as the push.

## Postman interop
- **Import collections** with a What changes report (dropped/changed), form-data as urlencoded, HEAD/OPTIONS as GET, `{{variables}}` declared. (63315d7)
- **Enrich synced endpoints from a Postman collection**: into a synced project the import adds a collection's examples, values and descriptions to the matching synced endpoints (Pick a match for ties, a checkbox per match, credentials in examples masked, credential headers left out) instead of creating copies, and lists what it leaves out (no match, unpicked, not brought over) with Copy list. (UX-sync-postman-enrich-import)
- **Import environments and globals**, secrets as your own overrides, each environment's own host. (UX-postman-env-import)
- **Token scripts become Extractions rules.** (c5a79ab)
- **Export collection plus one environment file per shared environment**; credentials only when asked. (887ce4f)
