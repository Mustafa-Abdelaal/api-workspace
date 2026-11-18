# Project Settings — User Guide

Everything you build in Postboy — endpoints, workflows, saved examples — lives inside a **Project**. Think of a Project as a workspace-within-the-workspace: one team, one API, one set of settings everyone on that team shares.

This guide covers the six Project Settings tabs (**Overview**, **Auth**, **Headers**, **Members**, **Integrations**, **Contract Health**), plus Environments & Variables, which live in their own panel but are really an extension of project settings.

**Opening Project Settings.** Click the gear icon on the project's row in the sidebar. On the selected project the gear is always shown; on the other projects it appears when you hover or focus the row. You can also get there from a request: an endpoint whose Auth is **Inherit from Project** says so on its Auth tab, naming the project's default type (for example **Bearer Token**), with a **Project Settings → Auth** link, and its Headers tab has a line under the inherited rows linking to **Project Settings → Headers** (and to **Auth** when the Authorization row is inherited).

**Saving.** These saves confirm themselves with a short message in the corner: **Auth for "Default" saved** and **Login automation for "Default" saved** (named after the login you saved), **Project settings saved** (Overview), **Header "X-Api-Key" added** or **saved**, a member's role change (**Sam Rivera is now QA**), and **Base URL saved** when you change it from the Variables panel. If a save fails, the message says why instead, for example a header whose value is empty or whose name repeats another one; a header edit the server refused shows its saved value again.

> Prefer pictures? [Project Management — A Visual Walkthrough](visual-guide-project-management.md) covers project creation, every tab except Integrations (§8 below), and the Environments & Variables panel with actual screenshots.

---

## 1. Creating a project

From the sidebar, click **+ New project** (or `Alt+Shift+N` / `⌥⇧N`). Give it a name — that's the only required field. When two or more projects in your sidebar share a name, each of those rows shows a small grey hint after the name: the project's description (cut at 24 characters) or, when a description is missing or two of them match, the date and time it was created. Screen readers hear the same hint in the row's button names, and the tooltip reads "name — hint". A project with a unique name shows no hint.

The moment a project exists, three things are already true, for free:

- **You're the Owner.** The person who creates a project is permanently its owner (more on what that means in [§5](#5-members--roles)).
- **You have two starter Environments** (Development and Production, both inactive by default). So you can immediately start saving `{{variables}}` without a setup step.
- **You have some starter default headers.** Common headers get pre-seeded so you're not starting from a totally blank slate.

### Deleting a project

