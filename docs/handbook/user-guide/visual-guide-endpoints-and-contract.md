# Endpoints & the API Contract — A Visual Walkthrough

Picks up right after signing in: creating and importing Endpoints — every option and quirk — and
then the main event, the API contract system (Request DTOs, Response Resources, drift detection,
and Examples). For signing in, registering, or being invited to a project, see
[Getting Started](visual-guide-getting-started.md). For the complete written reference, see the
[Endpoints & Request Builder guide](endpoints.md) and its
[Technical Deep-Dive](../technical/endpoints.md).

> **How to read this page:** Every screenshot is followed by a plain-language explanation of what to
> click and why. Some steps also have a collapsed **⚙ Technical note** right under them — that's for
> engineers who want to know what's happening under the hood. If you're not that person, just skip past
> the little arrow and keep reading normally; nothing after it is required to finish the walkthrough.

---

## 1. Landing in the workspace

Right after login you land on an empty workspace — no project selected yet:

![The empty workspace after login: top bar with environment selector and toolbar icons, an empty sidebar reading "No projects yet," a centered panel reading "Create a project to get started" above three cards (Request Schemas, Drift Detection, Workflows), and two actions — "Create your first project" and "Or send a quick request"](images/endpoints-and-contract/01-workspace-empty.png)

