# History — A Visual Walkthrough

A screenshot-by-screenshot tour of **History**: the record Postboy keeps of every request you
send, so you (and your teammates) can look back at what actually went out and came back —
without re-running anything. This is the *picture book* version — for the complete written
reference (what's stored, the 50-entry cap, the redaction rule, role behavior), see the
[History guide](history.md) and its [technical deep-dive](../technical/history.md).

> **How to read this page:** Every screenshot is followed by a plain-language explanation of what to
> click and why. Some steps also have a collapsed **⚙ Technical note** right under them — that's for
> engineers who want to know what's happening under the hood. If you're not that person, just skip past
> the little arrow and keep reading normally; nothing after it is required to finish the walkthrough.

---

## 1. Every send is recorded automatically

Open a saved Endpoint's **Run** view and send a request — nothing extra to click, just **Send**:

![The Run view for the "List Vehicles" GET endpoint, freshly opened on its Params tab, with the Base URL chip reading api.fleet-telemetry.example.com and no response yet](images/history/01-run-view-before-send.png)

The response comes back and renders as usual. Behind the scenes, Postboy has already written a
history entry for this exact request/response pair — there's no separate "record" step:

![The same Run view after turning the Base URL chip off and sending to http://localhost:8010/api/health, showing a 200 OK JSON response with status/db/timestamp fields, plus a "Save this response shape as your contract?" nudge](images/history/02-response-after-send.png)

<details>
<summary>⚙ Technical note</summary>

A history entry is created server-side, per Endpoint, immediately after the request finishes —
method, URL, request headers, request body, response status code, response headers, response
body, and duration in milliseconds. It's a full, literal record of exactly what went out and what
came back, not a summary. This happens regardless of outcome: a request that never got a real
response at all (DNS failure, connection refused, CORS) still writes an entry, with
`response_status_code: 0` — shown in the list as **ERR** rather than a numeric code (see §2).
Storage is capped at 50 entries per endpoint; the cap is enforced inline at write time — anything
beyond the 50 most recent is deleted in the same operation a new entry is created, so there's
never a moment with more than 50 rows for a given endpoint.
</details>

---

## 2. Viewing an endpoint's history

Click the **History** tab (next to Run / Contract / Examples) to see every request sent against
this endpoint, newest first — including a request that never got a response, shown as **ERR**:

![The History tab for List Vehicles listing two requests: a 200 OK to http://localhost:8010/api/health, and an ERR row for the earlier send to api.fleet-telemetry.example.com, whose host could not be resolved, each with method, status, URL, duration, and timestamp](images/history/03-history-list-two-entries.png)

<details>
<summary>⚙ Technical note</summary>

This history is **shared with your whole team** — it's stored on the server, scoped to the
Endpoint, not to you personally. Anyone else on the project sees the exact same list. Viewing,
creating, and clearing history entries has no role check beyond "is this user a member of the
project at all" — unlike most of the content-authoring surface (Endpoints, Folders, Auth/Headers
settings), there's no edit-rights gate here. This is consistent with history being a
byproduct of sending requests, which itself has no role restriction.
</details>

---

## 3. Inspecting a past request/response entry

Click a row to expand it in place — the exact request that was sent (method, URL, headers) above,
and the exact response that came back (status, timing, body) below. The close-ups in this section and
the next are of a **Service Health** endpoint (`GET /health`, project Base URL `http://localhost:8010/api`)
sent with a `?region=eu-west` query added, so the next step has something to restore. The body opens in
a **Readable** view — the same tree the Run view uses, with quoted keys and fold arrows — and the
**Readable | JSON** toggle above it shows the exact JSON that came back. (The request now collapses to
one line, **Request · N headers**, holding **Load into Run** and **Open in new tab**, and the response
fills the height that is left; the screenshot below predates that.)

![Close-up of an expanded history row: the GET request to http://localhost:8010/api/health?region=eu-west with its Accept/Content-Type/X-Fleet-Client headers and a "Load into Run" button, and the 200 response below in the Readable view (Status ok, Db ok, Timestamp) with a Readable | JSON toggle and a "Save as Example" button](images/history/04-history-entry-detail.png)

---

## 4. "Load into Run" — resending a past request

Click **Load into Run** on any entry to pull that request — method, path and query, headers and body — back
into the endpoint's Run view, ready to inspect, tweak, or send again. It's restored onto the endpoint, not copied verbatim: the URL keeps the endpoint's own path (e.g. `/users/:id`) with the recorded path-param and query values filled in — never the full address with the Base URL baked in — and any `{{variable}}` in your draft that still resolves to what was sent stays a variable instead of turning into its value. Headers Postboy adds on its own (project default headers, your auth, the default Content-Type) are left out, since the next Send adds them again. A header saved as `[redacted]` (a `Cookie`, `X-Session-Key`) takes your tab's own row of that name back; if your tab has none and neither your auth nor a project default adds it, the row keeps `[redacted]` and Send stops with a note naming it. The body keeps your Form/Urlencoded/Raw mode when the recorded body fits it, rows you'd switched off (headers, query params, body rows) stay as you left them, values are kept exactly as sent (nothing is re-encoded), and the method is restored too. If the endpoint's path has changed since that request was sent, it loads with the current path and says so; if a `{{variable}}` in the path (such as the Base URL after switching environments) now has a different value than when it was sent, it keeps the variable and warns you that Send will go to the new address.

Here, the URL bar had been edited back to plain `/health` before clicking **Load into Run**. Loading the
entry restores `/health?region=eu-west` — the endpoint's own path with the recorded query — with the
**Base URL** chip still on and the recorded `region` row back on the **Params** tab. The project's
default headers stay inherited rows rather than being copied in as headers of your own.

![Close-up of the Run view's request panel after "Load into Run": the URL bar reads /health?region=eu-west with the Base URL chip on (reading localhost:8010/api), and the Params tab lists the restored region = eu-west row](images/history/08-load-into-run-result.png)

Load into Run switches you back to the **Run** tab and marks what it changed where it happened: a value it replaced shows
the old value struck through beside the new one, a value it added has a slim amber edge, each changed row has a small revert
icon (visible when you hover or focus the row), and the **Params**, **Headers** or **Body** tab gets a dot. One small chip at the top
of the request panel counts the changed rows; click it to put every loaded value back, hover it for the details (each change, what
it kept and why — a masked `Authorization` header, a project default header, your own value — hidden values named but never shown)
and the path warnings (an amber icon). Dismiss the marks with the chip's × button, or they disappear on your next Send, a failed Send
or a Stop. A load that changes nothing shows no chip, only a short message. Nothing is sent yet — Load into Run only populates the draft; you still click **Send** to actually
resend it.

---

## 4a. "Open in new tab" — reading a past request, changing it and sending it again, without touching your endpoint tab

Click **Open in new tab** on an expanded entry (next to **Load into Run**) to open that one request in a tab of its own. Opening it sends nothing: the tab shows what History recorded, so it costs no request to the API and nothing reaches the endpoint. You send it again only when you press **Send**.

- The tab has a clock-style **History** icon and is named after the endpoint and the time it was sent, so it can't be mistaken for the live endpoint tab. Opening the same entry again focuses the tab you already have.
- The request editor shows the recorded request as it went out: method, full address, **Params**, **Headers**, **Body** (in Form when it fits) and **Auth** (the credential choice, below). The recorded headers already hold what the auth added, so nothing is added until you pick. Below it is the recorded response with its status, time, body and headers; its header also shows the method and the called URL: the recorded one on **Recorded**, the new Send's on **Now**. The recorded URL is shown as History stored it; History does not yet mask Secret variable values in it.
- A thin strip above the request shows `8 Nov, 14:02 · Ana · Seller` (when it was sent, by whom, with which login; rows from before History named the sender or login leave those parts out), a lock whose tooltip says edits here aren't saved to the endpoint, and an **Open endpoint** icon button. After you press **Send** a small chip appears: `Sent 14:20`, with the whole story on hover (`Sent again at 14:20 as recorded · saved to History`, or `… to the current environment …`; `no response` when that request failed, `could not be saved to History` if the row could not be written). A later Send that Postboy refuses before it goes out changes none of this: the chip keeps describing the last request that really went out.
- Masked values stay masked. A recorded `Authorization` header still reads `[redacted]` — it is never filled back in.
- You can edit anything in the tab to try it out. The edits live only in this tab: they are never saved to the endpoint, so the endpoint's own tab shows no unsaved change.
- **What differs from the recording is marked on the row, not listed.** A changed value shows the recorded one struck through beside the new one; an added row has a slim amber edge; a removed row stays as a dimmed ghost row (key and value struck through) with a restore icon you can always see; the `Params`, `Headers`, `Body` or `Auth` tab gets a dot; a changed method gets a dot on the method; and an address that now differs from the recorded one (a path you edited, or **Current environment**) shows the old address struck through and the new one in a thin strip under the address bar. Hovering or focusing a changed row shows its revert icon. A value that is hidden (a password or token, or anything History masked) is never printed: it shows a lock, and it stays hidden once you type the real value over it, whatever the name looks like, as long as the field keeps its place in a valid JSON body (or its name in a form body); a row with no name yet is not marked because Send ignores it. One small chip at the right of the strip above the address bar counts everything that differs; hover it for the list in words (up to eight lines, then *and N more*) and click it to put it all back (the recorded address, no credential added). The recording stays the comparison even after you send.
- **Where it goes: As recorded | Current environment.** A two-way choice sits at the top of the request (a pair of radio buttons you can move with the arrow keys; hover a choice for a one-line reminder, which a screen reader reads as the choice's description), with the name of the environment the address lands in beside it (the selected one when the address is also its own, so a project whose environments all share one address does not show a red *Production* while Development is selected; nothing when several environments own the address and none is selected; red only when the environment named looks like production). **As recorded** is the default: the method, the full address, the params, the headers and the body exactly as the tab holds them, edits included, with no Base URL and no project default headers added. **Current environment** swaps in what is selected today and leaves the rest of the recording alone: the **selected environment's address** (a recorded address whose host belongs to one of the project's environments keeps its path and gets the selected environment's Base URL, exactly as the endpoint's own Send builds it) and the **project's default headers** (a recorded header of the same name wins and hides the default). A recorded address that is none of your environments' hosts (a different server) is kept as it is, with an amber *Address kept* mark under the address bar. Choosing it does not by itself send the login: the credential is the **Auth** tab's choice, and the login only goes to an address that is an environment's. The choice belongs to this tab only, is never saved to the endpoint, and starts again as **As recorded** whenever the tab is opened again. The production confirmation judges the address that will really be used, in both ways: an address that goes to a production environment asks before a write, a recorded production address sent to a selected staging environment does not, and while an environment's address is still loading or failed to load a write asks as for production.
- **Which credential it carries: the Auth tab.** The **Auth** tab is never disabled. It offers three choices: **Current login** (the endpoint's own auth with your active login, the same resolution the endpoint's Send uses, including its Login Token Automation; the login's name is shown and is a menu to switch it, and is saved on the History row it records; when the row was recorded with a different login, an amber dot (*Recorded with X*) and a **Use X** button, shown while that login still exists, sit beside the name; its token is never shown), **My own token** (a Bearer, Basic, API key or OAuth 2.0 form that lives only in this tab and is never saved; an empty form sends nothing, and an OAuth 2.0 form sends nothing until it names a token variable of its own, because without one it would read the default `oauth2_access_token` variable, where the project login keeps its token) and **No auth** (nothing is added: only the headers and parameters the tab holds are sent; hover for the reminder). A credential the recording hid can't be replayed, so the starting choice depends on where the request goes. **Current login** is the starting choice only when the address Send will use is one of the project's environments (the recorded address when its scheme, host and port are an environment's, so `http://api.example.com` is not an `https://api.example.com` environment and `:8443` is not the default port, or, with **Current environment**, the selected environment's own address) and the endpoint has a login to send; a header or parameter the recording hid that the login sends itself is then left out of the request, shown in the Headers tab with a key icon and not sent. Otherwise the tab starts on **My own token**, the login choice is greyed out with its reason on hover, and Send pauses on the hidden value until you type a token, pick **No auth**, or choose **Send anyway** (which sends the recorded `[redacted]` text, never the project's token). A recording that carried no credential starts on **No auth**. Your pick is never overridden. The login never goes to a server that is none of the project's environments, not even with **Current environment** on (which keeps such an address, and says so with an amber *Address kept* mark under the address bar). The check is made again on the address the request really goes to (after `{{variables}}`, the Base URL and session values are filled in), and a login that would go elsewhere is left out and reads *Not sent*: if you pick the login and then edit the address to such a server, the choice reads *Not sent*. The Headers tab lists the project's default headers (with **Current environment**) and the login's header, its value never shown. If the tab's own **Send** with the current login gets a 401, **Log in again** appears in the response header (log in, then press **Send**); it does not appear for a 401 the recording already held.
- **Send** (or Ctrl+Enter, or Enter in the address field, or **Send request** in Search everywhere) sends the request the tab holds. A thin strip under the address bar appears only when the address Send will use differs from the recorded one (the old address struck through, then the new, without any query string so a typed key is not printed) or has no host (*No host*). A sent-again request that goes to a production environment asks first, like any other Send. It is judged by the address when the address names one environment, and asks when any environment with that host looks like production. While the environments' addresses are still loading, or one failed to load, Postboy can't tell where the request goes yet, so a write asks whenever a production-like environment's address is among the unknown ones (*This request might go to “Production”…*), and asks anyway while the environment list itself is unknown. When the host does not name an environment (the project has no Base URL, or no environment matches) the environment selected in the top bar decides, exactly as for an endpoint's own Send. If a masked value such as `Authorization: [redacted]` is still in the request and nothing replaces it, Send stops with a one-line note that names it (hover it for the explanation): type the real value, pick another credential on the **Auth** tab, or **Send anyway**.
- The result shows in the tab; **Now | Recorded** above the response switches back to the response the row was recorded with (**Now** again after every Send). The request is saved to **this endpoint's own History** as if you had sent it from the endpoint, with you as the sender (a header, parameter or body field the recording hid is saved hidden again, even after you typed its real value, and so is that value where the response repeats it; for a body this holds while the field keeps its place in valid JSON, or its name in a form body: if you break the JSON, rename or move the field, or switch the body to another format, only the usual name-based masking applies; an Example saved from the tab after it sends is masked the same way) (you appear in its History list; a Send with **Current login** records the login's name as an endpoint's own Send does, and a token of your own is saved masked like any credential). Your edits are still not saved to the endpoint. **Copy as cURL**, **Copy as fetch**, **Copy as Python** and the cURL preview use the recorded request until you send one of your own.
- Closing the tab and opening the same entry again brings back your earlier edits (the draft is kept on purpose), while the response is the recorded one again.
- If History no longer holds the entry (it keeps the latest 50 per endpoint, or it was cleared), the tab says *Row no longer in History* (hover for the 50-per-endpoint rule) with an **Open endpoint** button; if the entry can't be loaded it says *Couldn’t load this row* with **Retry**.
- A token request row has no **Open in new tab**. History tabs close when you reload the page.

---

## 5. "Save as Example" — keeping a response as a reference

From an expanded history entry, click **Save as Example** to turn that captured request/response
pair into a permanent, named Example for this endpoint:

![The empty "Save as Example" dialog with a single "Example name" text field and a disabled Save button](images/history/05-save-as-example-empty.png)

Type a name and click **Save**:

![The same dialog with "Health Check OK" typed into the Example name field, Save button now enabled](images/history/06-save-as-example-filled.png)

Switch to the **Examples** tab and the new entry is there, using the history entry's captured
method, status, and timestamp:

![The Examples tab for List Vehicles showing one saved example, "Health Check OK", GET, 200, with its save timestamp](images/history/07-examples-tab-saved.png)

<details>
<summary>⚙ Technical note</summary>

Unlike History (uncapped role-wise, but capped at 50 rows and rolling), an Example is a permanent,
named record with no cap and no automatic pruning — it exists specifically so a good
request/response pair doesn't get pushed out of the rolling history window. Saving reads the
history entry's own captured request/response, not whatever the endpoint's live draft currently
holds — so this works identically whether you're triggering it from History or straight from a
just-executed Run.
</details>

---

## 6. An endpoint with no history yet

A fresh endpoint (nothing sent against it yet) shows a plain empty state instead of a list: a clock icon and "No requests yet" (the sentence "Send a request to this endpoint to see it recorded here." is now its tooltip):

![The History tab for the "Login" endpoint showing a clock icon and "No requests yet"](images/history/09-history-empty-state.png)

---

## 7. Credentials are always masked

History is visible to every project member, so a real bearer token or API key would otherwise leak
to anyone with access to the project. Any `Authorization` header, and the API key your auth adds
(its header, such as `X-API-Key`, or its query parameter), is saved as `[redacted]`, and so is a
password or other credential field in the request body (Load into Run puts your `{{password}}` back). The URL's Secret
variable values, in the path and the query, are saved as `[redacted]` too, and a path segment still holding
`[redacted]` pauses Send like a header or body field. Expand any
entry whose request carried an `Authorization` header — sent one manually here, alongside the
project's inherited headers — and it shows `[redacted]` instead of the real value:

![Close-up of a history entry's Request section: Accept and Content-Type headers shown normally, an Authorization header showing "[redacted]", and X-Fleet-Client shown normally](images/history/10-authorization-redacted.png)

<details>
<summary>⚙ Technical note</summary>

`Authorization` is masked by header name (case-insensitive), wherever it came from — Project
Default Auth, an endpoint's own auth config, or (as captured here) a header you typed by hand;
`Cookie` and any header named like a credential (`X-Auth-Token`, `X-Session-Key`) are masked the same way. An
API-key auth's credential is masked by the name that auth config injects: its header name, or its
query parameter name in the recorded URL. The dispatched request itself is completely unaffected;
the real credential is sent to the actual API exactly as configured. Only the copy written to the
shared history record is masked, in the browser before it's sent to the server
(`redactSharedRequest`, called from `useExecuteRequest`), so it's a one-way transform — the real
value is never recoverable from History after the fact, not even by the person who sent it. The
same masking applies when a sent request is saved as an Example. Load into Run and opening an
Example both skip a masked value and let your auth settings supply the real one.
</details>

---

## 8. Clearing an endpoint's history

Click **Clear** (top-right of the History tab, visible whenever there's at least one entry) to
wipe every entry for this endpoint. A confirmation dialog appears first — "Clear requests? This
cannot be undone." — with **Cancel** and a destructive **Clear** action, matching the same
irreversible-action pattern used elsewhere in the app (e.g. removing a project member). Any
project member can do this, not just the Owner — the same "no role restriction beyond being a
member" rule from §2 applies here too, so use it thoughtfully on a shared project.

---

## 9. Ad-hoc requests: the local, private journal

The **History** tab described above only exists for a saved Endpoint — it needs an Endpoint ID to
scope the server-side record to. A request sent from a blank **Scratchpad** tab (no saved Endpoint
behind it — opened with **Or send a quick request** on the workspace's empty screens, or via
**Import from cURL** → **Run Only**, which opens a new quick-request tab and leaves your open endpoint tab alone) has nothing to attach a server
record to, so it's written instead to a small journal kept entirely in your own browser's local
storage — never synced to the server, never visible to teammates, and gone if you clear your
browser's site data.

To see it, open the collapsible **All Requests** strip below the Response panel in a Scratchpad tab:
your ad-hoc requests, newest first, each expandable, with **Load into Run** to bring one back into the
request builder.

<details>
<summary>⚙ Technical note</summary>

This isn't a deliberate privacy feature so much as a direct consequence of the data model:
server-side History is scoped to an Endpoint, and a Scratchpad request has none. The underlying
mechanism is real and already wired up in code — `useExecuteRequest`'s `execute()` writes a
`JournalEntry` to a persisted Zustand store (`stores/journalStore.ts`, localStorage key
`request-journal`, capped at 50 entries client-side) whenever a request is sent with no
`endpointId`, mirroring the server-side entry an Endpoint-scoped send would create. A shared
`RequestJournal`/`JournalRow` component pair (`components/journal/`) already knows how to render
this local journal — with the same "Load into Run", expand/collapse, and Clear-with-confirmation
behavior as the server-backed endpoint History above — and is exercised by its own test suite.

`ScratchpadPanel` mounts that same `RequestJournal` below its Response panel (the **All Requests**
strip), wired to its own "Load into Run" handler — so a Scratchpad request's full record (method,
URL, headers, body, response, status, timing) is visible in-app, not just in
`localStorage.getItem('request-journal')`.
</details>
