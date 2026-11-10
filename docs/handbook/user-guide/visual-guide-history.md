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
a **Readable** view — each field as a labelled row — and the **Readable | JSON** toggle above it shows
the exact JSON that came back:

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

Load into Run switches you back to the **Run** tab and shows a note at the top of the request
panel listing what changed (each value, from what it was to what it is now), what it kept and why (a masked
`Authorization` header, a project default header, your own value), or that nothing changed (when only
hidden values were kept, the heading says so and the kept values are listed under it).
Hidden values are named but never shown. If your last send got 401 Unauthorized, the note also
suggests logging in again: through the login menu at the top when the project has more than one login,
otherwise from your login's name in the Auth tab (or its credentials in Project Settings → Auth); when
the endpoint has its own credentials, it points at the Auth tab. A long list scrolls inside the note. Dismiss the note with its
× button, or it disappears on your next Send, a failed Send or a Stop. Nothing is sent yet — Load into Run only populates the draft;
you still click **Send** to actually resend it.

---

## 4a. "Open in new tab" — reading a past request, changing it and sending it again, without touching your endpoint tab

Click **Open in new tab** on an expanded entry (next to **Load into Run**) to open that one request in a tab of its own. Opening it sends nothing: the tab shows what History recorded, so it costs no request to the API and nothing reaches the endpoint. You send it again only when you press **Send**.

