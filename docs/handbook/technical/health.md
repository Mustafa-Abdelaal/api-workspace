# Health — Technical Deep-Dive

Companion to the [Health user guide](../user-guide/health.md). About as small as this handbook gets.

There's a single unauthenticated endpoint the frontend polls to drive the status dot (the dot renders only while the status is checking, warming up or unreachable; a healthy status shows nothing). It always returns a 200 if the backend process itself is up and able to respond at all (that alone is what "not red" means) — the interesting part is a secondary, independent check inside that same response: it separately attempts a real database connection and reports whether that succeeded, without letting a database failure take down the response itself. That separation is what makes the amber "warming up" state possible — the backend process can be fully healthy and responsive while its database connection specifically is still failing, most commonly right after a cold start on a database that's configured to spin down when idle. If the backend process itself can't be reached at all (no response comes back), that's the red state — a failure the frontend detects itself, not something the endpoint reports, since an unreachable backend can't report anything.

No auth, no request body, no side effects — it exists purely to be polled cheaply and often.
