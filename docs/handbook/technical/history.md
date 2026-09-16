# History — Technical Deep-Dive

Companion to the [History user guide](../user-guide/history.md). Prefer pictures? [History — A Visual Walkthrough](../user-guide/visual-guide-history.md).

---

## What gets stored, and where

A history entry is created server-side, per Endpoint, immediately after a request against that endpoint finishes: method, URL, request headers, request body, response status code, response headers, response body, and duration in milliseconds. It's a full, literal record of exactly what went out and what came back — not a summary — with one exception: an `Authorization` request header is written as `[redacted]` rather than its real value, since history is visible to every project member (see below) and the actual dispatched request is unaffected.

Storage is capped at 50 entries per endpoint. Rather than a scheduled cleanup job, the cap is enforced inline, at write time: every time a new entry is created, anything beyond the 50 most recent for that endpoint is deleted in the same operation. There's never a moment where more than 50 entries exist for a given endpoint.

## No role restriction

Unlike most of the content-authoring surface (see the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely)), viewing, creating, and clearing history entries has **no role check** beyond "is this user a member of the project at all." Any member — Owner, Backend, Frontend, or QA — can wipe an endpoint's entire history. This is consistent with history being a byproduct of sending requests (which itself has no role restriction) rather than authored content.

## Scratchpad requests never reach the server

A request sent from a tab with no saved Endpoint has nothing to attach a server-side history entry to — there's no endpoint ID to record it against. Instead, it's written to a small client-local journal, kept entirely in the browser's own storage. This isn't a deliberate privacy feature so much as a direct consequence of the data model: server-side history is *scoped to an Endpoint*, and a scratchpad request has none.

## Frontend

The endpoint's history list is ordinary server-fetched data through the app's server-state cache layer, refetched/invalidated after a new entry is recorded or the list is cleared — no separate client-side store involved. The scratchpad journal, by contrast, is genuinely client-only state (there's no server resource it could be synced to), living in local persisted storage rather than the server-state cache.
