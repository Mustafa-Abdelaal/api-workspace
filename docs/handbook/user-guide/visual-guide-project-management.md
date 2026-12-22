# Projects & Project Settings — A Visual Walkthrough

A screenshot-by-screenshot tour of the **Projects & Project Settings** module — creating a project,
its settings tabs (Overview, Auth, Headers, Members, Contract Health — Integrations is covered only in the [user guide](project-management.md#8-integrations-tab--let-your-backend-push-its-api-contract)), and the Environments &
Variables panel that lives alongside it. This is the *picture book* version — for the complete
written reference (every field, every edge case, exactly what's enforced where), see the
[Project Settings guide](project-management.md) and its [technical deep-dive](../technical/project-management.md).

> **How to read this page:** Every screenshot is followed by a plain-language explanation of what to
> click and why. Some steps also have a collapsed **⚙ Technical note** right under them — that's for
> engineers who want to know what's happening under the hood. If you're not that person, just skip past
> the little arrow and keep reading normally; nothing after it is required to finish the walkthrough.

---

## 1. Creating a project

From the sidebar, click **+ New project** next to the **Projects** heading:

![The workspace sidebar: a Projects section with a + New project button, above the existing Northwind Logistics API project, selected and expanded to show its folders and endpoints](images/project-management/01-workspace-sidebar.png)

An inline **"Project name…"** input opens right in the sidebar — no dialog:

![An empty "Project name…" text input open in the sidebar, above the Northwind Logistics API project row](images/project-management/02-new-project-empty.png)

Type a name and press **Enter** to create it:

![The same input filled in with "Fleet Telemetry API"](images/project-management/03-new-project-filled.png)

The new project appears immediately, expanded and selected, with an empty endpoint tree and its own
**New folder** / **New endpoint** buttons — it's a fully working project from the first second, just
with nothing in it yet:

![The sidebar with two projects: the new, empty Fleet Telemetry API (expanded, "No endpoints yet") above the existing Northwind Logistics API](images/project-management/04-project-created-sidebar.png)

<details>
<summary>⚙ Technical note</summary>

Creating a project is one atomic server operation that also seeds two other things in the same
transaction: your ownership membership, and two starter environments (see [§6](#6-environments--variables)) — so a
brand-new project is never in a totally empty, unusable state. It also seeds a couple of default
headers (`Content-Type`/`Accept`, see [§4](#4-headers-tab)). The prose guide describes this as "a starter
Environment" (singular); in the current implementation it's actually two — `development` and
`production` — both created inactive.
</details>

---

## 2. Opening Project Settings

The selected project's row always shows a gear icon — **Open settings for `<project name>`**; on the
other rows it appears when you hover or focus them, next to the delete icon.

Click the gear to open **Project Settings**, which replaces the endpoint-detail view in the main panel with
its own six-tab strip: **Overview**, **Auth**, **Headers**, **Members**, **Integrations**, **Contract Health**:

![The full workspace with Project Settings open for Fleet Telemetry API: the six-tab strip (Overview, Auth, Headers, Members, Integrations, Contract Health) with the Overview tab active, showing the Name field and empty Description/Base URL fields, with the Remove-string and Export sections below](images/project-management/05-settings-tabs-full.png)

An endpoint's Auth and Headers tabs also link to **Project Settings → Auth** and **→ Headers** when they show
something inherited from the project.

---

## 3. Overview tab — name, description, Base URL

Fill in a **Description** and a **Base URL**. The Base URL field accepts `{{variable}}` segments the
same way every other field in the app does:

![The Overview tab filled in: Name "Fleet Telemetry API", a description about ingesting GPS/telemetry pings, and Base URL "https://api.fleet-telemetry.example.com"](images/project-management/06-overview-filled.png)

Click **Save**, and the project's Base URL is now live — every request tab in this project shows its
host on the **Base URL** chip at the start of the URL bar:

![Close-up of a request tab's URL bar: the Base URL chip reading "api.fleet-telemetry.example.com" to the left of the path input reading "/auth/login"](images/project-management/07-urlbar-baseurl-on.png)

Clicking the chip shows the full value and where it comes from:

![The Base URL chip's popover: the resolved URL "https://api.fleet-telemetry.example.com" with a copy button, the text "From this project's Base URL field," an "Edit in Project Settings" link, and a "Turn off for this request" button](images/project-management/08-baseurl-chip-tooltip.png)

<details>
<summary>⚙ Technical note</summary>

On this tab only the project **Owner** can edit Name, Description, and Base URL — everyone else sees a
read-only view. Name and Description are the Owner's on the server too (so is renaming from the
sidebar); Base URL follows edit rights, so Backend members can still change it from the Variables panel. Base URL resolution is entirely client-side: the app just stores whatever string you typed on the
Project row (`base_url` column), and combines it with each endpoint's path at request-build time,
collapsing an accidental duplicated path segment instead of doubling it. `baseUrl` is a reserved
variable name at Project and Environment scope for exactly this reason — see [§6](#6-environments--variables).
</details>

### Turning Base URL off for one request

Click the chip, then **Turn off for this request**, to switch it **off** for that one request tab. The
request URL is then sent exactly as typed, with no host prefix — and no auth is injected either:

![The same URL bar with the Base URL chip now in its struck-through "off" state, plus its popover reading "Off for this request — the URL is sent exactly as typed, and no auth is sent either" above a "Turn base URL back on" button](images/project-management/09-baseurl-off.png)

This is a per-tab toggle, not a project setting — reopening the endpoint (or opening it in a fresh tab)
starts with the Base URL back on.

---

## 4. Auth tab — areas and logins

The Auth tab lists the project's **areas** (sets of folders and endpoints that log in the same way) and
each area's **logins** (see the [user guide](project-management.md#3-auth-tab--areas-and-logins)). A new
project has one area, shown as **All endpoints** (stored as *Everything else*), with one login, **Default**, which every endpoint set to
"Inherit from Project" sends until you add areas (then each endpoint sends your login in its own area);
with only that login, it opens straight away (the tab's explanation of areas and logins sits behind the **(i)** next to **Areas and logins**). Its **Auth Type** dropdown
starts on **No Auth**:

![The Auth tab with the Default login's Auth Type set to "No Auth"](images/project-management/10-auth-tab-no-auth.png)

Switch it to **Bearer Token** and fill in a `{{token}}` reference (or a literal token), then **Save auth**:

![The Auth tab with Bearer Token selected and the Token field filled with "{{token}}"](images/project-management/11-auth-bearer-filled.png)

**API Key** is the other common shape — a Key Variable (the variable that holds the key) and a Header
Name (which header to send it under):

![The Auth tab with API Key selected: Key Variable "fleet_api_key" and Header Name "X-API-Key"](images/project-management/12-auth-apikey-filled.png)

<details>
<summary>⚙ Technical note</summary>

Areas, logins and both Auth features are editable only by members with edit rights — the **Owner** and
**Backend** members by default — and the server checks this, not just the UI.
</details>

### Reassigning existing endpoints in one batch

Every endpoint already defaults to **"Inherit from Project"** when created, so the Default login is
usually already what most endpoints resolve to for free. For a batch of existing endpoints, click
**Reassign endpoint auth…**. Everything is checked by default — uncheck any endpoint that needs its
own credentials (here, the **Login** endpoint, since it's about to get its own Login Token Automation
setup below):

![The "Reassign Endpoint Auth" dialog: "Set selected endpoints to Inherit from Project," a search box, and a list of two endpoints — GET /fleet/vehicles checked, POST /auth/login unchecked — reading "1 of 2 endpoints selected"](images/project-management/15-reassign-auth-dialog.png)

<details>
<summary>⚙ Technical note</summary>

This is a single server-side transaction that writes every selected endpoint's own `auth_type`/
`auth_config` field directly — the same plain update "editing an Endpoint" already performs, just
looped across a batch. Like the rest of the content-authoring surface, it requires edit rights (Owner
and Backend by default), checked on the server.
</details>

### Login Token Automation

This section sits under the login's auth. It is unrelated to logging into Postboy itself — it's for
APIs that require a login call to get a session token. It is the closed **Log in automatically** row under the login's auth: its row shows the login endpoint (or **Off**) and a click opens it, and its **(i)** says what it does. One setup serves every environment (put what
differs, such as each environment's account, in `{{variables}}`), and you can fill it in with no
environment active; only **Refresh Token** needs one (pick it from the environment dropdown in the top
bar; here, **Local**).

Fill in the **Login endpoint** (search this project's own saved endpoints by method, path or name and
pick one — it then shows as method and path, here **POST /auth/login**, with a **×** to clear it), a
**Token path** (where in the JSON response the token lives), and a Username/Password — each
with its own field-name box (the **(i)** next to **Username** explains them), since this login endpoint expects `email` rather than the `username`
default. The Password box is plain text, not masked, so reference a variable such as
`{{dispatcher_password}}` there rather than typing the secret itself; both boxes resolve `{{variables}}`
when the login request is sent. Define that variable in the environment ([§7](#7-environments--variables)),
or as one of [your own overrides](#your-own-overrides) to keep the password private to you; an
undefined variable is sent as its literal `{{…}}` text:

![The Login Token Automation section filled in: Login endpoint "POST /auth/login" with a clear button, Token path "data.access_token," Username "dispatcher@fleet-telemetry.example.com" with its field name overridden to "email," Password "{{dispatcher_password}}" (a variable reference), and Token variable "token"](images/project-management/17-login-token-filled.png)

Click **Save login automation**, and **Refresh Token** becomes clickable — it fires the login request, extracts the
token, and writes it into your own override of the `token` variable for the active environment (only
you send with it), which is what Bearer auth falls back to by default (the same `{{token}}` set on the
Auth tab above).

<details>
<summary>⚙ Technical note</summary>

The Username/Password sent here are independent of whatever body the Login endpoint would normally
send — they're built fresh from this form. The project's default headers (see [§5](#5-headers-tab)) are still
attached to this request the same way they are on any other. Two things besides a manual click trigger
this exact same cycle: the single-request Run view firing it automatically before a request that needs
an empty token variable, and once more after a `401` response (a single automatic retry). Neither of
these triggers ever fires for a Workflow step.
</details>

---

## 5. Headers tab

Every project starts with two seeded default headers, `Content-Type` and `Accept`, both
`application/json` — attached automatically to every request in the project:

![The Headers tab showing two rows: Content-Type / application/json, and Accept / application/json](images/project-management/13-headers-starter.png)

Add a new one by filling the blank row at the bottom and clicking **Add header** under it; a short
**Header "X-Fleet-Client" added** message confirms it:

![The Headers tab with a new row filled in: Key "X-Fleet-Client," Value "dispatch-console," above the empty Key/Value inputs](images/project-management/14-headers-new-filled.png)

Back on an endpoint's Run view, both the inherited **Authorization** (from the project's Default login) and
the new **X-Fleet-Client** default header show up automatically, each labeled where they came from:

![The Headers panel of a request tab: a masked "Authorization: Bearer ••••" row labeled "Project-inherited auth header," and an "X-Fleet-Client: dispatch-console" row labeled "Inherited from project," above the endpoint's own Content-Type/Accept headers](images/project-management/34-default-headers-applied.png)

<details>
<summary>⚙ Technical note</summary>

If a request sets its own header with the same name, the request-specific one silently wins — matched
case-insensitively (`Content-Type` and `content-type` are the same header, a side effect of the
database's default case-insensitive collation, not a special normalization step).
</details>

---

## 6. Members & Roles

Fresh, with no one else added, the **Members** tab shows just the Owner:

![The Members tab: a "Roles" label with an info icon, then only Lina Okafor as Owner, with an empty "Invite member" search box below](images/project-management/18-members-owner-only.png)

Type a name into the invite box — existing accounts show up as a live search result (here, an
already-registered QA teammate):

![Typing "priya" into the invite box, with a matching result "Priya Nair — priya.nair@example.com" shown below it](images/project-management/19-members-invite-search.png)

> Prefer a step-by-step on the other invite path — provisioning a brand-new account for someone who
> doesn't have one yet — and what a pending invite's temporary password looks like? See the
> [Getting Started visual guide's §3](visual-guide-getting-started.md#3-getting-invited-to-a-project),
> which covers that case in full with screenshots.

Pick Priya from the results, set her role to **QA**, and click **Add**:

![The invite box with Priya Nair selected, the role dropdown set to QA, and an enabled Add button](images/project-management/20-members-invite-role-selected.png)

She now appears in the Members list, colored by role:

![The Members list showing Owner Lina Okafor (yellow) and QA member Priya Nair (green)](images/project-management/21-members-added.png)

Change her role at any time from the same row's dropdown — here, switching her from QA to Backend:

![Priya Nair's role dropdown open, showing Backend, Frontend, and QA options with QA currently selected](images/project-management/22-members-role-dropdown.png)

Each row's **Can edit** checkbox is the member's edit right. It starts at the role's default — ticked
for Backend, unticked for Frontend and QA — and the Owner can flip it per member: tick it on a QA
member to let them author endpoints and environments, or untick it for Priya, now Backend, to make her
read-only. A member whose checkbox differs from their role's default is marked **custom**. The
Owner's own row is always ticked and locked; other members see everyone's checkbox read-only.

Click the trash icon on a member's row to remove them — a confirmation dialog spells out the
consequence before anything happens:

![A "Remove member?" confirmation dialog reading "Remove Priya Nair from this project? They will lose access immediately." with Cancel and Remove buttons](images/project-management/23-members-remove-confirm.png)

<details>
<summary>⚙ Technical note</summary>

Adding, removing, re-roling a member, or changing their edit right is checked server-side against "is
the acting user this project's Owner" — not just a hidden button. The Owner role itself can never be reassigned or
transferred; a project has exactly one Owner for its whole lifetime, its creator. Roles are domain
labels, not a permission ladder: **Backend** has edit rights by default and can author project content
(Endpoints, Folders, Environments, Auth/Headers settings, and more); **Frontend** and **QA** have
identical defaults — both can view everything and freely use Workflows/Examples, but can't create or
edit most project content. The Owner's per-member **Can edit** override is stored on the membership
and wins over the role's default; it is kept only while it differs from that default. The Owner-vs-everyone
split and edit rights are genuinely enforced server-side across the authoring surface — with Workflows and
Examples as a deliberate exception (no role restriction at all).
</details>

---

## 7. Environments & Variables

Open the **Variables panel** via the braces icon in the top bar. It opens on the **Global** tab. That's
empty at first, apart from a lock and **Only you** (hover it: everything on this tab is private to
your account), plus an empty **My values for this project** section, reading **None yet**, for the
selected project (more on that
[below](#your-own-overrides)):

![The Variables panel's Global tab: a lock-icon note reading "Private to your account and synced across the web and desktop apps. Teammates never see these," an empty "No global variables yet" message with an Add Variable button, and below it an empty "Your overrides · Fleet Telemetry API" section explaining what an override is, with an Override a shared variable button](images/project-management/24-variables-panel-global-empty.png)

Add a variable here — a personal default, like a shorter request timeout while iterating. Type a name
and a value, then press **Enter** (or click away) to save it:

![The Global tab with one saved row: variable name "timeout," value "30," above the still-empty Your overrides section](images/project-management/25-variables-global-filled.png)

<details>
<summary>⚙ Technical note</summary>

Global variables are rows on your account (`global_variables`, one per user and key), not browser
storage. The same list shows up in the web app and the desktop app, it survives logging out, and no
other user can read it, whatever their project role. A new row is only a local draft until it's
committed on Enter or blur, the same as an environment variable row. Globals left over in a browser from
before they moved to the account are imported into your account once, the next time you open the
workspace there. If a key already exists, your account's copy wins.
</details>

Switch to the **Project** tab. This is where the same Base URL field from the Overview tab is pinned
at the top (editing it here updates that same field), then the **Project variables** list (one value shared by every environment), followed by every environment in the project —
here, after renaming the two starter environments and adding a third, **Local**, **Production**, and
**Staging**, with Local currently active (the filled green dot):

![The Variables panel's Project tab: a pinned Base URL row, an Add Project Variable / Compare row, and three environments — Local (active), Production, and Staging](images/project-management/27-environments-list.png)

<details>
<summary>⚙ Technical note</summary>

Click the dot next to an environment's name to activate it — only one environment can be active at a
time per project, and the choice is yours: it doesn't change which environment is active for your teammates. Renaming, adding, and deleting environments works the same way as variables: click
into the name field to rename, or **Add Environment** for a new one seeded with an incrementing default
name (`Environment 3`, etc.) that you're expected to rename immediately. A shared environment's **…** menu also has **Duplicate**, which creates "<name> (copy)" with the same variables.
</details>

Expand an environment to manage its own variables. Adding `timeout = 5` to **Local** overrides the
global `timeout = 30` set above, without touching or deleting it — exactly the "global default,
per-environment override" pattern the prose guide describes:

![The Local environment expanded, showing one variable: "timeout" = "5"](images/project-management/28-env-variable-local.png)

When the project has **Project variables**, an expanded environment also lists each one it doesn't set, muted with a **Project default** tag and a **Set for** button; a value the environment sets over one is tagged **Custom here**, shows the default it replaces and has **Reset to project default**.

### Secret masking

Add a variable whose name looks like it holds a secret — `token`, `password`, `key`, etc. — and it
displays masked by default, with a reveal toggle:

![The same Local environment now also showing a "token" row, its value masked as a row of dots with a Reveal (eye) icon](images/project-management/29-secret-masked.png)

Click the eye icon to reveal it:

![The "token" row with its value revealed as a readable JWT-looking string, with a "Hide" icon in its place](images/project-management/30-secret-revealed.png)

Expanding **Production** and setting `timeout = 60` there shows the same variable diverging per
environment — while its `token` row stays empty (masked as "(empty)") until something writes a value
into it there too:

![The Production environment expanded, showing "timeout" = "60" and an empty, masked "token" row](images/project-management/31-env-variable-production.png)

<details>
<summary>⚙ Technical note</summary>

Adding a variable **key** to one environment quietly adds that same key to every sibling environment
in the project too — with an empty value, never the value you just typed. This keeps every
environment's key *set* identical (so the Compare view below always has a full grid to show), while
each environment's own *value* stays independent. The same mirroring applies to renaming a key (every
sibling's matching row is renamed too) and deleting one (removed everywhere at once) — not documented
elsewhere, found by inspecting the live network requests while writing this guide. This is a deliberate
mechanism (see `EnvironmentVariableService::propagateKeyToSiblings` and its neighbors), not a bug.
</details>

### Comparing environments

With two or more environments, click **Compare** for a read-only table — a **Project default** column,
then one column per environment, and one row per variable key. An environment that doesn't set a
project variable shows the project value in muted text with a **default** label; one that sets its own
shows it with a **custom** label. A dot marks any key whose effective values differ — two environments
both on the default never count as different:

![The "Compare Environments" dialog: a table with columns Key / Local / Production / Staging (it now also has a Project default column and default/custom labels), a "timeout" row showing 5 / 60 / — with a "values differ" dot, and a "token" row showing a masked value / — / —](images/project-management/32-compare-dialog.png)

Click **Reveal secret values** to unmask every secret-like row in the table at once:

![The same Compare dialog with the token row's value now shown in plain text instead of masked dots](images/project-management/33-compare-revealed.png)

<details>
<summary>⚙ Technical note</summary>

A key that's simply missing a value in one environment (shown as "—") doesn't count as "differing" —
only a genuine value mismatch does. Given the key-propagation behavior above, a key can be *present*
everywhere but still empty in some environments, which is exactly what the `token` row shows here.
</details>

### Your own overrides

The `token` in **Local** is the team's shared one: everyone on the project sends requests with it. To
use your own without handing it to anyone else, click the person-with-plus icon at the end of its row
(**Use my own value**): it adds your own `token` for Local and opens it on the **Global** tab, ready to
type into. The **Global** tab's **Override a shared variable** button does the same from there: it
lists this project's shared variables with their current values, and the one you pick applies in the
environment you have selected. A third way, shown here: on the **Global** tab, click **Add Variable**
and type `{{` in the new row's name. Instead of a normal variable name, you get a list of this
project's shared variables:

![The Global tab with a new row whose name field contains "{{", and a dropdown under it headed "Environment" listing "timeout 5" and "token" with its shared value](images/project-management/37-override-picker.png)

Pick **token**. The row moves down into **My values for this project**, and its value field is
focused so you can paste your own token. It saves when you click away, masked like any other
secret-looking value:

![The "Your overrides · Fleet Telemetry API" section with one row: key "token", a masked value with a reveal (eye) icon, and an "Applies in: All environments" dropdown under it, below the unchanged "timeout = 30" global variable](images/project-management/38-override-saved.png)

From now on, anywhere `{{token}}` is used in this project, **you** get your own value: in every
environment (Local, Production and Staging alike), on Send, in Workflow runs, and in Login Token
Automation. The **Applies in** dropdown under the override says where it applies — **All environments**
here; pick one environment instead to keep a different value per environment. Your teammates keep getting the shared one. Back on the **Project** tab, the shared
`token` row's person-with-plus icon is now a person-with-pencil (**Overridden by you**). That's a reminder that editing this shared
value won't change anything for you while your override exists, and clicking it takes you to your own value:

![The Project tab with Local expanded: "timeout = 5," and a "token" row with a small person-with-pencil icon at its end, marking it as overridden by you](images/project-management/39-overridden-marker.png)

<details>
<summary>⚙ Technical note</summary>

Overrides are rows on your account too (`variable_overrides`, one per project, user, environment and
key — no environment means all of them; an environment's own override beats the all-environments one).
Resolution order everywhere is **Session → Your overrides → Environment → Project → Global**. A few
details the pictures don't show:

- **Blank overrides:** an override with an empty value is skipped, so it falls back to the shared
  value until you type something in.
- **Stale keys:** an override whose key is no longer a shared variable in the project (renamed or
  deleted) shows an amber warning icon. It still applies wherever that `{{key}}` is used.
- **Typed names:** typing a whole `{{token}}` and pressing Enter works the same as picking it from the
  list. A name that still contains braces but doesn't match a shared variable is rejected with a
  message, not saved as a global.
- **Write-backs:** values written into a key you've overridden go to your override, not the shared
  row. That covers extraction rules, **Use as variable**, and a Workflow's **Extract Variables**.
- **Login Token Automation:** a refreshed token always goes into your own override of the login's
  token variable, for the active environment. A login's token never lands in the shared environment
  variable.
- **Access:** any project member can keep overrides, read-only roles included. Nobody else can see
  them, and they get a 404 for yours.
- **Plain-text values:** the picker itself lists each shared variable's value in plain text, like
  every other `{{` autocomplete in the app.
</details>

### Your value from any variable chip

Anywhere a `{{variable}}` is rendered as a colored chip — in the URL bar, a header value, a Workflow
step, anywhere `VariableInput` is used with chip highlighting — hovering it shows the resolved value and
a field for **your own value**. It's a shortcut for the same personal override as above: type a value
and press **Enter** (or click away), and it's saved for the active environment, or for **All
environments** if you click that first. Clearing the field, or **remove**, deletes it:

![Hovering over a "{{timeout}}" chip in a header value field: a popover showing "timeout = 5", Local / All environments toggle buttons, and an empty "Your value for Local…" field](images/project-management/35-session-override-hover.png)

The saved value shows up in **My values for this project** with its environment, and the chip resolves to it right away:

![The same popover now showing "timeout = 2" after saving your value for Local, with a "remove" link below the field](images/project-management/36-session-override-set.png)

<details>
<summary>⚙ Technical note</summary>

Before overrides could target one environment, this field set a **Session** value: in-memory, cleared on
reload. It now writes your `variable_overrides` row. Session (still the most specific of the five layers,
Session → Your overrides → Environment → Project → Global, first match wins) is only written when no
project is selected at all, as in a Scratchpad with nothing selected, where there's no project to save an
override to. A Workflow-local value (set by an earlier step) shows no field.
</details>

---

## 8. Contract Health tab

Not pictured here — it's a read-only, whole-project rollup of contract coverage (Request Schema,
Response Resource, Examples, Last Modified) across every endpoint at once, with no fields to fill in.
See the [prose guide's §7](project-management.md#7-contract-health-tab--one-screen-every-endpoints-contract-coverage) for the full column reference.
