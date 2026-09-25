# History — User Guide

> Prefer pictures? [History — A Visual Walkthrough](visual-guide-history.md)

Every time you send a request, Postboy keeps a record of it — so you (and your teammates) can look back at what was actually sent and received, without re-running anything.

- **Where to find it** — open a saved Endpoint's tab, then its **History** view. You'll see the most recent requests sent against that endpoint, newest first.
- **What's recorded** — the method and URL, the headers and body you sent, and the response's status, headers, and body, plus how long it took. An `Authorization` header is masked before it's saved (since anyone on the project can see this history — see below); the request itself still sends the real value.
- **Click a row** to expand it and see the request and response it recorded. Bodies open in a **Readable** view — each field as a labelled row, nested objects as indented sections, lists as numbered items, and `true`/`false`/`null` shown as Yes/No/None — so you never have to read raw JSON; the **Readable | JSON** toggle above each body switches to the exact JSON when you need it (very large bodies open in JSON to stay fast). **Load into Run** brings that request back into the runner, ready to inspect or resend. It's restored onto the endpoint, not copied verbatim: the URL keeps the endpoint's own path (e.g. `/users/:id`) with the recorded path-param and query values filled in — never the full address with the Base URL baked in — and any `{{variable}}` in your draft that still resolves to what was sent stays a variable instead of turning into its value. Headers Postboy adds on its own (project default headers, your auth, the default Content-Type) and the masked `Authorization` value are left out, since the next Send adds them again. The body keeps your Form/Urlencoded/Raw mode when the recorded body fits it, rows you'd switched off (headers, query params, body rows) stay as you left them, values are kept exactly as sent (nothing is re-encoded), and the method is restored too. If the endpoint's path has changed since that request was sent, it loads with the current path and says so; if a `{{variable}}` in the path (such as the Base URL after switching environments) now has a different value than when it was sent, it keeps the variable and warns you that Send will go to the new address.
- **Shared with your team** — history for a saved Endpoint is stored on the server, so anyone else on the project can see it too. It's capped at the most recent 50 entries per endpoint; older ones roll off automatically as new ones come in.
- **Clear it** — you can wipe an endpoint's history entirely if it's gotten cluttered. Any project member can do this, so use it thoughtfully if you're sharing a project.

## Scratchpad requests

If you send a request from a blank tab that isn't tied to any saved Endpoint, it only gets logged **locally, in your own browser** — there's no endpoint on the server to attach it to, so nobody else will see it, and it won't survive clearing your browser's local data.

- **Where to find it** — below the Response panel in a Scratchpad tab, there's a collapsible **All Requests** strip. Open it to see your locally-journaled ad-hoc requests, newest first — click one to expand it, and use **Load into Run** to bring it back into the request builder.