- The tab has a clock-style **History** icon and is named after the endpoint and the time it was sent, so it can't be mistaken for the live endpoint tab. Opening the same entry again focuses the tab you already have.
- The request editor shows the recorded request as it went out: method, full address, **Params**, **Headers**, **Body** (in Form when it fits) and **Auth** set to No Auth, because the recorded headers already hold what the auth added. Below it is the recorded response with its status, time, body and headers.
- A strip above the request says `Recorded 8 Nov, 14:02 · sent by Ana · login Seller · not sent again` (rows from before History named the sender or login leave those parts out) and, on the right, that edits here aren't saved to the endpoint, with an **Open endpoint** button. After you press **Send** it says `… · sent again at 14:20 as recorded · saved to History` instead, or `… · sent again at 14:20 with your current settings · saved to History` when you sent with **Use current settings** (see below; the words follow the choice the Send was made with, not the one selected afterwards). It says `sending again…` while it runs, `no response` when that request failed, and `could not be saved to History` if the row could not be written, for example because the address is longer than History accepts). A later Send that Postboy refuses before it goes out (no host, a malformed address) changes none of this: the strip keeps describing the last request that really went out.
- Masked values stay masked. A recorded `Authorization` header still reads `[redacted]` — it is never filled back in.
- You can edit anything in the tab to try it out. The edits live only in this tab: they are never saved to the endpoint, so the endpoint's own tab shows no unsaved change.
- **What changed.** As soon as the request in the tab differs from the recording, a **What changed from the recording** list appears under the strip, one line per difference in plain words (*Parameter page: changed from 2 to 3*, *Header X-Trace: removed (was abc)*). A value that is hidden (a password or token, or anything History masked) is named as hidden and never printed. A value the recording hid stays hidden once you type the real value over it, whatever the name looks like, as long as the field keeps its place in a valid JSON body (or its name in a form body) (in a Raw body too, where the whole body is then named as changed without printing either version), and a row with no name yet is not listed because Send ignores it. Each line has an **Undo** that puts the recorded value back (a header you turned off comes back turned on, not as a second row); the list disappears when nothing differs. Keyboard focus moves to the next **Undo** after one is pressed, and to the address field after the last. The recording stays the comparison even after you send.
- **Send with: As recorded | Use current settings.** A two-way choice sits above the address bar (a pair of radio buttons you can move with the arrow keys; hover a choice for a one-line reminder of what it sends, which a screen reader reads as the choice's description; the line under the address says the rest). **As recorded** is the default and is described in the next point. **Use current settings** swaps in what is selected today and leaves the rest of the recording alone: the **selected environment's address** (a recorded address whose host belongs to one of the project's environments keeps its path and gets the selected environment's Base URL, exactly as the endpoint's own Send builds it), the **auth of the endpoint with your active login** (the same resolution the endpoint's Send uses, including its Login Token Automation, and the login's name is saved on the History row it records), and the **project's default headers** (a recorded header of the same name wins and hides the default). A header the recording hid (`Authorization: [redacted]`) that your login or a default header now sends is replaced by it: it is not sent, and it does not stop Send; its row on the Headers tab says *replaced*. A recorded address that is none of your environments' hosts (a different server) is kept as it is and the list says so: *Address: your recorded address isn't one of your environments, so it is kept*. Under **What changed from the recording** a line says in plain words what each swap did, without printing any secret value: *Address: changed from https://staging.example.com/v1/users (Staging) to https://api.example.com/v1/users (Production)*, *Authorization: hidden in History; now sent with your Seller login*, *Header X-Tenant: added from your project's default headers*, or *Your current settings change nothing here* when nothing differs. **Switch back to As recorded** (the button next to those lines, or the radio button) is the one Undo of all of them. The Headers tab then lists the project's default headers and the login's header (its value never shown), the **Auth** tab names the login Send will use instead of an editor, and the Base URL chip appears for a path-only address. The choice belongs to this tab only, is never saved to the endpoint, and starts again as **As recorded** whenever the tab is opened again. The line under the address names the address of the chosen way and its environment, and with **Use current settings** says what goes with it, only what really does (*It goes with your Seller login's authentication and the project's default headers.*, or just one of the two, or *Nothing is added from your settings.* when the endpoint has no authentication, the Base URL is switched off and the project has no default headers), and the production confirmation judges that address in both ways: with **Use current settings** an address that goes to the selected production environment asks before a write, a recorded production address sent to a selected staging environment does not, and while an environment's address is still loading or failed to load a write asks as for production.
- **Send** (or Ctrl+Enter, or **Send request** in Search everywhere) with **As recorded** sends the request as it went out: the method, the full address, the params, the headers and the body exactly as the tab holds them, edits included. Postboy adds nothing of its own: no Base URL, no project default headers, no login. So the tab does not show them either: the Headers tab lists only the recorded headers and your own, the **Auth** tab reads *Send as recorded adds no authentication* instead of an editor, and there is no Base URL chip or preview on the address bar. A credential the recording hid (an `Authorization` header, an `api_key` parameter) is typed into its own header or parameter. A line under the address says where it goes before you press it (*Send goes to https://api.example.com/v1/users (the Production environment)*; the environment is named when the address belongs to one of the project's environments (found by the host name of each environment's Base URL; `http://` or `https://` and the port don't matter), and the address is shown without its query so a typed key is not printed). A sent-again request that goes to a production environment asks first, like any other Send. It is judged by the address when the address names one environment, and asks when any environment with that host looks like production. While the environments' addresses are still loading, or one failed to load, Postboy can't tell where the request goes yet, so a write asks whenever a production-like environment's address is among the unknown ones (*This request might go to “Production”…*), and asks anyway while the environment list itself is unknown. When the host does not name an environment (the project has no Base URL, or no environment matches) the environment selected in the top bar decides, exactly as for an endpoint's own Send. If a masked value such as `Authorization: [redacted]` is still in the request, Send stops and names it (type the real value, or **Send anyway**), because it would otherwise go out as that text. When the hidden value is one your current settings would send themselves (your login's `Authorization`, a project default header), the note also says so and offers **Use current settings**, which switches the choice for you; it never sends by itself.
- The result replaces the recorded response in the tab, and the request is saved to **this endpoint's own History** as if you had sent it from the endpoint, with you as the sender (a header, parameter or body field the recording hid is saved hidden again, even after you typed its real value, and so is that value where the response repeats it; for a body this holds while the field keeps its place in valid JSON, or its name in a form body: if you break the JSON, rename or move the field, or switch the body to another format, only the usual name-based masking applies; an Example saved from the tab after it sends is masked the same way) (you appear in its History list; a Send as recorded does not use any login, so no login is recorded, while a Send with **Use current settings** records the login's name as an endpoint's own Send does). Your edits are still not saved to the endpoint. **Copy as cURL** and the cURL preview use the recorded request until you send one of your own.
- Closing the tab and opening the same entry again brings back your earlier edits (the draft is kept on purpose), while the response is the recorded one again.
- If History no longer holds the entry (it keeps the latest 50 per endpoint, or it was cleared), the tab says *This History row is no longer available* with an **Open endpoint** button; if the entry can't be loaded it says so with **Retry**.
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

A fresh endpoint (nothing sent against it yet) shows a plain empty state instead of a list:

![The History tab for the "Login" endpoint showing a clock icon, "No requests yet", and "Send a request to this endpoint to see it recorded here."](images/history/09-history-empty-state.png)

---

## 7. Credentials are always masked

History is visible to every project member, so a real bearer token or API key would otherwise leak
to anyone with access to the project. Any `Authorization` header, and the API key your auth adds
(its header, such as `X-API-Key`, or its query parameter), is saved as `[redacted]`, and so is a
password or other credential field in the request body (Load into Run puts your `{{password}}` back). Expand any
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
**Import from cURL** → **Run Only**, which always runs in the Scratchpad and leaves your open endpoint tab alone) has nothing to attach a server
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
