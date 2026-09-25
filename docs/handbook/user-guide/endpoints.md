# Endpoints & Request Builder — User Guide

This is the heart of Postboy: building requests, sending them, and keeping a documented contract of what each one is supposed to look like — both what you send and what you get back.

> Prefer pictures? [Endpoints & the API Contract — A Visual Walkthrough](visual-guide-endpoints-and-contract.md)

Two words that sound similar but mean different things here:

- An **Endpoint** is something you *save* — a method, a URL, some default headers/auth, sitting in your project's sidebar, permanent until you delete it.
- A **Request** is the act of actually *sending* something, right now, to a live server. You can send a request against a saved Endpoint, or open a blank "scratchpad" tab and send something that was never saved anywhere — **Or send a quick request** on the workspace's empty screens opens one, no project needed.

---

## 1. Creating and organizing Endpoints

- In the sidebar, click **+** next to a folder (or your project's root) to open the new-Endpoint form: method, path, whether it requires auth, and a description.
- Drag endpoints and folders around to reorganize them — folders nest one level deep.
- Rename, delete, move, or add a sub-folder from a folder row's hover actions or its right-click context menu.
- Duplicate an existing endpoint from its row's context menu.
- Delete an endpoint from its row's hover actions or context menu, after confirming in a dialog. Deleting shows a toast with an **Undo** button that re-creates the endpoint.
- Star an endpoint (from its row's hover actions or context menu) to favorite/pin it — anyone can do this regardless of role, since it's a personal shortcut rather than an edit. A favorited endpoint's star stays visible next to its name at all times.
- Copy a shareable link to an endpoint from its row's context menu (**Copy Link**). Opening the link jumps straight to that endpoint's tab with its current, live data — it never restores a saved snapshot, so a link copied today still shows today's state whenever it's opened. The browser's address bar also stays in sync with whichever endpoint or Project Settings tab you have active as you switch between tabs (Project Settings included, down to its active section), so you can copy it directly at any time instead of using the context menu — though this is a one-way mirror only, so it doesn't add back/forward history for tab switches and doesn't reflect Scratchpad or Workflow tabs.
- Search your current project's endpoints with `Cmd/Ctrl+K`. Matching is fuzzy — letters just need to appear in order, not consecutively, so a partial or slightly misremembered query (e.g. `tks`) still finds `/tasks`. Press `Cmd/Ctrl+Shift+K` to open the **Command Palette** instead — a centered overlay that searches across every project you're a member of (same fuzzy matching), reachable from anywhere in the workspace regardless of the sidebar's width or collapsed state. The palette surfaces matching Resources, Workflows, Environments, and Projects themselves (not just Endpoints); selecting one switches to its project and opens it directly (a Project result opens that project's Settings tab). It also lists a few **Actions** — New project, Toggle theme, Keyboard shortcuts — that don't need a project selected at all, so typing part of one of those words from anywhere finds it. Results are keyboard-navigable: press `ArrowDown` from the search field to focus the first result, then `ArrowUp`/`ArrowDown` to move between results (`ArrowUp` on the first result returns focus to the search field), `Enter` to select, or `Escape` to close. With the field empty, the palette shows up to 8 of your own **Recent searches**, newest first — click one to re-run it instead of retyping it.
- **Importing existing work**: the **Import** dropdown in the top bar has two entries. **Import Collection** imports a whole Postman-format collection (it shows you a preview of everything it's about to create before touching anything, and lets you confirm before creating anything). The preview lists the collection's full folder/endpoint tree with a checkbox per item, so you can uncheck individual endpoints or entire folders to import only part of a collection instead of all of it — a folder's checkbox shows checked, unchecked, or a dash (indeterminate) depending on how many of its own endpoints are selected, and everything starts selected. Every selected endpoint and saved example — including each example's captured request headers and body, not just its response — imports in full (an example's Form/x-www-form-urlencoded body keeps every row's real value; rows Postman had disabled are left out, since they weren't part of the request that example recorded), and a request's own headers also land on the endpoint's own Headers tab, keeping whatever enabled/disabled state Postman had them in rather than silently dropping a disabled header. A request's Form/x-www-form-urlencoded body carries over the same way — every row's real value comes across, and a row Postman had marked disabled still imports (enabled) rather than being dropped, since the Body editor doesn't have a per-row disabled toggle to restore it into; if the same key appears more than once (e.g. an enabled row and a disabled duplicate with a different value), the last one wins. A request's Postman Path Variables (the values Postman shows for `:name` segments like `/cart/:cart`) land on the endpoint's Path Params. Every imported endpoint's Auth defaults to "Inherit from Project" — the same default any endpoint gets when created any other way — unless Postman carried something worth keeping literally: a real bearer token value (including one configured once at the collection or folder root and inherited down to every request beneath it that doesn't set its own — the real token value is carried through, not just the auth type) or an explicit per-request "No Auth". Anything else (Basic, API Key, OAuth, ...) also falls back to Inherit rather than silently becoming "no auth" — the preview flags which requests these were so you can set a matching Project Default Auth or reconfigure them individually. Every path also gets the common `{{base_url}}/api/...` prefix stripped down to just the resource path automatically (e.g. `{{base_url}}/api/users` → `/users`), which lines up with a Project Base URL set to `https://your-domain.com/api` — this works even when the collection's own base-URL variable has no real value to detect a base URL from. Response Resources are only created if you check "Create resources from example responses" in the preview (off by default). Once the import finishes into a new project, the done screen warns if it couldn't detect a Base URL in the collection, and offers an **Open first endpoint** button so you're not left looking at an empty project. **Import cURL** (`Cmd/Ctrl+Shift+U`) imports a single request from a pasted cURL command.

---

## 2. Building a request

Open an endpoint's tab and you'll find a row of sub-tabs:

| Tab | What it's for |
|---|---|
| **Params** | **Path Params** — one row per `:name` segment in the URL (e.g. `/cart/:cart/items`), appearing automatically as you type the URL; set each value literally or as a `{{variable}}`. Below them, query string parameters. |
| **Headers** | Request headers — your project's default headers show up here too, already merged in, along with a locked, read-only preview of whichever auth header this request will actually send (including one inherited from the project). If you add your own `Authorization` header, that preview disappears, because yours is what gets sent. If a project default header happens to share that same name, it's shown struck-through and labeled "overridden by auth" — your auth wins, the default is never sent. An API Key auth configured to go out as a query-string parameter instead of a header shows no header preview row at all, since it's not one. A header name browsers refuse to let apps set directly — `Cookie`, `Host`, `Origin`, `Referer`, and a few others — gets a small warning icon next to it, since it will otherwise be silently dropped with no error when the request is sent straight from the browser. |
| **Body** | JSON/form/raw body editor |
| **Auth** | This request's own auth — pick a type directly, or leave it as "Inherit from Project". Bearer Token has an optional **Scheme** field (defaults to `Bearer`, for APIs expecting `Token`/`ApiKey`/etc.); API Key has a **Send Via** toggle to send it as a header (default) or a query-string parameter instead. |
| **Extractions** | Rules that pull a value out of the response and save it as a variable |

A couple of details worth knowing:

- The URL bar shows your resolved Base URL as a muted prefix — type `{{variableName}}` anywhere (URL, headers, body) and it gets highlighted as a "chip": red if nothing currently fills it, muted/normal once it resolves. Click the link icon on that Base URL chip to turn it off for a one-off request against a different host — paste the full URL and the chip switches to a dashed, struck-through "off" state (click it again to turn it back on). While it's off, no auth is sent either — the endpoint's own auth and the project's default/inherited auth are both suppressed, since a different host makes them meaningless — and the Auth tab shows an "off" badge plus a banner explaining why, without touching your saved Auth configuration.
- Turning the Base URL off doesn't affect what's saved — it's a per-tab, in-session override, not a change to the endpoint or project settings. It survives closing and reopening the same endpoint's tab (like an unsaved edit does), but not a page reload — a fresh session always starts with it back on.
- If you type a URL with a bare `{param}` (single braces — a common style from other tools), Postboy flags it inline as unresolved and reminds you the variable syntax here is double braces: `{{param}}`.
- A Postman-style `:name` path segment (e.g. `/cart/:cart/items`) is a **path param**: it gets its own value row under **Params → Path Params**, and is replaced by that value when you send. A path param left empty blocks Send, the same way an unresolved `{{variable}}` does, and its name in the blocked banner opens **Params** so you can fill it in.
- `Cmd/Ctrl+E` toggles the whole request into raw cURL for a quick manual edit; `Cmd/Ctrl+Shift+C` copies it as cURL without leaving the form.

Hit **Send** (or `Cmd/Ctrl+Enter`). If the URL, body, or an enabled header still has an unresolved `{{variable}}` in it — or a path param with no value — nothing is sent — a banner names every unresolved variable (click one to jump straight to the Variables panel) and confirms the request never went out, the same check a Workflow run already does before firing. Otherwise, the response shows up in the Response panel — headers, and a pretty or raw view of the body. If the request never actually reached the server (a network problem, a CORS block, an unreachable host, a `{{variable}}` that never resolved), you'll get a specific reason instead of a blank failure wherever Postboy can figure one out. A very large body (over ~300KB) isn't rendered automatically — you'll see its size with a **Show full response anyway** option instead, so an unexpectedly huge payload doesn't stall the tab. Hover any node in the pretty tree view to reveal **Copy value**, **Copy JSON path**, and **Use as variable** buttons — the last opens a small popover to pick a scope (Environment/Project/Global) and a key, writing the value straight into that variable's store so you can reference it as `{{key}}` in your next request without a Workflow. If the endpoint has a linked Response Resource and a leaf's key matches one of its fields, a fourth **View in contract** button appears — click it to jump straight to that field in the Contract tab, scrolled into view and briefly highlighted. A search box above the pretty tree (not shown in Raw mode) filters it down to whatever matches your query, auto-expanding any branch that contains a hit and highlighting the matched text — clear it to see the full tree again, or if nothing matches you'll see a "No matches" message instead of an empty box.

Params, Headers, Auth, and method/path don't save automatically — edit any of them and the tab shows **Unsaved** (a small indicator next to the endpoint description, plus a dot on the tab itself so you can spot it from the tab strip). Hover or focus either the **Unsaved** label or the tab's dot to see exactly what would change — a field-by-field list (method, path, params, headers, auth, body) comparing your current draft against what's actually saved, the same comparison Save itself performs, so the tooltip can never disagree with what a Save would actually do. Hit the **Save** button or `Cmd/Ctrl+S` to persist everything at once; the indicator switches to **Saving…** then **Saved**. Trying to close a tab with unsaved edits — its own **×**, `Cmd/Ctrl+W`, "Close others"/"Close all", or logging out — asks first instead of silently discarding them, with the option to save, discard, or cancel.

---

## 3. Direct vs. proxied requests — why you might see either

Sometimes your request goes straight from your browser or the desktop app to the target API. Sometimes it quietly routes through Postboy's own backend first. You don't have to choose — Postboy decides automatically, based on what it's likely to actually work:

```mermaid
flowchart TD
    A["You hit Send"] --> B{"Running as the\ndesktop app (Postboy)?"}
    B -- "Yes" --> C["Always sent directly"]
    B -- "No — in a browser" --> D{"Is the target a\nlocal/private address?\n(localhost, your own network...)"}
    D -- "Yes" --> C
    D -- "No — a public host" --> E["Routed through Postboy's\nown backend as a proxy"]
```

- **Desktop app:** always direct, no exceptions. The desktop shell has its own way of talking to any server without the restrictions a web page has, so there's never a reason to route through anything else.
- **Browser, and the target is on your own machine or local network** (like `localhost` or an internal IP): sent directly from the browser. Postboy's backend almost certainly can't even reach your local network anyway, so there'd be no point routing it there.
- **Browser, and the target is a public API:** routed through Postboy's backend, which fetches it on your behalf and hands the response back to your browser. This is purely to work around a browser security rule (CORS) that would otherwise silently block the response — most public APIs don't explicitly grant permission for a page hosted somewhere else to read their responses directly, and there's nothing you or Postboy can do about that from inside the browser. Server-to-server, that restriction doesn't exist, so bouncing the request through Postboy's own backend sidesteps it entirely.

Either way, you're looking at the real response the target server sent — the proxy path doesn't change or inspect anything, it's purely a pass-through to get around a browser-only restriction. One exception: a response over 10MB has its body cut off (the proxy can't buffer more than that in memory), but the real status code, reason phrase, and headers the target sent are always preserved and shown — you're never told "network error" for a request that actually succeeded. Likewise, if the connection drops (or hits the 30-second limit) after the target has already started answering, you still get its real status and headers with whatever part of the body arrived, marked with a short "Response body incomplete" note.

Before either path sends anything, the URL is normalized the same way a browser address bar or a `curl` invocation would — a raw space, an unencoded non-ASCII character, or a non-punycode international domain gets percent-/punycode-encoded automatically. This keeps both paths (and Postboy's own request history) in agreement about what was actually sent, instead of a URL succeeding when sent directly but failing validation only when routed through the proxy.

---

## 4. History

Every request you send against a **saved Endpoint** gets logged on the server — visible to your whole team, not just you, capped at the most recent 50 per endpoint. Open the endpoint's **History** tab to browse past requests and click one to reload it into the runner exactly as it was sent.

A request sent from a blank scratchpad tab (no saved Endpoint attached) only gets logged locally, in your own browser — there's nowhere server-side to attach it to.

Clicking **Clear** asks you to confirm before wiping the log — this cannot be undone.

---

## 5. Contracts: defining what "correct" looks like

Two related but separate things live under the endpoint's **Contract** tab:

- **Request DTO** — the shape you expect the *request body* to have: field names, types, which are required, defaults, examples, allowed enum values. **Add field** appends a new row that stays open instead of collapsing the form after each one, so you can queue up several fields before submitting — fill in as many pending rows as you want, then **Save N Fields** creates them all in one request (or **Cancel all** to discard the whole batch). This same fast add flow is shared by a Resource's own field table below. Deleting a field (on a DTO or a Resource) shows a toast with an **Undo** button that re-creates it with the same values.
- **Response Resource** — the shape you expect the *response* to have, managed from the **Resources** panel. A Resource can extend one parent Resource to share fields (an "Inheritance Matrix" view shows you which resources extend which). Use **Extract Resource** to generate one straight from an actual response body instead of typing it by hand — a nested object/array can be pulled out as its own linked Resource, pointed at any Resource that already exists in the project ("Use existing resource" — handy when a response repeats the same shape more than once, e.g. three differently-named nested objects that are all really the same shape, and you'd rather they share one Resource than create three duplicates), or left as a plain field on the current one ("Leave opaque") if you don't need to model it yet; every option keeps it as a field on the Resource, nothing is silently dropped. The dialog can be resized by dragging its edge, or maximized to fill the window — worth doing once a response is deep enough that the default size feels cramped. Before you confirm, a summary line ("Will create "X" — N fields: …") previews exactly what fields the top-level Resource will be created with, updating live as you check/uncheck fields or rename it. Creating the top-level Resource confirms with a toast naming the endpoint it just got linked to, with its own **Undo** button to delete it and reopen the dialog. Once a Resource has a field linking to another one, opening it shows a "Nested Shapes" section where that link expands in place to show the linked Resource's own fields. If a field name is defined both on the resource itself and on its parent, a small icon on each side flags the collision and names which value wins — the resource's own field always takes precedence over the inherited one. Trying to delete a Resource that's still in use — linked to an endpoint's response, extended by a child Resource, or pointed at by a field on another Resource/DTO — shows exactly what's using it before you confirm, and Delete stays disabled until you've dealt with those, instead of letting you delete it out from under something that still depends on it.

Link a Resource to an endpoint's response from the Contract tab's Resource Linker — that same screen also shows how many Workflows currently use this endpoint, with a shortcut to add it to a new one.

### Checking for drift

Once you've defined a contract, Postboy checks your *actual* responses against it every time you send a request. On the endpoint summary card and the Response panel's **Validation** tab, you'll see one of:

| State | Meaning |
|---|---|
| **Matches** (green) | The response lines up with what you documented. |
| **Drift detected** (yellow) | Something doesn't match, with a field-by-field checklist of what's off (missing, wrong type, unexpectedly null, an enum value you didn't declare). |
| **Not yet evaluated** (gray) | Linked, but you haven't sent a request yet. |
| **Request failed** | A distinct state for a network error or non-2xx status — so a login error or a 500 never gets mistaken for your contract being wrong. |

---

## 6. Examples

After a successful send, **Save as Example** stores a documented request/response pair you can browse and replay later from the Examples tab. Since every project member can read Examples, the saved request's credentials are masked as `[redacted]` — any `Authorization` header and the API key your auth adds — and opening the example lets your auth settings supply the real ones. Deleting an example shows a toast with an **Undo** button that re-creates it. Postboy also snapshots the DTO/Resource field list at the moment you saved it — if the contract changes afterward (a field added, removed, or retyped), the saved Example gets flagged as stale in the list with a visible "Contract changed" label (and the same explanation repeated in a banner when you expand the example). It's a heads-up, not a blocker — the example still works, it's just telling you the contract has moved since you captured it.

**Open** (on the example's row, on hover) opens the example in a new tab of its own — like Postman — instead of overwriting the endpoint's tab. That tab is a normal request you can edit and Send, using the endpoint's path, Base URL, auth and variables with the example's method, query params, headers and body filled in; its edits are never saved back to the endpoint, so the endpoint's tab doesn't show them as unsaved changes. A strip at the top names the example and its endpoint, with an **Open endpoint** link back. Opening the same example again switches to its tab. Like any tab, closing it keeps its edits for the rest of the session, so reopening the example brings them back; example tabs aren't restored after a page reload. Editing the example itself (**Edit**) refreshes its open tab from the new version, replacing any edits made there; deleting the example (or its endpoint) closes its tab. A body that the Form rows can't hold exactly — numbers, true/false, lists or nested objects — opens in **Raw** so it's sent exactly as saved. A credential masked as `[redacted]` — an `Authorization` header or an API key, whether the example was saved from History or from the Run view — is left out, and the endpoint's own auth supplies the real one.

Click an example to preview it. Its request and response bodies open in a **Readable** view (labelled fields instead of JSON syntax), with a **Readable | JSON** toggle to see the exact JSON. The New/Edit Example form's JSON fields have the same toggle, so you can check what you typed as readable fields before saving.
