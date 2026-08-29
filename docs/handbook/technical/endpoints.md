# Endpoints & Request Builder — Technical Deep-Dive

Companion to the [Endpoints user guide](../user-guide/endpoints.md). Concepts only — the goal is to explain the mechanism, not point at code.

> Prefer pictures? [Endpoints & the API Contract — A Visual Walkthrough](../user-guide/visual-guide-endpoints-and-contract.md)

---

## The contract graph: what an Endpoint is actually made of

Four concepts sit underneath "Endpoint," and it's worth being precise about how they relate, because the vocabulary gets reused everywhere else (Workflows included):

- A **Resource** is a named, reusable shape — "User," "Order," whatever. It's not tied to any one endpoint; several endpoints can point at the same Resource for their response shape. Resources can nest — one Resource can extend a single parent Resource to inherit its fields.
- A **Field** is one typed property (a name, a type, required/nullable, a default, an example, allowed enum values). A Field always belongs to exactly one *something* — either a Resource, or a Request DTO — the same Field concept is reused in both places rather than having two separate mini-schema systems.
- A **Request DTO** is "what this endpoint's request body should look like" — its own list of Fields, scoped to one specific Endpoint (or, if you choose to reuse one, shared across a few endpoints that intentionally accept the same shape).
- An **Endpoint** ties it together: a method and a URL template, optionally a Resource (what it returns) and a Request DTO (what it expects to receive), plus its own auth setting, default query params, and default headers. It lives inside a Folder, which lives inside a Project.

This is deliberately a *contract* layer, decoupled from anything about how the target API is actually implemented — Postboy has no idea what database table or backend framework sits behind the endpoint you're documenting. It's just recording an agreement about shape.

**Who can change this content:** creating, editing, or deleting an Endpoint, Folder, Resource, Field, or Request DTO is genuinely restricted server-side to a project's Owner or Backend-role members — a Frontend/QA member can view and use all of it (including sending requests and running Workflows against it) but cannot author or modify it, even by calling the underlying operation directly rather than through the interface. See the [Project Settings technical guide](project-management.md#roles-whats-genuinely-enforced-precisely) for the full role picture, including the couple of deliberate exceptions.

---

## Direct vs. proxied dispatch — the actual decision logic

Sending a request always goes through one shared "dispatch" step, and that step makes exactly one branching decision, in this order:

1. **Are we running inside the desktop app?** If yes, the request is always sent directly — no further checks. The desktop shell has its own mechanism for adding the missing cross-origin permission headers to responses coming back from local addresses, done entirely inside the desktop process itself, with zero change to how the target server or Postboy's own backend behave. Because of that, direct requests work uniformly for the desktop build regardless of whether the target is local or public.
2. **Running in a browser, and the target address looks private** (`localhost`, loopback, or one of the standard private/internal IP ranges): sent directly from the browser. Two independent reasons converge here — Postboy's backend, wherever it's actually hosted, almost certainly has no network path to whatever "localhost" means on *your* machine, and even if it somehow did, the backend's own outbound-request guard deliberately refuses to fetch private/internal-looking addresses on principle (a defense against the backend being used to probe internal networks it shouldn't be able to reach — the same category of protection you'd want on any server that fetches arbitrary user-supplied URLs).
3. **Running in a browser, and the target address is public:** routed through Postboy's backend as a same-purpose passthrough proxy. This exists solely to route around the browser's cross-origin restriction — a public API essentially never explicitly grants a Postboy-hosted page permission to read its responses directly, so a direct browser request would be silently blocked by the browser itself before your own code even sees a response, regardless of what the target server actually sent back. A server making the same request has no such restriction — cross-origin permission checks are a browser concept, not a network-protocol one — so moving the request server-side sidesteps the whole problem.

One deliberate edge case: a URL that still contains an unresolved `{{variable}}` token isn't a syntactically valid URL at all, so the "is this a private address" check can't parse it and defaults to "no" — which routes it through the proxy path regardless of what the real, intended target would have been. This doesn't cause a wrong request to go out, though: a separate, purpose-built check catches "this URL still has unresolved variables in it" earlier and surfaces that specific message to you, rather than letting a malformed request actually attempt to fire.

The dispatch step is designed to never throw an error outright — a genuine failure to get any real response at all (a network failure, a CORS block, a DNS failure, the proxy itself rejecting the request) is represented as its own distinct outcome, clearly different from a legitimate HTTP response your target server actually chose to send (even an error one, like a 404 or 500). This distinction matters a lot for Workflows, where "did this even get a real response" and "did this get a response that failed my assertions" need to be told apart cleanly. That distinct outcome is labeled "Request Failed," deliberately not "Network Error" — it also covers cases that were never a network problem at all, like a backend validation rejection or an SSRF guard block, and a fixed label claiming "network" for those would misdirect you into debugging your own connection instead of the actual cause named right below it.

The dispatch step also runs the URL through the same normalization a browser address bar performs before sending — `new URL(url).href` — encoding a raw space, a non-ASCII path segment, or converting an international domain to its punycode form. Without this, a URL built by combining a Base URL, a path, and interpolated query params could be well-formed enough for `dispatchDirect`'s `fetch()` to send successfully (the browser encodes it silently) while the exact same string failed `dispatchViaProxy`'s backend-side `url:http,https` validation outright — the identical request succeeding or failing purely based on which of the two paths above happened to route it, with no target-side cause at all. Normalizing once, before the branch, keeps both paths — and what's recorded in Request History — in agreement on what was actually sent. It's skipped (the original string passed through unchanged) when the URL doesn't parse at all, since that's the still-unresolved-`{{variable}}`/bare-`{token}` case the paragraph above already handles with its own, more specific message.