Only the Owner can delete a project. Hover its row in the sidebar and click the trash icon. A dialog lists what is deleted with it: how many endpoints (with their examples and history), folders, Resources, Workflows (with their runs) and environments (with their variables) it has, and how many other members lose access. If the project has a Source Sync connection ([§8](#8-integrations-tab--let-your-backend-push-its-api-contract)), the dialog says so: its token stops working, so the backend's pushes will fail. The project's settings and variables go too. **Delete project** is enabled once the counts have loaded. There is no undo. If the delete fails, the dialog stays open with the error so you can try again or cancel.

---

## 2. Overview tab — name, description, Base URL

The Overview tab holds the basics: **Name**, **Description** (shown with markdown formatted: `**bold**`, `` `code` `` and `[links](https://…)`; editing it shows the raw text), and **Base URL**, plus **Export** below them, and the **Remove string from all endpoints** bulk-edit tool in a closed **Maintenance** group at the bottom. There's no Environments tab: a line under the Base URL says environments and their variables live in the **Variables panel**, and clicking it opens that panel on its Project tab.

### Base URL is one value, editable from two places

A project has exactly one Base URL. It's edited here in Project Settings' Overview tab — and, as a convenience shortcut, also from the pinned **Base URL** field at the top of the Variables panel's Project tab. Both edit the exact same field; there's no separate "project variable" or per-environment override sitting behind either one, and changing it in one place is instantly reflected in the other.

`baseUrl` is a reserved name for exactly this reason: at Project or Environment scope, it always means the project's own Base URL field, never a second, independently stored value. If you extract a response value (or use **Use as variable**) into a Project- or Environment-scoped variable with key `baseUrl`, it updates this Base URL field directly instead of creating a competing value.

Base URL accepts `{{variable}}` references like any other field — it's the same variable-highlighting input you'll see everywhere else in the app. A `{{baseUrl}}` placeholder inside it can still be filled by a **Global** variable or a **session override** (typed directly into the URL bar's Base URL chip, cleared on reload) — those are the only two things that can still override or template it. A different host per environment comes from a variable of another name in the Base URL, such as `{{apiHost}}`, that each environment sets: a Postman import with environment files sets it up (see [Endpoints](endpoints.md)), and so does a Source Sync push (see Integrations below).

If you leave it empty, requests are built from a bare path with no host — you'll see this reflected as an empty prefix in the URL bar. The amber **No base URL** chip's popover is a **Base URL** field with **Save** (it saves here, for this project and every environment), so you can type one without leaving the endpoint; once one is set, the chip's **Edit in Project Settings** link opens this tab with the cursor already in the Base URL field.

> On this tab only the project **Owner** can edit Name, Description, and Base URL; everyone else sees a read-only view. Renaming a project from the sidebar is the Owner's too. Members with edit rights (Owner and Backend by default) can also change the Base URL from the Variables panel.

### Export as a Postman collection

Below the Base URL on the Overview tab, **Export Postman collection** downloads the project as `<project name>.postman_collection.json`, a Postman Collection v2.1 file, plus one `<environment name>.postman_environment.json` per environment — one download per file, so your browser may ask to allow several downloads and the desktop app may ask where to save each file. Import them together in Postman — or in Postboy's own **Import Postman / OpenAPI**, which brings the environments back by name — and the requests run against whichever environment you select. An info icon beside **Export** explains what goes in, and **What is included?** below the checkboxes gives the full list; your personal overrides never go in. Every member can export, not just those with edit rights; the files contain nothing they can't already see. Your own private `local` environment is never exported.

The same export is also reachable from the top bar: the **Import** menu → **Export to Postman** (or **Export to Postman** in Search everywhere). It exports the selected project with the same files and the Settings defaults (no variable values, no credentials). The **Include values** and **Include credentials** checkboxes stay on this Overview tab.

The file holds:

- the folder tree, nested as it is in the sidebar;
- every endpoint's method, path, Path Params, Query Params (disabled ones stay disabled), headers, body, auth and description. When the project has a Base URL, paths are written as `{{baseUrl}}/users`, with the Base URL as a `baseUrl` collection variable, so the collection works in Postman as-is (with no Base URL, paths are written exactly as they are);
- each endpoint's examples, as Postman saved responses, with their response headers and a text body as written;
- the Project Default Auth as the collection's auth. An endpoint on "Inherit from Project" inherits it in Postman too, and one on "No Auth" opts out the same way;
- the project's variables, as collection variables: project variables first, then the name of every environment variable that no project variable already covers — so a collection imported into Postboy (whose variables land in the environments) exports them again;
- the project's description, as the collection's description, which an import into a new project brings back as its Description.

Each environment file holds that environment's variables. A Base URL such as `{{apiHost}}` goes out as it is, so each environment file's `apiHost` decides where its requests go. Because the Base URL is always included, so is the value of a variable it names, such as `apiHost`, even with the box below unticked (unless its name looks like a credential). Any `user:password@` in such a host is left out unless you include credentials.

Values are left out (exported empty) unless you tick **Include values** first — it's off every time the tab opens. With it ticked, each environment file gets that environment's values, and a variable with the same value in every environment also gets that value in the collection. A variable switched to Secret, or never switched and with a name that looks like a credential (it contains `token`, `secret`, `password`, `passwd`, `auth`, `key` or `credential`), still goes out empty unless you also tick **Include credentials** (switchable on only once values are on). With both ticked, a project variable's value goes in the collection; an environment variable of that kind never does, since its value is per environment. In the environment files, such a variable is always marked **secret**, so Postman masks it, and an import into Postboy saves its value as the importer's own override rather than a value the whole team reads. The Base URL is always included. A token, password or OAuth 2.0 client secret typed directly into an endpoint's or the project's auth settings, rather than referenced as a `{{variable}}`, is part of the auth config, and it follows the same two switches: a Bearer token, a custom-scheme token (`Token …`), a Basic password or an OAuth 2.0 client secret is written empty unless **Include values** and **Include credentials** are both ticked. A `{{variable}}` reference is always kept. The **What is included?** list in the export tab says so too.

Some things come out slightly differently from how they look in Postboy. A **Form** body is exported as a raw JSON body, because that is what Send actually sends; importing the file back therefore gives you the same values in **Form** mode, each row keeping its type. A request the Postman import brought in from a **form-data** body (an x-www-form-urlencoded body with a `Content-Type: multipart/form-data` header turned off, which the import adds when the request had none) goes back out as form-data, so Postman sends it the way it did before. A body saved on a GET or DELETE isn't exported, since Send never sends one.

---

## 3. Auth tab — areas and logins

This tab sets up how your project logs in to the API you're testing: **areas**, and each area's **logins**.

### Areas and logins

- An **area** is a set of folders and endpoints that log in the same way. A multi-tenant API might have a *Tenant API* area (Orders, Catalog, Cart) and a *Landlord API* area (Tenants, Billing).
- Every project has one area called **Everything else**. It covers every endpoint no other area covers, so it has no folders or endpoints of its own, and it can't be deleted.
- Each area has one or more **logins**, such as *Seller*, *Buyer* and *Admin*. A login is two things: what it sends (its auth, below in 3a) and, optionally, how it gets a token (its Login Token Automation, 3b).
- A login is set up once for every environment and everyone on the project. What differs between environments, such as each environment's account and password, goes in `{{variables}}`.

The tab keeps its wording short: next to **Areas and logins** at the top, an **(i)** icon holds the explanation of areas, logins and what Inherit from Project sends (hover or focus it). Each area is a card showing what it **Covers** and its **Logins**. Click a login to open its auth and its automation; each has its own **Save**. A project that has only its one *Default* login opens it straight away. Inside a login, **Log in automatically** (Login Token Automation, 3b) is a closed section: its row shows the login endpoint it uses (for example `POST /login`) or **Off**, and clicking it opens the form. It opens by itself when sync deleted its login endpoint, so that warning is never hidden.

Members with edit rights can:

- **Add area**, name it, then pick what it covers with **Choose folders and endpoints…**. The picker is the same folder tree as **Reassign endpoint auth…**, opened with the endpoints the area covers already ticked. A folder whose every endpoint you tick is saved as the folder, so endpoints added to it later, by you or by a sync push, are in the area too; other ticked endpoints are saved one by one. A small muted label beside a folder or endpoint names the other area that covers it today, and reads *from …* once you tick it (an endpoint inside a labelled folder gets none unless it has an area of its own), so ticking it can't move it out of that area unseen. Ticking something another area covers moves it here, and what you untick goes back to the area of the folder above it, or to *Everything else*. Your local-only endpoints aren't listed, because areas are shared. A folder with no endpoints yet can't be ticked. Until the project's folders and endpoints have loaded, the card says so and the button waits.
- **Add login** to an area. A new login starts like the area's first one (its auth type, login endpoint, token path and field names, but no username or password) and opens with focus on its Auth Type. A Bearer login's Token starts as a reference to its own token variable (such as `{{token_seller}}`), so it never sends another login's token; picking Bearer on a login with an empty Token fills it the same way.
- Rename (pencil) any area or login, and delete (bin) one after confirming; *Everything else* can't be deleted, nor can its last login: it is what endpoints send. Deleting an area sends its folders and endpoints back to *Everything else* (or to the area of a folder above them). Deleting the login marked **In use** while its area has others says which one its endpoints will send for you instead. Deleting a login (or an area, which deletes its logins) also says that Workflow steps set to **Run as** it go back to the active login; the login's dialog counts them (*2 Workflow steps set to Run as "Seller" go back to the active login*, or *No Workflow step is set to Run as …*), checking the current count each time it opens.

Collapsing a login, or its **Log in automatically** section, keeps what you typed and haven't saved yet; saving one part (auth or automation) or renaming the login doesn't clear the other.

Members who can't edit see the same cards read-only under a lock marked **View only**; hovering or focusing it says what they can still do.

**What an endpoint sends.** An endpoint set to **Inherit from Project** sends your **active login** in the area that covers it: the endpoint's own area, else the area of the nearest folder above it, else *Everything else*. A Workflow step and a step's own **Send** resolve **Inherit** the same way; a custom-URL step uses *Everything else*. An endpoint with its own auth, or **No Auth**, still sends that. Your active login in an area is its first login until you pick another from the login switcher (top bar, beside the environment picker; shown once the project has more than one login): it shows your active login in the area of the open endpoint (a scratchpad's is *Everything else*; on other tabs, the first area with several logins) with a dot for its status, or a warning icon when its last login failed, and its menu lists every area's logins, each with a dot for its status in the active environment (green logged in, grey not logged in, a red alert icon for failed; hovering names the status; the menu is named at the top: *Status in Staging*; a failed login shows why under its name, and any login attempt counts, Send's too). Each area's logins sit under the area's name when there is more than one area, with no heading for a single area, and the stock *Everything else* reads *All endpoints* in this menu (a name you chose is shown as it is), **Log in again as …** on each area's active login (for every member, edit rights or not) and **Manage logins…**. Picking a login whose token is empty logs it in first; if that fails you stay on the login you had and a message says why (the status and the login response's message). Switching is yours alone: teammates keep their own. `Alt+Shift+L` cycles the shown area's logins, and the command palette's **Switch login** lists them all. On an endpoint's **Auth** tab, the *Inherits Landlord API · Admin* name is a small menu of that area's logins with the same status dots and **Log in again**, so you can switch where you read which login the request sends; it behaves like the top-bar switcher (logs in first, stays on the previous login if that fails). When an area has more than one login, the one you're on is marked **In use**. An area with no login yet sends your login in *Everything else* on its endpoints, as they did before the area existed, and its card says so.

Every login logs itself in and keeps its own token, saved in **your own override** of its token variable for the active environment, whatever your rights: your logins never change what teammates send. A shared value of that variable (for example the `{{token}}` an editor's login used to write for everyone) stays underneath as a fallback until you log in. An endpoint's **Auth** tab names what it inherits once the project has more than one login: *Inherits Landlord API · Admin (Bearer Token)*.

### 3a. A login's auth (formerly Project Default Auth)

This is a *template* that individual Endpoints can opt into. When you're building an Endpoint and its own Auth is set to **"Inherit from Project,"** it uses the auth of your active login in its area instead of repeating the same token on every endpoint.

Pick one of five types:

| Type | What you fill in |
|---|---|
| **No Auth** | Nothing. |
| **Bearer Token** | A single token field — type a literal string, or a `{{variable}}` reference like `{{token}}`. |
| **Basic Auth** | Username + Password, each accepting a literal value or a `{{variable}}`. |
| **API Key** | Which variable holds the key (defaults to `api_key`), and which header to send it in (defaults to `X-API-Key`). The key field accepts either a bare variable name (`api_key`) or a `{{variable}}` reference — including one picked from its own autocomplete. |
| **OAuth 2.0** | A Client Credentials grant, where Postboy fetches the access token for you, or an Authorization Code (PKCE) grant, where you sign in with the provider. See below. |

Every endpoint already defaults to "Inherit from Project" the moment it's created — imported endpoints too — so the Default login (or, once you add areas, the login of each endpoint's area) is usually already what most of your endpoints resolve to for free. For the rest (existing endpoints set to something else, or a batch you want to consolidate after the fact), **Reassign endpoint auth…** on this tab (with an **(i)** beside it saying what it does) opens a picker listing every endpoint and folder in the project, everything selected by default — uncheck the ones you want left alone (a login endpoint that genuinely needs its own credentials, say) — and applies your chosen auth type/config to every endpoint you leave checked, in one batch.

#### OAuth 2.0

Pick a **Grant Type** first:

- **Client Credentials** — for APIs that hand out tokens to a registered client, with no user involved (server-to-server).
- **Authorization Code (PKCE)** — for APIs that act on behalf of a person: you sign in with the provider, and the token is issued for you. See [Authorization Code](#authorization-code-pkce) below.

Both grants share these fields:

- **Token URL** — the provider's token endpoint. `{{variables}}` work here.
- **Client ID** and **Client Secret** — a literal value or a `{{variable}}`. A literal secret is stored in the project, where every member can read it, so the editor warns you. Put it in a variable instead (your own override keeps it to you). A literal secret stays hidden behind the eye icon until you reveal it.
- **Client Authentication** — how the client proves who it is at the token endpoint: **Basic Auth header** (the default) or **In request body**. Your provider's docs say which one it expects.
- **Scope** — optional, space-separated.
- **Token Variable** — the variable the access token is saved to. Left empty, the Default login uses `oauth2_access_token` and any other login its own token variable (such as `token_seller`), so two logins never share a token; the field shows which.
- **Header Prefix** — what goes before the token in the `Authorization` header (default `Bearer`).

With Client Credentials you don't have to fetch a token yourself. When you Send and there's no token yet, Postboy fetches one first, then sends your request with it. If the API answers `401`, Postboy assumes the token expired, fetches a new one and retries once. **Stop** cancels a token fetch still in progress, and nothing is sent or saved. (Authorization Code works differently: you sign in, and a `401` isn't retried; see [below](#authorization-code-pkce).) **Get new token** and **Clear token** under **Access Token** fetch or delete the token by hand, for either grant.

The token is saved to **your own override** of the token variable in this project, for the active environment only (a token from Staging is never sent to Production), so it shows up in your Variables panel and survives a reload. Teammates never see it or send with it; each person fetches their own. The token request goes out from your browser like any other request, and it's recorded in the endpoint's History as a **Token request** row with its secrets masked (a login's **Get new token** in Project Settings goes to your private local journal instead). Turning the Base URL chip off for a request turns OAuth 2.0 off for it too, like every other auth type.

The same fields appear on an endpoint's own **Auth** tab, for an endpoint that doesn't inherit.

##### Authorization Code (PKCE)

This grant adds two things:

- **Auth URL** — the provider's authorize (sign-in) page. `{{variables}}` work here.
- **Callback URL** — read-only, with a copy button. Register it with your provider as an allowed redirect URI. The web app uses `<the app's address>/oauth2/callback`; the desktop app uses `http://127.0.0.1/oauth2/callback`. If your team uses both, register both.

The **Client Secret** is optional here: a public client (a single-page or mobile app registration) has none, and PKCE protects the exchange instead. Postboy always uses PKCE (S256).

When you Send and there's no token yet, Postboy opens the provider's sign-in: a popup in the web app, a separate sign-in window in the desktop app. Sign in there. The popup closes itself, Postboy exchanges the code for a token, stores it in your own override and sends your request. While it waits, the Response pane says so. In the web app it has a **Cancel sign-in** button, because the browser can't always tell that you closed the popup; on desktop, closing the sign-in window cancels. A cancelled sign-in sends nothing, and the Response pane says why. If your browser blocks the popup, allow popups for Postboy and try again. An unfinished sign-in gives up after 10 minutes.

Unlike Client Credentials, a `401` isn't retried automatically, because that would pop up a sign-in in the middle of a Send. The `401` is shown as it came back, with **Get new token** next to it in the Response pane's one-row header (an icon only in a narrow pane, its name in the tooltip): sign in again, then Send. If the request went out with no auth at all, the row also shows an amber key, **Add auth**, that opens the request's Auth tab (a hand-written Authorization header counts as auth, so it offers nothing then). The desktop sign-in window keeps the provider's cookies between sign-ins (separately from Postboy's own session), so signing in again is often a single click.

### 3b. Login Token Automation — "log into the API you're testing"

This is unrelated to logging into Postboy itself. It's a convenience for APIs that require you to log in and get back a session token before you can call anything else. Each login has its own, under its auth, in the closed **Log in automatically** section (click it to open; its **(i)** icon says what it does).

Set it up once for the whole project: every environment uses the same login setup, and you can edit it with no environment active (only **Refresh Token** needs one). What differs between environments (each one's account, password or host) goes in `{{variables}}`: write `{{login_username}}` as the Username, say, and give that variable a different value in each environment. (Before logins moved to one setup, each environment had its own. The move kept the login endpoint and token path most of your shared environments used, and turned a username or password that differed between environments, or that not every environment had, into an environment variable, `login_username` or `login_password`, set to each environment's old value only in the environments that had automation, so each still logs in with its own account. A member's private local environment kept its own values as variables there and didn't change the shared setup.)

1. Pick one of your project's own saved, shared **Endpoints** as the **Login endpoint** (your local-only endpoints aren't listed: the setup is shared with everyone on the project) (e.g. your API's `/login` route). The picker is a search box: type part of the method, path or name (e.g. `login`) and choose from the matches (best match first), each listed as method + path with its name underneath, and its folder path when it sits in a folder. The **×** next to it clears the choice.
2. Type a Username and Password (independent of whatever body that endpoint normally sends — these are built fresh, just for this). Each has its own small field-name box next to it (defaulting to `username`/`password`) — that's the JSON key the value is actually sent under, so a login endpoint expecting `email`, `name`, or `identifier` instead of `username` still works; just rename the box. The **(i)** next to **Username** says so.
3. Give a **Token path** — where in the JSON response the token lives (e.g. `data.access_token`; `$.data.access_token` and bracket indices like `items[0].token` work too).
4. Optionally rename the **Token variable**, the variable the token gets saved into (the **(i)** next to it says how to reference it). The Default login's is `token` — the same name Bearer auth looks for when an endpoint has no token of its own, so the two features line up out of the box. Every login has its own: a new login gets one made from its name, such as `token_seller`, and two logins can't share one. A Bearer login with an empty Token sends its own token variable, never another login's. This is a variable *name*; if you pick it from the autocomplete and it comes out as `{{token}}`, Postboy saves the bare name. Clearing the field keeps the name it had.

The **(i)** beside **Log in automatically** says what it does (nothing else on the tab does): when its area sends this login, it logs in for you before a request or Workflow run that needs the token while it's empty, and again after a 401 (a Workflow run offers **Refresh token** instead), and the token goes to your own override of that variable for the active environment. Click **Refresh Token** (on any login, with an environment active), and Postboy fires that login's request for you, pulls the token out of the response, and writes it into your own override of the login's token variable, for the active environment only; a toast confirms it, naming the variable and the environment ("Logged in. Your own {{token_seller}} for Staging has a new token (only you use it)."), and a failure shows its reason under the form, and with no environment active **Refresh Token** is disabled and an **(i)** beside it asks you to pick one — so any request referencing that variable immediately picks up the fresh value. The token always goes to your override, never the shared environment variable: one person's login, or role, never changes what teammates send, and a Staging token never reaches Production. Handy for OAuth-protected or session-token-protected APIs where tokens expire and you don't want to copy-paste a new one by hand every time.

**If sync deletes the login endpoint.** When a push from your backend deletes the endpoint chosen as the Login Endpoint (see *What a push does* under Integrations), automation switches off and the section says "Its login endpoint `POST /auth/login` was deleted by sync. Pick another." Pick another endpoint and save to switch it back on; members who can't edit the project see the same warning in the read-only summary.

You don't always have to click it yourself, either: sending a request from the single-request Run view that carries this login's token (through its auth, a header, the URL or the body), while its token variable is empty or doesn't exist yet, triggers the same login flow automatically first (if that login fails, nothing is sent and the Response pane says why, with the login response's status and message). The login endpoint itself never triggers it, so you can always send it by hand to see why a login fails. A Workflow run does the same, once per login its steps send, before any thread fires (see the Workflows guide); it never retries a `401`, and offers **Refresh token** instead. And if a request comes back `401` while its area's login has Login Token Automation, Run does one automatic refresh-and-retry before showing you the error — so a token that's merely expired usually recovers on its own without you noticing.

> Areas, logins and both Auth features are editable only by members with edit rights — the **Owner** and **Backend** members by default. Everyone else sees a read-only summary, and the server enforces it for both: a member without edit rights can't change either one, no matter how they try. See the [technical guide](../technical/project-management.md#roles-whats-genuinely-enforced-precisely) for the exact detail.

---

## 4. Headers tab — defaults for every request

Anything listed here gets automatically attached to every request sent under this project — before your per-request headers are applied. If a request sets its own header with the same name, yours wins (case doesn't matter: `Content-Type` and `content-type` are treated as the same header).

Header values support `{{variable}}` too, just like everything else.

To add one, type its key and value in the empty row at the bottom and click **Add header** (or press Enter in the value field); it stays disabled until both are filled. Editing an existing row saves when you leave the field. Both confirm with a short message.

---

## 5. Members & Roles

### Adding someone

> Prefer pictures? [Getting Started — A Visual Walkthrough](visual-guide-getting-started.md#3-getting-invited-to-a-project) covers this section with actual screenshots, including what a provisioned invite looks like from the new member's side.

Open the **Members** tab and start typing a name or email in the invite box. Two things can happen:

```mermaid
flowchart TD
    A["Type a name or email"] --> B{"Found an existing account?"}
    B -- "Yes" --> C["Pick them from the list, choose a role, click Add"]
    B -- "No, but it looks like an email" --> D["Type a display name and provision a new account"]
    C --> E["They appear in the Members list immediately"]
    D --> F["A brand-new account is created,\nwith a generated temporary password"]
    F --> G["They appear under 'Pending — not yet signed in'"]
```

- **They already have a Postboy account** — pick them from the search results, choose a role, click Add. Done. No role is picked for you (the box reads **Pick a role**), so **Add** stays disabled until you choose one (a line under the box says **Pick a role to add them.**); this keeps a quick click from giving someone Backend's edit rights by accident. After each add the role box is empty again.
- **They don't have an account yet** — if what you typed looks like an email and nobody matches, Postboy offers to provision a brand-new account for them right there. You give a display name and pick a role, and a fresh account is created with a randomly generated temporary password.

### Handing off a temporary password

For anyone you've provisioned this way, the Members list shows them under **"Pending — not yet signed in."** As the project owner, you can reveal (and copy) their temporary password — masked by default, with an eye icon to show it. Postboy also emails them the temporary password along with a **Sign in** link, if your server has email set up. The reveal and copy stay available either way, so if the email doesn't arrive you can still hand the password over however you normally would (Slack, in person, whatever your team uses).

The first time they log in with it, Postboy forces them through a **"Set your password"** screen before letting them into the rest of the app — they confirm the temp password, choose a real one, and they're in.

If you cancel a pending invite before they've ever logged in, the whole placeholder account is cleaned up automatically — nothing orphaned sitting around.

### Roles

| Role | Color | What it's for |
|---|---|---|
| **Owner** | Yellow | The project's creator. Exactly one per project, permanent — ownership can't be transferred or reassigned. Only the Owner can add/remove members, change roles, or delete the project. |
| **Backend** | Blue | Has edit rights by default: can create and edit Endpoints, Folders, Resources/Fields/DTOs, Environments & their variables, and the Auth/Headers settings — in addition to everything Frontend/QA can do. |
| **Frontend** | Purple | No edit rights by default: can view everything, and freely use Workflows and save Examples, but can't create or edit Endpoints, Folders, Resources, Environments, or project settings. |
| **QA** | Green | Same access as Frontend. |

The **Members** tab shows a **Roles** info icon at the top; hover or focus it to see what each role can do.

### Granting or revoking edit rights

The role sets a member's *default*; the Owner can change it per member with the **Can edit** checkbox on each row of the Members tab — tick it to let a QA or Frontend member edit, or untick it to make a Backend member read-only. A member whose edit right differs from their role's default is marked **custom**. Edit rights cover exactly the Backend column above; they never let a member manage members, rename the project or delete it. The Owner's own row is always checked and can't be changed, and only the Owner sees the checkboxes as editable — everyone else sees who can edit, read-only.

Changing a member's role keeps a **custom** edit right, and drops the **custom** mark once the new role's default matches it: a QA member granted edit who is then made Backend simply has Backend's default. A member without a custom edit right takes the new role's default — making a Backend member QA removes their edit rights.

> **Be aware:** Owner-vs-everyone-else and edit rights are both genuinely locked down on the server, not just hidden buttons — members without edit rights really can't create or edit most project content, even by going around the interface. The one place this is looser than you might expect: Workflows and saved Examples currently have **no role restriction at all** — any member, any role, can create and run a Workflow or save an Example. A member without edit rights still can't change shared variables from a Workflow: values its extraction rules save go to that member's own overrides instead.

---

## 6. Environments & Variables

Open the **Variables panel** (braces icon in the top bar, or `Cmd/Ctrl+Shift+V` when the cursor is not in a text field; inside one it pastes as plain text, as usual) to manage this. Switch which environment is active from the dropdown in the top bar, or cycle through them with `Cmd/Ctrl+Shift+E`. An environment whose name says it's production — the word `prod`, `production` or `live` (e.g. **Production**, **prod-eu**, **prod2**, **EUProd**, **EU Live**, but not **product-catalog** or **pre-prod**) — gets a red dot and a **PROD** tag in that dropdown and its list, so it can't be mistaken for Staging before you hit Send. With one of them active, Postboy asks you to confirm before a Send of any method but GET, HEAD or OPTIONS (the Send button, `Cmd/Ctrl+Enter`, the Scratchpad or a Workflow step's own **Send**) and before any Workflow Run (the Run button, the Run shortcut or **Re-run failed step(s)**). You're asked once per login: after you confirm, Send and Run go straight through until you log out, log in again or reload the page. Reads never ask. Environments belong to the project and everyone on it sees the same ones, but the active one is yours alone: switching never changes a teammate's active environment, and theirs never changes yours. Postboy remembers the one you last picked in each project, so another browser or the desktop app you sign in to starts on it — and if you haven't picked one yet, it starts you on the first environment that isn't production-like (a **PROD**-tagged one, or your private `local`, is never chosen for you), with a note saying so. **No Environment** still keeps it off for you on that browser. Whatever runs against "the active environment" (Send, variable resolution, Workflows, Login Token Automation, the production confirmation and the environment badges on synced endpoints) uses yours. To use your own value instead of a shared one, create a personal override — hover any `{{variable}}` and type your value, or add it in the Variables panel's Global tab: it applies only to you, in the active environment or in all of them. The braces icon itself badges with a count whenever the endpoint tab you're currently on still has an unresolved `{{variable}}` in its URL, body, or headers — a quick signal to check before you hit Send.

There are five layers a `{{variable}}` can come from, and when the same name exists in more than one, the most specific one wins:

```mermaid
flowchart LR
    S["Session\n(this tab, right now)"] --> O["Your overrides\n(you only, this project)"]
    O --> E["Active Environment\n(Local / Staging / ...)"]
    E --> P["Project\n(shared by every environment)"]
    P --> G["Global\n(you only, every project)"]
    style S fill:#fde68a
    style O fill:#fbcfe8
    style E fill:#bfdbfe
    style P fill:#bbf7d0
    style G fill:#e5e7eb
```

| Scope | Where it lives | Good for |
|---|---|---|
| **Session** | This browser tab only, cleared when you close it | A value typed into a variable's hover field while no project is selected (Scratchpad) |
| **Your overrides** | Your own account, per project and optionally per environment — only you can see or use them | Swapping a shared value for your own, e.g. logging in as yourself instead of the team's shared test user (see below) |
| **Environment** | Server-side, tied to whichever environment is active, shared with the team | Things that differ per stage — per-stage tokens, feature flags. `baseUrl` is reserved here — it's the project's own Base URL field (see §2), not a per-environment value. An environment value left empty uses the project variable of the same name, when there is one. |
| **Project** | Server-side, shared across every environment in the project | Things that don't change between Local/Staging/Production but are specific to this API |
| **Global** | Your own account — only you can see or use them | Personal defaults you want everywhere, in every project |

On the **Global** tab a lock and **Only you** say the same thing in two words; hover them for the detail (private to your account, synced between the web and desktop apps, teammates never see it).

**Environment rows (Project tab).** Click an environment's row to open it. Its name is plain text: rename it by double-clicking the name, pressing `F2` on the row, or choosing **Rename** in the row's **…** menu (members with edit rights only; a private `local` environment keeps its name). **Delete** is in the same **…** menu (it still asks you to confirm); members who can't edit have no menu. The select circle has a tooltip, the selected environment says **active**, and a production-like name shows **PROD**.

Global variables and your overrides are stored on your account, not in the browser: they follow you between the web app and the desktop app, survive logging out, and are never visible to anyone else on the project — whatever their role. (Globals from before this change, which lived only in one browser, are copied into your account automatically the first time you open the workspace in that browser.)

Practical example: set a global default like `timeout = 30`, then override it to `timeout = 5` in just your Local environment for faster iteration — no need to touch or delete the global one.

### Project variables (shared by every environment)

At the top of the **Project** tab, under the Base URL row, the **Project variables** list shows variables that have a single value shared across every environment in the project. Members with edit rights can add, rename, edit and remove these variables in place. Removing one shows a toast, **Removed "name"**, with an **Undo** button that re-creates it with the same value and Secret switch (until then, every environment that used it resolves to empty). An environment that sets its own value for the same key uses that instead — the environment value takes precedence; an environment value left empty uses the project value. Members without edit rights see the list read-only. A variable switched to Secret is masked with a reveal toggle; see the **Secret switch** paragraph below for how a variable becomes secret.

Expand an environment and it lists **every** project variable it doesn't set, so you can see and change them in one place:

- A project variable the environment doesn't set (or leaves empty) shows muted, with a **Project default** tag and the project value. Members with edit rights click **Set for \<environment\>** (the pencil icon), type a value and press Enter to give just that environment its own value; an empty value, or Escape, changes nothing.
- A variable the environment sets over a project value is tagged **Custom here**, with a line under it, "Project default: ...", showing the value it replaces (credential-like ones as dots). **Reset to project default** (the circular-arrow icon) empties the environment's value, so it uses the project value again. It never deletes the variable: the **×** button does that. In a shared environment its tooltip reads **Remove \<name\> from every environment**, because that is what it does, including every other environment's value; a toast with an **Undo** button re-creates the key and puts every environment's value back (values in another member's private `local` environment excepted: those come back empty). In your own private `local` environment the **×** is just **Remove \<name\>**: it removes that one row only, and Undo re-creates just that row.
- A variable that exists only in the environment (no project variable with that key) has no tag. Adding a variable whose name matches a project variable you haven't set here sets it for this environment.
- **Use my own value** / **Overridden by you** (below) are your personal value, not the environment's: they appear on default rows as well, for members who can't edit too, who see the defaults read-only.

### Overriding a shared variable just for you

Say the team's environments hold a shared `username`/`password` that every request logs in with, but you want to test as your own account without handing your credentials to everyone else. That's a personal **override**: your own value for one of the project's shared variables, which only you get. There are two visible ways to add one, and members who can't edit the project can use both (the **View only** marker's tooltip on the **Project** tab points at them):

- **Use my own value** on a variable's row on the **Project** tab (the person-with-plus icon at the end of the row). It adds your override of that variable for that environment and takes you to it on the **Global** tab, its value field ready to type into.
- **Override a shared variable** in the **Global** tab's **My values for this project** section (its **i** tooltip explains what an override is; it reads **None yet** until you have one). It opens a searchable list of the project's shared variables, each with its current shared value (credential-like ones as dots). The one you pick applies in the environment you have selected (in **All environments** when none is, or when it's your private `local` one), and its value field is ready to type into. Picking one you already override there takes you to that override instead of adding another.

A third way: on the **Global** tab, click **Add Variable** and type `{{` in the new row's name. A list of the current project's shared variables opens. Pick one (or type the whole `{{username}}` and press Enter) and the row becomes an all-environments override in **My values for this project**, instead of a new global variable. Type your own value there.

- An override applies to you only, in **every** environment of that project or in just one: the dropdown next to its name picks **All environments** or an environment, so you can keep, say, a different password for Staging and for Production. One environment's own override wins over your all-environments one while that environment is active, and an override for another environment doesn't apply. Overrides win over the environment and project values everywhere a variable is resolved: Send, Workflow runs and dry runs, Login Token Automation, the URL bar's Base URL preview, and the unresolved-variable checks. Only a Session value is more specific.
- **Shortcut:** hover any `{{variable}}` in a request, a Workflow step or the Variables panel and type your value in the field under it. It saves the same override, for the active environment by default; click **All environments** first to save it for every environment. Press Enter (or click away) to save; Escape cancels. Clearing the field, or **remove**, deletes that override. Deleting an environment deletes your overrides for it. When the name looks like a credential (`token`, `secret`, `password`, `key`, `auth`, `credential`), the popover shows the value as dots and the field hides what you type, like the Variables panel; click the eye beside the value to show both, and moving away hides them again. The `{{` suggestions and a Workflow step's list of variables to extract into show such values as dots too.
- Leave an override blank and it falls back to the shared value until you fill it in. Remove it with its **×** button.
- On the Project tab, a shared variable you've overridden shows **Overridden by you** (a person-with-pencil icon) at the end of its row in place of **Use my own value**, so editing that shared value and seeing no change for yourself isn't a mystery. Click it to go to your override. Your private `local` environment has neither, since only you use it anyway.
- An override whose key isn't a shared variable right now (renamed or deleted, or one only you ever had, such as a value a Workflow saved for a member who can't edit) shows a warning icon. It still applies wherever `{{thatKey}}` is used.
- A value written back into a key you've overridden goes to your override, not the shared row: an extraction rule, **Use as variable**, or a Workflow **Extract Variables** rule. Otherwise the shared row would get your personal value while you kept reading your own.
- If you can't edit the project, every such write-back goes to your override, overridden before or not: an Environment-scope value to your override for that environment (created if you have none), a Project-scope value to your all-environments override, and, for everyone, a refreshed login token to your override for its environment. So Workflows, extraction rules, **Use as variable** and Login Token Automation all work for you without changing what the team sees. **Use as variable** then says "Saved … to your override". The one exception is `baseUrl`, which always means the project's Base URL field and still needs edit rights.

**Secret switch.** Each editable variable row (environment, project, global and your overrides) has a lock button labelled **Secret: \<name\>**. Read-only members' rows and the muted **Project default** rows have none. When a row's lock is dimmed (it is `aria-disabled`, so the keyboard still reaches it), the same name is still secret in another copy (the project variable, another environment or your override); its tooltip names it, and clicking the lock does nothing until that one is switched off too. A variable switched to Secret displays masked by default in the Variables panel, with a click-to-reveal toggle (the same pattern the Headers tab uses for `Authorization`), and its value is masked wherever others can read it or it is shown in passing: the `{{` suggestions and a chip's hover popover, Compare, a Workflow run and its History, the request body saved to History and Examples, and the Postman export (blank, and typed **secret** in the environment files, unless you tick **Include credentials**). Switch it off and the value is shown as typed, whatever the variable is called, so `authorId` or `keyword` are no longer hidden.

A variable you have never switched keeps the old guess: a name that contains `token`, `secret`, `password`, `key`, `auth` or `credential` counts as secret. The same name can exist in several places (the project, an environment, your own override), and the rule is the careful one: it is secret if **any** copy is switched to Secret, and a copy you never switched keeps its name-based mask even when another copy was switched off. A "not secret" therefore only takes effect once every copy you can see is switched off; until then the lock on the copy you switched off is greyed out and says the name is still hidden because of another copy. This keeps a teammate's "not secret" on a shared sandbox key from unmasking your own real key in History. An environment variable's switch applies to the same key in every shared environment; a switch-off never reaches a teammate's private `local` environment (a switch-on does). A new variable has its value visible while you type it; press the lock afterwards to hide it. Importing a Postman environment marks the variables it types **secret** as Secret.

Environments themselves are just named containers — "Local," "Staging," "Production" is a convention, not a fixed list. Create as many as you want, and only one is "active" at a time.

Once you have two or more, the **Compare** button (next to Add Project Variable on the Project tab) opens a read-only table with a **Project default** column, then one column per environment, and one row per variable key across all of them and the project. The **Project default** column shows the project variable's value (or "—" if the project has no such variable). For a key the project defines, each environment's cell shows either its own value marked **custom**, or the project value in muted text with a **default** label — an empty environment value for a project variable is not "empty" but "use the default." A key with no project variable has no label, and shows "—" in an environment that lacks it. A key whose effective value differs between environments gets a small dot next to its name — two environments both using the default do not differ; a custom value equal to the default also does not differ. A long value is cut in its cell and shown in full on hover (a masked one only after Reveal). Secret-like values stay masked everywhere in the table, with one "Reveal secret values" toggle for the whole table.

---

## 7. Contract Health tab — one screen, every endpoint's contract coverage

Everywhere else in Postboy, "does this endpoint have a request schema, a linked resource, and up-to-date examples" is a question you answer one endpoint at a time — open its tab, check the summary card. The **Contract Health** tab answers it for every endpoint in the project at once.

Each row shows:

| Column | What it means |
|---|---|
| **Endpoint** | Method + path (or name, if the endpoint has one). |
| **Request Schema** | Whether a Request DTO exists, and how many fields it has. |
| **Response Resource** | Whether a Resource is linked, its name, and its field count — plus `+ N extra` when the endpoint returns additional response fields beside the Resource (see [Endpoints](endpoints.md)). Hover the cell to see how the endpoint returns it, e.g. "Paginated list under data". |
| **Examples** | How many saved examples exist (the generated **From contract** examples of a synced endpoint don't count, so an endpoint nobody documented still shows **None**), and — if any — how many are **stale** (their captured contract snapshot no longer matches the endpoint's current DTO/Resource fields, response shape or additional response fields, the same staleness check the Examples tab already flags one endpoint at a time). |
| **Last Modified** | The most recent update timestamp across the endpoint itself, its linked Request DTO/Response Resource, their fields and the endpoint's additional response fields — a quick "what changed recently" signal. This is not a full change history (it doesn't show *what* changed, just *when* something last did). A small blue dot next to the timestamp means it's newer than the last time *you* opened this project's Contract Health tab — remembered per project, per user. A project you're opening for the first time never shows any dots, since there's nothing to compare against yet. |

Click any row to open that endpoint. Click a column header to sort by it (click again to reverse the order). The Endpoint column always keeps room for its method and name; when the window is narrow (for example with the Variables panel open) the other columns shorten with an ellipsis — hover one to see the full text — and the table scrolls sideways once it can't fit.

This view does **not** show live drift status (the green/yellow/gray indicator you see after actually sending a request) — that's only ever computed against a real response and isn't saved anywhere, so there's nothing to show for an endpoint you haven't sent yet. Use the endpoint's own **Validation** tab for that.

---

## 8. Integrations tab — let your backend push its API contract

The tab opens with one line, "Your backend pushes its OpenAPI contract here.", an info icon (the key names the project, the secret token authorizes each push) and a **How it works** button. **How it works** is closed by default; press it to open the fuller explanation below, and press it again to close it.

An **integration** lets one of your own backends (for example a Laravel app) send its API contract to this project, so the project's endpoints, request schemas and resources follow the code instead of being typed in by hand. Each integration has two parts:

- a **key**, such as `pms` — the name the backend sends with every push, so Postboy knows which project it's for. Lowercase letters, digits and hyphens, 2–63 characters. A key can belong to only one project anywhere in Postboy, and it can't be renamed later.
- a secret **token** (it starts with `pbi_`) — proves the push really comes from your backend.

**Adding one (project owner only).** Type the key under **Add integration** (the box shows `key, e.g. pms`; the info icon beside its label gives the rule: lowercase letters, digits and hyphens, and a key the server refuses shows that rule as the error) and press **Add**. The token appears once, in a box above the list, masked except for its last four characters (the eye button shows it) — copy it with the copy button and store it as a secret where the backend runs (its `.env` file, or your CI/CD variables). Postboy keeps only a fingerprint of it, so once you press **Done** or leave the page it can't be shown again. If you lose it, rotate it.

**One per project.** A push always carries the backend's whole contract, so a project holds only one integration: once it has one, **Add integration** disappears. To use a different key, delete the integration and add a new one.

**Each row shows** the key, the last four characters of its current token, how long ago the last push arrived (hover for the exact time; "No pushes yet" before the first), and the **push URL** the backend sends to, with a copy button. Once a push has arrived, a box under it shows how that push went:

- **Applied**, **No changes** or **Failed**;
- for one that didn't fail, how many endpoints it added, changed, reported removed and left unchanged, and how many it deleted;
- **Pushed from** — what the backend said it pushed, as name and value pairs such as **sha** `9f2c1ab`, **branch** `main`, **generator** `dedoc/scramble`;
- for a failed push, the error, such as `ValidationException: …`. Nothing from a failed push is kept, so the project stays as the previous push left it.

Dry runs don't count as pushes and never show here. Every member sees this, not just the owner.

**Rotating a token (owner only)** — the circular-arrows button. The old token stops working the moment you confirm, and the new one is shown once, the same way. Update the backend's secret before its next push.

**Deleting an integration (owner only)** — the bin button. Pushes with that key stop working; endpoints, folders and resources it created stay in the project.

Members who aren't the owner see the same list, read-only.

**Personal codes — push your local work as yourself.** The integration's token belongs to your deployments. When you want to push the contract of the code running on your own machine, use a **personal code** instead: it tells Postboy exactly who pushed, and it only ever pushes to your own `local` environment, so your work in progress never lands in development, staging or production. Under the integration, **Personal codes** (headed "Push your local work as you." with an info icon that says a personal push goes only to your private `local` environment, which expires 24 hours after your last push, and that deployments keep using the project's token) shows:

- **Your personal code** (members who can edit the project, owner included). Press **Generate personal code**: the code (it starts with `pbu_`) appears once, masked until you press the eye button, with a copy button. Keep it in your local `.env`, never in shared CI variables; once you press **Done** it can't be shown again. Afterwards the card shows its last four characters, when it was last used, and the request to send from your machine, with a copy button:

  ```
  PUT <push URL>
  Authorization: Bearer <your personal code>
  { "environment": "local", "spec": <your OpenAPI document> }
  ```

  The circular-arrows button **rotates** it (the old code stops working at once and the new one is shown once); the bin button **revokes** it.
- **Members' personal codes** (owner only): every other member's code, with their name, the code's last four characters and when it was last used — never the code itself. The bin button revokes one; that member can generate a new one while they can still edit the project.

Members who can't edit the project see a note instead of the card, unless they still hold a code from before: then the card shows it with only the bin button, and says it stops working while they can't edit. A personal push may leave `environment` out or send `local`; any other environment is rejected, and the integration's token can't push to `local`. If the owner takes away your edit right, your code stops working at once; if you leave the project, it is revoked. **Your push lands in your private `local` environment.** The first personal push creates an environment named `local` that only you see (a lock marks it in your environment dropdown and the Variables panel); every later push updates it. Its name is fixed, and no shared environment can be called `local`. Nobody else sees it, its pushed contract, or the endpoints and Resources only your push has — not in their environment list, the presence chips, the Contract view's differences, **Pushes by environment**, the Postman export, search or Workflows. Nothing you push changes what the team sees: an endpoint the team already has keeps its shared contract (select `local` to see how yours differs), new endpoints are yours alone until a deployment's push includes them (then everyone sees them), and the Base URL is never filled from your push. `"dry_run": true` still previews without keeping anything. If you leave the project, your `local` environment and the endpoints only it had are deleted. **Your `local` environment expires 24 hours after your last push.** Every personal push restarts the 24 hours (a dry run doesn't), and the Variables panel shows when it expires next to its name (for example **· expires in 23 hours**; hover it for the exact time). Once 24 hours pass without a push, Postboy permanently deletes it within the hour, together with its variables, Auth settings, your overrides scoped to it, its pushed contract and the endpoints and Resources only it had. Workflow steps bound to those endpoints keep sending their own request, unlinked, with a note naming the endpoint. If `local` was your selected environment, none is selected afterwards. Your next push creates a fresh `local`. Deleting `local` yourself (the bin button beside it in the Variables panel) does the same at once, and its confirmation says so.

**What a push does.** The backend sends its whole OpenAPI contract to the push URL with the token. Postboy then:

- creates an endpoint for each operation it hasn't seen. Its folder is the start of its path — a server variable such as `{tenant}` (shown as **Tenant**), a version such as `v1` (**V1**), with a plain `api` segment left out — followed by the operation's first tag (`Pos/Cart` becomes a **Pos** folder with a **Cart** folder inside), so `/{tenant}/api/v1/media/{media_id}` tagged `Media` lands in **Tenant → V1 → Media** while `/api/v1/not-production/update-statement` tagged `NotProduction` lands in **V1 → Not Production** (each assuming the document has a second endpoint under that tag); the tenant and landlord sides of one controller don't share a folder. A folder is made only when the document puts two or more endpoints in it or in a folder below it: a tag with a single endpoint gets no folder of its own, and its endpoint sits in the nearest folder above that holds two or more, or at the project root. A later push that puts a second endpoint under the tag brings the folder back, with both endpoints in it. A sync-made folder that a move leaves with no endpoint and no subfolder is removed (a hand-made folder never is), but a sync-made folder that still holds your own requests, or that a login area targets, stays and the synced endpoint moves to the parent. Environments running different code may file an endpoint differently until they match;
- names it from its method and path alone, never from the contract's summary: `GET /customers` is "List customers", `POST /customers` "Create customer", `GET /customers/{id}` "Show customer", `PUT /customers/{id}` "Update customer" (a `PATCH` next to it "Update customer (partial)"), and `/not-production/run-payout-activation` "Run payout activation";
- fills in each endpoint's request schema from the request body, and links its response to a resource built from the response schema. A response that is the resource itself, a list of it, `{ data: … }` or a paginator response (`data` with `links` and `meta`) links the plain resource and records on the endpoint how it comes back — one object, a list or a paginated list, under `data` or not — and any other keys next to `data` (a status pair, a total) become that endpoint's own response fields. Only a response that is no resource at all still gets a resource named after the endpoint;
- turns a server variable in the paths, such as `{tenant}`, into `{{tenant}}`; if the contract names a full server address and the project has no Base URL yet, that becomes the Base URL;
- adds every `{{name}}` it writes into the project — a server variable like `{{tenant}}`, or a placeholder such as `{{token}}` in a query parameter's or a body's example — as a variable to **every environment** that doesn't have it yet, so each one is ready to fill in per environment. A server variable starts with its default value, anything else empty. A value you already set is never changed, a name you already have as a project variable is left alone, and `baseUrl` is skipped (it is the Base URL). A project with no environments gets project variables instead. An empty variable counts as set: Send uses the empty value instead of warning about an unresolved `{{token}}`, and it hides a Global variable of the same name — fill it in, or delete it to use your Global. A variable you delete comes back on the next import whose contract still uses it. The file import does the same;
- updates an endpoint it already created when that endpoint's contract changed: method, path, path and query parameter names, request schema and response resource. New query parameters are added, a query parameter the environment's previous push had and this one dropped is removed once no other environment's push still has it, and query parameters you added yourself stay;
- **writes each endpoint's generated examples**: a read-only **From contract** example (the request with sample values, and the success response with its status and response resource) and, when the request has required fields, **From contract · validation error** (the 422). A push rewrites them when the contract changes and leaves the examples your team saved alone (see [Endpoints](endpoints.md#6-examples));
- **puts back each endpoint's name, description and folder on every push**, whether or not its contract changed and with Override on or off. They come from the backend's code, so an endpoint you renamed or moved to another folder goes back on the next push or file import: rename the route, change its description or its tag in the code instead. Folders themselves stay yours to rename, move or delete; the next push files its endpoints back under the contract's folder, found or created by name (by the folder rules above; a folder move alone is not counted as a change in the push summary of a project with an integration);
- **never touches what your team adds** once an endpoint exists: its auth, body and body mode, headers, path and query parameter values and on/off switches, query parameters you added, examples, request history and saved extraction rules. The push sets them once, when it creates the endpoint, and they stay yours from then on;
- **permanently deletes** an endpoint whose operation is in no environment's contract any more (nor the manual push's), with its request schema, examples, request history and saved extraction rules; resources it created that nothing uses any more, and folders it created that are left empty, go too. Endpoints, folders and resources you made by hand are never deleted. A Workflow step that used a deleted endpoint keeps working as a custom request (see *Workflows*), and a Login Token Automation whose login endpoint was deleted is switched off with a warning (see *Login Token Automation*);
- **refuses a mass deletion**: a push that would delete more than a quarter of the project's synced endpoints, and more than 10 of them, is turned away (HTTP 409) with nothing changed, and its reply lists what it would have deleted. Check the contract, then push again with `"allow_mass_delete": true` to go ahead. A dry run (`"dry_run": true`) always lists what a push would delete and which Workflow steps it would detach, is never refused, and says `"would_be_refused": true` when the real push would be. Endpoints still marked **Removed from source** from before deletion existed count too, so a project with many of them can be refused on its first push after the upgrade: dry-run it first;
- **by default, rewrites the contract of every endpoint it already created** (*override*), even when it didn't change: path and query parameter names, request schema and response fields, plus its resources' names and fields. With override on, a push that would otherwise change nothing still reports *applied*, and the last environment to push wins. A push that sends `"override": false` rewrites only a contract that changed. Either way, what your team added (above) is kept.

The resources a push creates follow the contract too: whenever a resource changes in the pushed contract, its fields are made to match it again, so a field you add to one is removed. Keep extra fields on a resource you made yourself. With Override off, pushing the same contract again changes nothing. Endpoints and resources you made by hand are never touched, even if one has the same name as something in the contract. Each push answers with what was added, changed or removed, and with what it deleted and which Workflow steps it detached; the row shows when the last push arrived and how it went. Endpoints still marked **Removed from source** by a push from before deletion existed are deleted by the project's next push with the integration's token, or when a contract is removed.

**One push per environment.** A backend that deploys several environments can push from each deploy and name the environment, such as `development` or `production`. The name has to match one of the project's environments exactly, capitals included; if none does, Postboy creates it, with the same variable names as your other environments and empty values. A push that names no environment counts as one more source, the *manual push*. Postboy keeps each environment's contract separately:

- each push's added/changed/removed counts are against that environment's previous push (an environment's first push is compared with the project as it is);
- the endpoints hold every environment's operations. When two environments describe one differently, by default (Override on) each push resets the endpoint to its own version, so the last environment to push wins; with `"override": false` the endpoint keeps the version from the last push that changed it, so production's deploy doesn't undo development's on every release. Its name, description and folder are the exception: every push writes them, so if the environments word them differently, the last push wins;
- an endpoint is deleted only when no environment's contract has it any more. When development drops an endpoint production still has, development's push reports it removed but it isn't deleted. Your own `local` contract doesn't count: it never keeps a shared endpoint, and a personal push only ever deletes your own local-only endpoints that your contract dropped.

The project keeps one Base URL, and each environment gets its own host through a variable. A push that names an environment and sends its app's address (`source.app_url`):

- sets an empty project Base URL to `{{apiHost}}` (an absolute server address in the contract goes first; a Base URL you already set is never changed);
- adds `apiHost` to every environment, and fills that environment's `apiHost` from the app's address while it is empty. A value you set is never changed, so to point an environment elsewhere, just edit its `apiHost`. If the project already has a project variable `apiHost`, no environment value is added, since it would hide yours.

So once development and production have each pushed, Send goes to the right host for the environment you pick. A personal push fills `apiHost` in your private `local` environment the same way, but never sets the shared Base URL, so your `local` host is used once the Base URL is `{{apiHost}}` (after the first push from a shared environment, or set it by hand). A push without an app address, the manual push and the file import set no host.

**Pushes by environment.** Once a push has arrived, the integration's row lists what Postboy keeps for each source, most recently pushed first: the environment's name (or *Manual push*), how long ago it last pushed (hover for the exact time), how many endpoints that push added, changed, reported removed, left unchanged and deleted, and the **sha**, **branch** and **app URL** it sent. Every member sees the list.

The project owner can remove one with its bin button, for example when an environment is retired, or when CI now pushes every environment and the manual push is out of date. The confirmation says what will happen before anything changes:

- Postboy forgets that source's contract, so it stops counting in the environments badges, the sidebar chips and the Contract view's differences;
- every synced endpoint no remaining push has is **permanently deleted** — the dialog counts them, and the Workflow steps bound to them that will keep running as custom requests; an endpoint another environment still has stays as it is;
- when that is more than a quarter of the project's synced endpoints, and more than 10, the dialog warns you and **Remove** stays off until you tick **Delete N endpoints permanently**;
- if it is the only one stored, nothing is deleted, since no other source says anything is gone; removing your own `local` contract deletes nothing either;
- the environment itself and its variables stay. Its next push stores a new contract, compared with the project as it is, like a first push.

Deleting an environment from the Variables panel also drops its contract, but deletes nothing; the next push with the integration's token, or the next contract removal, deletes what no remaining contract has.

### Importing an OpenAPI file

You can also import an OpenAPI contract by hand: top bar → **Import / Export** → **Import Postman / OpenAPI**, then drop an OpenAPI 3.x `.json` file. Both a plain OpenAPI document and the file `php artisan postboy:sync --output` writes are accepted. It goes through the same importer as a push, so everything under *What a push does* applies, with two differences: it acts as you, so you need edit rights on the project, and it never deletes endpoints itself, because a file may hold only one of several services in the project. **But in a project with an integration, the endpoints a file import creates don't last:** no push's contract has them, so the integration's next push (with its token) or the next contract removal permanently deletes them, unless an environment's push or the manual push includes them too.

The dialog shows the document's title, version and how many operations and schemas it has. Choose where it goes:

- **Create new project** — named after the document's title unless you change it. The project is only created when you click **Import**, together with everything in it, so a failed import leaves no empty project.
- **Import into existing project** — lists only the projects you can edit.

When you import into an existing project, **Override my edits** (on by default) resets every endpoint in the file to it — names, folders, auth, bodies, headers, parameters, request schemas and resources — even ones the file didn't change, discarding your edits. Turn it off to keep your edits and only update what the file changed.

A project with an integration has no **Override my edits** box. Its imported endpoints are managed by sync, so the import works as a push does: it writes their contract, name, description and folder from the file, and their generated **From contract** examples, and keeps the values, headers, auth and examples your team added. The dialog says so where the box would be.

Before anything is written, **What the import will do** shows how many endpoints are new, updated and unchanged (with Override on, in a project without an integration, the unchanged ones are counted as **Reset**, with a warning that your edits to them will be discarded), and lists the new and updated ones with their method, name and path (the path exactly as written in the file, with its parameter names, e.g. `/orders/{orderId}`). If the file can't be imported, the reason is shown there instead, with **Check again** to retry. Importing the same file again with Override off shows them all as unchanged; importing it into a project a push already fills updates the push's endpoints rather than adding copies. After **Import**, the dialog shows the same summary and selects the project in the sidebar.

### Importing a Postman collection into a synced project

A project with an integration has endpoints a push keeps in step with the code, so a Postman collection can't be imported as copies of them. Top bar → **Import / Export** → **Import Postman / OpenAPI**, drop the collection, choose **Add to existing project** and the project: once Postboy has checked that the project is synced (Import stays disabled until then, with a **Retry** if the check fails), **Enrich synced endpoints** appears, ticked.

- **Matching.** Each request is paired with a synced endpoint that has the same method and a path that fits: the host and any leading `{{url}}` variable are ignored, `:id`, `{{id}}`, numbers and UUIDs count as parameters, and the path is compared from the end, so `/api/v1/items/search` fits `/{tenant}/api/v1/items/search`. A different word in the same place rules an endpoint out, and a parameter against a parameter beats a parameter against a word (`/items/{{id}}` goes to `/items/{id}`, not `/items/search`). Endpoints the contract no longer lists are never matched. A request paired in an earlier import goes straight back to the same endpoint while its method and path still fit. An endpoint remembers one request, so when several requests pair to the same endpoint (say **Login admin** and **Login cashier** on one login endpoint), the preview warns on their rows that re-importing adds their examples again; untick all but one to avoid duplicates.
- **Matched, with a checkbox each.** Untick a request to leave it out (it gets no pairing either). A request whose description would replace existing Team notes says **replaces Team notes**.
- **Pick a match.** When two endpoints fit equally (for example `/v1/things/{id}` and `/v2/things/{id}` for `/things/{{id}}`), the preview asks you to choose one or leave the request out.
- **No match.** Every such request is listed (scrollable, with **Copy list**) and skipped by the enrich itself. To add them, use **Add N as endpoints** on the done screen: it creates them as hand-made endpoints in the collection's folders in the same project, and never touches synced endpoints, the project's settings or its variables. After a successful click the button goes away and the screen shows **Added N**, with *M already there* (hover for why) when some were skipped because the project already has that name in the same folder; a failure shows its message and keeps the button. (Unticking **Enrich** and selecting just these requests still works and preselects them.)
- **What is written.** Examples (a request's saved responses), a request's token-saving test script as an **Extractions** rule (only for a variable the endpoint has no rule for yet; an existing rule is never replaced, and the preview counts them as *1 rule*), query, header and body values, the request's description (as the endpoint's **Team notes**, cut at 10,000 characters) and the descriptions of query params, headers and form fields (as field notes). Values merge field by field: the collection's value replaces the endpoint's for the same key and the endpoint's other values stay. A body that can't be merged without changing what it sends (text, a list, or JSON against form-encoded) stays as saved, and the done screen names those requests. An example is updated in place only when the same Postman request brought it on an earlier import; a teammate's example with the same name is left alone and the imported one is added beside it. Examples generated from the contract are never touched. The collection's variables are added like any collection import adds them (names the project already has are unchanged).
- **Credentials.** In examples, `Authorization`, `Cookie`, credential-named headers, query params and body fields, and a credential echoed in a response, become `[redacted]`, because every member can read examples. `Authorization`, `Cookie` and credential-named header rows are not written onto the endpoint at all, since an explicit one would stop every member's requests from using the project's Default Auth and logins. Credential-named query params (and the one the endpoint's or project's auth adds, which would be sent twice) and credential-named body fields (`password`, `token`, `api_key`, nested ones too; a search param such as `keyword` is not one) are skipped as well, and the endpoint keeps its own value for them. A `{{variable}}` or `Bearer {{token}}` value in an example is kept; only a literal credential is masked. The done screen counts all of these.
- **What it never does:** create endpoints, folders or Resources, change a method, path, name or schema, or import environment and globals files (import those on their own afterwards). Its done screen's **Add N as endpoints** is the one place it creates anything, and only hand-made endpoints for requests with no synced twin. It does not bring over request auth or path-variable values; a **Not brought over** line names them with their requests, and the done screen repeats it together with every request left out and why (**Copy list**). Untick **Enrich synced endpoints** to import the collection as new endpoints instead.

### Imported endpoints in the workspace

An endpoint that a push or an OpenAPI file created shows one **Synced** chip next to Run, Contract, Examples and History, whichever of them is open (in a narrow window, just its icon; in a project with no integration where no environment has pushed, it reads **From OpenAPI**, since nothing there syncs). Click it (or focus it and press Enter) to see the operation it came from, such as `GET /{}/api/user`, and what the next import may rewrite, plus the environments that have the endpoint and where their contracts differ (below). In a project with an integration, the chip says the endpoint is **managed by sync**: every push puts back its contract, name, description and folder, and keeps the values, headers, auth and examples your team added. So Postboy shows those parts read-only, with a lock and a **From OpenAPI, managed by sync** note: the Contract view and the endpoint's imported Resources, and the name, method, path, description, request schema, response Resource and folder in the endpoint's **Edit** dialog (its authentication there is still yours to set). In the sidebar you can drag it up or down within its folder, but not into another folder, and its **Delete** (marked **managed by sync**) explains why it isn't deleted: the next push would create it again without your team's values. To rename, move or remove it, change the route, its `description` or its tag in the backend's code, or remove the operation; the next push brings the change in. Imported Resources have no Delete either. What your team owns stays editable and survives every push: **Notes** in the **Edit** dialog (shown as **Team notes** under the request schema, response Resource, authentication and the endpoint's **Description** in the Run view), notes on body fields, query parameters and headers (shown under the matching row), and the values in the Run view. A new endpoint's body and query values come only from the spec's examples and defaults. In the Body **Form**, a field without a saved value shows its example, else its default, else a plausible sample made up from its format, name and limits, muted and marked **sample**, switched on only for a required field; it's sent as shown while on and saved only once you edit it or switch an optional one on (switching a field off lasts only for the open tab: a saved body holds only the rows that are on), and a saved field the request schema dropped reads **not in the contract**. Hand-made endpoints and Resources and the folders themselves stay editable. In the Run view you can still change the method, the path in the URL bar and the query parameters' keys to try a request: **Send** uses what's on screen, but **Save** never writes them (a lock at the start of the address bar, and one beside the Params **Table** / **Bulk Edit** toggle, say so: hover or focus it for **Not saved: managed by sync**, and once you've changed the method or path the tooltip shows sync's own). Values and on/off of the keys already there, headers, auth and the body still save. A tab whose only changes are to those fields isn't marked unsaved and closes without asking; reopening it shows sync's method, path and keys again. Project Settings' **Remove a string from endpoints** skips these endpoints and says how many it skipped. In a project without one, by default the next file import puts the whole endpoint back to what the contract says; with Override off, only the contract parts are put back, and only when the contract changed.

An endpoint that a push from before deletion existed marked removed still shows **Removed from source**, which tells you when that push arrived, and a small broken-link icon in front of its name in the sidebar, until the project's next push with the integration's token (or the next contract removal) deletes it. If that import includes it again instead, the mark goes away. Pushes now delete endpoints rather than marking them (see *What a push does*).

**Which environments have an endpoint.** Once pushes name their environment, an imported endpoint also shows where it exists. Only environments that have pushed count; an environment that never pushed (say, a personal `Local`) isn't missing anything, and the manual push isn't an environment.

- In the endpoint view, the **Synced** chip's popover names the environments whose last push included the endpoint, such as **development and production**, and which environments' pushes left it out.
- When those environments describe the endpoint differently, the popover also says **Contract differs on production**. Postboy compares query parameters, request fields, response fields and the response shape. It doesn't compare descriptions, examples or formats. The comparison is against the active environment, or against the environment that pushed most recently when the active one has no push or doesn't have the endpoint. The Contract view shows the differences field by field (below).
- In the **Contract** view, when two or more environments have the endpoint, the request fields, the additional response fields and the response Resource's own fields carry notes in the Details column. A field the active environment's push doesn't have is greyed, with **on: development** naming where it is. A field some environments lack gets **not on: production**. A field whose type, required or nullable setting differs from what the table shows gets, for example, **production: integer** or **production: required, not nullable**. Fields another environment has but the table doesn't (because that environment didn't push the most recent change) are listed under the table, such as **Also on development: `wallet` (string)**. Query parameters the environments disagree on get their own **Query parameters by environment** list (set their values in the Params tab), and an environment that returns the response another way shows a line under the response outline, such as **production: Paginated list under data**. Fields inside nested Resources aren't compared.
- In the sidebar, when the active environment (the top bar's selector) has pushed but its push didn't include an endpoint, that endpoint is greyed. It still opens normally. A chip next to its name says where it does exist, such as **only on development**. In a narrow sidebar the chip becomes a small stack icon; hover it for the same text. With no active environment that has pushed, nothing is greyed, and an endpoint that some environments lack shows the chip naming the ones that have it.

Endpoints you made by hand, and endpoints only a file import or the manual push brought in, never show any of this.

