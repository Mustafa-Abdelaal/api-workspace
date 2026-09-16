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

![The Run view for the "List Vehicles" GET endpoint, request headers visible (masked Authorization, Content-Type, Accept, X-Fleet-Client), no response yet](images/history/01-run-view-before-send.png)

The response comes back and renders as usual. Behind the scenes, Postboy has already written a
history entry for this exact request/response pair — there's no separate "record" step:

![The same Run view after sending, showing a 200 OK JSON response with status/db/timestamp fields, plus a "Save this response shape as your contract?" nudge](images/history/02-response-after-send.png)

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

![The History tab for List Vehicles listing two requests: a 200 OK to http://localhost:8010/api/health, and an ERR row for a connection that was refused, each with method, status, URL, duration, and timestamp](images/history/03-history-list-two-entries.png)

<details>
<summary>⚙ Technical note</summary>

This history is **shared with your whole team** — it's stored on the server, scoped to the
Endpoint, not to you personally. Anyone else on the project sees the exact same list. Viewing,
creating, and clearing history entries has no role check beyond "is this user a member of the
project at all" — unlike most of the content-authoring surface (Endpoints, Folders, Auth/Headers
settings), there's no Owner/Backend-only gate here. This is consistent with history being a
byproduct of sending requests, which itself has no role restriction.
</details>

---

## 3. Inspecting a past request/response entry

Click a row to expand it in place — the exact request that was sent (method, URL, headers) above,
and the exact response that came back (status, timing, body) below:

![Close-up of an expanded history row: the GET request to http://localhost:8010/api/health with its Accept/Content-Type/X-Fleet-Client headers and a "Load into Run" button, and the 200 OK JSON response below with a "Save as Example" button](images/history/04-history-entry-detail.png)

---

## 4. "Load into Run" — resending a past request

Click **Load into Run** on any entry to pull that exact request — method, URL, and headers — back
into the endpoint's Run view, ready to inspect, tweak, or send again:

![The Run view after clicking "Load into Run": the URL bar now reads http://localhost:8010/api/health with Base URL toggled off, and the previous 200 OK response is still shown below](images/history/08-load-into-run-result.png)

This switches you back to the **Run** tab automatically. Nothing is sent yet — Load into Run only
populates the draft; you still click **Send** to actually resend it.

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

## 7. The `Authorization` header is always masked

History is visible to every project member, so a real bearer token or API key would otherwise leak
to anyone with access to the project. Expand any entry whose request carried an `Authorization`
header — sent one manually here, alongside the project's inherited headers — and it shows
`[redacted]` instead of the real value:

![Close-up of a history entry's Request section: Accept and Content-Type headers shown normally, an Authorization header showing "[redacted]", and X-Fleet-Client shown normally](images/history/10-authorization-redacted.png)

<details>
<summary>⚙ Technical note</summary>

The redaction is keyed purely on the header name `Authorization` (case-insensitive), regardless of
where that header came from — Project Default Auth, an endpoint's own auth config, or (as
captured here) a header you typed into the request by hand. The dispatched request itself is
completely unaffected; the real token is sent to the actual API exactly as configured. Only the
copy written to the shared history record is redacted, at write time
(`RequestHistoryEntryService`), so it's a one-way transform — the real value is never recoverable
from History after the fact, not even by the person who sent it.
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
behind it — reached via **Import from cURL** → **Run Only** when no endpoint tab is active, or
"Save as Endpoint…"'s counterpart flow) has nothing to attach a server record to, so it's written
instead to a small journal kept entirely in your own browser's local storage — never synced to the
server, never visible to teammates, and gone if you clear your browser's site data.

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

**As of this writing, though, there is no in-app way to actually see it.** `RequestJournal` is
only ever mounted from `WorkspacePage.tsx`'s Run/Contract/Examples/**History** tab strip, and that
tab strip is only rendered for an open Endpoint tab — a Scratchpad tab renders `ScratchpadPanel`
instead, which has no History tab and never embeds `RequestJournal`. Sending a request from
Scratchpad is confirmed (by inspecting `localStorage.getItem('request-journal')` directly) to
still record the entry correctly — method, URL, headers, body, response, status, timing — it's
just not reachable from anywhere in the current UI. This looks like an unfinished wiring gap
rather than an intentional omission, since the component this feature needs already exists and is
tested; worth a follow-up to mount `RequestJournal standalone` somewhere in the Scratchpad panel.
</details>