The proxy path's own size cap (10MB) is the one place the "purely a pass-through" framing above has an exception: a response larger than that has its body cut off, since the backend can't buffer more than that in memory before the connection would need to time out anyway. The real status code, reason phrase, and headers the target sent are captured before the body is even read, though, and are always returned as-is — a response that got cut off for size is never reported as a fabricated network failure, since the target did, genuinely, respond.

Both direct branches (1 and 2 above) hand your headers straight to the browser's own `fetch()` call, and a handful of header names — `Cookie`, `Host`, `Origin`, `Referer`, `Connection`, and a few others the browser considers its own to manage — are ones no script is allowed to set that way; the browser drops them with no error at all, on either side. The Headers tab flags any row using one of these names so this doesn't fail silently (audit F-H5, `lib/forbiddenHeaders.ts`), but the dispatch step itself makes no attempt to route around it — there's no proxy path available for a private-host target that would let it through instead.

Response headers have an asymmetry running the other way, on the *response* side, and it's not one Postboy can route around either: the browser's `fetch()` (used by both direct branches) refuses to expose a `Set-Cookie` response header to any script at all — it's simply absent from what `dispatchDirect` can read, by browser design, regardless of what the target actually sent. The proxy path doesn't have this restriction (it isn't a browser), so a `Set-Cookie` header is visible there — including multiple `Set-Cookie` headers from the same response, each kept as its own separate line rather than joined with commas into a single value (a comma-join would corrupt a cookie's own `Expires` attribute, which already contains a comma, and make two distinct cookies indistinguishable from one malformed one).

---

## Base URL + variable interpolation, mechanically

Every `{{token}}` occurrence — anywhere in the URL, headers, body, or params — gets resolved against the same four-layer variable stack described in the [Project Settings technical guide](project-management.md#the-variable-scope-stack): Session, then Environment, then Project, then Global, first match wins. This resolution happens entirely on the client, at the moment you're about to send (or preview) a request — the target server never sees your variable names, only the final, resolved values.

An unresolved token is left in the output exactly as typed, rather than becoming an empty string — a deliberate choice so a broken reference produces a visibly broken (and therefore debuggable) URL or header, instead of a silently wrong one.

---

## Contract drift — two genuinely different comparisons

"Drift" gets used for two distinct checks that are easy to conflate:

1. **Live response drift** — compares the response you *just got back*, right now, against the Field list of the Resource currently linked to that endpoint. It's answering "does the real API still match what I documented," checked fresh on every send, recursing into nested object/array fields against their own linked Resources where relevant. A response whose root is itself a JSON array (the common shape for a list endpoint, e.g. `GET /users` → `[{...},{...}]`) is checked the same way, element-by-element, against the same Field list — it's not a special case that's skipped or flagged outright; only a genuinely non-JSON or primitive body (an HTML error page, an empty response) is reported as "not an object" without a field-by-field comparison.
2. **Example staleness drift** — a *saved Example* captured a snapshot of the DTO/Resource's Field list at the moment it was saved. This check compares that frozen snapshot against the Field list *as it exists right now* and reports what's changed since — fields added, removed, or retyped. It's answering "has the documented contract moved since I captured this example," which is a completely independent question from whether the example's actual saved response body is still accurate.

Neither check ever blocks or auto-fixes anything — both are purely informational signals surfaced in the interface.

---

## Frontend architecture for this module

The state involved in building and sending requests splits into three deliberately separate places, matching what kind of state each piece actually is:

- **Everything that's genuinely server data** — the endpoint list, saved DTOs/Resources, default headers, history entries — is owned by the app's server-state cache layer exclusively. It's fetched, cached, and automatically kept fresh after any change; nothing here gets hand-copied into a second, parallel store.
- **Authoring/UI state** — which tabs are open, each tab's current draft (method, URL, headers, body as you're editing it, before you've sent or saved anything), which body-input mode you're in, session-scope variable overrides, which environment is active — lives in a dedicated client-only store. Some of it (open tabs, global variables) is persisted across a browser refresh; some of it (session overrides) is deliberately not.
- **Execution status** — is a request currently in flight, did it succeed, fail, or hasn't been sent yet, and what response came back — lives in its *own* separate store, indexed per tab, kept apart from the authoring-state store above because it's runtime/transient information about "what happened when I hit send," not something you're authoring.

The piece that ties all three together at send-time does the same sequence every time: read the current draft from the authoring store, resolve every variable reference through the four-scope stack, work out what auth headers (if any) need to be added — resolving "inherit from project" to the project's own default, and adding nothing at all when the draft already carries its own `Authorization` header, which the Headers tab's read-only auth preview mirrors exactly so the preview and the wire can't disagree — merge in the project's default headers (respecting any per-request header that's been individually turned off; a project default sharing the *auth-derived* header's name loses that collision too, shown struck-through in the Headers tab rather than silently overwriting it), build the final request, hand it to the dispatch step described above, and — once a result comes back — write the outcome into the execution store, record a history entry (server-side or local-only, per the rule in the user guide), and run any configured post-response variable-extraction rules ("chain rules") that pull a value out of the response and write it into a variable, so one request's output can feed directly into the next request's input without manual copy-pasting. This same extraction mechanism is the direct ancestor of the "Extract Variables" feature in Workflows — same underlying idea, reused at a bigger scale.
