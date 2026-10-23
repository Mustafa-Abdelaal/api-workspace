# History — Technical Deep-Dive

Companion to the [History user guide](../user-guide/history.md). Prefer pictures? [History — A Visual Walkthrough](../user-guide/visual-guide-history.md).

---

## What gets stored, and where

A history entry is created server-side, per Endpoint, immediately after a request against that endpoint finishes: method, URL, request headers, request body, response status code, response headers, response body, and duration in milliseconds. It's a full, literal record of exactly what went out and what came back — not a summary — with one exception: credentials are written as `[redacted]` rather than their real values, since history is visible to every project member (see below). That covers any `Authorization` header (matched by name, wherever it came from) and the API key the request's effective auth injected — its header, or its query parameter in the recorded URL. The response is masked as well (HIST-MASK): its headers through `redactSharedResponseHeaders` (`Authorization`, `Set-Cookie`, the auth's credential header and any credential-named header, the same rule as Save as Example), and its body through `redactSharedResponseBody` (`lib/scenarioRunRedaction.ts`), the Workflow run History rule: the value of every credential-named JSON field (`access_token`, `refreshToken`, `password`, `apiKey`, `secret`…, matched ignoring case, `_` and `-`) and every credential the request sent (`sentCredentialValues`) is replaced wherever it appears, one decoded JSON string literal at a time, so numbers and the rest of the body stay as received; values shorter than 6 characters are not searched for. The masking happens in the browser, before the entry is sent to the server; the actual dispatched request and the response pane are unaffected, and the real value is never recoverable from History afterwards. Entries stored before 2026-10-22 were not rewritten. Saving a sent request as an Example applies the same masking, response body included. An OAuth 2.0 token entry's response headers go through the same header rule.

An OAuth 2.0 token exchange is stored as its own entry, marked with a `kind` of `oauth2_token` (every other entry is `request`), written just before the request that needed the token. Both count toward the cap. It's masked more thoroughly than a normal entry: its body carries the client secret on the way out and the tokens on the way back, so those fields are masked too (see the [Project Settings technical guide](project-management.md#oauth-20-token-fetching)). Entries written in the same second are ordered by their id, which sorts by creation time, so a token row never lands after its request.

Storage is capped at 50 entries per endpoint. Rather than a scheduled cleanup job, the cap is enforced inline, at write time: every time a new entry is created, anything beyond the 50 most recent for that endpoint is deleted in the same operation. There's never a moment where more than 50 entries exist for a given endpoint.

## Load into Run rebuilds the request against the endpoint

Because an entry is a literal wire record — an absolute URL with the Base URL and path-param values baked in, every variable resolved, and injected headers merged in — Load into Run doesn't copy it into the draft as-is. It matches the recorded URL against the endpoint's path template to recover the path-param and query values, drops what the request builder adds on its own at send time (project default headers, the auth credential, the default Content-Type) along with masked values, and keeps a draft `{{variable}}` wherever it still resolves to the recorded value. Rows the user had switched off are left alone, values are kept byte-for-byte as sent, and the tab's body mode is kept when the recorded body fits it. The Scratchpad's local journal is the exception: it records real, absolute requests with no endpoint to rebuild against, so its Load into Run restores them verbatim.

## No role restriction

Unlike most of the content-authoring surface (see the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely)), viewing, creating, and clearing history entries has **no role check** beyond "is this user a member of the project at all." Any member — Owner, Backend, Frontend, or QA — can wipe an endpoint's entire history. This is consistent with history being a byproduct of sending requests (which itself has no role restriction) rather than authored content.

## Scratchpad requests never reach the server

A request sent from a tab with no saved Endpoint has nothing to attach a server-side history entry to — there's no endpoint ID to record it against. Instead, it's written to a small client-local journal, kept entirely in the browser's own storage. This isn't a deliberate privacy feature so much as a direct consequence of the data model: server-side history is *scoped to an Endpoint*, and a scratchpad request has none.

## Frontend

The endpoint's history list is ordinary server-fetched data through the app's server-state cache layer, refetched/invalidated after a new entry is recorded or the list is cleared — no separate client-side store involved. The scratchpad journal, by contrast, is genuinely client-only state (there's no server resource it could be synced to), living in local persisted storage rather than the server-state cache.