If you just want to fire off one request without setting anything up, **Or send a quick request**
opens a blank Scratchpad tab — no project needed (see
[History — ad-hoc requests](visual-guide-history.md#9-ad-hoc-requests-the-local-private-journal)).

Click **Create your first project** (or the **+** next to "Projects" in the sidebar any time after
that) to open the new-project dialog:

![The New Project dialog with a single "Project name" field](images/endpoints-and-contract/02-new-project-dialog.png)

Once a project exists, the sidebar fills in with three sections — **Endpoints**, **Resources**, and
**Workflows** (a fourth, **My recent sends**, appears pinned at the bottom of the sidebar once you have sent a request) — and the main panel shows a "Select an endpoint" prompt with three short cards:
**New endpoint** (opens the new-endpoint form), **Import** (opens the import dialog: Postman, OpenAPI or cURL)
and **New workflow** (opens a blank workflow). A member who can't edit the project gets **Send a quick request**
and **New workflow** instead. The longer sentences are tooltips:

![The workspace with one project selected: sidebar showing empty Endpoints/Resources/Workflows sections, main panel prompting to create an endpoint with New endpoint, Import and New workflow cards](images/endpoints-and-contract/03-workspace-with-project.png)

This is home base for everything below.

---

## 2. Creating an Endpoint

Click the **+** next to "Endpoints" in the sidebar to open the new-endpoint form:

![The empty New Endpoint dialog: Method and Path, an optional Name, and a closed More options section holding Description, Notes, Authentication, Response Resource, Request Schema (DTO) and Folder](images/endpoints-and-contract/04-new-endpoint-empty.png)

The dialog opens with only what a request needs: the method (GET is preselected), the path, and an
optional name. Everything else sits behind **More options**, closed every time the dialog opens; if the
server rejects a field in there, the section opens by itself so you can see why. The info icon next to
**Request Schema (DTO)** explains the jargon in place: it's the expected shape of this endpoint's request
body — pick one another endpoint already uses to keep both in sync, or leave it unset. Editing an
endpoint shows every field at once, with no **More options**.

Pick a method, type a path, and give it a name if you like. Everything else is optional:

![The New Endpoint dialog filled in with name "List Users", method GET, path "/users", and a description; an amber note under Path warns that no Base URL is configured for this project](images/endpoints-and-contract/05-new-endpoint-filled.png)

A relative path like `/users` gets an amber note while the project has no **Base URL** yet — the
request would have nowhere to go when sent. It's a heads-up, not a blocker: set the Base URL later in
Project Settings and the note disappears.

<details>
<summary>⚙ Technical note</summary>

The creation form does more than the minimum: alongside method/path/description/auth, it also lets you
pick an existing **Response Resource** and **Request Schema (DTO)** right there (under **More options**), and a **Folder** to
file it under — you don't have to create the endpoint first and attach a contract afterward. Every new
endpoint's auth defaults to **Inherit from project**, matching what an imported endpoint also defaults
to unless the source carried something worth keeping (see §4 below).
</details>

Once created, the endpoint appears in the sidebar with hover actions — favorite (star), edit,
duplicate, and delete:

![Close-up of the "List Users" row in the sidebar tree, showing method badge and four hover-action icons](images/endpoints-and-contract/06-endpoint-row-actions.png)

Deleting shows a toast with an **Undo** button that re-creates the endpoint. A row's context menu
(right-click) and its **…** menu also offer **Copy link** (so do an endpoint tab's right-click menu and Search everywhere) — a shareable URL that always opens the endpoint's current,
live state, never a saved snapshot.

### Finding an endpoint again

The filter box sits under the "Endpoints" header, always visible: type in it (or press `Cmd/Ctrl+K` to jump into it) to filter the current project's sidebar. `Escape` empties it; a second `Escape` leaves the box.
Matching is fuzzy — letters just need to appear in order, not consecutively. Press `ArrowDown` to step into the results and `Enter` to open the first result shown:

![The sidebar's inline filter box with "lsrs" typed in, still matching "List Users"](images/endpoints-and-contract/07-fuzzy-search.png)

<details>
<summary>⚙ Technical note</summary>

Pressing `Shift` twice (or `Cmd/Ctrl+Shift+K`) opens a separate, bigger **Search everywhere** — a
centered overlay that searches *every* project you're a member of in one ranked list (words in any order, method included): Endpoints,
Resources, Workflows, variables, Environments, Projects and your kept recent sends (as **Send** rows), plus commands (Send request, Run workflow,
Switch environment, Reopen closed tab once a tab has been closed, New request, New endpoint, New folder, Project settings, Open variables, Log out, New project, Toggle theme, Anime effects: next level (steps Off, Subtle, Bold, Go crazy, Anime opening and back; not under reduced motion), Toggle anime sound, Keyboard shortcuts, Split right and Split down (with two or more open tabs and no split), Move to other pane and Focus other pane (with a split open), Coming from Postman, Import Postman / OpenAPI, Import cURL, and Export to Postman when a project is selected). With the box empty it also lists your 5 newest **My recent sends** (typing finds them by name, method or URL too); click one to load that request into Run. This automation session couldn't reliably
trigger its keyboard shortcut headlessly, so it isn't pictured here — see
[the endpoints guide](endpoints.md#1-creating-and-organizing-endpoints) for the full behavior.
</details>

---

## 3. Importing a Postman collection — every option and quirk

The **Import** menu in the top bar (an upload icon with the word *Import*; Search everywhere finds its entries too) opens an import menu; **Import Postman / OpenAPI** imports a whole Postman
collection, with any of its environment and globals files (or an OpenAPI 3.x document). Drop the
`.json` files (or click **Browse files**; the extension may be in any letter case, and a file that isn't `.json` is named as skipped):

![The import dialog titled "Import a Collection or OpenAPI File", explaining that Postman collections with any environment and globals files never overwrite existing endpoints or values while OpenAPI 3.x documents update the endpoints an earlier import created, above an empty drop zone with a "Browse files" button](images/endpoints-and-contract/08-import-dropzone.png)

As soon as a file is dropped, Postboy parses it and shows a **preview before touching anything** —
counts, a full content-selection tree, a **What changes** list of what the import drops or changes, and a destination choice:

![The import preview: Detected counts (3 Folders, 4 Endpoints, 1 Example, 1 Variable), a "Select content to import" tree with a search box, showing the Users/Admin/Public folders and their endpoints all checked, and a "What changes" box listing, under Changed, the request whose Digest auth imports as Inherit from Project](images/endpoints-and-contract/09-import-preview-detected.png)

This preview was built from a small demo collection with a bearer token set once at the collection
root, one request explicitly marked "No Auth," one request using Digest auth, and one saved example
response — deliberately chosen to hit every quirk documented below.

The tree mirrors the collection's own folder structure, with a checkbox per folder and endpoint, a
search box that filters it by name or URL, and buttons to expand or collapse every folder —
everything starts selected, so importing the whole collection needs no interaction here. Uncheck an
endpoint to leave it out, or uncheck a folder to exclude everything inside it at once (while a search is active, a folder's checkbox and its n/m count cover only the endpoints the search shows); a folder with
only some of its endpoints selected shows a dash instead of a check, and the "N of M endpoints
selected" line above the tree always reflects the current selection. Only the checked endpoints (and
whichever folders still contain at least one of them) actually get created on Import.

Pick a destination (new or existing project), and decide whether to also generate Response Resources
from any saved example responses (off by default):

![The same import preview with the "Create resources from example responses" checkbox now checked, everything in the content tree still selected](images/endpoints-and-contract/10-import-preview-final.png)

Click **Import**. When it finishes, a summary shows exactly what got created, a **What changed**
list repeating what the import dropped or changed, and a warning if no Base URL could be detected:

![The "Import complete" screen: Folders 3, Endpoints 4, DTOs created 1, Resources created 1, Examples 1, Variables 1, a line saying the collection's variables were added to every environment with their values, a "What changed" list naming the Digest request, and an amber "No Base URL was detected" warning with an "Open first endpoint" button](images/endpoints-and-contract/11-import-done.png)

Click **Open first endpoint** so you're not left looking at an empty project.

### The auth-carryover quirk

An imported endpoint's auth defaults to **Inherit from project** — *unless* the source collection
carried something worth preserving literally. This demo's `List Users` and `Create User` requests never
set their own auth; they inherited a real bearer token configured once at the collection root, and that
token survived the import as a genuine, usable value — not just "this used to be Bearer":

![The Headers tab of an imported endpoint showing a masked "Authorization: Bearer ••••••••" row with an "Auth-derived header" badge](images/endpoints-and-contract/12-imported-bearer-auth-header.png)

Because "Create User" had a request body and a saved example response, the import also auto-created a
Request DTO from the body's fields and a linked Response Resource from the example — the same
"DTOs created: 1, Resources created: 1" you saw on the done screen above, already populated on the
endpoint's Contract tab:

![The Contract tab of the imported "Create User" endpoint: a Request body section (4 fields, 0 required) with fields name/email/age/isActive, and a Response section linked to the "Create User" Resource chip, with Object/List/Paginated and "Response is inside a data key" controls above its fields id/name/email/age/isActive/role, each tagged optional](images/endpoints-and-contract/13-imported-dto-and-resource.png)

Auth Postboy *can't* represent also falls back to Inherit, and the preview's **What changes** box names
those requests under **Changed**: Digest, OAuth 1.0, an OAuth 2.0 Password or Implicit grant, an API Key typed as
a literal instead of a `{{variable}}`, and so on. A Bearer token, Basic username/password, an API Key read
from a variable and an OAuth 2.0 Client Credentials or Authorization Code block all import as they are;
Authorization Code always gets PKCE. The Digest request in this demo is the one the **What changes**
box lists in the preview above.

<details>
<summary>⚙ Technical note</summary>

The rule, precisely: the effective Postman auth block is the request's own, or the nearest ancestor
folder's, or the collection root's, whichever is closest. It maps onto the endpoint when it's `bearer`
with a token, `basic` with a username, `apikey` whose value is a `{{variable}}`, or `oauth2` with
`grant_type` `client_credentials`, `authorization_code`, `authorization_code_with_pkce` or none set
(the last three become Authorization Code with PKCE; values, client secret included, are carried as
written). An `oauth2` block with no token URL, auth URL or client ID imports as `inherit` silently,
like an empty `bearer`, unless it holds a pasted token, which the **What changes** box lists. It
becomes `none` only for an explicit `{"type":"noauth"}` on that specific request — a deliberate
per-request override that must never be silently replaced by an inherited auth. Everything else
(OAuth1, OAuth 2.0 Password/Implicit, Digest, AWS Signature, NTLM, Hawk, a literal API key) falls back to
`inherit` and is named in the **What changes** box rather than silently becoming "no auth."
</details>

### The empty-URL and nameless-item quirks

A Postman v2.1 export imports like its v2.0 twin. Where the export leaves something blank, the import fills the gap instead of failing:

- A request whose URL is empty, is only a query string, or writes its path as `{ type, value }` objects or one string imports with the root path `/` (or the path as written).
- A saved response with a blank name imports as **Example**.
- A JSON key with no name, in a body or a saved response, is left out.
- If Postboy still refuses a save, the **Import failed** box names the request (or the body or response field, the example or the folder) and says what is wrong in plain words, for example `Request "Create order" has no URL.` or `Example "Created" of request "Create order" has no name.`

### The `/api/` path-stripping quirk

When no Base URL could be detected, an imported path's leading `{{base_url}}/api/...` prefix is
stripped down to just the resource path — `{{base_url}}/api/v1/users` became `/v1/users` here, and it works even though this demo
collection's `base_url` variable had **no real value set** (a very common state for an exported
collection, since the value is meant to be filled in per-machine):

<details>
<summary>⚙ Technical note</summary>

This is two independent mechanisms. First, if a resolvable base URL is found (from a collection
variable literally named `baseUrl`/`base_url`/`host`/`apiUrl`/etc. with a real value, or — failing
that — a common prefix shared by two or more absolute-URL paths), it's stripped from every path.
Second, only when no base URL was found, a leading `api` segment is removed together with the one
`{{variable}}` token before it, if any (`{{base_url}}/api/users`, `{{base_url}}api/users`, `/api/users`)
— this is what makes `/api/` stripping work even with an unresolved variable, and that prefix is what
your Project Base URL (like `https://your-domain.com/api`) then stands for. It never touches an
absolute URL (its host isn't the Base URL's), an `api` segment further down the path (`/docs/api`
stays as it is), or prefixes behind two different variables (`{{base_url}}/api/…` and
`{{auth_url}}/api/…` both keep their host). With a base URL found, the rest of the path is kept as
written, so `https://host/api/users` under a Base URL of `https://host` stays `/api/users`.
</details>

### One line on Base URL

A project's **Base URL** is the host you see on the Base URL chip at the start of every endpoint's URL bar —
covered fully in its own upcoming guide. For now: an imported collection's detected base URL becomes
the new project's Base URL automatically; when none is detected (as here), you set one yourself in
Project Settings, which is exactly what §5 below does before sending a real request.

### Single-request import via cURL

**Import cURL**, in the same import menu (or `Cmd/Ctrl+Shift+U`), imports one request at a time from a
pasted cURL command, instead of a whole collection:

![The "Import from cURL" dialog with a pasted curl command, a preview of the parsed request with its body under a Body label in the Readable view (Readable | JSON toggle), and two buttons, "Run Only" and "Create Endpoint"](images/endpoints-and-contract/29-curl-import.png)

**Run Only** sends it once without saving anything, in a new quick-request tab, so the endpoint tab you have open and its unsaved edits are left alone; **Create Endpoint** saves it as a permanent
endpoint the same way the New Endpoint form would.

A command with `-F` file parts or `--form-string` previews its **Form-data** body as key/value rows, with a paperclip on each file; you choose the file before Send.

---

## 4. Setting a real Base URL and sending a request

Open **Project Settings → Overview** to set the Base URL. It accepts `{{variable}}` segments same as
any other field:

![The Base URL field in Project Settings, with helper text saying the value is shown as the host on the URL bar's Base URL chip and can mix static text with {{variable}} segments](images/endpoints-and-contract/14-base-url-field.png)

With a real Base URL set, a fresh endpoint's URL bar shows its host on the Base URL chip, and **Send**
returns a genuine response — here, a small locally-hosted JSON file standing in for a real API, so the
contract screenshots below are built from an actual HTTP round-trip, not a mock:

![The Response panel after a real 200 OK, showing the top of a nested JSON body in the Pretty view: id, status and total, then a nested "customer" object with its id, name and email](images/endpoints-and-contract/15-real-nested-response.png)

---

## 5. The main event: the API contract

Two related-but-separate things live under an endpoint's **Contract** tab: a **Request DTO** (what
you send) and a **Response Resource** (what you get back). Both are built from Fields — a name, a
type, required/nullable, a default, an example, allowed enum values, a description.

### Extracting a Resource from a real response

Instead of typing a shape by hand, click **Use this response** on a real JSON response (a small button in the endpoint's summary card,
beside "Response Resource: None linked"; once the endpoint has a Resource it is the **Save as Resource**
icon in the response header). The dialog shows
every top-level field pre-selected, and — critically — lets you decide what happens to each *nested*
object or array individually:

![The Save Response as Resource dialog: root fields id/status/total all checked, a "customer" nested object with "Save as its own Resource →" and "Leave opaque" choices, and "tags" listed under "Included as plain fields"](images/endpoints-and-contract/16-extract-resource-dialog.png)

A response shaped `{ "data": [ … ] }` (a list inside a `data` key) is read through the wrapper: the dialog shows the list items' fields directly, creates one Resource for the item and links the endpoint as a **List** inside `data`. A Laravel paginator body (`data` plus `links` and `meta`) is read the same way: the dialog shows a **Paginated** marker beside the name, creates one Resource for the item and links the endpoint as **Paginated**. If **Create** is disabled, hover it to read why.

Click **Save as its own Resource →** on `customer` to pull it out as its own linked Resource (name it, e.g.,
"Customer") instead of leaving it as an untyped blob. This is undoable right there in the dialog:

![The same dialog after extracting customer: it now shows "→ Customer" with an Undo link, and the bottom preview line reads "Will create "Get Order" — 5 fields: id, status, total, customer, tags"](images/endpoints-and-contract/17-extract-resource-nested-extracted.png)

Click **Create**. The root Resource is created and auto-linked to the endpoint, the endpoint's summary
bar immediately shows the link plus a fresh drift check, and — since the `tags` array was left
alone — it stays on the Resource as a plain, untyped field rather than vanishing:

![The endpoint's summary bar reading "Response Resource: Get Order · 5 fields" next to a green "Response matches contract" indicator](images/endpoints-and-contract/18-linked-resource-matches.png)

<details>
<summary>⚙ Technical note</summary>

"Leave opaque" (used automatically here for `tags`, since it's an array of plain strings, not
objects) keeps the branch as a plain field on the resource — typed only as `array`/`object`, with no
linked shape — rather than dropping it. A branch with its *own* nested branches can't be extracted
until everything inside it is itself resolved (extracted or left opaque) first — a bottom-up ordering
requirement, since a parent Resource can only reference a child Resource that already exists.
</details>

### Drift checking

Open the **Validation** tab on a response to see a full field-by-field checklist against the linked
Resource — including nested fields like `customer.name`, checked recursively:

![The Validation tab: a green "No contract violations" banner and an "Expected fields" checklist starting with id, status, total, customer, customer.id and customer.name, all marked Present](images/endpoints-and-contract/19-validation-tab-matches.png)

Back on the Contract tab, the linked Resource's own field list renders inline, and any field linked to
another Resource (like `customer` → Customer) expands in place to show that Resource's own shape:

![The Get Order endpoint's Contract tab: the Request body section noting GET requests usually don't carry a body, and the Response section linked to the "Get Order" Resource, its field table showing the "customer" row typed as the Customer Resource with a chevron before its name that toggles the Customer shape](images/endpoints-and-contract/20-contract-tab-linked-resource.png)

![The same table with the customer row expanded, showing its nested id/name/email fields indented in the name column while their types stay aligned with the rows above](images/endpoints-and-contract/21-nested-shape-expanded.png)

(These two pictures were taken later in the walkthrough, so they already show the `currency` field that
§6 adds; at this point the Resource has five fields.)

Now add a field the live response doesn't actually have (`trackingNumber`, marked required) and
re-send. Drift is caught immediately, both in the summary bar and the Validation tab:

![The endpoint's summary bar now reading "Drift detected: 1 field" next to a warning icon](images/endpoints-and-contract/23-drift-detected-banner.png)

![The Validation tab now opening with a "1 Drift violation" box listing trackingNumber as "Missing Required", above the Expected fields checklist where every other field still reads Present](images/endpoints-and-contract/24-validation-drift-checklist.png)

<details>
<summary>⚙ Technical note</summary>

Neither this live-response check nor the Example-staleness check below ever blocks or auto-fixes
anything — both are purely informational. A response whose root is a JSON array (a typical list
endpoint) is checked the same way, element-by-element; only a genuinely non-JSON or primitive body is
reported as "not an object" without a field-by-field comparison.
</details>

### Resource inheritance and field collisions

A Resource can `extend` one parent Resource to share its fields. Create a new Resource ("Guest") with
its **Parent resource** set to "Customer" — the field manager shows an **Inherited from Customer**
section listing every field the parent contributes:

Now add an *own* field to Guest that happens to share a name with an inherited one (`name`). Both
sides flag the collision — Guest's own table marks its field as shadowing, and the inherited table
marks the parent's version as overridden:

![The Guest resource's field manager: the Own Fields table shows "name" with a small icon reading "name shadows an inherited field", and the Inherited from Customer table shows its own "name" row marked "name is overridden by this resource's own field"](images/endpoints-and-contract/22-inheritance-collision.png)

<details>
<summary>⚙ Technical note</summary>

The resource's own field always wins over the inherited one when both share a name — the icons are a
heads-up about the shadowing, not a validation error. Inheritance in this system is single-level: a
Resource can extend one parent, but that parent can't itself have a parent (no chains), which is why
the parent picker only ever offers Resources that don't already have a parent of their own.
</details>

---

## 6. Examples: capturing a documented snapshot

After a successful send, **Save as Example** stores a documented request/response pair:

![The "Save as Example" dialog with a name field, "Happy Path" typed in](images/endpoints-and-contract/25-save-as-example-dialog.png)

It shows up in the **Examples** tab, replayable any time. Hover the row to reveal its actions —
**Open** opens it in a new tab of its own, so the endpoint's own tab is left untouched:

![The Examples tab listing "Happy Path" — method GET, timestamp, status 200 — with its hover actions shown: Open, Edit and Delete](images/endpoints-and-contract/26-examples-list.png)

Postboy snapshots the linked DTO/Resource's field list at the exact moment you save an Example. Add a
field to the Resource afterward (`currency`), and the Example is flagged as stale — a heads-up, not a
blocker, since the example still works exactly as before:

![The same Examples list, now showing a "Contract changed" badge on the Happy Path row](images/endpoints-and-contract/27-example-stale-flag.png)

Expanding the row repeats the same explanation in a banner, right above the example's captured request
and response:

![The expanded example: a banner reading "Contract has changed since this was captured: resource.currency (added)", followed by the captured GET request (headers, no body) and a Response Preview showing the original 200 response body in the Readable view (ID, Tags as chips, Total, Status, and a nested Customer section) with a Readable | JSON toggle](images/endpoints-and-contract/28-example-stale-expanded.png)

<details>
<summary>⚙ Technical note</summary>

This is a genuinely different question from live-response drift (§5 above). Live drift asks "does the
*real API*, right now, still match what I documented." Example staleness asks "has the *documented
contract itself* moved since I captured this specific snapshot" — comparing the Example's frozen field
list against the current one, field-by-field (added/removed/retyped), independent of whether the
Example's saved response body is still accurate.
</details>
